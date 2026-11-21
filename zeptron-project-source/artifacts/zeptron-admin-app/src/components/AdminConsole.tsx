import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Redirect } from "wouter";
import type { CSSProperties, MouseEvent, TouchEvent } from "react";
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, ArrowUpRight, BatteryCharging, Bell, Box,
  Building2, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, CircleDollarSign,
  ChevronRight, Cpu, CreditCard, Download, FileText, Gauge,
  Headphones, Home, Layers3, LayoutDashboard, LockKeyhole, MapPin, Menu,
  Package, PackageCheck, Plus, RefreshCw, Search, Send, Settings2, Shield,
  ShoppingCart, SlidersHorizontal, Sparkles, TicketPercent, Truck, Users, Warehouse,
  X, Zap,
} from "lucide-react";
import "./AdminConsole.css";
import "./CanvasSync.css";
import HeroContentEditor from "../../../mockup-sandbox/src/components/mockups/zeptron-hero-editor/HeroContentEditor";
import HomepageCategoriesEditor from "../../../mockup-sandbox/src/components/mockups/zeptron-admin/HomepageCategoriesEditor";
import { CUSTOMER_CATEGORY_BLUEPRINT_NAMES } from "../../../mockup-sandbox/src/components/mockups/zeptron-admin/customerCategoryNames";
import { CategoryManagement, useCategorySchema } from "./CategoryManagement";
import { KnowledgeSync } from "./KnowledgeSync";
import { getKnowledgeChanges, sampleIndexedProducts } from "./knowledgeSyncModel";
import type { KnowledgeProduct } from "./knowledgeSyncModel";
import { CatalogCustomerPolicies, CatalogProductOverview } from "./CatalogCustomerContent";
import { customerContentValues, customerProductFields, productGallery, validProductImage } from "./customerProductContent";
import { B2bRequestDetail, CustomerProfileDetail } from "./AdminCustomerAndB2bDetails";
import { AbandonedCartDetail } from "./AbandonedCartDetail";
import { SupportTicketDetail } from "./SupportTicketDetail";
import { formatDiscount, formatInr, parseLegacyDiscount, roundMoney } from "./discountModel";
import { appendAuditEvent, captureAuditActor, getAuditEvents, subscribeAudit } from "./auditStore";
import type { AuditEvent } from "./auditStore";

type Role = "Owner/Admin" | "Inventory Manager" | "Order Manager" | "Support";
type Page = string;
type Row = Record<string, string | number | boolean>;
type Group = { name: string; icon: typeof Home; pages: { id: string; label: string }[]; roles: Role[] };

const auditFieldLabel = (key:string) => key
  .replace(/([a-z0-9])([A-Z])/g,"$1 $2")
  .replace(/[_-]/g," ")
  .replace(/\b\w/g,letter=>letter.toUpperCase())
  .replace(/^Base Price$/,"Price")
  .replace(/^On Hand$/,"Available stock")
  .replace(/^Threshold$/,"Stock threshold");

function auditValueText(value:unknown,key=""):string {
  if(value===undefined||value===null||value==="")return "Not recorded";
  if(typeof value==="boolean")return value?"Yes":"No";
  if(typeof value==="number"){
    if(/price|amount|total|value/i.test(key))return formatInr(value);
    return String(value);
  }
  if(Array.isArray(value))return value.length?value.map(item=>auditValueText(item)).join(", "):"None";
  if(typeof value==="object")return Object.entries(value as Record<string,unknown>)
    .map(([childKey,childValue])=>`${auditFieldLabel(childKey)}: ${auditValueText(childValue,childKey)}`).join(" · ");
  return String(value);
}

function AuditChangePanel({title,value}:{title:string;value:unknown}) {
  const entries=value&&typeof value==="object"&&!Array.isArray(value)?Object.entries(value as Record<string,unknown>):null;
  return <section className="za-audit-change-panel">
    <h3>{title}</h3>
    {entries?<dl>{entries.map(([key,item])=><div key={key}><dt>{auditFieldLabel(key)}</dt><dd>{auditValueText(item,key)}</dd></div>)}</dl>:<p>{auditValueText(value)}</p>}
  </section>;
}

function ReadableStaffActivity() {
  const events=useSyncExternalStore(subscribeAudit,getAuditEvents,getAuditEvents);
  const [selected,setSelected]=useState<AuditEvent|null>(null);
  const [query,setQuery]=useState("");
  const [module,setModule]=useState("All modules");
  const modules=useMemo(()=>["All modules",...Array.from(new Set(events.map(event=>event.module)))],[events]);
  const filtered=events.filter(event=>(module==="All modules"||event.module===module)&&
    `${event.actor.name} ${event.actor.id} ${event.action} ${event.entity} ${event.reference}`.toLowerCase().includes(query.toLowerCase()));
  const formatTime=(value:string)=>{
    const date=new Date(value);
    return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(date)+" IST";
  };
  return <div className="za-activity">
    <div className="za-notice"><Shield size={14}/><span><b>Prototype-local activity</b> · Stored in this browser, not a secure or authoritative backend audit log.</span></div>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Staff activity</h2><small>Committed admin actions · {events.length} entries</small></div><span className="za-pill violet">ADMIN ONLY</span></div>
      <div className="za-table-tools"><label className="za-filter-input"><Search size={13}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search actor, action or reference" aria-label="Search staff activity"/></label>
        <select className="za-select" value={module} onChange={event=>setModule(event.target.value)} aria-label="Filter by module">{modules.map(item=><option key={item}>{item}</option>)}</select>
        <span className="za-subtle" style={{fontSize:9}}>Only completed or explicitly simulated operations are recorded.</span>
      </div>
      {filtered.length?<div className="za-table-wrap"><table className="za-table za-activity-table"><thead><tr><th>When</th><th>Staff member</th><th>Module / action</th><th>Affected record</th><th>Outcome</th></tr></thead><tbody>
        {filtered.map(event=><tr key={event.id} className="click-row" tabIndex={0} onClick={()=>setSelected(event)} onKeyDown={keyEvent=>{if(keyEvent.key==="Enter"||keyEvent.key===" "){keyEvent.preventDefault();setSelected(event);}}}>
          <td data-label="When">{formatTime(event.at)}{event.demo&&<em className="za-activity-demo">DEMO</em>}</td>
          <td data-label="Staff member"><b>{event.actor.name}</b><small className="za-activity-sub">{event.actor.id} · {event.actor.role}</small></td>
          <td data-label="Module / action"><b>{event.module}</b><small className="za-activity-sub">{event.action}</small></td>
          <td data-label="Affected record"><b>{event.entity}</b><small className="za-activity-sub">{event.reference}</small></td>
          <td data-label="Outcome"><span className={`za-pill ${event.outcome==="Simulated"?"warning":"success"}`}>{event.outcome}</span></td>
        </tr>)}
      </tbody></table></div>:<div className="za-empty"><Activity size={22}/><strong>No matching activity</strong><p>{events.length?"Try another search or module.":"Successful staff actions will appear here."}</p></div>}
      <div className="za-card-body"><small className="za-subtle">Demo entries illustrate the detail format; they are not actual staff history.</small></div>
    </section>
    {selected&&<div className="za-modal-backdrop" role="presentation" onClick={()=>setSelected(null)}><section className="za-modal za-activity-detail" role="dialog" aria-modal="true" aria-labelledby="za-activity-title" onClick={event=>event.stopPropagation()}>
      <div className="za-eyebrow">{selected.demo?"ILLUSTRATIVE DEMO EVENT":"RECORDED STAFF ACTION"}</div><h2 id="za-activity-title">{selected.action}</h2><p>{selected.details}</p>
      <div className="za-detail-list"><div><span>Actor</span><b>{selected.actor.name}</b></div><div><span>Staff user ID</span><b>{selected.actor.id}</b></div><div><span>Role at time</span><b>{selected.actor.role}</b></div><div><span>Time · IST</span><b>{formatTime(selected.at)}</b></div><div><span>Module</span><b>{selected.module}</b></div><div><span>Outcome</span><b>{selected.outcome}{selected.outcome==="Simulated"?" · no real message sent":""}</b></div><div className="full"><span>Affected entity / reference</span><b>{selected.entity} · {selected.reference}</b></div></div>
      {(selected.before!==undefined||selected.after!==undefined)&&<div className="za-audit-change-grid">{selected.before!==undefined&&<AuditChangePanel title="Before" value={selected.before}/>}<AuditChangePanel title="After / submitted details" value={selected.after}/></div>}
      <div className="za-modal-actions"><button className="za-btn primary" onClick={()=>setSelected(null)}>Close detail</button></div>
    </section></div>}
  </div>;
}

type GstReportLine = {
  invoiceNumber:string; invoiceDate:string; orderId:string; customerName:string;
  customerGSTIN:string; customerType:"B2B"|"B2C"; hsnCode:string; description:string;
  quantity:number; taxableValue:number; gstRate:number; cgst:number; sgst:number;
  igst:number; totalTax:number; invoiceTotal:number;
};

// Illustrative records only. They are not issued Zeptron invoices and are never
// derived from the order queue or current catalogue prices.
const gstReportSample: GstReportLine[] = [
  {invoiceNumber:"SAMPLE-INV-1103-01",invoiceDate:"2026-11-03",orderId:"SAMPLE-ORD-0831",customerName:"Arjun Mehta",customerGSTIN:"—",customerType:"B2C",hsnCode:"8806",description:"AeroForge X5 FPV Racing Drone",quantity:1,taxableValue:16093.22,gstRate:18,cgst:0,sgst:0,igst:2896.78,totalTax:2896.78,invoiceTotal:21480},
  {invoiceNumber:"SAMPLE-INV-1103-01",invoiceDate:"2026-11-03",orderId:"SAMPLE-ORD-0831",customerName:"Arjun Mehta",customerGSTIN:"—",customerType:"B2C",hsnCode:"8507",description:"VoltEdge 4S 1500mAh LiPo Battery",quantity:1,taxableValue:2110.17,gstRate:18,cgst:0,sgst:0,igst:379.83,totalTax:379.83,invoiceTotal:21480},
  {invoiceNumber:"SAMPLE-INV-1102-04",invoiceDate:"2026-11-02",orderId:"SAMPLE-ORD-0811",customerName:"Priya Kulkarni",customerGSTIN:"—",customerType:"B2C",hsnCode:"8504",description:"PulsePro 6S Smart Balance Charger",quantity:1,taxableValue:5500,gstRate:18,cgst:0,sgst:0,igst:990,totalTax:990,invoiceTotal:6490},
  {invoiceNumber:"SAMPLE-INV-1102-02",invoiceDate:"2026-11-02",orderId:"SAMPLE-ORD-0824",customerName:"Skybound Robotics LLP",customerGSTIN:"Not supplied in sample",customerType:"B2B",hsnCode:"8507",description:"VoltEdge 4S 1500mAh LiPo Battery",quantity:4,taxableValue:8440.68,gstRate:18,cgst:759.66,sgst:759.66,igst:0,totalTax:1519.32,invoiceTotal:28950},
  {invoiceNumber:"SAMPLE-INV-1102-02",invoiceDate:"2026-11-02",orderId:"SAMPLE-ORD-0824",customerName:"Skybound Robotics LLP",customerGSTIN:"Not supplied in sample",customerType:"B2B",hsnCode:"8806",description:"AeroForge X5 FPV Racing Drone",quantity:1,taxableValue:16093.22,gstRate:18,cgst:1448.39,sgst:1448.39,igst:0,totalTax:2896.78,invoiceTotal:28950},
  {invoiceNumber:"SAMPLE-INV-1031-07",invoiceDate:"2026-10-31",orderId:"SAMPLE-ORD-0807",customerName:"TinkerLab Academy",customerGSTIN:"Not supplied in sample",customerType:"B2B",hsnCode:"9503",description:"Circuit Quest Rover Build Kit",quantity:12,taxableValue:31932.20,gstRate:18,cgst:0,sgst:0,igst:5747.80,totalTax:5747.80,invoiceTotal:37680},
  {invoiceNumber:"SAMPLE-INV-1030-03",invoiceDate:"2026-10-30",orderId:"SAMPLE-ORD-0805",customerName:"Rhea Sharma",customerGSTIN:"—",customerType:"B2C",hsnCode:"8501",description:"TorqueLab 2207 Brushless Motor",quantity:2,taxableValue:5576.27,gstRate:18,cgst:0,sgst:0,igst:1003.73,totalTax:1003.73,invoiceTotal:10360},
  {invoiceNumber:"SAMPLE-INV-1030-03",invoiceDate:"2026-10-30",orderId:"SAMPLE-ORD-0805",customerName:"Rhea Sharma",customerGSTIN:"—",customerType:"B2C",hsnCode:"8507",description:"VoltEdge 6S 2200mAh LiPo Battery",quantity:1,taxableValue:3203.39,gstRate:18,cgst:0,sgst:0,igst:576.61,totalTax:576.61,invoiceTotal:10360},
  {invoiceNumber:"SAMPLE-INV-1029-09",invoiceDate:"2026-10-29",orderId:"SAMPLE-ORD-0799",customerName:"Kiteworks Studio",customerGSTIN:"Not supplied in sample",customerType:"B2B",hsnCode:"8501",description:"TorqueLab 2207 Brushless Motor",quantity:1,taxableValue:2796.61,gstRate:18,cgst:251.69,sgst:251.70,igst:0,totalTax:503.39,invoiceTotal:3300},
];

function GSTReportsPage() {
  const [period,setPeriod]=useState("Monthly");
  const [financialYear,setFinancialYear]=useState("2026-27");
  const [month,setMonth]=useState("2026-11");
  const [quarter,setQuarter]=useState("2026-Q3");
  const [customStart,setCustomStart]=useState("2026-10-28");
  const [customEnd,setCustomEnd]=useState("2026-11-30");
  const [search,setSearch]=useState("");
  const [customerType,setCustomerType]=useState("All");
  const [hsn,setHsn]=useState("All");
  const [rate,setRate]=useState("All");
  const [sortKey,setSortKey]=useState<keyof GstReportLine>("invoiceDate");
  const [sortDir,setSortDir]=useState<"asc"|"desc">("desc");
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(10);
  const [reportStamp,setReportStamp]=useState("");
  const [generating,setGenerating]=useState(false);
  const [error,setError]=useState("");
  const [selectedInvoice,setSelectedInvoice]=useState<string|null>(null);
  const money=(value:number)=>`₹${value.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const fyStart=Number(financialYear.slice(0,4));
  const months=[
    {value:`${fyStart}-04`,label:"Apr"},{value:`${fyStart}-05`,label:"May"},{value:`${fyStart}-06`,label:"Jun"},
    {value:`${fyStart}-07`,label:"Jul"},{value:`${fyStart}-08`,label:"Aug"},{value:`${fyStart}-09`,label:"Sep"},
    {value:`${fyStart}-10`,label:"Oct"},{value:`${fyStart}-11`,label:"Nov"},{value:`${fyStart}-12`,label:"Dec"},
    {value:`${fyStart+1}-01`,label:"Jan"},{value:`${fyStart+1}-02`,label:"Feb"},{value:`${fyStart+1}-03`,label:"Mar"},
  ];
  const selectedMonth=months.find(option=>option.value===month)||months[7];
  const monthStart=`${selectedMonth.value}-01`;
  const monthLastDay=new Date(Number(selectedMonth.value.slice(0,4)),Number(selectedMonth.value.slice(5,7)),0).getDate();
  const monthEnd=`${selectedMonth.value}-${String(monthLastDay).padStart(2,"0")}`;
  const quarters=[
    {value:`${fyStart}-Q1`,label:"Q1 · Apr–Jun",start:`${fyStart}-04-01`,end:`${fyStart}-06-30`},
    {value:`${fyStart}-Q2`,label:"Q2 · Jul–Sep",start:`${fyStart}-07-01`,end:`${fyStart}-09-30`},
    {value:`${fyStart}-Q3`,label:"Q3 · Oct–Dec",start:`${fyStart}-10-01`,end:`${fyStart}-12-31`},
    {value:`${fyStart}-Q4`,label:"Q4 · Jan–Mar",start:`${fyStart+1}-01-01`,end:`${fyStart+1}-03-31`},
  ];
  const selectedQuarter=quarters.find(option=>option.value===quarter)||quarters[2];
  const dateRange=period==="Monthly"?{start:monthStart,end:monthEnd}:period==="Quarterly"?{start:selectedQuarter.start,end:selectedQuarter.end}:period==="Annual"?{start:`${fyStart}-04-01`,end:`${fyStart+1}-03-31`}:{start:customStart,end:customEnd};
  const reportRows=gstReportSample.filter(row=>row.invoiceDate>=dateRange.start&&row.invoiceDate<=dateRange.end)
    .filter(row=>customerType==="All"||row.customerType===customerType)
    .filter(row=>hsn==="All"||row.hsnCode===hsn)
    .filter(row=>rate==="All"||String(row.gstRate)===rate)
    .filter(row=>`${row.invoiceNumber} ${row.orderId} ${row.customerName} ${row.customerGSTIN}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a,b)=>{
      const first=a[sortKey],second=b[sortKey];
      const compared=typeof first==="number"&&typeof second==="number"?first-second:String(first).localeCompare(String(second),undefined,{numeric:true});
      return sortDir==="asc"?compared:-compared;
    });
  const pageCount=Math.max(1,Math.ceil(reportRows.length/pageSize));
  const visibleRows=reportRows.slice((page-1)*pageSize,page*pageSize);
  const uniqueInvoices=new Map<string,GstReportLine>();
  reportRows.forEach(row=>{if(!uniqueInvoices.has(row.invoiceNumber))uniqueInvoices.set(row.invoiceNumber,row);});
  const totals=reportRows.reduce((sum,row)=>({taxable:sum.taxable+row.taxableValue,cgst:sum.cgst+row.cgst,sgst:sum.sgst+row.sgst,igst:sum.igst+row.igst,tax:sum.tax+row.totalTax,lineValue:sum.lineValue+row.taxableValue+row.totalTax}),{taxable:0,cgst:0,sgst:0,igst:0,tax:0,lineValue:0});
  const invoiceTotal=[...uniqueInvoices.values()].reduce((sum,row)=>sum+row.invoiceTotal,0);
  const columns:{key:keyof GstReportLine;label:string;kind?:"money"|"number"|"tax"}[]=[
    {key:"invoiceNumber",label:"Invoice number"},{key:"invoiceDate",label:"Invoice date"},{key:"orderId",label:"Order ID"},
    {key:"customerName",label:"Customer name"},{key:"customerGSTIN",label:"Customer GSTIN"},{key:"customerType",label:"Type"},
    {key:"hsnCode",label:"HSN code"},{key:"description",label:"Product description"},{key:"quantity",label:"Qty",kind:"number"},
    {key:"taxableValue",label:"Taxable value",kind:"money"},{key:"gstRate",label:"GST rate"},{key:"cgst",label:"CGST",kind:"tax"},
    {key:"sgst",label:"SGST",kind:"tax"},{key:"igst",label:"IGST",kind:"tax"},{key:"totalTax",label:"Total tax",kind:"money"},
    {key:"invoiceTotal",label:"Invoice total",kind:"money"},
  ];
  const handleSort=(key:keyof GstReportLine)=>{
    if(sortKey===key)setSortDir(value=>value==="asc"?"desc":"asc");
    else {setSortKey(key);setSortDir("asc");}
  };
  const generateReport=()=>{
    if(dateRange.start>dateRange.end){setError("Start date must be on or before the end date.");return;}
    setError("");setGenerating(true);setTimeout(()=>{setGenerating(false);setReportStamp(new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date())+" IST");},280);
  };
  const csvEscape=(value:unknown)=>`"${String(value??"").replace(/"/g,'""')}"`;
  const exportCsv=()=>{
    const header=columns.map(column=>column.label);
    const lines=[header,...reportRows.map(row=>columns.map(column=>row[column.key]))].map(line=>line.map(csvEscape).join(","));
    lines.push(csvEscape("Grand total")+","+Array(8).fill("").join(",")+","+[totals.taxable,"",totals.cgst,totals.sgst,totals.igst,totals.tax,invoiceTotal].map(csvEscape).join(","));
    const blob=new Blob(["\uFEFF"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"});
    const link=document.createElement("a");link.href=URL.createObjectURL(blob);link.download=`zeptron-gst-report-${dateRange.start}-to-${dateRange.end}.csv`;link.click();URL.revokeObjectURL(link.href);
  };
  const formatDate=(date:string)=>new Intl.DateTimeFormat("en-IN",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(`${date}T12:00:00Z`));
  const invoiceLines=selectedInvoice?gstReportSample.filter(row=>row.invoiceNumber===selectedInvoice):[];
  const selectedInvoiceFirst=invoiceLines[0];
  return <div className="za-gst-page">
    <div className="za-gst-print-head"><h1>Zeptron · GST Report</h1><p>Supplier GSTIN: Not configured in this prototype</p><p>Illustrative sample only · not issued invoice records</p></div>
    <section className="za-gst-controls za-card" aria-label="GST report controls">
      <div className="za-gst-control-row">
        <label className="za-field">Reporting period<select className="za-select" value={period} onChange={event=>{setPeriod(event.target.value);setPage(1);}}>{["Monthly","Quarterly","Annual","Custom Date Range"].map(value=><option key={value}>{value}</option>)}</select></label>
        {period!=="Custom Date Range"&&<label className="za-field">Financial year<select className="za-select" value={financialYear} onChange={event=>{const year=Number(event.target.value.slice(0,4));setFinancialYear(event.target.value);setMonth(`${year}-11`);setQuarter(`${year}-Q3`);setPage(1);}}>{["2025-26","2026-27","2027-28"].map(value=><option key={value} value={value}>FY {value}</option>)}</select></label>}
        {period==="Monthly"&&<label className="za-field">Month<select className="za-select" value={month} onChange={event=>{setMonth(event.target.value);setPage(1);}}>{months.map(option=><option key={option.value} value={option.value}>{option.label} {option.value.slice(0,4)}</option>)}</select></label>}
        {period==="Quarterly"&&<label className="za-field">Quarter<select className="za-select" value={quarter} onChange={event=>{setQuarter(event.target.value);setPage(1);}}>{quarters.map(option=><option key={option.value} value={option.value}>{option.label} · FY {financialYear}</option>)}</select></label>}
        {period==="Custom Date Range"&&<><label className="za-field">Start date<input type="date" value={customStart} onChange={event=>{setCustomStart(event.target.value);setPage(1);}}/></label><label className="za-field">End date<input type="date" value={customEnd} onChange={event=>{setCustomEnd(event.target.value);setPage(1);}}/></label></>}
        <button className="za-btn primary za-gst-generate" onClick={generateReport} disabled={generating}>{generating?<RefreshCw size={13} className="za-gst-spin"/>:<FileText size={13}/>} {generating?"Generating…":"Generate report"}</button>
        <button className="za-btn" onClick={exportCsv}><Download size={13}/> Export CSV</button>
        <button className="za-btn" onClick={()=>window.print()}><Download size={13}/> Export PDF</button>
      </div>
      <div className="za-gst-period-line"><span>Invoice date range · {formatDate(dateRange.start)} — {formatDate(dateRange.end)}</span><span>{reportStamp?`Report generated · ${reportStamp}`:"Preview · select filters, then generate report"}</span></div>
    </section>
    {error&&<p className="za-product-form-error" role="alert">{error}</p>}
    <div className="za-notice za-gst-notice"><AlertTriangle size={14}/><span><b>Illustrative data only.</b> These sample figures are not issued invoice records and are not generated from orders or catalogue prices. The connected prototype has no invoice ledger; do not use these values for filing or accounting. Missing GSTIN and supplier details are not inferred.</span></div>
    <section className="za-card za-gst-report-card">
      <div className="za-card-head"><div><h2>GST report · line items</h2><small>{reportRows.length} line items · {uniqueInvoices.size} invoices · {dateRange.start} to {dateRange.end}</small></div><span className="za-pill violet">INR · line-level</span></div>
      <div className="za-gst-filterbar">
        <label className="za-filter-input"><Search size={13}/><input aria-label="Search invoice, order, customer or GSTIN" placeholder="Invoice, order, customer or GSTIN" value={search} onChange={event=>{setSearch(event.target.value);setPage(1);}}/></label>
        <select className="za-select" aria-label="Filter customer type" value={customerType} onChange={event=>{setCustomerType(event.target.value);setPage(1);}}><option value="All">All customer types</option><option>B2B</option><option>B2C</option></select>
        <select className="za-select" aria-label="Filter HSN code" value={hsn} onChange={event=>{setHsn(event.target.value);setPage(1);}}><option value="All">All HSN codes</option>{[...new Set(gstReportSample.map(row=>row.hsnCode))].sort().map(value=><option key={value}>{value}</option>)}</select>
        <select className="za-select" aria-label="Filter GST rate" value={rate} onChange={event=>{setRate(event.target.value);setPage(1);}}><option value="All">All GST rates</option>{[...new Set(gstReportSample.map(row=>row.gstRate))].sort((a,b)=>a-b).map(value=><option key={value} value={value}>{value}%</option>)}</select>
        <span className="za-gst-filter-date">Date · {formatDate(dateRange.start)} — {formatDate(dateRange.end)}</span>
      </div>
      {visibleRows.length?<div className="za-table-wrap za-gst-table-wrap"><table className="za-table za-gst-table"><thead><tr>{columns.map(column=><th key={column.key} className={`${column.kind?"is-numeric":""} ${column.kind==="tax"?`za-gst-${column.key}`:""}`}><button className="za-gst-sort" onClick={()=>handleSort(column.key)}>{column.label}<span>{sortKey===column.key?(sortDir==="asc"?"↑":"↓"):"↕"}</span></button></th>)}</tr></thead>
        <tbody>{visibleRows.map((row,index)=><tr key={`${row.invoiceNumber}-${row.hsnCode}-${index}`}>
          {columns.map(column=><td key={column.key} className={`${column.kind?"is-numeric":""} ${column.kind==="tax"?`za-gst-${column.key}`:""}`} data-label={column.label}>
            {column.key==="invoiceNumber"?<button className="za-link za-gst-invoice-link" onClick={()=>setSelectedInvoice(row.invoiceNumber)}>{row.invoiceNumber}</button>
            :column.key==="invoiceDate"?formatDate(row.invoiceDate)
            :column.key==="customerType"?<span className={`za-pill ${row.customerType==="B2B"?"violet":"success"}`}>{row.customerType}</span>
            :column.key==="invoiceTotal"?money(row.invoiceTotal)
            :column.kind==="money"||column.kind==="tax"?money(Number(row[column.key]))
            :String(row[column.key])}
          </td>)}
        </tr>)}</tbody>
        <tfoot><tr><th colSpan={9}>Grand total · filtered invoice lines</th><td className="is-numeric"><b>{money(totals.taxable)}</b></td><td></td><td className="is-numeric za-gst-cgst"><b>{money(totals.cgst)}</b></td><td className="is-numeric za-gst-sgst"><b>{money(totals.sgst)}</b></td><td className="is-numeric za-gst-igst"><b>{money(totals.igst)}</b></td><td className="is-numeric"><b>{money(totals.tax)}</b></td><td className="is-numeric"><b>{money(invoiceTotal)}</b></td></tr></tfoot>
      </table></div>:<div className="za-empty"><Search size={20}/><strong>No GST rows match this report</strong><p>Adjust the reporting window or filters. The sample data is explicitly illustrative, not an issued invoice ledger.</p><button className="za-btn" onClick={()=>{setSearch("");setCustomerType("All");setHsn("All");setRate("All");setPage(1);}}>Clear filters</button></div>}
      <div className="za-gst-pager"><span>Showing {reportRows.length?(page-1)*pageSize+1:0}–{Math.min(page*pageSize,reportRows.length)} of {reportRows.length} line items</span><label>Rows<select className="za-select" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(1);}}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label><div><button className="za-mini" aria-label="Previous GST report page" disabled={page<=1} onClick={()=>setPage(value=>Math.max(1,value-1))}><ChevronLeft size={14}/></button><span>Page {page} of {pageCount}</span><button className="za-mini" aria-label="Next GST report page" disabled={page>=pageCount} onClick={()=>setPage(value=>Math.min(pageCount,value+1))}><ChevronRight size={14}/></button></div></div>
    </section>
    {selectedInvoice&&selectedInvoiceFirst&&<div className="za-modal-backdrop" role="presentation" onClick={()=>setSelectedInvoice(null)}><section className="za-modal za-gst-invoice-modal" role="dialog" aria-modal="true" aria-labelledby="za-gst-invoice-title" onClick={event=>event.stopPropagation()}><div className="za-eyebrow">ILLUSTRATIVE INVOICE PREVIEW</div><h2 id="za-gst-invoice-title">{selectedInvoice}</h2><p>This is a sample row-group preview, not an issued Zeptron invoice.</p><div className="za-detail-list"><div><span>Invoice date</span><b>{formatDate(selectedInvoiceFirst.invoiceDate)}</b></div><div><span>Order reference</span><b>{selectedInvoiceFirst.orderId}</b></div><div><span>Customer</span><b>{selectedInvoiceFirst.customerName}</b></div><div><span>Customer type</span><b>{selectedInvoiceFirst.customerType}</b></div><div><span>GSTIN</span><b>{selectedInvoiceFirst.customerGSTIN}</b></div><div><span>Invoice total</span><b>{money(selectedInvoiceFirst.invoiceTotal)}</b></div></div><div className="za-modal-actions"><button className="za-btn primary" onClick={()=>setSelectedInvoice(null)}>Close preview</button></div></section></div>}
  </div>;
}

const activeStockAlertStatuses = new Set(["Action needed","Incoming order created"]);
const isEligiblePreSaleProduct=(product:Row)=>product.preOrder===true&&Number(product.incomingQuantity)>0;
type SalesChartRow = { label:string; detail?:string; value:number|null; secondary?:number };
function SalesBarChart({title,subtitle,unit,data,grouped=false,emptyLabel="No matching products"}:{
  title:string;subtitle:string;unit:string;data:SalesChartRow[];grouped?:boolean;emptyLabel?:string;
}) {
  const [expanded, setExpanded] = useState<string|null>(null);
  const dataMax=Math.max(0,...data.flatMap(item=>[item.value??0,item.secondary??0]));
  const axisMax=unit==="%"?Math.max(100,Math.ceil(dataMax/10)*10):dataMax;
  const scale=Math.max(1,axisMax);
  return <section className="za-card za-quantity-chart">
    <div className="za-card-head"><div><h2>{title}</h2><small>{subtitle}</small></div><span className="za-chart-unit">{unit}</span></div>
    {data.length===0?<div className="za-chart-empty"><Search size={17}/><span>{emptyLabel}</span></div>:<>
      {grouped&&<div className="za-chart-legend"><span><i className="za-legend-stock"/>Current stock</span><span><i className="za-legend-sold"/>Units sold</span></div>}
      <div className="za-bars-axis" aria-hidden="true"><span>0</span><span>{axisMax.toLocaleString("en-IN")}{unit==="%"?"%":""}</span></div>
      <div className="za-quantity-bars">
        {data.map((item,index)=><div className="za-quantity-row" key={`${item.label}-${index}`} tabIndex={0} role="button" aria-expanded={expanded===`${item.label}-${index}`}
          onClick={()=>setExpanded(expanded===`${item.label}-${index}`?null:`${item.label}-${index}`)}
          onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setExpanded(expanded===`${item.label}-${index}`?null:`${item.label}-${index}`);}}}
          title={`${item.label}${item.detail?` · ${item.detail}`:""}: ${grouped?`stock ${item.value??0}, units sold ${item.secondary??0}`:item.value===null?"N/A · zero units sold":`${item.value} ${unit.toLowerCase()}`}`}
          aria-label={`${item.label}${item.detail?`, ${item.detail}`:""}: ${grouped?`current stock ${item.value??0}, units sold ${item.secondary??0}`:item.value===null?"N/A, zero units sold":`${item.value} ${unit.toLowerCase()}`}`}>
          <span className="za-quantity-label"><b>{item.label}</b>{item.detail&&<small>{item.detail}</small>}</span>
          <span className={`za-quantity-track${grouped?" za-grouped-track":""}`}>
            {grouped?<><i className="za-bar-stock" style={{width:`${(item.value??0)/scale*100}%`}}/><i className="za-bar-sold" style={{width:`${(item.secondary??0)/scale*100}%`}}/></>
              :item.value!==null&&<i className="za-bar-value" style={{width:`${item.value/scale*100}%`}}/>}
          </span>
          <b className="za-quantity-value">{grouped?<>{item.value??0}<small> / {item.secondary??0}</small></>:item.value===null?"N/A":`${item.value.toLocaleString("en-IN")}${unit==="%"?"%":""}`}</b>
          {expanded===`${item.label}-${index}`&&<span className="za-chart-row-detail">{item.label}{item.detail?` · ${item.detail}`:""} — {grouped?`Current stock: ${item.value??0} units · Units sold: ${item.secondary??0}`:item.value===null?"N/A: no units sold in the selected period":`${item.value.toLocaleString("en-IN")} ${unit.toLowerCase()}`}</span>}
        </div>)}
      </div>
    </>}
  </section>;
}
function uniqueStockAlertId(alerts:Row[],baseId:string) {
  let candidate=baseId;
  let suffix=1;
  while(alerts.some(alert=>String(alert.id)===candidate))candidate=`${baseId}-${suffix++}`;
  return candidate;
}
function linkStockAlertToIncoming(alerts:Row[],product:Row,incomingId:string,preferredAlertId?:string) {
  const productId=String(product.id);
  const active=alerts.find(alert=>String(alert.productId)===productId&&activeStockAlertStatuses.has(String(alert.status)));
  const baseId=String(active?.id||preferredAlertId||`LOW-${productId}`);
  const alertId=active?String(active.id):uniqueStockAlertId(alerts,baseId);
  const nextAlert:Row={...product,...active,id:alertId,productId:product.id,name:product.name,sku:product.sku,status:"Incoming order created",incomingId};
  return {alertId,alerts:active?alerts.map(alert=>String(alert.id)===String(active.id)?nextAlert:alert):[...alerts,nextAlert]};
}
function ensureActionNeededStockAlert(alerts:Row[],product:Row) {
  const productId=String(product.id);
  if(alerts.some(alert=>String(alert.productId)===productId&&activeStockAlertStatuses.has(String(alert.status))))return alerts;
  const baseId=`LOW-${productId}`;
  const id=uniqueStockAlertId(alerts,baseId);
  return [...alerts,{...product,id,productId:product.id,name:product.name,sku:product.sku,status:"Action needed",incomingId:""}];
}
function completeStockAlertForReceipt(alerts:Row[],product:Row,record:Row,remainingAvailable:number,threshold:number,pendingOrder?:Row) {
  const linkedId=String(record.alertId||alerts.find(alert=>String(alert.incomingId)===String(record.id))?.id||"");
  const fulfilled=linkedId?alerts.map(alert=>String(alert.id)===linkedId&&alert.status!=="Fulfilled"?{...alert,status:"Fulfilled",incomingId:""}:alert):alerts;
  if(remainingAvailable>threshold)return {alerts:fulfilled,nextIncomingAlertId:""};
  if(pendingOrder) {
    const linked=linkStockAlertToIncoming(fulfilled,product,String(pendingOrder.id));
    return {alerts:linked.alerts,nextIncomingAlertId:linked.alertId};
  }
  return {alerts:ensureActionNeededStockAlert(fulfilled,product),nextIncomingAlertId:""};
}

