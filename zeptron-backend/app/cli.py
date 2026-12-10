"""Operational commands.

    python -m app.cli create-owner --email owner@zeptron.co --name "Full Name"

Creates the first Owner/Admin (state `invited`) and prints the one-time set-password link (valid 72 h). Use this to bootstrap
production, where no staff exist yet and the development seed is disabled.
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone

from sqlalchemy import func, select

from app.core.config import AppConfig
from app.core.database import Database, UnitOfWork
from app.core.ids import new_id
from app.models_auth import StaffMember, StaffRole
from app.modules.auth.tokens import AuthTokenService


def create_owner(email: str, name: str) -> str:
    cfg = AppConfig.get()
    email = email.strip().lower()
    if email.rsplit("@", 1)[-1] not in [d.lower() for d in cfg.staff_email_domains]:
        raise SystemExit(f"Email must be on an allowed staff domain: {', '.join(cfg.staff_email_domains)}")
    with UnitOfWork() as uow:
        s = uow.session
        if s.execute(select(StaffMember.id).where(func.lower(StaffMember.email) == email)).first():
            raise SystemExit("A staff member with that email already exists.")
        st = StaffMember(id=new_id("staff"), full_name=name.strip(), email=email, state="invited", invited_at=datetime.now(timezone.utc))
        s.add(st)
        s.flush()
        s.add(StaffRole(staff_id=st.id, role="owner_admin"))
        raw = AuthTokenService(s).issue(kind="staff_setup", realm="staff", email=email, subject_id=st.id)
    return f"{cfg.admin_base_url.rstrip('/')}/setup-password?token={raw}"


def mark_paid(order_number: str) -> str:
    """Skips the payment provider entirely. Refuses to run in production: real payments are confirmed only by the provider."""
    if AppConfig.get().is_production:
        raise SystemExit("mark-paid is disabled in production.")
    from app.modules.orders.service import OrderWorkflowService

    with UnitOfWork() as uow:
        order = OrderWorkflowService(uow).confirm_payment(order_number)
        return f"{order.order_number}: payment {order.payment_status}"


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m app.cli")
    sub = ap.add_subparsers(dest="cmd", required=True)
    co = sub.add_parser("create-owner", help="create the first Owner/Admin and print the set-password link")
    co.add_argument("--email", required=True)
    co.add_argument("--name", required=True)
    sub.add_parser("detect-abandoned", help="flag idle carts (run every ~15 minutes)")
    sub.add_parser("expire-unpaid", help="cancel unpaid orders past their payment window and release their stock (run every minute)")
    sub.add_parser("send-notifications", help="deliver queued notifications that are due, retrying failures with backoff (run every minute)")
    sub.add_parser("refresh-sales-stats", help="recount 30-day units sold for Popular Products (run daily)")
    sub.add_parser("send-broadcasts", help="start scheduled offer broadcasts that are due (run every minute)")
    sub.add_parser("purge-notifications", help="delete old delivered notifications (run daily)")
    sub.add_parser("run-knowledge-sync", help="run queued assistant knowledge syncs and fail stuck ones (run every minute)")
    sub.add_parser("poll-shipments", help="pull tracking scans from the courier for open shipments (run every 30 minutes)")
    sub.add_parser("reconcile-payments", help="ask the payment provider about attempts whose webhook never arrived (run every 2 minutes)")
    mp = sub.add_parser("mark-paid", help="DEVELOPMENT ONLY: mark an order paid without going through the payment provider")
    mp.add_argument("order_number")
    args = ap.parse_args(argv)
    if args.cmd == "create-owner":
        print(create_owner(args.email, args.name))
    elif args.cmd == "detect-abandoned":
        from app.modules.marketing.abandoned import detect_abandoned_carts

        print(f"flagged {detect_abandoned_carts()} cart(s)")
    elif args.cmd == "expire-unpaid":
        from app.modules.checkout.service import expire_unpaid_orders

        print(f"expired {expire_unpaid_orders()} order(s)")
    elif args.cmd == "send-notifications":
        from app.modules.notifications.service import dispatch_pending

        print(f"sent {dispatch_pending(AppConfig.get().notification_dispatch_batch)} notification(s)")
    elif args.cmd == "send-broadcasts":
        from app.modules.notifications.broadcasts import dispatch_all, send_due_broadcasts

        started = send_due_broadcasts()
        print(f"started {started} broadcast(s); sent {dispatch_all()} notification(s)")
    elif args.cmd == "purge-notifications":
        from app.modules.notifications.service import purge_old_notifications

        print(f"deleted {purge_old_notifications()} notification(s)")
    elif args.cmd == "refresh-sales-stats":
        from app.modules.orders.service import refresh_sales_stats

        with UnitOfWork() as uow:
            print(f"updated {refresh_sales_stats(uow.session)} product(s)")
    elif args.cmd == "run-knowledge-sync":
        from app.modules.assistant.knowledge import run_queued_jobs

        print(f"ran {run_queued_jobs()} sync job(s)")
    elif args.cmd == "poll-shipments":
        from app.modules.shipping.tracking import poll_open_shipments

        print(f"recorded {poll_open_shipments()} new scan(s)")
    elif args.cmd == "reconcile-payments":
        from app.modules.payments.service import run_reconcile_open

        print(f"updated {run_reconcile_open()} payment(s)")
    elif args.cmd == "mark-paid":
        print(mark_paid(args.order_number))
    Database.get_instance().close()


if __name__ == "__main__":
    main(sys.argv[1:])
