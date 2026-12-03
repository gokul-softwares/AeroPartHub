"""Email templates (plain text + minimal HTML). Templates carrying secrets are redacted from the queue after sending."""
from __future__ import annotations

from html import escape

SENSITIVE = {"otp", "password_reset", "staff_invite", "staff_password_reset", "cart_offer"}

_OTP_PURPOSE = {
    "register": "verify your email and create your Zeptron account",
    "login": "sign in to Zeptron",
    "email_change": "confirm your new email address",
    "google_link": "link your Google account to Zeptron",
    "storefront_apply": "publish your storefront changes",
}


def render(template: str, params: dict) -> tuple[str, str, str]:
    """Returns (subject, text, html)."""
    name = params.get("name", "")
    if template == "otp":
        purpose = _OTP_PURPOSE.get(params.get("purpose", ""), "continue")
        minutes = params.get("expiresInMinutes", 5)
        subject = f"Your Zeptron verification code: {params['code']}"
        text = f"Use this code to {purpose}:\n\n    {params['code']}\n\nIt expires in {minutes} minutes. If you didn't ask for it, you can ignore this email."
    elif template == "password_reset":
        subject = "Reset your Zeptron password"
        text = f"Hi {name},\n\nUse this link to choose a new password (valid for 1 hour):\n{params['url']}\n\nIf you didn't ask for this, ignore this email — your password is unchanged."
    elif template == "staff_invite":
        subject = "Welcome to Zeptron — set your password"
        text = (
            f"Hi {name},\n\n{params.get('invitedBy', 'An administrator')} added you to the Zeptron admin console "
            f"as: {', '.join(params.get('roles', []))}.\n\nSet your password here (link valid for 72 hours):\n{params['url']}\n\n"
            f"You'll sign in with this email address ({params.get('email', '')}) and your password."
        )
    elif template == "staff_password_reset":
        subject = "Reset your Zeptron admin password"
        text = f"Hi {name},\n\nAn administrator started a password reset for your account. Choose a new password here (valid for 1 hour):\n{params['url']}"
    elif template == "quote_ack":
        subject = f"We received your bulk quote request {params['reference']}"
        text = f"Hi {name},\n\nThanks for your enquiry. Your reference number is {params['reference']}.\n\n{params.get('summary', '')}\n\nOur team will reply with a quote shortly."
    elif template == "quote_new":
        subject = f"New bulk quote request {params['reference']}"
        text = f"{params.get('summary', '')}\n\nContact: {params.get('email', '')} / {params.get('phone', '')}\n\nOpen the admin console > Bulk quote requests to respond."
    elif template == "quote_response":
        subject = f"Your Zeptron quote {params['reference']}"
        text = (
            f"Hi {name},\n\nHere is your quote for request {params['reference']}:\n\n"
            f"  Unit price: {params['unit']}\n  Quantity: {params['quantity']}\n  Total: {params['total']}\n  Valid until: {params['validUntil']}\n\n{params.get('terms', '')}"
        )
    elif template == "cart_offer":
        subject = "A special offer on the items in your cart"
        text = f"Hi {name},\n\nYou left something in your cart. Here is {params['discount']} off, valid until {params['expiresOn']}:\n{params['url']}\n\nThe offer is tied to your account."
    elif template == "order_confirmed":
        subject = f"Order {params['orderNumber']} confirmed"
        text = f"Hi {name},\n\nWe received your payment of {params['total']} for order {params['orderNumber']}.\n\nView your order: {params['url']}"
    elif template in ("order_shipped", "order_out_for_delivery", "order_delivered"):
        headline = {"order_shipped": "has been shipped", "order_out_for_delivery": "is out for delivery", "order_delivered": "has been delivered"}[template]
        subject = f"Order {params['orderNumber']} {headline}"
        tracking = f"\n\nCourier: {params['carrier'].upper()}\nTracking number: {params['awb']}"
        if params.get("trackingUrl"):
            tracking += f"\nTrack: {params['trackingUrl']}"
        text = f"Hi {name},\n\nYour order {params['orderNumber']} {headline}.{tracking}\n\nView your order: {params['url']}"
    elif template == "order_cancelled":
        subject = f"Order {params['orderNumber']} cancelled"
        reason = {"payment_timeout": "payment was not completed in time"}.get(params.get("reason", ""), params.get("reason", ""))
        text = f"Hi {name},\n\nOrder {params['orderNumber']} has been cancelled. Reason: {reason}\n\nIf you have already paid, our support team will contact you.\n\nView your order: {params['url']}"
    elif template == "payment_failed":
        subject = f"Payment for order {params['orderNumber']} did not go through"
        text = f"Hi {name},\n\nYour payment for order {params['orderNumber']} was not completed: {params['reason']}\n\nYou can try again until {params['retryUntil']}. After that the order is cancelled and the items are released.\n\nTry again: {params['url']}"
    elif template == "payment_alert":
        subject = f"Payment needs review: order {params['orderNumber']}"
        reason = {"late_capture": "money was taken after the order was cancelled or expired", "duplicate_payment": "the order had already been paid", "amount_mismatch": "the amount received differs from the order total",
                  "refunded_at_provider": "the payment was refunded at the provider"}.get(params["reason"], params["reason"])
        text = f"Order {params['orderNumber']}: {reason}.\n\nPayment: {params['paymentId']} ({params['providerPaymentId']})\nAmount: {params['amount']}\n\nNo automatic refund exists. Settle it with the customer and Razorpay, then record the outcome as an order note."
    elif template == "replacement_update":
        subject = f"Replacement request {params['reference']}: {params['status']}"
        text = f"Hi {name},\n\n{params['message']}\n\nReference: {params['reference']}"
    elif template == "security_notice":
        subject = params.get("subject", "Security notice")
        text = params.get("message", "")
    else:
        raise ValueError(f"Unknown email template '{template}'")
    html = "<p>" + escape(text).replace("\n\n", "</p><p>").replace("\n", "<br>") + "</p>"
    return subject, text, html