const roles: Role[] = ["Owner/Admin", "Inventory Manager", "Order Manager", "Support"];
const groups: Group[] = [
  { name: "Storefront", icon: Sparkles, roles: ["Owner/Admin", "Inventory Manager"], pages: [{ id: "hero-content", label: "Hero content" }, { id: "homepage-categories", label: "Homepage categories" }] },
  { name: "Dashboard", icon: LayoutDashboard, roles: ["Owner/Admin"], pages: [{ id: "overview", label: "Overview" }, { id: "sales-insights", label: "Sales insights" }, { id: "gst-reports", label: "GST reports" }] },
  { name: "Catalogue", icon: Layers3, roles: ["Owner/Admin"], pages: [{ id: "products", label: "Products" }, { id: "categories", label: "Categories & sub-categories" }, { id: "brands", label: "Brands" }] },
  { name: "Inventory", icon: Warehouse, roles: ["Owner/Admin", "Inventory Manager"], pages: [{ id: "stock-levels", label: "Stock levels" }, { id: "add-product", label: "Add product" }, { id: "bulk-upload", label: "Bulk upload" }, { id: "incoming-stock", label: "Incoming stock" }, { id: "alerts", label: "Alerts" }, { id: "demand", label: "Demand" }] },
  { name: "Orders", icon: Package, roles: ["Owner/Admin", "Order Manager"], pages: [{ id: "order-queue", label: "Order queue" }, { id: "replacements", label: "Replacements" }] },
  { name: "Customers", icon: Users, roles: ["Owner/Admin"], pages: [{ id: "customers", label: "Customer list" }] },
  { name: "B2B", icon: Building2, roles: ["Owner/Admin", "Inventory Manager"], pages: [{ id: "bulk-quotes", label: "Bulk quote requests" }, { id: "b2b-orders", label: "B2B orders" }] },
  { name: "Marketing", icon: TicketPercent, roles: ["Owner/Admin"], pages: [{ id: "deals", label: "Deals" }, { id: "coupons", label: "Coupons" }, { id: "abandoned-carts", label: "Abandoned carts" }, { id: "offer-broadcast", label: "Offer broadcast" }] },
  { name: "Support", icon: Headphones, roles: ["Owner/Admin", "Support"], pages: [{ id: "tickets", label: "Tickets" }] },
  { name: "Staff and settings", icon: Shield, roles: ["Owner/Admin"], pages: [{ id: "staff", label: "Staff" }, { id: "staff-activity", label: "Staff activity" }, { id: "policy-pages", label: "Store settings · Policy pages" }] },
];

