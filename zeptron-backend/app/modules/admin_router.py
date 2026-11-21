"""Admin routes for M01/M02. Guarded by `require_permission` (dev token until M03)."""
from __future__ import annotations

from collections import defaultdict
from typing import Any

from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from app.core.security import AdminContext, require_permission
from app.models import Brand
from app.modules.catalogue.admin_service import AdminCatalogueService
from app.modules.catalogue.service import CatalogueService
from app.modules.marketing.deals import DealService
from app.modules.storefront.admin_service import StorefrontAdminService
from app.schemas import (
    BrandCreate, BrandOut, BrandUpdate, CategoryCreate, CategoryOrderIn, CategoryUpdate, DealIn, DealUpdate, ImageOrderIn,
    PopularOrderIn, ProductCreate, ProductImageIn, ProductUpdate, RelatedProductsIn, SpecFieldIn, StorefrontDraftIn,
)

router = APIRouter(prefix="/admin")


def _json(data: Any, status: int = 200, etag: int | None = None) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    if etag is not None:
        resp.headers["ETag"] = f'"{etag}"'
    return resp


def _params(request: Request) -> dict[str, list[str]]:
    out: dict[str, list[str]] = defaultdict(list)
    for k, v in request.query_params.multi_items():
        out[k].append(v)
    return dict(out)


def _brand_out(b: Brand) -> BrandOut:
    return BrandOut(id=b.id, name=b.name, slug=b.slug, enabled=b.enabled, updated_at=b.updated_at, version=b.version)


# ───────────── products ─────────────
@router.get("/products", tags=["Admin Catalogue"])
def list_products(request: Request, ctx: AdminContext = Depends(require_permission("catalog.read"))):
    return _json(AdminCatalogueService(ctx).list_products(_params(request)))


@router.post("/products", tags=["Admin Catalogue"], status_code=201)
def create_product(dto: ProductCreate, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    out = AdminCatalogueService(ctx).create_product(dto)
    return _json(out, 201, out.version)


@router.get("/products/{product_id}", tags=["Admin Catalogue"])
def get_product(product_id: str, ctx: AdminContext = Depends(require_permission("catalog.read"))):
    out = AdminCatalogueService(ctx).get_product(product_id)
    return _json(out, etag=out.version)


@router.patch("/products/{product_id}", tags=["Admin Catalogue"])
def update_product(product_id: str, dto: ProductUpdate, if_match: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("catalog.write"))):
    out = AdminCatalogueService(ctx).update_product(product_id, dto, if_match)
    return _json(out, etag=out.version)


