"""Assistant conversations: guests and customers chat; a customer's unresolved or staff-only question becomes a support ticket."""
from __future__ import annotations

import re
import secrets
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.security import CustomerContext
from app.models_support import ChatConversation, ChatMessage, KnowledgeItem, SupportTicket
from app.modules.assistant.engine import AssistantEngineFactory, Doc
from app.modules.catalogue import queries as catalogue_queries
from app.modules.catalogue.service import CatalogueService
from app.modules.checkout.cart import token_hash
from app.modules.orders.workflow import utcnow
from app.modules.support.tickets import TicketService

GREETING = "Hi! I'm the Zeptron product guide. Tell me what you're looking for, what you'll use it for, or your budget, and I'll suggest products from our catalogue."
UNRESOLVED_LIMIT = 2
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_text(raw: str, limit: int) -> str:
    text = CONTROL.sub("", raw).strip()
    if not text:
        raise unprocessable("message_required", "Type a message.", [{"field": "text", "code": "required", "message": "Required"}])
    if len(text) > limit:
        raise unprocessable("message_too_long", f"Messages can be up to {limit} characters.", [{"field": "text", "code": "too_long", "message": f"At most {limit} characters"}])
    return text


class AssistantService:
    def __init__(self, uow: UnitOfWork) -> None:
        self.uow = uow
        self.s: Session = uow.session
        self.cfg = AppConfig.get()
        self.catalogue = CatalogueService(self.s)

    # ── ownership ────────────────────────────────────────────────────────────
    def create(self, me: CustomerContext | None) -> tuple[ChatConversation, str | None]:
        token = None if me else secrets.token_urlsafe(32)
        conv = ChatConversation(id=new_id("conversation"), customer_id=me.id if me else None, guest_token_hash=token_hash(token) if token else None, context={})
        self.s.add(conv)
        self.s.flush()
        self._add(conv, "assistant", "text", GREETING)
        return conv, token

    def find(self, conversation_id: str, me: CustomerContext | None, token: str | None, lock: bool = False) -> ChatConversation:
        """Someone else's conversation is simply "not found"."""
        stmt = select(ChatConversation).where(ChatConversation.id == conversation_id)
        conv = self.s.execute(stmt.with_for_update() if lock else stmt).scalar_one_or_none()
        mine = conv is not None and ((me is not None and conv.customer_id == me.id) or (token and conv.guest_token_hash and conv.guest_token_hash == token_hash(token)))
        if not mine:
            raise not_found("conversation_not_found", "Conversation not found.")
        return conv

    # ── messages ─────────────────────────────────────────────────────────────
    def _add(self, conv: ChatConversation, role: str, kind: str, text: str, product_ids: list[str] | None = None) -> ChatMessage:
        conv.message_count += 1
        conv.last_activity_at = utcnow()
        msg = ChatMessage(id=new_id("chat_message"), conversation_id=conv.id, seq=conv.message_count, role=role, kind=kind, text=text, product_ids=product_ids or [])
        self.s.add(msg)
        self.s.flush()
        return msg

    def _live(self, ids: list[str]) -> dict[str, dict]:
        return {r["id"]: r for r in catalogue_queries.rows_by_ids(self.s, ids, public=True)}  # saleable right now, or absent

    def _docs(self) -> list[Doc]:
        return [Doc(k.product_id, k.fields) for k in self.s.execute(select(KnowledgeItem)).scalars()]

    def message_view(self, m: ChatMessage) -> dict[str, Any]:
        products = []
        if m.product_ids:
            rows = self._live(m.product_ids)  # re-validated every time: a product stopped since is not shown as buyable
            cards = {c.id: c for c in self.catalogue.summaries(list(rows.values()))}
            base = self.cfg.store_base_url.rstrip("/")
            products = [{**cards[pid].model_dump(by_alias=True, mode="json"), "canonicalUrl": f"{base}/products/{cards[pid].slug}"} for pid in m.product_ids if pid in cards]
        return {"id": m.id, "seq": m.seq, "role": m.role, "kind": m.kind, "text": m.text, "products": products, "createdAt": m.created_at}

    def send(self, conv: ChatConversation, raw_text: str) -> dict[str, Any]:
        text = clean_text(raw_text, self.cfg.chat_message_max_chars)
        if conv.message_count >= self.cfg.chat_max_messages:
            raise conflict("conversation_full", "This conversation is too long. Please start a new one.")
        self._add(conv, "user", "text", text)
        phone = self.cfg.support_phone
        if conv.status == "handed_off":
            ticket = self.s.get(SupportTicket, conv.ticket_id)
            reply = self._add(conv, "assistant", "text", f"Your request is with our support team as {ticket.reference}. Start a new chat to ask me something else, or call {phone}.")
            return {"message": self.message_view(reply), "handoff": None, "signInRequired": False, "conversationStatus": conv.status}

        result = AssistantEngineFactory.create().reply(text, dict(conv.context), self._docs(), self._live, phone)
        context = dict(result.context)
        context["unresolved"] = (conv.context.get("unresolved", 0) + 1) if result.kind == "no_answer" and not result.needs_staff else 0
        conv.context = context
        needs_ticket = result.needs_staff or context["unresolved"] >= UNRESOLVED_LIMIT
        if not needs_ticket:
            reply = self._add(conv, "assistant", result.kind, result.text, result.product_ids)
            return {"message": self.message_view(reply), "handoff": None, "signInRequired": False, "conversationStatus": conv.status}
        if conv.customer_id is None:  # a ticket needs someone to contact: ask the guest to sign in, and always give the phone number
            reply = self._add(conv, "assistant", "no_answer", f"{result.text} Sign in and ask again so I can raise a support ticket for you, or call us on {phone}.")
            return {"message": self.message_view(reply), "handoff": None, "signInRequired": True, "conversationStatus": conv.status}
        ticket = self._handoff(conv, result.staff_category if result.needs_staff else "product_question", text)
        reply = self._add(conv, "assistant", "handoff", self._handoff_text(ticket.reference))
        return {"message": self.message_view(reply), "handoff": {"ticketReference": ticket.reference, "contactPhone": phone}, "signInRequired": False, "conversationStatus": conv.status}

    def _handoff_text(self, reference: str) -> str:
        return f"I've passed this to our support team. Your ticket reference is {reference}. You can also call us on {self.cfg.support_phone} and quote that number."

    def _handoff(self, conv: ChatConversation, category: str, last_question: str, summary: str = ""):
        if conv.ticket_id:
            return self.s.get(SupportTicket, conv.ticket_id)
        first = self.s.execute(select(ChatMessage.text).where(ChatMessage.conversation_id == conv.id, ChatMessage.role == "user").order_by(ChatMessage.seq).limit(1)).scalar_one_or_none()
        ticket = TicketService(self.uow).create(
            conv.customer_id, source="assistant", category=category, subject=(first or last_question), message=summary or last_question, conversation=conv,
        )
        conv.ticket_id, conv.status = ticket.id, "handed_off"
        return ticket

    def handoff(self, conv: ChatConversation, me: CustomerContext, summary: str) -> dict[str, Any]:
        """The customer asks for a person. Repeating it returns the same ticket."""
        if conv.customer_id is None:  # a guest chat started before signing in: claim it with the guest token the caller proved
            conv.customer_id, conv.guest_token_hash = me.id, None
        existing = conv.ticket_id is not None
        ticket = self._handoff(conv, "other", "Customer asked for support", clean_text(summary, 1000) if summary.strip() else "")
        if not existing:
            self._add(conv, "assistant", "handoff", self._handoff_text(ticket.reference))
        return {"ticketReference": ticket.reference, "contactPhone": self.cfg.support_phone, "conversationStatus": conv.status}

    def transcript(self, conv: ChatConversation) -> dict[str, Any]:
        rows = self.s.execute(select(ChatMessage).where(ChatMessage.conversation_id == conv.id).order_by(ChatMessage.seq)).scalars()
        return {"id": conv.id, "status": conv.status, "messages": [self.message_view(m) for m in rows]}

