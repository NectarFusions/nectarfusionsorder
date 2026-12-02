// Fetch pinned, self-hosted OCR runtime assets at build time. No camera frames
// or customer data are sent to a third-party OCR service.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const output=resolve("public/lot-ocr-v1");
const tmp=mkdtempSync(join(tmpdir(),"nf-lot-ocr-"));
mkdirSync(output,{recursive:true});
try {
  const groups=[
    ["tesseract.js@6.0.1",["dist/tesseract.min.js","dist/worker.min.js"]],
    ["tesseract.js-core@6.0.0",["tesseract-core-lstm.wasm.js","tesseract-core-simd-lstm.wasm.js","tesseract-core-lstm.wasm","tesseract-core-simd-lstm.wasm"]],
    ["@tesseract.js-data/eng@1.0.0",["4.0.0_best_int/eng.traineddata.gz"]]
  ];
  for(const [spec,files] of groups){
    const meta=JSON.parse(execFileSync("npm",["pack",spec,"--ignore-scripts","--json","--pack-destination",tmp],{encoding:"utf8",maxBuffer:4*1024*1024}))[0];
    const extract=mkdtempSync(join(tmp,"pkg-"));
    execFileSync("tar",["-xzf",join(tmp,meta.filename),"-C",extract]);
    for(const file of files){
      const src=join(extract,"package",file);
      if(!existsSync(src))throw Error("Missing pinned OCR asset: "+file);
      copyFileSync(src,join(output,file.split("/").pop()));
    }
    const license=join(extract,"package","LICENSE");
    if(existsSync(license))copyFileSync(license,join(output,spec.replace(/[^a-z0-9.-]/gi,"-")+".LICENSE"));
  }
  console.log("Prepared self-hosted lot OCR assets");
} finally {rmSync(tmp,{recursive:true,force:true});}
