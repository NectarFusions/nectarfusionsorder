import {useCallback,useEffect,useState} from "react";
import * as api from "../lib/api";
import {RecipeSheet} from "./CommunityRecipePage";
import "./CommunityRecipe.css";

const STATES=["pending","selected","declined","archived"];
async function request(params={}, body=null){
  const session=await api.session();
  if(!session?.access_token) throw new Error("Admin sign-in is required.");
  const response=await fetch("/.netlify/functions/recipe-admin?"+new URLSearchParams(params),{
    method:body?"POST":"GET",
    headers:{Authorization:"Bearer "+session.access_token,...(body?{"Content-Type":"application/json"}:{})},
    body:body?JSON.stringify(body):undefined
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Recipe request failed.");
  return data;
}
function date(value){return value?new Date(value).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Detroit"}):"—";}
function exportRecipe(recipe) {
  const {image_urls,image_paths,contact_email,contributor_name,comments,admin_notes,reviewed_by,...publicFields}=recipe;
  const blob=new Blob([JSON.stringify(publicFields,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="nectarfusions-recipe-"+recipe.id+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function AdminCommunityRecipes({readOnly=false}){
  const [filter,setFilter]=useState("pending"),[page,setPage]=useState(0),[items,setItems]=useState([]),[count,setCount]=useState(0);
  const [recipe,setRecipe]=useState(null),[status,setStatus]=useState("pending"),[notes,setNotes]=useState("");
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{const data=await request({status:filter,page:String(page)});setItems(data.recipes||[]);setCount(data.count||0);}
    catch(e){setError(e.message);setItems([]);setCount(0);}
    finally{setLoading(false);}
  },[filter,page]);
  useEffect(()=>{load();},[load]);
  async function open(id){
    setBusy(true);setMessage("");setError("");
    try{const data=await request({id});setRecipe(data.recipe);setStatus(data.recipe.status);setNotes(data.recipe.admin_notes||"");}
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  async function save(){
    if(readOnly)return;
    setBusy(true);setError("");setMessage("");
    try{await request({}, {id:recipe.id,status,notes});const data=await request({id:recipe.id});setRecipe(data.recipe);setMessage("Review saved. Nothing has been published.");}
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  function back(){
    setRecipe(null);setMessage("");load();
  }
  return <section className="cr-admin">
    <div className="cr-admin-intro"><div><h2>Community Cookbook</h2><p className="cr-muted">Review customer recipes, choose cookbook candidates and keep each submission as its own recipe page.</p></div><a className="cr-secondary" href="/submit-recipe" target="_blank" rel="noreferrer">Open public submission page ↗</a></div>
    {error&&<div className="cr-error" role="alert">{error}</div>}
    {recipe?<div className="cr-admin-detail">
      <div className="cr-admin-actions"><button className="cr-secondary" onClick={back} disabled={busy}>← Back to submissions</button><button className="cr-secondary" onClick={()=>window.print()}>Print / save recipe PDF</button><button className="cr-secondary" onClick={()=>exportRecipe(recipe)}>Export recipe data</button></div>
      <RecipeSheet recipe={recipe} photos={recipe.image_urls||[]} privateView/>
      <div className="cr-admin-meta"><h3>Contributor and permission</h3><div><strong>Contact:</strong> {recipe.contributor_name} · {recipe.contact_email}</div><div><strong>Publication credit:</strong> {recipe.credit_name}</div><div><strong>Submitted:</strong> {date(recipe.created_at)}</div><div><strong>Permission recorded:</strong> {date(recipe.consent_at)} ({recipe.consent_version})</div>
        {recipe.image_urls?.filter(Boolean).length>0&&<div className="cr-admin-actions">{recipe.image_urls.map((url,i)=>url&&<a className="cr-secondary" key={i} href={url} target="_blank" rel="noreferrer">Open photo {i+1} ↗</a>)}</div>}
      </div>
      <div className="cr-admin-meta"><h3>Editorial review</h3><label>Review status<select value={status} disabled={busy||readOnly} onChange={e=>setStatus(e.target.value)}>{STATES.map(s=><option key={s} value={s}>{s==="selected"?"Selected for cookbook":s[0].toUpperCase()+s.slice(1)}</option>)}</select></label><label>Private editorial notes<textarea rows={4} maxLength={5000} value={notes} onChange={e=>setNotes(e.target.value)} disabled={busy||readOnly}/></label>
        <p className="cr-muted">Selecting a recipe marks it for your cookbook. It does not publish it to the website or notify the contributor.</p><button className="cr-primary" onClick={save} disabled={busy||readOnly}>{busy?"Saving…":"Save review"}</button>{message&&<p role="status">{message}</p>}
      </div>
    </div>:<>
      <div className="cr-admin-toolbar"><label>Show submissions<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>{["pending","all","selected","declined","archived"].map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select></label><button className="cr-secondary" onClick={load} disabled={loading}>Refresh</button><strong>{count} {count===1?"recipe":"recipes"}</strong></div>
      <div className="cr-admin-list" aria-busy={loading}>
        {loading?<p>Loading recipes…</p>:items.length===0?<div className="cr-admin-meta">No matching submissions yet. Share the public recipe link to get your community cooking!</div>:items.map(item=><button className="cr-admin-row" key={item.id} onClick={()=>open(item.id)} disabled={busy}><div><strong>{item.recipe_title}</strong><small>{item.credit_name} · {item.honey_flavor} · {item.category}<br/>{date(item.created_at)} · {item.photo_count} {item.photo_count===1?"photo":"photos"}</small></div><span className="cr-state">{item.status} ›</span></button>)}
      </div>
      <div className="cr-admin-pagination"><button className="cr-secondary" disabled={page===0||loading} onClick={()=>setPage(p=>Math.max(0,p-1))}>Previous</button><span>Page {page+1} of {Math.max(1,Math.ceil(count/20))}</span><button className="cr-secondary" disabled={(page+1)*20>=count||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div>
    </>}
  </section>;
}
