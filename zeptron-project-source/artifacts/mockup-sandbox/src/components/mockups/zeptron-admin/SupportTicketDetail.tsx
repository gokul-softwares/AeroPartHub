import { ArrowLeft, Bot, CheckCircle2, MessageSquareText, Package, UserRound } from "lucide-react";
import { useEffect, useState } from "react";

type Row = Record<string, string | number | boolean>;
type ChatMessage = { speaker:string; at:string; message:string };
const money=(value:unknown)=>`₹${Number(value||0).toLocaleString("en-IN")}`;

function readConversation(raw:unknown):ChatMessage[] {
  try {
    const value=JSON.parse(String(raw||"[]")) as unknown;
    if(!Array.isArray(value))return [];
    return value.filter((message):message is ChatMessage=>!!message&&typeof message==="object"&&"speaker" in message&&"at" in message&&"message" in message)
      .sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  } catch { return []; }
}

export function SupportTicketDetail({ticket,customer,order,onBack,onResolve}:{ticket:Row;customer?:Row;order?:Row;onBack:()=>void;onResolve:(ticketId:string,notes:string)=>void}) {
  const [resolutionNotes,setResolutionNotes]=useState(String(ticket.resolutionNotes||""));
  const resolved=String(ticket.status)==="Resolved";
  const messages=readConversation(ticket.conversation);
  useEffect(()=>setResolutionNotes(String(ticket.resolutionNotes||"")),[ticket.id,ticket.resolutionNotes]);
  return <div className="za-ticket-detail">
    <div className="za-detail-top"><button className="za-back" onClick={onBack}><ArrowLeft size={14}/> Back to tickets</button><span className="za-pill violet">SUPPORT TICKET</span></div>
    <section className="za-card"><div className="za-card-head"><div><div className="za-eyebrow">CUSTOMER SUPPORT</div><h2>{String(ticket.id)} · {String(ticket.issue||"Support request")}</h2><small>Created {String(ticket.created||"Date not recorded")} · {String(ticket.order||"No linked order")}</small></div><span className={`za-pill ${resolved?"success":"warning"}`}>{String(ticket.status||"New")}</span></div>
      <div className="za-card-body za-ticket-context"><div><small>Customer</small><b>{String(ticket.customer||"Not recorded")}</b></div><div><small>Issue</small><b>{String(ticket.issue||"Not recorded")}</b></div><div><small>Linked order</small><b>{String(ticket.order||"No linked order")}</b></div></div>
    </section>
    <section className="za-card"><div className="za-card-head"><div><h2>Customer account</h2><small>Profile linked to this ticket</small></div><UserRound size={15}/></div>
      {customer?<div className="za-card-body"><div className="za-detail-list za-ticket-profile">
        <div><span>Customer name</span><b>{String(customer.name||ticket.customer||"Not recorded")}</b></div>
        <div><span>Email</span><b>{String(customer.email||"Email not recorded")}</b></div>
        <div><span>Phone</span><b>{String(customer.phone||"Phone not recorded")}</b></div>
        <div><span>Buyer type</span><b>{String(customer.type||"Account type not recorded")}</b></div>
        <div><span>GSTIN</span><b>{String(customer.gstin||"GSTIN not recorded")}</b></div>
        <div><span>Lifetime orders</span><b>{String(customer.orders??"Order count not recorded")}</b></div>
        <div><span>Lifetime value</span><b>{customer.value===undefined?"Lifetime value not recorded":money(customer.value)}</b></div>
        <div><span>Last active</span><b>{String(customer.last||"Last activity not recorded")}</b></div>
        <div className="za-ticket-address"><span>Primary address</span><b>{String(customer.address||"Address not recorded")}</b></div>
      </div></div>:<div className="za-empty"><UserRound size={20}/><strong>Customer account not found</strong><p>No matching customer profile is available for {String(ticket.customer||"this ticket")}. Contact details are not inferred from another account.</p></div>}
    </section>
    <section className="za-card"><div className="za-card-head"><div><h2>Linked order</h2><small>Read-only order context</small></div><Package size={15}/></div>
      {order?<div className="za-card-body za-ticket-order"><div><small>Order reference</small><b>{String(order.id)}</b></div><div><small>Order date</small><b>{String(order.date||"Not recorded")}</b></div><div><small>Status</small><span className="za-pill violet">{String(order.status||"Not recorded")}</span></div><div><small>Order total</small><b>{money(order.total)}</b></div><div className="za-ticket-order-product"><small>Items</small><b>{String(order.item||"Item details not recorded")}</b></div></div>:<div className="za-empty"><Package size={20}/><strong>Linked order unavailable</strong><p>This ticket’s order reference does not match an order in the local prototype.</p></div>}
    </section>
    <section className="za-card"><div className="za-card-head"><div><h2>Chat history</h2><small>Read-only customer and assistant messages · chronological</small></div><MessageSquareText size={15}/></div>
      {messages.length?<div className="za-card-body za-chat-history" aria-label="Read-only chatbot conversation">{messages.map((message,index)=>{const assistant=/assistant|bot/i.test(message.speaker);return <article className={`za-chat-message ${assistant?"is-assistant":"is-customer"}`} key={`${message.at}-${index}`}><div className="za-chat-message-head">{assistant?<Bot size={13}/>:<UserRound size={13}/>}<b>{message.speaker}</b><time>{message.at}</time></div><p>{message.message}</p></article>;})}</div>:<div className="za-empty"><MessageSquareText size={20}/><strong>No chat history recorded</strong><p>There are no conversation messages available for this ticket.</p></div>}
    </section>
    <section className="za-card"><div className="za-card-head"><div><h2>Resolution</h2><small>{resolved?`Resolved ${String(ticket.resolvedAt||"date not recorded")}`:"Add internal resolution notes before closing this ticket."}</small></div>{resolved&&<CheckCircle2 size={15} color="#397961"/>}</div>
      {resolved?<div className="za-card-body"><div className="za-ticket-resolver"><small>Resolved by</small><b>{ticket.resolvedByUserId===undefined||ticket.resolvedByUserId===""?"Not recorded":`${String(ticket.resolvedByName||"Staff")} · ${String(ticket.resolvedByUserId)}${ticket.resolvedByEmail?` · ${String(ticket.resolvedByEmail)}`:""} (prototype)`}</b></div><div className="za-resolution-saved"><small>Saved resolution notes</small><p>{String(ticket.resolutionNotes||"No resolution notes were recorded.")}</p></div></div>:<form className="za-card-body za-resolution-form" onSubmit={event=>{event.preventDefault();onResolve(String(ticket.id),resolutionNotes);}}>
        <label className="za-field">Resolution notes<textarea required minLength={3} value={resolutionNotes} onChange={event=>setResolutionNotes(event.target.value)} placeholder="Record the steps taken and the outcome for the customer."/></label>
        <div className="za-inline za-resolution-actions"><small className="za-subtle">Saved locally to this prototype ticket. No customer notification is sent.</small><button type="submit" className="za-btn primary" disabled={resolutionNotes.trim().length<3}><CheckCircle2 size={14}/> Mark as resolved</button></div>
      </form>}
    </section>
  </div>;
}
