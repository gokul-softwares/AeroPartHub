"""Application configuration (Singleton).

`AppConfig.get()` returns the one `Settings` instance for the process. Services never read
environment variables directly; they receive settings through this class or the DI container.
"""
from __future__ import annotations

import threading

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    app_env: str = "development"
    database_url: str = "postgresql+psycopg://zeptron:zeptron@localhost:5433/zeptron"
    db_pool_size: int = 10
    db_max_overflow: int = 10
    db_statement_timeout_ms: int = 15000

    # ── auth (M03) ──
    otp_pepper: str = "dev-otp-pepper-change-me"  # HMAC key for OTP hashing; MUST be set in production
    argon2_time_cost: int = 3
    argon2_memory_kib: int = 65536
    cookie_secure: bool = False  # true in production (HTTPS only)
    cookie_domain: str | None = None
    customer_idle_minutes: int = 24 * 60  # session without "remember me"
    customer_remember_idle_minutes: int = 7 * 24 * 60  # FR-025: 7 days with Remember Me
    customer_mobile_idle_minutes: int = 30 * 24 * 60
    customer_absolute_days: int = 90
    staff_idle_minutes: int = 30  # FR-025: 30 minutes for admin
    staff_absolute_hours: int = 12
    login_max_failures: int = 5  # FR-021
    login_lock_minutes: int = 15
    rate_limit_enabled: bool = True
    staff_email_domains: list[str] = Field(default_factory=lambda: ["zeptron.co"])
    admin_base_url: str = "http://localhost:3100"
    google_client_id: str = ""
    social_provider: str = "google"  # google | mock (tests)

    # ── commerce (M04) ──
    signing_secret: str = "dev-signing-secret-change-me"  # HMAC key for preview tokens and cart-offer links
    seller_name: str = "Zeptron"
    seller_gstin: str = ""
    seller_state_code: str = "29"  # place of supply is intra-state when the shipping state matches this (owner to confirm)
    seller_address: str = ""
    invoice_prefix: str = "ZP"
    invoice_issue_at: str = "packed"  # processing | packed — the FRD says "on confirmation"; owner/accountant to confirm
    evidence_max_bytes: int = 5 * 1024 * 1024  # replacement photos
    evidence_max_files: int = 5
    shipping_gst_rate_percent: float = 18.0  # GST on freight; shipping is quoted tax-inclusive
    max_quantity_per_line: int = 50
    preorder_max_quantity: int = 10
    payment_window_minutes: int = 30  # how long stock is held for an unpaid order
    coupon_applies_to_deal_items: bool = False  # business decision: do coupons stack on top of deal prices?
    shipping_provider: str = "ratecard"  # ratecard | dtdc (M07)
    default_weight_grams: int = 500
    carrier_tracking_url_template: str = ""  # e.g. https://carrier.example/track?awb={awb}; used when the carrier gives no link
    carrier_webhook_key: str = ""  # shared secret the carrier sends in X-Zeptron-Webhook-Key
    shipment_poll_limit: int = 50
    abandonment_hours_over_10k: int = 24
    abandonment_hours_5k_to_10k: int = 72
    abandonment_hours_under_5k: int = 120
    offer_valid_hours: int = 72

    # ── payments (M06) ──
    payment_provider: str = "mock"  # razorpay | mock (development and tests only)
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""  # separate from the key secret; set in the Razorpay dashboard
    razorpay_base_url: str = "https://api.razorpay.com/v1"
    payment_gateway_timeout_seconds: float = 8.0
    payment_grace_minutes: int = 5  # an attempt the customer is mid-way through keeps the order alive this long past the deadline
    payment_reconcile_after_minutes: int = 2

    # ── email delivery (full notifications arrive with M10) ──
    email_provider: str = "console"  # console | smtp | memory
    email_from: str = "Zeptron <no-reply@zeptron.co>"
    smtp_host: str = "localhost"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = True

    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000", "http://localhost:3100"])
    public_base_url: str = "http://localhost:8000"
    store_base_url: str = "http://localhost:3000"
    tax_inclusive_prices: bool = True
    free_shipping_threshold_paise: int = 500000
    replacement_window_days: int = 7
    support_email: str = "support@zeptron.co"
    sales_email: str = "sales@zeptron.co"
    support_phone: str = "+91 98765 43210"

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"


class AppConfig:
    """Thread-safe lazy singleton holder for `Settings`."""

    _instance: Settings | None = None
    _lock = threading.Lock()

    @classmethod
    def get(cls) -> Settings:
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = Settings()
        return cls._instance

    @classmethod
    def override(cls, settings: Settings) -> None:
        """Test hook: replace the active settings."""
        with cls._lock:
            cls._instance = settings

    @classmethod
    def reset(cls) -> None:
        with cls._lock:
            cls._instance = None
