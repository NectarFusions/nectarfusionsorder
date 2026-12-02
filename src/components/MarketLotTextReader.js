// OCR is entirely local to the customer's device. Only the extracted lot ID
// is submitted to the existing exact-match lot lookup endpoint.
let libraryPromise;
function loadLibrary(){
  if(window.Tesseract?.createWorker)return Promise.resolve(window.Tesseract);
  if(!libraryPromise)libraryPromise=new Promise((resolve,reject)=>{
    const s=document.createElement("script");
    s.src="/lot-ocr-v1/tesseract.min.js";
    s.async=true;
    s.onload=()=>window.Tesseract?.createWorker?resolve(window.Tesseract):reject(Error("Text reader failed to load"));
    s.onerror=()=>reject(Error("Text reader unavailable"));
    document.head.appendChild(s);
  }).catch(error=>{libraryPromise=null;throw error;});
  return libraryPromise;
}

export function extractPrintedLot(text){
  // Keep letters and digits exact; normalize only whitespace and dash typography.
  // Reject multiple distinct identifiers instead of guessing which jar was intended.
  const cleaned=String(text||"").toUpperCase().replace(/[‐‑‒–—−]/g,"-");
  const re=/(?:^|[^A-Z0-9])NF\s*-\s*(\d{6})\s*-\s*([A-Z]{2,8})\s*-\s*(\d{2,4})(?![A-Z0-9])/g;
  const found=[...new Set(Array.from(cleaned.matchAll(re),m=>"NF-"+m[1]+"-"+m[2]+"-"+m[3]))];
  return found.length===1?found[0]:null;
}
// Reuse a single OCR engine between consecutive scans. Recreating a large WASM
// worker for every jar can exhaust mobile browser memory. Serialize operations.
let enginePromise=null,queue=Promise.resolve(),idleTimer,leases=0;
function deadline(promise,ms,message){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));
}
function resetEngine(expected){
  if(!expected||enginePromise!==expected)return;
  enginePromise=null;
  expected.then(worker=>worker.terminate()).catch(()=>{});
}
function scheduleIdle(){
  clearTimeout(idleTimer);
  if(!leases)idleTimer=setTimeout(()=>{if(!leases)resetEngine(enginePromise);},60000);
}
function getEngine(){
  if(enginePromise)return enginePromise;
  let expired=false;
  const pending=(async()=>{
    const lib=await loadLibrary();
    const root=window.location.origin+"/lot-ocr-v1";
    const worker=await lib.createWorker("eng",1,{workerPath:root+"/worker.min.js",corePath:root,langPath:root,workerBlobURL:false});
    if(expired){await worker.terminate();throw Error("Text reader initialization timed out");}
    try{
      await worker.setParameters({tessedit_pageseg_mode:"7",tessedit_char_whitelist:"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789- |",preserve_interword_spaces:"1",user_defined_dpi:"300"});
      if(expired)throw Error("Text reader initialization timed out");
      return worker;
    }catch(error){await worker.terminate();throw error;}
  })();
  const ready=deadline(pending,25000,"Text reader initialization timed out").catch(error=>{expired=true;if(enginePromise===ready)enginePromise=null;throw error;});
  enginePromise=ready;return ready;
}
export async function createLotTextReader(){
  clearTimeout(idleTimer);leases++;
  try{await getEngine();}catch(error){leases--;scheduleIdle();throw error;}
  let released=false;
  return {
    recognize(canvas){
      const task=queue.then(async()=>{
        if(released)throw Error("Scan closed");
        const current=getEngine(),worker=await current;
        if(released)throw Error("Scan closed");
        try{return await deadline(worker.recognize(canvas),12000,"Text recognition timed out");}
        catch(error){resetEngine(current);throw error;}
      });
      queue=task.catch(()=>{});
      return task;
    },
    async terminate(){
      if(released)return;
      released=true;leases--;scheduleIdle();
    }
  };
}
export async function readPrintedLot(worker,source,{video=false,variant=0}={}){
  const w=video?source.videoWidth:source.naturalWidth||source.width;
  const h=video?source.videoHeight:source.naturalHeight||source.height;
  if(!w||!h)return null;
  let x=0,y=0,cw=w,ch=h;
  if(video){
    // Match the centered on-screen guide to the object-fit:cover video.
    const vw=source.clientWidth,vh=source.clientHeight;
    if(!vw||!vh)return null;
    const scale=Math.max(vw/w,vh/h),visibleW=vw/scale,visibleH=vh/scale;
    const pass=variant%6;
    cw=visibleW*(pass===5?.99:.94);
    ch=visibleH*([.29,.39,.29,.29,.50,.39][pass]);
    x=(w-cw)/2;
    y=(h-ch)/2+(pass===2?visibleH*.10:pass===3?-visibleH*.10:0);
  }else{
    // For a photo of the complete label, try the lower printed line as well as center.
    const center=[.50,.76,.63,.88][variant%4];
    cw=w*.94;ch=h*.32;x=(w-cw)/2;
    y=Math.max(0,Math.min(h-ch,h*center-ch/2));
  }
  const canvas=document.createElement("canvas");
  const scale=Math.min(3,Math.max(.5,1400/cw)),pad=18;
  canvas.width=Math.round(cw*scale)+pad*2;
  canvas.height=Math.round(ch*scale)+pad*2;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)return null;
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality="high";
  ctx.filter=variant%2?"grayscale(1) contrast(1.65)":"grayscale(1)";
  ctx.drawImage(source,x,y,cw,ch,pad,pad,canvas.width-2*pad,canvas.height-2*pad);
  ctx.filter="none";
  const {data}=await worker.recognize(canvas);
  return extractPrintedLot(data?.text);
}
