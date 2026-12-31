import {supabase} from './supabase';
import {layouts} from './webOrder.mjs';
export async function call(action,payload={}){
 const headers={'Content-Type':'application/json'};
 if(action!=='submit'){
  const {data}=await supabase.auth.getSession();
  if(!data.session)throw Error('Please sign in again.');
  headers.Authorization='Bearer '+data.session.access_token;
 }
 const response=await fetch('/.netlify/functions/partner-web-orders',{method:'POST',headers,body:JSON.stringify({...payload,action}),cache:'no-store'});
 const body=await response.json().catch(()=>({error:'Please retry in a moment.'}));
 if(!response.ok||body.error)throw Error(body.error||'Request failed.');
 return body;
}
export const path=k=>'/partner-forms/'+k;
export const pageURL=(k,i)=>path(k)+i+'.webp';
export async function portalLink(email){
 const {error}=await supabase.auth.signInWithOtp({email,options:{shouldCreateUser:true,emailRedirectTo:location.origin+'/partner/login'}});
 if(error)throw error;
}
export async function download(row){
 const {jsPDF}=await import('jspdf');
 const pdf=new jsPDF({unit:'pt',format:'letter',compress:true});
 for(const [i,page] of layouts[row.kind].entries()){
  if(i)pdf.addPage();
  const image=new Image();image.src=pageURL(row.kind,i);await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=1530;canvas.height=1980;
  const ctx=canvas.getContext('2d');ctx.scale(2.5,2.5);ctx.drawImage(image,0,0,612,792);
  ctx.fillStyle='#102c20';
  for(const [name,x,y,w,h,opt] of page.fields){
   const value=row.fields[name];
   if(!value)continue;
   if(opt){if(opt===value){ctx.beginPath();ctx.arc(x+w/2,y+h/2,3.4,0,2*Math.PI);ctx.fill()}continue}
   let size=9,lines=[];
   do{
    ctx.font=size+'px Arial';lines=[''];
    for(const ch of value.replace(/\s+/g,' ')){
     if(ctx.measureText(lines.at(-1)+ch).width>w-6)lines.push('');
     lines[lines.length-1]+=ch;
    }
    if(lines.length*(size+1)<=h-1)break;
    size-=0.5;
   }while(size>3);
   lines.forEach((line,j)=>ctx.fillText(line,x+3,y+(h-lines.length*(size+1))/2+size+j*(size+1),w-6));
  }
  ctx.font='8px Arial';ctx.fillText('Submitted online   /   '+row.created_at.slice(0,10)+'   /   '+row.id,38,741);
  pdf.addImage(canvas.toDataURL('image/jpeg',.95),'JPEG',0,0,612,792);
 }
 pdf.save('NectarFusions_'+row.kind+'_'+row.id+'.pdf');
}
export function csv(rows){
 const keys=['id','created_at','kind','version','status',...new Set(rows.flatMap(r=>Object.keys(r.fields)))];
 const cell=value=>{
  let s=String(value??'');
  if(/^[\s\uFEFF]*[=+\-@]/.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
 };
 const data=[keys,...rows.map(r=>keys.map(k=>r[k]??r.fields[k]))].map(row=>row.map(cell).join(',')).join('\r\n');
 const a=document.createElement('a');a.download='NectarFusions_online_requests.csv';
 a.href=URL.createObjectURL(new Blob(['\ufeff',data],{type:'text/csv;charset=utf-8'}));a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}