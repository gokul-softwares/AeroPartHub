"use client";

import { useMemo, useState, type FormEvent } from "react";
import { ArrowRight, Check, CreditCard, Landmark, LockKeyhole, MapPin, Plus, ShieldCheck, Wallet, X } from "lucide-react";
import { usePlaceOrder } from "@zeptron/data";
import { emptyAddress, useAccountStore, useCartStore, useCheckoutStore, useUiStore } from "@zeptron/store";
import type { Address } from "@zeptron/types";
import { buildCartLines, computeCartTotals, formatMoney } from "@zeptron/utils";
import { Heading, PageButton, Status } from "@/components/common/ui";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { routes } from "@/lib/routes";

type AddressKind = "shipping" | "billing";
const PAYMENT_METHODS = ["UPI", "Credit / debit card", "Netbanking"] as const;

const formatLine = (a: Address) => `${a.line1}${a.line2 ? `, ${a.line2}` : ""}`;

function NewAddressForm({ draft, setDraft, onSave, onClose }: {
  draft: Address; setDraft: (a: Address) => void; onSave: (event: FormEvent<HTMLFormElement>) => void; onClose: () => void;
}) {
  const field = (key: keyof Address) => (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value });
  return (
    <form className="za-checkout-new-address-form" onSubmit={onSave}>
      <div className="za-checkout-new-address-head"><strong>Add a new address</strong><button type="button" aria-label="Close new address form" onClick={onClose}><X size={14} /></button></div>
      <div className="za-checkout-new-address-grid">
        <label className="za-field"><span>Recipient</span><input required value={draft.recipient} onChange={field("recipient")} /></label>
        <label className="za-field"><span>Phone number</span><input required type="tel" value={draft.phone} onChange={field("phone")} /></label>
        <label className="za-field full"><span>Address line 1</span><input required value={draft.line1} onChange={field("line1")} placeholder="Flat, building, street" /></label>
        <label className="za-field full"><span>Address line 2 <small>(optional)</small></span><input value={draft.line2} onChange={field("line2")} placeholder="Area or landmark" /></label>
        <label className="za-field"><span>City</span><input required value={draft.city} onChange={field("city")} /></label>
        <label className="za-field"><span>State</span><input required value={draft.state} onChange={field("state")} /></label>
        <label className="za-field"><span>PIN code</span><input required inputMode="numeric" maxLength={6} value={draft.postalCode} onChange={(e) => setDraft({ ...draft, postalCode: e.target.value.replace(/\D/g, "").slice(0, 6) })} /></label>
        <label className="za-field"><span>Address type</span>
          <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as Address["type"] })}><option>Home</option><option>Office</option><option>Warehouse</option><option>Other</option></select>
        </label>
        <div className="za-checkout-new-address-actions"><PageButton primary>Save address</PageButton><PageButton onClick={onClose}>Cancel</PageButton></div>
      </div>
    </form>
  );
}

