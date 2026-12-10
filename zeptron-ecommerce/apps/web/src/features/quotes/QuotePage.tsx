"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, BadgeCheck, Check, Cpu, FileText, ShieldCheck } from "lucide-react";
import { useSubmitQuote } from "@zeptron/data";
import { useUiStore } from "@zeptron/store";
import { Heading, PageButton } from "@/components/common/ui";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { routes } from "@/lib/routes";

export function QuotePage() {
  const nav = useNav();
  const showToast = useUiStore((s) => s.showToast);
  const { products } = useStoreCatalog();
  const submitQuote = useSubmitQuote();
  const [reference, setReference] = useState<string | null>(null);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    submitQuote.mutate(
      {
        company: text("company"), contact: text("contact"), phone: text("phone"), email: text("email"), gstin: text("gstin"),
        product: text("product"), quantity: Number(text("quantity")), timeline: text("timeline"), notes: text("notes"), deliveryLocation: "",
      },
      { onSuccess: (quote) => { setReference(quote.id); showToast("Your quote request is ready for the build desk."); } },
    );
  };

  return (
    <>
      <Heading title="Let's spec it together." subtitle="Tell our builders what you need. We’ll get back with a clear, no-pressure quote." />
      <div className="za-quote-layout">
        <section className="za-card">
          <div className="za-card-head"><h2>Request a bulk or custom-build quote</h2><span>Usually replies within 1 business day</span></div>
          <div className="za-card-body">
            {reference ? (
              <div className="za-quote-success">
                <div className="za-success-icon"><Check size={20} /></div>
                <h2>Request received · {reference}</h2>
                <p>We’ve sent an acknowledgement to your email. A AeroPartHub builder will follow up with compatibility notes and a clear quote.</p>
                <PageButton primary onClick={() => nav.go(routes.home)}>Back to the workshop</PageButton>
              </div>
            ) : (
              <form className="za-form-grid" onSubmit={onSubmit}>
                <div className="za-field"><label>Company name</label><input name="company" required placeholder="Company or organisation" /></div>
                <div className="za-field"><label>Contact person</label><input name="contact" required placeholder="Full name" /></div>
                <div className="za-field"><label>Phone number</label><input name="phone" required type="tel" placeholder="+91" /></div>
                <div className="za-field"><label>Email address</label><input name="email" required type="email" placeholder="you@example.com" /></div>
                <div className="za-field"><label>GSTIN <span className="za-subtle">(optional)</span></label><input name="gstin" maxLength={15} placeholder="15 characters" /></div>
                <div className="za-field"><label>Product or build</label>
                  <select name="product" defaultValue=""><option value="" disabled>Select gear or custom build</option>{products.map((p) => <option key={p.id}>{p.name}</option>)}<option>Custom drone build</option></select>
                </div>
                <div className="za-field"><label>Required quantity</label><input name="quantity" required type="number" min={1} placeholder="e.g. 24" /></div>
                <div className="za-field"><label>Delivery timeline</label>
                  <select name="timeline" required defaultValue=""><option value="" disabled>Select a timeframe</option><option>Within 2 weeks</option><option>Within 1 month</option><option>Within 3 months</option><option>Flexible</option></select>
                </div>
                <div className="za-field full"><label>Project notes</label><textarea name="notes" placeholder="Use case, compatibility questions, preferred delivery location..." /></div>
                <div className="za-field full">
                  <PageButton primary>Send quote request <ArrowRight size={14} /></PageButton>
                  <small className="za-subtle">No commitment. Your request will be shared with our quote team.</small>
                </div>
              </form>
            )}
          </div>
        </section>
        <aside>
          <div className="za-card za-quote-aside">
            <div className="za-card-head"><h2>Buying for a team?</h2></div>
            <div className="za-card-body">
              <div className="za-quote-benefit"><BadgeCheck size={16} /><span><strong>Volume pricing</strong><small>Quantity-based tiers appear on eligible gear.</small></span></div>
              <div className="za-quote-benefit"><Cpu size={16} /><span><strong>Compatibility help</strong><small>We’ll check components against your build.</small></span></div>
              <div className="za-quote-benefit"><FileText size={16} /><span><strong>GST-ready invoices</strong><small>Add a valid GSTIN at checkout.</small></span></div>
            </div>
          </div>
          <div className="za-notice" style={{ marginTop: 12 }}><ShieldCheck size={15} />A GST number tags a purchase for B2B reporting; it does not create a separate account.</div>
        </aside>
      </div>
    </>
  );
}
