"""Notification preferences and opt-out, push devices, offer broadcasts, delivery receipts and the outbox (FR-072, FR-089 backend, FR-071)."""
from __future__ import annotations

import hashlib
import hmac
import json
import re
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from pydantic import Field, model_validator
from sqlalchemy import func, select

from app.core.config import AppConfig
from app.core.database import UnitOfWork, get_uow
from app.core.errors import ApiError, not_found, unprocessable
from app.core.ids import new_id
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.ratelimit import rate_limit
from app.core.security import AdminContext, CustomerContext, get_customer, require_permission
from app.models_auth import Customer, Notification
from app.models_notifications import Broadcast, PushDevice
from app.modules.audit.service import AuditService
from app.modules.notifications.broadcasts import BroadcastService, available_channels, dispatch_all
from app.modules.notifications.consent import ConsentService, read_unsubscribe_token
from app.modules.notifications.service import MAX_ATTEMPTS
from app.modules.orders.router import json_response
from app.schemas import StrictModel

router = APIRouter()
Channel = Literal["email", "push", "whatsapp"]
EXPO_TOKEN = re.compile(r"^(Exponent|Expo)PushToken\[[A-Za-z0-9_\-]{6,200}\]$")


class PreferencesIn(StrictModel):
    marketing_email: bool | None = None
    marketing_push: bool | None = None
    marketing_whatsapp: bool | None = None

    @model_validator(mode="after")
    def _something(self):
        if self.marketing_email is None and self.marketing_push is None and self.marketing_whatsapp is None:
            raise ValueError("Send at least one preference.")
        return self


class DeviceIn(StrictModel):
    token: str = Field(min_length=10, max_length=250)
    platform: Literal["ios", "android", "web"]


class TokenIn(StrictModel):
    token: str = Field(min_length=10, max_length=2000)


class AudienceIn(StrictModel):
    type: Literal["all_customers", "b2c", "b2b", "recent_buyers", "wishlist_of"]
    days: int | None = Field(default=None, ge=1, le=365)
    product_id: str | None = Field(default=None, max_length=40)


class BroadcastIn(StrictModel):
    channels: list[Channel] = Field(min_length=1, max_length=3)
    audience: AudienceIn
    title: str | None = Field(default=None, min_length=3, max_length=80)
    subject: str | None = Field(default=None, min_length=3, max_length=120)
    message: str = Field(min_length=5, max_length=500)
    details: list[str] = Field(default_factory=list, max_length=6)
    valid_until: str | None = Field(default=None, max_length=60)
    cta_url: str | None = Field(default=None, max_length=300)
    deal_id: str | None = Field(default=None, max_length=40)
    coupon_id: str | None = Field(default=None, max_length=40)
    scheduled_for: datetime | None = None

    @model_validator(mode="after")
    def _unique_channels(self):
        if len(set(self.channels)) != len(self.channels):
            raise ValueError("List each channel once.")
        return self

    def as_dict(self) -> dict:
        return {**self.model_dump(), "audience": {k: v for k, v in self.audience.model_dump().items() if v is not None}, "channels": list(self.channels)}


# ───────────── customer: preferences and devices ─────────────
def _prefs_view(uow: UnitOfWork, customer_id: str) -> dict:
    consent = ConsentService(uow.session)
    return {"marketing": consent.prefs(customer_id), "availableChannels": available_channels(), "history": consent.history(customer_id),
            "note": "Order, shipping and payment messages are always sent. These choices cover offers and sales."}


