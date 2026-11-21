"""Public storefront routes (no auth): catalogue, search, categories, brands, deals, homepage content."""
from __future__ import annotations

from collections import defaultdict

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.encoders import jsonable_encoder

from app.core.database import UnitOfWork, get_uow
from app.core.errors import bad_request
from app.modules.catalogue.service import CatalogueService
from app.modules.storefront.service import StorefrontService

router = APIRouter()
CACHE_LIST = "public, max-age=30, stale-while-revalidate=120"
CACHE_STATIC = "public, max-age=60, stale-while-revalidate=300"


def _params(request: Request) -> dict[str, list[str]]:
    out: dict[str, list[str]] = defaultdict(list)
    for k, v in request.query_params.multi_items():
        out[k].append(v)
    return dict(out)


def _json(data, cache: str | None = None, status: int = 200) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    if cache:
        resp.headers["Cache-Control"] = cache
    return resp


@router.get("/products", tags=["Catalogue"], summary="List / search / filter saleable products")
def list_products(request: Request, uow: UnitOfWork = Depends(get_uow)):
    return _json(CatalogueService(uow.session).list_products(_params(request)), CACHE_LIST)


@router.get("/products/suggestions", tags=["Catalogue"], summary="Typeahead suggestions (FR-001)")
def suggestions(q: str = "", uow: UnitOfWork = Depends(get_uow)):
    q = q.strip()
    if len(q) < 2:
        raise bad_request("query_too_short", "Type at least 2 characters.", [{"field": "q", "code": "min_length", "message": "At least 2 characters."}])
    return _json(CatalogueService(uow.session).suggestions(q), "public, max-age=15")


@router.get("/products/{id_or_slug}", tags=["Catalogue"], summary="Product detail")
def product_detail(id_or_slug: str, request: Request, uow: UnitOfWork = Depends(get_uow)):
    svc = CatalogueService(uow.session)
    try:
        return _json(svc.detail(id_or_slug), CACHE_LIST)
    except Exception as exc:
        from app.core.errors import ApiError

        if isinstance(exc, ApiError) and exc.status == 404:
            current = svc.resolve_redirect(id_or_slug)
            if current:
                return RedirectResponse(f"{request.url.path.rsplit('/', 1)[0]}/{current}", status_code=308)
        raise


@router.get("/products/{id_or_slug}/reviews", tags=["Catalogue"], summary="Published reviews")
def product_reviews(id_or_slug: str, request: Request, uow: UnitOfWork = Depends(get_uow)):
    return _json(CatalogueService(uow.session).reviews(id_or_slug, _params(request)), CACHE_LIST)


@router.get("/products/{id_or_slug}/related", tags=["Catalogue"], summary="Related products (FR-016)")
def product_related(id_or_slug: str, uow: UnitOfWork = Depends(get_uow)):
    return _json({"data": CatalogueService(uow.session).related(id_or_slug)}, CACHE_LIST)


@router.get("/categories", tags=["Catalogue"], summary="Enabled category tree with spec filter definitions")
def categories(uow: UnitOfWork = Depends(get_uow)):
    return _json({"data": CatalogueService(uow.session).categories_tree()}, CACHE_STATIC)


@router.get("/categories/{id_or_slug}", tags=["Catalogue"], summary="One category")
def category(id_or_slug: str, uow: UnitOfWork = Depends(get_uow)):
    return _json(CatalogueService(uow.session).category(id_or_slug), CACHE_STATIC)


@router.get("/brands", tags=["Catalogue"], summary="Enabled brands")
def brands(uow: UnitOfWork = Depends(get_uow)):
    return _json({"data": CatalogueService(uow.session).brands()}, CACHE_STATIC)


@router.get("/deals", tags=["Catalogue"], summary="Currently active deals")
def deals(uow: UnitOfWork = Depends(get_uow)):
    return _json({"data": StorefrontService(uow.session).active_deals()}, "public, max-age=15")


@router.get("/storefront/home", tags=["Storefront"], summary="Homepage content in one call (M01)")
def storefront_home(uow: UnitOfWork = Depends(get_uow)):
    return _json(StorefrontService(uow.session).home(), "public, max-age=15, stale-while-revalidate=60")


@router.get("/storefront/navigation", tags=["Storefront"], summary="Header navigation")
def storefront_navigation(uow: UnitOfWork = Depends(get_uow)):
    return _json({"data": CatalogueService(uow.session).navigation()}, CACHE_STATIC)


@router.get("/storefront/config", tags=["Storefront"], summary="Public store configuration")
def storefront_config(uow: UnitOfWork = Depends(get_uow)):
    return _json(StorefrontService(uow.session).config(), CACHE_STATIC)
