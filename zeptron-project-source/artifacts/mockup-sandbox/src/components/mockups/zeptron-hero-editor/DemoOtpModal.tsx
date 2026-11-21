import { useRef, useState } from "react";
import { Check, LockKeyhole, RotateCw, X } from "lucide-react";
import { useModalFocus } from "./useModalFocus";
import "./hero-dialogs.css";

export default function DemoOtpModal({ title, onConfirm, onCancel }: { title: string; onConfirm: () => void; onCancel: () => void }) {
  const dialogRef = useRef<HTMLElement | null>(null);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [resent, setResent] = useState(false);
  useModalFocus(dialogRef, sent ? ".hc-otp-input input" : ".hc-otp-send", onCancel);
  const confirm = () => {
    if (!/^\d{6}$/.test(code)) { setError("Enter a six-digit demo code."); return; }
    onConfirm();
  };
  return <div className="hc-otp-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onCancel(); }}>
    <section ref={dialogRef} tabIndex={-1} className="hc-otp-modal" role="dialog" aria-modal="true" aria-labelledby="hc-otp-title">
      <button className="hc-otp-close" aria-label="Cancel" onClick={onCancel}><X size={17}/></button>
      <span className="hc-otp-mark"><LockKeyhole size={20}/></span>
      <div className="hc-otp-kicker">STAFF CONFIRMATION · DEMO</div><h2 id="hc-otp-title">{title}</h2>
      <p>{sent ? "A simulated code is ready. No email has been sent." : "Confirm this storefront change with a simulated email code."}</p>
      <div className="hc-otp-address"><span>Demo staff email</span><b>ananya@zeptron.co</b></div>
      {!sent ? <button className="hc-btn primary hc-otp-send" onClick={() => { setSent(true); setError(""); }}>Request demo code</button> :
        <><label className="hc-otp-input">Six-digit code<input autoFocus inputMode="numeric" maxLength={6} placeholder="••••••" value={code} onChange={event => { setCode(event.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }} /></label>
          {error && <small className="hc-otp-error">{error}</small>}
          <div className="hc-otp-actions"><button className="hc-btn light" onClick={onCancel}>Cancel</button><button className="hc-btn primary" onClick={confirm}><Check size={14}/> Confirm & apply</button></div>
          <button className="hc-otp-resend" onClick={() => { setCode(""); setError(""); setResent(true); }}>{resent ? <><Check size={13}/> Demo code refreshed</> : <><RotateCw size={13}/> Resend simulated code</>}</button>
          <small className="hc-otp-demo-note">Browser-local demo only. Any six digits are accepted; nothing is emailed.</small>
        </>}
    </section>
  </div>;
}
