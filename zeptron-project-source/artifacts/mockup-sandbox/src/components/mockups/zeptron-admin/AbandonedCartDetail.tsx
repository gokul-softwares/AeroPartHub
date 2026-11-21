import { ArrowLeft, CheckCircle2, Mail, Package, Percent, Send, ShoppingCart } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { calculateDiscount, formatDiscount, formatInr, roundMoney, type DiscountType } from "./discountModel";

type Row = Record<string, string | number | boolean>;
type CartLine = { sku?:string; product?:string; quantity?:number; unitPrice?:number };

export function AbandonedCartDetail({cart,products,onBack,onSendOffer}:{cart:Row;products:Row[];onBack:()=>void;onSendOffer:(cart:Row,offer:{type:DiscountType;value:number;discountAmount:number;finalTotal:number})=>void}) {
  const [formOpen,setFormOpen]=useState(false);
  const [discountType,setDiscountType]=useState<DiscountType>("percentage");
  const [discountValue,setDiscountValue]=useState("");
  const [error,setError]=useState("");
  let cartLines:CartLine[]=[];
  try {
    const parsed=JSON.parse(String(cart.itemsJson||"[]")) as unknown;
    if(Array.isArray(parsed))cartLines=parsed as CartLine[];
  } catch { cartLines=[]; }
  const lines=cartLines.map(line=>{
    const product=products.find(candidate=>String(candidate.sku)===String(line.sku||""));
    return {sku:String(line.sku||""),name:String(product?.name||line.product||"Item details not recorded"),quantity:Math.max(1,Number(line.quantity)||1),unitPrice:Number(line.unitPrice??product?.price??0)};
  });
  const subtotal=lines.reduce((sum,line)=>sum+line.quantity*line.unitPrice,0);
  const recordedTotal=String(cart.value??"").trim()?Number(cart.value):Number.NaN;
  const cartTotal=Number.isFinite(recordedTotal)&&recordedTotal>=0?roundMoney(recordedTotal):roundMoney(subtotal);
  const calculation=calculateDiscount(discountType,discountValue,cartTotal);
  const savedDiscount=Number(cart.offerDiscountAmount);
  const savedTotal=Number(cart.offerFinalTotal);
  const submitOffer=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(!calculation){setError(discountType==="percentage"?"Enter a percentage greater than 0 and no more than 100%.":"Enter an amount greater than ₹0 and no more than the cart total.");return;}
    const value=discountType==="amount"?roundMoney(Number(discountValue)):Number(discountValue);
    onSendOffer(cart,{type:discountType,value,discountAmount:calculation.discountAmount,finalTotal:calculation.finalTotal});
  };
  return <div className="za-cart-detail">
    <div className="za-detail-top"><button className="za-back" onClick={onBack}><ArrowLeft size={14}/> Back to abandoned carts</button><span className="za-pill violet">CART DETAIL</span></div>
    <section className="za-card"><div className="za-card-head"><div><div className="za-eyebrow">ABANDONED CART</div><h2>{String(cart.id||"Cart")} · {String(cart.customer||"Customer")}</h2><small>Left {String(cart.left||"time not recorded")}</small></div><span className="za-pill warning">Awaiting follow-up</span></div>
      <div className="za-card-body za-cart-customer"><div><small>Customer</small><b>{String(cart.customer||"Not recorded")}</b></div><div><small>Email</small><b>{String(cart.email||"Not recorded")}</b></div><div><small>Last activity</small><b>{String(cart.left||"Not recorded")}</b></div></div>
    </section>
    <section className="za-card"><div className="za-card-head"><div><h2>Items in cart</h2><small>{lines.reduce((sum,line)=>sum+line.quantity,0)} units</small></div><ShoppingCart size={15}/></div>
      {lines.length?<div className="za-table-wrap"><table className="za-table"><thead><tr><th>Product</th><th>SKU</th><th>Quantity</th><th>Unit price</th><th>Subtotal</th></tr></thead><tbody>{lines.map((line,index)=><tr key={`${line.sku}-${index}`}><td data-label="Product"><div className="za-item"><span className="za-thumb"><Package size={15}/></span><span className="za-item-copy"><b>{line.name}</b></span></div></td><td data-label="SKU">{line.sku||"Not recorded"}</td><td data-label="Quantity">{line.quantity}</td><td data-label="Unit price">{formatInr(line.unitPrice)}</td><td data-label="Subtotal"><b>{formatInr(line.unitPrice*line.quantity)}</b></td></tr>)}</tbody></table></div>:<div className="za-empty"><Package size={20}/><strong>Item details unavailable</strong><p>No cart items are recorded for this customer.</p></div>}
      <div className="za-order-items-total"><span>Cart amount</span><b>{formatInr(cartTotal)}</b></div>
    </section>
      {cart.offeredDiscount?<section className="za-card"><div className="za-card-head"><div><h2>Offer sent</h2><small>{String(cart.offerSentAt||"Recorded in this prototype")}</small></div><span className="za-pill success">SIMULATED</span></div><div className="za-card-body"><div className="za-notice"><CheckCircle2 size={15}/> {String(cart.offeredDiscount)} · no real notification was sent.</div><div className="za-cart-offer-summary"><div><small>Cart total</small><b>{formatInr(cartTotal)}</b></div><div><small>Discount amount</small><b>− {Number.isFinite(savedDiscount)?formatInr(savedDiscount):"—"}</b></div><div className="is-total"><small>Total after discount</small><b>{Number.isFinite(savedTotal)?formatInr(savedTotal):"—"}</b></div></div></div></section>:<section className="za-card"><div className="za-card-head"><div><h2>Cart recovery</h2><small>Prepare a one-time discount notification for this customer.</small></div><Mail size={15}/></div><div className="za-card-body">{!formOpen?<button className="za-btn primary" onClick={()=>setFormOpen(true)}><Percent size={14}/> Offer a discount</button>:<form className="za-cart-offer-form" onSubmit={submitOffer}><div className="za-form"><label className="za-field">Discount type<select value={discountType} onChange={event=>{setDiscountType(event.target.value as DiscountType);setError("");}}><option value="percentage">Percentage</option><option value="amount">Amount</option></select></label><label className="za-field">Discount value<input autoFocus required type="number" min="0.01" max={discountType==="percentage"?100:undefined} step="0.01" inputMode="decimal" value={discountValue} aria-invalid={!!error} aria-describedby={error?"cart-offer-error":"cart-offer-help"} placeholder={discountType==="percentage"?"e.g. 8":"e.g. 500"} onChange={event=>{setDiscountValue(event.target.value);setError("");}}/></label></div><small id="cart-offer-help" className="za-subtle">{discountType==="percentage"?"Enter a percentage greater than 0 and no more than 100%.":"Enter a fixed INR amount greater than 0 and no more than the cart total."} The notification is simulated; nothing is sent externally.</small><div className="za-cart-offer-preview" aria-live="polite"><div><small>Cart total</small><b>{formatInr(cartTotal)}</b></div><div><small>Discount</small><b>{calculation?`− ${formatInr(calculation.discountAmount)}`:"—"}</b></div><div className="is-total"><small>Total after discount</small><b>{calculation?formatInr(calculation.finalTotal):"—"}</b></div>{calculation&&<span className="za-pill violet">{formatDiscount(discountType,Number(discountValue))}</span>}</div>{error&&<p id="cart-offer-error" role="alert" className="za-stock-error">{error}</p>}<div className="za-inline" style={{marginTop:12}}><button type="button" className="za-btn" onClick={()=>{setFormOpen(false);setError("");}}>Cancel</button><button type="submit" className="za-btn primary"><Send size={13}/> Make an offer</button></div></form>}</div></section>}
  </div>;
}
