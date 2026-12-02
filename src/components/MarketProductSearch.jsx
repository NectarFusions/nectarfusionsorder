import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";

export function MarketProductSearch({ query, scanned, onQuery, markets, selected, onSelect, status, giftScanOnly=false, autoScan=false, onGifts }) {
  const [mode, setMode] = useState(autoScan?"scan":query ? (scanned?"result":"search") : "");
  const [message, setMessage] = useState("");
  const [manualCode,setManualCode]=useState("");
  const [manualBusy,setManualBusy]=useState(false);
  const video = useRef(null);
  const input = useRef(null);
  const photo = useRef(null);
  const generation = useRef(0);
  const onQueryRef=useRef(onQuery);
  useEffect(()=>{onQueryRef.current=onQuery;},[onQuery]);
  const [cameras,setCameras]=useState([]);
  const [cameraId,setCameraId]=useState("");
  const [torchAvailable,setTorchAvailable]=useState(false);
  const [torchOn,setTorchOn]=useState(false);
  const trackRef=useRef(null);
  const readerForLots=()=>new BrowserMultiFormatReader(new Map([[DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.CODE_128]],[DecodeHintType.TRY_HARDER,true]]));
  async function lookupLot(result,valid){
    if(result.getBarcodeFormat()!==BarcodeFormat.CODE_128)throw Error("Scan the printed lot barcode, not a QR code.");
    return lookupCode(result.getText(),valid);
  }
  async function lookupCode(value,valid){
    const code=String(value||"").trim();
    if(!code||code.length>160)throw Error("Invalid lot barcode.");
    if(!valid())return;
    setMessage("Checking lot barcode…");
    const response=await fetch("/.netlify/functions/market-lot-lookup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code})});
    const data=await response.json();
    if(!valid())return;
    if(response.ok&&data.lot){onQueryRef.current(data.lot.flavorName,true,data.lot);if(valid()){setMode("");setMessage("");}return;}
    throw Error(data.error||"This lot cannot be purchased. Ask a team member for help.");
  }
  async function focusCamera(track){
    try{
      const caps=track?.getCapabilities?.();
      const focusMode=caps?.focusMode;
      if(Array.isArray(focusMode)&&focusMode.includes("continuous"))await track.applyConstraints({advanced:[{focusMode:"continuous"}]});
      else if(Array.isArray(focusMode)&&focusMode.includes("single-shot"))await track.applyConstraints({advanced:[{focusMode:"single-shot"}]});
    }catch{/* Some mobile browsers manage focus themselves. */}
  }
  useEffect(() => {
    if(mode!=="scan")return;
    let disposed=false,found=false,stream,timer;
    const run=++generation.current;
    const element=video.current;
    const valid=()=>!disposed&&generation.current===run;
    const stop=()=>{
      clearTimeout(timer);
      stream?.getTracks().forEach(t=>t.stop());
      if(element)element.srcObject=null;
      trackRef.current=null;
    };
    setTorchAvailable(false);setTorchOn(false);
    (async()=>{
      const device=cameraId?{deviceId:{exact:cameraId}}:{facingMode:{ideal:"environment"}};
      try{
        try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...device,width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}}});}
        catch(error){if(error.name==="NotAllowedError")throw error;stream=await navigator.mediaDevices.getUserMedia({audio:false,video:device});}
        if(!valid()){stop();return;}
        const track=stream.getVideoTracks()[0];
        trackRef.current=track;
        await focusCamera(track);
        if(!valid()){stop();return;}
        setTorchAvailable(Boolean(track.getCapabilities?.()?.torch));
        navigator.mediaDevices.enumerateDevices().then(list=>{if(valid())setCameras(list.filter(d=>d.kind==="videoinput"));}).catch(()=>{});
        // Decode the center of the actual preview, not unrelated labels above or below.
        // object-fit:cover crops the displayed video; map that region back to native pixels.
        const reader=readerForLots();
        const canvas=document.createElement("canvas");
        const context=canvas.getContext("2d",{willReadFrequently:true});
        if(!context)throw Error("Scanner canvas unavailable");
        element.srcObject=stream;
        await element.play();
        if(!valid()){stop();return;}
        let frame=0;
        const scan=()=>{
          if(!valid()||found)return;
          const w=element.videoWidth,h=element.videoHeight;
          const vw=element.clientWidth,vh=element.clientHeight;
          if(w&&h&&vw&&vh){
            const scale=Math.max(vw/w,vh/h);
            const visibleW=vw/scale,visibleH=vh/scale;
            // Vary the vertical stripe and enlargement to handle small dense Code 128 labels.
            const variant=frame++%4;
            const cw=Math.round(visibleW*.98),ch=Math.max(1,Math.round(visibleH*(variant===2?.52:.28)));
            const x=Math.round((w-cw)/2),y=Math.round((h-ch)/2+(variant===1?visibleH*.08:variant===3?-visibleH*.08:0));
            const outW=Math.min(2200,Math.max(1000,Math.round(cw*(variant===2?1:1.5))));
            const outH=Math.max(1,Math.round(ch*outW/cw));
            canvas.width=outW;canvas.height=outH;
            context.imageSmoothingEnabled=true;
            context.drawImage(element,x,y,cw,ch,0,0,outW,outH);
            try{
              const result=reader.decodeFromCanvas(canvas);
              if(result?.getBarcodeFormat()===BarcodeFormat.CODE_128){
                found=true;stop();
                lookupLot(result,valid).catch(error=>{if(valid()){setMode("idle");setMessage(error.message||"Could not verify this lot. Scan again.");}});
                return;
              }
            }catch{/* No readable barcode in this frame: try the next stripe. */}
          }
          timer=setTimeout(scan,140);
        };
        scan();
      }catch(error){
        stop();
        if(valid()&&!found){setMode("idle");setMessage("Camera unavailable. Try again or take a barcode photo.");}
      }
    })();
    return ()=>{disposed=true;generation.current++;stop();};
  },[mode,cameraId]);
  const switchCamera=()=>{
    const current=trackRef.current?.getSettings?.()?.deviceId||cameraId;
    const index=cameras.findIndex(d=>d.deviceId===current);
    if(cameras.length>1){setCameraId(cameras[(index+1)%cameras.length].deviceId);setMessage("");}
  };
  const toggleTorch=async()=>{
    try{await trackRef.current?.applyConstraints({advanced:[{torch:!torchOn}]});setTorchOn(v=>!v);}catch{setMessage("Flashlight is unavailable on this camera.");}
  };
  const takePhoto=()=>{setMode("photo");setMessage("");photo.current?.click();};
  const readPhoto=async(e)=>{
    const file=e.target.files?.[0];e.target.value="";
    if(!file)return;
    const run=++generation.current;
    const valid=()=>generation.current===run;
    const url=URL.createObjectURL(file);
    setMode("photo");setMessage("Reading barcode photo…");
    try{const result=await readerForLots().decodeFromImageUrl(url);await lookupLot(result,valid);}
    catch(error){if(valid()){setMode("idle");setMessage("Could not read or verify this barcode. Keep the bars sharp and fully visible, then try again.");}}
    finally{URL.revokeObjectURL(url);}
  };
  const submitManual=async(e)=>{
    e.preventDefault();
    if(manualBusy||!manualCode.trim())return;
    const run=++generation.current;
    const valid=()=>generation.current===run;
    setManualBusy(true);setMessage("");
    try{await lookupCode(manualCode,valid);}
    catch(error){if(valid())setMessage(error.message||"Could not verify this lot.");}
    finally{setManualBusy(false);}
  };
  const back = () => {generation.current++;setMode("");onQuery("");setMessage("");setManualBusy(false);};
  return <section id="nf-market-search" className={giftScanOnly?"card":"nf-market-launcher"} style={giftScanOnly?{padding:12,margin:"0 0 12px"}:undefined} aria-label="Scan and shop">
    {!giftScanOnly&&<h1>Scan &amp; Shop</h1>}
    {!giftScanOnly&&<div className="nf-market-actions">
      <button className="nf-market-action nf-market-scan" type="button" aria-pressed={mode==="scan"} onClick={()=>{if(mode==="scan"){back();return;}onQuery("");setMessage("");setMode("scan");}}>
        <svg width="39" height="39" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3M7 12h10"/></svg>
        <span>Scan a product</span>
      </button>
      <button className="nf-market-action" type="button" aria-pressed={mode==="search"} onClick={()=>{generation.current++;setMessage("");onQuery(query);setMode("search");requestAnimationFrame(()=>input.current?.focus());}}>
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg><span>Search products</span>
      </button>
      {onGifts&&<button className="nf-market-action" type="button" onClick={()=>{setMode("");setMessage("");onGifts();}}>
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8H7.5a2.5 2.5 0 1 1 2.5-2.5C10 7 12 8 12 8Zm0 0h4.5A2.5 2.5 0 1 0 14 5.5C14 7 12 8 12 8Z"/></svg><span>Holiday Gift Sets</span>
      </button>}
    </div>}
    <input ref={photo} type="file" accept="image/*" capture="environment" onChange={readPhoto} style={{display:"none"}} aria-label="Take a photo of the printed lot barcode"/>
    {mode==="scan" && <div style={{marginTop:12}}>
      <div style={{position:"relative",width:"100%",aspectRatio:"2.4 / 1",overflow:"hidden",borderRadius:12,background:"#171717",isolation:"isolate"}}>
        <video ref={video} autoPlay muted playsInline onClick={()=>focusCamera(trackRef.current)} style={{display:"block",width:"100%",height:"100%",maxWidth:"none",maxHeight:"none",objectFit:"cover",objectPosition:"center",borderRadius:0}}/>
        <div aria-hidden="true" style={{position:"absolute",inset:"20% 7%",border:"2px solid #fff",borderRadius:8,pointerEvents:"none",boxShadow:"0 0 0 80px rgba(0,0,0,.18)"}}><div style={{position:"absolute",top:"50%",left:0,right:0,height:1,background:"#e25a48",opacity:.85}}/></div>
      </div>
      <p style={{fontSize:13,lineHeight:1.5,margin:"10px 0"}}>Center one barcode inside the rectangle, including the white space at both ends. Hold steady and move back slightly if blurry.</p>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button className="btn ghost" type="button" style={{minHeight:44}} onClick={()=>focusCamera(trackRef.current)}>Refocus</button>
        {cameras.length>1&&<button className="btn ghost" type="button" style={{minHeight:44}} onClick={switchCamera}>Switch camera</button>}
        {torchAvailable&&<button className="btn ghost" type="button" style={{minHeight:44}} onClick={toggleTorch}>{torchOn?"Flashlight off":"Flashlight on"}</button>}
        <button className="btn ghost" type="button" style={{minHeight:44}} onClick={takePhoto}>Take barcode photo</button>
        <button className="btn ghost" type="button" style={{minHeight:44}} onClick={()=>{setMode("manual");setMessage("");}}>Enter lot number</button>
      </div>
    </div>}
    {(mode==="idle"||mode==="photo")&&<div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button className="btn" type="button" onClick={()=>{generation.current++;setMode("scan");setMessage("");}}>Try scanner again</button><button className="btn ghost" type="button" onClick={takePhoto}>Take barcode photo</button></div>}
    {mode==="idle"&&<button type="button" className="btn ghost" onClick={()=>{setMode("manual");setMessage("");}}>Enter lot number</button>}
    {mode==="manual"&&<form onSubmit={submitManual} style={{marginTop:12}}><label htmlFor="nf-manual-lot">Enter the lot number printed below the barcode</label><input id="nf-manual-lot" value={manualCode} onChange={e=>setManualCode(e.target.value)} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="NF-261201-LEM-03" style={{width:"100%",boxSizing:"border-box",padding:12,fontSize:16,margin:"8px 0",border:"1px solid #D7C8B4",borderRadius:9}}/><button type="submit" className="btn solid" disabled={manualBusy||!manualCode.trim()} style={{width:"100%",minHeight:44}}>{manualBusy?"Checking…":"Find product"}</button><button className="btn ghost" type="button" onClick={()=>{generation.current++;setMode("scan");setManualBusy(false);setMessage("");}}>Back to scanner</button></form>}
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
