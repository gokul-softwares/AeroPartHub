"""DGCA notes on drone listings (FR-077). Each product can carry its own note; a drone with none shows the owner's default notice, so a drone page never goes without one."""
from __future__ import annotations

from typing import Any

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.errors import unprocessable
from app.core.security import AdminContext
from app.models import Category, SiteSetting
from app.modules.audit.service import AuditService

KEY = "compliance"
DEFAULTS: dict[str, Any] = {
    "dgcaCategorySlugs": ["drones"],
    "dgcaDefaultNote": "Drones are regulated by the Directorate General of Civil Aviation (DGCA) under the Drone Rules, 2021. Check the current rules for registration, "
                       "operator permissions, no-fly zones and the weight class of this drone before you fly. Zeptron does not give legal advice.",
}


def settings(s: Session) -> dict[str, Any]:
    row = s.get(SiteSetting, KEY)
    return {**DEFAULTS, **(row.value if row else {})}


def _drone_roots(s: Session, slugs: list[str]) -> list[str]:
    return [r.path for r in s.execute(select(Category).where(Category.slug.in_(slugs))).scalars()] if slugs else []


def block_for(s: Session, category_path: str, notes: str) -> dict[str, Any]:
    """What the product page shows: `applies` for drone-category items, the product's own note or the default."""
    cfg = settings(s)
    applies = any(category_path.startswith(p) for p in _drone_roots(s, cfg["dgcaCategorySlugs"]))
    own = (notes or "").strip()
    if not applies and not own:
        return {"applies": False, "prominent": False, "notes": "", "source": None}
    return {"applies": applies, "prominent": applies, "notes": own or cfg["dgcaDefaultNote"], "source": "product" if own else "default"}


class AdminComplianceService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s = ctx.uow.session

    def get(self) -> dict[str, Any]:
        return settings(self.s)

    def save(self, slugs: list[str], note: str) -> dict[str, Any]:
        unknown = [x for x in slugs if self.s.execute(select(Category.id).where(Category.slug == x)).first() is None]
        if unknown:
            raise unprocessable("unknown_category", "Some categories do not exist.", [{"field": "dgcaCategorySlugs", "code": "not_found", "message": ", ".join(unknown)}])
        before = settings(self.s)
        value = {"dgcaCategorySlugs": slugs, "dgcaDefaultNote": note.strip()}
        row = self.s.get(SiteSetting, KEY)
        if row:
            row.value = value
        else:
            self.s.add(SiteSetting(key=KEY, value=value))
        self.s.flush()
        AuditService(self.s).record(self.ctx, module="compliance", action="dgca_settings.updated", entity_type="settings", entity_id=KEY, before=before, after=value)
        return settings(self.s)

    def gaps(self) -> list[dict[str, Any]]:
        """Drone-category products still without their own DGCA note (they show the default notice)."""
        roots = _drone_roots(self.s, settings(self.s)["dgcaCategorySlugs"])
        if not roots:
            return []
        rows = self.s.execute(text("SELECT p.id, p.sku, p.name, p.publication FROM products p JOIN categories c ON c.id = p.category_id WHERE trim(p.compliance_notes) = '' AND ("
                                   + " OR ".join(f"c.path LIKE :r{i}" for i in range(len(roots))) + ") ORDER BY p.name, p.id"), {f"r{i}": r + "%" for i, r in enumerate(roots)})
        return [{"productId": r.id, "sku": r.sku, "name": r.name, "publication": r.publication} for r in rows]
