"""Notification queue: rows are written in the business transaction and sent after commit (never inside it)."""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import UnitOfWork
from app.core.ids import new_id
from app.models_auth import Notification
from app.modules.notifications.channels import EmailChannelFactory, OutboundEmail
from app.modules.notifications.templates import SENSITIVE, render

log = logging.getLogger("zeptron.notifications")
MAX_ATTEMPTS = 5


class NotificationService:
    def __init__(self, session: Session, uow: UnitOfWork | None = None) -> None:
        self.s = session
        self.uow = uow

    def enqueue_email(self, template: str, to: str, params: dict) -> str:
        """Queue an email. If a UnitOfWork is supplied, dispatch is scheduled for after the commit."""
        render(template, params)  # fail fast on a bad template/params, inside the transaction
        n = Notification(id=new_id("notification"), template=template, channel="email", recipient=to.lower(), params=params)
        self.s.add(n)
        if self.uow is not None:
            self.uow.after_commit(dispatch_pending)
        return n.id


def dispatch_pending(limit: int = 25) -> int:
    """Send queued notifications. Safe to run concurrently (rows are claimed with SKIP LOCKED) and to retry."""
    sent = 0
    with UnitOfWork() as uow:
        s = uow.session
        rows = s.execute(select(Notification).where(Notification.status == "queued").order_by(Notification.created_at).limit(limit).with_for_update(skip_locked=True)).scalars().all()
        for n in rows:
            n.attempts += 1
            try:
                subject, text, html = render(n.template, n.params)
                result = EmailChannelFactory.create().send(OutboundEmail(to=n.recipient, subject=subject, text=text, html=html, template=n.template, params=dict(n.params)))
                n.status, n.sent_at, n.provider_message_id, n.last_error = "sent", datetime.now(timezone.utc), result.message_id, None
                _after_status(s, n, "sent")
                if n.template in SENSITIVE:
                    n.params = {"redacted": True}  # never keep OTP codes / reset links at rest after delivery
                sent += 1
            except Exception as exc:  # provider outage etc.: retry later, give up after MAX_ATTEMPTS
                log.warning("Notification %s failed (attempt %s): %s", n.id, n.attempts, exc)
                n.last_error = str(exc)[:500]
                if n.attempts >= MAX_ATTEMPTS:
                    n.status = "failed"
                    _after_status(s, n, "failed")
    return sent


def _after_status(session: Session, n: Notification, outcome: str) -> None:
    """Domain objects that wait for delivery (a recovery offer is 'sent' only once its email really went out)."""
    if n.template == "cart_offer" and n.params.get("offerId"):
        from app.models_commerce import CartOffer

        offer = session.get(CartOffer, n.params["offerId"])
        if offer is not None and offer.state in ("queued", "failed"):
            offer.state = "sent" if outcome == "sent" else "failed"
