"""Product listing / search / facets as parameterised SQL.

All user values are bound parameters; only fixed SQL fragments are concatenated. The listing is built on a
`priced` CTE that derives the effective price (best active deal), availability and popularity once, so
filters, sorting and facets all reference the same columns.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.errors import bad_request

DEAL_LATERAL = """
LEFT JOIN LATERAL (
  SELECT dl.id, dl.name, dl.ends_at,
         CASE WHEN dl.discount_type = 'percentage'
              THEN floor(p.selling_paise * dl.value / 100)::bigint
              ELSE LEAST(dl.value::bigint, p.selling_paise) END AS discount_paise
  FROM deals dl
  WHERE dl.product_id = p.id AND dl.active AND now() BETWEEN dl.starts_at AND dl.ends_at
  ORDER BY 4 DESC, dl.ends_at ASC
  LIMIT 1
) d ON true
"""


def base_cte(public: bool = True) -> str:
    visibility = (
        "JOIN brands b ON b.id = p.brand_id AND b.enabled JOIN categories c ON c.id = p.category_id AND c.visible"
        if public
        else "JOIN brands b ON b.id = p.brand_id JOIN categories c ON c.id = p.category_id"
    )
    where = "WHERE p.publication = 'on_sale'" if public else ""
    return f"""
