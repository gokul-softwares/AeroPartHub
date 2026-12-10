"""Public (storefront) catalogue reads: listing, search, detail, categories, brands, navigation, reviews."""
from __future__ import annotations

from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import not_found
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.modules.catalogue import queries as q
from app.modules.compliance.dgca import block_for as dgca_block
from app.schemas import (
    AvailabilityOut, BrandOut, BrandRefOut, CategoryOut, CategoryRefOut, MediaRefOut, PriceOut, ProductDetailOut,
    ProductSummaryOut, RatingOut, ReviewOut, SpecFieldOut, SpecValueOut, TaxBreakdownOut, ActiveDealOut,
)


# ───────────── pure helpers (unit-tested) ─────────────
def price_out(row: dict, tax_inclusive: bool) -> PriceOut:
    price, mrp = int(row["price_paise"]), int(row["mrp_paise"])
    rate = float(row["gst_rate_percent"]) if row.get("gst_rate_percent") is not None else None
    deal = None
    if row.get("deal_id"):
        deal = ActiveDealOut(deal_id=row["deal_id"], name=row["deal_name"], ends_at=row["deal_ends_at"])
    discount = round((mrp - price) * 100 / mrp) if mrp > price and mrp > 0 else None
    return PriceOut(
        selling_paise=price,
        mrp_paise=mrp if mrp > price else None,
        discount_percent=discount,
        tax_inclusive=tax_inclusive,
        gst_rate_percent=rate,
        active_deal=deal,
    )


def badges_for(row: dict) -> list[str]:
    """FR-004: at most one badge per card. Priority: best seller > pre-order > deal."""
    if row["best_seller"]:
        return ["best_seller"]
    if row["availability_state"] == "pre_order":
        return ["pre_order"]
    if row.get("deal_id"):
        return ["deal"]
    return []


def tax_breakdown(price_paise: int, rate: float | None, inclusive: bool) -> TaxBreakdownOut | None:
    if rate is None:
        return None
    if inclusive:
        base = round(price_paise * 100 / (100 + rate))
        gst = price_paise - base
    else:
        base = price_paise
        gst = round(price_paise * rate / 100)
    cgst = gst // 2
    return TaxBreakdownOut(
        base_paise=base,
        gst_total_paise=gst,
        intra_state={"cgstPaise": cgst, "sgstPaise": gst - cgst},
        inter_state={"igstPaise": gst},
    )


def initials(name: str) -> str:
    parts = [p for p in name.replace(".", " ").split() if p]
    return "".join(p[0].upper() for p in parts[:2]) or "?"


