import { useCallback,useEffect,useMemo,useState } from 'react';
import * as api from '../lib/api';

const date = v => v ? new Date(v).toLocaleDateString('en-US') : '—';
const money = v => (Number(v||0)/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const csvCell = v => {
  let s=String(v??'');
  if(/^[\s]*[=+\-@\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
};
const exportRows = rows => {
  const headings=['Customer','Email','Phone','Address','City','ZIP','First order','Last order','Orders placed','Archived orders','Completed orders','Paid order total (USD)','Top purchased flavors','Email marketing status'];
  const records=rows.map(c=>[c.name,c.email,c.phone,c.address,c.city,c.zip,c.firstOrder,c.lastOrder,c.orderCount,c.archivedCount,c.completedCount,(c.paidOrderTotalCents/100).toFixed(2),c.topFlavors.map(f=>f.name).join('; '),c.marketingStatus]);
  const url=URL.createObjectURL(new Blob(['\uFEFF'+[headings,...records].map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'}));
  const link=document.createElement('a');link.href=url;link.download='NectarFusions-customers-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
export default function AdminPastCustomers({readOnly=false}) {
  const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
  const [search,setSearch]=useState(''),[segment,setSegment]=useState('all'),[sort,setSort]=useState('recent'),[selected,setSelected]=useState(null),[page,setPage]=useState(0);
  const refresh=useCallback(async(signal)=>{
    if(readOnly||import.meta.env.DEV)return;
    setLoading(true);
    try {
      const session=await api.session();
      if(!session?.access_token)throw new Error('Please sign in again.');
      const response=await fetch('/.netlify/functions/admin-past-customers',{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',signal});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||'Customer directory unavailable.');
      if(!signal?.aborted){setData(result);setError('');}
    }catch(e){if(!signal?.aborted)setError(e.message||'Customer directory unavailable.');}
    finally{if(!signal?.aborted)setLoading(false);}
  },[readOnly]);
  useEffect(()=>{
    const controller=new AbortController();
    refresh(controller.signal);
    const timer=setInterval(()=>refresh(controller.signal),30000);
    return()=>{controller.abort();clearInterval(timer);};
  },[refresh]);
  const customers=data?.customers||[];
  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return customers.filter(c=>{
      if(segment==='repeat'&&c.completedCount<2)return false;
      if(segment==='archived'&&!c.archivedCount)return false;
      if(segment==='subscribed'&&c.marketingStatus!=='Subscribed')return false;
      if(segment==='inactive'&&(!c.lastOrder||Date.now()-new Date(c.lastOrder).getTime()<60*86400000))return false;
      return !q||[c.name,c.email,c.phone,c.address,c.city,c.zip,...c.topFlavors.map(f=>f.name),...c.orders.map(o=>o.number)].some(v=>String(v||'').toLowerCase().includes(q));
    }).sort((a,b)=>sort==='spend'?b.paidOrderTotalCents-a.paidOrderTotalCents:sort==='orders'?b.completedCount-a.completedCount:sort==='name'?String(a.name).localeCompare(String(b.name)):String(b.lastOrder).localeCompare(String(a.lastOrder)));
  },[customers,search,segment,sort]);
  const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/25)-1));
  const detail=filtered.find(c=>c.id===selected);
  const cell={padding:'9px 10px',borderBottom:'1px solid #E7DCC9',verticalAlign:'top'};
  return <section className="card" style={{padding:18,marginBottom:26}}>
    <div className="eyebrow">Customer relationships</div>
    <h2 style={{margin:'6px 0',color:'#4A3313'}}>Past Customers</h2>
    <p style={{fontSize:13,lineHeight:1.6}}>A live directory of identifiable customers from active and archived orders, including guest checkout. Automatically refreshed every 30 seconds while open. Email marketing status is separate from order history.</p>
    {readOnly||import.meta.env.DEV?<p>Customer information is disabled in read-only preview.</p>:<>
      <div style={{display:'flex',flexWrap:'wrap',gap:12,margin:'14px 0'}}>
        {[['Customers',customers.length],['Repeat customers',customers.filter(c=>c.completedCount>=2).length],['Archived-order customers',customers.filter(c=>c.archivedCount).length],['Email subscribers',customers.filter(c=>c.marketingStatus==='Subscribed').length]].map(([label,n])=><div key={label} style={{flex:'1 1 125px',border:'1px solid #E7DCC9',borderRadius:10,padding:12}}><strong style={{fontSize:23}}>{data?n:'—'}</strong><div style={{fontSize:12}}>{label}</div></div>)}
      </div>
      <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBottom:12}}>
        <input aria-label="Search past customers" placeholder="Search name, email, phone, city, flavor…" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} style={{flex:'1 1 220px'}}/>
        <select aria-label="Customer filter" value={segment} onChange={e=>{setSegment(e.target.value);setPage(0);}}><option value="all">All customers</option><option value="archived">Archived orders</option><option value="repeat">Repeat customers</option><option value="inactive">60+ days since last order</option><option value="subscribed">Email subscribers</option></select>
        <select aria-label="Sort customers" value={sort} onChange={e=>{setSort(e.target.value);setPage(0);}}><option value="recent">Most recent order</option><option value="spend">Highest paid order total</option><option value="orders">Most completed orders</option><option value="name">Name A–Z</option></select>
        <button className="btn" disabled={loading} onClick={()=>refresh()}>Refresh</button>
        <button className="btn on" disabled={!data||!!error||loading||!filtered.length} onClick={()=>exportRows(filtered)}>Export CSV ({filtered.length})</button>
      </div>
      {loading&&!data&&<p>Loading customer directory…</p>}
      {error&&<p className="err" role="alert">{error} {data?'Showing previously loaded information; export is disabled until refreshed.':''}</p>}
      {data&&<>
        <p style={{fontSize:12}}>{filtered.length} matching customers. {data.unidentified?data.unidentified+' order(s) lack a usable customer identifier and are excluded.':''} Paid order totals are recorded order amounts, not refund-adjusted revenue.</p>
        <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',textAlign:'left',fontSize:13}}><thead><tr>{['Customer','Contact','Last order','Orders','Paid total','Email marketing','Details'].map(h=><th key={h} style={cell}>{h}</th>)}</tr></thead><tbody>
          {filtered.slice(currentPage*25,currentPage*25+25).map(c=><tr key={c.id}>
            <td style={cell}><strong>{c.name||'Unnamed customer'}</strong><div>{[c.city,c.zip].filter(Boolean).join(' ')}</div></td>
            <td style={cell}>{c.email||'—'}<div>{c.phone||''}</div></td><td style={cell}>{date(c.lastOrder)}</td>
            <td style={cell}>{c.orderCount}<div>{c.archivedCount} archived</div></td><td style={cell}>{money(c.paidOrderTotalCents)}</td><td style={cell}>{c.marketingStatus}</td>
            <td style={cell}><button className="btn" onClick={()=>setSelected(c.id===selected?null:c.id)}>{c.id===selected?'Close':'View'}</button></td>
          </tr>)}
        </tbody></table></div>
        {!filtered.length&&<p>No matching customers.</p>}
        <div style={{display:'flex',gap:8,alignItems:'center',marginTop:12}}><button className="btn" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage+1} of {Math.max(1,Math.ceil(filtered.length/25))}</span><button className="btn" disabled={(currentPage+1)*25>=filtered.length} onClick={()=>setPage(currentPage+1)}>Next</button></div>
        {detail&&<section style={{marginTop:18,border:'1px solid #E7DCC9',padding:14,borderRadius:10}}>
          <h3>{detail.name||'Customer'} · Order history</h3><p>{[detail.address,detail.city,detail.zip].filter(Boolean).join(' · ')||'No address on file'}</p>
          <p>First order: {date(detail.firstOrder)} · Completed: {detail.completedCount}</p>
          <p>Top purchased flavors: {detail.topFlavors.map(f=>f.name+' ('+f.quantity+')').join(', ')||'—'}</p>
          {detail.orders.map((o,i)=><div key={o.number||i} style={{padding:'10px 0',borderTop:'1px solid #E7DCC9'}}><strong>#{o.number} · {date(o.date)}</strong><div>{o.status} · {o.archived?'Archived':'Active'} · {o.paid?'Paid':'Unpaid'} · {money(o.totalCents)}</div><div>{o.items.map(x=>[x.quantity+' ×',x.flavor,x.size].filter(Boolean).join(' ')).join('; ')||'No items recorded'}</div></div>)}
        </section>}
      </>}
      <p style={{fontSize:12,marginTop:14}}>Use the Email subscribers filter for promotional exports. Unknown does not indicate consent. The directory excludes customer deletion requests; it never includes passwords, payment credentials or delivery access codes.</p>
    </>}
  </section>;
}
