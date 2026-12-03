"""Zeptron API entry point: `uvicorn app.main:app --reload`."""
from __future__ import annotations

import logging
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import AppConfig
from app.core.database import Database
from app.core.errors import install_error_handlers
from app.modules import admin_router
from app.modules.accounts import router as accounts_router
from app.modules.auth import router as auth_router
from app.modules import commerce_admin_router
from app.modules.catalogue import router as catalogue_router
from app.modules.checkout import router as checkout_router
from app.modules.orders import admin_router as orders_admin_router
from app.modules.orders import router as orders_router
from app.modules.payments import router as payments_router
from app.modules.shipping import router as shipping_router
from app.modules.quotes import router as quotes_router
from app.modules.notifications.channels import EmailChannelFactory
from app.modules.payments.gateway import PaymentGatewayFactory
from app.modules.staff import router as staff_router

API_PREFIX = "/api/v1"
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    Database.get_instance()  # build the pool once at startup
    yield
    Database.get_instance().close()


def _check_production_config(settings) -> None:
    """Fail fast on unsafe production configuration."""
    if not settings.is_production:
        return
    problems = []
    if settings.otp_pepper.startswith("dev-"):
        problems.append("OTP_PEPPER must be set to a long random secret")
    if not settings.cookie_secure:
        problems.append("COOKIE_SECURE must be true (HTTPS only)")
    if settings.signing_secret.startswith("dev-"):
        problems.append("SIGNING_SECRET must be set to a long random secret")
    if not settings.seller_gstin or not settings.seller_address:
        problems.append("SELLER_GSTIN and SELLER_ADDRESS must be set (they are printed on GST invoices)")
    if settings.payment_provider != "razorpay":
        problems.append("PAYMENT_PROVIDER must be 'razorpay'")
    elif not (settings.razorpay_key_id and settings.razorpay_key_secret and settings.razorpay_webhook_secret):
        problems.append("RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET must be set")
    if settings.social_provider == "mock":
        problems.append("SOCIAL_PROVIDER must not be 'mock'")
    if problems:
        raise RuntimeError("Unsafe production configuration: " + "; ".join(problems))


def create_app() -> FastAPI:
    settings = AppConfig.get()
    _check_production_config(settings)
    PaymentGatewayFactory.create()  # an unknown or unsafe payment provider fails at start-up
    EmailChannelFactory.create()  # unknown / disallowed email provider -> fail at start-up, not on first signup
    app = FastAPI(
        title="Zeptron API", version="1.0.0", lifespan=lifespan,
        docs_url=None if settings.is_production else f"{API_PREFIX}/docs",
        redoc_url=None, openapi_url=f"{API_PREFIX}/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "If-Match", "Idempotency-Key", "X-Request-Id", "X-CSRF-Token", "X-Client"],
        expose_headers=["ETag", "X-Request-Id", "Retry-After"],
    )

    @app.middleware("http")
    async def request_id(request: Request, call_next):
        rid = request.headers.get("x-request-id") or f"req_{uuid.uuid4().hex[:20]}"
        request.state.request_id = rid
        response = await call_next(request)
        response.headers["X-Request-Id"] = rid
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        return response

    install_error_handlers(app)

    @app.get(f"{API_PREFIX}/health", tags=["System"])
    def health():
        return {"status": "ok"}

    @app.get(f"{API_PREFIX}/ready", tags=["System"])
    def ready():
        ok = Database.get_instance().health_check()
        return JSONResponse({"status": "ready" if ok else "unavailable", "database": ok}, status_code=200 if ok else 503)

    app.include_router(catalogue_router.router, prefix=API_PREFIX)
    app.include_router(auth_router.router, prefix=API_PREFIX)
    app.include_router(accounts_router.router, prefix=API_PREFIX)
    app.include_router(admin_router.router, prefix=API_PREFIX)
    app.include_router(staff_router.router, prefix=API_PREFIX)
    app.include_router(checkout_router.router, prefix=API_PREFIX)
    app.include_router(orders_router.router, prefix=API_PREFIX)
    app.include_router(orders_admin_router.router, prefix=API_PREFIX)
    app.include_router(payments_router.router, prefix=API_PREFIX)
    app.include_router(shipping_router.router, prefix=API_PREFIX)
    app.include_router(quotes_router.router, prefix=API_PREFIX)
    app.include_router(commerce_admin_router.router, prefix=API_PREFIX)
    if STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
    return app


app = create_app()
