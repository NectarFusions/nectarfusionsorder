import { useEffect, useRef, useState } from "react";
import { BrowserQRCodeReader } from "@zxing/browser";

export function MarketProductSearch({ query, onQuery, markets, selected, onSelect, status }) {
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState("");
  const video = useRef(null);
  useEffect(() => {
    if (!scanning) return;
    let active = true, controls;
    const reader = new BrowserQRCodeReader();
    reader.decodeFromVideoDevice(undefined, video.current, (result, _error, ctrl) => {
      if (!active || !result) return;
      const name = result.getText().trim();
      if (!name || name.length > 120 || /^(https?:|www\.)/i.test(name)) {
        setMessage("This QR does not contain a product name. Search by name instead.");
        return;
      }
      active = false;
      ctrl.stop();
      onQuery(name);
      setScanning(false);
      setMessage("Choose the size and texture, then add the honey below.");
    }).then(c => { controls = c; if (!active) c.stop(); }).catch(() => {
      if (active) { setScanning(false); setMessage("Camera unavailable. Type the product name instead."); }
    });
    return () => { active = false; controls?.stop(); };
  }, [scanning, onQuery]);
  return <section id="nf-market-search" className="card" style={{padding:18,margin:"0 0 12px"}} aria-label="Scan and shop">
    <h1 style={{margin:"0 0 16px",fontSize:27}}>Scan &amp; Shop</h1>
    <button className="btn solid" type="button" style={{width:"100%",padding:"18px 12px",fontSize:17,display:"flex",alignItems:"center",justifyContent:"center",gap:10}} onClick={()=>{setMessage("");setScanning(x=>!x);}}>
      <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M3 12h18"/></svg>
      {scanning?"Close scanner":"Scan product"}
    </button>
    {scanning && <><video ref={video} autoPlay muted playsInline style={{width:"100%",maxHeight:260,marginTop:12,borderRadius:10}}/><p style={{fontSize:13}}>Point your camera at the product's QR label.</p></>}
    {message && <p role="status" style={{fontSize:13}}>{message}</p>}
    <label htmlFor="nf-market-product-name" style={{display:"block",fontWeight:600,margin:"18px 0 8px"}}>Search products</label>
    <div style={{display:"flex",gap:8}}>
      <input id="nf-market-product-name" type="search" value={query} onChange={e=>{onQuery(e.target.value);setMessage("");}} placeholder="Search by product name..." style={{width:"100%",minWidth:0,padding:12,fontSize:16,border:"1px solid #D7C8B4",borderRadius:9}}/>
      {query && <button className="btn" type="button" onClick={()=>{onQuery("");setMessage("");}}>Clear</button>}
    </div>
    {status==="ready" && markets.length>1 && <label style={{display:"block",marginTop:12,fontSize:13}}>Choose your market <select style={{width:"100%",padding:10,fontSize:16}} value={selected?.id||""} onChange={e=>onSelect(e.target.value)}><option value="">Select market</option>{markets.map(m=><option key={m.id} value={m.id}>{m.venue.name}</option>)}</select></label>}
    {selected && <p style={{fontSize:12,margin:"10px 0 0"}}>Shopping at {selected.venue.name}</p>}
  </section>;
}