# ───────────── service ─────────────
class CatalogueService:
    def __init__(self, session: Session) -> None:
        self.s = session
        self.cfg = AppConfig.get()

    # --- hydration ----------------------------------------------------------------------
    def _category_names(self) -> dict[str, dict]:
        rows = self.s.execute(text("SELECT id, name, slug, path FROM categories")).all()
        return {r.id: {"name": r.name, "slug": r.slug, "path": r.path} for r in rows}

    def _path_names(self, cats: dict[str, dict], category_id: str) -> list[str]:
        path = cats[category_id]["path"].strip("/").split("/")
        return [cats[c]["name"] for c in path if c in cats]

    def _images(self, ids: list[str], only_primary: bool) -> dict[str, list[MediaRefOut]]:
        if not ids:
            return {}
        rows = self.s.execute(
            text(
                "SELECT pi.product_id, m.id, m.url, pi.alt, pi.is_primary, pi.sort_order FROM product_images pi "
                "JOIN media_assets m ON m.id = pi.media_id WHERE pi.product_id = ANY(:ids) ORDER BY pi.product_id, pi.is_primary DESC, pi.sort_order, m.id"
            ),
            {"ids": ids},
        ).all()
        out: dict[str, list[MediaRefOut]] = {}
        for r in rows:
            lst = out.setdefault(r.product_id, [])
            if only_primary and lst:
                continue
            lst.append(MediaRefOut(id=r.id, url=self._abs(r.url), alt=r.alt, is_primary=r.is_primary, sort_order=r.sort_order))
        return out

    def _specs(self, ids: list[str], limit: int | None) -> dict[str, list[SpecValueOut]]:
        if not ids:
            return {}
        rows = self.s.execute(
            text("SELECT product_id, spec_key, label, value_text, value_numeric, unit FROM product_specs WHERE product_id = ANY(:ids) ORDER BY product_id, sort_order, spec_key"),
            {"ids": ids},
        ).all()
        out: dict[str, list[SpecValueOut]] = {}
        for r in rows:
            lst = out.setdefault(r.product_id, [])
            if limit is not None and len(lst) >= limit:
                continue
            lst.append(SpecValueOut(key=r.spec_key, label=r.label, value=r.value_text, numeric=float(r.value_numeric) if r.value_numeric is not None else None, unit=r.unit))
        return out

    def _abs(self, url: str) -> str:
        if url.startswith("http://") or url.startswith("https://"):
            return url
        return self.cfg.public_base_url.rstrip("/") + "/" + url.lstrip("/")

    def summaries(self, rows: list[dict]) -> list[ProductSummaryOut]:
        ids = [r["id"] for r in rows]
        cats = self._category_names()
        images = self._images(ids, only_primary=True)
        specs = self._specs(ids, limit=3)
        out = []
        for r in rows:
            out.append(
                ProductSummaryOut(
                    id=r["id"], slug=r["slug"], sku=r["sku"], name=r["name"],
                    brand=BrandRefOut(id=r["brand_id"], name=r["brand_name"]),
                    category=CategoryRefOut(id=r["category_id"], name=r["category_name"], slug=r["category_slug"], path=self._path_names(cats, r["category_id"])),
                    primary_image=(images.get(r["id"]) or [None])[0],
                    price=price_out(r, self.cfg.tax_inclusive_prices),
                    rating=RatingOut(average=float(r["rating_avg"]), count=r["rating_count"]),
                    availability=AvailabilityOut(state=r["availability_state"], available=max(r["available"], 0), expected_available_on=r["pre_order_expected_on"] if r["availability_state"] == "pre_order" else None),
                    badges=badges_for(r),
                    spec_highlights=specs.get(r["id"], []),
                )
            )
        return out

    # --- listing / search ------------------------------------------------------------------
    def list_products(self, params: dict[str, list[str]]) -> dict[str, Any]:
        filters = q.parse_filters(self.s, params)
        sort = (params.get("sort") or ["relevance"])[-1]
        if sort not in {"relevance", *q.SORTS}:
            from app.core.errors import bad_request
            raise bad_request("invalid_sort", f"sort must be one of: relevance, {', '.join(q.SORTS)}.")
        limit = clamp_limit(int((params.get("limit") or ["25"])[-1]) if (params.get("limit") or [""])[-1].lstrip("-").isdigit() else None)
        offset = decode_cursor((params.get("cursor") or [None])[-1])
        include = {x.strip() for v in params.get("include", []) for x in v.split(",")}
        rows = q.list_products(self.s, filters, sort, limit, offset)
        fetched = len(rows)
        total = q.count_products(self.s, filters) if "total" in include else None
        result: dict[str, Any] = {
            "data": self.summaries(rows[:limit]),
            "page": page_info(limit, offset, fetched, total),
        }
        if "facets" in include:
            result["facets"] = q.facets(self.s, filters)
        if not result["data"] and offset == 0 and filters.q:
            # FR-017: 'no results' state suggests popular products
            popular = q.list_products(self.s, q.ProductFilters(), "popularity", 4, 0)[:4]
            result["noResults"] = {"query": filters.q, "suggestedProducts": self.summaries(popular)}
        return result

    def suggestions(self, text_q: str) -> dict[str, Any]:
        raw = q.suggest(self.s, text_q)
        ids = [p["id"] for p in raw["products"]]
        images = self._images(ids, only_primary=True)
        return {
            "products": [
                {
                    "id": p["id"], "slug": p["slug"], "name": p["name"], "brand": p["brand_name"], "category": p["category_name"],
                    "pricePaise": int(p["price_paise"]), "availability": p["availability_state"],
                    "image": (images.get(p["id"]) or [None])[0],
                }
                for p in raw["products"]
            ],
            "categories": raw["categories"],
            "brands": raw["brands"],
        }

    # --- detail ----------------------------------------------------------------------------
    def resolve_redirect(self, key: str) -> str | None:
        row = self.s.execute(
            text("SELECT p.slug FROM product_slug_history h JOIN products p ON p.id = h.product_id WHERE h.slug = :k AND p.publication = 'on_sale'"), {"k": key}
        ).first()
        return row.slug if row else None

    def detail(self, key: str) -> ProductDetailOut:
        row = q.fetch_row(self.s, key, public=True)
        if not row:
            raise not_found("product_not_found", "Product not found.")
        return self.detail_from_row(row)

    def detail_from_row(self, row: dict) -> ProductDetailOut:
        summary = self.summaries([row])[0]
        pid = row["id"]
        images = self._images([pid], only_primary=False).get(pid, [])
        specs = self._specs([pid], limit=None).get(pid, [])
        extra = self.s.execute(
            text("SELECT description, use_case, model_number, mpn, compliance_notes, hsn, replacement_window_days FROM products WHERE id = :id"), {"id": pid}
        ).one()
        related = [r.related_product_id for r in self.s.execute(text("SELECT related_product_id FROM product_related WHERE product_id = :id ORDER BY sort_order"), {"id": pid})]
        return ProductDetailOut(
            **summary.model_dump(),
            description=extra.description, use_case=extra.use_case, model_number=extra.model_number, mpn=extra.mpn,
            images=images, specs=specs, compliance_notes=extra.compliance_notes, dgca=dgca_block(self.s, row["category_path"], extra.compliance_notes), hsn=extra.hsn,
            replacement_window_days=extra.replacement_window_days,
            tax_breakdown=tax_breakdown(int(row["price_paise"]), float(row["gst_rate_percent"]) if row["gst_rate_percent"] is not None else None, self.cfg.tax_inclusive_prices),
            related_product_ids=related,
            canonical_url=f"{self.cfg.store_base_url.rstrip('/')}/products/{row['slug']}",
        )

    def related(self, key: str, target: int = 4) -> list[ProductSummaryOut]:
        row = q.fetch_row(self.s, key, public=True)
        if not row:
            raise not_found("product_not_found", "Product not found.")
        explicit = [r.related_product_id for r in self.s.execute(text("SELECT related_product_id FROM product_related WHERE product_id = :id ORDER BY sort_order"), {"id": row["id"]})]
        rows = [r for r in q.rows_by_ids(self.s, explicit) if r["id"] != row["id"]][:target]
        if len(rows) < target:  # fill with popular products from the same category tree
            f = q.ProductFilters(categories=[row["category_slug"]])
            have = {r["id"] for r in rows} | {row["id"]}
            for cand in q.list_products(self.s, f, "popularity", target + 4, 0):
                if cand["id"] not in have and len(rows) < target:
                    rows.append(cand)
        return self.summaries(rows)

    def reviews(self, key: str, params: dict[str, list[str]]) -> dict[str, Any]:
        row = q.fetch_row(self.s, key, public=True)
        if not row:
            raise not_found("product_not_found", "Product not found.")
        limit = clamp_limit(int(params["limit"][-1]) if params.get("limit") and params["limit"][-1].isdigit() else None)
        offset = decode_cursor((params.get("cursor") or [None])[-1])
        rows = self.s.execute(
            text(
                "SELECT id, author_name, rating, title, body, verified_purchase, coalesce(published_at, created_at) AS created_at FROM reviews "
                "WHERE product_id = :p AND status = 'published' ORDER BY coalesce(published_at, created_at) DESC, id LIMIT :n OFFSET :o"
            ),
            {"p": row["id"], "n": limit + 1, "o": offset},
        ).all()
        data = [
            ReviewOut(id=r.id, author={"displayName": r.author_name, "initials": initials(r.author_name)}, rating=r.rating, title=r.title, body=r.body, verified_purchase=r.verified_purchase, created_at=r.created_at)
            for r in rows[:limit]
        ]
        dist = {int(r.rating): r.n for r in self.s.execute(text("SELECT rating, count(*) AS n FROM reviews WHERE product_id = :p AND status = 'published' GROUP BY rating"), {"p": row["id"]})}
        return {
            "data": data,
            "page": page_info(limit, offset, len(rows)),
            "summary": {"average": float(row["rating_avg"]), "count": row["rating_count"], "distribution": {str(i): dist.get(i, 0) for i in range(5, 0, -1)}},
        }

    # --- categories / brands / navigation ------------------------------------------------------
    def categories_tree(self, include_hidden: bool = False, with_counts: bool = True) -> list[CategoryOut]:
        where = "" if include_hidden else "WHERE c.visible"
        rows = self.s.execute(
            text(f"SELECT c.id, c.parent_id, c.name, c.slug, c.image_url, c.sort_order, c.enabled, c.show_on_home, c.version FROM categories c {where} ORDER BY c.sort_order, c.name")
        ).all()
        counts: dict[str, int] = {}
        if with_counts:
            counts = {
                r.id: r.n
                for r in self.s.execute(
                    text(
                        "SELECT c.id, count(p.id) AS n FROM categories c LEFT JOIN categories d ON d.path LIKE c.path || '%' "
                        "LEFT JOIN products p ON p.category_id = d.id AND p.publication = 'on_sale' GROUP BY c.id"
                    )
                )
            }
        fields: dict[str, list[SpecFieldOut]] = {}
        for r in self.s.execute(text("SELECT id, category_id, key, label, type, unit, required, filterable, sort_order FROM category_spec_fields ORDER BY category_id, sort_order, key")):
            fields.setdefault(r.category_id, []).append(SpecFieldOut(id=r.id, key=r.key, label=r.label, type=r.type, unit=r.unit, required=r.required, filterable=r.filterable, sort_order=r.sort_order))
        nodes = {
            r.id: CategoryOut(
                id=r.id, name=r.name, slug=r.slug, parent_id=r.parent_id, sort_order=r.sort_order, enabled=r.enabled,
                show_on_home=r.show_on_home, version=r.version if include_hidden else None,
                image=MediaRefOut(id=f"img_{r.id}", url=self._abs(r.image_url), alt=r.name) if r.image_url else None,
                spec_fields=fields.get(r.id, []), product_count=counts.get(r.id) if with_counts else None,
            )
            for r in rows
        }
        roots: list[CategoryOut] = []
        for r in rows:
            node = nodes[r.id]
            if r.parent_id and r.parent_id in nodes:
                nodes[r.parent_id].children.append(node)
            elif not r.parent_id:
                roots.append(node)
        return roots

    def category(self, key: str) -> CategoryOut:
        def find(nodes: list[CategoryOut]) -> CategoryOut | None:
            for n in nodes:
                if n.id == key or n.slug == key:
                    return n
                hit = find(n.children)
                if hit:
                    return hit
            return None

        hit = find(self.categories_tree())
        if not hit:
            raise not_found("category_not_found", "Category not found.")
        return hit

    def brands(self, include_disabled: bool = False) -> list[BrandOut]:
        where = "" if include_disabled else "WHERE b.enabled"
        rows = self.s.execute(
            text(
                f"SELECT b.id, b.name, b.slug, b.enabled, b.version, b.updated_at, count(p.id) FILTER (WHERE p.publication = 'on_sale') AS n "
                f"FROM brands b LEFT JOIN products p ON p.brand_id = b.id {where} GROUP BY b.id ORDER BY b.name"
            )
        ).all()
        return [BrandOut(id=r.id, name=r.name, slug=r.slug, enabled=r.enabled, product_count=r.n, updated_at=r.updated_at, version=r.version if include_disabled else None) for r in rows]

    def navigation(self) -> list[dict]:
        tree = self.categories_tree(with_counts=False)
        out = []
        for top in tree:
            subs = []
            for group in top.children:
                if group.children:
                    subs += [{"group": group.name, "label": leaf.name, "slug": leaf.slug} for leaf in group.children]
                else:
                    subs.append({"group": group.name, "label": group.name, "slug": group.slug})
            out.append({"name": top.name, "slug": top.slug, "image": top.image, "subcategories": subs})
        return out
