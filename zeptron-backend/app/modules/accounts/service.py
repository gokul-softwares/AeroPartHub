"""Customer profile, address book, wishlist and the Business Buyer auto-tag (FR-027, FR-028)."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.models import Product
from app.models_auth import Address, Customer, WishlistItem
from app.modules.accounts.india import is_valid_gstin, normalise_phone, resolve_state, PIN_RE
from app.modules.auth.service import customer_view
from app.modules.catalogue import queries as q
from app.modules.catalogue.service import CatalogueService

MAX_ADDRESSES = 10


def address_view(a: Address) -> dict:
    return {
        "id": a.id, "recipient": a.recipient, "phone": a.phone, "line1": a.line1, "line2": a.line2, "city": a.city, "state": a.state,
        "stateCode": a.state_code, "postalCode": a.postal_code, "type": a.type, "isDefault": a.is_default,
    }


class AccountService:
    def __init__(self, session: Session, customer_id: str) -> None:
        self.s = session
        self.cid = customer_id

    def customer(self) -> Customer:
        return self.s.get(Customer, self.cid)

    # ── profile ──
    def update_profile(self, data: dict) -> dict:
        c = self.customer()
        if "full_name" in data and data["full_name"] is not None:
            name = " ".join(data["full_name"].split())
            if len(name) < 2:
                raise unprocessable("validation_failed", "Full name is required.", [{"field": "fullName", "code": "required", "message": "Enter your full name."}])
            c.full_name = name[:100]
        for field, label in (("phone", "phone"), ("alternate_phone", "alternatePhone")):
            if field in data:
                raw = data[field]
                if raw in (None, ""):
                    setattr(c, field, None)
                else:
                    phone = normalise_phone(raw)
                    if not phone:
                        raise unprocessable("invalid_phone", "Enter a valid phone number.", [{"field": label, "code": "invalid", "message": "10-digit mobile number, optionally with +91."}])
                    setattr(c, field, phone)
        if data.get("notification_channel"):
            c.notification_channel = data["notification_channel"]
        c.version += 1
        return customer_view(c)

    # ── business buyer tag (FR-028) ──
    def record_gst_purchase(self, gstin: str) -> dict:
        """Called by checkout when a customer supplies a GSTIN: validates it and tags the account as a Business Buyer."""
        g = (gstin or "").strip().upper()
        if not is_valid_gstin(g):
            raise unprocessable("gstin_invalid", "Enter a valid 15-character GSTIN.", [{"field": "gstin", "code": "invalid", "message": "Check the GSTIN and try again."}])
        c = self.customer()
        c.gstin, c.account_type, c.version = g, "b2b", c.version + 1
        return customer_view(c)

    # ── addresses ──
    def list_addresses(self) -> list[dict]:
        rows = self.s.execute(select(Address).where(Address.customer_id == self.cid, Address.deleted_at.is_(None)).order_by(Address.is_default.desc(), Address.created_at)).scalars()
        return [address_view(a) for a in rows]

    def _get_address(self, address_id: str) -> Address:
        a = self.s.get(Address, address_id)
        if not a or a.customer_id != self.cid or a.deleted_at is not None:
            raise not_found("address_not_found", "Address not found.")  # 404, never 403: do not reveal other customers' ids
        return a

    def _validated(self, data: dict) -> dict:
        errors = []
        state = resolve_state(data["state"])
        if not state:
            errors.append({"field": "state", "code": "unknown_state", "message": "Choose a valid Indian state or union territory."})
        if not PIN_RE.match(data["postal_code"].strip()):
            errors.append({"field": "postalCode", "code": "invalid", "message": "Enter a 6-digit PIN code."})
        phone = normalise_phone(data["phone"])
        if not phone:
            errors.append({"field": "phone", "code": "invalid", "message": "Enter a valid phone number."})
        if errors:
            raise unprocessable("invalid_address", "Please correct the address.", errors)
        return {**data, "state": state[0], "state_code": state[1], "phone": phone, "postal_code": data["postal_code"].strip()}

    def create_address(self, data: dict) -> dict:
        count = self.s.execute(select(func.count()).select_from(Address).where(Address.customer_id == self.cid, Address.deleted_at.is_(None))).scalar_one()
        if count >= MAX_ADDRESSES:
            raise conflict("address_limit", f"You can save up to {MAX_ADDRESSES} addresses.")
        v = self._validated(data)
        make_default = bool(v.pop("is_default", False)) or count == 0  # the first address is the default
        a = Address(id=new_id("address"), customer_id=self.cid, is_default=False, **v)
        self.s.add(a)
        self.s.flush()
        if make_default:
            self._set_default(a)
        return address_view(a)

    def update_address(self, address_id: str, data: dict) -> dict:
        a = self._get_address(address_id)
        merged = {"recipient": a.recipient, "phone": a.phone, "line1": a.line1, "line2": a.line2, "city": a.city, "state": a.state, "postal_code": a.postal_code, "type": a.type}
        merged.update({k: v for k, v in data.items() if k != "is_default" and v is not None})
        v = self._validated(merged)
        for k, val in v.items():
            setattr(a, k, val)
        if data.get("is_default"):
            self._set_default(a)
        self.s.flush()
        return address_view(a)

    def _set_default(self, a: Address) -> None:
        self.s.execute(update(Address).where(Address.customer_id == self.cid, Address.id != a.id, Address.is_default.is_(True)).values(is_default=False))
        self.s.flush()
        a.is_default = True
        self.s.flush()

    def delete_address(self, address_id: str) -> None:
        a = self._get_address(address_id)
        was_default = a.is_default
        a.deleted_at, a.is_default = datetime.now(timezone.utc), False  # soft delete: past orders hold their own snapshot
        self.s.flush()
        if was_default:
            nxt = self.s.execute(select(Address).where(Address.customer_id == self.cid, Address.deleted_at.is_(None)).order_by(Address.created_at)).scalars().first()
            if nxt:
                self._set_default(nxt)

    # ── wishlist ──
    def wishlist(self) -> dict:
        ids = list(self.s.execute(select(WishlistItem.product_id).where(WishlistItem.customer_id == self.cid).order_by(WishlistItem.added_at.desc())).scalars())
        rows = q.rows_by_ids(self.s, ids)
        visible = {r["id"] for r in rows}
        return {"data": CatalogueService(self.s).summaries(rows), "unavailableProductIds": [i for i in ids if i not in visible]}

    def add_to_wishlist(self, product_id: str) -> None:
        p = self.s.get(Product, product_id)
        if not p or p.publication != "on_sale":
            raise not_found("product_not_found", "Product not found.")
        if not self.s.get(WishlistItem, (self.cid, product_id)):
            self.s.add(WishlistItem(customer_id=self.cid, product_id=product_id))

    def remove_from_wishlist(self, product_id: str) -> None:
        item = self.s.get(WishlistItem, (self.cid, product_id))
        if item:
            self.s.delete(item)

    def merge_wishlist(self, product_ids: list[str]) -> None:
        for pid in dict.fromkeys(product_ids[:100]):
            p = self.s.get(Product, pid)
            if p and p.publication == "on_sale" and not self.s.get(WishlistItem, (self.cid, pid)):
                self.s.add(WishlistItem(customer_id=self.cid, product_id=pid))
