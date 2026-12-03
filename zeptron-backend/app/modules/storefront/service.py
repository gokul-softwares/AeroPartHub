"""Homepage content (M01): hero, category tiles, today's/weekly deals, popular products, benefits, config."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.modules.catalogue import queries as q
from app.modules.catalogue.service import CatalogueService
from app.schemas import DealPublicOut

DEFAULT_BENEFITS = [
    {"icon": "truck", "title": "Fast Dispatch", "text": "Orders ship through DTDC with tracking shared at dispatch."},
    {"icon": "shield", "title": "Secure Payments", "text": "UPI, cards and netbanking via Razorpay."},
    {"icon": "refresh", "title": "Replacement Support", "text": "Eligible items can be reviewed for replacement within the window."},
    {"icon": "headset", "title": "Product Guidance", "text": "Ask our assistant or support team for help choosing parts."},
]


def active_deals_sql(placement: str | None) -> str:
    where = "d.active AND now() BETWEEN d.starts_at AND d.ends_at" + (" AND d.placement = :placement" if placement else "")
    return (
        "SELECT d.id, d.name, d.placement, d.product_id, d.discount_type, d.value, d.ends_at FROM deals d "
        f"JOIN products p ON p.id = d.product_id AND p.publication = 'on_sale' WHERE {where} ORDER BY d.ends_at ASC, d.id"
    )


class StorefrontService:
    def __init__(self, session: Session) -> None:
        self.s = session
        self.cfg = AppConfig.get()
        self.catalogue = CatalogueService(session)

    def _abs(self, url: str | None) -> str | None:
        if not url:
            return None
        return url if url.startswith(("http://", "https://")) else self.cfg.public_base_url.rstrip("/") + "/" + url.lstrip("/")

    # --- versioned content -------------------------------------------------------------------
    def active_content(self, type_: str) -> tuple[int, Any] | None:
        row = self.s.execute(text("SELECT version, content FROM storefront_versions WHERE type = :t AND state = 'active'"), {"t": type_}).first()
        return (row.version, row.content) if row else None

    def _hero(self) -> tuple[int, dict]:
        found = self.active_content("hero")
        version, content = found if found else (0, {"sectionTemplate": "classic", "cards": []})
        cards = []
        for i, c in enumerate(sorted((c for c in content.get("cards", []) if c.get("enabled", True)), key=lambda c: c.get("sortOrder", 0))):
            card = dict(c)
            image = card.get("image")
            card["image"] = {"id": f"hero_{i}", "url": self._abs(image if "/" in str(image) else f"static/images/{image}"), "alt": card.get("headline", "")} if image else None
            card.setdefault("id", f"hrc_{i}")
            cards.append(card)
        return version, {"sectionTemplate": content.get("sectionTemplate", "classic"), "cards": cards}

    def _tiles(self) -> list[dict]:
        found = self.active_content("home_categories")
        if found:
            tiles = [t for t in found[1] if t.get("enabled", True)]
            tiles.sort(key=lambda t: t.get("sortOrder", 0))
            slugs = {r.id: r for r in self.s.execute(text("SELECT id, slug, name, image_url FROM categories WHERE visible"))}
            out = []
            for t in tiles:
                cat = slugs.get(t.get("categoryId"))
                if not cat:
                    continue  # category was disabled/deleted after the tile was published
                out.append({
                    "id": t.get("id", t["categoryId"]), "categoryId": cat.id, "label": t.get("label") or cat.name,
                    "image": {"id": f"img_{cat.id}", "url": self._abs(t.get("imageUrl") or cat.image_url), "alt": cat.name},
                    "destination": {"type": "category", "value": cat.slug}, "enabled": True, "sortOrder": t.get("sortOrder", 0),
                })
            return out
        rows = self.s.execute(
            text("SELECT id, name, slug, image_url, sort_order FROM categories WHERE visible AND show_on_home ORDER BY sort_order, name")
        ).all()
        return [
            {
                "id": f"hct_{r.id}", "categoryId": r.id, "label": r.name,
                "image": {"id": f"img_{r.id}", "url": self._abs(r.image_url), "alt": r.name} if r.image_url else None,
                "destination": {"type": "deals" if r.slug == "lifes-deals" else "category", "value": r.slug},
                "enabled": True, "sortOrder": r.sort_order,
            }
            for r in rows
        ]

    # --- deals ---------------------------------------------------------------------------------
    def _deal_blocks(self, placement: str) -> list[dict]:
        deals = self.s.execute(text(active_deals_sql(placement)), {"placement": placement}).all()
        rows = {r["id"]: r for r in q.rows_by_ids(self.s, [d.product_id for d in deals])}
        products = {p.id: p for p in self.catalogue.summaries(list(rows.values()))}
        out = []
        for d in deals:
            if d.product_id in products:
                out.append({
                    "deal": DealPublicOut(id=d.id, name=d.name, placement=d.placement, discount_type=d.discount_type, value=float(d.value), ends_at=d.ends_at),
                    "product": products[d.product_id],
                })
        return out

    def active_deals(self) -> list[DealPublicOut]:
        return [
            DealPublicOut(id=d.id, name=d.name, placement=d.placement, discount_type=d.discount_type, value=float(d.value), ends_at=d.ends_at)
            for d in self.s.execute(text(active_deals_sql(None)))
        ]

    def popular(self, limit: int = 8):
        rows = q.list_products(self.s, q.ProductFilters(), "popularity", limit, 0)[:limit]
        return self.catalogue.summaries(rows)

    # --- composite -------------------------------------------------------------------------------
    def home(self) -> dict[str, Any]:
        version, hero = self._hero()
        todays = self._deal_blocks("todays_deal")
        benefits = self.s.execute(text("SELECT value FROM site_settings WHERE key = 'benefits'")).scalar()
        return {
            "version": version,
            "serverTime": datetime.now(timezone.utc),
            "hero": hero,
            "categories": self._tiles(),
            "todaysDeal": todays[0] if todays else None,
            "weekDeals": self._deal_blocks("week_deal"),
            "popularProducts": self.popular(8),
            "benefits": benefits or DEFAULT_BENEFITS,
        }

    def config(self) -> dict[str, Any]:
        c = self.cfg
        return {
            "freeShippingThresholdPaise": c.free_shipping_threshold_paise,
            "replacementWindowDays": c.replacement_window_days,
            "supportEmail": c.support_email, "salesEmail": c.sales_email, "supportPhone": c.support_phone,
            "taxInclusivePrices": c.tax_inclusive_prices,
            "paymentMethods": ["upi", "card", "netbanking", "wallet"],
            "currency": "INR",
        }
