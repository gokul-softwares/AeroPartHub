"""Compliance & Legal: policy pages, DGCA settings, and customer privacy rights (FR-056, FR-077..FR-080)."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, Depends
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import Field

from app.core.database import UnitOfWork, get_uow
from app.core.ratelimit import rate_limit
from app.core.security import AdminContext, CustomerContext, get_customer, require_permission
from app.modules.compliance.dgca import AdminComplianceService
from app.modules.compliance.policies import AdminPolicyService, PublicPolicyService
from app.modules.compliance.privacy import AdminPrivacyService, CustomerPrivacyService, export_data
from app.schemas import StrictModel

router = APIRouter()


def _json(data: Any, status: int = 200) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    return resp


class DraftIn(StrictModel):
    title: str = Field(min_length=3, max_length=120)
    body: str = Field(min_length=20, max_length=60000)
    effective_on: date | None = None
    change_note: str = Field(default="", max_length=300)


class PublishIn(StrictModel):
    legal_reviewed_by: str = Field(min_length=2, max_length=120)
    legal_reviewed_on: date


class DgcaIn(StrictModel):
    dgca_category_slugs: list[str] = Field(max_length=10)
    dgca_default_note: str = Field(min_length=20, max_length=2000)


class ErasureIn(StrictModel):
    reason: str = Field(default="", max_length=1000)
    confirm: Literal[True]


class RejectIn(StrictModel):
    note: str = Field(min_length=3, max_length=500)


# ───────────── public pages ─────────────
@router.get("/policies", tags=["Policies"], summary="Published policy pages with their links and last-updated dates (footer, product page, checkout)")
def policies(uow: UnitOfWork = Depends(get_uow)):
    return _json({"data": PublicPolicyService(uow.session).listing()})


@router.get("/policies/{slug}", tags=["Policies"], summary="One policy page: text, last-updated date, and the live facts it must agree with (privacy, returns, shipping)")
def policy(slug: str, uow: UnitOfWork = Depends(get_uow)):
    return _json(PublicPolicyService(uow.session).get(slug))


# ───────────── customer rights ─────────────
@router.get("/me/data-export", tags=["Privacy"], summary="Download everything we hold about me (JSON)", dependencies=[Depends(rate_limit("data_export", 5, 3600))])
def data_export(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    resp = _json(export_data(uow.session, me.id))
    resp.headers["Content-Disposition"] = 'attachment; filename="zeptron-my-data.json"'
    return resp


@router.post("/me/privacy-requests", tags=["Privacy"], status_code=201, summary="Ask for my account data to be erased (completed within 30 days)", dependencies=[Depends(rate_limit("privacy_request", 5, 3600))])
def request_erasure(dto: ErasureIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json(CustomerPrivacyService(uow.session, uow).request_erasure(me.id, dto.reason), 201)


@router.get("/me/privacy-requests", tags=["Privacy"])
def my_requests(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json({"data": CustomerPrivacyService(uow.session).mine(me.id)})


# ───────────── admin ─────────────
@router.get("/admin/policies", tags=["Admin Compliance"], summary="Each page with its published version and draft; flags pages not yet legally reviewed")
def admin_policies(ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json({"data": AdminPolicyService(ctx).overview()})


@router.get("/admin/policies/{slug}/starter", tags=["Admin Compliance"], summary="Plain starter wording to begin from (not legal advice)")
def admin_starter(slug: str, ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json(AdminPolicyService(ctx).starter_text(slug))


@router.get("/admin/policies/{slug}/versions", tags=["Admin Compliance"])
def admin_versions(slug: str, ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json({"data": AdminPolicyService(ctx).versions(slug)})


@router.get("/admin/policies/{slug}/versions/{number}", tags=["Admin Compliance"])
def admin_version(slug: str, number: int, ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json(AdminPolicyService(ctx).version(slug, number))


@router.put("/admin/policies/{slug}/draft", tags=["Admin Compliance"], summary="Create or replace the draft (the published page does not change)")
def admin_draft(slug: str, dto: DraftIn, ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json(AdminPolicyService(ctx).save_draft(slug, dto.title.strip(), dto.body, dto.effective_on, dto.change_note))


@router.delete("/admin/policies/{slug}/draft", tags=["Admin Compliance"], status_code=204)
def admin_discard(slug: str, ctx: AdminContext = Depends(require_permission("policies.write"))):
    AdminPolicyService(ctx).discard_draft(slug)


@router.post("/admin/policies/{slug}/publish", tags=["Admin Compliance"], summary="Publish the draft after legal review (name and date of the reviewer are recorded; the old version is archived)")
def admin_publish(slug: str, dto: PublishIn, ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json(AdminPolicyService(ctx).publish(slug, dto.legal_reviewed_by, dto.legal_reviewed_on))


@router.get("/admin/compliance/dgca", tags=["Admin Compliance"], summary="Which categories carry a DGCA notice, and the default text")
def admin_dgca(ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json(AdminComplianceService(ctx).get())


@router.put("/admin/compliance/dgca", tags=["Admin Compliance"])
def admin_dgca_save(dto: DgcaIn, ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json(AdminComplianceService(ctx).save(dto.dgca_category_slugs, dto.dgca_default_note))


@router.get("/admin/compliance/dgca/gaps", tags=["Admin Compliance"], summary="Drone products without their own DGCA note (they show the default notice)")
def admin_dgca_gaps(ctx: AdminContext = Depends(require_permission("policies.write"))):
    return _json({"data": AdminComplianceService(ctx).gaps()})


@router.get("/admin/privacy-requests", tags=["Admin Compliance"])
def admin_privacy(status: Literal["requested", "completed", "rejected"] | None = None, ctx: AdminContext = Depends(require_permission("privacy.manage"))):
    return _json({"data": AdminPrivacyService(ctx).list(status)})


@router.get("/admin/privacy-requests/{request_id}/blockers", tags=["Admin Compliance"], summary="Open orders, replacements and tickets that must finish before erasure")
def admin_blockers(request_id: str, ctx: AdminContext = Depends(require_permission("privacy.manage"))):
    svc = AdminPrivacyService(ctx)
    r = svc._open(request_id)
    return _json({"data": svc.blockers(r.customer_id) if r.customer_id else []})


@router.post("/admin/privacy-requests/{request_id}/fulfil", tags=["Admin Compliance"], summary="Erase the customer's personal data (orders and invoices are kept as the law requires)")
def admin_fulfil(request_id: str, ctx: AdminContext = Depends(require_permission("privacy.manage"))):
    return _json(AdminPrivacyService(ctx).fulfil(request_id))


@router.post("/admin/privacy-requests/{request_id}/reject", tags=["Admin Compliance"])
def admin_reject(request_id: str, dto: RejectIn, ctx: AdminContext = Depends(require_permission("privacy.manage"))):
    return _json(AdminPrivacyService(ctx).reject(request_id, dto.note))
