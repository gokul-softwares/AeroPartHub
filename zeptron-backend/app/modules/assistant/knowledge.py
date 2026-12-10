"""The assistant's knowledge: a snapshot of saleable products, rebuilt only when an admin runs a sync (FR-057).

The snapshot holds descriptive facts (name, brand, category path, use case, description, model, specifications). Price and stock are
never stored in it: the assistant reads them live, so it cannot quote a stale price or promise stock that is gone. A sync first shows
what is New, Updated or Removed; the job then applies exactly the version that was previewed.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Protocol

from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.models import Category
from app.models_support import KnowledgeItem, KnowledgeSyncItem, KnowledgeSyncJob
from app.modules.catalogue.queries import base_cte

FIELD_KEYS = ("name", "brand", "category", "useCase", "description", "model", "specs")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def load_facts(session: Session) -> dict[str, dict[str, Any]]:
    """Every product a customer can buy today, as knowledge facts."""
    rows = session.execute(text(f"{base_cte(True)} SELECT id, sku, name, brand_name, category_path FROM priced ORDER BY id")).all()
    if not rows:
        return {}
    ids = [r.id for r in rows]
    names = {c.id: c.name for c in session.execute(select(Category.id, Category.name)).all()}
    extra = {r.id: r for r in session.execute(text("SELECT id, description, use_case, model_number FROM products WHERE id = ANY(:ids)"), {"ids": ids}).all()}
    specs: dict[str, list[dict[str, str]]] = {}
    for r in session.execute(text("SELECT product_id, label, value_text FROM product_specs WHERE product_id = ANY(:ids) ORDER BY product_id, sort_order, spec_key"), {"ids": ids}).all():
        specs.setdefault(r.product_id, []).append({"label": r.label, "value": r.value_text})
    facts = {}
    for r in rows:
        e = extra[r.id]
        facts[r.id] = {"sku": r.sku, "fields": {
            "name": r.name, "brand": r.brand_name, "category": [names[c] for c in r.category_path.strip("/").split("/") if c in names], "useCase": e.use_case or "",
            "description": e.description or "", "model": e.model_number or "", "specs": specs.get(r.id, []),
        }}
    return facts


def content_hash(fields: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(fields, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def compute_changes(session: Session, facts: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    known = {k.product_id: k for k in session.execute(select(KnowledgeItem)).scalars()}
    changes = []
    for pid, f in facts.items():
        k = known.get(pid)
        if k is None:
            changes.append({"productId": pid, "sku": f["sku"], "name": f["fields"]["name"], "changeType": "new", "changedFields": list(FIELD_KEYS), "payload": f})
        elif k.content_hash != content_hash(f["fields"]):
            changed = [key for key in FIELD_KEYS if k.fields.get(key) != f["fields"].get(key)]
            changes.append({"productId": pid, "sku": f["sku"], "name": f["fields"]["name"], "changeType": "updated", "changedFields": changed, "payload": f})
    for pid, k in known.items():
        if pid not in facts:
            changes.append({"productId": pid, "sku": k.sku, "name": k.fields.get("name", k.sku), "changeType": "removed", "changedFields": [], "payload": None})
    return changes


def catalogue_version(session: Session, facts: dict[str, dict[str, Any]], changes: list[dict[str, Any]]) -> str:
    """Identifies the catalogue as the sync would see it. It changes whenever anything a sync would apply changes."""
    parts = sorted([f"{pid}:{content_hash(f['fields'])}" for pid, f in facts.items()] + [f"-{c['productId']}" for c in changes if c["changeType"] == "removed"])
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()[:24]


class KnowledgeIndexer(Protocol):
    """Where the knowledge lives. `local` is a database table; an external search or vector service is another adapter."""

    def index(self, session: Session, product_id: str, sku: str, fields: dict[str, Any], content_hash: str, job_id: str) -> None: ...

    def remove(self, session: Session, product_id: str) -> None: ...


class LocalIndexer:
    def index(self, session: Session, product_id: str, sku: str, fields: dict[str, Any], content_hash: str, job_id: str) -> None:
        item = session.get(KnowledgeItem, product_id)
        if item is None:
            session.add(KnowledgeItem(product_id=product_id, sku=sku, fields=fields, content_hash=content_hash, sync_job_id=job_id))
        else:
            item.sku, item.fields, item.content_hash, item.sync_job_id, item.indexed_at = sku, fields, content_hash, job_id, utcnow()
        session.flush()

    def remove(self, session: Session, product_id: str) -> None:
        item = session.get(KnowledgeItem, product_id)
        if item is not None:
            session.delete(item)
            session.flush()


class KnowledgeIndexerFactory:
    _registry = {"local": lambda: LocalIndexer()}

    @classmethod
    def create(cls) -> KnowledgeIndexer:
        key = AppConfig.get().knowledge_indexer.lower()
        if key not in cls._registry:
            raise RuntimeError(f"Unknown KNOWLEDGE_INDEXER '{key}'. Use one of: {', '.join(cls._registry)}.")
        return cls._registry[key]()

    @classmethod
    def register(cls, key: str, creator) -> None:
        cls._registry[key] = creator

    @classmethod
    def unregister(cls, key: str) -> None:
        cls._registry.pop(key, None)


def job_view(job: KnowledgeSyncJob, session: Session | None = None, *, with_items: bool = False) -> dict[str, Any]:
    view = {
        "id": job.id, "status": job.status, "catalogueVersion": job.catalogue_version, "retryOf": job.retry_of, "error": job.error,
        "counts": {"new": job.new_count, "updated": job.updated_count, "removed": job.removed_count, "indexed": job.indexed_count, "failed": job.failed_count},
        "createdAt": job.created_at, "startedAt": job.started_at, "finishedAt": job.finished_at,
    }
    if session is not None:
        rows = session.execute(select(KnowledgeSyncItem).where(KnowledgeSyncItem.job_id == job.id).order_by(KnowledgeSyncItem.name)).scalars().all()
        view["progress"] = {"total": len(rows), "done": sum(1 for r in rows if r.result != "pending")}
        if with_items:
            view["items"] = [{"productId": r.product_id, "sku": r.sku, "name": r.name, "changeType": r.change_type, "changedFields": r.changed_fields, "result": r.result, "error": r.error} for r in rows]
    return view


class KnowledgeSyncService:
    def __init__(self, session: Session) -> None:
        self.s = session

    def last_job(self) -> KnowledgeSyncJob | None:
        return self.s.execute(select(KnowledgeSyncJob).order_by(KnowledgeSyncJob.created_at.desc()).limit(1)).scalar_one_or_none()

    def preview(self) -> dict[str, Any]:
        facts = load_facts(self.s)
        changes = compute_changes(self.s, facts)
        last = self.s.execute(select(KnowledgeSyncJob).where(KnowledgeSyncJob.status == "completed").order_by(KnowledgeSyncJob.finished_at.desc()).limit(1)).scalar_one_or_none()
        active = self.s.execute(select(KnowledgeSyncJob).where(KnowledgeSyncJob.status.in_(("queued", "running")))).scalar_one_or_none()
        counts = {t: sum(1 for c in changes if c["changeType"] == t) for t in ("new", "updated", "removed")}
        return {
            "catalogueVersion": catalogue_version(self.s, facts, changes), "counts": counts, "upToDate": not changes, "snapshotSize": self.s.execute(select(text("count(*)")).select_from(KnowledgeItem)).scalar_one(),
            "saleableProducts": len(facts), "items": [{k: v for k, v in c.items() if k != "payload"} for c in changes], "lastCompletedSync": job_view(last) if last else None,
            "activeJob": job_view(active, self.s) if active else None,
        }

    def _check_free(self) -> None:
        if self.s.execute(select(KnowledgeSyncJob.id).where(KnowledgeSyncJob.status.in_(("queued", "running")))).first():
            raise conflict("sync_running", "A knowledge sync is already in progress.")

    def create_job(self, expected_version: str, requested_by: str | None) -> KnowledgeSyncJob:
        self._check_free()
        facts = load_facts(self.s)
        changes = compute_changes(self.s, facts)
        if catalogue_version(self.s, facts, changes) != expected_version:
            raise conflict("catalogue_changed", "The catalogue changed since you reviewed it. Review the changes again.")
        if not changes:
            raise unprocessable("nothing_to_sync", "The assistant already has the latest product data.")
        job = KnowledgeSyncJob(
            id=new_id("knowledge_job"), status="queued", catalogue_version=expected_version, requested_by=requested_by,
            new_count=sum(c["changeType"] == "new" for c in changes), updated_count=sum(c["changeType"] == "updated" for c in changes), removed_count=sum(c["changeType"] == "removed" for c in changes),
        )
        try:
            with self.s.begin_nested():
                self.s.add(job)
                self.s.flush()
        except IntegrityError:
            raise conflict("sync_running", "A knowledge sync is already in progress.")
        for c in changes:
            self.s.add(KnowledgeSyncItem(id=new_id("knowledge_item"), job_id=job.id, product_id=c["productId"], sku=c["sku"], name=c["name"], change_type=c["changeType"], changed_fields=c["changedFields"], payload=c["payload"]))
        self.s.flush()
        return job

    def retry(self, job_id: str, requested_by: str | None) -> KnowledgeSyncJob:
        """Re-index only what the failed job did not finish."""
        old = self.s.get(KnowledgeSyncJob, job_id)
        if old is None:
            raise not_found("job_not_found", "Sync job not found.")
        if old.status != "failed":
            raise conflict("job_not_failed", "Only a failed sync can be retried.")
        self._check_free()
        todo = list(self.s.execute(select(KnowledgeSyncItem).where(KnowledgeSyncItem.job_id == old.id, KnowledgeSyncItem.result != "indexed")).scalars())
        job = KnowledgeSyncJob(
            id=new_id("knowledge_job"), status="queued", catalogue_version=old.catalogue_version, requested_by=requested_by, retry_of=old.id,
            new_count=sum(i.change_type == "new" for i in todo), updated_count=sum(i.change_type == "updated" for i in todo), removed_count=sum(i.change_type == "removed" for i in todo),
        )
        try:
            with self.s.begin_nested():
                self.s.add(job)
                self.s.flush()
        except IntegrityError:
            raise conflict("sync_running", "A knowledge sync is already in progress.")
        for i in todo:
            self.s.add(KnowledgeSyncItem(id=new_id("knowledge_item"), job_id=job.id, product_id=i.product_id, sku=i.sku, name=i.name, change_type=i.change_type, changed_fields=i.changed_fields, payload=i.payload))
        self.s.flush()
        return job


def process_job(job_id: str) -> str:
    """Run a queued job (called after the request returns, or by `python -m app.cli run-knowledge-sync`). Returns the final status."""
    with UnitOfWork() as uow:
        job = uow.session.execute(select(KnowledgeSyncJob).where(KnowledgeSyncJob.id == job_id).with_for_update()).scalar_one_or_none()
        if job is None or job.status != "queued":
            return job.status if job else "missing"
        job.status, job.started_at = "running", utcnow()
    with UnitOfWork() as uow:
        s = uow.session
        job = s.get(KnowledgeSyncJob, job_id)
        indexer = KnowledgeIndexerFactory.create()
        indexed = failed = 0
        for item in s.execute(select(KnowledgeSyncItem).where(KnowledgeSyncItem.job_id == job_id, KnowledgeSyncItem.result == "pending").order_by(KnowledgeSyncItem.id)).scalars():
            try:
                with s.begin_nested():
                    if item.change_type == "removed":
                        indexer.remove(s, item.product_id)
                    else:
                        indexer.index(s, item.product_id, item.sku, item.payload["fields"], content_hash(item.payload["fields"]), job_id)
                item.result, item.error = "indexed", None
                indexed += 1
            except Exception as exc:  # one bad item must not stop the rest; it is retried later
                item.result, item.error = "failed", str(exc)[:300]
                failed += 1
        job.indexed_count, job.failed_count, job.finished_at = indexed, failed, utcnow()
        job.status = "failed" if failed else "completed"
        if failed:
            job.error = f"{failed} item(s) could not be indexed."
        return job.status


def fail_stale_jobs() -> int:
    """A job stuck in `running` (the process died) would block every later sync: mark it failed so it can be retried."""
    cutoff = utcnow() - timedelta(minutes=AppConfig.get().knowledge_stale_job_minutes)
    with UnitOfWork() as uow:
        stale = uow.session.execute(select(KnowledgeSyncJob).where(KnowledgeSyncJob.status == "running", KnowledgeSyncJob.started_at < cutoff).with_for_update(skip_locked=True)).scalars().all()
        for job in stale:
            job.status, job.finished_at, job.error = "failed", utcnow(), "Interrupted before it finished."
        return len(stale)


def run_queued_jobs() -> int:
    fail_stale_jobs()
    with UnitOfWork() as uow:
        ids = list(uow.session.execute(select(KnowledgeSyncJob.id).where(KnowledgeSyncJob.status == "queued").order_by(KnowledgeSyncJob.created_at)).scalars())
    for job_id in ids:
        process_job(job_id)
    return len(ids)


def build_initial_snapshot(session: Session) -> int:
    """Development and first-run helper: index every saleable product at once, recorded as a completed job."""
    facts = load_facts(session)
    changes = compute_changes(session, facts)
    if not changes:
        return 0
    job = KnowledgeSyncJob(id=new_id("knowledge_job"), status="completed", catalogue_version=catalogue_version(session, facts, changes), new_count=len(changes), indexed_count=len(changes), started_at=utcnow(), finished_at=utcnow())
    session.add(job)
    session.flush()
    indexer = KnowledgeIndexerFactory.create()
    for c in changes:
        if c["changeType"] == "removed":
            indexer.remove(session, c["productId"])
        else:
            indexer.index(session, c["productId"], c["sku"], c["payload"]["fields"], content_hash(c["payload"]["fields"]), job.id)
        session.add(KnowledgeSyncItem(id=new_id("knowledge_item"), job_id=job.id, product_id=c["productId"], sku=c["sku"], name=c["name"], change_type=c["changeType"], changed_fields=c["changedFields"], payload=None, result="indexed"))
    session.flush()
    return len(changes)
