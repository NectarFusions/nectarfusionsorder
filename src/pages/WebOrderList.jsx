import {useEffect,useState} from "react";
import {call,csv,download,path} from "../lib/webOrderClient";
import {titles,statuses,describe} from "../lib/webOrder.mjs";

export default function WebOrderList({admin=false}){
 const [rows,setRows]=useState([]),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 async function run(fn){
  setBusy(true);setNotice("");
  try{await fn()}catch(e){setNotice(e.message||"Please try again.")}finally{setBusy(false)}
 }
 async function refresh(){
  let all=[],page;
  do{
   page=(await call(admin?"admin":"mine",{start:all.length})).rows;
   all.push(...page);
  }while(page.length===50);
  setRows(all);
 }
 useEffect(()=>{run(refresh)},[admin]);
 const btn={padding:"9px 13px",borderRadius:7,border:"1px solid #c1d1c3",color:"#214536",background:"#f4f8ee",cursor:"pointer",display:"inline-block",fontWeight:600};
 return <section style={{background:"white",color:"#20392e",padding:18,borderRadius:14,marginBottom:16,textAlign:"left",overflowWrap:"anywhere",width:"100%",boxSizing:"border-box"}}>
  <h3 style={{margin:0}}>{admin?"Online partner requests":"My documents and reorders"}</h3>
  <p>{admin?"Guest and portal requests. Review the signed form before confirming. Status changes do not collect payment or send email.":"Requests submitted with your verified email appear here. A reorder opens a new form for your review and signature."}</p>
  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
   <button type="button" style={btn} disabled={busy} onClick={()=>run(refresh)}>Refresh forms</button>
   {admin&&<button type="button" style={btn} disabled={busy||!rows.length} onClick={()=>csv(rows)}>Export all CSV</button>}
   {Object.entries(titles).map(([k,v])=>admin?<button key={k} type="button" style={btn} onClick={()=>run(async()=>{await navigator.clipboard.writeText(location.origin+path(k));setNotice("Copied "+v+" link.")})}>Copy {v} link</button>:<a key={k} href={path(k)} style={btn}>{v}</a>)}
  </div>
  <p role="status">{notice||(busy?"Working…":rows.length?rows.length+" online requests":"No online requests yet.")}</p>
  {rows.map(row=><details key={row.id} style={{borderTop:"1px solid #ddd",padding:"12px 0"}}>
   <summary style={{cursor:"pointer",fontWeight:700}}>{row.fields.business} · {titles[row.kind]} · {new Date(row.created_at).toLocaleDateString()} · {row.status}</summary>
   <p>{row.id} · v{row.version}</p>
   <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
    <button style={btn} type="button" disabled={busy} onClick={()=>run(()=>download(row))}>Download signed PDF</button>
    {admin?<select aria-label="Review status" style={btn} value={row.status} disabled={busy} onChange={e=>{
     const status=e.target.value;
     run(async()=>{await call("status",{id:row.id,status});await refresh()});
    }}>{statuses.map(s=><option key={s}>{s}</option>)}</select>:
    <a style={btn} href={path(row.kind==="trial"?"retail":row.kind)+"?reorder="+row.id}>{row.kind==="trial"?"Order retail cases":"Start reorder"}</a>}
   </div>
   {Object.entries(row.fields).filter(([,v])=>v).map(([k,v])=><div key={k} style={{marginTop:5}}><b>{describe(k)} </b> {v}</div>)}
  </details>)}
 </section>
}