export async function pdfUpload(file){
 if(!file||!file.name.toLowerCase().endsWith(".pdf")||file.size>1572864)throw Error("Select a PDF of 1.5 MB or less.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 let binary="";
 for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return {fileName:file.name,pdfBase64:btoa(binary)};
}
export function downloadPdf(result){
 const raw=atob(result.pdfBase64),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
 const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
 const a=document.createElement("a");a.href=url;a.download=result.fileName||"NectarFusions-enrollment.pdf";
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export const dollars=c=>(Number(c||0)/100).toLocaleString("en-US",{style:"currency",currency:"USD"});
export const statusText=r=>r.order?.paid?"Paid":r.order?.status==="cancelled"?"Cancelled":r.status==="ready_to_pay"?"Ready to pay":r.status==="declined"?"Declined":"Submitted — awaiting confirmation";