export function CheckoutPage() {
  const nav = useNav();
  const showToast = useUiStore((s) => s.showToast);
  const { products } = useStoreCatalog();
  const items = useCartStore((s) => s.items);
  const couponApplied = useCartStore((s) => s.couponApplied);
  const clearCart = useCartStore((s) => s.clear);
  const profile = useAccountStore((s) => s.profile);
  const addresses = useAccountStore((s) => s.addresses);
  const saveAddress = useAccountStore((s) => s.saveAddress);
  const setPlacedOrder = useCheckoutStore((s) => s.setPlacedOrder);
  const placeOrder = usePlaceOrder();

  const lines = useMemo(() => buildCartLines(products, items), [products, items]);
  const totals = computeCartTotals(lines, couponApplied);

  const defaultId = addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? 0;
  const [step, setStep] = useState(0);
  const [payment, setPayment] = useState<string>("UPI");
  const [shippingId, setShippingId] = useState(defaultId);
  const [billingId, setBillingId] = useState(defaultId);
  const [sameBilling, setSameBilling] = useState(true);
  const [newFor, setNewFor] = useState<AddressKind | null>(null);
  const [draft, setDraft] = useState<Address>(() => emptyAddress(profile));
  const [pinChecked, setPinChecked] = useState(false);

  const shipping = addresses.find((a) => a.id === shippingId) ?? null;
  const billing = sameBilling ? shipping : addresses.find((a) => a.id === billingId) ?? null;
  const [processing, setProcessing] = useState(false);

  const beginNew = (kind: AddressKind) => { setDraft(emptyAddress(profile)); setNewFor(kind); };
  const saveNew = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = saveAddress({ ...draft, id: 0 });
    if (newFor === "shipping") { setShippingId(id); setPinChecked(false); } else setBillingId(id);
    setNewFor(null);
    showToast("Address added to your saved addresses.");
  };

  const place = () => {
    if (processing) return;
    if (!shipping || !billing) { setStep(0); showToast("Choose a shipping and billing address before placing your order."); return; }
    const method = `Razorpay Test · ${payment}`;
    setProcessing(true);
    // Simulated provider latency, then the order is created through the API client.
    window.setTimeout(() => {
      placeOrder.mutate(
        {
          lines: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
          total: totals.total, paymentMethod: method, customerName: `${profile.firstName} ${profile.lastName}`,
          email: profile.email, shippingAddress: shipping, billingAddress: billing,
        },
        {
          onSuccess: (order) => {
            setPlacedOrder({ reference: order.id, total: totals.total, method, email: profile.email, shippingAddress: shipping, billingAddress: billing });
            clearCart();
            nav.go(routes.orderSuccess);
          },
          onSettled: () => setProcessing(false),
        },
      );
    }, 700);
  };

  const addressOptions = (kind: AddressKind) => {
    const selectedId = kind === "shipping" ? shippingId : billingId;
    return (
      <>
        <div className="za-checkout-address-options" role="radiogroup" aria-label={`${kind === "shipping" ? "Shipping" : "Billing"} address`}>
          {addresses.map((a) => (
            <label className={`za-checkout-address-option${selectedId === a.id ? " selected" : ""}`} key={`${kind}-${a.id}`}>
              <input type="radio" name={`checkout-${kind}-address`} value={a.id} checked={selectedId === a.id}
                onChange={() => { if (kind === "shipping") { setShippingId(a.id); setPinChecked(false); } else setBillingId(a.id); }} />
              <span className="za-checkout-address-check"><Check size={12} /></span>
              <span className="za-checkout-address-copy">
                <span className="za-checkout-address-label"><strong>{a.type}</strong>{a.isDefault && <em>Default</em>}</span>
                <strong>{a.recipient}</strong>
                <span>{formatLine(a)}</span>
                <span>{a.city}, {a.state} {a.postalCode}</span>
                <small>{a.phone}</small>
              </span>
            </label>
          ))}
        </div>
        {addresses.length === 0 && <div className="za-checkout-address-empty"><MapPin size={17} /><span>No saved addresses yet. Add one to continue.</span></div>}
        {newFor === kind && <NewAddressForm draft={draft} setDraft={setDraft} onSave={saveNew} onClose={() => setNewFor(null)} />}
      </>
    );
  };

  const addressBlock = (title: string, a: Address | null) => (
    <article><small>{title}</small><strong>{a?.recipient}</strong><span>{a && formatLine(a)}</span><span>{a?.city}, {a?.state} {a?.postalCode}</span></article>
  );

  return (
    <>
      <Heading title="Secure checkout" subtitle="Choose saved delivery details, then pay securely with our test provider." />
      <div className="za-stepper">
        <span className={`za-step${step === 0 ? " active" : ""}`}><b>1</b> Delivery</span><span className="za-progress-line" />
        <span className={`za-step${step === 1 ? " active" : ""}`}><b>2</b> Payment</span><span className="za-progress-line" />
        <span className={`za-step${step === 2 ? " active" : ""}`}><b>3</b> Review</span>
      </div>
      <div className="za-checkout-grid">
        <section className="za-card">
          <div className="za-card-head"><h2>{step === 0 ? "Delivery address" : step === 1 ? "Payment method" : "Review your order"}</h2><small>Step {step + 1} of 3</small></div>
          <div className="za-card-body">
            {step === 0 && (
              <form className="za-form-grid za-checkout-delivery-form" onSubmit={(e) => { e.preventDefault(); if (!shipping || !billing) { showToast("Choose a shipping and billing address to continue."); return; } setStep(1); }}>
                <section className="za-checkout-address-section full">
                  <div className="za-checkout-address-heading">
                    <span><strong>Shipping address</strong><small>Select a saved address for delivery</small></span>
                    <button type="button" className="za-checkout-add-address" onClick={() => beginNew("shipping")}><Plus size={13} /> Add new address</button>
                  </div>
                  {addressOptions("shipping")}
                </section>
                <label className="za-checkout-same-billing full">
                  <input type="checkbox" checked={sameBilling} onChange={(e) => setSameBilling(e.target.checked)} />
                  <span><strong>Use shipping address for billing</strong><small>Billing details will match your selected delivery address.</small></span>
                </label>
                {!sameBilling && (
                  <section className="za-checkout-address-section full">
                    <div className="za-checkout-address-heading">
                      <span><strong>Billing address</strong><small>Choose from saved addresses or add a new one</small></span>
                      <button type="button" className="za-checkout-add-address" onClick={() => beginNew("billing")}><Plus size={13} /> Add new address</button>
                    </div>
                    {addressOptions("billing")}
                  </section>
                )}
                <div className="za-field full"><label>GSTIN <span className="za-subtle">(optional, for business invoice)</span></label><input maxLength={15} placeholder="15-character GST identification number" /><small className="za-subtle">Providing a GSTIN tags this purchase for B2B invoicing.</small></div>
                <div className="za-field full">
                  <button type="button" className="za-mini-button" onClick={() => { setPinChecked(true); showToast(shipping?.postalCode ? "Serviceable with DTDC standard delivery." : "Choose a saved shipping address first."); }}><MapPin size={13} /> Check delivery availability</button>
                  {pinChecked && <small>{shipping?.postalCode ? `DTDC standard delivery · ${shipping.postalCode} · estimated 3–6 business days` : "Choose a shipping address first."}</small>}
                </div>
                <div className="za-field full"><PageButton primary>Continue to payment <ArrowRight size={14} /></PageButton></div>
              </form>
            )}

            {step === 1 && (
              <div>
                <div className="za-notice za-checkout-mock-notice"><ShieldCheck size={16} /><span>Payments are simulated with the AeroPartHub mock provider. No real charge will be made.</span></div>
                <div className="za-checkout-provider"><span className="za-checkout-provider-icon"><Wallet size={19} /></span><span><strong>Razorpay Test Checkout</strong><small>Secure mock payment · test mode</small></span><Status>Test mode</Status></div>
                <div className="za-payment-grid">
                  {PAYMENT_METHODS.map((method) => (
                    <label className={`za-payment-option${payment === method ? " selected" : ""}`} key={method}>
                      <input type="radio" name="payment" checked={payment === method} onChange={() => setPayment(method)} />
                      <span>{method === "UPI" ? <Wallet size={18} /> : method.includes("card") ? <CreditCard size={18} /> : <Landmark size={18} />}</span>
                      <span><strong>{method}</strong><small>Available through the mock provider</small></span>
                      {payment === method && <Check size={15} style={{ marginLeft: "auto", color: "#0b63f6" }} />}
                    </label>
                  ))}
                </div>
                <div className="za-checkout-actions">
                  <PageButton onClick={() => setStep(0)} icon={<ArrowRight size={14} style={{ transform: "rotate(180deg)" }} />}>Back to addresses</PageButton>
                  <PageButton primary onClick={() => setStep(2)}>Review order <ArrowRight size={14} /></PageButton>
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <div className="za-checkout-review-addresses">
                  {addressBlock("Shipping to", shipping)}
                  {!sameBilling && addressBlock("Billing address", billing)}
                </div>
                <div className="za-checkout-review-payment"><Wallet size={15} /><span>Paying with <strong>{payment}</strong> via Razorpay Test Checkout</span></div>
                <p className="za-subtle za-checkout-delivery-note">DTDC standard delivery · estimated 3–6 business days · tracking link sent by email.</p>
                {lines.map(({ product, quantity }) => <div className="za-review-order-line" key={product.id}><span>{quantity} × {product.name}</span><strong>{formatMoney(product.price * quantity)}</strong></div>)}
                <div className="za-checkout-actions">
                  <PageButton onClick={() => setStep(1)}>Change payment</PageButton>
                  <button type="button" className="za-btn za-btn-primary" disabled={processing || lines.length === 0} onClick={place}>
                    <LockKeyhole size={13} />{processing ? "Processing payment…" : `Pay & place order · ${formatMoney(totals.total)}`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        <aside className="za-order-summary">
          <h3>Order summary</h3>
          {lines.map(({ product, quantity }) => <div className="za-summary-item" key={product.id}><span>{quantity} × {product.name}</span><strong>{formatMoney(product.price * quantity)}</strong></div>)}
          <div className="za-total-row"><span>Shipping · DTDC</span><span>{totals.shipping ? formatMoney(totals.shipping) : "Free"}</span></div>
          <div className="za-total-row"><span>GST</span><span>{formatMoney(totals.tax)}</span></div>
          <div className="za-total-row"><span>Discount</span><span>{totals.discount ? `−${formatMoney(totals.discount)}` : "—"}</span></div>
          <div className="za-total-row"><strong>Total</strong><strong>{formatMoney(totals.total)}</strong></div>
          <p className="za-secure-note"><ShieldCheck size={13} /> Encrypted and PCI-aligned payment</p>
        </aside>
      </div>
    </>
  );
}
