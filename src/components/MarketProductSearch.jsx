import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";

export function MarketProductSearch({ query, scanned, onQuery, markets, selected, onSelect, status, giftScanOnly=false, autoScan=false, onGifts }) {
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
    const reader = new BrowserMultiFormatReader();
    reader.decodeFromVideoDevice(undefined, element, (result, _error, ctrl) => {
      if (!active || !result) return;
      const code = result.getText().trim();
      if (!code || code.length > 160) {setMessage("This label is not recognized.");return;}
      active = false;
      ctrl.stop();
      stopTracks();
      setMessage("Checking product label…");
      fetch("/.netlify/functions/market-lot-lookup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code})}).then(async response=>{
        const data=await response.json();
        if(response.ok&&data.lot){onQuery(data.lot.flavorName,true,data.lot);setMode("result");setMessage("Matched lot "+data.lot.code+".");return;}
        if(response.status===404&&!/^(https?:|www\.|NFOS[-_]|LEGACY[-_]|NF[-_]|[A-Z]+[-_]\d{6,})/i.test(code)&&!/^\d+$/.test(code)){
          onQuery(code,true);setMode("result");setMessage("Product name matched separately from lot tracking. Confirm size and texture.");return;
        }
        setMode("");setMessage(data.error||"This lot cannot be purchased. Ask a team member for help.");
      }).catch(()=>{setMode("");setMessage("Could not verify this lot. Please scan again.");});
    }).then(c => { controls = c; if (!active) { c.stop(); stopTracks(); } }).catch(() => {
      if (active) { setMode("search"); setMessage("Camera unavailable. Search by product name instead."); }
    });
    return () => { active = false; controls?.stop(); stopTracks(); };
  }, [mode, onQuery]);
  const back = () => {setMode("");onQuery("");setMessage("");};
  return <section id="nf-market-search" className={giftScanOnly?"card":"nf-market-launcher"} style={giftScanOnly?{padding:12,margin:"0 0 12px"}:undefined} aria-label="Scan and shop">
    {!giftScanOnly&&<h1>Scan &amp; Shop</h1>}
    {!giftScanOnly&&<div className="nf-market-actions">
      <button className="nf-market-action nf-market-scan" type="button" aria-pressed={mode==="scan"} onClick={()=>{if(mode==="scan"){back();return;}onQuery("");setMessage("");setMode("scan");}}>
        <svg width="39" height="39" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3M7 12h10"/></svg>
        <span>Scan a product</span>
      </button>
      <button className="nf-market-action" type="button" aria-pressed={mode==="search"} onClick={()=>{setMessage("");onQuery(query);setMode("search");requestAnimationFrame(()=>input.current?.focus());}}>
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg><span>Search products</span>
      </button>
      {onGifts&&<button className="nf-market-action" type="button" onClick={()=>{setMode("");setMessage("");onGifts();}}>
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8H7.5a2.5 2.5 0 1 1 2.5-2.5C10 7 12 8 12 8Zm0 0h4.5A2.5 2.5 0 1 0 14 5.5C14 7 12 8 12 8Z"/></svg><span>Holiday Gift Sets</span>
      </button>}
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
