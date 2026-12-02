import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType, Code128Reader, BitArray } from "@zxing/library";
import { createLotTextReader, readPrintedLot } from "./MarketLotTextReader";

// Load a separate ZBar decoder only when a shopper uses the camera.
// All frame processing stays on the device.
let zbarModule;
function loadZbar(){return zbarModule ||= import("@undecaf/zbar-wasm");}
async function decodeZbar(source, variant=0){
  const {scanImageData}=await loadZbar();
  const w=source.width,h=source.height;
  if(!w||!h)return null;
  const c=document.createElement("canvas");
  // Preserve quiet zones, and upscale the original luminance without thresholding.
  const crop=variant%3===0?.84:variant%3===1?.96:1;
  const width=Math.round(w*crop),height=Math.max(1,Math.round(h*(variant%2===0?.64:.94)));
  const scale=Math.min(2,1800/width),pad=Math.round(width*scale*.06);
  c.width=Math.round(width*scale)+2*pad;
  c.height=Math.round(height*scale);
  const ctx=c.getContext("2d",{willReadFrequently:true});
  if(!ctx)return null;
  ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  ctx.drawImage(source,(w-width)/2,(h-height)/2,width,height,pad,0,c.width-2*pad,c.height);
  const symbols=await scanImageData(ctx.getImageData(0,0,c.width,c.height));
  const codes=[...new Set(symbols.filter(x=>x.type===128||/CODE.?128/i.test(x.typeName||"")).map(x=>x.decode()).filter(Boolean))];
  // Never select a random product if multiple labels are present.
  return codes.length===1?{getBarcodeFormat:()=>BarcodeFormat.CODE_128,getText:()=>codes[0]}:null;
}

// A second Code 128 decoder bypasses the generic image thresholding pipeline.
// Average a few rows to suppress sensor noise, then use local contrast to find bars.
function decodeLinear(canvas, context, curved=false) {
  const w=canvas.width,h=canvas.height;
  if(w<100||h<8)return null;
  const data=context.getImageData(0,0,w,h).data;
  const reader=new Code128Reader();
  const hints=new Map([[DecodeHintType.TRY_HARDER,true]]);
  for(const fraction of curved?[.5,.38,.62,.25,.75,.88]:[.5,.32,.68,.18,.82,.75,.88]){
    const y=Math.round((h-1)*fraction);
    const radius=Math.min(3,y,h-1-y);
    const profile=new Float32Array(w);
    for(let x=0;x<w;x++){
      let v=0;
      for(let dy=-radius;dy<=radius;dy++){
        const i=((y+dy)*w+x)*4;
        v+=.299*data[i]+.587*data[i+1]+.114*data[i+2];
      }
      profile[x]=v/(2*radius+1);
    }
    // A cylindrical jar compresses the barcode modules near its sides.
    // Try several inverse cylindrical projections, without altering the decoded ID.
    const profiles=curved?[]:[profile];
    if(curved){
      // Locate the dense bar band from local horizontal transitions.
      const edges=[];
      for(let x=2;x<w-2;x++)if(Math.abs(profile[x+2]-profile[x-2])>22)edges.push(x);
      const center=edges.length>20?(edges[Math.floor(edges.length*.04)]+edges[Math.floor(edges.length*.96)])/2:(w-1)/2;
      const half=edges.length>20?Math.max(w*.20,(edges[Math.floor(edges.length*.96)]-edges[Math.floor(edges.length*.04)])/2):w*.36;
      for(const angle of [.45,.7,.95,1.15]){
        const projected=new Float32Array(w);
        const sin=Math.sin(angle);
        for(let x=0;x<w;x++){
          const t=(x-center)/half;
          // Continue linearly outside the barcode band to preserve quiet zones.
          const magnitude=Math.abs(t);
          const src=center+Math.sign(t)*half*(magnitude<=1?Math.sin(angle*magnitude)/sin:1+(magnitude-1)*angle*Math.cos(angle)/sin);
          const k=Math.max(0,Math.min(w-1,src)),i=Math.floor(k);
          projected[x]=profile[i]*(1-(k-i))+profile[Math.min(i+1,w-1)]*(k-i);
        }
        profiles.push(projected);
      }
    }
    for(const row of profiles){
    // Uniform scanlines also work when the jar's label is well lit but fine bars
    // are blurred. Interpolate each row and try several global contrast levels.
    const sorted=Array.from(row).sort((a,b)=>a-b);
    const dark=sorted[Math.floor(w*.12)],light=sorted[Math.floor(w*.88)];
    if(light-dark>20){
      const scale=2,pad=Math.max(20,Math.round(w*.05))*scale;
      for(const fraction of [.5,.42,.58]){
        const bits=new BitArray(w*scale+2*pad);
        const threshold=dark+(light-dark)*fraction;
        for(let x=0;x<w*scale;x++){
          const p=x/scale,k=Math.floor(p),v=row[k]*(1-(p-k))+row[Math.min(w-1,k+1)]*(p-k);
          if(v<threshold)bits.set(x+pad);
        }
        try{return reader.decodeRow(y,bits,hints);}catch{}
        bits.reverse();
        try{return reader.decodeRow(y,bits,hints);}catch{}
      }
    }
    for(const windowSize of [Math.max(14,Math.round(w/50)),Math.max(22,Math.round(w/24))]){
      const lows=new Float32Array(w),highs=new Float32Array(w);
      for(let x=0;x<w;x++){
        let low=255,high=0;
        for(let j=Math.max(0,x-windowSize);j<=Math.min(w-1,x+windowSize);j++){
          low=Math.min(low,row[j]);high=Math.max(high,row[j]);
        }
        lows[x]=low;highs[x]=high;
      }
      for(const fraction of [.5,.40,.60]){
        // Padding is outside the sampled frame; never discard actual bars.
        const padding=Math.max(20,Math.round(w*.045));
        const bits=new BitArray(w+padding*2);
        for(let x=0;x<w;x++)if(highs[x]-lows[x]>12&&row[x]<lows[x]+(highs[x]-lows[x])*fraction)bits.set(x+padding);
        try{return reader.decodeRow(y,bits,hints);}catch{}
        bits.reverse();
        try{return reader.decodeRow(y,bits,hints);}catch{}
      }
    }
    }
  }
  return null;
}


