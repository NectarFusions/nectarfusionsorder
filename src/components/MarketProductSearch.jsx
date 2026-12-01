import { useEffect, useRef, useState } from "react";
import { BrowserQRCodeReader } from "@zxing/browser";

export function MarketProductSearch({ query, scanned, onQuery, markets, selected, onSelect, status, giftScanOnly=false, autoScan=false }) {
  const [mode, setMode] = useState(autoScan?"scan":query ? (scanned?"result":"search") : "");
  const [message, setMessage] = useState("");
  const video = useRef(null);
  const input = useRef(null);
  useEffect(() => {
    if (mode !== "scan") return;
    let active = true, controls;
    const element = video.current;
    const stopTracks = () => {
      const stream = element?.srcObject;
      if (stream?.getTracks) stream.getTracks().forEach(track => track.stop());
      if (element) element.srcObject = null;
    };
    const reader = new BrowserQRCodeReader();
    reader.decodeFromVideoDevice(undefined, element, (result, _error, ctrl) => {
      if (!active || !result) return;
      const name = result.getText().trim();
      if (!name || name.length > 120 || /^(https?:|www\.)/i.test(name)) {
        setMessage("This QR does not contain a product name. Search by name instead.");
        return;
      }
      active = false;
      ctrl.stop();
      stopTracks();
      onQuery(name,true);
      setMode("result");
      setMessage("Select the size and texture of the honey you have in hand.");
    }).then(c => { controls = c; if (!active) { c.stop(); stopTracks(); } }).catch(() => {
      if (active) { setMode("search"); setMessage("Camera unavailable. Search by product name instead."); }
    });
    return () => { active = false; controls?.stop(); stopTracks(); };
  }, [mode, onQuery]);
  const back = () => {setMode("");onQuery("");setMessage("");};
  const actionStyle={minHeight:48,width:"100%",fontSize:16,whiteSpace:"normal",display:"flex",alignItems:"center",justifyContent:"center",gap:8};
  return <section id="nf-market-search" className="card" style={{padding:16,margin:"0 0 12px"}} aria-label="Scan and shop">
    {!giftScanOnly&&<h1 style={{margin:"0 0 12px",fontSize:25}}>Scan &amp; Shop</h1>}
    {!giftScanOnly&&<div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
      <button className={`btn ${mode==="scan"?"solid":""}`} type="button" aria-pressed={mode==="scan"} style={actionStyle} onClick={()=>{if(mode==="scan"){back();return;}onQuery("");setMessage("");setMode("scan");}}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M3 12h18"/></svg>Scan
      </button>
      <button className={`btn ${mode==="search"?"solid":""}`} type="button" aria-pressed={mode==="search"} style={actionStyle} onClick={()=>{setMessage("");onQuery(query);setMode("search");requestAnimationFrame(()=>input.current?.focus());}}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>Search
      </button>
    </div>}
    {mode==="scan" && <><video ref={video} autoPlay muted playsInline style={{width:"100%",maxHeight:230,marginTop:12,borderRadius:10}}/><p style={{fontSize:13}}>Point your camera at the product QR label.</p></>}
    {mode==="result"&&<p style={{fontSize:14,margin:"12px 0 0"}}><strong>Scanned:</strong> {query}</p>}
    {!giftScanOnly&&mode==="search" && <div style={{marginTop:12}}>
      <label htmlFor="nf-market-product-name" style={{fontSize:13,fontWeight:700}}>Product name</label>
      <input ref={input} id="nf-market-product-name" type="search" value={query} onChange={e=>{onQuery(e.target.value);setMessage("");}} placeholder="Search honey flavors..." style={{width:"100%",boxSizing:"border-box",padding:12,fontSize:16,border:"1px solid #D7C8B4",borderRadius:9,marginTop:6}}/>
    </div>}
    {!giftScanOnly&&mode && <button className="btn ghost" type="button" style={{minHeight:44,marginTop:4}} onClick={back}>← Back to options</button>}
    {message && <p role="status" style={{fontSize:13,margin:"8px 0 0"}}>{message}</p>}
    {status==="ready" && markets.length>1 && <label style={{display:"block",marginTop:12,fontSize:13}}>Choose your market <select style={{width:"100%",padding:10,fontSize:16}} value={selected?.id||""} onChange={e=>onSelect(e.target.value)}><option value="">Select market</option>{markets.map(m=><option key={m.id} value={m.id}>{m.venue.name}</option>)}</select></label>}
    {selected && <p style={{fontSize:12,margin:"10px 0 0"}}>Shopping at {selected.venue.name}</p>}
  </section>;
}