@router.get("/me/notification-preferences", tags=["Notifications"], summary="Which promotional channels I have opted in to")
def get_preferences(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return json_response(_prefs_view(uow, me.id))


@router.put("/me/notification-preferences", tags=["Notifications"], summary="Opt in or out of promotions per channel; each change is recorded")
def put_preferences(dto: PreferencesIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    changes = {c: v for c, v in (("email", dto.marketing_email), ("push", dto.marketing_push), ("whatsapp", dto.marketing_whatsapp)) if v is not None}
    ConsentService(uow.session).set_prefs(me.id, changes, "profile")
    return json_response(_prefs_view(uow, me.id))


def _register(uow: UnitOfWork, owner_type: str, owner_id: str, dto: DeviceIn) -> dict:
    if not EXPO_TOKEN.match(dto.token):
        raise unprocessable("invalid_push_token", "That is not an Expo push token.", [{"field": "token", "code": "invalid", "message": "Expected ExponentPushToken[...]"}])
    s = uow.session
    device = s.execute(select(PushDevice).where(PushDevice.token == dto.token).with_for_update()).scalar_one_or_none()
    if device is None:
        device = PushDevice(id=new_id("device"), owner_type=owner_type, owner_id=owner_id, token=dto.token, platform=dto.platform)
        s.add(device)
    else:  # the same phone signed in as someone else: the token belongs to the latest owner
        device.owner_type, device.owner_id, device.platform, device.active = owner_type, owner_id, dto.platform, True
        device.last_seen_at = func.now()
    s.flush()
    return {"id": device.id, "platform": device.platform, "active": True}


def _unregister(uow: UnitOfWork, owner_type: str, owner_id: str, token: str) -> None:
    device = uow.session.execute(select(PushDevice).where(PushDevice.token == token, PushDevice.owner_type == owner_type, PushDevice.owner_id == owner_id)).scalar_one_or_none()
    if device is not None:
        device.active = False


@router.post("/me/devices", tags=["Notifications"], status_code=201, summary="Register this phone for push notifications (Expo token)", dependencies=[Depends(rate_limit("devices", 30, 600))])
def register_my_device(dto: DeviceIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return json_response(_register(uow, "customer", me.id, dto), 201)


@router.delete("/me/devices", tags=["Notifications"], status_code=204, summary="Stop push notifications to this phone (call on sign-out)")
def unregister_my_device(dto: TokenIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    _unregister(uow, "customer", me.id, dto.token)
    return Response(status_code=204)


@router.post("/admin/devices", tags=["Admin Notifications"], status_code=201, summary="Register a staff phone for alerts such as low stock")
def register_staff_device(dto: DeviceIn, ctx: AdminContext = Depends(require_permission())):
    return json_response(_register(ctx.uow, "staff", ctx.staff.id, dto), 201)


@router.delete("/admin/devices", tags=["Admin Notifications"], status_code=204)
def unregister_staff_device(dto: TokenIn, ctx: AdminContext = Depends(require_permission())):
    _unregister(ctx.uow, "staff", ctx.staff.id, dto.token)
    return Response(status_code=204)


# ───────────── unsubscribe (signed links; opening a link changes nothing) ─────────────
class UnsubscribeIn(StrictModel):
    token: str = Field(min_length=10, max_length=2000)


def _do_unsubscribe(uow: UnitOfWork, token: str) -> dict:
    customer_id, channel = read_unsubscribe_token(token)
    if uow.session.get(Customer, customer_id) is None:
        raise ApiError(400, "link_invalid", "This link or token is not valid.")
    ConsentService(uow.session).set_prefs(customer_id, {channel: False}, "unsubscribe_link")
    return {"channel": channel, "optedOut": True}


@router.get("/notifications/unsubscribe", tags=["Notifications"], summary="What an unsubscribe link is for. Changes nothing: confirm with POST")
def unsubscribe_info(token: str = Query(min_length=10, max_length=2000)):
    _, channel = read_unsubscribe_token(token)
    return json_response({"channel": channel, "confirmRequired": True})


@router.post("/notifications/unsubscribe", tags=["Notifications"], summary="Opt out of promotions on the link's channel", dependencies=[Depends(rate_limit("unsubscribe", 30, 600))])
def unsubscribe(dto: UnsubscribeIn, uow: UnitOfWork = Depends(get_uow)):
    return json_response(_do_unsubscribe(uow, dto.token))


@router.post("/notifications/unsubscribe/one-click", tags=["Notifications"], summary="List-Unsubscribe-Post (RFC 8058) target used by mail apps", dependencies=[Depends(rate_limit("unsubscribe", 30, 600))])
def unsubscribe_one_click(token: str = Query(min_length=10, max_length=2000), uow: UnitOfWork = Depends(get_uow)):
    return json_response(_do_unsubscribe(uow, token))


# ───────────── provider delivery receipts (authenticated by signature) ─────────────
@router.post("/webhooks/notifications/{provider}", tags=["Webhooks"], summary="Delivery receipts: delivered, opened, clicked, bounced, complained, failed. Signature over the exact bytes")
async def delivery_receipts(provider: str, request: Request, x_signature: str | None = Header(default=None)):
    from starlette.concurrency import run_in_threadpool

    raw = bytearray()
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > 1024 * 1024:
            raise ApiError(413, "payload_too_large", "The event is too large.")

    def work() -> dict:
        with UnitOfWork() as uow:
            return _receipts(uow, provider, bytes(raw), x_signature or "")

    return json_response(await run_in_threadpool(work))


def _receipts(uow: UnitOfWork, provider: str, raw: bytes, signature: str) -> dict:
    secret = AppConfig.get().notification_webhook_secret
    if provider != "generic":
        raise ApiError(404, "provider_not_supported", "No adapter exists for this provider.")
    expected = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest() if secret else ""
    if not secret or not signature or not hmac.compare_digest(expected, signature):
        raise ApiError(401, "unauthorized", "Invalid signature.")
    try:
        events = json.loads(raw)["events"]
        assert isinstance(events, list) and len(events) <= 1000
    except (ValueError, KeyError, AssertionError, TypeError):
        raise ApiError(400, "invalid_payload", "The event body is not valid.")
    s, consent = uow.session, ConsentService(uow.session)
    matched = unknown = 0
    for e in events:
        n = s.execute(select(Notification).where(Notification.provider_message_id == str(e.get("messageId", ""))).with_for_update()).scalars().first() if e.get("messageId") else None
        if n is None:
            unknown += 1
            continue
        matched += 1
        at = datetime.fromisoformat(e["at"]) if e.get("at") else datetime.now().astimezone()
        kind = e.get("event")
        if kind == "delivered" and n.delivered_at is None:
            n.delivered_at = at
        elif kind == "opened" and n.opened_at is None:
            n.opened_at = at
        elif kind == "clicked" and n.clicked_at is None:
            n.clicked_at = at
        elif kind == "bounced":
            n.bounced_at = n.bounced_at or at
            if e.get("bounceType", "hard") == "hard" and n.channel == "email":
                consent.suppress(n.recipient, "bounce")  # a dead address: no more promotions there
        elif kind == "complained" and n.channel == "email":
            consent.suppress(n.recipient, "complaint")
            if n.customer_id:
                consent.set_prefs(n.customer_id, {"email": False}, "complaint")
        elif kind == "failed":
            n.status, n.last_error = "failed", str(e.get("reason", "provider reported a failure"))[:500]
    return {"received": len(events), "matched": matched, "unknown": unknown}


# ───────────── admin: broadcasts (FR-072) ─────────────
def _audit(ctx: AdminContext, action: str, b: Broadcast, **after) -> None:
    AuditService(ctx.uow.session).record(ctx, module="marketing", action=action, entity_type="broadcast", entity_id=b.id, entity_ref=b.title, after={"channels": b.channels, "audience": b.audience, "audienceSize": b.audience_size, **after})


@router.post("/admin/broadcasts/preview", tags=["Admin Notifications"], summary="What each channel will say and how many customers it will reach (opted-out customers are excluded)")
def preview_broadcast(dto: BroadcastIn, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    return json_response(BroadcastService(ctx.uow.session).preview(dto.as_dict()))


@router.post("/admin/broadcasts", tags=["Admin Notifications"], status_code=201, summary="Send now, or schedule with scheduledFor. Idempotency-Key makes a repeat return the first one")
def create_broadcast(dto: BroadcastIn, idempotency_key: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("marketing.write"))):
    if idempotency_key is not None and not (8 <= len(idempotency_key) <= 128):
        raise ApiError(400, "invalid_idempotency_key", "Idempotency-Key must be 8-128 characters.")
    service = BroadcastService(ctx.uow.session)
    b, created = service.create(dto.as_dict(), ctx.staff.id, idempotency_key)
    if created:
        _audit(ctx, "broadcast.scheduled" if b.status == "scheduled" else "broadcast.sent", b, scheduledFor=b.scheduled_for.isoformat() if b.scheduled_for else None)
        if b.status == "sent":
            ctx.uow.after_commit(dispatch_all)
    return json_response(service.view(b, with_metrics=True), 201 if created else 200)


@router.get("/admin/broadcasts", tags=["Admin Notifications"], summary="Broadcast history")
def list_broadcasts(limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    rows = ctx.uow.session.execute(select(Broadcast).order_by(Broadcast.created_at.desc(), Broadcast.id.desc()).offset(off).limit(lim + 1)).scalars().all()
    service = BroadcastService(ctx.uow.session)
    return json_response({"data": [service.view(b) for b in rows[:lim]], "page": page_info(lim, off, len(rows))})


@router.get("/admin/broadcasts/{broadcast_id}", tags=["Admin Notifications"], summary="One broadcast with delivery metrics")
def get_broadcast(broadcast_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    b = ctx.uow.session.get(Broadcast, broadcast_id)
    if b is None:
        raise not_found("broadcast_not_found", "Broadcast not found.")
    return json_response(BroadcastService(ctx.uow.session).view(b, with_metrics=True))


@router.post("/admin/broadcasts/{broadcast_id}/cancel", tags=["Admin Notifications"], summary="Cancel a broadcast that has not started")
def cancel_broadcast(broadcast_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    service = BroadcastService(ctx.uow.session)
    b = service.cancel(broadcast_id)
    _audit(ctx, "broadcast.cancelled", b)
    return json_response(service.view(b))


# ───────────── admin: the outbox ─────────────
@router.get("/admin/notifications", tags=["Admin Notifications"], summary="The outbox: what was sent, what is waiting, what failed (no message bodies)")
def list_outbox(
    status: Literal["queued", "sent", "skipped", "failed"] | None = None, template: str | None = None, channel: Channel | None = None, category: Literal["transactional", "marketing"] | None = None,
    q: str | None = None, broadcast_id: str | None = Query(default=None, alias="broadcastId"), limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("notifications.manage")),
):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    stmt = select(Notification)
    for column, value in ((Notification.status, status), (Notification.template, template), (Notification.channel, channel), (Notification.category, category), (Notification.broadcast_id, broadcast_id)):
        if value:
            stmt = stmt.where(column == value)
    if q:
        stmt = stmt.where(Notification.recipient.ilike("%" + q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"))
    rows = ctx.uow.session.execute(stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).offset(off).limit(lim + 1)).scalars().all()
    data = [{"id": n.id, "template": n.template, "channel": n.channel, "category": n.category, "recipient": n.recipient, "status": n.status, "attempts": n.attempts, "lastError": n.last_error,
             "nextAttemptAt": n.next_attempt_at, "broadcastId": n.broadcast_id, "createdAt": n.created_at, "sentAt": n.sent_at, "deliveredAt": n.delivered_at, "openedAt": n.opened_at,
             "clickedAt": n.clicked_at, "bouncedAt": n.bounced_at} for n in rows[:lim]]
    return json_response({"data": data, "page": page_info(lim, off, len(rows)), "maxAttempts": MAX_ATTEMPTS})


@router.post("/admin/notifications/{notification_id}/retry", tags=["Admin Notifications"], summary="Try a failed notification again")
def retry_notification(notification_id: str, ctx: AdminContext = Depends(require_permission("notifications.manage"))):
    n = ctx.uow.session.execute(select(Notification).where(Notification.id == notification_id).with_for_update()).scalar_one_or_none()
    if n is None:
        raise not_found("notification_not_found", "Notification not found.")
    if n.status != "failed":
        raise ApiError(409, "not_failed", "Only a failed notification can be retried.")
    n.status, n.attempts, n.next_attempt_at, n.last_error = "queued", 0, None, None
    AuditService(ctx.uow.session).record(ctx, module="notifications", action="notification.retried", entity_type="notification", entity_id=n.id, entity_ref=n.template)
    ctx.uow.after_commit(dispatch_all)
    return json_response({"id": n.id, "status": n.status})

