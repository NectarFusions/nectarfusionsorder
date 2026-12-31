import {useEffect,useState} from "react";
import {partnerEnrollmentRequest as request} from "../lib/api";
import {FORMS} from "../lib/partnerEnrollmentCore.mjs";
import {pdfUpload,downloadPdf,dollars,statusText} from "../lib/partnerEnrollmentClient";
export default function PartnerEnrollmentPanel(){
 const [kind,setKind]=useState("trial"),[file,setFile]=useState(null),[rows,setRows]=useState([]),[templates,setTemplates]=useState([]),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [fileKey,setFileKey]=useState(0);
 async function load(){const [r,t]=await Promise.all([request("list"),request("templates")]);setRows(r.rows);setTemplates(t.templates);}
 useEffect(()=>{load().catch(e=>setError(e.message));},[]);
 async function act(key,fn){setBusy(key);setError("");setNotice("");try{await fn();}catch(e){setError(e.message);}finally{setBusy("");}}
 function submit(e){e.preventDefault();act("submit",async()=>{const data=await pdfUpload(file);const result=await request("submit",{kind,...data});setRows(old=>[result.row,...old.filter(r=>r.id!==result.row.id)]);setNotice(result.duplicate?"This document is already submitted. Use its existing order below.":"Your signed document has been submitted. "+(result.row.status==="ready_to_pay"?"Your order is ready for payment below.":"We will confirm the order and payment eligibility."));setFile(null);setFileKey(x=>x+1);});}
 return <section style={{border:"1px solid #d7e2dc",borderRadius:16,padding:18,marginBottom:18,background:"#fff",color:"#233f35"}}>
   <h2 style={{margin:"0 0 6px"}}>Partner enrollment & order forms</h2>
   <p>For café and retail requests, <a href="/partner-forms">complete your form online</a>. For other programs, download and return a signed PDF. Already have the form from NectarFusions? Upload it directly.</p>
   <form onSubmit={submit} style={{display:"grid",gap:12,maxWidth:720}}>
     <label>Partnership / order type<select value={kind} onChange={e=>setKind(e.target.value)} style={{display:"block",width:"100%",padding:9}}>{Object.entries(FORMS).map(([id,f])=><option key={id} value={id}>{f.label}</option>)}</select></label>
     <button type="button" className="btn ghost" disabled={!!busy||!templates.some(t=>t.form_kind===kind)} onClick={()=>["cafe","retail","trial"].includes(kind)?location.assign("/partner-forms/"+kind):act("template",async()=>downloadPdf(await request("template",{kind})))}>{["cafe","retail","trial"].includes(kind)?"Open current online form":"Download fillable PDF"}</button>
     {!templates.some(t=>t.form_kind===kind)&&<small>Use the signed PDF supplied by NectarFusions if the online template is not yet published.</small>}
     <label>Completed and signed PDF<input key={fileKey} required type="file" accept="application/pdf,.pdf" onChange={e=>setFile(e.target.files?.[0]||null)} style={{display:"block",maxWidth:"100%"}}/></label>
     <small>Do not include payment card or banking information. Save the completed PDF before uploading.</small>
     <button type="submit" className="btn solid" disabled={!!busy||!file}>{busy==="submit"?"Submitting…":"Submit enrollment / order"}</button>
   </form>
   {error&&<p role="alert" style={{color:"#a22"}}>{error}</p>}{notice&&<p role="status">{notice}</p>}
   <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:20}}><h3>My submissions</h3><button type="button" className="btn ghost" disabled={!!busy} onClick={()=>act("refresh",load)}>Refresh</button></div>
   {!rows.length&&<p>No documents submitted yet.</p>}
   {rows.map(row=><article key={row.id} style={{borderTop:"1px solid #d7e2dc",padding:"14px 0",display:"grid",gap:7}}>
      <strong>{FORMS[row.form_kind]?.label||row.form_kind} · {statusText(row)}</strong>
      <small>{new Date(row.created_at).toLocaleString()} · {row.file_name}</small>
      <button type="button" className="btn ghost" disabled={!!busy} onClick={()=>act(row.id,async()=>downloadPdf(await request("download",{id:row.id})))}>Download my signed PDF</button>
      {row.approval?.items?.length>0&&<div>{row.approval.items.map((item,i)=><div key={i}>{item.quantity} × {item.size_label} {item.flavor_name} — {dollars(item.line_total_cents)}</div>)}<strong>Total due: {dollars(row.approval.totalCents)}</strong></div>}
      {row.order?.order_no&&<small>Order {row.order.order_no}</small>}
      {row.status==="ready_to_pay"&&!row.order?.paid&&row.order?.status!=="cancelled"&&<button type="button" className="btn solid" disabled={!!busy} onClick={()=>act("pay-"+row.id,async()=>{const result=await request("checkout",{id:row.id});if(!result.checkoutUrl)throw Error("Payment link unavailable. Your order is saved.");window.location.assign(result.checkoutUrl);})}>{busy==="pay-"+row.id?"Opening secure checkout…":"Pay Now — "+dollars(row.approval?.totalCents)}</button>}
      {row.status==="needs_review"&&<p style={{margin:0}}>Your PDF is saved. NectarFusions will confirm the order; no need to submit it again. Custom quotes, recurring supply, freight and tax may require approval before payment.</p>}
   </article>)}
 </section>;
}
