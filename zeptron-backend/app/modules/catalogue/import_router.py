"""/admin/products/import: template, CSV check, image ZIP, commit (FR-064). Owner/Admin (catalog.write)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response

from app.core.config import AppConfig
from app.core.errors import ApiError
from app.core.security import AdminContext, require_permission
from app.modules.catalogue.bulk_import import BulkImportService, template_csv
from app.modules.orders.router import json_response

router = APIRouter(prefix="/admin/products/import")


async def _body(request: Request, limit: int) -> bytes:
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise ApiError(413, "file_too_large", f"The file can be up to {limit // (1024 * 1024)} MB.")
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            raise ApiError(413, "file_too_large", f"The file can be up to {limit // (1024 * 1024)} MB.")
    return bytes(data)


async def csv_body(request: Request) -> bytes:
    return await _body(request, AppConfig.get().import_max_csv_bytes)


async def zip_body(request: Request) -> bytes:
    return await _body(request, AppConfig.get().import_zip_max_bytes)


@router.get("/template", tags=["Admin Catalogue"], summary="CSV template with the columns and an example row")
def template(ctx: AdminContext = Depends(require_permission("catalog.write"))):
    return Response(template_csv(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="zeptron-products-template.csv"', "Cache-Control": "no-store"})


@router.post("/preview", tags=["Admin Catalogue"], status_code=201, summary="Step 1: send the CSV as the request body. Every row is checked and errors are reported per row; nothing is created")
def preview(data: bytes = Depends(csv_body), ctx: AdminContext = Depends(require_permission("catalog.write"))):
    return json_response(BulkImportService(ctx).preview(data), 201)


@router.get("/{import_id}", tags=["Admin Catalogue"], summary="The state of an import")
def get_import(import_id: str, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    service = BulkImportService(ctx)
    return json_response(service.view(service._get(import_id)))


@router.post("/{import_id}/images", tags=["Admin Catalogue"], summary="Step 2: send the ZIP of images as the request body (default limit 100 MB). Matched to rows by filename")
def images(import_id: str, data: bytes = Depends(zip_body), ctx: AdminContext = Depends(require_permission("catalog.write"))):
    return json_response(BulkImportService(ctx).attach_images(import_id, data))


@router.post("/{import_id}/commit", tags=["Admin Catalogue"], summary="Step 3: create the valid rows as draft products. Repeating it returns the same result")
def commit(import_id: str, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    view, _ = BulkImportService(ctx).commit(import_id)
    return json_response(view)