WITH priced AS (
  SELECT x.*,
    GREATEST(x.selling_paise - x.deal_discount_paise, 0) AS price_paise,
    CASE WHEN x.pre_order AND x.available <= 0 THEN 'pre_order'
         WHEN x.available <= 0 THEN 'out_of_stock'
         WHEN x.available <= x.threshold THEN 'low_stock'
         ELSE 'in_stock' END AS availability_state,
    CASE WHEN x.popular_rank_override IS NOT NULL THEN 1000000000 - x.popular_rank_override ELSE x.units_30d END AS popularity_score
  FROM (
    SELECT p.id, p.slug, p.sku, p.name, p.brand_id, b.name AS brand_name, b.slug AS brand_slug,
           p.category_id, c.name AS category_name, c.slug AS category_slug, c.path AS category_path,
           p.selling_paise, p.mrp_paise, p.gst_rate_percent, p.best_seller, p.pre_order, p.pre_order_expected_on,
           p.published_at, p.rating_avg, p.rating_count, p.search_text, p.popular_rank_override, p.publication,
           COALESCE(ss.units_30d, 0) AS units_30d,
           COALESCE(inv.on_hand, 0) - COALESCE(inv.reserved, 0) AS available,
           COALESCE(inv.threshold, 0) AS threshold,
           d.id AS deal_id, d.name AS deal_name, d.ends_at AS deal_ends_at,
           COALESCE(d.discount_paise, 0) AS deal_discount_paise
    FROM products p
    {visibility}
    LEFT JOIN inventory_levels inv ON inv.product_id = p.id
    LEFT JOIN product_sales_stats ss ON ss.product_id = p.id
    {DEAL_LATERAL}
    {where}
  ) x
)
"""


SORTS = {
    "popularity": "popularity_score DESC, id ASC",
    "price_asc": "price_paise ASC, id ASC",
    "price_desc": "price_paise DESC, id ASC",
    "newest": "published_at DESC NULLS LAST, id ASC",
    "rating": "rating_avg DESC, rating_count DESC, id ASC",
}
RELEVANCE = (
    "CASE WHEN lower(name) = :q_exact THEN 0 WHEN lower(name) LIKE :q_prefix ESCAPE '\\' THEN 1 "
    "WHEN lower(name) LIKE :q_contains ESCAPE '\\' THEN 2 WHEN lower(brand_name) LIKE :q_contains ESCAPE '\\' THEN 3 ELSE 4 END ASC, "
    "popularity_score DESC, id ASC"
)

KNOWN_PARAMS = {
    "q", "category", "subcategory", "brand", "availability", "minPricePaise", "maxPricePaise", "deal",
    "sort", "include", "limit", "cursor",
}
VALID_AVAILABILITY = {"in_stock", "low_stock", "out_of_stock", "pre_order"}


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@dataclass
class ProductFilters:
    q: str | None = None
    categories: list[str] = field(default_factory=list)
    subcategories: list[str] = field(default_factory=list)
    brands: list[str] = field(default_factory=list)
    availability: list[str] = field(default_factory=list)
    min_price: int | None = None
    max_price: int | None = None
    deal_only: bool = False
    spec_enum: dict[str, list[str]] = field(default_factory=dict)
    spec_range: dict[str, tuple[float | None, float | None]] = field(default_factory=dict)
    ids: list[str] | None = None


class FilterSql:
    """Collects named predicates so facets can exclude their own filter (disjunctive facets)."""

    def __init__(self) -> None:
        self.preds: dict[str, str] = {}
        self.params: dict[str, Any] = {}

    def where(self, exclude: set[str] | None = None) -> str:
        parts = [sql for name, sql in self.preds.items() if not exclude or not any(name == e or name.startswith(e + ":") for e in exclude)]
        return ("WHERE " + " AND ".join(parts)) if parts else ""


def resolve_category_prefixes(session: Session, slugs: list[str]) -> list[str]:
    if not slugs:
        return []
    rows = session.execute(text("SELECT slug, path FROM categories WHERE slug = ANY(:s) OR id = ANY(:s)"), {"s": slugs}).all()
    found = {r.slug for r in rows}
    # Accept ids too (they appear in path); unknown values simply match nothing.
    prefixes = [r.path for r in rows]
    if not prefixes and slugs:
        prefixes = ["/__none__/"]
    return prefixes


def load_spec_catalog(session: Session) -> dict[str, dict]:
    rows = session.execute(text("SELECT key, MIN(type) AS type, bool_or(filterable) AS filterable FROM category_spec_fields GROUP BY key")).all()
    return {r.key: {"type": r.type, "filterable": r.filterable} for r in rows}


def build_filters(session: Session, f: ProductFilters) -> FilterSql:
    fs = FilterSql()
    p = fs.params
    if f.ids is not None:
        fs.preds["ids"] = "id = ANY(:ids)"
        p["ids"] = f.ids
    if f.q:
        tokens = [t for t in re.split(r"\s+", f.q.strip().lower()) if t][:8]
        for i, tok in enumerate(tokens):
            fs.preds[f"q:{i}"] = f"search_text ILIKE :qt{i} ESCAPE '\\'"
            p[f"qt{i}"] = f"%{_escape_like(tok)}%"
        whole = _escape_like(f.q.strip().lower())
        p.update(q_exact=f.q.strip().lower(), q_prefix=f"{whole}%", q_contains=f"%{whole}%")
    for name, slugs in (("category", f.categories), ("subcategory", f.subcategories)):
        if slugs:
            prefixes = resolve_category_prefixes(session, slugs)
            ors = []
            for i, pre in enumerate(prefixes):
                ors.append(f"category_path LIKE :{name}{i}")
                p[f"{name}{i}"] = pre + "%"
            fs.preds[name] = "(" + " OR ".join(ors) + ")"
    if f.brands:
        fs.preds["brand"] = "(brand_id = ANY(:brands) OR brand_slug = ANY(:brands))"
        p["brands"] = f.brands
    if f.availability:
        fs.preds["availability"] = "availability_state = ANY(:avail)"
        p["avail"] = f.availability
    if f.min_price is not None:
        fs.preds["price:min"] = "price_paise >= :minp"
        p["minp"] = f.min_price
    if f.max_price is not None:
        fs.preds["price:max"] = "price_paise <= :maxp"
        p["maxp"] = f.max_price
    if f.deal_only:
        fs.preds["deal"] = "deal_id IS NOT NULL"
    for i, (key, values) in enumerate(f.spec_enum.items()):
        fs.preds[f"spec:{key}"] = f"EXISTS (SELECT 1 FROM product_specs ps WHERE ps.product_id = priced.id AND ps.spec_key = :sk{i} AND ps.value_text = ANY(:sv{i}))"
        p[f"sk{i}"], p[f"sv{i}"] = key, values
    for i, (key, (lo, hi)) in enumerate(f.spec_range.items()):
        clauses = ["ps.product_id = priced.id", f"ps.spec_key = :rk{i}"]
        p[f"rk{i}"] = key
        if lo is not None:
            clauses.append(f"ps.value_numeric >= :rlo{i}")
            p[f"rlo{i}"] = lo
        if hi is not None:
            clauses.append(f"ps.value_numeric <= :rhi{i}")
            p[f"rhi{i}"] = hi
        fs.preds[f"spec:r{key}"] = "EXISTS (SELECT 1 FROM product_specs ps WHERE " + " AND ".join(clauses) + ")"
    return fs


def parse_filters(session: Session, params: dict[str, list[str]]) -> ProductFilters:
    """Strict parsing of query params: unknown keys -> 400 unknown_filter."""
    catalog = load_spec_catalog(session)
    f = ProductFilters()
    details: list[dict] = []
    for key, values in params.items():
        if key in KNOWN_PARAMS:
            continue
        if key.startswith("spec.") or key.startswith("specRange."):
            kind, _, spec_key = key.partition(".")
            info = catalog.get(spec_key)
            if not info or not info["filterable"]:
                details.append({"field": key, "code": "unknown_filter", "message": f"'{spec_key}' is not a filterable spec."})
                continue
            if kind == "spec":
                if info["type"] != "enum":
                    details.append({"field": key, "code": "wrong_filter_type", "message": f"'{spec_key}' is numeric; use specRange.{spec_key}=min..max."})
                    continue
                f.spec_enum[spec_key] = [v for v in values if v]
            else:
                if info["type"] != "numeric":
                    details.append({"field": key, "code": "wrong_filter_type", "message": f"'{spec_key}' is not numeric; use spec.{spec_key}=value."})
                    continue
                m = re.fullmatch(r"\s*(-?\d+(?:\.\d+)?)?\s*\.\.\s*(-?\d+(?:\.\d+)?)?\s*", values[-1])
                if not m or (m.group(1) is None and m.group(2) is None):
                    details.append({"field": key, "code": "invalid_range", "message": "Use min..max, e.g. 1500..3000."})
                    continue
                f.spec_range[spec_key] = (float(m.group(1)) if m.group(1) else None, float(m.group(2)) if m.group(2) else None)
        else:
            details.append({"field": key, "code": "unknown_filter", "message": f"Unknown query parameter '{key}'."})
    if details:
        raise bad_request("unknown_filter", "One or more filters are not valid.", details)

    def csv(name: str) -> list[str]:
        out: list[str] = []
        for v in params.get(name, []):
            out += [x.strip() for x in v.split(",") if x.strip()]
        return out

    q = (params.get("q") or [""])[-1].strip()
    if q:
        if len(q) < 2:
            raise bad_request("query_too_short", "Search text must be at least 2 characters.", [{"field": "q", "code": "min_length", "message": "At least 2 characters."}])
        f.q = q[:100]
    f.categories, f.subcategories, f.brands = csv("category"), csv("subcategory"), csv("brand")
    f.availability = csv("availability")
    bad = [a for a in f.availability if a not in VALID_AVAILABILITY]
    if bad:
        raise bad_request("invalid_availability", f"Invalid availability value(s): {', '.join(bad)}.")
    for name, attr in (("minPricePaise", "min_price"), ("maxPricePaise", "max_price")):
        if params.get(name):
            try:
                v = int(params[name][-1])
                if v < 0:
                    raise ValueError
            except ValueError:
                raise bad_request("invalid_price", f"{name} must be a non-negative integer.", [{"field": name, "code": "invalid", "message": "Integer paise >= 0."}])
            setattr(f, attr, v)
    if f.min_price is not None and f.max_price is not None and f.min_price > f.max_price:
        raise bad_request("invalid_price", "minPricePaise cannot exceed maxPricePaise.")
    f.deal_only = (params.get("deal") or ["false"])[-1].lower() in ("1", "true", "yes")
    return f


def list_products(session: Session, f: ProductFilters, sort: str, limit: int, offset: int) -> list[dict]:
    fs = build_filters(session, f)
    if sort == "relevance":
        order = RELEVANCE if f.q else SORTS["popularity"]
    else:
        order = SORTS[sort]
    sql = f"{base_cte()} SELECT * FROM priced {fs.where()} ORDER BY {order} LIMIT :_limit OFFSET :_offset"
    params = {**fs.params, "_limit": limit + 1, "_offset": offset}
    return [dict(r._mapping) for r in session.execute(text(sql), params)]


def count_products(session: Session, f: ProductFilters) -> int:
    fs = build_filters(session, f)
    return session.execute(text(f"{base_cte()} SELECT count(*) FROM priced {fs.where()}"), fs.params).scalar_one()


def facets(session: Session, f: ProductFilters) -> dict:
    fs = build_filters(session, f)
    cte = base_cte()

    def run(sql: str, exclude: set[str] | None = None):
        return session.execute(text(f"{cte} {sql.format(where=fs.where(exclude))}"), fs.params).all()

    brands = [
        {"id": r.brand_id, "name": r.brand_name, "count": r.n}
        for r in run("SELECT brand_id, brand_name, count(*) AS n FROM priced {where} GROUP BY 1, 2 ORDER BY n DESC, brand_name", {"brand"})
    ]
    categories = [
        {"id": r.category_id, "value": r.category_name, "slug": r.category_slug, "count": r.n}
        for r in run("SELECT category_id, category_name, category_slug, count(*) AS n FROM priced {where} GROUP BY 1, 2, 3 ORDER BY n DESC, category_name", {"category", "subcategory"})
    ]
    availability = [
        {"value": r.availability_state, "count": r.n}
        for r in run("SELECT availability_state, count(*) AS n FROM priced {where} GROUP BY 1 ORDER BY 1", {"availability"})
    ]
    price = run("SELECT min(price_paise) AS lo, max(price_paise) AS hi FROM priced {where}", {"price"})[0]
    numeric = run(
        "SELECT ps.spec_key AS key, max(ps.label) AS label, max(ps.unit) AS unit, min(ps.value_numeric) AS lo, max(ps.value_numeric) AS hi "
        "FROM priced JOIN product_specs ps ON ps.product_id = priced.id JOIN category_spec_fields sf ON sf.id = ps.spec_field_id "
        "AND sf.filterable AND sf.type = 'numeric' AND ps.value_numeric IS NOT NULL {where} GROUP BY ps.spec_key ORDER BY ps.spec_key",
        {"spec"},
    )
    enums = run(
        "SELECT ps.spec_key AS key, max(ps.label) AS label, ps.value_text AS value, count(*) AS n "
        "FROM priced JOIN product_specs ps ON ps.product_id = priced.id JOIN category_spec_fields sf ON sf.id = ps.spec_field_id "
        "AND sf.filterable AND sf.type = 'enum' {where} GROUP BY ps.spec_key, ps.value_text ORDER BY ps.spec_key, n DESC, ps.value_text",
        {"spec"},
    )
    specs: list[dict] = [
        {"key": r.key, "label": r.label, "type": "numeric", "unit": r.unit, "min": float(r.lo), "max": float(r.hi)} for r in numeric
    ]
    by_key: dict[str, dict] = {}
    for r in enums:
        entry = by_key.setdefault(r.key, {"key": r.key, "label": r.label, "type": "enum", "options": []})
        entry["options"].append({"value": r.value, "count": r.n})
    specs += list(by_key.values())
    return {
        "categories": categories,
        "brands": brands,
        "availability": availability,
        "price": {"minPaise": price.lo or 0, "maxPaise": price.hi or 0},
        "specs": specs,
    }


def fetch_row(session: Session, key: str, public: bool = True) -> dict | None:
    sql = f"{base_cte(public)} SELECT * FROM priced WHERE id = :k OR slug = :k"
    row = session.execute(text(sql), {"k": key}).first()
    return dict(row._mapping) if row else None


def rows_by_ids(session: Session, ids: list[str], public: bool = True) -> list[dict]:
    if not ids:
        return []
    rows = session.execute(text(f"{base_cte(public)} SELECT * FROM priced WHERE id = ANY(:ids)"), {"ids": ids}).all()
    order = {pid: i for i, pid in enumerate(ids)}
    return sorted((dict(r._mapping) for r in rows), key=lambda r: order[r["id"]])


def suggest(session: Session, q: str, limit_products: int = 5) -> dict:
    tokens = [t for t in re.split(r"\s+", q.strip().lower()) if t][:6]
    f = ProductFilters(q=q.strip().lower())
    fs = build_filters(session, f)
    rows = session.execute(
        text(f"{base_cte()} SELECT id, slug, name, brand_name, category_name, price_paise, availability_state FROM priced {fs.where()} ORDER BY {RELEVANCE} LIMIT :n"),
        {**fs.params, "n": limit_products},
    ).all()
    like = f"%{_escape_like(q.strip().lower())}%"
    cats = session.execute(
        text("SELECT name, slug FROM categories WHERE visible AND lower(name) LIKE :l ESCAPE '\\' ORDER BY name LIMIT 3"), {"l": like}
    ).all()
    brands = session.execute(
        text("SELECT id, name, slug FROM brands WHERE enabled AND lower(name) LIKE :l ESCAPE '\\' ORDER BY name LIMIT 3"), {"l": like}
    ).all()
    return {
        "products": [dict(r._mapping) for r in rows],
        "categories": [dict(r._mapping) for r in cats],
        "brands": [dict(r._mapping) for r in brands],
        "tokens": tokens,
    }