export function MarketProductSearch({ query, scanned, onQuery, markets, selected, onSelect, status, giftScanOnly=false, autoScan=false, onGifts }) {
  const [mode, setMode] = useState(autoScan?"scan":query ? (scanned?"result":"search") : "");
  const [message, setMessage] = useState("");
  const [scanMethod,setScanMethod]=useState("text");
  const [scanAttempt,setScanAttempt]=useState(0);
  const [detectedLot,setDetectedLot]=useState("");
  const confirmRef=useRef(null);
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
    let disposed=false,found=false,stream,timer,ocrWorker;
    const run=++generation.current;
    const element=video.current;
    const valid=()=>!disposed&&generation.current===run;
    const stop=()=>{
      clearTimeout(timer);
      if(ocrWorker){const worker=ocrWorker;ocrWorker=null;worker.terminate().catch(()=>{});}
      stream?.getTracks().forEach(t=>t.stop());
      if(element)element.srcObject=null;
      trackRef.current=null;
    };
    setTorchAvailable(false);setTorchOn(false);setDetectedLot("");
    confirmRef.current=null;
    (async()=>{
      const device=cameraId?{deviceId:{exact:cameraId}}:{facingMode:{ideal:"environment"}};
      try{
        try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...device,width:{ideal:3840},height:{ideal:2160},frameRate:{ideal:15}}});}
        catch(error){if(error.name==="NotAllowedError")throw error;stream=await navigator.mediaDevices.getUserMedia({audio:false,video:device});}
        if(!valid()){stop();return;}
        const track=stream.getVideoTracks()[0];
        trackRef.current=track;
        track.addEventListener("ended",()=>{if(valid()&&!found){stop();setMode("idle");setMessage("Camera disconnected. Tap Try scanner again.");}},{once:true});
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
        if(scanMethod==="text"){
          setMessage("Starting lot number reader…");
          try{
            const worker=await createLotTextReader();
            if(!valid()){await worker.terminate();return;}
            ocrWorker=worker;
          }catch(error){
            if(valid()){stop();setMode("idle");setMessage("Text reader unavailable. Try the barcode or enter the lot number.");}
            return;
          }
          let lastCode=null,lastSeen=0,reads=0,failures=0;
          const accept=async(code)=>{
            if(!valid()||found)return;
            found=true;confirmRef.current=null;stop();setDetectedLot("");
            try{await lookupCode(code,valid);}
            catch(error){if(valid()){setMode("idle");setMessage(error.message||"Could not verify this lot.");}}
          };
          confirmRef.current=accept;
          setMessage("Center the printed NF lot number in the box.");
          const read=async()=>{
            if(!valid()||found||!ocrWorker)return;
            try{
              const code=await readPrintedLot(ocrWorker,element,{video:true,variant:frame++});
              if(!valid()||found)return;
              failures=0;
              if(code){
                const now=Date.now();
                reads=code===lastCode&&now-lastSeen<15000?reads+1:1;
                lastCode=code;lastSeen=now;setDetectedLot(code);
                setMessage("Reading "+code+"…");
                if(reads>=2){await accept(code);return;}
              }else if(Date.now()-lastSeen>15000){lastCode=null;reads=0;setDetectedLot("");setMessage("Center the printed NF lot number in the box.");}
            }catch(error){
              if(!valid())return;
              failures++;
              if(failures>=2){stop();setMode("idle");setMessage("Text reader interrupted. Tap Try scanner again to restart.");return;}
              setMessage("Recovering the text reader…");
            }
            if(valid()&&!found)timer=setTimeout(read,250);
          };
          read();return;
        }
        loadZbar().catch(()=>{});
        let nativeDetector=null;
        try{if(typeof globalThis.BarcodeDetector==="function")nativeDetector=new globalThis.BarcodeDetector({formats:["code_128"]});}catch{}
        setMessage("Looking for a Code 128 lot barcode…");
        const scan=async()=>{
          if(!valid()||found)return;
          const w=element.videoWidth,h=element.videoHeight;
          const vw=element.clientWidth,vh=element.clientHeight;
          if(w&&h&&vw&&vh){
            const scale=Math.max(vw/w,vh/h);
            const visibleW=vw/scale,visibleH=vh/scale;
            // Vary the vertical stripe and enlargement to handle small dense Code 128 labels.
            const variant=frame++%5;
            const cw=Math.round(visibleW*.99),ch=Math.max(1,Math.round(visibleH*(variant===2?.65:variant===4?.9:.32)));
            const x=Math.round((w-cw)/2),y=Math.round((h-ch)/2+(variant===1?visibleH*.08:variant===3?-visibleH*.08:0));
            const outW=Math.min(2600,Math.max(1200,Math.round(cw*(variant===2?1:1.3))));
            const outH=Math.max(1,Math.round(ch*outW/cw));
            canvas.width=outW;canvas.height=outH;
            context.imageSmoothingEnabled=true;
            context.drawImage(element,x,y,cw,ch,0,0,outW,outH);
            try{
              let result=null;
              try{result=await decodeZbar(canvas,variant);}catch{}
              if(!valid()||found)return;
              if(!result)try{result=reader.decodeFromCanvas(canvas);}catch{}
              if(!result && nativeDetector){try{const hits=await nativeDetector.detect(canvas);const hit=hits.find(h=>h.format==="code_128"&&h.rawValue);if(hit)result={getBarcodeFormat:()=>BarcodeFormat.CODE_128,getText:()=>hit.rawValue};}catch{}}
              if(!result && variant===4)result=decodeLinear(canvas,context);
              if(!valid()||found)return;
              if(result?.getBarcodeFormat()===BarcodeFormat.CODE_128){
                found=true;stop();
                lookupLot(result,valid).catch(error=>{if(valid()){setMode("idle");setMessage(error.message||"Could not verify this lot. Scan again.");}});
                return;
              }
            }catch{/* No readable barcode in this frame: try the next stripe. */}
          }
          if(valid()&&!found)timer=setTimeout(scan,200);
        };
        scan();
      }catch(error){
        stop();
        if(valid()&&!found){setMode("idle");setMessage("Camera unavailable. Try again or take a barcode photo.");}
      }
    })();
    return ()=>{disposed=true;generation.current++;confirmRef.current=null;stop();};
  },[mode,cameraId,scanMethod,scanAttempt]);
  useEffect(()=>{
    if(mode!=="scan")return;
    const resume=()=>{if(document.visibilityState==="visible")setScanAttempt(n=>n+1);};
    document.addEventListener("visibilitychange",resume);
    return ()=>document.removeEventListener("visibilitychange",resume);
  },[mode]);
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
    setMode("photo");setMessage(scanMethod==="text"?"Reading lot number photo…":"Reading barcode photo…");
    let photoWorker;
    try{
      if(scanMethod==="text"){
        photoWorker=await createLotTextReader();
        const image=new Image();image.src=url;await image.decode();
        const counts=new Map();
        for(let variant=0;variant<4&&valid();variant++){
          const code=await readPrintedLot(photoWorker,image,{variant});
          if(!code)continue;
          counts.set(code,(counts.get(code)||0)+1);
        }
        const codes=[...counts.keys()];
        if(valid()&&codes.length===1){setManualCode(codes[0]);setMode("manual");setMessage("Confirm the printed lot number, then tap Find product.");return;}
        if(!valid())return;
        throw Error("Could not read a unique printed lot number.");
      }
      const reader=readerForLots();
      let result=null;
      try{result=await reader.decodeFromImageUrl(url);}catch{}
      if(!result&&valid()){
        const image=new Image();
        image.src=url;
        await image.decode();
        const canvas=document.createElement("canvas");
        const context=canvas.getContext("2d",{willReadFrequently:true});
        for(const crop of [1,.8,.55]){
          if(!context||!valid()||result)break;
          const width=image.naturalWidth,height=image.naturalHeight*crop;
          const scale=Math.min(1,2600/width);
          canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
          context.drawImage(image,0,(image.naturalHeight-height)/2,width,height,0,0,canvas.width,canvas.height);
          for(let v=0;v<3&&!result&&valid();v++){try{result=await decodeZbar(canvas,v);}catch{}}
          if(!result)try{result=reader.decodeFromCanvas(canvas);}catch{}
          if(!result)result=decodeLinear(canvas,context);
          if(!result)result=decodeLinear(canvas,context,true);
        }
      }
      if(!result)throw Error("Barcode not decoded");
      await lookupLot(result,valid);
    }
    catch(error){if(valid()){setMode("idle");setMessage(scanMethod==="text"?"Could not read the printed lot number. Center the text and try again.":"Could not read or verify this barcode. Keep the bars sharp and fully visible, then try again.");}}
    finally{if(photoWorker)await photoWorker.terminate().catch(()=>{});URL.revokeObjectURL(url);}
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
    <input ref={photo} type="file" accept="image/*" capture="environment" onChange={readPhoto} style={{display:"none"}} aria-label="Take a photo of the printed lot number or barcode"/>
    {mode==="scan" && <div style={{marginTop:12}}>
      <div style={{position:"relative",width:"100%",aspectRatio:"2.4 / 1",overflow:"hidden",borderRadius:12,background:"#171717",isolation:"isolate"}}>
        <video ref={video} autoPlay muted playsInline onClick={()=>focusCamera(trackRef.current)} style={{display:"block",width:"100%",height:"100%",maxWidth:"none",maxHeight:"none",objectFit:"cover",objectPosition:"center",borderRadius:0}}/>
        <div aria-hidden="true" style={{position:"absolute",inset:scanMethod==="text"?"36% 5%":"20% 7%",border:"2px solid #fff",borderRadius:8,pointerEvents:"none",boxShadow:"0 0 0 80px rgba(0,0,0,.18)"}}>{scanMethod==="barcode"&&<div style={{position:"absolute",top:"50%",left:0,right:0,height:1,background:"#e25a48",opacity:.85}}/>}</div>
      </div>
      <p style={{fontSize:13,lineHeight:1.5,margin:"10px 0"}}>{scanMethod==="text"?"Point the camera at the printed lot number below the barcode (for example NF-261201-LEM-03). Center the entire number inside the box and hold steady.":"Face the label straight toward the camera. Tilt the jar slightly to remove glare, and keep both ends of the barcode visible."}</p>
      <p style={{fontSize:11,color:"#666",margin:"4px 0"}}>{scanMethod==="text"?"Lot number scanner · v7":"Barcode backup · v7"}</p>
      {scanMethod==="text"&&detectedLot&&<div style={{padding:10,margin:"8px 0",border:"1px solid #ccc",borderRadius:8}}><p style={{margin:"0 0 8px"}}>Check the detected lot: <strong>{detectedLot}</strong></p><button type="button" className="btn solid" style={{width:"100%",minHeight:44}} onClick={()=>confirmRef.current?.(detectedLot)}>Confirm lot &amp; add</button></div>}
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button className="btn ghost" type="button" style={{minHeight:44}} onClick={()=>setScanAttempt(n=>n+1)}>Restart scanner</button>
        <button className="btn ghost" type="button" style={{minHeight:44}} onClick={()=>focusCamera(trackRef.current)}>Refocus</button>
        {cameras.length>1&&<button className="btn ghost" type="button" style={{minHeight:44}} onClick={switchCamera}>Switch camera</button>}
        {torchAvailable&&<button className="btn ghost" type="button" style={{minHeight:44}} onClick={toggleTorch}>{torchOn?"Flashlight off":"Flashlight on"}</button>}
        <button className="btn ghost" type="button" style={{minHeight:44}} onClick={()=>{setScanMethod(m=>m==="text"?"barcode":"text");setMessage("");}}>{scanMethod==="text"?"Scan barcode instead":"Read printed lot instead"}</button>
        <button className="btn ghost" type="button" style={{minHeight:44}} onClick={takePhoto}>Take label photo</button>
        <button className="btn ghost" type="button" style={{minHeight:44}} onClick={()=>{setMode("manual");setMessage("");}}>Enter lot number</button>
      </div>
    </div>}
    {(mode==="idle"||mode==="photo")&&<div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button className="btn" type="button" onClick={()=>{generation.current++;setMode("scan");setMessage("");}}>Try scanner again</button><button className="btn ghost" type="button" onClick={takePhoto}>Take label photo</button><button className="btn ghost" type="button" onClick={()=>{setScanMethod(m=>m==="text"?"barcode":"text");setMode("scan");setMessage("");}}>{scanMethod==="text"?"Scan barcode instead":"Read printed lot instead"}</button></div>}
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
