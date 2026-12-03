"""Courier tracking into the order record (FR-039, FR-049, FR-051): a poller and a webhook feed the same code path.

Both turn carrier scans (already in our vocabulary, via the adapter) into `OrderWorkflowService.record_shipment_event`, which stores
each scan once, never moves a shipment backwards and marks the order delivered. Scans are untrusted: duplicates, late and
out-of-order events are normal, and an event with an impossible time is skipped rather than failing the batch.
"""
from __future__ import annotations

import hmac
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import ApiError
from app.models_orders import Shipment
from app.modules.orders.service import OrderWorkflowService
from app.modules.orders.workflow import Actor
from app.modules.shipping.carriers import ShippingCarrier, ShippingCarrierFactory, TrackEvent

FINAL = ("delivered", "rto")


def _record(service: OrderWorkflowService, shipment_id: str, event: TrackEvent) -> int:
    # the carrier's own id when it sends one, otherwise (status, timestamp) as the design notes describe
    event_id = event.event_id or f"{event.status}:{event.occurred_at.astimezone(timezone.utc).isoformat()}"
    try:
        with service.s.begin_nested():
            stored = service.record_shipment_event(shipment_id, event.status, occurred_at=event.occurred_at, location=event.location, note=event.note, source="carrier", source_event_id=event_id)
    except ApiError:
        return 0  # impossible time or unknown shipment: skip this scan, keep the rest
    return 1 if stored else 0


def sync_shipment(service: OrderWorkflowService, shipment: Shipment, carrier: ShippingCarrier) -> int:
    """Pull one shipment's scans from the courier. Returns how many were new."""
    events = carrier.track(shipment.awb)
    shipment.last_polled_at = datetime.now(timezone.utc)
    return sum(_record(service, shipment.id, e) for e in sorted(events, key=lambda e: e.occurred_at) if e.awb == shipment.awb)


def poll_open_shipments(limit: int | None = None) -> int:
    """Fallback for missed webhooks (run every ~30 minutes): oldest-polled open shipments first. Returns the number of new scans."""
    with UnitOfWork() as uow:
        carrier = ShippingCarrierFactory.create(uow.session)
        if not carrier.supports_booking:
            return 0
        stmt = (
            select(Shipment.id).where(Shipment.carrier == carrier.code, Shipment.status.not_in(FINAL))
            .order_by(Shipment.last_polled_at.asc().nullsfirst(), Shipment.created_at).limit(limit or AppConfig.get().shipment_poll_limit)
        )
        ids = list(uow.session.execute(stmt).scalars())
        service, new = OrderWorkflowService(uow, Actor.system()), 0
        for shipment_id in ids:
            shipment = uow.session.get(Shipment, shipment_id)
            try:
                with uow.session.begin_nested():
                    new += sync_shipment(service, shipment, carrier)
            except ApiError:
                shipment.last_polled_at = datetime.now(timezone.utc)  # courier unavailable: rotate on, retry next run
        return new


def handle_carrier_webhook(session: Session, uow: UnitOfWork, raw_body: bytes, key: str) -> dict[str, Any]:
    """Authenticated by a shared secret (and the courier's IP allow-list at the proxy, where one is published)."""
    expected = AppConfig.get().carrier_webhook_key
    if not expected or not key or not hmac.compare_digest(expected, key):
        raise ApiError(401, "unauthorized", "Invalid key.")
    carrier = ShippingCarrierFactory.create(session)
    events = carrier.parse_webhook(raw_body)
    service = OrderWorkflowService(uow, Actor.system())
    recorded = unknown = 0
    for event in sorted(events, key=lambda e: e.occurred_at):
        shipment_id = session.execute(select(Shipment.id).where(Shipment.carrier == carrier.code, Shipment.awb == event.awb)).scalar_one_or_none()
        if shipment_id is None:
            unknown += 1
            continue
        recorded += _record(service, shipment_id, event)
    return {"received": len(events), "recorded": recorded, "unknown": unknown}