@router.delete("/products/{product_id}", tags=["Admin Catalogue"], status_code=204)
def delete_product(product_id: str, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    AdminCatalogueService(ctx).delete_product(product_id)
    return Response(status_code=204)


@router.post("/products/{product_id}/start-sale", tags=["Admin Catalogue"])
def start_sale(product_id: str, ctx: AdminContext = Depends(require_permission("catalog.publish"))):
    out = AdminCatalogueService(ctx).start_sale(product_id)
    return _json(out, etag=out.version)


@router.post("/products/{product_id}/stop-sale", tags=["Admin Catalogue"])
def stop_sale(product_id: str, ctx: AdminContext = Depends(require_permission("catalog.publish"))):
    out = AdminCatalogueService(ctx).stop_sale(product_id)
    return _json(out, etag=out.version)


@router.post("/products/{product_id}/images", tags=["Admin Catalogue"], status_code=201)
def add_image(product_id: str, dto: ProductImageIn, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    return _json(AdminCatalogueService(ctx).add_image(product_id, dto), 201)


@router.put("/products/{product_id}/images/order", tags=["Admin Catalogue"])
def reorder_images(product_id: str, dto: ImageOrderIn, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    return _json(AdminCatalogueService(ctx).reorder_images(product_id, dto.ordered_media_ids))


@router.delete("/products/{product_id}/images/{media_id}", tags=["Admin Catalogue"])
def remove_image(product_id: str, media_id: str, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    return _json(AdminCatalogueService(ctx).remove_image(product_id, media_id))


@router.put("/products/{product_id}/related", tags=["Admin Catalogue"])
def set_related(product_id: str, dto: RelatedProductsIn, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    return _json(AdminCatalogueService(ctx).set_related(product_id, dto.product_ids))


# ───────────── categories ─────────────
@router.get("/categories", tags=["Admin Catalogue"])
def list_categories(ctx: AdminContext = Depends(require_permission("catalog.read"))):
    return _json({"data": AdminCatalogueService(ctx).list_categories()})


@router.post("/categories", tags=["Admin Catalogue"], status_code=201)
def create_category(dto: CategoryCreate, ctx: AdminContext = Depends(require_permission("category.write"))):
    out = AdminCatalogueService(ctx).create_category(dto)
    return _json(out, 201, out.version)


@router.put("/categories/order", tags=["Admin Catalogue"], status_code=204)
def reorder_categories(dto: CategoryOrderIn, ctx: AdminContext = Depends(require_permission("category.write"))):
    AdminCatalogueService(ctx).reorder_categories(dto)
    return Response(status_code=204)


@router.patch("/categories/{category_id}", tags=["Admin Catalogue"])
def update_category(category_id: str, dto: CategoryUpdate, if_match: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("category.write"))):
    out = AdminCatalogueService(ctx).update_category(category_id, dto, if_match)
    return _json(out, etag=out.version)


@router.delete("/categories/{category_id}", tags=["Admin Catalogue"], status_code=204)
def delete_category(category_id: str, ctx: AdminContext = Depends(require_permission("category.write"))):
    AdminCatalogueService(ctx).delete_category(category_id)
    return Response(status_code=204)


@router.put("/categories/{category_id}/spec-fields", tags=["Admin Catalogue"])
def set_spec_fields(category_id: str, fields: list[SpecFieldIn], if_match: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("category.write"))):
    out = AdminCatalogueService(ctx).set_spec_fields(category_id, fields, if_match)
    return _json(out, etag=out.version)


# ───────────── brands ─────────────
@router.get("/brands", tags=["Admin Catalogue"])
def list_brands(ctx: AdminContext = Depends(require_permission("catalog.read"))):
    return _json({"data": CatalogueService(ctx.uow.session).brands(include_disabled=True)})


@router.post("/brands", tags=["Admin Catalogue"], status_code=201)
def create_brand(dto: BrandCreate, ctx: AdminContext = Depends(require_permission("brand.write"))):
    b = AdminCatalogueService(ctx).create_brand(dto)
    return _json(_brand_out(b), 201, b.version)


@router.patch("/brands/{brand_id}", tags=["Admin Catalogue"])
def update_brand(brand_id: str, dto: BrandUpdate, if_match: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("brand.write"))):
    b = AdminCatalogueService(ctx).update_brand(brand_id, dto, if_match)
    return _json(_brand_out(b), etag=b.version)


@router.delete("/brands/{brand_id}", tags=["Admin Catalogue"], status_code=204)
def delete_brand(brand_id: str, ctx: AdminContext = Depends(require_permission("brand.write"))):
    AdminCatalogueService(ctx).delete_brand(brand_id)
    return Response(status_code=204)


# ───────────── deals ─────────────
@router.get("/deals", tags=["Admin Marketing"])
def list_deals(state: str | None = None, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    return _json({"data": DealService(ctx).list(state)})


@router.post("/deals", tags=["Admin Marketing"], status_code=201)
def create_deal(dto: DealIn, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    out = DealService(ctx).create(dto)
    return _json(out, 201, out.version)


@router.patch("/deals/{deal_id}", tags=["Admin Marketing"])
def update_deal(deal_id: str, dto: DealUpdate, if_match: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("marketing.write"))):
    out = DealService(ctx).update(deal_id, dto, if_match)
    return _json(out, etag=out.version)


@router.post("/deals/{deal_id}/activate", tags=["Admin Marketing"])
def activate_deal(deal_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    out = DealService(ctx).set_active(deal_id, True)
    return _json(out, etag=out.version)


@router.post("/deals/{deal_id}/deactivate", tags=["Admin Marketing"])
def deactivate_deal(deal_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    out = DealService(ctx).set_active(deal_id, False)
    return _json(out, etag=out.version)


@router.delete("/deals/{deal_id}", tags=["Admin Marketing"], status_code=204)
def delete_deal(deal_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    DealService(ctx).delete(deal_id)
    return Response(status_code=204)


# ───────────── storefront ─────────────
@router.put("/storefront/popular-products", tags=["Admin Storefront"])
def set_popular(dto: PopularOrderIn, ctx: AdminContext = Depends(require_permission("storefront.draft.write"))):
    return _json({"orderedProductIds": AdminCatalogueService(ctx).set_popular_order(dto.ordered_product_ids)})


@router.get("/storefront/drafts/{type_}", tags=["Admin Storefront"])
def get_draft(type_: str, ctx: AdminContext = Depends(require_permission("storefront.draft.write"))):
    return _json(StorefrontAdminService(ctx).get_draft(type_))


@router.put("/storefront/drafts/{type_}", tags=["Admin Storefront"])
def save_draft(type_: str, dto: StorefrontDraftIn, if_match: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("storefront.draft.write"))):
    from app.modules.catalogue.admin_service import parse_if_match

    return _json(StorefrontAdminService(ctx).save_draft(type_, dto.content, parse_if_match(if_match) if if_match else None))


@router.delete("/storefront/drafts/{type_}", tags=["Admin Storefront"], status_code=204)
def discard_draft(type_: str, ctx: AdminContext = Depends(require_permission("storefront.draft.write"))):
    StorefrontAdminService(ctx).discard_draft(type_)
    return Response(status_code=204)


@router.post("/storefront/drafts/{type_}/apply/request", tags=["Admin Storefront"], status_code=202, summary="Email an OTP to the acting staff member")
def request_apply(type_: str, ctx: AdminContext = Depends(require_permission("storefront.apply"))):
    return _json(StorefrontAdminService(ctx).request_apply_otp(type_), 202)


@router.post("/storefront/drafts/{type_}/apply", tags=["Admin Storefront"], summary="Publish the draft (needs the emailed OTP)")
def apply_draft(type_: str, body: dict, ctx: AdminContext = Depends(require_permission("storefront.apply"))):
    from app.core.errors import unprocessable

    version, cid, code = body.get("expectedDraftVersion"), body.get("challengeId"), body.get("code")
    missing = [k for k, v, t in (("expectedDraftVersion", version, int), ("challengeId", cid, str), ("code", code, str)) if not isinstance(v, t)]
    if missing:
        raise unprocessable("validation_failed", "expectedDraftVersion, challengeId and code are required.", [{"field": m, "code": "required", "message": "Required."} for m in missing])
    return _json(StorefrontAdminService(ctx).apply(type_, version, cid, code))


@router.get("/storefront/versions/{type_}", tags=["Admin Storefront"])
def storefront_versions(type_: str, ctx: AdminContext = Depends(require_permission("storefront.draft.write"))):
    return _json({"data": StorefrontAdminService(ctx).versions(type_)})
