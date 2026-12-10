"""Admin catalogue writes: products, categories (+spec templates), brands. Every mutation is audited."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import delete, func, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ApiError, conflict, not_found, unprocessable
from app.core.ids import new_id, slugify
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.security import AdminContext
from app.models import (
    Brand, Category, CategorySpecField, InventoryLevel, MediaAsset, Product, ProductImage, ProductRelated, ProductSlugHistory,
    ProductSpec, StockLedger,
)
from app.modules.inventory.stock import refresh_alert
from app.modules.audit.service import AuditService
from app.modules.catalogue import queries as q
from app.modules.catalogue.service import CatalogueService
from app.modules.catalogue.specs import build_search_text, parse_numeric
from app.schemas import (
    BrandCreate, BrandUpdate, CategoryCreate, CategoryOrderIn, CategoryUpdate, ProductAdminOut, ProductCreate, ProductImageIn,
    ProductUpdate, SpecFieldIn,
)


def parse_if_match(header: str | None) -> int:
    """ETag/If-Match carries the integer record version, e.g. '"3"' or 'W/"3"'."""
    if not header:
        raise ApiError(428, "precondition_required", "If-Match header with the record's ETag is required.")
    m = re.fullmatch(r'\s*(?:W/)?"?(\d+)"?\s*', header)
    if not m:
        raise ApiError(400, "invalid_if_match", "If-Match must be the ETag returned by the resource.")
    return int(m.group(1))


def check_version(header: str | None, current: int) -> None:
    if parse_if_match(header) != current:
        raise ApiError(412, "precondition_failed", "This record was changed by someone else. Reload and try again.")


def _snap(obj: Any, fields: list[str]) -> dict[str, Any]:
    out = {}
    for f in fields:
        v = getattr(obj, f)
        out[f] = v.isoformat() if isinstance(v, (datetime,)) else (float(v) if isinstance(v, Decimal) else v)
    return out


PRODUCT_AUDIT_FIELDS = ["name", "sku", "slug", "brand_id", "category_id", "selling_paise", "mrp_paise", "gst_rate_percent", "hsn", "publication", "best_seller", "pre_order", "version"]


class AdminCatalogueService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s: Session = ctx.uow.session
        self.audit = AuditService(self.s)
        self.public = CatalogueService(self.s)

    # ═════════════════════════ helpers ═════════════════════════
    def _unique_slug(self, model, base: str, exclude_id: str | None = None) -> str:
        slug, n = base, 2
        while True:
            stmt = select(model.id).where(model.slug == slug)
            hit = self.s.execute(stmt).scalar()
            if hit is None or hit == exclude_id:
                return slug
            slug = f"{base}-{n}"
            n += 1

    def _category(self, category_id: str) -> Category:
        cat = self.s.get(Category, category_id)
        if not cat:
            raise unprocessable("category_not_found", "Category does not exist.", [{"field": "categoryId", "code": "not_found", "message": category_id}])
        return cat

    def _brand(self, brand_id: str) -> Brand:
        b = self.s.get(Brand, brand_id)
        if not b:
            raise unprocessable("brand_not_found", "Brand does not exist.", [{"field": "brandId", "code": "not_found", "message": brand_id}])
        return b

    def _fields_for(self, category: Category) -> list[CategorySpecField]:
        """Spec fields defined on the category and its ancestors (a category path is '/a/b/c/')."""
        return list(
            self.s.execute(
                select(CategorySpecField).join(Category, Category.id == CategorySpecField.category_id)
                .where(text(":p LIKE categories.path || '%'").bindparams(p=category.path))
                .order_by(CategorySpecField.sort_order, CategorySpecField.key)
            ).scalars()
        )

    def _category_names(self, category: Category) -> list[str]:
        ids = [i for i in category.path.strip("/").split("/") if i]
        names = dict(self.s.execute(select(Category.id, Category.name).where(Category.id.in_(ids))).all())
        return [names[i] for i in ids if i in names]

    def _write_specs(self, product: Product, category: Category, specs: dict[str, str]) -> list[tuple[str, str]]:
        fields = {f.key: f for f in self._fields_for(category)}
        unknown = [k for k in specs if k not in fields]
        if unknown:
            raise unprocessable("unknown_spec", "Some specs are not defined for this category.", [{"field": f"specs.{k}", "code": "unknown_spec", "message": f"'{k}' is not a spec of this category."} for k in unknown])
        self.s.execute(delete(ProductSpec).where(ProductSpec.product_id == product.id))
        pairs: list[tuple[str, str]] = []
        for i, (key, raw) in enumerate(specs.items()):
            value = (raw or "").strip()
            if not value:
                continue
            f = fields[key]
            numeric = None
            if f.type == "numeric":
                numeric = parse_numeric(value)
                if numeric is None:
                    raise unprocessable("invalid_spec_value", f"'{f.label}' must be a number (e.g. 1500mAh).", [{"field": f"specs.{key}", "code": "not_numeric", "message": "Expected a number with optional unit."}])
            self.s.add(ProductSpec(product_id=product.id, spec_key=key, spec_field_id=f.id, label=f.label, value_text=value, value_numeric=numeric, unit=f.unit, sort_order=f.sort_order * 100 + i))
            pairs.append((f.label, value))
        return pairs

    def _refresh_search_text(self, product: Product) -> None:
        category = self.s.get(Category, product.category_id)
        brand = self.s.get(Brand, product.brand_id)
        pairs = [(r.label, r.value_text) for r in self.s.execute(select(ProductSpec).where(ProductSpec.product_id == product.id)).scalars()]
        product.search_text = build_search_text(
            name=product.name, brand=brand.name if brand else "", sku=product.sku, model_number=product.model_number, mpn=product.mpn,
            category_names=self._category_names(category) if category else [], specs=pairs,
        )

    def _attach_images(self, product_id: str, images: list[ProductImageIn], start_order: int = 0) -> None:
        existing = self.s.execute(select(func.count()).select_from(ProductImage).where(ProductImage.product_id == product_id)).scalar_one()
        if existing + len(images) > 5:
            raise unprocessable("too_many_images", "A product can have at most 5 images.", [{"field": "images", "code": "max_5", "message": "1–5 images per product."}])
        has_primary = bool(self.s.execute(select(func.count()).select_from(ProductImage).where(ProductImage.product_id == product_id, ProductImage.is_primary)).scalar_one())
        for i, img in enumerate(images):
            if img.media_id:
                media = self.s.get(MediaAsset, img.media_id)
                if not media:
                    raise unprocessable("media_not_found", "Image not found.", [{"field": "images", "code": "not_found", "message": img.media_id}])
            elif img.url:
                media = MediaAsset(id=new_id("media"), purpose="product_image", url=img.url, alt=img.alt)
                self.s.add(media)
                self.s.flush()
            else:
                raise unprocessable("image_required", "Provide mediaId or url for each image.")
            primary = img.is_primary or (not has_primary and i == 0)
            if primary:
                self.s.execute(update(ProductImage).where(ProductImage.product_id == product_id).values(is_primary=False))
                has_primary = True
            self.s.add(ProductImage(product_id=product_id, media_id=media.id, alt=img.alt or media.alt, is_primary=primary, sort_order=existing + start_order + i))
            self.s.flush()

    def _set_related(self, product_id: str, ids: list[str]) -> None:
        ids = list(dict.fromkeys(ids))
        if product_id in ids:
            raise unprocessable("invalid_related", "A product cannot be related to itself.", [{"field": "relatedProductIds", "code": "self", "message": product_id}])
        found = set(self.s.execute(select(Product.id).where(Product.id.in_(ids))).scalars()) if ids else set()
        missing = [i for i in ids if i not in found]
        if missing:
            raise unprocessable("invalid_related", "Some related products do not exist.", [{"field": "relatedProductIds", "code": "not_found", "message": m} for m in missing])
        self.s.execute(delete(ProductRelated).where(ProductRelated.product_id == product_id))
        for i, rid in enumerate(ids):
            self.s.add(ProductRelated(product_id=product_id, related_product_id=rid, sort_order=i))

    def _readiness(self, product: Product) -> dict[str, Any]:
        category = self.s.get(Category, product.category_id)
        missing: list[str] = []
        if not self.s.execute(select(func.count()).select_from(ProductImage).where(ProductImage.product_id == product.id)).scalar_one():
            missing.append("images")
        if product.selling_paise <= 0:
            missing.append("price")
        if not product.hsn:
            missing.append("hsn")
        if product.gst_rate_percent is None:
            missing.append("gstRatePercent")
        if not product.description.strip():
            missing.append("description")
        have = set(self.s.execute(select(ProductSpec.spec_key).where(ProductSpec.product_id == product.id)).scalars())
        for f in self._fields_for(category):
            if f.required and f.key not in have:
                missing.append(f"specs.{f.key}")
        return {"canStartSale": not missing, "missing": missing}

    def _admin_out(self, product_id: str) -> ProductAdminOut:
        row = q.fetch_row(self.s, product_id, public=False)
        if not row:
            raise not_found("product_not_found", "Product not found.")
        product = self.s.get(Product, product_id)
        self.s.refresh(product)
        detail = self.public.detail_from_row(row)
        inv = self.s.get(InventoryLevel, product_id)
        data = detail.model_dump()
        data.update(
            publication=product.publication, cost_paise=product.cost_paise, weight_grams=product.weight_grams, length_cm=product.length_cm, width_cm=product.width_cm, height_cm=product.height_cm, best_seller=product.best_seller, pre_order=product.pre_order,
            pre_order_expected_on=product.pre_order_expected_on, needs_review=product.needs_review, version=product.version, updated_at=product.updated_at,
            inventory={"onHand": inv.on_hand if inv else 0, "reserved": inv.reserved if inv else 0, "available": (inv.on_hand - inv.reserved) if inv else 0, "threshold": inv.threshold if inv else 0},
            readiness=self._readiness(product),
        )
        return ProductAdminOut(**data)

    def _load_product(self, product_id: str) -> Product:
        product = self.s.get(Product, product_id)
        if not product:
            raise not_found("product_not_found", "Product not found.")
        return product

    # ═════════════════════════ products ═════════════════════════
    def list_products(self, params: dict[str, list[str]]) -> dict[str, Any]:
        f = q.ProductFilters()
        qtext = (params.get("q") or [""])[-1].strip()
        if qtext:
            f.q = qtext[:100]
        f.categories = [c for v in params.get("category", []) for c in v.split(",") if c]
        f.brands = [c for v in params.get("brand", []) for c in v.split(",") if c]
        fs = q.build_filters(self.s, f)
        publication = (params.get("publication") or [None])[-1]
        if publication:
            if publication not in ("draft", "on_sale", "stopped"):
                raise ApiError(400, "invalid_publication", "publication must be draft, on_sale or stopped.")
            fs.preds["publication"] = "publication = :pub"
            fs.params["pub"] = publication
        if (params.get("lowStock") or ["false"])[-1].lower() in ("1", "true"):
            fs.preds["low"] = "availability_state IN ('low_stock','out_of_stock')"
        limit = clamp_limit(int(params["limit"][-1]) if params.get("limit") and params["limit"][-1].isdigit() else None)
        offset = decode_cursor((params.get("cursor") or [None])[-1])
        order = q.RELEVANCE if f.q else "id DESC"
        rows = self.s.execute(text(f"{q.base_cte(False)} SELECT id FROM priced {fs.where()} ORDER BY {order} LIMIT :_l OFFSET :_o"), {**fs.params, "_l": limit + 1, "_o": offset}).scalars().all()
        total = self.s.execute(text(f"{q.base_cte(False)} SELECT count(*) FROM priced {fs.where()}"), fs.params).scalar_one()
        return {"data": [self._admin_out(i) for i in rows[:limit]], "page": page_info(limit, offset, len(rows), total)}

    def get_product(self, product_id: str) -> ProductAdminOut:
        return self._admin_out(product_id)

    def create_product(self, dto: ProductCreate) -> ProductAdminOut:
        brand, category = self._brand(dto.brand_id), self._category(dto.category_id)
        if self.s.execute(select(Product.id).where(func.lower(Product.sku) == dto.sku.lower())).first():
            raise conflict("sku_taken", "A product with this SKU already exists.", [{"field": "sku", "code": "taken", "message": dto.sku}])
        mrp = dto.mrp_paise if dto.mrp_paise is not None else dto.selling_paise
        if mrp < dto.selling_paise:
            raise unprocessable("invalid_price", "MRP cannot be lower than the selling price.", [{"field": "mrpPaise", "code": "lt_selling", "message": "mrpPaise >= sellingPaise"}])
        product = Product(
            id=new_id("product"), sku=dto.sku, slug=self._unique_slug(Product, slugify(dto.name)), name=dto.name.strip(), brand_id=brand.id,
            category_id=category.id, model_number=dto.model_number, mpn=dto.mpn, description=dto.description, use_case=dto.use_case,
            selling_paise=dto.selling_paise, mrp_paise=mrp, cost_paise=dto.cost_paise,
            gst_rate_percent=Decimal(str(dto.gst_rate_percent)) if dto.gst_rate_percent is not None else None, hsn=dto.hsn,
            publication="draft", best_seller=dto.best_seller, pre_order=dto.pre_order, pre_order_expected_on=dto.pre_order_expected_on,
            replacement_window_days=dto.replacement_window_days, weight_grams=dto.weight_grams, length_cm=dto.length_cm, width_cm=dto.width_cm, height_cm=dto.height_cm, compliance_notes=dto.compliance_notes, version=1,
        )
        self.s.add(product)
        self.s.flush()
        self._write_specs(product, category, dto.specs)
        self._attach_images(product.id, dto.images)
        self._set_related(product.id, dto.related_product_ids)
        self.s.add(InventoryLevel(product_id=product.id, on_hand=dto.opening_stock, reserved=0, threshold=dto.stock_threshold))
        if dto.opening_stock > 0:  # stock is only ever created through the ledger
            self.s.add(StockLedger(id=new_id("ledger"), product_id=product.id, type="receipt", delta=dto.opening_stock, balance_after=dto.opening_stock, reason="opening_stock", actor_type="staff", actor_id=self.ctx.staff.id, request_id=self.ctx.request_id))
        self.s.flush()
        self._refresh_search_text(product)
        self.audit.record(self.ctx, module="catalogue", action="product.created", entity_type="product", entity_id=product.id, entity_ref=product.sku, after=_snap(product, PRODUCT_AUDIT_FIELDS))
        self.s.flush()
        return self._admin_out(product.id)

    def update_product(self, product_id: str, dto: ProductUpdate, if_match: str | None) -> ProductAdminOut:
        product = self._load_product(product_id)
        check_version(if_match, product.version)
        before = _snap(product, PRODUCT_AUDIT_FIELDS)
        data = dto.model_dump(exclude_unset=True)
        if "sku" in data and data["sku"].lower() != product.sku.lower():
            if self.s.execute(select(Product.id).where(func.lower(Product.sku) == data["sku"].lower(), Product.id != product.id)).first():
                raise conflict("sku_taken", "A product with this SKU already exists.", [{"field": "sku", "code": "taken", "message": data["sku"]}])
            product.sku = data["sku"]
        if "brand_id" in data:
            product.brand_id = self._brand(data["brand_id"]).id
        category = self.s.get(Category, product.category_id)
        category_changed = False
        if "category_id" in data and data["category_id"] != product.category_id:
            category = self._category(data["category_id"])
            product.category_id = category.id
            category_changed = True
        if "name" in data and data["name"].strip() != product.name:
            old = product.slug
            product.name = data["name"].strip()
            new_slug = self._unique_slug(Product, slugify(product.name), exclude_id=product.id)
            if new_slug != old:
                self.s.merge(ProductSlugHistory(slug=old, product_id=product.id))
                self.s.execute(delete(ProductSlugHistory).where(ProductSlugHistory.slug == new_slug))
                product.slug = new_slug
        for f in ("model_number", "mpn", "description", "use_case", "hsn", "compliance_notes", "pre_order_expected_on", "replacement_window_days", "best_seller", "pre_order", "cost_paise", "weight_grams", "length_cm", "width_cm", "height_cm"):
            if f in data:
                setattr(product, f, data[f])
        if "gst_rate_percent" in data:
            product.gst_rate_percent = Decimal(str(data["gst_rate_percent"])) if data["gst_rate_percent"] is not None else None
        selling = data.get("selling_paise", product.selling_paise)
        mrp = data.get("mrp_paise", product.mrp_paise)
        if "selling_paise" in data and "mrp_paise" not in data and mrp < selling:
            mrp = selling  # keep invariant when only the selling price is raised
        if mrp < selling:
            raise unprocessable("invalid_price", "MRP cannot be lower than the selling price.", [{"field": "mrpPaise", "code": "lt_selling", "message": "mrpPaise >= sellingPaise"}])
        product.selling_paise, product.mrp_paise = selling, mrp
        if "specs" in data and data["specs"] is not None:
            self._write_specs(product, category, data["specs"])
            product.needs_review = False
        elif category_changed:
            # Existing specs belong to the old category's template: keep values that still map, flag the rest for review.
            keys = {f.key for f in self._fields_for(category)}
            self.s.execute(delete(ProductSpec).where(ProductSpec.product_id == product.id, ProductSpec.spec_key.notin_(keys)))
            product.needs_review = True
        product.version += 1
        self.s.flush()
        self._refresh_search_text(product)
        self.audit.record(self.ctx, module="catalogue", action="product.updated", entity_type="product", entity_id=product.id, entity_ref=product.sku, before=before, after=_snap(product, PRODUCT_AUDIT_FIELDS))
        self.s.flush()
        return self._admin_out(product.id)

    def start_sale(self, product_id: str) -> ProductAdminOut:
        product = self._load_product(product_id)
        if product.publication == "on_sale":
            raise conflict("already_on_sale", "Product is already on sale.")
        readiness = self._readiness(product)
        if not readiness["canStartSale"]:
            raise unprocessable("not_ready", "Product is missing required information.", [{"field": m, "code": "missing", "message": f"{m} is required to start sale"} for m in readiness["missing"]])
        before = product.publication
        product.publication, product.version = "on_sale", product.version + 1
        product.published_at = product.published_at or datetime.now(timezone.utc)
        self.audit.record(self.ctx, module="catalogue", action="product.sale_started", entity_type="product", entity_id=product.id, entity_ref=product.sku, before={"publication": before}, after={"publication": "on_sale"})
        self.s.flush()
        refresh_alert(self.s, product.id)  # a product that goes on sale already low needs its alert
        return self._admin_out(product.id)

    def stop_sale(self, product_id: str) -> ProductAdminOut:
        product = self._load_product(product_id)
        if product.publication != "on_sale":
            raise conflict("not_on_sale", "Only products that are on sale can be stopped.")
        product.publication, product.version = "stopped", product.version + 1
        self.audit.record(self.ctx, module="catalogue", action="product.sale_stopped", entity_type="product", entity_id=product.id, entity_ref=product.sku, before={"publication": "on_sale"}, after={"publication": "stopped"})
        self.s.flush()
        refresh_alert(self.s, product.id)  # nothing to restock for a product that is no longer sold
        return self._admin_out(product.id)

    def delete_product(self, product_id: str) -> None:
        product = self._load_product(product_id)
        in_use = product.publication != "draft" or self.s.execute(text("SELECT 1 FROM deals WHERE product_id = :p LIMIT 1"), {"p": product_id}).first()
        if in_use:
            raise conflict("product_in_use", "Only draft products with no history can be deleted. Stop the sale instead.")
        self.audit.record(self.ctx, module="catalogue", action="product.deleted", entity_type="product", entity_id=product.id, entity_ref=product.sku, before=_snap(product, PRODUCT_AUDIT_FIELDS))
        self.s.execute(delete(StockLedger).where(StockLedger.product_id == product_id))
        self.s.delete(product)
        self.s.flush()

    def add_image(self, product_id: str, dto: ProductImageIn) -> ProductAdminOut:
        product = self._load_product(product_id)
        self._attach_images(product_id, [dto])
        self.audit.record(self.ctx, module="catalogue", action="product.image_added", entity_type="product", entity_id=product_id, entity_ref=product.sku, after={"url": dto.url, "mediaId": dto.media_id})
        return self._admin_out(product_id)

    def reorder_images(self, product_id: str, ordered: list[str]) -> ProductAdminOut:
        product = self._load_product(product_id)
        current = list(self.s.execute(select(ProductImage.media_id).where(ProductImage.product_id == product_id)).scalars())
        if sorted(current) != sorted(ordered):
            raise unprocessable("invalid_order", "orderedMediaIds must contain exactly the product's current images.")
        for i, mid in enumerate(ordered):
            self.s.execute(update(ProductImage).where(ProductImage.product_id == product_id, ProductImage.media_id == mid).values(sort_order=i, is_primary=(i == 0)))
        self.audit.record(self.ctx, module="catalogue", action="product.images_reordered", entity_type="product", entity_id=product_id, entity_ref=product.sku, after={"order": ordered})
        return self._admin_out(product_id)

    def remove_image(self, product_id: str, media_id: str) -> ProductAdminOut:
        product = self._load_product(product_id)
        removed = self.s.execute(delete(ProductImage).where(ProductImage.product_id == product_id, ProductImage.media_id == media_id)).rowcount
        if not removed:
            raise not_found("image_not_found", "Image not found on this product.")
        first = self.s.execute(select(ProductImage).where(ProductImage.product_id == product_id).order_by(ProductImage.sort_order)).scalars().first()
        if first and not self.s.execute(select(func.count()).select_from(ProductImage).where(ProductImage.product_id == product_id, ProductImage.is_primary)).scalar_one():
            first.is_primary = True
        if product.publication == "on_sale" and first is None:
            raise conflict("image_required", "A product that is on sale needs at least one image. Stop the sale first.")
        self.audit.record(self.ctx, module="catalogue", action="product.image_removed", entity_type="product", entity_id=product_id, entity_ref=product.sku, before={"mediaId": media_id})
        return self._admin_out(product_id)

    def set_related(self, product_id: str, ids: list[str]) -> ProductAdminOut:
        product = self._load_product(product_id)
        self._set_related(product_id, ids)
        self.audit.record(self.ctx, module="catalogue", action="product.related_set", entity_type="product", entity_id=product_id, entity_ref=product.sku, after={"relatedProductIds": ids})
        return self._admin_out(product_id)

    def set_popular_order(self, ordered_ids: list[str]) -> list[str]:
        """Manual override for the homepage 'Popular products' (FR-003). Empty list clears the override."""
        ids = list(dict.fromkeys(ordered_ids))
        found = set(self.s.execute(select(Product.id).where(Product.id.in_(ids), Product.publication == "on_sale")).scalars()) if ids else set()
        missing = [i for i in ids if i not in found]
        if missing:
            raise unprocessable("invalid_products", "Only products that are on sale can be pinned as popular.", [{"field": "orderedProductIds", "code": "not_on_sale", "message": m} for m in missing])
        self.s.execute(update(Product).where(Product.popular_rank_override.is_not(None)).values(popular_rank_override=None))
        for rank, pid in enumerate(ids, start=1):
            self.s.execute(update(Product).where(Product.id == pid).values(popular_rank_override=rank))
        self.audit.record(self.ctx, module="storefront", action="popular.override_set", entity_type="storefront", entity_id="popular_products", after={"orderedProductIds": ids})
        return ids

    # ═════════════════════════ categories ═════════════════════════
    def _subtree(self, cat: Category) -> list[Category]:
        return list(self.s.execute(select(Category).where(Category.path.like(cat.path + "%")).order_by(Category.path)).scalars())

    def _recompute_visibility(self, root: Category) -> None:
        parent_visible = True
        if root.parent_id:
            parent = self.s.get(Category, root.parent_id)
            parent_visible = parent.visible if parent else True
        by_id: dict[str, bool] = {}
        for node in self._subtree(root):
            pv = parent_visible if node.id == root.id else by_id.get(node.parent_id, True)
            node.visible = bool(node.enabled and pv)
            by_id[node.id] = node.visible

    def _category_out(self, cat_id: str):
        tree = CatalogueService(self.s).categories_tree(include_hidden=True)

        def find(nodes):
            for n in nodes:
                if n.id == cat_id:
                    return n
                hit = find(n.children)
                if hit:
                    return hit

        return find(tree)

    def list_categories(self):
        return CatalogueService(self.s).categories_tree(include_hidden=True)

    def create_category(self, dto: CategoryCreate):
        parent = self._category(dto.parent_id) if dto.parent_id else None
        sibling_max = self.s.execute(select(func.max(Category.sort_order)).where(Category.parent_id == dto.parent_id)).scalar()
        cid = new_id("category")
        cat = Category(
            id=cid, parent_id=dto.parent_id, name=dto.name.strip(), slug=self._unique_slug(Category, slugify(dto.name)), image_url=dto.image_url,
            path=(parent.path if parent else "/") + cid + "/", sort_order=dto.sort_order if dto.sort_order is not None else (sibling_max or 0) + 1,
            enabled=True, visible=parent.visible if parent else True, show_on_home=dto.show_on_home, description=dto.description, version=1,
        )
        self.s.add(cat)
        try:
            self.s.flush()
        except IntegrityError:
            raise conflict("category_exists", "A category with this name already exists here.", [{"field": "name", "code": "taken", "message": dto.name}])
        self.audit.record(self.ctx, module="catalogue", action="category.created", entity_type="category", entity_id=cid, entity_ref=cat.slug, after=_snap(cat, ["name", "slug", "parent_id", "sort_order", "enabled"]))
        return self._category_out(cid)

    def update_category(self, category_id: str, dto: CategoryUpdate, if_match: str | None):
        cat = self.s.get(Category, category_id)
        if not cat:
            raise not_found("category_not_found", "Category not found.")
        check_version(if_match, cat.version)
        before = _snap(cat, ["name", "parent_id", "enabled", "show_on_home", "version"])
        data = dto.model_dump(exclude_unset=True)
        if "name" in data:
            cat.name = data["name"].strip()  # slug stays stable so links keep working
        for f in ("image_url", "show_on_home", "description"):
            if f in data:
                setattr(cat, f, data[f])
        moved = "parent_id" in data and data["parent_id"] != cat.parent_id
        if moved:
            new_parent = self._category(data["parent_id"]) if data["parent_id"] else None
            if new_parent and (new_parent.id == cat.id or new_parent.path.startswith(cat.path)):
                raise conflict("invalid_move", "A category cannot be moved under itself or its own descendants.")
            old_path = cat.path
            new_path = (new_parent.path if new_parent else "/") + cat.id + "/"
            for node in self._subtree(cat):
                node.path = new_path + node.path[len(old_path):]
            cat.parent_id = data["parent_id"]
        if "enabled" in data:
            cat.enabled = data["enabled"]
        if moved or "enabled" in data:
            self._recompute_visibility(cat)
        cat.version += 1
        try:
            self.s.flush()
        except IntegrityError:
            raise conflict("category_exists", "A category with this name already exists here.", [{"field": "name", "code": "taken", "message": cat.name}])
        self.audit.record(self.ctx, module="catalogue", action="category.updated", entity_type="category", entity_id=cat.id, entity_ref=cat.slug, before=before, after=_snap(cat, ["name", "parent_id", "enabled", "show_on_home", "version"]))
        return self._category_out(cat.id)

    def delete_category(self, category_id: str) -> None:
        cat = self.s.get(Category, category_id)
        if not cat:
            raise not_found("category_not_found", "Category not found.")
        has_children = self.s.execute(select(func.count()).select_from(Category).where(Category.parent_id == category_id)).scalar_one()
        has_products = self.s.execute(select(func.count()).select_from(Product).where(Product.category_id == category_id)).scalar_one()
        if has_children or has_products:
            raise conflict("category_not_empty", "Move or delete its subcategories and products first.", [{"field": "category", "code": "children" if has_children else "products", "message": str(has_children or has_products)}])
        self.audit.record(self.ctx, module="catalogue", action="category.deleted", entity_type="category", entity_id=cat.id, entity_ref=cat.slug, before=_snap(cat, ["name", "slug", "parent_id"]))
        self.s.delete(cat)
        self.s.flush()

    def reorder_categories(self, dto: CategoryOrderIn) -> None:
        siblings = list(self.s.execute(select(Category.id).where(Category.parent_id == dto.parent_id)).scalars())
        if sorted(siblings) != sorted(dto.ordered_ids):
            raise unprocessable("invalid_order", "orderedIds must list exactly the categories under this parent.")
        for i, cid in enumerate(dto.ordered_ids):
            self.s.execute(update(Category).where(Category.id == cid).values(sort_order=i, version=Category.version + 1))
        self.audit.record(self.ctx, module="catalogue", action="category.reordered", entity_type="category", entity_id=dto.parent_id, after={"orderedIds": dto.ordered_ids})

    def set_spec_fields(self, category_id: str, fields: list[SpecFieldIn], if_match: str | None):
        cat = self.s.get(Category, category_id)
        if not cat:
            raise not_found("category_not_found", "Category not found.")
        check_version(if_match, cat.version)
        keys = [f.key for f in fields]
        if len(set(keys)) != len(keys):
            raise unprocessable("duplicate_spec_key", "Spec keys must be unique within a category.")
        existing = {f.key: f for f in self.s.execute(select(CategorySpecField).where(CategorySpecField.category_id == category_id)).scalars()}
        new_required = False
        for i, f in enumerate(fields):
            row = existing.get(f.key)
            if row:
                if row.type != f.type:
                    in_use = self.s.execute(select(func.count()).select_from(ProductSpec).where(ProductSpec.spec_field_id == row.id)).scalar_one()
                    if in_use:
                        raise conflict("spec_type_in_use", f"'{f.key}' has values on products; its type cannot change.", [{"field": f.key, "code": "type_locked", "message": row.type}])
                row.label, row.type, row.unit, row.required, row.filterable, row.sort_order = f.label, f.type, f.unit, f.required, f.filterable, f.sort_order or i
                if row.required != f.required and f.required:
                    new_required = True
            else:
                self.s.add(CategorySpecField(id=new_id("spec_field"), category_id=category_id, key=f.key, label=f.label, type=f.type, unit=f.unit, required=f.required, filterable=f.filterable, sort_order=f.sort_order or i))
                new_required = new_required or f.required
        for key, row in existing.items():
            if key not in keys:
                self.s.delete(row)
        if new_required:
            self.s.execute(update(Product).where(Product.category_id.in_(select(Category.id).where(Category.path.like(cat.path + "%")))).values(needs_review=True))
        cat.version += 1
        self.s.flush()
        self.audit.record(self.ctx, module="catalogue", action="category.spec_fields_set", entity_type="category", entity_id=cat.id, entity_ref=cat.slug, after={"fields": keys})
        return self._category_out(category_id)

    # ═════════════════════════ brands ═════════════════════════
    def create_brand(self, dto: BrandCreate) -> Brand:
        brand = Brand(id=new_id("brand"), name=dto.name.strip(), slug=self._unique_slug(Brand, slugify(dto.name)), enabled=True, version=1)
        self.s.add(brand)
        try:
            self.s.flush()
        except IntegrityError:
            raise conflict("brand_exists", "A brand with this name already exists.", [{"field": "name", "code": "taken", "message": dto.name}])
        self.audit.record(self.ctx, module="catalogue", action="brand.created", entity_type="brand", entity_id=brand.id, entity_ref=brand.name, after={"name": brand.name})
        return brand

    def update_brand(self, brand_id: str, dto: BrandUpdate, if_match: str | None) -> Brand:
        brand = self.s.get(Brand, brand_id)
        if not brand:
            raise not_found("brand_not_found", "Brand not found.")
        check_version(if_match, brand.version)
        before = {"name": brand.name, "enabled": brand.enabled}
        data = dto.model_dump(exclude_unset=True)
        if "name" in data:
            brand.name = data["name"].strip()
        if "enabled" in data:
            brand.enabled = data["enabled"]
        brand.version += 1
        try:
            self.s.flush()
        except IntegrityError:
            raise conflict("brand_exists", "A brand with this name already exists.", [{"field": "name", "code": "taken", "message": brand.name}])
        # brand name is part of the search haystack of its products
        for p in self.s.execute(select(Product).where(Product.brand_id == brand.id)).scalars():
            self._refresh_search_text(p)
        self.audit.record(self.ctx, module="catalogue", action="brand.updated", entity_type="brand", entity_id=brand.id, entity_ref=brand.name, before=before, after={"name": brand.name, "enabled": brand.enabled})
        return brand

    def delete_brand(self, brand_id: str) -> None:
        brand = self.s.get(Brand, brand_id)
        if not brand:
            raise not_found("brand_not_found", "Brand not found.")
        if self.s.execute(select(func.count()).select_from(Product).where(Product.brand_id == brand_id)).scalar_one():
            raise conflict("brand_in_use", "This brand has products. Disable it instead.")
        self.audit.record(self.ctx, module="catalogue", action="brand.deleted", entity_type="brand", entity_id=brand.id, entity_ref=brand.name, before={"name": brand.name})
        self.s.delete(brand)
        self.s.flush()