const initialProducts: Row[] = [
  { id: "P-1048", name: "AeroForge X5 FPV Racing Drone", sku: "AF-X5-01", category: "Drones", brand: "AeroForge", price: 18990, onHand: 6, reserved: 2, threshold: 8, status: "On sale", sub: "FPV Racing", description: "A responsive 5-inch FPV platform built for precise freestyle flights. The X5 frame keeps electronics routing clean and leaves room for careful, serviceable builds.", specs: "Frame size: 5 inch · Motor KV: 1750 KV · Cell count: 6S · Continuous current: 45 A · Camera: Low-latency" },
  { id: "P-1047", name: "VoltEdge 4S 1500mAh LiPo Battery", sku: "VE-4S-1500", category: "Batteries", brand: "VoltEdge", price: 2490, onHand: 34, reserved: 8, threshold: 10, status: "On sale", sub: "LiPo", description: "A compact 4-cell LiPo battery for compatible FPV builds. Check the aircraft’s voltage and connector requirements before use.", specs: "Chemistry: LiPo · Capacity: 1500 mAh · Cell count: 4S · Nominal voltage: 14.8 V · Connector: XT60" },
  { id: "P-1046", name: "TorqueLab 2207 1750KV Brushless Motor", sku: "TL-2207-1750", category: "Motors", brand: "TorqueLab", price: 3290, onHand: 19, reserved: 4, threshold: 6, status: "On sale", sub: "Brushless", description: "A 2207-size brushless motor for responsive 5-inch FPV aircraft and compatible propeller setups.", specs: "Motor KV: 1750 KV · Stator size: 2207 · Motor type: Brushless · Mount pattern: 16×16 mm" },
  { id: "P-1045", name: "PulsePro 6S Smart Balance Charger", sku: "PP-6S-01", category: "Chargers", brand: "PulsePro", price: 6490, onHand: 8, reserved: 3, threshold: 8, status: "On sale", sub: "Smart chargers", description: "A smart balance charger for supported LiPo packs, with cell monitoring and adjustable charging settings.", specs: "Battery type: LiPo · Maximum cell count: 6S · Charge power: 300 W · Channels: 2 · Input voltage: 10–30 V" },
  { id: "P-1044", name: "Nexus 45A 4-in-1 Power Module", sku: "NX-45A-4IN1", category: "Power modules", brand: "Nexus", price: 4190, onHand: 0, reserved: 0, threshold: 5, status: "On sale", preOrder: true, expectedAvailability: "2026-11-12", sub: "Flight stack", description: "A four-channel ESC power module for compatible multirotor builds. Confirm the controller, motors, and battery match before installation.", specs: "Channels: 4-in-1 · Continuous current: 45 A per channel · Battery support: 3–6S · Firmware: ESC compatible" },
  { id: "P-1043", name: "SkyScout Mini Camera Drone", sku: "SS-MINI-CAM", category: "Drones", brand: "SkyScout", price: 12990, onHand: 21, reserved: 3, threshold: 6, status: "Stopped", sub: "Camera drones", description: "A compact camera drone for everyday aerial practice, with a foldable body and stabilized video capture.", specs: "Camera: 4K video · Flight time: Up to 28 minutes · Control range: Up to 4 km · Design: Foldable" },
  { id: "P-1042", name: "VoltEdge 6S 2200mAh LiPo Battery", sku: "VE-6S-2200", category: "Batteries", brand: "VoltEdge", price: 3790, onHand: 3, reserved: 1, threshold: 6, status: "On sale", sub: "LiPo", description: "A 6-cell LiPo pack for compatible aircraft requiring a 22.2V nominal battery. Verify fit and discharge requirements before use.", specs: "Chemistry: LiPo · Capacity: 2200 mAh · Cell count: 6S · Nominal voltage: 22.2 V · Connector: XT60" },
];
const demoAdditionalProducts:Row[]=[
  {id:"PD-001",name:"Nexus Nano 20A ESC",sku:"NX-NANO-20A",category:"Power modules",brand:"Nexus",price:2190,onHand:16,reserved:2,threshold:5,status:"On sale",sub:"Flight stack"},
  {id:"PD-002",name:"AeroForge 5-inch Carbon Frame",sku:"AF-FRAME-5",category:"Drones",brand:"AeroForge",price:5490,onHand:11,reserved:1,threshold:4,status:"On sale",sub:"FPV Racing"},
  {id:"PD-003",name:"VoltEdge 3S 850mAh LiPo Battery",sku:"VE-3S-850",category:"Batteries",brand:"VoltEdge",price:1690,onHand:28,reserved:5,threshold:8,status:"On sale",sub:"LiPo"},
];
const demoSalesOrders = [
  { id:"ZD-1103-01", date:"2026-11-03", customer:"Arjun Mehta", status:"Processing", lines:[["AF-X5-01",1],["VE-4S-1500",2]] },
  { id:"ZD-1103-02", date:"2026-11-03", customer:"Kavya Nair", status:"Placed", lines:[["PP-6S-01",1]] },
  { id:"ZD-1103-03", date:"2026-11-03", customer:"Skybound Robotics LLP", status:"Shipped", lines:[["VE-6S-2200",3]] },
  { id:"ZD-1103-04", date:"2026-11-03", customer:"Dev Shah", status:"Processing", lines:[["TL-2207-1750",2],["NX-NANO-20A",1]] },
  { id:"ZD-1103-05", date:"2026-11-03", customer:"Rhea Sharma", status:"Placed", lines:[["SS-MINI-CAM",1]] },
  { id:"ZD-1102-01", date:"2026-11-02", customer:"TinkerLab Academy", status:"Delivered", lines:[["AF-X5-01",2],["NX-45A-4IN1",2]] },
  { id:"ZD-1102-02", date:"2026-11-02", customer:"Priya Kulkarni", status:"Processing", lines:[["VE-4S-1500",3]] },
  { id:"ZD-1102-03", date:"2026-11-02", customer:"Rohan Verma", status:"Placed", lines:[["SS-MINI-CAM",1],["PP-6S-01",1]] },
  { id:"ZD-1102-04", date:"2026-11-02", customer:"Kiteworks Studio", status:"Processing", lines:[["TL-2207-1750",1]] },
  { id:"ZD-1101-01", date:"2026-11-01", customer:"Mira Nair", status:"Shipped", lines:[["VE-6S-2200",2],["PP-6S-01",1]] },
  { id:"ZD-1101-02", date:"2026-11-01", customer:"Nikhil Rao", status:"Delivered", lines:[["AF-X5-01",1]] },
  { id:"ZD-1101-03", date:"2026-11-01", customer:"Aarav Desai", status:"Placed", lines:[["TL-2207-1750",2],["VE-4S-1500",1],["AF-FRAME-5",1]] },
  { id:"ZD-1031-01", date:"2026-10-31", customer:"Meera Iyer", status:"Delivered", lines:[["SS-MINI-CAM",2]] },
  { id:"ZD-1031-02", date:"2026-10-31", customer:"Kiteworks Studio", status:"Processing", lines:[["NX-45A-4IN1",3]] },
  { id:"ZD-1030-01", date:"2026-10-30", customer:"Arjun Mehta", status:"Shipped", lines:[["VE-4S-1500",4],["VE-3S-850",2]] },
  { id:"ZD-1029-01", date:"2026-10-29", customer:"Kavya Nair", status:"Processing", lines:[["PP-6S-01",1],["TL-2207-1750",1]] },
  { id:"ZD-1028-01", date:"2026-10-28", customer:"Nikhil Rao", status:"Delivered", lines:[["AF-X5-01",1],["VE-6S-2200",1]] },
  { id:"ZD-1027-01", date:"2026-10-27", customer:"TinkerLab Academy", status:"Delivered", lines:[["SS-MINI-CAM",1]] },
];
const demoReplacements = [{ sku:"VE-4S-1500", quantity:2, date:"2026-11-03" },{ sku:"AF-X5-01", quantity:1, date:"2026-11-02" },{ sku:"PP-6S-01", quantity:1, date:"2026-11-01" },{ sku:"TL-2207-1750", quantity:1, date:"2026-10-31" }];
const demoDate = "2026-11-03";
const orderStatuses = ["Placed","Processing","Shipped","Delivered"];
const orderQueueStatuses = ["All orders","Placed","Processing","Packed","Shipped","Delivered","Cancelled"];
const demoWishlistCounts:Record<string,number>={"AF-X5-01":42,"VE-4S-1500":37,"TL-2207-1750":28,"PP-6S-01":23,"NX-45A-4IN1":19,"SS-MINI-CAM":31,"VE-6S-2200":26};
const demoPreorderCounts:Record<string,number>={"NX-45A-4IN1":16};
const initialOrders: Row[] = [
  { id: "ZP-240831", customer: "Arjun Mehta", email: "arjun.m@example.in", date: "28 Oct 2026", total: 21480, status: "Processing", payment: "Paid · UPI", item: "AeroForge X5 FPV Racing Drone", tag: "B2C", address: "Pune, Maharashtra", tracking: "Pending" },
  { id: "ZP-240824", customer: "Skybound Robotics LLP", email: "ops@skybound.in", date: "27 Oct 2026", total: 49800, status: "Placed", payment: "Paid · Netbanking", item: "6 × VoltEdge 4S 1500mAh Battery", tag: "Business Buyer", address: "Bengaluru, Karnataka", tracking: "Pending" },
  { id: "ZP-240811", customer: "Priya Kulkarni", email: "priya.k@example.in", date: "24 Oct 2026", total: 6490, status: "Delivered", payment: "Paid · UPI", item: "PulsePro 6S Smart Balance Charger", tag: "B2C", address: "Mumbai, Maharashtra", tracking: "DTDC · D12370661" },
  { id: "ZP-240807", customer: "TinkerLab Academy", email: "buy@tinkerlab.in", date: "23 Oct 2026", total: 37680, status: "Placed", payment: "Paid · Card", item: "Circuit Quest Rover Build Kit", tag: "Business Buyer", address: "Hyderabad, Telangana", tracking: "Pending" },
  { id: "ZP-240799", customer: "Rhea Sharma", email: "rhea.s@example.in", date: "22 Oct 2026", total: 3790, status: "Cancelled", payment: "Paid · UPI", item: "VoltEdge 6S 2200mAh LiPo Battery", tag: "B2C", address: "Delhi, NCR", tracking: "—" },
];
const customers: Row[] = [
  { name: "Arjun Mehta", email: "arjun.m@example.in", phone: "+91 98765 43210", address: "12 Tech Park, Koregaon Park Annexe, Pune, Maharashtra 411001", orders: 8, value: 42870, type: "B2C", last: "Today", gstin: "—" },
  { name: "Skybound Robotics LLP", email: "ops@skybound.in", phone: "+91 98450 11842", address: "44 Residency Road, Ashok Nagar, Bengaluru, Karnataka 560025", orders: 12, value: 294500, type: "Business Buyer", last: "Today", gstin: "27AARCS1384J1Z8" },
  { name: "Priya Kulkarni", email: "priya.k@example.in", phone: "+91 98765 43212", address: "18 Palm Grove, Andheri East, Mumbai, Maharashtra 400069", orders: 4, value: 26190, type: "B2C", last: "Yesterday", gstin: "—" },
  { name: "TinkerLab Academy", email: "buy@tinkerlab.in", phone: "+91 98451 22017", address: "8 Jubilee Hills Road No. 36, Hyderabad, Telangana 500033", orders: 5, value: 186400, type: "Business Buyer", last: "23 Oct", gstin: "29AACTT1201P1Z4" },
  { name: "Rhea Sharma", email: "rhea.s@example.in", phone: "+91 98765 43214", address: "42 Green Park Main, New Delhi 110016", orders: 1, value: 3790, type: "B2C", last: "22 Oct", gstin: "—" },
];
const abandonedCartDetails:Record<string,Row> = {
  "rohan.v@example.in":{id:"AC-2081",itemsJson:JSON.stringify([{sku:"AF-X5-01",quantity:1},{sku:"VE-4S-1500",quantity:1}])},
  "ops@kiteworks.in":{id:"AC-2074",itemsJson:JSON.stringify([{product:"FPV starter fleet configuration",sku:"CUSTOM-FPV-12",quantity:12,unitPrice:11900}])},
};
const orderContactDetails:Record<string,Partial<Row>>={
  "ZP-240831":{phone:"+91 98765 43210",addressDetails:"12 Tech Park, Koregaon Park Annexe, Pune, Maharashtra 411001",shippingMethod:"DTDC Standard",courier:"DTDC",trackingNumber:"",paymentStatus:"Paid",paymentMethod:"UPI",transactionId:"DEMO-TXN-240831",itemsJson:JSON.stringify([{sku:"AF-X5-01",quantity:1},{sku:"VE-4S-1500",quantity:1}]),activity:JSON.stringify([{key:"created",label:"Order placed",at:"28 Oct · 10:24 IST"},{key:"payment",label:"Payment confirmed",at:"28 Oct · 10:25 IST"},{key:"confirmed",label:"Order confirmed",at:"28 Oct · 10:27 IST"},{key:"processing",label:"Processing started",at:"28 Oct · 11:02 IST"}])},
  "ZP-240824":{phone:"+91 98765 43211",addressDetails:"44 Residency Road, Ashok Nagar, Bengaluru, Karnataka 560025",shippingMethod:"DTDC Surface",courier:"DTDC",trackingNumber:"",paymentStatus:"Paid",paymentMethod:"Netbanking",transactionId:"DEMO-TXN-240824",itemsJson:JSON.stringify([{sku:"VE-4S-1500",quantity:6}]),activity:JSON.stringify([{key:"created",label:"Order placed",at:"27 Oct · 09:10 IST"},{key:"payment",label:"Payment confirmed",at:"27 Oct · 09:11 IST"}])},
  "ZP-240811":{phone:"+91 98765 43212",addressDetails:"18 Palm Grove, Andheri East, Mumbai, Maharashtra 400069",shippingMethod:"DTDC Air",courier:"DTDC",trackingNumber:"D12370661",shipmentId:"SHP-240811",paymentStatus:"Paid",paymentMethod:"UPI",transactionId:"DEMO-TXN-240811",itemsJson:JSON.stringify([{sku:"PP-6S-01",quantity:1}]),activity:JSON.stringify([{key:"created",label:"Order placed",at:"24 Oct · 11:04 IST"},{key:"payment",label:"Payment confirmed",at:"24 Oct · 11:04 IST"},{key:"confirmed",label:"Order confirmed",at:"24 Oct · 11:07 IST"},{key:"processing",label:"Processing started",at:"24 Oct · 11:24 IST"},{key:"packed",label:"Order packed",at:"24 Oct · 13:40 IST"},{key:"shipment",label:"Shipment created · DTDC",at:"24 Oct · 14:05 IST"},{key:"tracking",label:"Tracking information added",at:"24 Oct · 14:12 IST"},{key:"shipped",label:"Order shipped",at:"24 Oct · 14:12 IST"},{key:"delivered",label:"Order delivered",at:"26 Oct · 13:21 IST"}])},
  "ZP-240807":{phone:"+91 98765 43213",addressDetails:"8 Jubilee Hills Road No. 36, Hyderabad, Telangana 500033",shippingMethod:"DTDC Standard",courier:"DTDC",trackingNumber:"",paymentStatus:"Paid",paymentMethod:"Card",transactionId:"DEMO-TXN-240807",itemsJson:JSON.stringify([{sku:"CQ-ROVER-01",quantity:12}]),activity:JSON.stringify([{key:"created",label:"Order placed",at:"23 Oct · 16:28 IST"},{key:"payment",label:"Payment confirmed",at:"23 Oct · 16:30 IST"}])},
  "ZP-240799":{phone:"+91 98765 43214",addressDetails:"42 Green Park Main, New Delhi 110016",shippingMethod:"DTDC Standard",courier:"DTDC",trackingNumber:"",paymentStatus:"Paid",paymentMethod:"UPI",transactionId:"DEMO-TXN-240799",itemsJson:JSON.stringify([{sku:"VE-6S-2200",quantity:1}]),activity:JSON.stringify([{key:"created",label:"Order placed",at:"22 Oct · 09:41 IST"},{key:"payment",label:"Payment confirmed",at:"22 Oct · 09:42 IST"}])},
};
const demoPaymentAttemptsByOrder:Record<string,{attempt:string;at:string;method:string;amount:number;status:string;reason:string;reference:string}[]> = {
  "ZP-240831":[
    {attempt:"PAY-240831-01",at:"28 Oct · 10:23 IST",method:"UPI",amount:21480,status:"Failed",reason:"Customer closed the UPI app before authorization",reference:"RZP-7K1P-0831"},
    {attempt:"PAY-240831-02",at:"28 Oct · 10:25 IST",method:"UPI",amount:21480,status:"Captured",reason:"Payment confirmed",reference:"DEMO-TXN-240831"},
  ],
  "ZP-240824":[{attempt:"PAY-240824-01",at:"27 Oct · 09:11 IST",method:"Netbanking",amount:49800,status:"Captured",reason:"Payment confirmed",reference:"DEMO-TXN-240824"}],
  "ZP-240811":[{attempt:"PAY-240811-01",at:"24 Oct · 11:04 IST",method:"UPI",amount:6490,status:"Captured",reason:"Payment confirmed",reference:"DEMO-TXN-240811"}],
  "ZP-240807":[{attempt:"PAY-240807-01",at:"23 Oct · 16:30 IST",method:"Card",amount:37680,status:"Captured",reason:"Payment confirmed",reference:"DEMO-TXN-240807"}],
  "ZP-240799":[{attempt:"PAY-240799-01",at:"22 Oct · 09:42 IST",method:"UPI",amount:3790,status:"Captured",reason:"Payment confirmed",reference:"DEMO-TXN-240799"}],
};
const quotes: Row[] = [
  { id: "BQ-1048", company: "Skybound Robotics LLP", contact: "Nikhil Rao", email: "ops@skybound.in", phone: "+91 98450 11842", product: "AeroForge X5 FPV Racing Drone", quantity: 24, timeline: "Within 1 month", deliveryLocation: "Bengaluru, Karnataka", budget: "₹4,50,000–₹5,00,000", notes: "Please include volume pricing and confirm availability for a phased delivery.", submittedAt: "03 Nov 2026 · 09:14 IST", status: "New", gstin: "27AARCS1384J1Z8" },
  { id: "BQ-1043", company: "TinkerLab Academy", contact: "Meera Iyer", email: "buy@tinkerlab.in", phone: "+91 98451 22017", product: "Circuit Quest Rover Build Kit", quantity: 48, timeline: "Within 2 weeks", deliveryLocation: "Hyderabad, Telangana", budget: "₹3,20,000", notes: "For the academy’s November robotics workshops.", submittedAt: "02 Nov 2026 · 16:32 IST", status: "Fulfilled", gstin: "29AACTT1201P1Z4" },
  { id: "BQ-1039", company: "Kiteworks Studio", contact: "Rahul Sen", email: "rahul@kiteworks.in", phone: "+91 98861 77904", product: "Custom FPV starter fleet", quantity: 12, timeline: "Flexible", deliveryLocation: "Pune, Maharashtra", budget: "Not provided", notes: "Open to a recommended configuration for indoor flight training.", submittedAt: "01 Nov 2026 · 11:05 IST", status: "New", gstin: "—" },
];
const tickets: Row[] = [
  { id: "TK-2081", customer: "Arjun Mehta", issue: "Motor vibration after first flight", status: "Open", created: "Today · 10:42", order: "ZP-240831", conversation:JSON.stringify([{speaker:"Customer",at:"03 Nov · 10:42 IST",message:"My X5 has a vibration on throttle-up after the first flight. Is there a recommended motor check?"},{speaker:"Zeptron assistant",at:"03 Nov · 10:43 IST",message:"Check the motor screws, propeller balance and frame arm integrity before the next test. I’ve shared your question with the support team."},{speaker:"Customer",at:"03 Nov · 10:51 IST",message:"Thanks. I have paused flights until the team reviews it."}]) },
  { id: "TK-2077", customer: "Priya Kulkarni", issue: "Charger compatibility question", status: "Waiting", created: "Today · 09:18", order: "ZP-240811", conversation:JSON.stringify([{speaker:"Customer",at:"03 Nov · 09:18 IST",message:"Will the PulsePro 6S charger work with my 4S LiPo pack?"},{speaker:"Zeptron assistant",at:"03 Nov · 09:19 IST",message:"The charger supports packs up to 6S. Please choose the 4S profile and confirm the connector before charging."},{speaker:"Customer",at:"03 Nov · 09:24 IST",message:"Could someone confirm whether my XT60 lead is the right one?"}]) },
  { id: "TK-2069", customer: "TinkerLab Academy", issue: "Delivery date for bulk order", status: "Open", created: "Yesterday", order: "ZP-240807", conversation:JSON.stringify([{speaker:"Customer",at:"02 Nov · 15:26 IST",message:"Can you confirm the expected delivery date for our rover kits?"},{speaker:"Zeptron assistant",at:"02 Nov · 15:27 IST",message:"Your order is being prepared. I’ve linked this conversation to the support team for a delivery update."}]) },
  { id: "TK-2064", customer: "Arjun Mehta", issue: "Replacement motor screw set", status: "Resolved", created: "29 Oct · 14:06", order: "ZP-240831", resolutionNotes:"Confirmed the X5 motor-mount screws were secure and shared the correct replacement screw set. Customer confirmed the vibration stopped after the check.", resolvedAt:"29 Oct · 16:18 IST", resolvedByUserId:"ST-019", resolvedByName:"Meera Iyer", resolvedByEmail:"meera@zeptron.co", conversation:JSON.stringify([{speaker:"Customer",at:"29 Oct · 14:06 IST",message:"One motor screw is missing after a landing. Can I order a replacement set?"},{speaker:"Zeptron assistant",at:"29 Oct · 14:07 IST",message:"I’ve shared the spare-parts request with support. Please avoid flying until the motor mount is secured."},{speaker:"Customer",at:"29 Oct · 16:11 IST",message:"The replacement set is fitted and the motor is secure now."}]) },
];
const initialIncoming: Row[] = [
  { id: "PO-763", product: "VoltEdge 6S 2200mAh LiPo Battery", sku: "VE-6S-2200", quantity: 36, expected: "02 Nov 2026", status: "In transit", orderType:"Replenishment" },
  { id: "PO-759", product: "AeroForge X5 FPV Racing Drone", sku: "AF-X5-01", quantity: 12, expected: "04 Nov 2026", status: "Expected", orderType:"Replenishment" },
  { id: "PO-752", product: "Nexus 45A 4-in-1 Power Module", sku: "NX-45A-4IN1", quantity: 20, expected: "12 Nov 2026", status: "Expected", orderType:"Pre-sale", preOrderSample:true },
];
const initialStaff: Row[] = [
  { id:"ST-021", name:"Ananya Rao", email:"ananya@zeptron.co", roles:"Owner/Admin", status:"Active", setup:"—" },
  { id:"ST-020", name:"Kunal Das", email:"kunal@zeptron.co", roles:"Inventory Manager", status:"Active", setup:"—" },
  { id:"ST-019", name:"Meera Iyer", email:"meera@zeptron.co", roles:"Order Manager, Support", status:"Active", setup:"—" },
  { id:"ST-018", name:"Dev Shah", email:"dev@zeptron.co", roles:"Support", status:"Setup link sent", setup:"Expires in 41h" },
];
const activeDemoStaff = initialStaff.find((staff)=>String(staff.id)==="ST-021")!;
const initialDeals: Row[] = [
  { id:"DL-21", name:"Today's Deal", sku:"AF-X5-01", product:"AeroForge X5 FPV Racing Drone", discount:"12% off", valid:"Today · 23:59", status:"Active" },
  { id:"DL-20", name:"This Week's Deal", sku:"PP-6S-01", product:"PulsePro 6S Smart Balance Charger", discount:"₹500 off", valid:"Through 03 Nov", status:"Scheduled" },
  { id:"DL-19", name:"Workshop flash sale", sku:"VE-4S-1500", product:"VoltEdge 4S 1500mAh LiPo Battery", discount:"8% off", valid:"01 Nov · 4 hours", status:"Draft" },
];
const initialCoupons: Row[] = [
  { id:"CP-12", code:"FLIGHT12", discount:"12% · max ₹1,500", minimum:"₹5,000", expiry:"30 Nov 2026", usage:"128 / 500", status:"Active" },
  { id:"CP-11", code:"BUILD500", discount:"₹500 flat", minimum:"₹4,000", expiry:"15 Nov 2026", usage:"73 / 250", status:"Active" },
];
const initialCategories: Row[] = [
  { id:"CAT-01", name:"Drones", parent:"—", products:18, specifications:"Frame size, motor KV, cell count" },
  { id:"CAT-02", name:"FPV Racing", parent:"Drones", products:7, specifications:"Frame size, motor KV, cell count" },
  { id:"CAT-03", name:"Batteries", parent:"—", products:14, specifications:"Chemistry, capacity, voltage, connector" },
  { id:"CAT-04", name:"Brushless Motors", parent:"Motors", products:9, specifications:"KV, stator size, current, cell count" },
];
const initialBrands: Row[] = ["AeroForge","VoltEdge","TorqueLab","PulsePro","Nexus","SkyScout"].map((name,index)=>({id:`BR-${index+1}`,name,products:[18,14,9,8,12,6][index],status:"Enabled to store"}));
const fmt = (value: number | string) => typeof value === "number" ? `₹${value.toLocaleString("en-IN")}` : value;
const saleProduct = (sku:string) => [...initialProducts,...demoAdditionalProducts].find((product)=>product.sku===sku);
const orderAmount = (order:typeof demoSalesOrders[number]) => order.lines.reduce((sum,[sku,quantity])=>sum+(Number(saleProduct(String(sku))?.price)||0)*Number(quantity),0);
const isSaleOrder = (order:typeof demoSalesOrders[number]) => orderStatuses.includes(order.status);
const demoOrdersFor = (start:string,end:string) => demoSalesOrders.filter((order)=>order.date>=start&&order.date<=end&&isSaleOrder(order));
const previousDay = (date:string) => { const d=new Date(`${date}T12:00:00`);d.setDate(d.getDate()-1);return d.toISOString().slice(0,10); };
const shortDate = (date:string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-IN",{day:"2-digit",month:"short"});
  const labels = { ...Object.fromEntries(groups.flatMap((g) => g.pages.map((p) => [p.id, p.label]))), "knowledge-base":"Catalogue product sync" } as Record<string,string>;
const groupFor = (page: Page) => page==="knowledge-base"?"Catalogue":groups.find((group) => group.pages.some((item) => item.id === page))?.name || "Workspace";
const safeRead = (key: string, fallback: string) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const safeWrite = (key: string, value: string) => { try { localStorage.setItem(key,value); } catch { /* Private browsing: in-memory state still works. */ } };
const roleStart = (role: Role) => role === "Inventory Manager" ? "stock-levels" : role === "Order Manager" ? "order-queue" : role === "Support" ? "tickets" : "overview";
const orderActivityWith = (order:Row,key:string,label:string) => {
  let activity:{key:string;label:string;at:string}[]=[];
  try { activity=JSON.parse(String(order.activity||"[]")) as typeof activity; } catch { /* Recover with a fresh timeline entry. */ }
  if(activity.some(event=>event.key===key))return JSON.stringify(activity);
  return JSON.stringify([...activity,{key,label,at:`${new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short"})} · ${new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"})} IST`}]);
};
const formatOrderAmount=(value:unknown)=>`₹${Number(value||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export function AdminConsole() {
  const [auth, setAuth] = useState<"signed-in" | "signin" | "forgot" | "setup">(() => new URLSearchParams(window.location.search).get("page") === "login" ? "signin" : "signed-in");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [failed, setFailed] = useState(0);
  const [rolesHeld, setRolesHeld] = useState<Role[]>(["Owner/Admin"]);
  const [page, setPage] = useState<Page>(() => {
    const requestedPage=new URLSearchParams(window.location.search).get("page");
    return requestedPage&&(requestedPage==="knowledge-base"||groups.some(group=>group.pages.some(item=>item.id===requestedPage)))?requestedPage:"overview";
  });
  const [inaccessible, setInaccessible] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => safeRead("zep-admin:v3:open","true") !== "false");
  const [sidebarWidth, setSidebarWidth] = useState(() => Math.min(420,Math.max(220,Number(safeRead("zep-admin:width","260")) || 260)));
  const [expanded, setExpanded] = useState<Record<string,boolean>>(() => {
    try { return JSON.parse(safeRead("zep-admin:sections","{}")) as Record<string,boolean>; } catch { return {}; }
  });
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState<{ title:string; body:string; confirm:string; action:()=>void; danger?:boolean } | null>(null);
  const [stockDialog, setStockDialog] = useState<{ id:string; name:string; current:number; value:string; error:string } | null>(null);
  const [shipmentDialog,setShipmentDialog]=useState<{orderId:string;courier:string;trackingNumber:string;error:string}|null>(null);
  const [query, setQuery] = useState("");
  const [tableFilter, setTableFilter] = useState("All");
  const [orderStatusTab,setOrderStatusTab]=useState("All orders");
  const [b2bRequestTab,setB2bRequestTab]=useState("New");
  const [cartTab,setCartTab]=useState<"Abandoned"|"Offered">("Abandoned");
  const [cartMinValue,setCartMinValue]=useState("");
  const [cartMaxValue,setCartMaxValue]=useState("");
  const [tab, setTab] = useState("Privacy");
  const [alertStatusTab, setAlertStatusTab] = useState("Action needed");
  const [purchaseDraft,setPurchaseDraft]=useState<{alertId:string;product:Row;quantity:string;expected:string;error:string}|null>(null);
  const [incomingProductSearch,setIncomingProductSearch]=useState("");
  const [incomingPickerOpen,setIncomingPickerOpen]=useState(false);
  const [orders, setOrders] = useState<Row[]>(()=>initialOrders.map(order=>({...order,...orderContactDetails[String(order.id)]} as Row)));
  const [mockRecords, setMockRecords] = useState<Record<string,Row[]>>({ quotes, staff:initialStaff, deals:initialDeals, coupons:initialCoupons, categories:initialCategories, brands:initialBrands, tickets, returns:[{id:"RT-034",order:"ZP-240831",customer:"Arjun Mehta",product:"AeroForge X5 FPV Racing Drone",reason:"Motor vibration",status:"Needs review",photos:"2 photos"},{id:"RT-031",order:"ZP-240811",customer:"Priya Kulkarni",product:"PulsePro 6S Smart Balance Charger",reason:"Wrong connector",status:"Approved",photos:"1 photo"}], failedPayments:[{id:"RPY-88413",order:"ZP-240843",customer:"Aarav Desai",amount:12990,method:"UPI",failed:"10:14",retry:"29 min",status:"Retry window"},{id:"RPY-88407",order:"ZP-240839",customer:"Mira Nair",amount:6490,method:"Card",failed:"09:52",retry:"Auto-cancelled",status:"Closed"}], backInStock:[{product:"Nexus 45A 4-in-1 Power Module",count:18,emails:"field@kiteworks.in, lab@maker.in",last:"Today",status:"Waiting"},{product:"VoltEdge 6S 2200mAh LiPo Battery",count:7,emails:"buyer@flightlab.in",last:"Yesterday",status:"Waiting"}], abandonedCarts:[{customer:"Rohan Verma",email:"rohan.v@example.in",products:"AeroForge X5 · VoltEdge 4S",value:21480,left:"2h ago",status:"Email sent"},{customer:"Kiteworks Studio",email:"ops@kiteworks.in",products:"12 × FPV starter kits",value:142800,left:"Yesterday",status:"Not sent"}], specs:[{field:"KV rating",unit:"KV (rpm/V)",filter:"Yes"},{field:"Stator size",unit:"mm",filter:"Yes"},{field:"Cell count",unit:"S",filter:"Yes"},{field:"Continuous current",unit:"A",filter:"No"}] });
  const [replacementRows, setReplacementRows] = useState<Row[]>([
    { id:"RP-028", order:"ZP-240811", original:"ZP-240811", customer:"Priya Kulkarni", email:"priya.k@example.in", phone:"+91 98765 43212", product:"PulsePro 6S Smart Balance Charger", sku:"PP-6S-01", quantity:1, reason:"Package arrived with a cracked screen", requestDetails:"The charger display is damaged along the upper edge. It powers on, but the reading is difficult to see.", requestedResolution:"Replacement", requestedAt:"25 Oct · 09:42 IST", evidence:"2 customer photos", status:"Needs review" },
    { id:"RP-026", order:"ZP-240799", original:"ZP-240799", customer:"Rhea Sharma", email:"rhea.s@example.in", phone:"+91 98765 43214", product:"VoltEdge 6S 2200mAh LiPo Battery", sku:"VE-6S-2200", quantity:1, reason:"Battery connector differs from product listing", requestDetails:"The pack I received has a different connector than the one shown in the listing. Please review and advise on a replacement.", requestedResolution:"Replacement", requestedAt:"23 Oct · 14:15 IST", evidence:"No attachments", status:"Needs review" },
  ]);
  const [products, setProducts] = useState<Row[]>(initialProducts);
  const [lastKnowledgeSync, setLastKnowledgeSync] = useState("28 Oct 2026, 14:32 IST");
  const [hasKnowledgeSynced, setHasKnowledgeSynced] = useState(false);
  const [incoming, setIncoming] = useState<Row[]>(initialIncoming);
  const [stockAlerts,setStockAlerts]=useState<Row[]>(()=>initialProducts.filter(product=>Number(product.onHand)-Number(product.reserved)<=Number(product.threshold)).map(product=>{
    const openOrder=initialIncoming.find(order=>order.sku===product.sku&&!["Fulfilled","Received"].includes(String(order.status)));
    return {id:`LOW-${product.id}`,productId:product.id,name:product.name,sku:product.sku,status:openOrder?"Incoming order created":"Action needed",incomingId:openOrder?.id||""};
  }));
  const [selected, setSelected] = useState<Row | null>(() => {
    const params=new URLSearchParams(window.location.search);
    const productId=params.get("productId");
    const orderId=params.get("orderId");
    const sourceOrder=initialOrders.find(order=>String(order.id)===orderId);
    const hydratedOrder=sourceOrder?{...sourceOrder,...orderContactDetails[String(sourceOrder.id)]} as Row:null;
    return initialProducts.find(product=>String(product.id)===productId)??hydratedOrder??null;
  });
  const [productForm, setProductForm] = useState({ name:"", sku:"", category:"Drones", brand:"AeroForge", price:"", stock:"", threshold:"5", description:"" });
  const [editingProduct, setEditingProduct] = useState<string | null>(null);
  const [productImages, setProductImages] = useState<string[]>(["/images/zeptron-categories-drone.png","/images/zeptron-hero.jpg"]);
  const [relatedProducts, setRelatedProducts] = useState<string[]>([]);
  const [bestSeller, setBestSeller] = useState(false);
  const [preOrder, setPreOrder] = useState(false);
  const [relatedSkuSearch,setRelatedSkuSearch]=useState("");
  const [relatedTextSearch,setRelatedTextSearch]=useState("");
  const [relatedCategoryFilter,setRelatedCategoryFilter]=useState("All categories");
  const [relatedSubcategoryFilter,setRelatedSubcategoryFilter]=useState("All subcategories");
  const [relatedPage,setRelatedPage]=useState(1);
  const [productExtras, setProductExtras] = useState({ ...customerContentValues(), model:"", subCategory:"FPV Racing", useCase:"", motorKv:"1750 KV", stator:"5", cellCount:"6S", continuousCurrent:"45 A", capacity:"1500", voltage:"14.8", connector:"XT60", chargePower:"200", inputVoltage:"AC 100–240", channels:"2", gst:"18", hsn:"8806", expected:"", dgca:"", replacementDays:"", tier10:"5", tier50:"10" });
  const {categories:catalogCategories,fieldLibrary}=useCategorySchema();
  const knowledgeProducts: KnowledgeProduct[] = products.map(product=>{
    const category = catalogCategories.find(item=>item.name===product.category);
    const subcategory = category?.subcategories.find(item=>item.name.toLowerCase()===String(product.sub||"").toLowerCase());
    const fields = [...(category?.fields||[]),...(subcategory?.fields||[])];
    return {...product,categoryTemplate:fields.map(field=>{
      const definition=fieldLibrary.find(item=>item.id===field.fieldId);
      return `${definition?.label||field.fieldId} · ${definition?.key||field.fieldId} · ${field.unit||"No unit"}${field.filterable?" · Filterable":""}`;
    }).join("; ")};
  });
  const [indexedProducts, setIndexedProducts] = useState<KnowledgeProduct[]>(() => sampleIndexedProducts(knowledgeProducts));
  const [schemaValues,setSchemaValues]=useState<Record<string,string>>({});
  const [formError, setFormError] = useState("");
  const [editorKind, setEditorKind] = useState<string | null>(null);
  const [editorRow, setEditorRow] = useState<Row | null>(null);
  const [editorValues, setEditorValues] = useState<Record<string,string>>({});
  const [broadcastChannels, setBroadcastChannels] = useState(["Email"]);
  const [broadcastOffer,setBroadcastOffer]=useState("Today's Deal · 12% off");
  const [broadcastValidity,setBroadcastValidity]=useState("Today until 11:59 PM IST");
  const [lastBroadcast,setLastBroadcast]=useState("");
  const [orderNotes, setOrderNotes] = useState<Record<string,string>>({});
  const [ticketStatusTab,setTicketStatusTab]=useState<"New"|"Resolved">("New");
  const [policyContent, setPolicyContent] = useState<Record<string,string>>({
    Privacy:"We collect only the information required to process orders, support your build, and keep your account secure. Customer data is handled in accordance with applicable Indian privacy requirements.",
    Return:"Return requests are reviewed by the Zeptron team. Approved requests arrange a reverse pickup and linked replacement workflow.",
    Shipping:"Orders ship with tracked delivery through DTDC where available. A tracking link is shared after shipment creation.",
  });
  const [setupExpired, setSetupExpired] = useState(false);
  const [lockUntil, setLockUntil] = useState(0);
  const [openMenu, setOpenMenu] = useState(false);
  const [dashboardPeriod,setDashboardPeriod]=useState("Weekly");
  const [dashboardStart,setDashboardStart]=useState("2026-10-28");
  const [dashboardEnd,setDashboardEnd]=useState(demoDate);
  const [salesPeriod,setSalesPeriod]=useState("Monthly");
  const [salesStart,setSalesStart]=useState("2026-10-28");
  const [salesEnd,setSalesEnd]=useState(demoDate);
  const [salesSearch,setSalesSearch]=useState("");
  const [salesCategory,setSalesCategory]=useState("All categories");
  const [salesSubcategory,setSalesSubcategory]=useState("All subcategories");
  const [salesBrand,setSalesBrand]=useState("All brands");
  const [salesSort,setSalesSort]=useState("units");
  const [salesSortDir,setSalesSortDir]=useState<"asc"|"desc">("desc");
  const [salesPage,setSalesPage]=useState(1);
  const [salesPageSize,setSalesPageSize]=useState(8);
  const [salesColumns,setSalesColumns]=useState(["name","sku","category","subcategory","brand","units","orders","replacements","stock"]);
  const [salesColumnMenu,setSalesColumnMenu]=useState(false);
  const [salesSelected,setSalesSelected]=useState<Row|null>(null);
  const resizeRef = useRef<{ startX:number; startWidth:number } | null>(null);
  const toastRef = useRef<number | undefined>(undefined);
  const multiRole = rolesHeld.length > 1;
  const selectedSchemaCategory=catalogCategories.find(category=>category.name===productForm.category);
  const selectedSchemaSubcategory=selectedSchemaCategory?.subcategories.find(subcategory=>subcategory.name.toLowerCase()===productExtras.subCategory.toLowerCase());
  const legacyFieldKeys:Record<string,keyof typeof productExtras>={frame_size:"stator",motor_kv:"motorKv",cell_count:"cellCount",continuous_current:"continuousCurrent",capacity:"capacity",nominal_voltage:"voltage",connector:"connector",stator_size:"stator",charge_power:"chargePower",input_voltage:"inputVoltage",channels:"channels"};
  const effectiveSchemaFields=[...(selectedSchemaCategory?.fields||[]).map(field=>({...field,inherited:!!selectedSchemaSubcategory})),...(selectedSchemaSubcategory?.fields||[]).map(field=>({...field,inherited:false}))].map(field=>{
    const definition=fieldLibrary.find(entry=>entry.id===field.fieldId);
    return {...field,key:definition?.key||field.fieldId,label:definition?.label||field.fieldId};
  });
  const fieldValue=(key:string)=>schemaValues[key]??String(productExtras[legacyFieldKeys[key]]??"");
  const taxBase = Math.max(0,Number(productForm.price)||0);
  const taxRate = Math.max(0,Number.parseFloat(productExtras.gst)||0);
  const gstAmount = taxBase*taxRate/100;
  const customerPrice = taxBase+gstAmount;
  const taxMoney = (value:number) => `₹${value.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const productSpecRows = effectiveSchemaFields.map(({key,label,unit,filterable})=>{
    const raw=fieldValue(key).trim();
    const value=raw.toLowerCase().endsWith(unit.toLowerCase())?raw:`${raw} ${unit}`.trim();
    return {key,label,unit,filterable,value,raw};
  }).filter((item)=>item.raw);
  const relatedCategories=["All categories",...Array.from(new Set(products.map(product=>String(product.category||"")))).filter(Boolean).sort()];
  const relatedSubcategories=["All subcategories",...Array.from(new Set(products.filter(product=>relatedCategoryFilter==="All categories"||product.category===relatedCategoryFilter).map(product=>String(product.sub||"")))).filter(Boolean).sort()];
  const relatedCandidates=products.filter(product=>product.id!==editingProduct)
    .filter(product=>!relatedSkuSearch.trim()||String(product.sku||"").toLowerCase().includes(relatedSkuSearch.toLowerCase()))
    .filter(product=>!relatedTextSearch.trim()||String(product.name||"").toLowerCase().includes(relatedTextSearch.toLowerCase()))
    .filter(product=>relatedCategoryFilter==="All categories"||product.category===relatedCategoryFilter)
    .filter(product=>relatedSubcategoryFilter==="All subcategories"||product.sub===relatedSubcategoryFilter);
  const relatedPageSize=8;
  const relatedPageCount=Math.max(1,Math.ceil(relatedCandidates.length/relatedPageSize));
  const visibleRelatedProducts=relatedCandidates.slice((Math.min(relatedPage,relatedPageCount)-1)*relatedPageSize,Math.min(relatedPage,relatedPageCount)*relatedPageSize);
  const relatedVisibleStart=relatedCandidates.length?((Math.min(relatedPage,relatedPageCount)-1)*relatedPageSize)+1:0;
  const relatedVisibleEnd=Math.min(Math.min(relatedPage,relatedPageCount)*relatedPageSize,relatedCandidates.length);
  const currentLowProducts=products.filter(product=>Number(product.onHand)-Number(product.reserved)<=Number(product.threshold));
  const displayedStockAlerts:Row[]=stockAlerts.map((alert):Row=>{
    const product=products.find(item=>item.id===alert.productId)||alert;
    const incomingOrder=incoming.find(item=>item.id===alert.incomingId);
    return {...product,...alert,productId:product.id,name:product.name,sku:product.sku,incomingOrder:incomingOrder?String(incomingOrder.id):""};
  }).filter(alert=>alert.status!=="Action needed"||currentLowProducts.some(product=>product.id===alert.productId));
  const knownAlertProductIds=new Set(stockAlerts.filter(alert=>activeStockAlertStatuses.has(String(alert.status))).map(alert=>String(alert.productId)));
  const dynamicStockAlerts:Row[]=currentLowProducts.filter(product=>!knownAlertProductIds.has(String(product.id))).map(product=>({...product,id:`LOW-${product.id}`,productId:product.id,status:"Action needed",incomingOrder:""}));
  const allStockAlerts:Row[]=[...displayedStockAlerts,...dynamicStockAlerts];
  const activeIncoming=incomingProductSearch?products.filter(product=>`${product.name} ${product.sku}`.toLowerCase().includes(incomingProductSearch.toLowerCase())).slice(0,6):[];
  const openPurchaseOrder=(alert:Row)=>{
    setPurchaseDraft({alertId:String(alert.id),product:products.find(product=>product.id===alert.productId)||alert,quantity:String(Math.max(10,Number(alert.threshold||6)*2)),expected:"2026-11-12",error:""});
  };
  const inventoryReadOnly = rolesHeld.includes("Inventory Manager") && !rolesHeld.includes("Owner/Admin");
  const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
  const isTablet = typeof window !== "undefined" && window.innerWidth >= 768 && window.innerWidth < 1024;
  const canSee = useCallback((target: Page) => rolesHeld.some((role) => {
    if (role === "Owner/Admin") return target==="knowledge-base"||groups.some((group)=>group.pages.some((item)=>item.id===target));
    if (role === "Inventory Manager") return ["hero-content","homepage-categories","stock-levels","add-product","bulk-upload","incoming-stock","alerts","demand","bulk-quotes"].includes(target);
    if (role === "Order Manager") return ["order-queue","replacements"].includes(target);
    return role === "Support" && target === "tickets";
  }), [rolesHeld]);
  const notify = useCallback((message:string) => {
    if (message.startsWith("Quote response sent to") && selected) {
      setMockRecords((prev)=>({...prev,quotes:(prev.quotes||[]).map((row)=>row.email===selected.email?{...row,status:"Quote sent"}:row)}));
      appendAuditEvent({actor:captureAuditActor(rolesHeld.join(", ")),module:"B2B",action:"Quote response prepared",entity:String(selected.company||selected.id),reference:String(selected.id||""),outcome:"Simulated",details:"Buyer quote email simulated from request detail." ,before:{status:selected.status},after:{status:"Quote sent"}});
    }
    if (message.startsWith("Internal order note saved") && selected) {
      const note=message.replace("Internal order note saved","").replace(":","").trim()||"Saved by Ananya Rao";
      setOrderNotes((prev)=>({...prev,[String(selected.id)]:note}));
      appendAuditEvent({actor:captureAuditActor(rolesHeld.join(", ")),module:"Orders",action:"Internal note saved",entity:String(selected.customer||"Order"),reference:String(selected.id),outcome:"Success",details:"Internal fulfilment note saved.",after:{note}});
    }
    if (message.startsWith("17 products imported as drafts")) {
      setProducts((prev)=>[
        {id:"P-BULK-01",name:"Imported AeroForge X6 Long-range FPV Drone",sku:"AF-X6-01",category:"Drones",brand:"AeroForge",price:26990,onHand:12,reserved:0,threshold:5,status:"Not for sale",sub:"Long-range"},
        {id:"P-BULK-02",name:"Imported VoltEdge 4S 1800mAh LiPo Battery",sku:"VE-4S-1800",category:"Batteries",brand:"VoltEdge",price:2890,onHand:24,reserved:0,threshold:8,status:"Not for sale",sub:"LiPo"},
        ...prev,
      ]);
      appendAuditEvent({actor:captureAuditActor(rolesHeld.join(", ")),module:"Catalogue",action:"Bulk products imported",entity:"Catalogue drafts","reference":"Bulk import",outcome:"Success",details:"17 products imported as drafts in the prototype.",after:{count:17,status:"Not for sale"}});
    }
    setToast(message); if (toastRef.current) window.clearTimeout(toastRef.current); toastRef.current = window.setTimeout(() => setToast(""),3300);
  },[selected,rolesHeld]);
  const audit = (module:string,action:string,entity:string,reference:string,details:string,before?:unknown,after?:unknown,outcome:"Success"|"Simulated"="Success") =>
    appendAuditEvent({actor:captureAuditActor(rolesHeld.join(", ")),module,action,entity,reference,details,before,after,outcome});
  const navigate = (target: Page) => {
    setSelected(null); setInaccessible(!canSee(target)); setPage(target);
    setQuery("");setTableFilter("All");
    if (canSee(target)) {
      const group = groupFor(target);
      setExpanded((prev) => { const next = { ...prev, [group]: true }; safeWrite("zep-admin:sections",JSON.stringify(next)); return next; });
      if (isTablet || isMobile) setSidebarOpen(false);
    }
  };
  const changeRoles = (value:string) => {
    const presets:Record<string,Role[]> = { "inventory-orders":["Inventory Manager","Order Manager"], "inventory-support":["Inventory Manager","Support"], "orders-support":["Order Manager","Support"] };
    const next: Role[] = presets[value] || [value as Role];
    setRolesHeld(next); setInaccessible(false); setSelected(null);
    setPage(roleStart(next[0])); setSidebarOpen(window.innerWidth >= 1024);
  };
  useEffect(() => { if(window.innerWidth>=768) safeWrite("zep-admin:v3:open",String(sidebarOpen)); },[sidebarOpen]);
  useEffect(() => { safeWrite("zep-admin:width",String(sidebarWidth)); },[sidebarWidth]);
  useEffect(() => { if (window.innerWidth < 768) setSidebarOpen(false); },[]);
  useEffect(() => {
    const onKey = (event:KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") { event.preventDefault(); setSidebarOpen((open) => !open); }
      if (event.key === "Escape") { setSidebarOpen(false); setModal(null); setOpenMenu(false); }
    };
    window.addEventListener("keydown",onKey); return () => window.removeEventListener("keydown",onKey);
  },[]);
  useEffect(() => {
    const move = (event:globalThis.MouseEvent | globalThis.TouchEvent) => {
      if (!resizeRef.current) return;
      const x = "touches" in event ? event.touches[0]?.clientX ?? 0 : event.clientX;
      const nextWidth = x - resizeRef.current.startX + resizeRef.current.startWidth;
      if (nextWidth < 160) { setSidebarOpen(false); resizeRef.current = null; return; }
      setSidebarWidth(Math.min(420,Math.max(220,nextWidth)));
    };
    const end = () => { resizeRef.current = null; };
    window.addEventListener("mousemove",move); window.addEventListener("mouseup",end);
    window.addEventListener("touchmove",move,{passive:true}); window.addEventListener("touchend",end);
    return () => { window.removeEventListener("mousemove",move);window.removeEventListener("mouseup",end);window.removeEventListener("touchmove",move);window.removeEventListener("touchend",end); };
  },[]);
  const startResize = (event:MouseEvent | TouchEvent) => {
    if (window.innerWidth < 1024) return;
    const x = "touches" in event ? event.touches[0].clientX : event.clientX;
    resizeRef.current = { startX:x,startWidth:sidebarWidth };
  };
  const availableGroups = groups.map((group) => ({ ...group, pages:group.pages.filter((item)=>canSee(item.id)) }))
    .filter((group)=>group.pages.length>0);
  const pageTitle = page==="add-product"&&editingProduct?"Edit product":labels[page] || "Overview";
  const pageGroup = groupFor(page);
  const tableProducts = useMemo(() => products.filter((p) => `${p.name} ${p.sku} ${p.category} ${p.brand}`.toLowerCase().includes(query.toLowerCase()) && (tableFilter === "All" || p.status === tableFilter || p.category === tableFilter)),[products,query,tableFilter]);
  const rangeFor = (period:string,start:string,end:string) => {
    if(period==="Daily") return {start:demoDate,end:demoDate};
    if(period==="Weekly") return {start:"2026-10-28",end:demoDate};
    if(period==="Monthly") return {start:`${demoDate.slice(0,7)}-01`,end:demoDate};
    return {start:start||"2026-10-28",end:end||demoDate};
  };
  const dashboardRange=rangeFor(dashboardPeriod,dashboardStart,dashboardEnd);
  const dashboardOrders=demoOrdersFor(dashboardRange.start,dashboardRange.end);
  const salesRange=rangeFor(salesPeriod,salesStart,salesEnd);
  const salesProductCatalog=[...products,...demoAdditionalProducts.filter((demoProduct)=>!products.some((product)=>product.sku===demoProduct.sku))];
  const salesRows:Row[]=salesProductCatalog.map((product)=>{
    const matching=demoOrdersFor(salesRange.start,salesRange.end).flatMap((order)=>order.lines.filter(([sku])=>String(sku)===String(product.sku)).map(([,quantity])=>({order,quantity:Number(quantity)})));
    const units=matching.reduce((sum,line)=>sum+line.quantity,0);
    const uniqueOrders=new Set(matching.map((line)=>line.order.id)).size;
    const stock=Math.max(0,Number(product.onHand)-Number(product.reserved));
    return {id:product.id,name:product.name,sku:product.sku,mpn:product.sku,category:product.category,subcategory:product.sub,brand:product.brand,units,orders:uniqueOrders,replacements:demoReplacements.filter((row)=>row.sku===product.sku&&row.date>=salesRange.start&&row.date<=salesRange.end).reduce((sum,row)=>sum+row.quantity,0),stock,status:product.status};
  });
  const filteredSalesRows=salesRows.filter((row)=>
    `${row.name} ${row.sku} ${row.mpn}`.toLowerCase().includes(salesSearch.toLowerCase())&&
    (salesCategory==="All categories"||row.category===salesCategory)&&
    (salesSubcategory==="All subcategories"||row.subcategory===salesSubcategory)&&
    (salesBrand==="All brands"||row.brand===salesBrand)
  ).sort((a,b)=>{
    const av=a[salesSort],bv=b[salesSort];
    const compare=typeof av==="number"&&typeof bv==="number"?av-bv:String(av).localeCompare(String(bv));
    return salesSortDir==="asc"?compare:-compare;
  });
  const salesPageCount=Math.max(1,Math.ceil(filteredSalesRows.length/salesPageSize));
  const visibleSalesRows=filteredSalesRows.slice((salesPage-1)*salesPageSize,salesPage*salesPageSize);
  const salesColumnDefs:[string,string][]=[["Product","name"],["SKU / MPN","sku"],["Category","category"],["Subcategory","subcategory"],["Brand","brand"],["Units sold","units"],["Orders","orders"],["Replacements","replacements"],["Available stock","stock"]];
  const productLabel=(row:Row)=>({label:String(row.name),detail:String(row.sku)});
  const topProductRows=[...filteredSalesRows].sort((a,b)=>Number(b.units)-Number(a.units)).slice(0,10).map(row=>({...productLabel(row),value:Number(row.units)}));
  const stockSalesRows=[...filteredSalesRows].sort((a,b)=>Number(b.units)-Number(a.units)).map(row=>({...productLabel(row),value:Number(row.stock),secondary:Number(row.units)}));
  const replacementRateRows=[...filteredSalesRows].map(row=>({...productLabel(row),value:Number(row.units)>0?Number((Number(row.replacements)/Number(row.units)*100).toFixed(1)):null}))
    .sort((a,b)=>(b.value??-1)-(a.value??-1));
  const aggregateSales=(field:"category"|"brand")=>{
    const totals=new Map<string,number>();
    filteredSalesRows.forEach(row=>totals.set(String(row[field]),(totals.get(String(row[field]))||0)+Number(row.units)));
    return [...totals].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label));
  };
  const categoryUnitRows=aggregateSales("category");
  const brandUnitRows=aggregateSales("brand");
  const todayOrders=demoSalesOrders.filter((order)=>order.date===demoDate);
  const demoTransactions=demoSalesOrders.map((order)=>({orderId:order.id,date:order.date,status:isSaleOrder(order)?"Captured":"Voided",amount:orderAmount(order),lines:order.lines}));
  const demoCapturedTransactions=demoTransactions.filter((transaction)=>transaction.status==="Captured");
  const todayRevenue=demoCapturedTransactions.filter((transaction)=>transaction.date===demoDate).reduce((sum,transaction)=>sum+transaction.amount,0);
  const pendingToday=demoSalesOrders.filter((order)=>order.date===demoDate&&["Placed","Processing"].includes(order.status)).length;
  const lowStockCount=products.filter((product)=>Number(product.onHand)-Number(product.reserved)<=Number(product.threshold)).length;
  const exportSales=(format:"csv"|"xls")=>{
    const cols=salesColumnDefs.filter(([,key])=>salesColumns.includes(key));
    const escapeHtml=(value:unknown)=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
    const blob=format==="csv"
      ?new Blob(["\uFEFF",[cols.map(([label])=>`"${label.replaceAll('"','""')}"`).join(","),...filteredSalesRows.map((row)=>cols.map(([,key])=>`"${String(row[key]??"").replaceAll('"','""')}"`).join(","))].join("\n")],{type:"text/csv;charset=utf-8"})
      :new Blob([`<html><head><meta charset="utf-8"></head><body><table><thead><tr>${cols.map(([label])=>`<th>${escapeHtml(label)}</th>`).join("")}</tr></thead><tbody>${filteredSalesRows.map((row)=>`<tr>${cols.map(([,key])=>`<td>${escapeHtml(row[key])}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`],{type:"application/vnd.ms-excel;charset=utf-8"});
    const href=URL.createObjectURL(blob);const link=document.createElement("a");link.href=href;link.download=`zeptron-sales-insights.${format}`;link.click();URL.revokeObjectURL(href);
    audit("Sales insights","Report exported","Product performance report",`.${format}`,`Local demo product report exported in ${format.toUpperCase()} format.`,undefined,{rows:filteredSalesRows.length,columns:cols.map(([label])=>label)},"Simulated");
    notify(`Local demo product report exported as ${format.toUpperCase()}.`);
  };
  const openModal = (title:string,body:string,confirm:string,action:()=>void,danger=false) => setModal({ title,body,confirm,action,danger });
  const editorFields:Record<string,{key:string;label:string;placeholder?:string;options?:string[]}[]> = {
    staff:[{key:"name",label:"Full name"},{key:"email",label:"Zeptron company email",placeholder:"name@zeptron.co"},{key:"roles",label:"Role assignments"}],
    categories:[{key:"name",label:"Category name"},{key:"parent",label:"Parent category"},{key:"specifications",label:"Specification fields and units",placeholder:"KV rating · KV, cell count · S"}],
    brands:[{key:"name",label:"Brand name"},{key:"status",label:"Store status",options:["Enabled to store","Disabled"]}],
    incoming:[{key:"product",label:"Product"},{key:"sku",label:"SKU"},{key:"quantity",label:"Quantity"},{key:"expected",label:"Expected date"}],
    deals:[{key:"name",label:"Deal name"},{key:"sku",label:"Catalogue SKU"},{key:"product",label:"Catalogue product"},{key:"start",label:"Starts at (IST)"},{key:"end",label:"Ends at (IST)"}],
    coupons:[{key:"code",label:"Coupon code"},{key:"discount",label:"Percent or flat amount"},{key:"minimum",label:"Minimum order · INR"},{key:"expiry",label:"Expiry date"},{key:"usageLimit",label:"Usage limit"}],
    quote:[{key:"unitPrice",label:"Quoted unit price · INR"},{key:"validity",label:"Quote validity"},{key:"notes",label:"Buyer-facing notes"}],
    specs:[{key:"field",label:"Specification field"},{key:"unit",label:"Unit"},{key:"filter",label:"Storefront filter? · Yes / No"}],
  };
  const openEditor = (kind:string,row?:Row) => {
    if(kind==="incoming"&&!row){setIncomingProductSearch("");setIncomingPickerOpen(true);return;}
    const initial:Record<string,string> = {};
    for (const field of editorFields[kind]||[]) initial[field.key]=row?.[field.key]===undefined?"":String(row[field.key]);
    if(kind==="staff") initial.roles=row?String(row.roles||""):"Support";
    if(kind==="deals") {
      const parsed=parseLegacyDiscount(row?.discount);
      initial.discountType=String(row?.discountType||parsed?.type||"percentage");
      initial.discountValue=String(row?.discountValue??parsed?.value??"");
    }
    if(kind==="deals"&&row&&!initial.sku)initial.sku=String(products.find(product=>String(product.name)===String(row.product))?.sku||"");
    if (kind==="staff"&&!row) initial.roles="Support";
    if (kind==="brands") initial.status=row?.status==="Disabled"?"Disabled":"Enabled to store";
    if (kind==="incoming"&&!row) { initial.quantity="1";initial.expected="05 Nov 2026"; }
    if (kind==="quote"&&row) { initial.quote=String(row.id); }
    setIncomingProductSearch(kind==="incoming"&&row?`${row.product} ${row.sku}`:"");
    setEditorKind(kind);setEditorRow(row||null);setEditorValues(initial);
  };
  const chooseIncomingProduct = (product:Row) => {
    setEditorKind("incoming");
    setEditorRow(null);
    setEditorValues({product:String(product.name),sku:String(product.sku),quantity:"1",expected:"12 Nov 2026"});
    setIncomingProductSearch(`${String(product.name)} · ${String(product.sku)}`);
    setIncomingPickerOpen(false);
  };
  const saveEditor = () => {
    if (!editorKind) return;
    let normalizedStaffRoles="";
    if(editorKind==="deals"){
      const selectedProduct=products.find(product=>String(product.sku)===editorValues.sku&&String(product.name)===editorValues.product);
      if(!selectedProduct){notify("Choose a matching product name and SKU from the catalogue.");return;}
      const discountValueText=String(editorValues.discountValue||"").trim();
      const discountValue=Number(discountValueText);
      if(!discountValueText||!Number.isFinite(discountValue)||discountValue<=0||(editorValues.discountType==="percentage"&&discountValue>100)||(editorValues.discountType==="amount"&&roundMoney(discountValue)<=0)){
        notify(editorValues.discountType==="percentage"?"Enter a percentage greater than 0 and no more than 100.":"Enter a fixed discount amount greater than ₹0.");
        return;
      }
    }
    const required = (editorFields[editorKind]||[]).filter((field)=>!["notes","parent","specifications","roles"].includes(field.key)).some((field)=>!editorValues[field.key]?.trim());
    if (required) { notify("Complete the required fields before saving."); return; }
    if (editorKind==="incoming"&&!products.some(product=>String(product.sku)===editorValues.sku)) { notify("Select a product from the catalogue before saving the incoming order."); return; }
    if (editorKind==="incoming"&&(!Number.isSafeInteger(Number(editorValues.quantity))||Number(editorValues.quantity)<1)) { notify("Enter a whole-number incoming quantity greater than zero."); return; }
    if (editorKind==="staff"&&!editorValues.email.toLowerCase().endsWith("@zeptron.co")) { notify("Use a company email ending in @zeptron.co."); return; }
    if (editorKind==="staff") {
      const selectedRoles=String(editorValues.roles||"").split(",").map(role=>role.trim()).filter(Boolean);
      if(!selectedRoles.length){notify("Select at least one staff role.");return;}
      if(selectedRoles.some(role=>!roles.includes(role as Role))){notify("Choose roles from the available staff role list.");return;}
      normalizedStaffRoles=roles.filter(role=>selectedRoles.includes(role)).join(", ");
    }
    if (editorKind==="quote"&&Number(editorValues.unitPrice)<=0) { notify("Enter a quoted unit price above ₹0."); return; }
    const id=String(editorRow?.id||`${editorKind.slice(0,2).toUpperCase()}-${Date.now().toString().slice(-5)}`);
    if (editorKind==="incoming") {
      const selectedProduct=products.find(product=>String(product.sku)===editorValues.sku);
      const linkedAlert=!editorRow?allStockAlerts.find(alert=>alert.sku===editorValues.sku&&alert.status==="Action needed"):undefined;
      const linked=!editorRow&&linkedAlert&&selectedProduct?linkStockAlertToIncoming(stockAlerts,selectedProduct,id,String(linkedAlert.id)):undefined;
      const record:Row={...editorRow,id,product:editorValues.product,sku:editorValues.sku,quantity:Number(editorValues.quantity),expected:editorValues.expected,status:editorRow?.status||"Ordered",orderType:editorRow?.orderType||(selectedProduct?.preOrder?"Pre-sale":"Replenishment"),preOrderSample:Boolean(selectedProduct?.preOrder),...(linked?{alertId:linked.alertId}:{})};
      setIncoming((prev)=>editorRow?prev.map((item)=>item.id===editorRow.id?{...item,...record}:item):[record,...prev]);
      audit("Inventory",editorRow?"Incoming order updated":"Incoming order created",String(record.product),String(record.id),"Incoming stock record saved.",editorRow,record);
      if(linked)setStockAlerts(linked.alerts);
    } else if (editorKind==="quote") {
      setMockRecords((prev)=>({...prev,quotes:(prev.quotes||[]).map((row)=>row.id===editorRow?.id?{...row,status:"Quote sent",quotePrice:Number(editorValues.unitPrice),quoteValidity:editorValues.validity,quoteNotes:editorValues.notes}:row)}));
      audit("B2B","Quote response prepared",String(editorRow?.company||editorRow?.id),String(editorRow?.id||""),"Buyer quote email simulated; quote details saved.",{status:editorRow?.status},{status:"Quote sent",unitPrice:Number(editorValues.unitPrice),validity:editorValues.validity,notes:editorValues.notes},"Simulated");
      notify(`Quote emailed to ${editorRow?.email||"the buyer"} in this prototype.`);
    } else {
      const kindKey=editorKind;
      const record:Row={...editorRow,...editorValues,...(editorKind==="staff"?{roles:normalizedStaffRoles}:{}),id,status:editorKind==="staff"?(editorRow?.status||"Setup link sent"):editorKind==="deals"?(editorRow?.status||"Scheduled"):editorValues.status||editorRow?.status||"Active"};
      if (editorKind==="brands"&&!editorRow) record.products=0;
      if (editorKind==="deals") {
        const discountType=editorValues.discountType==="amount"?"amount":"percentage";
        const discountValue=Number(editorValues.discountValue);
        record.discountType=discountType;
        const storedDiscountValue=discountType==="amount"?roundMoney(discountValue):discountValue;
        record.discountValue=storedDiscountValue;
        record.discount=formatDiscount(discountType,storedDiscountValue);
        record.valid=`${editorValues.start} – ${editorValues.end}`;
      }
      if (editorKind==="coupons") { record.usage=editorRow?.usage||`0 / ${editorValues.usageLimit}`;delete record.usageLimit; }
      if (editorKind==="staff") record.setup=editorRow?.setup||"Expires in 72h";
      setMockRecords((prev)=>({...prev,[kindKey]:editorRow?(prev[kindKey]||[]).map((row)=>kindKey==="specs"?row.field===editorRow.field?record:row:row.id===editorRow.id?record:row):[record,...(prev[kindKey]||[])]}));
    }
    if (editorKind!=="quote"&&editorKind!=="incoming") {
      const record:Row={...editorRow,...editorValues,id,status:editorKind==="staff"?(editorRow?.status||"Setup link sent"):editorKind==="deals"?(editorRow?.status||"Scheduled"):editorValues.status||editorRow?.status||"Active"};
      audit(editorKind==="staff"?"Staff":editorKind==="deals"||editorKind==="coupons"?"Marketing":"Catalogue",
        `${editorRow?"Updated":"Created"} ${editorKind==="specs"?"schema field":editorKind.replace(/^\w/,c=>c.toUpperCase())}`,
        String(record.name||record.code||record.field||record.id),String(record.id),
        editorKind==="staff"&&!editorRow?"Staff account and setup invitation simulated in this prototype.":"Record saved.",
        editorRow,record,editorKind==="staff"&&!editorRow?"Simulated":"Success");
    }
    if (editorKind!=="quote") notify(`${editorRow?"Changes saved":"New record created"} · ${editorKind.replace(/^\w/,c=>c.toUpperCase())}.`);
    setEditorKind(null);setEditorRow(null);setEditorValues({});
  };
  const updateOrder = (orderId:string,status:string,recordAudit=true) => {
    const before=orders.find((order)=>String(order.id)===orderId);
    const activityKey:Record<string,[string,string]>={Processing:["processing","Processing started"],Packed:["packed","Order packed"],Shipped:["shipped","Order shipped"],Delivered:["delivered","Order delivered"],Cancelled:["cancelled","Order cancelled"]};
    const [key,label]=activityKey[status]||["status",`Order status changed to ${status}`];
    setOrders(previous=>previous.map(order=>String(order.id)===orderId?{...order,status,activity:orderActivityWith(order,key,label)}:order));
    if(recordAudit)audit("Orders",`Order ${status.toLowerCase()}`,String(before?.customer||"Order"),orderId,"Order status committed.",{status:before?.status},{status});
    setSelected(previous=>previous&&String(previous.id)===orderId?{...previous,status,activity:orderActivityWith(previous,key,label)}:previous);
    if(orderQueueStatuses.includes(status))setOrderStatusTab(status);
  };
  const markB2bRequestFulfilled=(request:Row)=>{
    if(String(request.status)==="Fulfilled"){notify(`${request.id} is already fulfilled.`);return;}
    setMockRecords(previous=>({...previous,quotes:(previous.quotes||[]).map(row=>String(row.id)===String(request.id)?{...row,status:"Fulfilled",fulfilledAt:`${new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short"})} · ${new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"})} IST`}:row)}));
    audit("B2B","Request fulfilled",String(request.company||request.id),String(request.id),"B2B request marked fulfilled.",{status:request.status},{status:"Fulfilled"});
    setSelected(previous=>previous&&String(previous.id)===String(request.id)?{...previous,status:"Fulfilled"}:previous);
    setB2bRequestTab("Fulfilled");
    notify(`Request ${request.id} marked as fulfilled.`);
  };
  const resolveTicket=(ticketId:string,notes:string)=>{
    const resolutionNotes=notes.trim();
    if(!resolutionNotes){notify("Add resolution notes before resolving this ticket.");return;}
    const resolvedAt=`${new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short"})} · ${new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"})} IST`;
    const resolvedByUserId=String(activeDemoStaff.id);
    const resolvedByName=String(activeDemoStaff.name);
    const resolvedByEmail=String(activeDemoStaff.email);
    setMockRecords(previous=>({...previous,tickets:previous.tickets.map(ticket=>String(ticket.id)===ticketId?{...ticket,status:"Resolved",resolutionNotes,resolvedAt,resolvedByUserId,resolvedByName,resolvedByEmail}:ticket)}));
    audit("Support","Ticket resolved",String(mockRecords.tickets.find(ticket=>String(ticket.id)===ticketId)?.customer||ticketId),ticketId,"Resolution notes recorded.",{status:mockRecords.tickets.find(ticket=>String(ticket.id)===ticketId)?.status},{status:"Resolved",resolutionNotes});
    setSelected(previous=>previous&&String(previous.id)===ticketId?{...previous,status:"Resolved",resolutionNotes,resolvedAt,resolvedByUserId,resolvedByName,resolvedByEmail}:previous);
    setTicketStatusTab("Resolved");
    notify(`Ticket ${ticketId} marked resolved in this prototype.`);
  };
  const beginEditProduct = (product:Row) => {
    const parsedValues:Record<string,string>={};
    String(product.specs||"").split(" · ").forEach(entry=>{
      const divider=entry.indexOf(":");
      if(divider<0) return;
      const definition=fieldLibrary.find(field=>field.label.toLowerCase()===entry.slice(0,divider).trim().toLowerCase());
      if(definition) parsedValues[definition.key]=entry.slice(divider+1).trim();
    });
    try { Object.assign(parsedValues,JSON.parse(String(product.schemaValues||"{}"))); }
    catch { console.warn("Invalid saved product field values; using the product specifications."); }
    setSchemaValues(parsedValues);
    setEditingProduct(String(product.id));
    setProductForm({name:String(product.name||""),sku:String(product.sku||""),category:String(product.category||"Drones"),brand:String(product.brand||"AeroForge"),price:String(product.basePrice??product.price??""),stock:String(product.onHand??""),threshold:String(product.threshold??"5"),description:String(product.description||"")});
    setProductExtras((prev)=>({...prev,model:String(product.model||""),subCategory:String(product.sub||"FPV Racing"),motorKv:String(product.motorKv||"1750 KV"),stator:String(product.stator||(product.category==="Drones"?"5":"2207")),cellCount:String(product.cellCount||"6S"),continuousCurrent:String(product.continuousCurrent||"45 A"),gst:String(product.gst??"18").replace("%",""),hsn:String(product.hsn||"8806"),expected:String(product.expectedAvailability||""),dgca:String(product.dgcaNote||""),replacementDays:String(product.replacementDays??""),tier10:String(product.tier10||"5"),tier50:String(product.tier50||"10"),capacity:String(product.capacity||"1500"),voltage:String(product.voltage||"14.8"),connector:String(product.connector||"XT60"),chargePower:String(product.chargePower||"200"),inputVoltage:String(product.inputVoltage||"AC 100–240"),channels:String(product.channels||"2"),useCase:String(product.useCase||"")}));
    setProductExtras(previous=>({...previous,...customerContentValues(product)}));
    setProductImages(productGallery(product).images);
    setRelatedSkuSearch("");setRelatedTextSearch("");setRelatedCategoryFilter("All categories");setRelatedSubcategoryFilter("All subcategories");
    setRelatedProducts(String(product.related||"").split(", ").filter(Boolean));
    setBestSeller(Boolean(product.bestSeller));setPreOrder(Boolean(product.preOrder));
    setSelected(null);navigate("add-product");
  };
  useEffect(()=>{
    const editId=new URLSearchParams(window.location.search).get("edit");
    if(page!=="add-product"||!editId||editingProduct)return;
    const product=products.find((item)=>String(item.id)===editId);
    if(product)beginEditProduct(product);
  },[page,products,editingProduct]);
  const resetProductForm = () => {
    setSchemaValues({});
    setEditingProduct(null);setProductForm({name:"",sku:"",category:"Drones",brand:"AeroForge",price:"",stock:"",threshold:"5",description:""});
    setProductImages(["/images/zeptron-categories-drone.png"]);setRelatedProducts([]);setBestSeller(false);setPreOrder(false);setFormError("");
    setProductExtras({...customerContentValues(),model:"",subCategory:"FPV Racing",useCase:"",motorKv:"1750 KV",stator:"5",cellCount:"6S",continuousCurrent:"45 A",capacity:"1500",voltage:"14.8",connector:"XT60",chargePower:"200",inputVoltage:"AC 100–240",channels:"2",gst:"18",hsn:"8806",expected:"",dgca:"",replacementDays:"",tier10:"5",tier50:"10"});
    setRelatedSkuSearch("");setRelatedTextSearch("");setRelatedCategoryFilter("All categories");setRelatedSubcategoryFilter("All subcategories");
  };
  const addProduct = (publish:boolean) => {
    if (inventoryReadOnly) {
      if (!editingProduct) { setFormError("Select an existing product from Stock levels to update its stock."); return; }
      const previousProduct=products.find((product)=>product.id===editingProduct);
      setProducts((prev)=>prev.map((product)=>product.id===editingProduct?{...product,onHand:Number(productForm.stock),threshold:Number(productForm.threshold)}:product));
      audit("Inventory","Stock quantity updated",String(previousProduct?.name||editingProduct),`${editingProduct} · ${previousProduct?.sku||""}`,"Inventory quantity and low-stock threshold saved.",{onHand:previousProduct?.onHand,threshold:previousProduct?.threshold},{onHand:Number(productForm.stock),threshold:Number(productForm.threshold)});
      setEditingProduct(null);setFormError("");notify("Stock and low-stock threshold updated.");setPage("stock-levels");return;
    }
    const parsedGstRate=Number(productExtras.gst);
    if (!productForm.name.trim() || !productForm.sku.trim() || Number(productForm.price)<=0 || Number(productForm.stock) < 0 || !productForm.description.trim() || !productExtras.gst.trim() || !Number.isFinite(parsedGstRate) || parsedGstRate<0 || parsedGstRate>100 || productImages.length<1 || productImages.length>5 || (preOrder&&!productExtras.expected)) { setFormError("Add a description, base price, valid GST rate, SKU, stock and 1–5 images; include a date for pre-orders."); return; }
    if (productExtras.replacementDays!==""&&(!Number.isSafeInteger(Number(productExtras.replacementDays))||Number(productExtras.replacementDays)<0||Number(productExtras.replacementDays)>365)) { setFormError("Replacement request window must be a whole number from 0 to 365 days."); return; }
    if (productImages.some(image=>!validProductImage(image))) { setFormError("Provide a valid HTTPS image URL or /images/ image path for every product image."); return; }
    const next:Row = { ...products.find(product=>product.id===editingProduct), id:editingProduct||`P-${1050+products.length}`, name:productForm.name,sku:productForm.sku.toUpperCase(),category:productForm.category,brand:productForm.brand,price:Number(productForm.price),basePrice:Number(productForm.price),customerPrice,description:productForm.description.trim(),onHand:Number(productForm.stock),reserved:Number(products.find((p)=>p.id===editingProduct)?.reserved||0),threshold:Number(productForm.threshold),status:publish?"On sale":editingProduct?String(products.find((p)=>p.id===editingProduct)?.status||"Not for sale"):"Not for sale",sub:productExtras.subCategory,specs:productSpecRows.map(({label,value})=>`${label}: ${value}`).join(" · "),...productExtras,gst:parsedGstRate,hsn:productExtras.hsn,images:productImages.join(" · "),related:relatedProducts.join(", "),bestSeller,preOrder,expectedAvailability:preOrder?productExtras.expected:"",dgcaNote:productExtras.dgca,bulkTiers:`10+ ${productExtras.tier10}% · 50+ ${productExtras.tier50}%` };
    next.schemaValues=JSON.stringify(Object.fromEntries(productSpecRows.map(field=>[field.key,field.raw])));
    next.filterFields=JSON.stringify(productSpecRows.filter(field=>field.filterable).map(field=>({key:field.key,unit:field.unit,value:field.raw})));
    setProducts((prev) => {
      const updated=prev.map((product)=>bestSeller?{...product,bestSeller:false}:product);
      return editingProduct?updated.map((product)=>product.id===editingProduct?next:product):[next,...updated];
    });
    const previousProduct=products.find(product=>product.id===editingProduct);
    audit("Catalogue",editingProduct?"Product updated":publish?"Product published":"Product draft created",String(next.name),`${next.id} · ${next.sku}`,publish?"Catalogue product committed; publish state saved.":"Catalogue product record saved.",previousProduct,next);
    setEditingProduct(null);setFormError("");
    notify(publish?"Product saved and sale started.":editingProduct?"Product updated.":"Draft saved — this product is not for sale.");
    setPage("products");
  };
  const startSale = (product:Row) => {
    if (!product.name || !product.sku || !product.price || !product.category) { notify("Sale cannot start: complete required product fields first."); return; }
    setProducts((prev) => prev.map((p) => p.id === product.id ? { ...p,status:"On sale" } : p));audit("Catalogue","Product sale started",String(product.name),`${product.id} · ${product.sku}`,"Product published to storefront.",{status:product.status},{status:"On sale"});notify("Product published to the storefront.");
  };
  const stopSale = (product:Row) => openModal("Stop this sale?","The product will be unpublished from customer storefronts. Its record and inventory will remain intact.","Stop sale",() => { setProducts((prev) => prev.map((p) => p.id === product.id ? { ...p,status:"Stopped" } : p));audit("Catalogue","Product sale stopped",String(product.name),`${product.id} · ${product.sku}`,"Product unpublished; catalogue record retained.",{status:product.status},{status:"Stopped"});notify("Sale stopped. Product retained in catalogue."); },true);
  const receiveStock = (record:Row) => {
    if(["Fulfilled","Received"].includes(String(record.status))){notify(`${record.id} has already been received.`);return;}
    openModal("Receive incoming stock",`Add ${record.quantity} units of ${record.product} to available inventory?`,"Confirm receipt",() => {
      const product=products.find(item=>item.sku===record.sku);
      if(!product){notify(`No catalogue product matches ${record.sku}; inventory was not changed.`);return;}
      const nextOnHand=Number(product.onHand)+Number(record.quantity);
      const remainingAvailable=nextOnHand-Number(product.reserved);
      const pendingOrder=incoming.find(item=>item.sku===record.sku&&item.id!==record.id&&!["Fulfilled","Received"].includes(String(item.status)));
      const reconciliation=completeStockAlertForReceipt(stockAlerts,product,record,remainingAvailable,Number(product.threshold),pendingOrder);
      audit("Inventory","Stock received",String(product.name),`${record.id} · ${record.sku}`,`Received ${record.quantity} units and reconciled stock alert.`,{onHand:product.onHand,status:record.status},{onHand:nextOnHand,status:"Fulfilled",alert:reconciliation.nextIncomingAlertId||"reconciled"});
      setProducts(previous=>previous.map(item=>item.sku===record.sku?{...item,onHand:nextOnHand}:item));
      setIncoming(previous=>previous.map(item=>item.id===record.id?{...item,status:"Fulfilled"}:pendingOrder&&item.id===pendingOrder.id&&reconciliation.nextIncomingAlertId?{...item,alertId:reconciliation.nextIncomingAlertId}:item));
      setStockAlerts(reconciliation.alerts);
      notify("Incoming purchase marked fulfilled; stock and the linked low-stock alert were updated.");
    });
  };
  const reviewPurchaseDraft = () => {
    if(!purchaseDraft)return;
    const quantity=Number(purchaseDraft.quantity);
    if(!Number.isSafeInteger(quantity)||quantity<1||!purchaseDraft.expected){
      setPurchaseDraft(previous=>previous?{...previous,error:"Enter a whole quantity and expected arrival date."}:null);
      return;
    }
    const draft={...purchaseDraft,quantity};
    setPurchaseDraft(null);
    openModal(
      "Confirm incoming purchase order",
      `Create an incoming order for ${String(draft.product.name)} · ${draft.quantity} units · expected ${new Date(`${draft.expected}T12:00:00`).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}? This will not change stock until the order is received.`,
      "Create incoming order",
      ()=>{
        const orderId=`PO-${Date.now().toString().slice(-6)}`;
        const linked=linkStockAlertToIncoming(stockAlerts,draft.product,orderId,draft.alertId);
        setIncoming(previous=>[{id:orderId,product:String(draft.product.name),sku:String(draft.product.sku),quantity:draft.quantity,expected:new Date(`${draft.expected}T12:00:00`).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}),status:"Ordered",orderType:draft.product.preOrder?"Pre-sale":"Replenishment",preOrderSample:Boolean(draft.product.preOrder),alertId:linked.alertId},...previous]);
        setStockAlerts(linked.alerts);
        audit("Inventory","Incoming order created",String(draft.product.name),`${orderId} · ${draft.product.sku}`,"Incoming purchase order committed.",{status:String(draft.alertId)},{quantity:draft.quantity,expected:draft.expected,status:"Ordered"});
        notify(`Incoming order ${orderId} created for ${draft.product.name}.`);
      },
    );
  };
  const makeShipment = (order:Row) => {
    if(String(order.status)!=="Packed"){notify("Mark the order as packed before creating a shipment.");return;}
    if(order.shipmentId){notify(`Shipment ${order.shipmentId} already exists. Add tracking information to continue.`);return;}
    openModal("Create shipment?",`Create a DTDC Standard shipment for ${order.id}? Tracking can be added after the shipment is created.`,"Create shipment",()=>{
      const shipmentId=`SHP-${String(order.id).replace(/[^a-z0-9]/gi,"")}`;
      const updated={...order,shipmentId,courier:"DTDC",shippingMethod:"DTDC Standard",activity:orderActivityWith(order,"shipment","Shipment created · DTDC Standard")};
      audit("Orders","Shipment created",String(order.customer),String(order.id),`Simulated shipment ${shipmentId} created for DTDC Standard.`,{shipmentId:order.shipmentId||"None"},{shipmentId,courier:"DTDC"}, "Simulated");
      setOrders(previous=>previous.map(current=>String(current.id)===String(order.id)?updated:current));
      setSelected(previous=>previous&&String(previous.id)===String(order.id)?updated:previous);
      notify(`Shipment ${shipmentId} created. Add the courier tracking number before dispatch.`);
    });
  };
  const markOrderShipped=(order:Row)=>{
    if(!order.shipmentId||!String(order.trackingNumber||"").trim()){notify("Create the shipment and add a tracking number before dispatch.");return;}
    if(order.status==="Shipped"||order.status==="Delivered"){notify("This order has already been dispatched.");return;}
    openModal("Mark order as shipped?",`${String(order.id)} will move into shipped fulfilment with ${String(order.courier)} tracking ${String(order.trackingNumber)}.`,"Mark as shipped",()=>{
      updateOrder(String(order.id),"Shipped");
      notify(`${order.id} marked as shipped.`);
    });
  };
  const openCustomerAccount=(name:string,order:Row)=>{
    const account=customers.find(customer=>String(customer.name)===name)||{name,email:order.email||"Contact details not recorded",orders:0,value:0,type:order.tag||"B2C",last:"—",gstin:"—"};
    navigate("customers");
    setSelected(account);
  };
  const saveTrackingInformation=()=>{
    if(!shipmentDialog)return;
    const trackingNumber=shipmentDialog.trackingNumber.trim();
    if(!trackingNumber||trackingNumber.length>50){
      setShipmentDialog(previous=>previous?{...previous,error:"Enter a tracking number between 1 and 50 characters."}:null);
      return;
    }
    const updatedOrders=orders.find(order=>String(order.id)===shipmentDialog.orderId);
    if(!updatedOrders?.shipmentId){setShipmentDialog(null);notify("Create a shipment before adding its tracking information.");return;}
    const updated={...updatedOrders,courier:shipmentDialog.courier,trackingNumber,tracking:`${shipmentDialog.courier} · ${trackingNumber}`,activity:orderActivityWith(updatedOrders,"tracking","Courier tracking information added")};
    audit("Orders","Tracking information saved",String(updatedOrders.customer),String(updatedOrders.id),"Tracking details saved to local prototype order.",{courier:updatedOrders.courier||"",tracking:updatedOrders.tracking||"Pending"},{courier:shipmentDialog.courier,trackingNumber:"[REDACTED]"});
    setOrders(previous=>previous.map(order=>String(order.id)===shipmentDialog.orderId?updated:order));
    setSelected(previous=>previous&&String(previous.id)===shipmentDialog.orderId?updated:previous);
    setShipmentDialog(null);
    notify("Tracking information saved. The order is ready to be marked as shipped.");
  };
  const cancelOrder = (order:Row) => openModal("Cancel this order?","Reserved stock will be released. This does not create a replacement or refund request.","Cancel order",() => {
    setOrders((prev)=>prev.map((o)=>o.id===order.id?{...o,status:"Cancelled"}:o));
    setProducts((prev)=>prev.map((product)=>String(order.item).includes(String(product.name))?{...product,reserved:Math.max(0,Number(product.reserved)-1)}:product));
    updateOrder(String(order.id),"Cancelled",false);
    audit("Orders","Order cancelled",String(order.customer),String(order.id),"Order cancelled and reserved stock released.",{status:order.status,reservedStock:"Reserved"},{status:"Cancelled",reservedStock:"Released"});
    notify(`Order ${order.id} cancelled and reserved stock released.`);
  });
  const approveReplacement=(request:Row)=>{
    if(request.status!=="Needs review"){notify("This replacement request has already been reviewed.");return;}
    const originalOrder=orders.find(order=>String(order.id)===String(request.order||request.original));
    if(!originalOrder){notify("The original order could not be found; this replacement cannot be approved.");return;}
    openModal("Approve replacement request?",`Approve ${String(request.id)} for ${String(request.customer)} and create a linked replacement order? The new order will appear in the order queue with no additional payment due.`,"Approve & create order",()=>{
      const replacementOrderId=`ZP-REPL-${String(request.id).replace(/[^0-9]/g,"")}`;
      const replacementOrder:Row={...originalOrder,id:replacementOrderId,status:"Placed",payment:"Replacement · no payment due",paymentStatus:"No payment due",paymentMethod:"Replacement",transactionId:"Not applicable · replacement",total:0,tag:"Replacement",replacementOf:String(originalOrder.id),replacementRequestId:String(request.id),tracking:"Pending",trackingNumber:"",shipmentId:"",activity:JSON.stringify([{key:"created",label:"Replacement order created",at:`${new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short"})} · ${new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"})} IST`}])};
      setOrders(previous=>previous.some(order=>order.id===replacementOrderId)?previous:[replacementOrder,...previous]);
      setReplacementRows(previous=>previous.map(row=>row.id===request.id?{...row,status:"Approved",linkedOrderId:replacementOrderId,reviewedAt:`${new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short"})} IST`}:row));
       audit("Replacements","Request approved",String(request.customer),`${request.id} → ${replacementOrderId}`,"Approved and created linked replacement order.",{status:request.status},{status:"Approved",linkedOrderId:replacementOrderId});
      notify(`Replacement approved. ${replacementOrderId} is now in the order queue.`);
    });
  };
  const rejectReplacement=(request:Row)=>{
    if(request.status!=="Needs review"){notify("This replacement request has already been reviewed.");return;}
    openModal("Reject replacement request?",`Reject ${String(request.id)} submitted by ${String(request.customer)}?`,"Reject request",()=>{
      setReplacementRows(previous=>previous.map(row=>row.id===request.id?{...row,status:"Rejected",reviewedAt:`${new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short"})} IST`}:row));
      audit("Replacements","Request rejected",String(request.customer),String(request.id),"Request rejected; customer notification simulated.",{status:request.status},{status:"Rejected"},"Simulated");
      notify(`Replacement request ${request.id} was rejected. Customer notification is simulated.`);
    },true);
  };
  const saveStockReview = () => {
    if (!stockDialog) return;
    const quantity=Number(stockDialog.value);
    if (!stockDialog.value.trim() || !Number.isSafeInteger(quantity) || quantity<0) {
      setStockDialog(previous=>previous?{...previous,error:"Enter a whole-number stock value of 0 or more."}:null);
      return;
    }
    const {id,name,current}=stockDialog;
    setStockDialog(null);
    openModal(
      "Confirm stock update",
      `${name} will change from ${current} to ${quantity} units on hand. Reserved quantity, stock threshold and sale status will remain unchanged.`,
      "Confirm stock update",
      ()=>{
        setProducts(previous=>previous.map(product=>product.id===id?{...product,onHand:quantity}:product));
        audit("Inventory","Stock level updated",name,id,"On-hand stock quantity committed.",{onHand:current},{onHand:quantity});
        notify(`${name} stock updated to ${quantity} units.`);
      },
    );
  };

  const roleSelectValue=rolesHeld.includes("Owner/Admin")?"Owner/Admin":multiRole?rolesHeld.map((role)=>role==="Inventory Manager"?"inventory":role==="Order Manager"?"orders":"support").sort().join("-"):rolesHeld[0];
  const roleSelect = <select className="za-role-select" value={roleSelectValue} aria-label="Prototype role selector" title="Prototype role selector" onChange={(e) => changeRoles(e.target.value)}>
    {roles.map((role) => <option key={role} value={role}>{role}</option>)}<option value="inventory-orders">Multi-role · Inventory + Orders</option><option value="inventory-support">Multi-role · Inventory + Support</option><option value="orders-support">Multi-role · Orders + Support</option>
  </select>;

   if (["signin", "forgot"].includes(auth)) {
     return <Redirect to={auth === "forgot" ? "/forgot-password" : "/admin/login"} />;
   }

  if (auth !== "signed-in") {
    const locked = lockUntil > Date.now();
    const submitLogin = () => {
      if (locked) return;
      if (!loginEmail.toLowerCase().endsWith("@zeptron.co") || loginPass.length < 1) {
        const count = failed + 1;setFailed(count);
        if (count >= 5) { setLockUntil(Date.now()+15*60*1000);notify("Too many attempts. Try again in 15 minutes."); }
        else notify("Invalid email or password");
        return;
      }
      setFailed(0);setAuth("signed-in");setPage(roleStart(rolesHeld[0]));notify("Signed in to the staff prototype.");
    };
    return <div className="zep-admin za-auth">
      <section className="za-auth-brand"><div><img src="/images/zeptron-logo.webp" alt="Zeptron" /><div className="za-eyebrow">STAFF WORKSPACE</div></div><div><h1>Intelligent systems.<br />In motion.</h1><p>Operations for the teams building what’s next for India.</p></div><small>zeptron.co · Staff console prototype</small></section>
      <div className="za-auth-card-wrap"><section className="za-auth-card">
        {auth === "signin" && <><div className="za-eyebrow">SECURE STAFF ACCESS</div><h2>Sign in</h2><p>Use your Zeptron company email and password.</p>
          <label className="za-field">Company email<input autoComplete="username" type="email" placeholder="name@zeptron.co" value={loginEmail} onChange={(e)=>setLoginEmail(e.target.value)} /></label>
          <label className="za-field">Password<input autoComplete="current-password" type="password" placeholder="Enter your password" value={loginPass} onChange={(e)=>setLoginPass(e.target.value)} /></label>
          <button className="za-btn primary" style={{width:"100%"}} onClick={submitLogin} disabled={locked}><LockKeyhole size={14}/>{locked?"Locked for 15 minutes":"Continue"}</button>
          <div className="za-auth-foot"><button className="za-link" onClick={()=>setAuth("forgot")}>Forgot password?</button><span>{failed>0&&failed<5?`${failed} of 5 failed attempts`:"Prototype · no real authentication"}</span></div>
          {failed>0&&failed<5&&<p role="alert" style={{color:"#9c4d50",marginTop:12}}>Invalid email or password</p>}</>}
        {auth === "forgot" && <><div className="za-eyebrow">ACCOUNT RECOVERY</div><h2>Reset password</h2><p>If the address belongs to a staff account, a reset link will be sent to the company inbox.</p><label className="za-field">Company email<input type="email" placeholder="name@zeptron.co" value={loginEmail} onChange={(e)=>setLoginEmail(e.target.value)} /></label><button className="za-btn primary" style={{width:"100%"}} onClick={()=>{notify("If this account exists, reset instructions are on their way.");setAuth("signin");}}>Send reset link <ArrowRight size={14}/></button><div className="za-auth-foot"><button className="za-link" onClick={()=>setAuth("signin")}>Back to sign in</button></div></>}
        {auth === "setup" && <><div className="za-eyebrow">WELCOME TO ZEPTRON</div><h2>Set your password</h2><p>{setupExpired?"This setup link has expired. Ask an admin to send a fresh link.":"Choose a strong password to activate your staff account. Setup links expire after 72 hours."}</p>{!setupExpired&&<><label className="za-field">New password<input type="password" placeholder="At least 12 characters" /></label><label className="za-field">Confirm password<input type="password" placeholder="Repeat password" /></label><button className="za-btn primary" style={{width:"100%"}} onClick={()=>{setAuth("signin");notify("Password set for this prototype account.");}}>Set password</button></>}<div className="za-auth-foot"><button className="za-link" onClick={()=>{setSetupExpired(false);notify("A new 72-hour setup link has been sent.");}}>Resend setup link</button>{!setupExpired&&<button className="za-link" onClick={()=>setSetupExpired(true)}>Preview expired link</button>}<button className="za-link" onClick={()=>setAuth("signin")}>Back to sign in</button></div></>}
      </section></div>
    </div>;
  }

  const headerActions = () => {
    if (page === "stock-levels" && inventoryReadOnly) return null;
    if (page === "stock-levels") return <button className="za-btn primary" onClick={()=>{resetProductForm();navigate("add-product");}}><Plus size={14}/> Add product</button>;
    if (page === "overview") return <button className="za-btn" onClick={()=>navigate("sales-insights")}><ArrowUpRight size={14}/> Sales insights</button>;
    if (page === "order-queue") return <button className="za-btn" onClick={()=>{audit("Orders","Queue export prepared","Order queue","CSV","Local prototype CSV export prepared.",undefined,{format:"CSV"},"Simulated");notify("Order export prepared as CSV.");}}><Download size={14}/> Export queue</button>;
    if (page === "bulk-upload") return <button className="za-btn" onClick={()=>{audit("Catalogue","Import template exported","Bulk product import","CSV","Blank CSV template prepared for local prototype download.",undefined,{format:"CSV"},"Simulated");notify("CSV template downloaded.");}}><Download size={14}/> CSV template</button>;
    if (page === "knowledge-base") {
      const pending = getKnowledgeChanges(knowledgeProducts, indexedProducts);
      return <button className="za-btn primary" disabled={!pending.length} onClick={()=>{
        const counts = (["New","Updated","Removed"] as const).map(kind=>`${pending.filter(change=>change.kind===kind).length} ${kind.toLowerCase()}`).join(", ");
        openModal("Sync reviewed product changes?",`Sync ${pending.length} products: ${counts}. Removed entries will be deleted from AI knowledge only. This is a simulated prototype sync.`,"Sync all changes",()=>{
          setIndexedProducts(knowledgeProducts.map(product=>({...product})));
          setLastKnowledgeSync(new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date())+" IST");
          setHasKnowledgeSynced(true);
          audit("Catalogue","Knowledge sync completed","Product knowledge index",`${pending.length} changes`,`${pending.length} product changes applied in simulated prototype sync.`,{indexedProducts:indexedProducts.length},{indexedProducts:knowledgeProducts.length},"Simulated");
          notify(`Simulated sync completed · ${pending.length} product changes applied.`);
        });
      }}><RefreshCw size={14}/> Sync{pending.length ? ` ${pending.length} changes` : ""}</button>;
    }
    if (page === "alerts") return <button className="za-btn" onClick={()=>{audit("Inventory","Alert list exported","Stock alerts","CSV","Local prototype alert export prepared.",undefined,{records:allStockAlerts.length},"Simulated");notify("Alert list exported.");}}><Download size={14}/> Export</button>;
    if (page==="staff") return <button className="za-btn primary" onClick={()=>openEditor("staff")}><Plus size={14}/> Add staff</button>;
    if (page==="incoming-stock") return <button className="za-btn primary" onClick={()=>openEditor("incoming")}><Plus size={14}/> Add incoming stock</button>;
    if (page==="deals") return <button className="za-btn primary" onClick={()=>openEditor("deals")}><Plus size={14}/> Create deal</button>;
    if (page==="coupons") return <button className="za-btn primary" onClick={()=>openEditor("coupons")}><Plus size={14}/> Create coupon</button>;
    if (page==="brands") return <button className="za-btn primary" onClick={()=>openEditor("brands")}><Plus size={14}/> Add brand</button>;
    return null;
  };
  const titleDescription = () => ({
    overview:"Today’s operating pulse, grounded in a clearly labelled local order ledger.", "sales-insights":"Product-level quantity and fulfilment performance. No financial totals on this page.",
    "gst-reports":"View and export line-level GST reports for accounting. Sample rows are illustrative until an issued-invoice ledger is connected.",
    products:"Every product record, including drafts not yet listed for sale.", categories:"Category templates shape product specifications and storefront filters.", brands:"Manage brand names and whether they are enabled in the store.",
    "stock-levels":"Available stock accounts for units already reserved by orders.", "add-product":"Create a catalogue record. Drafts remain not for sale until explicitly started.", "bulk-upload":"Import a catalogue in two steps. Imported records always start as drafts.", "incoming-stock":"Search the catalogue by product or SKU and track each order through fulfilment.", alerts:"Track low-stock items from action needed through incoming order and fulfilment.", demand:"Compare product velocity, wishlist signals and pre-sale order demand.",
    "order-queue":"A status-led queue for every order. Status changes move each order into its matching tab.", replacements:"Review customer-submitted replacement requests. Approved replacements appear in the order queue.",
    customers:"Full customer profiles with their matching order history and saved wishlist.", "bulk-quotes":"Review the buyer’s submitted requirements and mark completed requests as fulfilled.", "b2b-orders":"Open a business order to continue in its exact order detail.",
    deals:"Storefront deal states reflect changes immediately in this prototype.", coupons:"Manage discount rules and storefront coupon availability.", "abandoned-carts":"Recovery rates and customer carts awaiting a follow-up.", "offer-broadcast":"Choose an offer, channels and preview before sending.",
    tickets:"Resolve customer questions with their account context and a read-only conversation history.", "knowledge-base":"Review and sync catalogue product changes from the catalogue workspace.", staff:"Staff roles define the union of sections available after next login.", "policy-pages":"Edit customer-facing Privacy, Return and Shipping policy pages only.",
  } as Record<string,string>)[page] || "Operations workspace";
  const heading = <div className="za-heading"><div><div className="za-crumb">Workspace <span>/</span> {pageGroup}</div><h1>{pageTitle}</h1><p>{titleDescription()}</p></div><div className="za-actions">{headerActions()}</div></div>;
  const kpi = (label:string,value:string,summary:string,icon:typeof Home,to:string) => {
    const Icon=icon;
    return <button key={label} className="za-kpi" onClick={()=>navigate(to)}><span className="za-kpi-label">{label}<i className="za-kpi-icon"><Icon size={14}/></i></span><strong>{value}</strong><small>{summary}</small></button>;
  };
  const recentOrders = () => <section className="za-card"><div className="za-card-head"><h2>Recent orders</h2><button className="za-link" onClick={()=>navigate("order-queue")}>View queue <ArrowRight size={12}/></button></div><DataTable rows={orders.slice(0,4)} columns={[["Order","id"],["Customer","customer"],["Total","total"],["Status","status"]]} onRow={(r)=>{navigate("order-queue");setSelected(r);}} /></section>;
  const chart = () => {
    const dates=[...new Set(demoSalesOrders.map((order)=>order.date))].filter((date)=>date>=dashboardRange.start&&date<=dashboardRange.end).sort();
    const series=dates.map((date)=>({date,revenue:demoCapturedTransactions.filter((transaction)=>transaction.date===date).reduce((sum,transaction)=>sum+transaction.amount,0)}));
    const max=Math.max(1,...series.map((item)=>item.revenue));
    const points=series.map((item,index)=>`${series.length===1?280:35+index*515/(series.length-1)},${148-item.revenue/max*112}`);
    const linePath=points.map((point,index)=>`${index===0?"M":"L"}${point}`).join(" ");
    const areaPath=series.length?`${linePath} L550 160 L35 160Z`:"";
    return <section className="za-card"><div className="za-card-head"><div><h2>Revenue over time</h2><small>{shortDate(dashboardRange.start)} – {shortDate(dashboardRange.end)} · captured orders</small></div><span className="za-chart-unit">INR · captured transactions</span></div><div className="za-card-body"><svg className="za-chart" viewBox="0 0 560 180" preserveAspectRatio="none" role="img" aria-label="Revenue over time line chart"><defs><linearGradient id="adminArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8b55dc" stopOpacity=".22"/><stop offset="1" stopColor="#8b55dc" stopOpacity="0"/></linearGradient></defs>{[24,64,104,144].map(y=><line key={y} x1="35" x2="550" y1={y} y2={y} className="za-chart-grid"/>)}{series.length>1&&<path className="za-chart-area" d={areaPath}/ >}{series.length>1&&<path className="za-chart-line" d={linePath}/ >}{series.map((item,index)=><g key={item.date}><circle cx={series.length===1?280:35+index*515/(series.length-1)} cy={148-item.revenue/max*112} r="3.5" className="za-chart-dot"/><text x={series.length===1?280:35+index*515/(series.length-1)} y="176" textAnchor="middle" fontSize="8" fill="#938b9c">{shortDate(item.date)}</text></g>)}</svg><div className="za-chart-total"><span>Range revenue</span><b>{fmt(series.reduce((sum,item)=>sum+item.revenue,0))}</b></div></div></section>;
  };
  const ordersChart=()=>{
    const dates=[...new Set(demoSalesOrders.map((order)=>order.date))].filter((date)=>date>=dashboardRange.start&&date<=dashboardRange.end).sort();
    const values=dates.map((date)=>({date,count:demoSalesOrders.filter((order)=>order.date===date).length}));
    const max=Math.max(1,...values.map((item)=>item.count));
    return <section className="za-card"><div className="za-card-head"><div><h2>Orders over time</h2><small>Order count by day · selected range</small></div><span className="za-chart-unit">ORDERS</span></div><div className="za-card-body"><div className="za-order-bars">{values.map((item)=><div className="za-order-bar-item" key={item.date}><b>{item.count}</b><i style={{height:`${Math.max(12,item.count/max*100)}%`}}/><small>{shortDate(item.date)}</small></div>)}</div></div></section>;
  };
  const overviewDateControls=<div className="za-date-panel"><div><strong>Reporting window</strong><small>Local demo order + transaction ledger · not live production data</small></div><div className="za-date-controls"><select className="za-select" value={dashboardPeriod} aria-label="Overview date range" onChange={(e)=>setDashboardPeriod(e.target.value)}>{["Daily","Weekly","Monthly","Custom"].map((value)=><option key={value}>{value}</option>)}</select>{dashboardPeriod==="Custom"&&<><label>From <input type="date" value={dashboardStart} onChange={(e)=>setDashboardStart(e.target.value)}/></label><label>To <input type="date" value={dashboardEnd} onChange={(e)=>setDashboardEnd(e.target.value)}/></label></>}</div></div>;

  const actionCell = (row:Row) => <div className="za-inline">
    {page==="products" && <><button className="za-mini" onClick={(e)=>{e.stopPropagation();beginEditProduct(row);}}><Settings2 size={12}/> Edit</button>{row.status==="On sale"?<button className="za-mini" onClick={(e)=>{e.stopPropagation();stopSale(row);}}>Stop sale</button>:<button className="za-mini" onClick={(e)=>{e.stopPropagation();startSale(row);}}>Start sale</button>}</>}
    {page==="stock-levels"&&<button className="za-mini" aria-label={`Update stock for ${row.name}`} onClick={(e)=>{e.stopPropagation();setStockDialog({id:String(row.id),name:String(row.name),current:Number(row.onHand)||0,value:String(Number(row.onHand)||0),error:""});}}>Update stock</button>}
    {page==="order-queue"&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();setSelected(row);}}>View order</button>}
    {page==="replacements"&&row.status==="Needs review"&&<><button className="za-mini" onClick={(e)=>{e.stopPropagation();setSelected(row);}}>Review</button><button className="za-mini za-replacement-approve" onClick={(e)=>{e.stopPropagation();approveReplacement(row);}}>Approve</button><button className="za-mini za-replacement-reject" onClick={(e)=>{e.stopPropagation();rejectReplacement(row);}}>Reject</button></>}
    {page==="replacements"&&row.status==="Approved"&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();const linked=orders.find(order=>order.id===row.linkedOrderId);if(linked){navigate("order-queue");setSelected(linked);}else notify("Linked replacement order could not be found.");}}>View replacement order</button>}
    {page==="incoming-stock"&&<><button className="za-mini" onClick={(e)=>{e.stopPropagation();openEditor("incoming",row);}}>Edit</button>{!["Fulfilled","Received"].includes(String(row.status))&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();receiveStock(row);}}><Check size={12}/> Mark received</button>}</>}
    {page==="customers"&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();setSelected(row);}}>View profile</button>}
    {page==="staff"&&<><button className="za-mini" onClick={(e)=>{e.stopPropagation();openEditor("staff",row);}}>Edit roles</button><button className="za-mini" onClick={(e)=>{e.stopPropagation();setMockRecords((prev)=>({...prev,staff:prev.staff.map((staff)=>staff.id===row.id?{...staff,status:"Setup link sent",setup:"Expires in 72h"}:staff)}));audit("Staff","Setup invitation resent",String(row.name),String(row.id),"72-hour setup invitation simulated for company email.",{status:row.status},{status:"Setup link sent"},"Simulated");notify(`72-hour setup link resent to ${row.email}.`);}}>Resend link</button><button className="za-mini" onClick={(e)=>{e.stopPropagation();openModal("Deactivate this staff account?",`${row.name} will lose access on their next sign-in.`,"Deactivate",()=>{setMockRecords((prev)=>({...prev,staff:prev.staff.map((staff)=>staff.id===row.id?{...staff,status:"Deactivated"}:staff)}));audit("Staff","Account deactivated",String(row.name),String(row.id),"Staff access deactivated in the prototype.",{status:row.status},{status:"Deactivated"});},true);}}>Deactivate</button></>}
    {page==="staff"&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();openModal("Send password reset?",`A company-email reset link will be simulated for ${row.email}.`,"Send reset link",()=>{setMockRecords((prev)=>({...prev,staff:prev.staff.map((staff)=>staff.id===row.id?{...staff,status:"Reset link sent"}:staff)}));audit("Staff","Password reset initiated",String(row.name),String(row.id),"Company-email password reset link simulated; no password or token stored.",{status:row.status},{status:"Reset link sent"},"Simulated");notify(`Password reset link sent to ${row.email}.`);});}}>Reset password</button>}
    {page==="categories"&&!("field" in row)&&<><button className="za-mini" onClick={(e)=>{e.stopPropagation();openEditor("categories",row);}}>Edit</button><button className="za-mini" onClick={(e)=>{e.stopPropagation();if(Number(row.products)>0)notify("Category deletion is blocked while products are assigned.");else openModal("Delete category?",`Remove ${row.name} from catalogue navigation?`,"Delete",()=>{setMockRecords((prev)=>({...prev,categories:prev.categories.filter((item)=>item.id!==row.id)}));audit("Catalogue","Category deleted",String(row.name),String(row.id),"Empty category removed after confirmation.",row,undefined);},true);}}>Delete</button></>}
    {page==="brands"&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();openEditor("brands",row);}}>Edit</button>}
    {page==="categories"&&"field" in row&&<><button className="za-mini" onClick={(e)=>{e.stopPropagation();openEditor("specs",row);}}>Edit field</button><button className="za-mini" onClick={(e)=>{e.stopPropagation();setMockRecords((prev)=>({...prev,specs:prev.specs.filter((field)=>field.field!==row.field)}));audit("Catalogue","Specification field removed",String(row.field),String(row.id||row.field),"Specification field removed from the category schema.",row,undefined);notify(`Specification field ${row.field} removed.`);}}>Remove field</button></>}
    {page==="deals"&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();openEditor("deals",row);}}>Edit deal</button>}
    {page==="coupons"&&<><button className="za-mini" onClick={(e)=>{e.stopPropagation();openEditor("coupons",row);}}>Edit</button><button className="za-mini" onClick={(e)=>{e.stopPropagation();const status=String(row.status)==="Active"?"Deactivated":"Active";setMockRecords((prev)=>({...prev,coupons:prev.coupons.map((coupon)=>coupon.id===row.id?{...coupon,status}:coupon)}));audit("Marketing",`Coupon ${status.toLowerCase()}`,String(row.code),String(row.id),"Coupon storefront availability changed.",{status:row.status},{status});notify(`Coupon ${row.code} storefront state updated.`);}}>Activate / deactivate</button></>}
    {page==="alerts"&&row.status==="Action needed"&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();openPurchaseOrder(row);}}>Create incoming order</button>}
    {page==="alerts"&&row.status==="Incoming order created"&&<button className="za-mini" onClick={(e)=>{e.stopPropagation();navigate("incoming-stock");setQuery(String(row.incomingOrder||""));}}>View incoming order</button>}
    {page==="alerts"&&row.status==="Fulfilled"&&<span className="za-subtle">Received</span>}
  </div>;
  const dataTable = (rows:Row[],columns:[string,string][], options:{rowClick?:boolean; filterOptions?:string[]; search?:boolean; showActions?:boolean; onRow?:(row:Row)=>void}={}) => {
    let filtered = rows.filter((row)=>Object.values(row).join(" ").toLowerCase().includes(query.toLowerCase()));
    if (tableFilter!=="All") filtered=filtered.filter((row)=>{
      if (page==="products") {
        const status=String(row.status).toLowerCase();
        const stock=Number(row.onHand)||0;
        const threshold=Number(row.threshold)||0;
        if (tableFilter==="On sale") return status==="on sale";
        if (tableFilter==="Stopped") return status==="stopped";
        if (tableFilter==="Draft") return status==="draft"||status==="not for sale";
        if (tableFilter==="Out of stock") return stock===0;
        if (tableFilter==="Low stock") return stock>0&&stock<=threshold;
      }
      return Object.values(row).some((value)=>String(value)===tableFilter);
    });
    return <section className="za-card">
      {(options.search!==false||options.filterOptions)&&<div className="za-table-tools">{options.search!==false&&<label className="za-filter-input"><Search size={13}/><input placeholder="Search this list" value={query} onChange={(e)=>setQuery(e.target.value)}/></label>}{options.filterOptions&&<><SlidersHorizontal size={14} color="#867e91"/><select className="za-select" value={tableFilter} onChange={(e)=>setTableFilter(e.target.value)}><option>All</option>{options.filterOptions.map((item)=><option key={item}>{item}</option>)}</select></>}</div>}
       {filtered.length===0?<div className="za-empty"><Search size={20}/><strong>No matching records</strong><p>Try a different search or clear the current filter.</p><button className="za-btn" onClick={()=>{setQuery("");setTableFilter("All");}}>Clear filters</button></div>:
       <div className="za-table-wrap"><table className="za-table"><thead><tr>{columns.map(([name])=><th key={name}>{name}</th>)}{options.showActions&&<th>Actions</th>}</tr></thead><tbody>{filtered.map((row,i)=><tr key={String(row.id||row.sku||row.name||i)} className={options.rowClick?"click-row":""} onClick={()=>{if(options.rowClick){if(options.onRow)options.onRow(row);else setSelected(row);}}}>{columns.map(([name,key],colIndex)=><td data-label={name} key={key}>{renderCell(row,key,colIndex)}</td>)}{options.showActions&&<td data-label="Actions">{actionCell(row)}</td>}</tr>)}</tbody></table></div>}
      <div className="za-pager"><span>Showing {filtered.length ? 1 : 0}–{filtered.length} of {filtered.length} records</span><div><button aria-label="Previous page" onClick={()=>notify("You are on the first page.")}><ChevronLeft size={14}/></button> <button aria-label="Next page" onClick={()=>notify("All mock records are shown.")}><ChevronRight size={14}/></button></div></div>
    </section>;
  };
  function renderCell(row:Row,key:string,index:number) {
    const value=row[key];
    if (key==="status") return <Status value={String(value)}/>;
    if (key==="resolvedByUserId") return <span>{value===undefined||value===""?"Not recorded":`${String(row.resolvedByName||"Staff")} · ${String(value)}${row.resolvedByEmail?` · ${String(row.resolvedByEmail)}`:""} (prototype)`}</span>;
    if (key==="tag" || key==="type") return <span className={`za-pill ${String(value).includes("Business")?"violet":""}`}>{String(value)}</span>;
    if (key==="total"||key==="price"||key==="value") return <b>{fmt(Number(value))}</b>;
    if (key==="name"||key==="product"||key==="customer"||key==="company") return <div className="za-item"><span className="za-thumb"><ProductGlyph name={String(value)}/></span><span className="za-item-copy"><b title={String(value)}>{String(value)}</b>{row.sku&&<small>{String(row.sku)}</small>}</span></div>;
    if (key==="id") return <button className="za-link" onClick={(e)=>{e.stopPropagation();if(page==="b2b-orders"){navigate("order-queue");setSelected(row);}else setSelected(row);}}>{String(value)}</button>;
    if (key==="available") return <span>{Number(row.onHand)-Number(row.reserved)}</span>;
    if (key==="onHand") { const low=Number(value)<=Number(row.threshold);return <span>{String(value)} <span className={`za-pill ${Number(value)===0?"danger":low?"warning":"success"}`}>{Number(value)===0?"Out of stock":low?"Low stock":"Available"}</span></span>; }
    if (key==="tracking" && String(value).startsWith("DTDC")) return <button className="za-link" onClick={(e)=>{e.stopPropagation();notify(`DTDC tracking opened · ${value}`);}}>{String(value)}</button>;
    return <span>{value===undefined?"—":String(value)}</span>;
  }

  const content = () => {
    if (inaccessible || !canSee(page)) return <div className="za-card za-forbidden"><div><Shield size={35} color="#7446b1"/><h2>403 · Access restricted</h2><p>Your current prototype role does not have access to {pageTitle}. Sections are hidden based on role permissions.</p><button className="za-btn primary" onClick={()=>{setInaccessible(false);setPage(roleStart(rolesHeld[0]));}}>Return to your workspace</button></div></div>;
    if(page==="hero-content")return <HeroContentEditor embedded imagePrefix="" accessRole={rolesHeld.includes("Owner/Admin") ? "Owner/Admin" : rolesHeld.includes("Inventory Manager") ? "Inventory Manager" : rolesHeld[0]}/>;
    if(page==="homepage-categories")return <HomepageCategoriesEditor imagePrefix="" names={[...new Set([...CUSTOMER_CATEGORY_BLUEPRINT_NAMES,...products.map(product=>String(product.category||"")).filter(Boolean),"Life's Deals"])]}/>;
    if(page==="gst-reports")return <GSTReportsPage/>;
    if (selected && page==="products") {
      const currentProduct=products.find((product)=>product.id===selected.id)??selected;
      return <CatalogProductDetail key={String(currentProduct.id)} item={currentProduct} products={products} onRelated={setSelected} onBack={()=>setSelected(null)} onEdit={()=>beginEditProduct(currentProduct)} onStart={()=>startSale(currentProduct)} onStop={()=>stopSale(currentProduct)} />;
    }
    if (selected && page==="abandoned-carts") return <AbandonedCartDetail cart={selected} products={products} onBack={()=>setSelected(null)} onSendOffer={(cart,offer)=>{
      const formattedOffer=formatDiscount(offer.type,offer.value);
      setMockRecords(previous=>({...previous,abandonedCarts:previous.abandonedCarts.map(record=>String(record.email)===String(cart.email)?{...record,...cart,offeredDiscount:formattedOffer,offerType:offer.type,offerValue:offer.value,offerDiscountAmount:offer.discountAmount,offerFinalTotal:offer.finalTotal,offerSentAt:`${new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short"})} · ${new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"})} IST`,status:"Offer sent"}:record)}));
      audit("Marketing","Cart offer recorded",String(cart.customer),String(cart.id||cart.email),"Discount offer prepared in the prototype; no external notification was sent.",{status:cart.status||"Not sent"},{cartTotal:cart.value,discount:formattedOffer,discountAmount:offer.discountAmount,finalTotal:offer.finalTotal},"Simulated");
      setSelected(null);setCartTab("Offered");
      notify(`Prototype notification prepared for ${String(cart.email)} with ${formattedOffer}. No real notification was sent.`);
    }}/>;
    if (selected && page==="order-queue") return <DetailView item={selected} page={page} orders={orders} onOpenOrder={(order)=>{navigate("order-queue");setSelected(order);}} onFulfill={markB2bRequestFulfilled} onBack={()=>setSelected(null)} onNotify={notify} onShipment={makeShipment} onAddTracking={()=>setShipmentDialog({orderId:String(selected.id),courier:String(selected.courier||"DTDC"),trackingNumber:String(selected.trackingNumber||""),error:""})} onMarkShipped={markOrderShipped} onCancel={()=>cancelOrder(selected)} onStatus={(status)=>{updateOrder(String(selected.id),status);notify(`Order ${selected.id} marked ${status.toLowerCase()}.`);}} onCustomer={()=>openCustomerAccount(String(selected.customer),selected)} onNavigate={navigate} products={products}/>;
    if (selected && page==="replacements") return <ReplacementDetailView item={selected} originalOrder={orders.find(order=>String(order.id)===String(selected.order||selected.original))} products={products} onBack={()=>setSelected(null)} onApprove={()=>approveReplacement(selected)} onReject={()=>rejectReplacement(selected)} onViewOrder={()=>{const linked=orders.find(order=>String(order.id)===String(selected.linkedOrderId));if(linked){navigate("order-queue");setSelected(linked);}else notify("The linked replacement order is not available.");}}/>;
    if(selected&&page==="tickets")return <SupportTicketDetail ticket={selected} customer={customers.find(customer=>String(customer.name)===String(selected.customer))} order={orders.find(order=>String(order.id)===String(selected.order))} onBack={()=>setSelected(null)} onResolve={resolveTicket}/>;
    if (selected && ["customers","bulk-quotes","products","stock-levels"].includes(page)) return <DetailView item={selected} page={page} orders={orders} onOpenOrder={(order)=>{navigate("order-queue");setSelected(order);}} onFulfill={markB2bRequestFulfilled} onBack={()=>setSelected(null)} onNotify={notify} onShipment={makeShipment} onAddTracking={()=>setShipmentDialog({orderId:String(selected.id),courier:String(selected.courier||"DTDC"),trackingNumber:String(selected.trackingNumber||""),error:""})} onMarkShipped={markOrderShipped} onCancel={()=>cancelOrder(selected)} onStatus={(status)=>{updateOrder(String(selected.id),status);notify(`Order ${selected.id} marked ${status.toLowerCase()}.`);}} onCustomer={()=>openCustomerAccount(String(selected.customer),selected)} onNavigate={navigate} products={products}/>;
    if (page==="overview") {
      const todayFirstCustomers=new Set(demoSalesOrders.filter((order)=>order.date===demoDate&&!demoSalesOrders.some((prior)=>prior.customer===order.customer&&prior.date<demoDate)).map((order)=>order.customer)).size;
      const categoryTotals=new Map<string,number>();
      demoCapturedTransactions.filter((transaction)=>transaction.date>=dashboardRange.start&&transaction.date<=dashboardRange.end).forEach((transaction)=>transaction.lines.forEach(([sku,quantity])=>{
        const product=saleProduct(String(sku));if(product)categoryTotals.set(String(product.category),(categoryTotals.get(String(product.category))||0)+Number(product.price)*Number(quantity));
      }));
      const statusTotals=orderStatuses.map((status)=>({label:status,value:demoSalesOrders.filter((order)=>order.date>=dashboardRange.start&&order.date<=dashboardRange.end&&order.status===status).length}));
      const categoryEntries=[...categoryTotals].map(([label,value])=>({label,value}));
      const replacementActivity=demoReplacements.filter((item)=>item.date>=dashboardRange.start&&item.date<=dashboardRange.end);
      const replacementUnits=replacementActivity.reduce((sum,item)=>sum+item.quantity,0);
      return <>
        {overviewDateControls}
        <div className="za-kpis">{kpi("Revenue today",fmt(todayRevenue),"Captured order sales",CircleDollarSign,"sales-insights")}{kpi("Orders today",String(todayOrders.length),"Orders placed today",ShoppingCart,"order-queue")}{kpi("New customers",String(todayFirstCustomers),"First-time buyers today",Users,"customers")}{kpi("Low-stock items",String(lowStockCount),`${products.filter((product)=>Number(product.onHand)-Number(product.reserved)<=Number(product.threshold)).length} at or below threshold`,AlertTriangle,"alerts")}{kpi("Pending orders",String(pendingToday),"Awaiting fulfilment",PackageCheck,"order-queue")}</div>
        <div className="za-grid-2 za-dashboard-charts" style={{marginBottom:13}}>{chart()}{ordersChart()}</div>
        <div className="za-grid-2" style={{marginBottom:13,gridTemplateColumns:"minmax(0,1fr)"}}>
           <section className="za-card"><div className="za-card-head"><div><h2>Revenue by category</h2><small>Captured transactions</small></div><span className="za-chart-unit">INR</span></div><div className="za-card-body"><MetricDonut entries={categoryEntries} mode="currency"/></div></section>
        </div>
        <div className="za-grid-2">
          <section className="za-card"><div className="za-card-head"><div><h2>Order status breakdown</h2><small>Operational status · selected range</small></div></div><div className="za-card-body"><MetricDonut entries={statusTotals}/><p className="za-chart-footnote">Replacement activity is reported separately and is not an order status.</p></div></section>
           <section className="za-card"><div className="za-card-head"><div><h2>Pending work</h2><small>Orders requiring fulfilment attention</small></div><button className="za-link" onClick={()=>navigate("order-queue")}>Open queue <ArrowRight size={12}/></button></div><div className="za-card-body"><div className="za-status-list">{["Placed","Processing"].map((status)=>{const count=demoSalesOrders.filter((order)=>order.date===demoDate&&order.status===status).length;return <div key={status}><Status value={status}/><b>{count}</b><span>{status==="Placed"?"Awaiting confirmation":"In fulfilment"}</span></div>})}</div><div className="za-replacement-summary"><span className="za-kpi-icon"><PackageCheck size={14}/></span><span><b>Replacement activity</b><small>{replacementActivity.length} records · not counted as new sales</small></span><strong>{replacementUnits}<small>units</small></strong></div><div className="za-demo-note"><Activity size={14}/> Figures are calculated from the local demo order + transaction ledger shown above.</div></div></section>
        </div>
      </>;
    }
    if (page==="sales-insights") return <>
      <div className="za-insight-intro"><div><span className="za-insight-kicker">PRODUCT PERFORMANCE</span><h2>One product. One row. Quantities only.</h2><p>Order units and replacement activity are reported separately from the local demo order ledger.</p></div><span className="za-demo-stamp"><Activity size={13}/> DEMO DATA · NOT LIVE</span></div>
       <section className="za-card za-sales-filter-card">
        <div className="za-sales-controls">
          <label className="za-filter-input za-sales-search"><Search size={14}/><input placeholder="Search product, SKU or MPN" value={salesSearch} onChange={(e)=>{setSalesSearch(e.target.value);setSalesPage(1);}}/></label>
           <select className="za-select" aria-label="Category filter" value={salesCategory} onChange={(e)=>{setSalesCategory(e.target.value);setSalesPage(1);}}><option>All categories</option>{[...new Set(salesProductCatalog.map((item)=>String(item.category)))].map((value)=><option key={value}>{value}</option>)}</select>
           <select className="za-select" aria-label="Subcategory filter" value={salesSubcategory} onChange={(e)=>{setSalesSubcategory(e.target.value);setSalesPage(1);}}><option>All subcategories</option>{[...new Set(salesProductCatalog.map((item)=>String(item.sub)))].map((value)=><option key={value}>{value}</option>)}</select>
           <select className="za-select" aria-label="Brand filter" value={salesBrand} onChange={(e)=>{setSalesBrand(e.target.value);setSalesPage(1);}}><option>All brands</option>{[...new Set(salesProductCatalog.map((item)=>String(item.brand)))].map((value)=><option key={value}>{value}</option>)}</select>
          <div className="za-sales-date"><span>Date range</span><select className="za-select" value={salesPeriod} aria-label="Sales date range" onChange={(e)=>{setSalesPeriod(e.target.value);setSalesPage(1);}}>{["Daily","Weekly","Monthly","Custom"].map((value)=><option key={value}>{value}</option>)}</select></div>
          {salesPeriod==="Custom"&&<div className="za-sales-custom"><input aria-label="Sales start date" type="date" value={salesStart} onChange={(e)=>{setSalesStart(e.target.value);setSalesPage(1);}}/><span>to</span><input aria-label="Sales end date" type="date" value={salesEnd} onChange={(e)=>{setSalesEnd(e.target.value);setSalesPage(1);}}/></div>}
          <div className="za-columns-wrap"><button className="za-btn" onClick={()=>setSalesColumnMenu(!salesColumnMenu)}><Settings2 size={14}/> Columns</button>{salesColumnMenu&&<div className="za-columns-menu">{salesColumnDefs.map(([label,key])=><label key={key}><input type="checkbox" checked={salesColumns.includes(key)} onChange={(e)=>setSalesColumns((prev)=>e.target.checked?[...prev,key]:prev.filter((item)=>item!==key))}/>{label}</label>)}</div>}</div>
          <button className="za-btn" onClick={()=>exportSales("csv")}><Download size={14}/> CSV</button>
          <button className="za-btn" onClick={()=>exportSales("xls")}><Download size={14}/> Excel</button>
        </div>
       </section>
       <div className="za-sales-chart-grid">
         <SalesBarChart title="Top products by units sold" subtitle={`Top ${topProductRows.length} of ${filteredSalesRows.length} matching products · selected period`} unit="UNITS" data={topProductRows}/>
         <SalesBarChart title="Current stock vs units sold" subtitle="Available stock against selected-period sales · all matching products" unit="UNITS" data={stockSalesRows} grouped/>
         <SalesBarChart title="Replacement rate by product" subtitle="Replacements ÷ units sold × 100 · zero-sales products are N/A" unit="%" data={replacementRateRows}/>
         <SalesBarChart title="Units by category" subtitle="All matching categories · selected period" unit="UNITS" data={categoryUnitRows}/>
         <SalesBarChart title="Units by brand" subtitle="All matching brands · selected period" unit="UNITS" data={brandUnitRows}/>
       </div>
       <div className="za-sales-chart-note"><Activity size={14}/><span><b>Reading replacement rate:</b> products with zero units sold show N/A and are excluded from rate comparisons. Replacement counts are separate date-filtered records, not new sales.</span></div>
       <section className="za-card za-sales-table-card">
         <div className="za-table-wrap za-sales-table-wrap"><table className="za-table za-sales-table"><thead><tr>{salesColumnDefs.filter(([,key])=>salesColumns.includes(key)).map(([label,key])=><th key={key}><button className="za-sort-button" onClick={()=>{if(salesSort===key)setSalesSortDir(salesSortDir==="asc"?"desc":"asc");else{setSalesSort(key);setSalesSortDir("desc");}}}>{label}<span>{salesSort===key?(salesSortDir==="asc"?"↑":"↓"):"↕"}</span></button></th>)}</tr></thead><tbody>{visibleSalesRows.map((row)=><tr key={String(row.id)} className="click-row" onClick={()=>setSalesSelected(row)}>{salesColumnDefs.filter(([,key])=>salesColumns.includes(key)).map(([label,key])=><td key={key} data-label={label}>{key==="name"?<div className="za-item"><span className="za-thumb"><ProductGlyph name={String(row.name)}/></span><span className="za-item-copy"><b>{String(row.name)}</b><small>{String(row.sku)}</small></span></div>:key==="units"||key==="orders"?<b className="za-sales-number">{String(row[key])}</b>:<span>{String(row[key])}</span>}</td>)}</tr>)}</tbody></table></div>
         {filteredSalesRows.length===0&&<div className="za-empty"><Search size={20}/><strong>No products match these filters</strong><p>Adjust the search or clear filters to see the product list.</p><button className="za-btn" onClick={()=>{setSalesSearch("");setSalesCategory("All categories");setSalesSubcategory("All subcategories");setSalesBrand("All brands");}}>Clear filters</button></div>}
        <div className="za-sales-pager"><span>Showing {filteredSalesRows.length?(salesPage-1)*salesPageSize+1:0}–{Math.min(salesPage*salesPageSize,filteredSalesRows.length)} of {filteredSalesRows.length} products</span><label>Rows <select className="za-select" value={salesPageSize} onChange={(e)=>{setSalesPageSize(Number(e.target.value));setSalesPage(1);}}><option value={8}>8</option><option value={12}>12</option><option value={20}>20</option></select></label><div><button aria-label="Previous page" disabled={salesPage<=1} onClick={()=>setSalesPage((value)=>Math.max(1,value-1))}><ChevronLeft size={14}/></button><span>Page {salesPage} of {salesPageCount}</span><button aria-label="Next page" disabled={salesPage>=salesPageCount} onClick={()=>setSalesPage((value)=>Math.min(salesPageCount,value+1))}><ChevronRight size={14}/></button></div></div>
      </section>
       {salesSelected&&<div className="za-modal-backdrop" role="presentation" onClick={()=>setSalesSelected(null)}><section className="za-modal za-sales-detail" role="dialog" aria-modal="true" aria-labelledby="sales-detail-title" onClick={(e)=>e.stopPropagation()}><button className="za-sales-close" aria-label="Close product detail" onClick={()=>setSalesSelected(null)}><X size={16}/></button><span className="za-insight-kicker">PRODUCT DRILL-DOWN</span><h2 id="sales-detail-title">{String(salesSelected.name)}</h2><p>{String(salesSelected.brand)} · {String(salesSelected.category)} / {String(salesSelected.subcategory)}</p><div className="za-detail-list"><div><span>SKU / MPN</span><b>{String(salesSelected.sku)}</b></div><div><span>Available stock</span><b>{String(salesSelected.stock)} units</b></div><div><span>Units sold</span><b>{String(salesSelected.units)} units</b></div><div><span>Orders</span><b>{String(salesSelected.orders)} unique orders</b></div><div><span>Replacements</span><b>{String(salesSelected.replacements)} units · separate activity</b></div></div><div className="za-demo-note"><Activity size={14}/> Based on the selected date range in the local demo dataset.</div><div className="za-modal-actions"><button className="za-btn" onClick={()=>setSalesSelected(null)}>Close detail</button><button className="za-btn primary" onClick={()=>{const product=products.find((item)=>String(item.id)===String(salesSelected.id));setSalesSelected(null);if(product)beginEditProduct(product);else notify("This sample product is included only in the local sales analysis.");}}>Open catalogue record</button></div></section></div>}
    </>;
     if (page==="products") return <><div className="za-notice"><Sparkles size={14}/> Catalogue edits are reflected in storefront states. <button onClick={()=>navigate("knowledge-base")}>Open product sync <ArrowRight size={12}/></button></div>{dataTable(tableProducts,[["Product","name"],["SKU","sku"],["Category","category"],["Brand","brand"],["Price incl. GST","price"],["Stock","onHand"],["Sale status","status"]],{filterOptions:["On sale","Stopped","Draft","Out of stock","Low stock"],rowClick:true})}</>;
    if (page==="stock-levels") return dataTable(products,[["Product","name"],["SKU","sku"],["On hand","onHand"],["Reserved","reserved"],["Available","available"],["Threshold","threshold"]].map((c)=>c[1]==="available"?["Available","available"]:c) as [string,string][],{filterOptions:["Available","Low stock","Out of stock"],showActions:true,rowClick:true});
    if (page==="add-product") return <>
      <div className="za-notice"><Sparkles size={14}/> Category specifications are generated from the selected template. New or changed catalogue data can be synced to product knowledge. <button onClick={()=>navigate("knowledge-base")}>Open product sync <ArrowRight size={12}/></button></div>
       <div className={`za-grid-2 ${inventoryReadOnly?"inventory-readonly":""}`}>
         <section className="za-card">
           <div className="za-card-head"><h2>{editingProduct?"Edit product":"Product basics"}</h2><small>{inventoryReadOnly?"Catalogue fields are read-only for this role":"Required fields are validated before saving"}</small></div>
           <div className="za-card-body"><div className="za-form">
             <label className="za-field full">Product name<input readOnly={inventoryReadOnly} value={productForm.name} onChange={(e)=>setProductForm({...productForm,name:e.target.value})} placeholder="e.g. AeroForge X6 Long-range FPV Drone"/></label>
             <label className="za-field">Brand<select disabled={inventoryReadOnly} value={productForm.brand} onChange={(e)=>setProductForm({...productForm,brand:e.target.value})}>{["AeroForge","VoltEdge","TorqueLab","PulsePro","Nexus","SkyScout","Other / request brand"].map((b)=><option key={b}>{b}</option>)}</select></label>
             <label className="za-field">Model / MPN<input readOnly={inventoryReadOnly} value={productExtras.model} onChange={(e)=>setProductExtras({...productExtras,model:e.target.value})} placeholder="AF-X6-LR"/></label>
             <label className="za-field">SKU<input readOnly={inventoryReadOnly} value={productForm.sku} onChange={(e)=>setProductForm({...productForm,sku:e.target.value})} placeholder="AF-X6-LR-01"/></label>
             <label className="za-field">Category<select disabled={inventoryReadOnly} value={productForm.category} onChange={(e)=>{const category=e.target.value;setProductForm({...productForm,category});setSchemaValues({});setProductExtras((prev)=>({...prev,subCategory:"",stator:category==="Drones"?"5":category==="Motors"?"2207":prev.stator}));}}>{catalogCategories.map(category=><option key={category.id} value={category.name}>{category.name}</option>)}</select></label>
             <label className="za-field">Sub-category<select disabled={inventoryReadOnly} value={selectedSchemaSubcategory?.name||""} onChange={(e)=>setProductExtras({...productExtras,subCategory:e.target.value})}><option value="">Category only</option>{selectedSchemaCategory?.subcategories.map(subcategory=><option key={subcategory.id} value={subcategory.name}>{subcategory.name}</option>)}</select></label>
             {!inventoryReadOnly&&<button type="button" className="za-link" onClick={()=>navigate("categories")}>Manage categories, fields & units <ArrowRight size={12}/></button>}
             <label className="za-field">Use case<input readOnly={inventoryReadOnly} value={productExtras.useCase} onChange={(e)=>setProductExtras({...productExtras,useCase:e.target.value})} placeholder="FPV freestyle, long-range"/></label>
             <label className={`za-field full ${inventoryReadOnly?"readonly-field":""}`}>Customer-facing description<textarea required={!inventoryReadOnly} readOnly={inventoryReadOnly} value={productForm.description} onChange={(e)=>setProductForm({...productForm,description:e.target.value})} placeholder="Describe what this product does, who it suits, and what a customer should know before buying."/></label>
           </div></div>
         </section>
         <section className="za-card">
           <div className="za-card-head"><h2>Price, tax & stock</h2><small>Enter pre-tax base price · INR</small></div>
           <div className="za-card-body">
             <div className="za-form">
               <label className={`za-field ${inventoryReadOnly?"readonly-field":""}`}>Base price · INR<input disabled={inventoryReadOnly} type="number" min="0.01" step="0.01" value={productForm.price} onChange={(e)=>setProductForm({...productForm,price:e.target.value})} placeholder="18990"/></label>
               <label className={`za-field ${inventoryReadOnly?"readonly-field":""}`}>GST slab · %<select required={!inventoryReadOnly} disabled={inventoryReadOnly} value={["0","0.25","1.5","3","5","6","12","18","28"].includes(productExtras.gst)?productExtras.gst:"custom"} onChange={event=>{if(event.target.value!=="custom")setProductExtras(previous=>({...previous,gst:event.target.value}));}}>{[["0","Nil rate"],["0.25","0.25%"],["1.5","1.5%"],["3","3%"],["5","5%"],["6","6%"],["12","12%"],["18","18%"],["28","28%"]].map(([rate,label])=><option key={rate} value={rate}>{label}</option>)}<option value="custom">Custom rate</option></select></label>
               {!["0","0.25","1.5","3","5","6","12","18","28"].includes(productExtras.gst)&&<label className={`za-field ${inventoryReadOnly?"readonly-field":""}`}>Custom GST rate · %<input required={!inventoryReadOnly} disabled={inventoryReadOnly} type="number" min="0" max="100" step="0.01" value={productExtras.gst} onChange={(e)=>setProductExtras((prev)=>({...prev,gst:e.target.value}))}/></label>}
               <label className={`za-field ${inventoryReadOnly?"readonly-field":""}`}>HSN code<input disabled={inventoryReadOnly} value={productExtras.hsn} onChange={(e)=>setProductExtras((prev)=>({...prev,hsn:e.target.value}))} placeholder="Verify HSN for this product"/></label>
               <label className="za-field inventory-editable">Opening stock<input type="number" min="0" value={productForm.stock} onChange={(e)=>setProductForm({...productForm,stock:e.target.value})} placeholder="0"/></label>
               <label className="za-field inventory-editable">Low-stock threshold<input type="number" min="0" value={productForm.threshold} onChange={(e)=>setProductForm({...productForm,threshold:e.target.value})}/></label>
             </div>
             <div className="za-gst-summary" aria-live="polite">
               <div className="za-gst-summary-head"><span><b>Live GST breakdown</b><small>Calculated from the base price above</small></span><span className="za-gst-rate-pill">GST {taxRate}%</span></div>
               <div className="za-gst-lines">
                 <div className="za-gst-line"><span>Base price · before tax</span><b>{taxMoney(taxBase)}</b></div>
                 <div className="za-gst-line"><span>Total GST · {taxRate}%</span><b>{taxMoney(gstAmount)}</b></div>
                 <div className="za-gst-line is-total"><span>Customer price · incl. GST</span><b>{taxMoney(customerPrice)}</b></div>
               </div>
               <div className="za-gst-regional">
                 <div className="za-gst-region"><small>Intra-state supply</small><span>CGST · {taxRate/2}% <b>{taxMoney(gstAmount/2)}</b></span><span>SGST · {taxRate/2}% <b>{taxMoney(gstAmount/2)}</b></span></div>
                 <div className="za-gst-region"><small>Inter-state alternative</small><span>IGST · {taxRate}% <b>{taxMoney(gstAmount)}</b></span></div>
               </div>
               <div className="za-form" style={{marginTop:12}}>
                 <label className="za-field">CGST · %<input disabled value={(taxRate/2).toString()} readOnly/></label>
                 <label className="za-field">SGST · %<input disabled value={(taxRate/2).toString()} readOnly/></label>
                 <label className="za-field">IGST · %<input disabled value={taxRate.toString()} readOnly/></label>
               </div>
               <small className="za-gst-note">For illustration, CGST + SGST or IGST applies according to the supply location. Confirm the applicable HSN and rate before invoicing.</small>
             </div>
             <p style={{fontSize:9,color:"#817a8d"}}>Drafts are not for sale. Stopping a sale unpublishes without deleting. Each distinct spec or price needs its own SKU.</p>
           </div>
         </section>
       </div>
      <section className="za-card za-product-extra" style={{marginTop:13}}><div className="za-card-head"><div><h2>Images, merchandising & fulfilment</h2><small>{inventoryReadOnly?"Inventory Manager · catalogue fields are read-only":"Changes save with the product record"}</small></div>{!inventoryReadOnly&&<button className="za-btn" disabled={productImages.length>=5} onClick={()=>setProductImages((prev)=>[...prev,""])}><Plus size={12}/> Add image</button>}</div><div className="za-card-body">
        <div className="za-extra-grid">
          <div className="za-extra-block"><b>Product images · {productImages.length}/5</b><small>First image is the storefront hero. Paste an image URL and reorder with the controls.</small>{productImages.map((image,index)=><div className="za-image-row" key={index}><span className="za-thumb">{validProductImage(image)?<img src={image} alt={`Product thumbnail ${index+1}`} style={{width:"100%",height:"100%",objectFit:"contain"}}/>:<Box size={15}/>}</span><label className="za-field" style={{flex:1,minWidth:120}}>Image {index+1}{index===0?" · Hero":""}<input disabled={inventoryReadOnly} aria-label={`Product image ${index+1} URL`} value={image} placeholder="https://… or /images/…" onChange={event=>setProductImages(previous=>previous.map((value,i)=>i===index?event.target.value:value))}/></label>{!inventoryReadOnly&&<><button className="za-mini" disabled={index===0} onClick={()=>setProductImages((prev)=>{const next=[...prev];[next[index-1],next[index]]=[next[index],next[index-1]];return next;})}>Move up</button><button className="za-mini" disabled={index===productImages.length-1} onClick={()=>setProductImages((prev)=>{const next=[...prev];[next[index+1],next[index]]=[next[index],next[index+1]];return next;})}>Move down</button><button className="za-mini" disabled={productImages.length<=1} aria-label={`Remove image ${index+1}`} onClick={()=>setProductImages((prev)=>prev.filter((_,i)=>i!==index))}>Remove</button></>}</div>)}</div>
          <div className="za-extra-block"><b>Category specifications · {productForm.category}{selectedSchemaSubcategory?` / ${selectedSchemaSubcategory.name}`:""} template</b><small>Connected to Categories & sub-categories. Parent fields and sub-category extensions appear automatically.</small><div className="za-form">{effectiveSchemaFields.map(field=><label className={`za-field ${inventoryReadOnly?"readonly-field":""}`} key={field.id}>{field.label}{field.unit?` · ${field.unit}`:""}<small>{field.inherited?"Inherited category field":selectedSchemaSubcategory?"Sub-category field":"Category field"}{field.filterable?` · Filter: ${field.key} / ${field.unit||"unitless"}`:""}</small><input disabled={inventoryReadOnly} value={fieldValue(field.key)} onChange={(e)=>setSchemaValues(prev=>({...prev,[field.key]:e.target.value}))}/></label>)}</div>{!effectiveSchemaFields.length&&<p>No fields are configured for this category yet.</p>}</div>
          <div className="za-extra-block">
            <b>Related products</b><small>Search by SKU and product name, then narrow the list by category and subcategory.</small>
            <div className="za-form">
              <label className="za-field">SKU search<input disabled={inventoryReadOnly} value={relatedSkuSearch} onChange={event=>{setRelatedSkuSearch(event.target.value);setRelatedPage(1);}} placeholder="e.g. AF-X5-01"/></label>
              <label className="za-field">Product name search<input disabled={inventoryReadOnly} value={relatedTextSearch} onChange={event=>{setRelatedTextSearch(event.target.value);setRelatedPage(1);}} placeholder="Search product names"/></label>
              <label className="za-field">Category<select disabled={inventoryReadOnly} value={relatedCategoryFilter} onChange={event=>{setRelatedCategoryFilter(event.target.value);setRelatedSubcategoryFilter("All subcategories");setRelatedPage(1);}}>{relatedCategories.map(category=><option key={category}>{category}</option>)}</select></label>
              <label className="za-field">Subcategory<select disabled={inventoryReadOnly} value={relatedSubcategoryFilter} onChange={event=>{setRelatedSubcategoryFilter(event.target.value);setRelatedPage(1);}}>{relatedSubcategories.map(subcategory=><option key={subcategory}>{subcategory}</option>)}</select></label>
            </div>
            {!inventoryReadOnly&&<div className="za-inline"><button type="button" className="za-link" onClick={()=>setRelatedProducts(relatedCandidates.map(product=>String(product.id)))}>Select filtered · {relatedCandidates.length}</button><button type="button" className="za-link" onClick={()=>setRelatedProducts([])}>Clear selection</button></div>}
            <div className="za-related-list-navigation">
              <span aria-live="polite">Showing {relatedVisibleStart}–{relatedVisibleEnd} of {relatedCandidates.length} matches</span>
              <div>
                <button type="button" aria-label="Previous related products" title="Previous products" disabled={relatedPage<=1} onClick={()=>setRelatedPage(page=>Math.max(1,page-1))}><ChevronLeft size={13}/></button>
                <span>Page {Math.min(relatedPage,relatedPageCount)} of {relatedPageCount}</span>
                <button type="button" aria-label="Next related products" title="Next products" disabled={relatedPage>=relatedPageCount} onClick={()=>setRelatedPage(page=>Math.min(relatedPageCount,page+1))}><ChevronRight size={13}/></button>
              </div>
            </div>
            <div className="za-related-product-list" aria-label="Scrollable related product results">{visibleRelatedProducts.map(product=><label className="za-check-row" key={String(product.id)}><input type="checkbox" disabled={inventoryReadOnly} checked={relatedProducts.includes(String(product.id))} onChange={()=>setRelatedProducts(previous=>previous.includes(String(product.id))?previous.filter(id=>id!==String(product.id)):[...previous,String(product.id)])}/><span><b>{String(product.name)}</b><small>SKU {String(product.sku)} · {String(product.category)} / {String(product.sub||"Category only")}</small></span></label>)}</div>
            {!relatedCandidates.length&&<p className="za-subtle">No products match these related-product filters.</p>}
            <small className="za-subtle">{relatedProducts.length} related product{relatedProducts.length===1?"":"s"} selected</small>
          </div>
          <div className="za-extra-block"><b>Storefront merchandising</b><label className="za-check-row"><input type="checkbox" disabled={inventoryReadOnly} checked={bestSeller} onChange={(e)=>setBestSeller(e.target.checked)}/> Best Seller badge <small>Only one product may hold this badge.</small></label><label className="za-check-row"><input type="checkbox" disabled={inventoryReadOnly} checked={preOrder} onChange={(e)=>setPreOrder(e.target.checked)}/> Available for pre-order</label>{preOrder&&<label className={`za-field ${inventoryReadOnly?"readonly-field":""}`}>Expected availability date<input type="date" disabled={inventoryReadOnly} value={productExtras.expected} onChange={(e)=>setProductExtras((prev)=>({...prev,expected:e.target.value}))}/></label>}{productForm.category==="Drones"&&<label className={`za-field ${inventoryReadOnly?"readonly-field":""}`}>DGCA note<textarea disabled={inventoryReadOnly} value={productExtras.dgca} onChange={(e)=>setProductExtras((prev)=>({...prev,dgca:e.target.value}))} placeholder="Add required category-specific guidance"/></label>}</div>
          <div className="za-extra-block"><b>B2B bulk pricing tiers</b><small>Discount percentage for eligible quantity breaks.</small><div className="za-form"><label className={`za-field ${inventoryReadOnly?"readonly-field":""}`}>10+ units · % off<input disabled={inventoryReadOnly} type="number" value={productExtras.tier10} onChange={(e)=>setProductExtras((prev)=>({...prev,tier10:e.target.value}))}/></label><label className={`za-field ${inventoryReadOnly?"readonly-field":""}`}>50+ units · % off<input disabled={inventoryReadOnly} type="number" value={productExtras.tier50} onChange={(e)=>setProductExtras((prev)=>({...prev,tier50:e.target.value}))}/></label></div></div>
        </div>
      </div></section>
      <section className="za-card za-customer-copy-editor">
        <div className="za-card-head"><div><h2>Customer-facing product information</h2><small>Shown on the catalogue detail page</small></div></div>
        <div className="za-card-body za-form">
          {customerProductFields.filter(field=>field.key!=="replacement").map(field=><label className="za-field" key={field.key}>{field.label}<small>{field.hint}</small><textarea disabled={inventoryReadOnly} value={productExtras[field.key]} onChange={event=>setProductExtras(previous=>({...previous,[field.key]:event.target.value}))}/></label>)}
          <label className="za-field">Replacement request window · days<small>Set the allowed number of days after delivery.</small><input disabled={inventoryReadOnly} type="number" min="0" max="365" step="1" value={productExtras.replacementDays} onChange={event=>setProductExtras(previous=>({...previous,replacementDays:event.target.value}))} placeholder="Not configured"/></label>
          <label className="za-field">Replacement support details<small>Customer-facing request and eligibility guidance.</small><textarea disabled={inventoryReadOnly} value={productExtras.replacement} onChange={event=>setProductExtras(previous=>({...previous,replacement:event.target.value}))}/></label>
        </div>
      </section>
      <section className="za-card za-product-save-bar" aria-label="Save product">
        <div className="za-card-body">
          {formError&&<p role="alert" className="za-product-form-error">{formError}</p>}
          <div><b>{editingProduct?"Finish editing this product":"Create this product"}</b><small>Drafts are not for sale. Choose whether to save as a draft or start the sale after review.</small></div>
          <div className="za-product-save-actions">
            {inventoryReadOnly?<button className="za-btn primary" disabled={!editingProduct} onClick={()=>addProduct(false)}>Save stock & threshold</button>:<><button className="za-btn" onClick={()=>addProduct(false)}>Save as draft</button><button className="za-btn primary" onClick={()=>addProduct(true)}>Save & start sale</button></>}
          </div>
        </div>
      </section>
    </>;
    if (page==="bulk-upload") return <div className="za-grid-2"><section className="za-card"><div className="za-card-head"><h2>1 · Catalogue file</h2><small>CSV or Excel</small></div><div className="za-card-body"><div className="za-empty"><FileText size={28}/><strong>Choose a catalogue file</strong><p>Upload product fields, pricing and stock. Every imported item is created as Not for sale.</p><button className="za-btn primary" onClick={()=>notify("Sample CSV selected · validation passed for 18 rows.")}>Choose CSV / Excel</button><div style={{marginTop:10}}><button className="za-link" onClick={()=>notify("CSV template downloaded.")}>Download template</button></div></div></div></section><section className="za-card"><div className="za-card-head"><h2>2 · Product images</h2><small>Optional ZIP archive</small></div><div className="za-card-body"><div className="za-empty"><Box size={28}/><strong>Match images to SKU filenames</strong><p>Use names such as AF-X5-01-1.jpg. Unmatched images are reported after validation.</p><button className="za-btn" onClick={()=>notify("Image ZIP selected · 2 unmatched images reported.")}>Choose image ZIP</button></div></div></section><section className="za-card" style={{gridColumn:"1/-1"}}><div className="za-card-head"><h2>Validation report</h2><span className="za-pill warning">Ready to import · 18 rows</span></div><DataTable rows={[{row:"Row 2",sku:"AF-X6-01",result:"Ready",note:"All required fields present"},{row:"Row 6",sku:"VE-4S-1800",result:"Warning",note:"Image not matched"},{row:"Row 9",sku:"TL-2207",result:"Error",note:"Price is required"}]} columns={[["CSV row","row"],["SKU","sku"],["Result","result"],["Details","note"]]} /><div className="za-card-body"><button className="za-btn primary" onClick={()=>{notify("17 products imported as drafts. One invalid row skipped.");navigate("products");}}>Import 17 valid rows as drafts</button></div></section></div>;
    if (page==="incoming-stock") return dataTable(incoming,[["Purchase order","id"],["Product","product"],["SKU","sku"],["Purpose","orderType"],["Quantity","quantity"],["Expected","expected"],["Status","status"]],{showActions:true,rowClick:true});
    if (page==="alerts") {
      const statusTabs=["Action needed","Incoming order created","Fulfilled"];
      const rows=allStockAlerts.filter(alert=>alert.status===alertStatusTab);
      return <section className="za-card">
        <div className="za-tabs" aria-label="Low-stock alert status">{statusTabs.map(status=><button key={status} className={`za-tab ${alertStatusTab===status?"active":""}`} onClick={()=>setAlertStatusTab(status)}>{status}<span className={`za-pill ${status==="Action needed"?"warning":status==="Fulfilled"?"success":"violet"}`} style={{marginLeft:6}}>{allStockAlerts.filter(alert=>alert.status===status).length}</span></button>)}</div>
        {rows.length?<div className="za-table-wrap"><table className="za-table"><thead><tr><th>Product</th><th>SKU</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Threshold</th><th>Status</th><th>Incoming order</th><th>Actions</th></tr></thead><tbody>{rows.map(row=><tr key={String(row.id)}><td data-label="Product">{renderCell(row,"name",0)}</td><td data-label="SKU">{String(row.sku)}</td><td data-label="On hand">{Number(row.onHand)||0}</td><td data-label="Reserved">{Number(row.reserved)||0}</td><td data-label="Available">{Math.max(0,Number(row.onHand||0)-Number(row.reserved||0))}</td><td data-label="Threshold">{Number(row.threshold)||0}</td><td data-label="Status"><Status value={String(row.status)}/></td><td data-label="Incoming order">{String(row.incomingOrder||"—")}</td><td data-label="Actions">{actionCell(row)}</td></tr>)}</tbody></table></div>:<div className="za-empty"><PackageCheck size={23}/><strong>No alerts in this status</strong><p>{alertStatusTab==="Action needed"?"All low-stock items have an incoming order.":"Low-stock alerts will move here automatically as orders progress."}</p></div>}
        <div className="za-card-body"><small className="za-subtle">Low-stock status moves from action needed to incoming order created, then fulfilled when the linked purchase is received.</small></div>
      </section>;
    }
    if (page==="demand") {
      const recentSales=demoSalesOrders.filter(order=>order.date>="2026-10-28"&&order.date<=demoDate&&isSaleOrder(order));
      const rows:Row[]=products.map(product=>{
        const salesCount=recentSales.reduce((total,order)=>total+order.lines.filter(([sku])=>sku===product.sku).reduce((sum,[,quantity])=>sum+Number(quantity),0),0);
        const wishlistCount=demoWishlistCounts[String(product.sku)]||0;
        const preorderCount=demoPreorderCounts[String(product.sku)]||0;
        const incomingQuantity=incoming.filter(order=>order.sku===product.sku&&!["Fulfilled","Received"].includes(String(order.status))).reduce((sum,order)=>sum+Number(order.quantity||0),0);
        return {...product,salesCount,wishlistCount,preorderCount,incomingQuantity,available:Math.max(0,Number(product.onHand||0)-Number(product.reserved||0))};
      });
      const demandSection=(title:string,description:string,signal:"salesCount"|"wishlistCount"|"preorderCount",column:string)=>{
        const eligible=signal==="preorderCount"?rows.filter(product=>isEligiblePreSaleProduct(product)&&Number(product[signal])>0):rows.filter(product=>Number(product[signal])>0);
        const ranked=eligible.sort((a,b)=>Number(b[signal])-Number(a[signal])).slice(0,10);
        const columns:[string,string][]=[["Product","name"],["SKU","sku"],[column,signal]];
        if(signal!=="preorderCount")columns.push(["Stock","available"]);
        columns.push(["Incoming","incomingQuantity"]);
        return <section className="za-card" key={title}><div className="za-card-head"><div><h2>{title}</h2><small>{description} · top {Math.min(10,ranked.length)} products</small></div><span className="za-pill violet">{ranked.length}</span></div>
          {ranked.length?<div className="za-table-wrap"><table className="za-table"><thead><tr>{columns.map(([label])=><th key={label}>{label}</th>)}</tr></thead><tbody>{ranked.map(product=><tr key={String(product.sku)}>{columns.map(([label,key])=><td data-label={label} key={key}>{key==="name"?renderCell(product,key,0):key==="available"?`${Math.max(0,Number(product.onHand||0)-Number(product.reserved||0))} units`:key==="incomingQuantity"?`${Number(product.incomingQuantity)||0} units`:String(product[key]??"—")}</td>)}</tr>)}</tbody></table></div>:<div className="za-empty"><Search size={20}/><strong>No demand signals</strong><p>Products with recorded demand will appear here.</p></div>}
        </section>;
      };
      return <div className="za-demand-sections">
        <div className="za-notice">Sample demand signals are separated by type. Pre-sale ranks only products enabled for pre-orders with an open incoming order; Nexus 45A is the identified pre-sale sample.</div>
        {demandSection("Highest sales velocity","Units sold · 7-day window","salesCount","Sales count")}
        {demandSection("Most wishlisted","Customer wishlist count","wishlistCount","Wishlisted")}
        {demandSection("Pre-sale orders","Customer pre-order count","preorderCount","Pre-order count")}
      </div>;
    }
      if (page==="order-queue") return <section className="za-card za-status-queue">
        <div className="za-tabs" aria-label="Order status tabs">{orderQueueStatuses.map(status=><button key={status} className={`za-tab ${orderStatusTab===status?"active":""}`} aria-pressed={orderStatusTab===status} onClick={()=>{setOrderStatusTab(status);setTableFilter("All");}}>{status}<span className={`za-pill ${status==="Cancelled"?"danger":status==="Delivered"?"success":"violet"}`} style={{marginLeft:6}}>{status==="All orders"?orders.length:orders.filter(order=>String(order.status)===status).length}</span></button>)}</div>
        {dataTable(orders.filter(order=>orderStatusTab==="All orders"||String(order.status)===orderStatusTab),[["Order","id"],["Customer","customer"],["Date","date"],["Total","total"],["Status","status"],["Payment","payment"],["Type","tag"],["Tracking","tracking"]],{showActions:true,rowClick:true})}
      </section>;
     if (page==="replacements") return <>{dataTable(replacementRows,[["Request","id"],["Order","order"],["Customer","customer"],["Product","product"],["Quantity","quantity"],["Reason","reason"],["Status","status"]],{showActions:true,rowClick:true})}</>;
     if (page==="customers") return dataTable(customers,[["Customer","name"],["Email","email"],["Orders","orders"],["Lifetime value","value"],["Buyer type","type"],["GSTIN","gstin"],["Last active","last"]],{filterOptions:["B2C","Business Buyer"],rowClick:true,showActions:true});
     if (page==="b2b-orders") return dataTable(orders.filter(order=>String(order.tag)==="Business Buyer"),[["Order","id"],["Customer","customer"],["Date","date"],["Total","total"],["Status","status"],["Payment","payment"],["Tracking","tracking"]],{rowClick:true,onRow:(order)=>{navigate("order-queue");setSelected(order);}});
     if (page==="bulk-quotes") {
       const requests=mockRecords.quotes.filter(request=>String(request.status)===(b2bRequestTab==="New"?"New":"Fulfilled"));
       return <section className="za-card za-b2b-requests">
         <div className="za-tabs" aria-label="B2B request status">{["New","Fulfilled"].map(status=><button key={status} className={`za-tab ${b2bRequestTab===status?"active":""}`} aria-pressed={b2bRequestTab===status} onClick={()=>setB2bRequestTab(status)}>{status==="New"?"New requests":status}<span className={`za-pill ${status==="Fulfilled"?"success":"violet"}`} style={{marginLeft:6}}>{mockRecords.quotes.filter(request=>String(request.status)===status).length}</span></button>)}</div>
         {dataTable(requests,[["Reference","id"],["Company","company"],["Contact","contact"],["Email","email"],["Product","product"],["Qty","quantity"],["Required by","timeline"],["Status","status"]],{rowClick:true})}
       </section>;
     }
    if (page==="categories") return <CategoryManagement embedded onNavigate={navigate} onAudit={(action,entity,reference,before,after)=>audit("Catalogue",action,entity,reference,"Category schema or field changes saved.",before,after)}/>;
    if (page==="brands") return dataTable(mockRecords.brands,[["Brand","name"],["Products","products"],["Store status","status"]],{showActions:true});
     if (page==="deals") return dataTable(mockRecords.deals,[["Deal","name"],["SKU","sku"],["Product","product"],["Discount","discount"],["Validity","valid"],["Status","status"]],{showActions:true});
    if (page==="coupons") return <>{dataTable(mockRecords.coupons,[["Code","code"],["Discount","discount"],["Minimum order","minimum"],["Expiry","expiry"],["Usage","usage"],["Status","status"]],{showActions:true})}<div className="za-notice" style={{marginTop:12}}><TicketPercent size={14}/> Storefront coupon state updates immediately from this local catalogue. <b>{mockRecords.coupons[0]?.status}</b></div></>;
    if (page==="abandoned-carts") {
      const carts:Row[]=mockRecords.abandonedCarts.map((cart,index)=>{
        const details=abandonedCartDetails[String(cart.email)]||{};
        return {...cart,...details,id:String(cart.id||details.id||`AC-${index+1}`)};
      });
      const parseCartBound=(value:string):number|null=>{
        if(value.trim()==="")return null;
        if(!/^(?:\d+\.?\d*|\.\d+)$/.test(value.trim()))return Number.NaN;
        const parsed=Number(value);
        return Number.isFinite(parsed)&&parsed>=0?parsed:Number.NaN;
      };
      const minCartValue=parseCartBound(cartMinValue);
      const maxCartValue=parseCartBound(cartMaxValue);
      const cartRangeError=Number.isNaN(minCartValue)||Number.isNaN(maxCartValue)
        ?"Enter a valid amount of ₹0 or more; leave a bound blank to skip it."
        :minCartValue!==null&&maxCartValue!==null&&minCartValue>maxCartValue
          ?"Minimum cart value must not exceed maximum.":"";
      const visibleCarts=carts.filter(cart=>{
        const originalValue=Number(cart.value);
        const matchesTab=Boolean(cart.offeredDiscount)===(cartTab==="Offered");
        const matchesSearch=Object.values(cart).join(" ").toLowerCase().includes(query.trim().toLowerCase());
        const matchesRange=!cartRangeError&&Number.isFinite(originalValue)&&originalValue>=0
          &&(minCartValue===null||originalValue>=minCartValue)&&(maxCartValue===null||originalValue<=maxCartValue);
        return matchesTab&&matchesSearch&&matchesRange;
      });
      const activeCartCount=carts.filter(cart=>Boolean(cart.offeredDiscount)===(cartTab==="Offered")).length;
      const clearCartFilters=()=>{setQuery("");setCartMinValue("");setCartMaxValue("");};
      return <section className="za-card za-cart-queue">
        <div className="za-tabs" aria-label="Cart recovery tabs">{(["Abandoned","Offered"] as const).map(status=><button key={status} className={`za-tab ${cartTab===status?"active":""}`} aria-pressed={cartTab===status} onClick={()=>setCartTab(status)}>{status==="Abandoned"?"Abandoned carts":"Offered carts"}<span className={`za-pill ${status==="Offered"?"success":"warning"}`} style={{marginLeft:6}}>{carts.filter(cart=>Boolean(cart.offeredDiscount)===(status==="Offered")).length}</span></button>)}</div>
        <div className="za-cart-filter-tools">
          <label className="za-filter-input"><Search size={13}/><input placeholder="Search carts or customers" value={query} onChange={event=>setQuery(event.target.value)}/></label>
          <div className="za-cart-value-filters" aria-label="Filter by original cart value">
            <span className="za-cart-filter-label">Original cart value</span>
            <label><span>Min ₹</span><input type="number" inputMode="decimal" min="0" step="any" aria-label="Minimum original cart value in rupees" placeholder="No minimum" value={cartMinValue} onChange={event=>setCartMinValue(event.target.value)}/></label>
            <span className="za-cart-range-dash">to</span>
            <label><span>Max ₹</span><input type="number" inputMode="decimal" min="0" step="any" aria-label="Maximum original cart value in rupees" placeholder="No maximum" value={cartMaxValue} onChange={event=>setCartMaxValue(event.target.value)}/></label>
          </div>
          <button className="za-btn za-clear-cart-filters" onClick={clearCartFilters} disabled={!query&&!cartMinValue&&!cartMaxValue}>Clear filters</button>
        </div>
        <div className="za-cart-filter-summary" role="status"><span>{cartRangeError?<b className="za-cart-filter-error">{cartRangeError}</b>:<>Showing <b>{visibleCarts.length}</b> of <b>{activeCartCount}</b> {cartTab.toLowerCase()} carts</>}</span><small>Bounds apply inclusively to the original cart value before any offer.</small></div>
        {visibleCarts.length?<div className="za-table-wrap"><table className="za-table"><thead><tr><th>Cart</th><th>Customer</th><th>Items</th><th>Cart total</th>{cartTab==="Offered"?<><th>Offer</th><th>Discount</th><th>After offer</th></>:<th>Last active</th>}</tr></thead><tbody>{visibleCarts.map(cart=><tr key={String(cart.id)} className="click-row" tabIndex={0} onClick={()=>setSelected(cart)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setSelected(cart);}}}><td data-label="Cart"><button className="za-link" onClick={event=>{event.stopPropagation();setSelected(cart);}}>{String(cart.id)}</button></td><td data-label="Customer"><div className="za-item"><span className="za-thumb"><ShoppingCart size={15}/></span><span className="za-item-copy"><b>{String(cart.customer)}</b><small>{String(cart.email)}</small></span></div></td><td data-label="Items">{String(cart.products||"Cart details available")}</td><td data-label="Cart total"><b>{formatInr(Number(cart.value)||0)}</b></td>{cartTab==="Offered"?<><td data-label="Offer"><span className="za-pill success">{String(cart.offeredDiscount)}</span></td><td data-label="Discount"><b>{formatInr(Number(cart.offerDiscountAmount)||0)}</b></td><td data-label="After offer"><b>{formatInr(Number(cart.offerFinalTotal)||0)}</b></td></>:<td data-label="Last active">{String(cart.left||"Not recorded")}</td>}</tr>)}</tbody></table></div>:<div className="za-empty"><ShoppingCart size={22}/><strong>{cartRangeError?"Review the cart-value filters":query||cartMinValue||cartMaxValue?"No carts match these filters":cartTab==="Offered"?"No offers sent yet":"No abandoned carts"}</strong><p>{cartRangeError?"Correct the amount or make sure the minimum is not greater than the maximum.":query||cartMinValue||cartMaxValue?"Try a wider value range or clear filters.":cartTab==="Offered"?"Discount offers sent from cart details will appear here.":"New abandoned carts will appear here with customer and item details."}</p>{(query||cartMinValue||cartMaxValue)&&<button className="za-btn" onClick={clearCartFilters}>Clear filters</button>}</div>}
      </section>;
    }
    if (page==="offer-broadcast") return <div className="za-grid-2"><section className="za-card"><div className="za-card-head"><h2>Broadcast setup</h2><small>Customer-visible action · confirm before send</small></div><div className="za-card-body"><div className="za-form"><label className="za-field full">Offer<select value={broadcastOffer} onChange={(e)=>setBroadcastOffer(e.target.value)}>{mockRecords.deals.map((deal)=><option key={String(deal.id||deal.name)}>{deal.name} · {deal.discount}</option>)}{mockRecords.coupons.map((coupon)=><option key={String(coupon.id||coupon.code)}>{coupon.code} · {coupon.discount}</option>)}</select></label><label className="za-field full">Channels<div className="za-inline">{["Push","Email","WhatsApp"].map((channel)=><label key={channel} style={{display:"flex",gap:5,alignItems:"center"}}><input type="checkbox" checked={broadcastChannels.includes(channel)} onChange={()=>setBroadcastChannels((old)=>old.includes(channel)?old.filter((x)=>x!==channel):[...old,channel])}/>{channel}</label>)}</div></label><label className="za-field full">Validity<input type="text" value={broadcastValidity} onChange={(e)=>setBroadcastValidity(e.target.value)}/></label></div><div className="za-inline" style={{marginTop:16}}><button className="za-btn" onClick={()=>notify(`Preview refreshed for ${broadcastOffer}.`)}>Preview message</button><button className="za-btn primary" disabled={!broadcastChannels.length} onClick={()=>openModal("Send offer broadcast?",`Send ${broadcastOffer} across ${broadcastChannels.join(", ")} until ${broadcastValidity}?`,"Send broadcast",()=>{const message=`${broadcastOffer} · ${broadcastChannels.join(", ")} · ${broadcastValidity}`;setLastBroadcast(message);audit("Marketing","Offer broadcast prepared",broadcastOffer,broadcastChannels.join(", "),"Broadcast simulated; no external messages were sent.",undefined,{offer:broadcastOffer,channels:broadcastChannels,validity:broadcastValidity},"Simulated");notify("Offer broadcast sent in local prototype.");})}><Send size={13}/> Send broadcast</button></div></div></section><section className="za-card"><div className="za-card-head"><h2>Message preview</h2><span className="za-pill violet">Storefront offer</span></div><div className="za-card-body"><div className="za-notice" style={{display:"block",lineHeight:1.8}}><b>{broadcastOffer}</b><br/>A proven frame for your next build. Offer valid until {broadcastValidity}.<br/><span style={{color:"#6f5a8d"}}>Shop Zeptron → /deals/aeroforge-x5</span></div>{lastBroadcast&&<p className="za-subtle" style={{marginTop:12}}>Last sent · {lastBroadcast}</p>}</div></section></div>;
      if (page==="tickets") {
        const visibleTickets=mockRecords.tickets.filter(ticket=>ticketStatusTab==="Resolved"?String(ticket.status)==="Resolved":String(ticket.status)!=="Resolved");
        return <section className="za-card za-ticket-queue">
          <div className="za-tabs" aria-label="Ticket status tabs">{(["New","Resolved"] as const).map(status=><button key={status} className={`za-tab ${ticketStatusTab===status?"active":""}`} aria-pressed={ticketStatusTab===status} onClick={()=>{setTicketStatusTab(status);setTableFilter("All");}}>{status==="New"?"New tickets":"Resolved tickets"}<span className={`za-pill ${status==="Resolved"?"success":"warning"}`} style={{marginLeft:6}}>{mockRecords.tickets.filter(ticket=>status==="Resolved"?String(ticket.status)==="Resolved":String(ticket.status)!=="Resolved").length}</span></button>)}</div>
          {dataTable(visibleTickets,[["Ticket","id"],["Customer","customer"],["Issue","issue"],["Created","created"],["Status","status"],...(ticketStatusTab==="Resolved"?[["Resolved by","resolvedByUserId"] as [string,string]]:[]),["Order context","order"]],{rowClick:true})}
        </section>;
      }
    if (page==="knowledge-base") return <KnowledgeSync changes={getKnowledgeChanges(knowledgeProducts,indexedProducts)} indexedCount={indexedProducts.length} lastSync={lastKnowledgeSync} hasSynced={hasKnowledgeSynced}/>;
    if (page==="staff-activity") return <ReadableStaffActivity/>;
    if (page==="staff") return dataTable(mockRecords.staff,[["Staff member","name"],["Company email","email"],["Roles","roles"],["Status","status"],["Setup link","setup"]],{showActions:true,rowClick:true});
    if (page==="policy-pages") return <section className="za-card"><div className="za-tabs">{["Privacy","Return","Shipping"].map((x)=><button key={x} className={`za-tab ${tab===x?"active":""}`} onClick={()=>setTab(x)}>{x} policy</button>)}</div><div className="za-card-body"><div className="za-eyebrow">{tab.toUpperCase()} POLICY</div><label className="za-field">Policy content<textarea value={policyContent[tab]||""} onChange={(e)=>setPolicyContent((prev)=>({...prev,[tab]:e.target.value}))}/></label><div className="za-inline" style={{marginTop:12}}><button className="za-btn primary" onClick={()=>{audit("Settings","Policy saved",`${tab} policy`,tab,"Policy content saved.",undefined,{content:policyContent[tab]});notify(`${tab} policy saved. Last updated 03 Nov 2026.`);}}>Save policy</button><span className="za-subtle" style={{fontSize:9}}>Last updated · 03 Nov 2026</span></div></div></section>;
    return <section className="za-card"><div className="za-empty"><Gauge size={26}/><strong>{pageTitle}</strong><p>This operational view is ready for local prototype interactions. Choose an action above to continue.</p><button className="za-btn" onClick={()=>notify(`${pageTitle} refreshed.`)}><RefreshCw size={13}/> Refresh view</button></div></section>;
  };

  return <div className="zep-admin za-shell">
    <header className="za-topbar">
      <button className="za-toggle" aria-label={sidebarOpen?"Collapse menu":"Expand menu"} title={sidebarOpen?"Collapse menu":"Expand menu"} onClick={()=>setSidebarOpen(!sidebarOpen)}><Menu size={17}/></button>
      <div className="za-brand"><img src="/images/zeptron-logo.webp" alt="Zeptron"/><div className="za-brand-note"><b>Operations</b>Staff workspace</div></div>
      <label className="za-search"><Search size={14}/><input placeholder="Search orders, customers, product SKU" value={query} onChange={(e)=>setQuery(e.target.value)}/><span style={{fontSize:8,whiteSpace:"nowrap"}}>⌘ K</span></label>
      <div className="za-role-chips">{rolesHeld.map((role)=><span className="za-role-chip" key={role}>{role}</span>)}</div>
      <div className="za-top-actions">{roleSelect}<button className="za-top-icon" aria-label="Notifications" title="Notifications · 7 stock alerts" onClick={()=>navigate("alerts")}><Bell size={16}/><i className="za-dot"/></button><div style={{position:"relative"}}><button className="za-account" aria-label="Account menu" onClick={()=>setOpenMenu(!openMenu)}>AR</button>{openMenu&&<div className="za-modal" style={{position:"absolute",right:0,top:43,width:220,padding:8,zIndex:80}}><div style={{padding:8,fontSize:9}}><b>Ananya Rao</b><div className="za-subtle">ananya@zeptron.co</div></div><button className="za-nav-item" style={{width:"100%"}} onClick={()=>{setOpenMenu(false);setAuth("setup");setSetupExpired(false);}}>Set password screen</button>{!rolesHeld.includes("Owner/Admin")&&<button className="za-nav-item" style={{width:"100%"}} onClick={()=>{setOpenMenu(false);navigate("order-queue");}}>Preview restricted route · Orders</button>}<button className="za-nav-item" style={{width:"100%"}} onClick={()=>{setOpenMenu(false);setAuth("signin");}}>Sign out / sign in</button></div>}</div></div>
    </header>
    <div className={`za-layout ${sidebarOpen&&isTablet||sidebarOpen&&isMobile?"overlay-open":""} ${!sidebarOpen?"is-closed":""}`} style={{"--sidebar-width":`${sidebarWidth}px`} as CSSProperties}>
      <aside className="za-sidebar" aria-label="Admin navigation"><div className="za-sidebar-inner">
        <div className="za-side-head"><span>Workspace</span><button className="za-toggle" aria-label="Collapse menu" title="Collapse menu" onClick={()=>setSidebarOpen(false)}><Menu size={14}/></button></div>
        {availableGroups.map((group)=>{
          const Icon=group.icon;const active=group.pages.some((item)=>item.id===page)||(page==="knowledge-base"&&group.name==="Catalogue");
          const isOpen=active ? true : (expanded[group.name] ?? false);
          return <section className="za-nav-group" key={group.name}><button className="za-group-toggle" aria-expanded={isOpen} onClick={()=>setExpanded((prev)=>{const next={...prev,[group.name]:active?true:!isOpen};safeWrite("zep-admin:sections",JSON.stringify(next));return next;})}><span className="za-group-icon"><Icon size={15}/></span><span title={group.name}>{group.name}</span><ChevronDown size={13} className="za-group-count" style={{transform:isOpen?"rotate(180deg)":undefined}}/></button>{isOpen&&<div className="za-nav-items">{group.pages.map((item)=><button key={item.id} className={`za-nav-item ${page===item.id&&!inaccessible?"active":""}`} title={item.label} onClick={()=>navigate(item.id)}>{item.label}</button>)}</div>}</section>;
        })}
        <div className="za-side-foot"><span className="za-avatar">AR</span><span><b>Ananya Rao</b><small>{multiRole?"Prototype · multi-role":rolesHeld[0]}</small></span></div>
      </div><div className="za-resize" role="separator" aria-label="Resize sidebar" aria-orientation="vertical" tabIndex={0} title="Drag to resize · double-click to reset" onMouseDown={startResize} onTouchStart={startResize} onDoubleClick={()=>setSidebarWidth(260)} onKeyDown={(e)=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setSidebarWidth((w)=>Math.min(420,Math.max(220,w+(e.key==="ArrowRight"?12:-12))));}}}/></aside>
      <div className={`za-overlay ${sidebarOpen&&(isTablet||isMobile)?"show":""}`} onClick={()=>setSidebarOpen(false)}/>
      <main className="za-main"><div className="za-content">
        {!inaccessible&&canSee(page)&&heading}
        {inaccessible||!canSee(page)?content():content()}
        {page==="order-queue"&&Object.entries(orderNotes).map(([id,note])=><div className="za-notice" key={id} style={{marginTop:10}}>Saved internal note · {id}: {note}</div>)}
      </div></main>
    </div>
    {toast&&<div className="za-toast" role="status"><CheckCircle2 size={16}/>{toast}<button aria-label="Dismiss notification" className="za-link" onClick={()=>setToast("")}><X size={13}/></button></div>}
    {incomingPickerOpen&&<div className="za-modal-backdrop" role="presentation" onClick={()=>setIncomingPickerOpen(false)}><section className="za-modal za-incoming-picker" role="dialog" aria-modal="true" aria-labelledby="incoming-picker-title" onClick={event=>event.stopPropagation()}><div className="za-eyebrow">INVENTORY · CATALOGUE</div><h2 id="incoming-picker-title">Select a product for incoming stock</h2><p>Search by product name or SKU. The order will stay linked to the catalogue record.</p><label className="za-field">Product or SKU<input autoFocus value={incomingProductSearch} onChange={event=>setIncomingProductSearch(event.target.value)} placeholder="e.g. VoltEdge 6S or VE-6S-2200"/></label><div className="za-incoming-picker-results">{activeIncoming.map(product=><button type="button" key={String(product.id)} onClick={()=>chooseIncomingProduct(product)}><span><b>{String(product.name)}</b><small>{String(product.sku)} · {String(product.category)} · {Number(product.onHand)||0} on hand</small></span><ArrowRight size={14}/></button>)}</div>{incomingProductSearch&&!activeIncoming.length&&<div className="za-empty"><Search size={20}/><strong>No matching catalogue products</strong><p>Check the product name or SKU and try again.</p></div>}<div className="za-modal-actions"><button type="button" className="za-btn" onClick={()=>setIncomingPickerOpen(false)}>Cancel</button></div></section></div>}
    {purchaseDraft&&<div className="za-modal-backdrop" role="presentation" onClick={()=>setPurchaseDraft(null)}><section className="za-modal" role="dialog" aria-modal="true" aria-labelledby="purchase-draft-title" onClick={event=>event.stopPropagation()}><div className="za-eyebrow">LOW-STOCK · PURCHASE ORDER</div><h2 id="purchase-draft-title">Create incoming order</h2><p>{String(purchaseDraft.product.name)} · SKU {String(purchaseDraft.product.sku)}</p><form onSubmit={event=>{event.preventDefault();reviewPurchaseDraft();}}><label className="za-field">Incoming quantity<input autoFocus required type="number" min="1" step="1" value={purchaseDraft.quantity} onChange={event=>setPurchaseDraft(previous=>previous?{...previous,quantity:event.target.value,error:""}:null)}/></label><label className="za-field">Expected arrival date<input required type="date" value={purchaseDraft.expected} onChange={event=>setPurchaseDraft(previous=>previous?{...previous,expected:event.target.value,error:""}:null)}/></label>{purchaseDraft.error&&<p role="alert" className="za-product-form-error">{purchaseDraft.error}</p>}<div className="za-modal-actions"><button type="button" className="za-btn" onClick={()=>setPurchaseDraft(null)}>Cancel</button><button type="submit" className="za-btn primary">Review order <ArrowRight size={13}/></button></div></form></section></div>}
    {editorKind&&<div className="za-modal-backdrop" role="presentation" onClick={()=>{setEditorKind(null);setEditorRow(null);}}><section className="za-modal za-editor-modal" role="dialog" aria-modal="true" aria-labelledby="za-editor-title" onClick={(e)=>e.stopPropagation()}><div className="za-eyebrow">{editorRow?"EDIT RECORD":"NEW RECORD"}</div><h2 id="za-editor-title">{editorKind==="quote"?"Respond with a quote":`${editorRow?"Edit":"Add"} ${editorKind==="staff"?"staff member":editorKind==="categories"?"category":editorKind==="brands"?"brand":editorKind==="incoming"?"incoming stock":editorKind==="deals"?"deal":editorKind==="coupons"?"coupon":"specification field"}`}</h2>{editorKind==="quote"&&<p>Buyer: {String(editorRow?.company)} · {String(editorRow?.email)}. Submitting simulates sending the quote by email.</p>}<form onSubmit={(event)=>{event.preventDefault();saveEditor();}}>
      {editorKind==="deals"?<div className="za-form">
        <label className="za-field full">Deal name · choose an existing name or create one<input required list="deal-name-options" value={editorValues.name||""} placeholder="e.g. Workshop launch offer" onChange={event=>setEditorValues(previous=>({...previous,name:event.target.value}))}/><datalist id="deal-name-options">{mockRecords.deals.map(deal=><option key={String(deal.id)} value={String(deal.name)}/>)}</datalist></label>
        <label className="za-field">Product SKU · search catalogue<input required list="deal-sku-options" value={editorValues.sku||""} placeholder="Search SKU" onChange={event=>{const value=event.target.value;const match=products.find(product=>String(product.sku).toLowerCase()===value.toLowerCase());setEditorValues(previous=>({...previous,sku:value,product:match?String(match.name):""}));}}/><datalist id="deal-sku-options">{products.map(product=><option key={String(product.sku)} value={String(product.sku)}>{String(product.name)}</option>)}</datalist></label>
        <label className="za-field">Product name · search catalogue<input required list="deal-product-options" value={editorValues.product||""} placeholder="Search product name" onChange={event=>{const value=event.target.value;const match=products.find(product=>String(product.name).toLowerCase()===value.toLowerCase());setEditorValues(previous=>({...previous,product:value,sku:match?String(match.sku):""}));}}/><datalist id="deal-product-options">{products.map(product=><option key={String(product.id)} value={String(product.name)}>{String(product.sku)}</option>)}</datalist><small>Choosing either field links the matching SKU and product record.</small></label>
        <label className="za-field">Discount type<select required value={editorValues.discountType||"percentage"} onChange={event=>setEditorValues(previous=>({...previous,discountType:event.target.value}))}><option value="percentage">Percentage</option><option value="amount">Amount</option></select></label>
        <label className="za-field">Discount value<input required type="number" min="0.01" step="0.01" inputMode="decimal" value={editorValues.discountValue||""} placeholder={editorValues.discountType==="amount"?"e.g. 500":"e.g. 12"} onChange={event=>setEditorValues(previous=>({...previous,discountValue:event.target.value}))}/><small>{editorValues.discountType==="amount"?"Fixed INR discount.":"Percentage discount, up to 100%."}</small></label>
        {(editorFields.deals||[]).filter(field=>!["name","sku","product"].includes(field.key)).map(field=><label className="za-field" key={field.key}>{field.label}<input required value={editorValues[field.key]||""} placeholder={field.placeholder} onChange={event=>setEditorValues(previous=>({...previous,[field.key]:event.target.value}))}/></label>)}
      </div>:<div className="za-form">{(editorFields[editorKind]||[]).map((field)=>editorKind==="staff"&&field.key==="roles"?<fieldset className="za-field za-staff-role-group" key={field.key} aria-describedby="za-staff-roles-help"><legend>{field.label} <span aria-hidden="true">*</span></legend><div className="za-staff-role-options">{roles.map(role=>{const selectedRoles=String(editorValues.roles||"").split(",").map(value=>value.trim());return <label key={role}><input type="checkbox" checked={selectedRoles.includes(role)} onChange={event=>setEditorValues(previous=>{const selected=new Set(String(previous.roles||"").split(",").map(value=>value.trim()).filter(Boolean));if(event.target.checked)selected.add(role);else selected.delete(role);return {...previous,roles:roles.filter(option=>selected.has(option)).join(", ")};})}/><span>{role}</span></label>;})}</div><small id="za-staff-roles-help">Choose one or more existing roles. At least one role is required.</small></fieldset>:<label className={`za-field ${field.key==="notes"||field.key==="specifications"?"full":""}`} key={field.key}>{field.label}{field.options?
        <select required value={editorValues[field.key]||""} onChange={(e)=>setEditorValues((prev)=>({...prev,[field.key]:e.target.value}))}>{field.options.map(option=><option key={option} value={option}>{option}</option>)}</select>
         :field.key==="notes"||field.key==="specifications"?<textarea required={!["notes","specifications"].includes(field.key)} value={editorValues[field.key]||""} placeholder={field.placeholder} onChange={(e)=>setEditorValues((prev)=>({...prev,[field.key]:e.target.value}))}/>:<input required={field.key!=="parent"} readOnly={editorKind==="incoming"&&(field.key==="product"||field.key==="sku")} value={editorValues[field.key]||""} placeholder={field.placeholder} type={field.key==="email"?"email":field.key==="quantity"||field.key==="unitPrice"||field.key==="usageLimit"?"number":"text"} onChange={(e)=>setEditorValues((prev)=>({...prev,[field.key]:e.target.value}))}/>}</label>)}</div>}
      <div className="za-modal-actions"><button type="button" className="za-btn" onClick={()=>{setEditorKind(null);setEditorRow(null);}}>Cancel</button><button type="submit" className="za-btn primary">{editorKind==="quote"?"Send quote email":editorRow?"Save changes":"Create record"}</button></div></form></section></div>}
    {stockDialog&&<div className="za-modal-backdrop" role="presentation" onClick={()=>setStockDialog(null)}><section className="za-modal za-stock-modal" role="dialog" aria-modal="true" aria-labelledby="za-stock-title" onClick={(e)=>e.stopPropagation()}><div className="za-eyebrow">INVENTORY · STOCK LEVELS</div><h2 id="za-stock-title">Update on-hand stock</h2><p>{stockDialog.name} · {stockDialog.id}</p><form onSubmit={event=>{event.preventDefault();saveStockReview();}}><label className="za-field">On-hand quantity<input autoFocus type="number" inputMode="numeric" min="0" step="1" value={stockDialog.value} aria-invalid={!!stockDialog.error} aria-describedby={stockDialog.error?"za-stock-error":"za-stock-help"} onChange={(event)=>setStockDialog(previous=>previous?{...previous,value:event.target.value,error:""}:null)}/></label><small id="za-stock-help" className="za-subtle">Current quantity · {stockDialog.current} units. This action changes stock on hand only.</small>{stockDialog.error&&<p id="za-stock-error" role="alert" className="za-stock-error">{stockDialog.error}</p>}<div className="za-modal-actions"><button type="button" className="za-btn" onClick={()=>setStockDialog(null)}>Cancel</button><button type="submit" className="za-btn primary">Review stock update <ArrowRight size={13}/></button></div></form></section></div>}
    {shipmentDialog&&<div className="za-modal-backdrop" role="presentation" onClick={()=>setShipmentDialog(null)}><section className="za-modal za-tracking-modal" role="dialog" aria-modal="true" aria-labelledby="za-tracking-title" onClick={event=>event.stopPropagation()}><div className="za-eyebrow">ORDER FULFILMENT · TRACKING</div><h2 id="za-tracking-title">Add tracking information</h2><p>Shipment for {shipmentDialog.orderId}. Tracking details are saved to this order record.</p><form onSubmit={event=>{event.preventDefault();saveTrackingInformation();}}><label className="za-field">Courier<select value={shipmentDialog.courier} onChange={event=>setShipmentDialog(previous=>previous?{...previous,courier:event.target.value,error:""}:null)}><option>DTDC</option><option>Delhivery</option><option>Blue Dart</option><option>Other courier</option></select></label><label className="za-field">Tracking / AWB number<input autoFocus required maxLength={50} value={shipmentDialog.trackingNumber} aria-invalid={!!shipmentDialog.error} aria-describedby={shipmentDialog.error?"za-tracking-error":"za-tracking-help"} placeholder="Enter courier tracking number" onChange={event=>setShipmentDialog(previous=>previous?{...previous,trackingNumber:event.target.value,error:""}:null)}/></label><small id="za-tracking-help" className="za-subtle">The order can be marked as shipped after a tracking number is saved.</small>{shipmentDialog.error&&<p id="za-tracking-error" role="alert" className="za-stock-error">{shipmentDialog.error}</p>}<div className="za-modal-actions"><button type="button" className="za-btn" onClick={()=>setShipmentDialog(null)}>Cancel</button><button type="submit" className="za-btn primary">Save tracking details</button></div></form></section></div>}
    {modal&&<div className="za-modal-backdrop" role="presentation" onClick={()=>setModal(null)}><section className="za-modal" role="dialog" aria-modal="true" aria-labelledby="za-modal-title" onClick={(e)=>e.stopPropagation()}><div className="za-eyebrow">CONFIRM ACTION</div><h2 id="za-modal-title">{modal.title}</h2><p>{modal.body}</p><div className="za-modal-actions"><button className="za-btn" onClick={()=>setModal(null)}>Cancel</button><button className={`za-btn ${modal.danger?"danger":"primary"}`} onClick={()=>{modal.action();setModal(null);}}>{modal.confirm}</button></div></section></div>}
  </div>;
}

