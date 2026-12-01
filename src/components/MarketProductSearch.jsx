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
  return <section id="nf-market-search" className="card" style={{padding:16,margin:"16px 0",scrollMarginTop:90}} aria-label="Market checkout">
    <div className="eyebrow">NectarFusions · Scan &amp; Shop</div>
    <h1 style={{margin:"8px 0",fontSize:28}}>Shop at the market</h1>
    {status === "loading" ? <p role="status">Finding today's open markets…</p> : status === "error" ? <p role="alert">Market availability could not be checked. <button type="button" className="btn" onClick={()=>window.location.reload()}>Retry</button></p> : !markets.length ? <p role="status">No market is currently active. You can still search and add honey to your cart below. At checkout, choose an available pickup, delivery or shipping option.</p> : <>
      {markets.length > 1 ? <label style={{display:"block",marginBottom:12}}>Choose your market <select style={{width:"100%",padding:10,fontSize:16}} value={selected?.id || ""} onChange={e=>onSelect(e.target.value)}><option value="">Select market</option>{markets.map(m=><option key={m.id} value={m.id}>{m.venue.name}</option>)}</select></label> : <p>Shopping at {markets[0].venue.name}</p>}
    </>}
    <>
        <label htmlFor="nf-market-product-name" style={{display:"block",fontWeight:600,margin:"8px 0"}}>Find your honey by name</label>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <input id="nf-market-product-name" type="search" value={query} onChange={e=>{onQuery(e.target.value);setMessage("");}} placeholder="e.g. Madagascar Vanilla" style={{flex:"1 1 190px",minWidth:0,padding:12,fontSize:16}} />
          <button className="btn" type="button" onClick={()=>{setMessage("");setScanning(x=>!x);}}>{scanning?"Close camera":"Scan name"}</button>
          {query && <button className="btn" type="button" onClick={()=>{onQuery("");setMessage("");}}>Clear</button>}
        </div>
        {scanning && <video ref={video} autoPlay muted playsInline style={{width:"100%",maxHeight:240,marginTop:12}} />}
        {message && <p role="status">{message}</p>}
        <p style={{fontSize:13}}>Select your jar size and texture below, add as many honeys as you like, and pay using our regular checkout.</p>
    </>
  </section>;
}
