"""Hero and homepage-category drafts (FR-002). Draft → apply publishes a new immutable version.

Publishing ("apply") is gated by an email OTP sent to the acting staff member (requirements §storefront): request a code
with `request_apply_otp`, then `apply` with the challenge id + code. The OTP is bound to the staff member, the content type and
the exact draft version, so editing the draft after requesting a code invalidates it.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.errors import ApiError, conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.security import AdminContext
from app.models import StorefrontVersion
from app.models_auth import StaffMember
from app.modules.audit.service import AuditService
from app.modules.auth.otp import OtpService, challenge_view
from app.modules.notifications.service import NotificationService

TYPES = ("hero", "home_categories")


def content_hash(content: Any) -> str:
    import hashlib
    import json

    return hashlib.sha256(json.dumps(content, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()
DEST_TYPES = {"all", "deals", "category", "product", "url"}


def validate_hero(session: Session, content: Any) -> None:
    errs: list[dict] = []
    if not isinstance(content, dict) or not isinstance(content.get("cards"), list):
        raise unprocessable("invalid_content", "Hero content must be an object with a 'cards' list.")
    if len(content["cards"]) > 5:
        errs.append({"field": "cards", "code": "max_5", "message": "At most 5 hero cards."})
    for i, c in enumerate(content["cards"]):
        if not str(c.get("headline", "")).strip():
            errs.append({"field": f"cards.{i}.headline", "code": "required", "message": "Headline is required."})
        dest = c.get("destination") or {}
        if dest.get("type") not in DEST_TYPES:
            errs.append({"field": f"cards.{i}.destination.type", "code": "invalid", "message": f"One of {sorted(DEST_TYPES)}."})
        elif dest["type"] == "category" and not session.execute(text("SELECT 1 FROM categories WHERE slug = :s AND visible"), {"s": dest.get("value")}).first():
            errs.append({"field": f"cards.{i}.destination.value", "code": "not_found", "message": "Category does not exist or is hidden."})
        elif dest["type"] == "product" and not session.execute(text("SELECT 1 FROM products WHERE (slug = :s OR id = :s) AND publication = 'on_sale'"), {"s": dest.get("value")}).first():
            errs.append({"field": f"cards.{i}.destination.value", "code": "not_found", "message": "Product is not on sale."})
    if errs:
        raise unprocessable("invalid_content", "The hero content is not valid.", errs)


def validate_tiles(session: Session, content: Any) -> None:
    if not isinstance(content, list):
        raise unprocessable("invalid_content", "Homepage categories must be a list of tiles.")
    errs: list[dict] = []
    seen: set[str] = set()
    for i, t in enumerate(content):
        cid = t.get("categoryId")
        if not session.execute(text("SELECT 1 FROM categories WHERE id = :c AND visible"), {"c": cid}).first():
            errs.append({"field": f"{i}.categoryId", "code": "not_found", "message": "Category does not exist or is hidden."})
        if cid in seen:
            errs.append({"field": f"{i}.categoryId", "code": "duplicate", "message": "Category appears twice."})
        seen.add(cid)
    if errs:
        raise unprocessable("invalid_content", "The homepage categories are not valid.", errs)


class StorefrontAdminService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s: Session = ctx.uow.session
        self.audit = AuditService(self.s)

    def _type(self, type_: str) -> str:
        if type_ not in TYPES:
            raise not_found("unknown_storefront_type", "Type must be 'hero' or 'home_categories'.")
        return type_

    def _active(self, type_: str) -> StorefrontVersion | None:
        return self.s.execute(select(StorefrontVersion).where(StorefrontVersion.type == type_, StorefrontVersion.state == "active")).scalar_one_or_none()

    def _draft(self, type_: str) -> StorefrontVersion | None:
        return self.s.execute(select(StorefrontVersion).where(StorefrontVersion.type == type_, StorefrontVersion.state == "draft")).scalar_one_or_none()

    def _next_version(self, type_: str) -> int:
        return (self.s.execute(select(func.max(StorefrontVersion.version)).where(StorefrontVersion.type == type_)).scalar() or 0) + 1

    def _out(self, type_: str, draft: StorefrontVersion) -> dict:
        active = self._active(type_)
        return {
            "type": type_, "version": draft.version, "content": draft.content, "editedBy": draft.edited_by, "updatedAt": draft.updated_at,
            "activeVersion": active.version if active else None, "differsFromActive": (active.content != draft.content) if active else True,
        }

    def get_draft(self, type_: str) -> dict:
        type_ = self._type(type_)
        draft = self._draft(type_)
        if not draft:
            active = self._active(type_)
            content = active.content if active else ({"sectionTemplate": "classic", "cards": []} if type_ == "hero" else [])
            draft = StorefrontVersion(id=new_id("storefront"), type=type_, version=self._next_version(type_), state="draft", content=content, edited_by=self.ctx.staff.id)
            self.s.add(draft)
            self.s.flush()
        return self._out(type_, draft)

    def save_draft(self, type_: str, content: Any, expected_version: int | None) -> dict:
        type_ = self._type(type_)
        (validate_hero if type_ == "hero" else validate_tiles)(self.s, content)
        draft = self._draft(type_)
        if draft and expected_version is not None and draft.version != expected_version:
            raise ApiPrecondition()
        if not draft:
            draft = StorefrontVersion(id=new_id("storefront"), type=type_, version=self._next_version(type_), state="draft", content=content, edited_by=self.ctx.staff.id)
            self.s.add(draft)
        else:
            draft.content, draft.edited_by = content, self.ctx.staff.id
            draft.updated_at = datetime.now(timezone.utc)
        self.s.flush()
        self.audit.record(self.ctx, module="storefront", action="draft.saved", entity_type="storefront", entity_id=type_, entity_ref=f"v{draft.version}", after={"version": draft.version})
        return self._out(type_, draft)

    def discard_draft(self, type_: str) -> None:
        type_ = self._type(type_)
        draft = self._draft(type_)
        if draft:
            self.s.delete(draft)
            self.audit.record(self.ctx, module="storefront", action="draft.discarded", entity_type="storefront", entity_id=type_, entity_ref=f"v{draft.version}")
            self.s.flush()

    def request_apply_otp(self, type_: str) -> dict:
        type_ = self._type(type_)
        draft = self._draft(type_)
        if not draft:
            raise not_found("no_draft", "There is no draft to apply.")
        staff = self.s.get(StaffMember, self.ctx.staff.id)
        ch = OtpService(self.s, NotificationService(self.s, self.ctx.uow)).issue(
            purpose="storefront_apply", realm="staff", email=staff.email, subject_id=staff.id, payload={"type": type_, "draftVersion": draft.version, "contentHash": content_hash(draft.content)}
        )
        self.audit.record(self.ctx, module="storefront", action="apply.otp_requested", entity_type="storefront", entity_id=type_, entity_ref=f"v{draft.version}")
        return {"challenge": challenge_view(ch), "draftVersion": draft.version}

    def apply(self, type_: str, expected_draft_version: int, challenge_id: str, code: str) -> dict:
        type_ = self._type(type_)
        draft = self._draft(type_)
        if not draft:
            raise not_found("no_draft", "There is no draft to apply.")
        if draft.version != expected_draft_version:
            raise conflict("draft_changed", "The draft was edited after you loaded it. Review it again before applying.")
        ch = OtpService(self.s, NotificationService(self.s, self.ctx.uow)).verify(challenge_id, code, purposes={"storefront_apply"})
        payload = ch.payload or {}
        if ch.subject_id != self.ctx.staff.id or payload.get("type") != type_:
            raise ApiError(400, "otp_invalid", "That code is not correct.")
        if payload.get("draftVersion") != draft.version or payload.get("contentHash") != content_hash(draft.content):
            raise conflict("draft_changed", "The draft was edited after the code was requested. Request a new code.")  # the OTP authorises exactly what was reviewed
        (validate_hero if type_ == "hero" else validate_tiles)(self.s, draft.content)
        active = self._active(type_)
        if active:
            active.state = "archived"
            self.s.flush()
        draft.state, draft.applied_by, draft.applied_at = "active", self.ctx.staff.id, datetime.now(timezone.utc)
        self.s.flush()
        self.audit.record(self.ctx, module="storefront", action="draft.applied", entity_type="storefront", entity_id=type_, entity_ref=f"v{draft.version}", before={"activeVersion": active.version if active else None}, after={"activeVersion": draft.version})
        return {"activeVersion": draft.version, "type": type_}

    def versions(self, type_: str) -> list[dict]:
        type_ = self._type(type_)
        rows = self.s.execute(select(StorefrontVersion).where(StorefrontVersion.type == type_).order_by(StorefrontVersion.version.desc())).scalars()
        return [{"version": r.version, "state": r.state, "appliedBy": r.applied_by, "appliedAt": r.applied_at, "updatedAt": r.updated_at} for r in rows]


def ApiPrecondition():
    from app.core.errors import ApiError

    return ApiError(412, "precondition_failed", "The draft was changed by someone else. Reload and try again.")