function Status({value}:{value:string}) {
  const tone = /delivered|active|received|fulfilled|approved|completed|available|paid|resolved/i.test(value)?"success":/needs review|placed|processing|waiting|expected|scheduled|retry|low|hold|draft|not for sale/i.test(value)?"warning":/cancel|failed|out of stock|expired|stopped/i.test(value)?"danger":"violet";
  return <span className={`za-pill ${tone}`}>{value}</span>;
}
function ProductGlyph({name}:{name:string}) {
  const text=name.toLowerCase();const Icon=text.includes("battery")?BatteryCharging:text.includes("motor")?Cpu:text.includes("charger")?Zap:text.includes("drone")?Sparkles:Box;
  return <Icon size={17}/>;
}
function CatalogProductDetail({item,products,onRelated,onBack,onEdit,onStart,onStop}:{item:Row;products:Row[];onRelated:(product:Row)=>void;onBack:()=>void;onEdit:()=>void;onStart:()=>void;onStop:()=>void}) {
  const price=Number(item.price)||0;
  const rawRate=item.gstRate??item.gst;
  const parsedRate=typeof rawRate==="number"?rawRate:Number.parseFloat(String(rawRate??"").replace("%",""));
  const hasConfiguredRate=Number.isFinite(parsedRate);
  const gstRate=hasConfiguredRate?parsedRate:18;
  const rawBasePrice=Number(item.basePrice);
  const hasBasePrice=Number.isFinite(rawBasePrice)&&item.basePrice!=="";
  const basePrice=hasBasePrice?rawBasePrice:Math.round(price/(1+gstRate/100));
  const customerPrice=hasBasePrice?Math.round(basePrice*(1+gstRate/100)):price;
  const totalGst=Math.max(0,customerPrice-basePrice);
  const cgst=Math.round(totalGst/2);
  const sgst=totalGst-cgst;
  const money=(amount:number)=>`₹${amount.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const description=String(item.description??"").trim()||"No product description has been added yet. Use Edit product to add customer-facing copy.";
  const specifications=String(item.specs??"").split(" · ").map((entry)=>entry.trim()).filter(Boolean).map((entry)=>{
    const divider=entry.indexOf(":");
    return divider>0?{label:entry.slice(0,divider).trim(),value:entry.slice(divider+1).trim()}:{label:"Specification",value:entry};
  });
  const knownLabels=new Set(specifications.map((entry)=>entry.label.toLowerCase()));
  const extraSpecs:[string,unknown][]=[
    ["Sub-category",item.sub],["Model / MPN",item.model],
  ];
  extraSpecs.forEach(([label,value])=>{
    const clean=String(value??"").trim();
    if(clean&&!knownLabels.has(label.toLowerCase())) specifications.push({label,value:clean});
  });
  const onHand=Number(item.onHand)||0;
  const reserved=Number(item.reserved)||0;
  const available=Math.max(0,onHand-reserved);
  const saleActive=String(item.status).toLowerCase()==="on sale";
  return <div className="za-catalog-product-detail" data-testid="catalog-product-detail">
    <div className="za-detail-top"><button className="za-back" onClick={onBack}><ArrowLeft size={13}/> Back to products</button><span className="za-eyebrow">CATALOGUE / PRODUCT DETAIL</span></div>
    <section className="za-card za-catalog-product-hero">
      <div className="za-catalog-product-visual"><img src={productGallery(item).images[0]} alt={String(item.name)} style={{width:"100%",height:"100%",objectFit:"contain"}}/></div>
      <div className="za-catalog-product-heading">
        <div className="za-catalog-product-tags"><span>{String(item.category??"Category")}</span><span>{String(item.brand??"Brand")}</span></div>
        <h2>{String(item.name??"Product")}</h2>
        <div className="za-catalog-product-identifiers"><span>SKU <b>{String(item.sku??"—")}</b></span><span>Product ID <b>{String(item.id??"—")}</b></span></div>
      </div>
      <div className="za-catalog-product-actions">
        <Status value={String(item.status??"Draft")}/>
        <div className="za-inline"><button className="za-btn" onClick={onEdit}><Settings2 size={13}/> Edit product</button>{saleActive?<button className="za-btn" onClick={onStop}>Stop sale</button>:<button className="za-btn primary" onClick={onStart}><Check size={13}/> Start sale</button>}</div>
      </div>
    </section>
    <CatalogProductOverview item={item} description={description} specifications={specifications}/>
    <div className="za-catalog-product-detail-grid">
      <section className="za-card">
        <div className="za-card-head"><div><h2>Price & inventory</h2><small>Current product and stock values</small></div><Package size={16} color="#7545b4"/></div>
        <div className="za-card-body">
          <div className="za-catalog-customer-price"><span>Customer price · including GST</span><b>{money(customerPrice)}</b></div>
          <div className="za-detail-list za-catalog-inventory-list">
            <div><span>Base price</span><b>{money(basePrice)}</b></div>
            <div><span>On-hand stock</span><b>{onHand} units</b></div>
            <div><span>Reserved</span><b>{reserved} units</b></div>
            <div><span>Available to sell</span><b>{available} units</b></div>
            <div><span>Low-stock threshold</span><b>{Number(item.threshold)||0} units</b></div>
            <div><span>Sale status</span><b>{String(item.status??"Draft")}</b></div>
          </div>
        </div>
      </section>
      <section className="za-card za-catalog-gst-card">
        <div className="za-card-head"><div><h2>GST breakdown</h2><small>Tax split for catalogue pricing</small></div><span className="za-gst-rate-pill">{gstRate}% {hasConfiguredRate?"configured":"demo rate"}</span></div>
        <div className="za-card-body">
          <div className="za-gst-lines">
            <div className="za-gst-line"><span>Base price · before tax</span><b>{money(basePrice)}</b></div>
            <div className="za-gst-line"><span>Total GST · {gstRate}%</span><b>{money(totalGst)}</b></div>
            <div className="za-gst-line is-total"><span>Customer price · including GST</span><b>{money(customerPrice)}</b></div>
          </div>
          <div className="za-gst-regional">
            <div className="za-gst-region"><small>Intra-state supply</small><span>CGST · {gstRate/2}% <b>{money(cgst)}</b></span><span>SGST · {gstRate/2}% <b>{money(sgst)}</b></span></div>
            <div className="za-gst-region"><small>Inter-state supply</small><span>IGST · {gstRate}% <b>{money(totalGst)}</b></span></div>
          </div>
          <div className="za-catalog-hsn"><span>HSN / SAC</span><b>{String(item.hsn??"Not configured")}</b></div>
          <small className="za-gst-note">{hasConfiguredRate?"CGST + SGST or IGST applies according to supply location.":"Illustrative 18% GST used for this demo; confirm the applicable HSN and rate before invoicing."}</small>
        </div>
      </section>
    </div>
    <section className="za-card za-catalog-product-specs">
      <div className="za-card-head"><div><h2>Specifications</h2><small>Technical attributes saved with this product</small></div><Layers3 size={17} color="#7545b4"/></div>
      <div className="za-card-body">{specifications.length?<table className="za-customer-spec-table"><thead><tr><th>Specification</th><th>Value</th></tr></thead><tbody>{specifications.map((specification,index)=><tr key={`${specification.label}-${index}`}><th scope="row">{specification.label}</th><td>{String(specification.value)}</td></tr>)}</tbody></table>:<p className="za-subtle">No technical specifications have been added. Use Edit product to complete the category-specific fields.</p>}</div>
    </section>
    <CatalogCustomerPolicies item={{
      ...item,
      replacement: `${String(item.replacement||"")}${item.replacementDays!==undefined&&item.replacementDays!==""?(Number(item.replacementDays)>0?` Replacement requests may be submitted within ${item.replacementDays} days after delivery.`:" Replacement requests are disabled for this product."):""}`,
    }} products={products} onRelated={onRelated}/>
  </div>;
}
function orderLineItems(order:Row,products:Row[]) {
  let lines:{sku:string;quantity:number}[]=[];
  try {
    const parsed=JSON.parse(String(order.itemsJson||"[]")) as unknown;
    if(Array.isArray(parsed))lines=parsed.filter((line):line is {sku:string;quantity:number}=>!!line&&typeof line==="object"&&"sku" in line&&"quantity" in line);
  } catch { /* Build a preview line from legacy prototype orders. */ }
  if(!lines.length){
    const label=String(order.item||"");
    const qty=Number(label.match(/^\s*(\d+)\s*[×x]/i)?.[1]||1);
    const clean=label.replace(/^\s*\d+\s*[×x]\s*/i,"");
    const normalize=(value:string)=>value.toLowerCase().replace(/\blipo\b/g,"").replace(/[^\da-z]/g,"");
    const product=products.find(candidate=>normalize(clean).includes(normalize(String(candidate.name)))||normalize(String(candidate.name)).replace("lipo","")===normalize(clean));
    lines=[{sku:String(product?.sku||""),quantity:qty}];
  }
  return lines.map(line=>{
    const product=products.find(candidate=>candidate.sku===line.sku);
    return {product,lineQuantity:Math.max(1,Number(line.quantity)||1),sku:line.sku,name:String(product?.name||order.item||"Order item"),unitPrice:Number(product?.price||order.total||0)};
  });
}

function OrderDetailView({item,products,onBack,onCustomer,onStartProcessing,onMarkPacked,onCreateShipment,onAddTracking,onMarkShipped,onCancel}:{
  item:Row;products:Row[];onBack:()=>void;onCustomer:()=>void;onStartProcessing:()=>void;onMarkPacked:()=>void;onCreateShipment:()=>void;onAddTracking:()=>void;onMarkShipped:()=>void;onCancel:()=>void;
}) {
  const id=String(item.id||"");
  const orderStatus=String(item.status||"Placed");
  const paymentStatus=String(item.paymentStatus||String(item.payment||"").split("·")[0]?.trim()||"Not recorded");
  const paymentMethod=String(item.paymentMethod||String(item.payment||"").split("·")[1]?.trim()||"Not recorded");
  const lines=orderLineItems(item,products);
  const lineSubtotal=lines.reduce((total,line)=>total+line.unitPrice*line.lineQuantity,0);
  const trackingNumber=String(item.trackingNumber||"");
  const shipped=["Shipped","Delivered"].includes(orderStatus);
  const shipmentCreated=Boolean(item.shipmentId)||shipped;
  const paymentAttempts=demoPaymentAttemptsByOrder[id]||[];
  const method=String(item.shippingMethod||"DTDC Standard");
  const courier=String(item.courier||"DTDC");
  const address=String(item.addressDetails||item.address||"Delivery address not recorded");
  const terminal=["Delivered","Cancelled"].includes(orderStatus);
  return <div className="za-order-detail">
    <div className="za-detail-top"><button className="za-back" onClick={onBack}><ArrowLeft size={14}/> Back to order queue</button><span className="za-pill violet">ORDER DETAIL</span></div>
    <section className="za-card">
      <div className="za-card-head"><div><div className="za-eyebrow">ORDER OVERVIEW</div><h2 className="za-order-number">{id}</h2></div><Status value={orderStatus}/></div>
      <div className="za-card-body za-order-summary">
        <div><CalendarDays size={15}/><span>Order date<b>{String(item.date||"Not recorded")}</b></span></div>
        <div><PackageCheck size={15}/><span>Current status<b>{orderStatus}</b></span></div>
        <div><CreditCard size={15}/><span>Payment status<b>{paymentStatus}</b></span></div>
      </div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Customer details</h2><small>Buyer information linked to this order</small></div><Users size={16}/></div>
      <div className="za-card-body za-order-detail-pairs">
        <div><small>Customer name</small><b>{String(item.customer||"Not recorded")}</b></div>
        <div><small>Email</small><b>{String(item.email||"Contact not recorded")}</b></div>
        <div><small>Phone</small><b>{String(item.phone||"Contact not recorded")}</b></div>
        <div><small>Customer account</small><button className="za-link" onClick={onCustomer}>View customer account <ArrowRight size={12}/></button></div>
      </div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Order items</h2><small>{lines.reduce((sum,line)=>sum+line.lineQuantity,0)} item units</small></div></div>
      <div className="za-table-wrap"><table className="za-table za-order-items-table"><thead><tr><th>Product</th><th>SKU</th><th>Quantity</th><th>Unit price</th><th>Subtotal</th></tr></thead><tbody>
        {lines.map(({product,lineQuantity,sku,name,unitPrice},index)=><tr key={`${sku}-${index}`}>
          <td data-label="Product"><div className="za-order-item"><span className="za-order-product-image">{product?<img src={productGallery(product).images[0]} alt={name}/>:<ProductGlyph name={name}/>}</span><b>{name}</b></div></td>
          <td data-label="SKU">{sku||"SKU not linked"}</td><td data-label="Quantity">{lineQuantity}</td>
          <td data-label="Unit price">{formatOrderAmount(unitPrice)}</td><td data-label="Subtotal"><b>{formatOrderAmount(unitPrice*lineQuantity)}</b></td>
        </tr>)}
      </tbody></table></div>
      {Math.round(lineSubtotal)!==Math.round(Number(item.total)||0)&&<div className="za-notice za-order-pricing-note">Line prices use the current catalogue. The actual order amount below is the captured payment record and remains authoritative.</div>}
      <div className="za-order-items-total"><span>Items subtotal · current catalogue pricing</span><b>{formatOrderAmount(lineSubtotal)}</b></div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Shipping details</h2><small>Delivery and carrier tracking</small></div><Truck size={16}/></div>
      <div className="za-card-body za-order-detail-pairs">
        <div className="za-order-address"><small><MapPin size={12}/> Delivery address</small><b>{address}</b></div>
        <div><small>Shipping method</small><b>{method}</b></div><div><small>Courier</small><b>{courier}</b></div>
        <div><small>Shipment ID</small><b>{String(item.shipmentId||"Not created")}</b></div>
        <div><small>Tracking number</small><b>{trackingNumber||"Not added"}</b></div>
      </div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Payment details</h2><small>Actual order charge as recorded</small></div><CircleDollarSign size={16}/></div>
      <div className="za-card-body za-order-detail-pairs">
        <div><small>Payment method</small><b>{paymentMethod}</b></div><div><small>Transaction ID</small><b>{String(item.transactionId||"Not recorded")}</b></div>
        <div><small>Payment status</small><b>{paymentStatus}</b></div><div className="za-order-actual-amount"><small>Actual order amount</small><strong>{formatOrderAmount(item.total)}</strong></div>
        {item.replacementOf&&<div><small>Replacement for</small><b>{String(item.replacementOf)} · no additional charge</b></div>}
      </div>
      <div className="za-card-head za-payment-history-head"><div><h3>Payment attempt history</h3><small>Chronological gateway attempts for this order</small></div><span className="za-pill violet">{paymentAttempts.length} attempt{paymentAttempts.length===1?"":"s"}</span></div>
      {paymentAttempts.length?<div className="za-table-wrap"><table className="za-table"><thead><tr><th>Attempt</th><th>Time</th><th>Method</th><th>Amount</th><th>Result</th><th>Reason / gateway reference</th></tr></thead><tbody>{paymentAttempts.map(attempt=><tr key={attempt.attempt}><td data-label="Attempt"><b>{attempt.attempt}</b></td><td data-label="Time">{attempt.at}</td><td data-label="Method">{attempt.method}</td><td data-label="Amount">{formatOrderAmount(attempt.amount)}</td><td data-label="Result"><Status value={attempt.status}/></td><td data-label="Reason / gateway reference"><span>{attempt.reason}<small className="za-subtle" style={{display:"block",marginTop:3}}>{attempt.reference}</small></span></td></tr>)}</tbody></table></div>:<div className="za-empty"><CreditCard size={20}/><strong>No payment attempts recorded</strong><p>Payment activity is not available for this order in the prototype.</p></div>}
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Order processing actions</h2><small>Complete steps in sequence; dispatch requires courier tracking.</small></div></div>
      <div className="za-card-body">
        <div className="za-order-process-actions">
          <button className={`za-btn ${orderStatus==="Processing"?"soft":"primary"}`} disabled={orderStatus!=="Placed"} onClick={onStartProcessing}><Check size={13}/> Start Processing</button>
          <button className="za-btn" disabled={orderStatus!=="Processing"} onClick={onMarkPacked}><PackageCheck size={13}/> Mark as Packed</button>
          <button className="za-btn" disabled={orderStatus!=="Packed"||shipmentCreated} onClick={onCreateShipment}><Truck size={13}/> {shipmentCreated?"Shipment Created":"Create Shipment"}</button>
          <button className="za-btn" disabled={!shipmentCreated||shipped} onClick={onAddTracking}><Plus size={13}/> Add Tracking Information</button>
          <button className="za-btn primary" disabled={orderStatus!=="Packed"||!trackingNumber||shipped} onClick={onMarkShipped}><ArrowRight size={13}/> Mark as Shipped</button>
        </div>
        {!terminal&&<div className="za-order-cancel"><button className="za-btn danger" onClick={onCancel}>Cancel order</button></div>}
      </div>
    </section>
  </div>;
}

function ReplacementDetailView({item,originalOrder,products,onBack,onApprove,onReject,onViewOrder}:{
  item:Row;originalOrder?:Row;products:Row[];onBack:()=>void;onApprove:()=>void;onReject:()=>void;onViewOrder:()=>void;
}) {
  const orderLines=originalOrder?orderLineItems(originalOrder,products):[];
  return <div className="za-order-detail za-replacement-detail">
    <div className="za-detail-top"><button className="za-back" onClick={onBack}><ArrowLeft size={14}/> Back to replacements</button><span className="za-pill violet">REPLACEMENT REQUEST</span></div>
    <section className="za-card">
      <div className="za-card-head"><div><div className="za-eyebrow">REQUEST OVERVIEW</div><h2 className="za-order-number">{String(item.id)}</h2></div><Status value={String(item.status||"Needs review")}/></div>
      <div className="za-card-body za-order-detail-pairs">
        <div><small>Submitted</small><b>{String(item.requestedAt||"Date not recorded")}</b></div><div><small>Requested resolution</small><b>{String(item.requestedResolution||"Replacement")}</b></div>
        <div><small>Original order</small><b>{String(item.original||item.order||"Not linked")}</b></div><div><small>Original order date</small><b>{String(originalOrder?.date||"Order not found")}</b></div>
        <div><small>Original order status</small><b>{String(originalOrder?.status||"Not available")}</b></div>
        <div><small>Original order amount</small><b>{originalOrder?formatOrderAmount(originalOrder.total):"Not available"}</b></div>
      </div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Customer details</h2><small>Contact information supplied with the request</small></div><Users size={16}/></div>
      <div className="za-card-body za-order-detail-pairs">
        <div><small>Customer name</small><b>{String(item.customer||"Not recorded")}</b></div><div><small>Email</small><b>{String(item.email||originalOrder?.email||"Not recorded")}</b></div>
        <div><small>Phone</small><b>{String(item.phone||originalOrder?.phone||"Not recorded")}</b></div><div><small>Original delivery address</small><b>{String(originalOrder?.addressDetails||originalOrder?.address||"Not available")}</b></div>
      </div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Order items</h2><small>Items from the original purchase</small></div></div>
      {orderLines.length?<div className="za-table-wrap"><table className="za-table za-order-items-table"><thead><tr><th>Product</th><th>SKU</th><th>Quantity</th><th>Unit price</th><th>Subtotal</th></tr></thead><tbody>
        {orderLines.map(({product,lineQuantity,sku,name,unitPrice},index)=><tr key={`${sku}-${index}`}><td data-label="Product"><div className="za-order-item"><span className="za-order-product-image">{product?<img src={productGallery(product).images[0]} alt={name}/>:<ProductGlyph name={name}/>}</span><b>{name}</b></div></td><td data-label="SKU">{sku||"SKU not linked"}</td><td data-label="Quantity">{lineQuantity}</td><td data-label="Unit price">{formatOrderAmount(unitPrice)}</td><td data-label="Subtotal">{formatOrderAmount(unitPrice*lineQuantity)}</td></tr>)}
      </tbody></table></div>:<div className="za-card-body"><p className="za-subtle">Original order details could not be located.</p></div>}
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Replacement request submitted by customer</h2><small>Review the customer’s original note before making a decision</small></div></div>
      <div className="za-card-body za-replacement-request">
        <div className="za-order-detail-pairs"><div><small>Product</small><b>{String(item.product||"Not specified")}</b></div><div><small>SKU</small><b>{String(item.sku||"Not linked")}</b></div><div><small>Requested quantity</small><b>{String(item.quantity||1)}</b></div><div><small>Customer evidence</small><b>{String(item.evidence||"No attachments")}</b></div></div>
        <div className="za-replacement-reason"><small>Reason selected</small><b>{String(item.reason||"Not recorded")}</b><small>Customer’s description</small><p>{String(item.requestDetails||"No additional details provided.")}</p></div>
      </div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Review decision</h2><small>Approvals create a replacement order visible in the order queue.</small></div></div>
      <div className="za-card-body za-replacement-decision">
        {item.status==="Needs review"?<><button className="za-btn danger" onClick={onReject}>Reject request</button><button className="za-btn primary" onClick={onApprove}><Check size={14}/> Approve & create replacement order</button></>:
          item.status==="Approved"?<><span className="za-pill success">Approved</span><span>Replacement order · {String(item.linkedOrderId||"Created")}</span><button className="za-btn primary" onClick={onViewOrder}>View in order queue <ArrowRight size={13}/></button></>:
            <span className="za-pill danger">Rejected · customer notification simulated</span>}
      </div>
    </section>
  </div>;
}

function DataTable({rows,columns,onRow}:{rows:Row[];columns:[string,string][];onRow?:(row:Row)=>void}) {
  if(!rows.length)return <div className="za-empty"><Package size={20}/><strong>No matching records</strong><p>There are no records to show here yet.</p></div>;
  return <div className="za-table-wrap"><table className="za-table"><thead><tr>{columns.map(([label])=><th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={String(row.id||row.name||i)} className={onRow?"click-row":""} onClick={()=>onRow?.(row)}>{columns.map(([label,key])=><td data-label={label} key={key}><GenericCell value={row[key]} row={row} field={key}/></td>)}</tr>)}</tbody></table></div>;
}
function GenericCell({value,row,field}:{value:unknown;row:Row;field:string}) {
  if(field==="status") return <Status value={String(value)}/>;
  if(["total","price","value","amount"].includes(field)) return <b>{fmt(Number(value))}</b>;
  if(field==="id") return <span style={{color:"#5c10e1",fontWeight:700}}>{String(value)}</span>;
  if(["name","product","customer","company"].includes(field)) return <div className="za-item"><span className="za-thumb"><ProductGlyph name={String(value)}/></span><span className="za-item-copy"><b>{String(value)}</b>{row.sku&&<small>{String(row.sku)}</small>}</span></div>;
  return <span>{value===undefined?"—":String(value)}</span>;
}
function MetricDonut({entries,mode="count"}:{entries:{label:string;value:number}[];mode?:"count"|"currency"}) {
  const colors=["#5c10e1","#8d55d5","#aa84df","#c1a9e5","#d8c9ed","#eee7f5"];
  const total=entries.reduce((sum,item)=>sum+item.value,0);
  const formatValue=(value:number)=>mode==="currency"?fmt(value):value.toLocaleString("en-IN");
  let progress=0;
  const stops=entries.map((item,index)=>{const start=progress;progress+=total?item.value/total*100:0;return `${colors[index%colors.length]} ${start}% ${progress}%`;});
  if(!total) stops.push("#eee7f5 0% 100%");
  const style={"--donut-stops":`conic-gradient(${stops.join(",")})`} as CSSProperties;
  return <div className="za-donut-viz"><div className="za-donut-ring" style={style} role="img" aria-label={`${formatValue(total)} total across ${entries.length} ${mode==="currency"?"categories":"order statuses"}`}><div className="za-donut-hole"><b className={mode==="currency"?"is-currency":""}>{formatValue(total)}</b><small>{mode==="currency"?"INR":"orders"}</small></div></div><div className="za-donut-legend">{entries.map((item,index)=><div key={item.label} style={{"--legend-color":colors[index%colors.length]} as CSSProperties}><i/><span>{item.label}</span><b>{formatValue(item.value)}{total?` · ${Math.round(item.value/total*100)}%`:""}</b></div>)}</div></div>;
}
function DetailView({item,page,orders,onOpenOrder,onFulfill,onBack,onNotify,onShipment,onAddTracking,onMarkShipped,onCancel,onStatus,onCustomer,onNavigate,products}:{item:Row;page:string;orders:Row[];onOpenOrder:(order:Row)=>void;onFulfill:(request:Row)=>void;onBack:()=>void;onNotify:(s:string)=>void;onShipment:(r:Row)=>void;onAddTracking:()=>void;onMarkShipped:(r:Row)=>void;onCancel:()=>void;onStatus:(s:string)=>void;onCustomer:()=>void;onNavigate:(p:string)=>void;products:Row[]}) {
  const isOrder=String(item.id).startsWith("ZP-");
  const [internalNote,setInternalNote]=useState("");
  const [supportReply,setSupportReply]=useState("");
  if(isOrder&&page==="order-queue")return <OrderDetailView item={item} products={products} onBack={onBack} onCustomer={onCustomer} onStartProcessing={()=>onStatus("Processing")} onMarkPacked={()=>onStatus("Packed")} onCreateShipment={()=>onShipment(item)} onAddTracking={onAddTracking} onMarkShipped={()=>onMarkShipped(item)} onCancel={onCancel}/>;
  if(page==="customers")return <CustomerProfileDetail customer={item} orders={orders} products={products} onBack={onBack} onOpenOrder={onOpenOrder}/>;
  if(page==="bulk-quotes")return <B2bRequestDetail request={item} onBack={onBack} onFulfill={onFulfill}/>;
  const isTicket=page==="tickets";
  const isCustomer=page==="customers"||page==="b2b-orders";
  return <><div className="za-detail-top"><button className="za-back" onClick={onBack}><ArrowLeft size={14}/> Back to {labels[page]||"list"}</button><span className="za-pill violet">{isOrder?"Order detail":isTicket?"Ticket detail":isCustomer?"Customer profile":String(item.id)}</span></div>
    <div className="za-detail-grid"><section className="za-card"><div className="za-card-head"><div><h2>{String(item.id)} · {String(item.customer||item.company||item.name||item.product)}</h2><small>{isOrder?`${item.date} · ${item.payment}`:isTicket?String(item.issue):String(item.email||item.sku||"Record details")}</small></div><Status value={String(item.status||item.type||"Open")}/></div><div className="za-card-body">
      {isOrder?<><div className="za-detail-list"><div><span>Customer</span><button className="za-link" onClick={()=>onNavigate("customers")}>{String(item.customer)} · profile</button></div><div><span>Order total</span><b>{fmt(Number(item.total))} · GST included</b></div><div><span>Payment</span><b>{String(item.payment)}</b></div><div><span>Shipping address</span><b>{String(item.address)}</b></div><div><span>Product</span><button className="za-link" onClick={()=>onNavigate("products")}>{String(item.item)}</button></div><div><span>Business buyer</span><b>{String(item.tag)}</b></div><div><span>Shipment / tracking</span><b>{String(item.tracking)}</b></div><div><span>Invoice & packing slip</span><button className="za-link" onClick={()=>onNotify("Invoice and packing slip prepared for download.")}>Download files</button></div></div>
        <div className="za-inline" style={{marginTop:17}}><button className="za-btn soft" disabled={String(item.status)!=="Placed"} onClick={()=>onStatus("Processing")}>Confirm order</button>{String(item.status)!=="Cancelled"&&<button className="za-btn danger" onClick={onCancel}>Cancel · start replacement</button>}<button className="za-btn primary" onClick={()=>onShipment(item)}><Truck size={13}/> Create DTDC shipment</button></div>
        <label className="za-field" style={{marginTop:15}}>Internal order note<textarea value={internalNote} onChange={(e)=>setInternalNote(e.target.value)} placeholder="Add an internal note for the fulfilment team"/></label><button className="za-mini" style={{marginTop:8}} onClick={()=>onNotify(`Internal order note saved: ${internalNote}`)}>Save note</button>
      </>:isTicket?<><div className="za-detail-list"><div><span>Customer</span><button className="za-link" onClick={()=>onNavigate("customers")}>{String(item.customer)} · profile</button></div><div><span>Contact</span><b>customer@example.in · +91 98••• 42107</b></div><div><span>Linked order</span><button className="za-link" onClick={()=>onNavigate("order-queue")}>{String(item.order)}</button></div><div><span>Issue</span><b>{String(item.issue)}</b></div></div><h3 style={{font:"600 12px 'Space Grotesk'",marginTop:21}}>Chatbot conversation</h3><div className="za-notice" style={{display:"block",lineHeight:1.8}}><b>Customer · 10:42</b><br/>My X5 has a vibration on throttle-up after the first flight. Is there a recommended motor check?<br/><br/><b>Product guide · 10:43</b><br/>Check motor screws, propeller balance and frame arm integrity before the next test. I’ve shared your question with the support team.</div><label className="za-field">Internal reply<textarea value={supportReply} onChange={(e)=>setSupportReply(e.target.value)} placeholder="Add a response note"/></label><div className="za-inline" style={{marginTop:9}}><button className="za-btn primary" disabled={!supportReply.trim()} onClick={()=>onNotify(`Support response saved: ${supportReply}`)}>Save response</button><button className="za-btn" onClick={()=>onNotify("Ticket marked resolved.")}>Mark resolved</button></div></>:isCustomer?<><div className="za-detail-list"><div><span>Email</span><b>{String(item.email)}</b></div><div><span>Buyer type</span><b>{String(item.type)}</b></div><div><span>GSTIN</span><b>{String(item.gstin)}</b></div><div><span>Orders</span><b>{String(item.orders)} · lifetime value {fmt(Number(item.value))}</b></div><div><span>Last active</span><b>{String(item.last)}</b></div><div><span>Primary address</span><b>Indiranagar, Bengaluru · Karnataka</b></div></div><h3 style={{font:"600 12px 'Space Grotesk'",marginTop:21}}>Order history</h3><DataTable rows={initialOrders.filter((order)=>String(order.customer)===String(item.name)).length?initialOrders.filter((order)=>String(order.customer)===String(item.name)):initialOrders.slice(0,2)} columns={[["Order","id"],["Placed","date"],["Total","total"],["Status","status"]]} onRow={()=>onNavigate("order-queue")}/></>:<><div className="za-detail-list">{Object.entries(item).map(([key,value])=><div key={key}><span>{key}</span><b>{String(value)}</b></div>)}</div>{page==="returns"&&<div className="za-inline" style={{marginTop:18}}><button className="za-btn primary" onClick={()=>onNotify("Return approved. DTDC reverse pickup arranged and linked replacement order RP-029 created.")}>Approve · create replacement</button><button className="za-btn danger" onClick={()=>onNotify("Return request rejected. Customer notification simulated.")}>Reject request</button></div>}{page==="bulk-quotes"&&<button className="za-btn primary" style={{marginTop:16}} onClick={()=>onNotify(`Quote response sent to ${item.email}.`)}><Send size={13}/> Respond with quote · email buyer</button>}</>}
    </div></section><aside className="za-card"><div className="za-card-head"><h2>{isTicket?"Ticket activity":"Activity timeline"}</h2></div><div className="za-card-body"><div className="za-timeline">{["Record created","Payment confirmed","Stock reservation recorded","Operations team updated the status"].map((line,i)=><div className="za-time-item" key={line}>{line}<small>{i===0?"Today · 10:24 IST":`Today · ${10+i}:3${i} IST`} · Ananya Rao</small></div>)}</div>{isTicket&&<div className="za-notice" style={{marginTop:18}}>Support context is read-only for order, catalogue and inventory data.</div>}</div></aside></div></>;
}
