import WebOrderList from "./WebOrderList";
import {useEffect,useState} from "react";
import {partnerEnrollmentRequest as request} from "../lib/api";
import {FORMS} from "../lib/partnerEnrollmentCore.mjs";
import {pdfUpload,downloadPdf,dollars,statusText} from "../lib/partnerEnrollmentClient";
export default function AdminPartnerEnrollments(){
 const [rows,setRows]=useState([]),[templates,setTemplates]=useState([]),[kind,setKind]=useState("trial"),[file,setFile]=useState(null),[fileKey,setFileKey]=useState(0),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[selected,setSelected]=useState(null),[total,setTotal]=useState(""),[confirmed,setConfirmed]=useState(false);
 async function load(){const [r,t]=await Promise.all([request("list"),request("templates")]);setRows(r.rows);setTemplates(t.templates);}
 useEffect(()=>{load().catch(e=>setError(e.message));},[]);
 async function act(key,fn){setBusy(key);setError("");setNotice("");try{await fn();}catch(e){setError(e.message);}finally{setBusy("");}}
 const selection=rows.find(r=>r.id===selected);
 const choose=row=>{setSelected(row.id);setConfirmed(false);setTotal(row.fields?.total||"");};
 return <section className="nf-apc-card" style={{display:"grid",gap:14}}>
  <WebOrderList admin />
  <div className="nf-apc-head"><div><h3>Partner enrollments</h3><p>Signed documents, exact order specifications, notification status and payment readiness.</p></div><button className="nf-apc-btn" disabled={!!busy} onClick={()=>act("load",load)}>Refresh</button></div>
  {error&&<div className="nf-apc-message error" role="alert">{error}</div>}{notice&&<div className="nf-apc-message success" role="status">{notice}</div>}
  <details><summary>Manage private downloadable templates ({templates.length}/7)</summary>
    <p>Publish only the blank current PDF for each type. Signed customer documents must not be uploaded as templates.</p>
    <div style={{display:"grid",gap:8,maxWidth:550}}><label>Form type<select value={kind} onChange={e=>setKind(e.target.value)} style={{display:"block",width:"100%"}}>{Object.entries(FORMS).map(([id,f])=><option key={id} value={id}>{f.label}</option>)}</select></label>
    <input key={fileKey} type="file" accept="application/pdf,.pdf" onChange={e=>setFile(e.target.files?.[0]||null)}/>
    <button className="nf-apc-btn primary" disabled={!file||!!busy} onClick={()=>act("publish",async()=>{await request("set_template",{kind,...await pdfUpload(file)});setFile(null);setFileKey(x=>x+1);await load();setNotice("Template published privately.");})}>Publish blank PDF</button></div>
    {templates.map(t=><p key={t.form_kind}>{FORMS[t.form_kind]?.label}: {t.file_name}</p>)}
  </details>
  {!rows.length&&<p>No enrollments submitted.</p>}
  {rows.map(row=><div className="nf-apc-row" key={row.id}><div><strong>{row.fields?.business||"Business details in PDF"}</strong><small>{row.fields?.email||""}</small></div><div><strong>{FORMS[row.form_kind]?.label}</strong><small>{new Date(row.created_at).toLocaleString()}</small></div><div><strong>{statusText(row)}</strong><small>Owner email: {row.notification_status}</small></div><button className="nf-apc-btn" onClick={()=>choose(row)}>Review</button></div>)}
  {selection&&<article className="nf-apc-card" style={{display:"grid",gap:10}}>
    <h3>Submission {selection.id}</h3>
    <div className="nf-apc-actions"><button className="nf-apc-btn" disabled={!!busy} onClick={()=>act("download",async()=>downloadPdf(await request("download",{id:selection.id})))}>Download signed PDF</button>
    {selection.notification_status!=="sent"&&<button className="nf-apc-btn" disabled={!!busy} onClick={()=>act("email",async()=>{const result=await request("notify",{id:selection.id});await load();setNotice("Email notification: "+result.notificationStatus);})}>Retry owner email</button>}</div>
    <details open><summary>Completed form fields</summary><dl style={{display:"grid",gap:6}}>{Object.entries(selection.fields||{}).filter(([,v])=>v).map(([k,v])=><div key={k} style={{overflowWrap:"anywhere"}}><dt style={{fontWeight:700}}>{k.replaceAll("_"," ")}</dt><dd style={{marginLeft:0,whiteSpace:"pre-wrap"}}>{String(v)}</dd></div>)}</dl></details>
    {selection.screening?.items?.length>0&&<div><strong>Server-priced standard items</strong>{selection.screening.items.map((i,n)=><p key={n}>{i.quantity} × {i.size_label} {i.flavor_name} — {dollars(i.line_total_cents)}</p>)}<strong>{dollars(selection.screening.subtotalCents)}</strong></div>}
    {selection.screening?.reasons?.length>0&&<div className="nf-apc-note"><strong>Review requirements</strong>{selection.screening.reasons.map((reason,i)=><div key={i}>{reason}</div>)}</div>}
    {selection.order_id&&<p>Order created: {selection.order?.order_no||selection.order_id}. Check payment and fulfillment in Orders.</p>}
    {!selection.order_id&&selection.status!=="declined"&&<div style={{display:"grid",gap:9}}>
      <p>Approve a complete standard order or an exact, full-price signed pickup quote. This release does not automatically collect deposits, charge recurring payments, or calculate freight/tax.</p>
      <label className="nf-apc-field"><span>Full quote amount (if not a verified standard order)</span><input value={total} onChange={e=>setTotal(e.target.value)} placeholder="0.00" inputMode="decimal"/></label>
      <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I have verified the signed order, account identity, program access, availability, pricing, terms, pickup and that no tax is due.</label>
      <button className="nf-apc-btn primary" disabled={!!busy||!confirmed} onClick={()=>act("approve",async()=>{await request("approve",{id:selection.id,confirmed,approvedTotal:total});await load();setNotice("Order approved. The partner can Pay Now in the portal.");})}>Approve for Square payment</button>
      <button className="nf-apc-btn danger" disabled={!!busy} onClick={()=>{if(window.confirm("Decline this submission? The signed PDF will remain in the archive."))act("decline",async()=>{await request("decline",{id:selection.id});await load();setNotice("Enrollment declined.");});}}>Decline submission</button>
    </div>}
  </article>}
 </section>;
}
