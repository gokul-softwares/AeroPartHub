import { ArrowLeft, Building2, CheckCircle2, Heart, Package, UserRound } from "lucide-react";
import type { ReactNode } from "react";

type Row = Record<string, string | number | boolean>;

const wishlists:Record<string,string[]> = {
  "Arjun Mehta":["AF-X5-01","VE-4S-1500","TL-2207-1750"],
  "Skybound Robotics LLP":["AF-X5-01","NX-45A-4IN1"],
  "Priya Kulkarni":["PP-6S-01","VE-6S-2200"],
  "TinkerLab Academy":["SS-MINI-CAM","AF-X5-01"],
};

const money=(value:unknown)=>`₹${Number(value||0).toLocaleString("en-IN")}`;

function DetailHeader({title,subtitle,status,icon,backLabel,onBack}:{title:string;subtitle:string;status?:string;icon:ReactNode;backLabel:string;onBack:()=>void}) {
  return <><div className="za-detail-top"><button className="za-back" onClick={onBack}><ArrowLeft size={14}/> Back to {backLabel}</button><span className="za-pill violet">{icon} DETAIL</span></div><section className="za-card za-focused-detail"><div className="za-card-head"><div><h2>{title}</h2><small>{subtitle}</small></div>{status&&<span className={`za-pill ${status==="Fulfilled"?"success":"violet"}`}>{status}</span>}</div></section></>;
}

function ProfileTable({orders,onOpenOrder}:{orders:Row[];onOpenOrder:(order:Row)=>void}) {
  if(!orders.length)return <div className="za-empty"><Package size={20}/><strong>No matching orders</strong><p>No orders for this customer are recorded in the available prototype data.</p></div>;
  return <div className="za-table-wrap"><table className="za-table"><thead><tr><th>Order</th><th>Placed</th><th>Total</th><th>Status</th></tr></thead><tbody>{orders.map(order=><tr className="click-row" key={String(order.id)} onClick={()=>onOpenOrder(order)}><td data-label="Order"><button className="za-link" onClick={event=>{event.stopPropagation();onOpenOrder(order);}}>{String(order.id)}</button></td><td data-label="Placed">{String(order.date||"Not recorded")}</td><td data-label="Total"><b>{money(order.total)}</b></td><td data-label="Status"><span className="za-pill violet">{String(order.status||"Not recorded")}</span></td></tr>)}</tbody></table></div>;
}

export function CustomerProfileDetail({customer,orders,products,onBack,onOpenOrder}:{customer:Row;orders:Row[];products:Row[];onBack:()=>void;onOpenOrder:(order:Row)=>void}) {
  const name=String(customer.name||"Customer");
  const matchingOrders=orders.filter(order=>String(order.customer)===name);
  const wishlist=(wishlists[name]||[]).map(sku=>products.find(product=>String(product.sku)===sku)).filter((product):product is Row=>Boolean(product));
  return <div className="za-focused-detail-page">
    <DetailHeader title={name} subtitle="Customer account · complete profile" status={String(customer.type||"")} icon={<UserRound size={12}/>} backLabel="Customer list" onBack={onBack}/>
    <section className="za-card za-customer-profile-card"><div className="za-card-head"><div><h2>Profile details</h2><small>Account and contact information on file</small></div><span className="za-pill violet">{String(customer.type||"Customer")}</span></div><div className="za-card-body"><div className="za-detail-list za-profile-details">
      <div><span>Email</span><b>{String(customer.email||"Not recorded")}</b></div><div><span>Phone</span><b>{String(customer.phone||"Not recorded")}</b></div>
      <div><span>GSTIN</span><b>{String(customer.gstin||"Not recorded")}</b></div><div><span>Last active</span><b>{String(customer.last||"Not recorded")}</b></div>
      <div><span>Lifetime orders</span><b>{String(customer.orders??"Not recorded")}</b></div><div><span>Lifetime value</span><b>{money(customer.value)}</b></div>
      <div className="za-profile-address"><span>Primary address</span><b>{String(customer.address||"Address not recorded")}</b></div>
    </div></div></section>
    <section className="za-card za-profile-section"><div className="za-card-head"><div><h2>Order history</h2><small>{matchingOrders.length} matching order{matchingOrders.length===1?"":"s"} · select an order to open its detail</small></div></div><ProfileTable orders={matchingOrders} onOpenOrder={onOpenOrder}/></section>
    <section className="za-card za-profile-section"><div className="za-card-head"><div><h2>Wishlist</h2><small>Products saved by this customer</small></div><Heart size={15}/></div>{wishlist.length?<div className="za-card-body"><div className="za-customer-wishlist">{wishlist.map(product=><article className="za-wishlist-item" key={String(product.sku)}><span className="za-thumb"><Package size={15}/></span><span><b>{String(product.name)}</b><small>{String(product.sku)} · {money(product.price)}</small></span></article>)}</div></div>:<div className="za-empty"><Package size={20}/><strong>No wishlist items</strong><p>This customer has no wishlist products in the available prototype data.</p></div>}</section>
  </div>;
}

const submittedFields:[string,string][]=[
  ["Company","company"],["Contact person","contact"],["Email","email"],["Phone","phone"],["GSTIN","gstin"],
  ["Requested product / configuration","product"],["Quantity","quantity"],["Required timeline","timeline"],
  ["Delivery location","deliveryLocation"],["Budget","budget"],["Submitted","submittedAt"],
];

export function B2bRequestDetail({request,onBack,onFulfill}:{request:Row;onBack:()=>void;onFulfill:(request:Row)=>void}) {
  const fulfilled=String(request.status)==="Fulfilled";
  return <div className="za-focused-detail-page">
    <DetailHeader title={`${String(request.id)} · ${String(request.company||"Business request")}`} subtitle={`Customer-submitted form · ${String(request.submittedAt||"submission date not recorded")}`} status={String(request.status||"New")} icon={<Building2 size={12}/>} backLabel="Bulk quote requests" onBack={onBack}/>
    <section className="za-card"><div className="za-card-head"><div><h2>Submitted requirements</h2><small>Original details provided by the customer</small></div></div><div className="za-card-body"><div className="za-detail-list za-b2b-submission">{submittedFields.map(([label,key])=><div key={key}><span>{label}</span><b>{String(request[key]||"Not provided")}</b></div>)}<div className="za-b2b-notes"><span>Additional notes</span><b>{String(request.notes||"No additional notes provided.")}</b></div></div></div></section>
    <section className="za-card"><div className="za-card-head"><div><h2>Request fulfilment</h2><small>Mark completed when this request has been handled.</small></div></div><div className="za-card-body">{fulfilled?<div className="za-notice za-b2b-fulfilled-note"><CheckCircle2 size={14}/> Fulfilled{request.fulfilledAt?` · ${String(request.fulfilledAt)}`:""}</div>:<div className="za-inline"><button className="za-btn primary" onClick={()=>onFulfill(request)}><CheckCircle2 size={14}/> Mark as Fulfilled</button></div>}</div></section>
  </div>;
}
