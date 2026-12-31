import {useEffect,useRef,useState} from "react";
import { optimizeReviewImage } from "../lib/reviewImage";
import "./CommunityRecipe.css";

const FLAVORS=["Original Raw","Vanilla","Lemon","Cinnamon","Chipotle","Elderberry","Cocoa","Espresso","Gingerbread","Lime Jalapeño","Lavender","Raspberry","Strawberry","Other / seasonal flavor"];
const CATEGORIES=["Breakfast","Appetizers & snacks","Main dishes","Side dishes","Salads & dressings","Desserts & baking","Drinks","Sauces & marinades","Other"];
const EMPTY={title:"",flavor:"",otherFlavor:"",category:"",servings:"",prepTime:"",cookTime:"",ingredients:"",instructions:"",story:"",comments:"",contributorName:"",email:"",creditName:"",permission:false,original:false};
const lines=t=>String(t||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
function Field({label,help,children,wide=false}) {
  return <label className={"cr-label"+(wide?" cr-wide":"")}><span>{label}</span>{children}{help&&<small>{help}</small>}</label>;
}
export function RecipeSheet({recipe,photos=[],privateView=false}) {
  return <article className="cr-paper">
    <div className="cr-paper-top"><span>NECTARFUSIONS® · THE COMMUNITY COOKBOOK</span><span>{recipe.category||"Your recipe"}</span></div>
    {photos.length>0&&<div className={"cr-photo-plate"+(photos.length===1?" cr-single":"")}>{photos.map((src,i)=>src?<img key={i} src={src} alt={"Submitted recipe photo "+(i+1)}/>:<p key={i}>Photo unavailable</p>)}</div>}
    <h2>{recipe.recipe_title||"Your delicious creation"}</h2>
    <p className="cr-byline">By {recipe.credit_name||"Your name"}{recipe.honey_flavor?" · "+recipe.honey_flavor+" honey":""}</p>
    {recipe.story&&<p className="cr-story">{recipe.story}</p>}
    <div className="cr-metadata">{[["Serves",recipe.servings],["Prep",recipe.prep_time],["Cook",recipe.cook_time]].filter(x=>x[1]).map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
    <div className="cr-recipe-columns">
      <div><h3>Ingredients</h3>{lines(recipe.ingredients).length?<ul>{lines(recipe.ingredients).map((s,i)=><li key={i}>{s}</li>)}</ul>:<p className="cr-muted">Your ingredients will appear here.</p>}</div>
      <div><h3>Instructions</h3>{lines(recipe.instructions).length?<ol>{lines(recipe.instructions).map((s,i)=><li key={i}>{s}</li>)}</ol>:<p className="cr-muted">Your method will appear here.</p>}</div>
    </div>
    {privateView&&recipe.comments&&<section className="cr-private"><h3>Private comments for NectarFusions</h3><p>{recipe.comments}</p></section>}
  </article>;
}
export default function CommunityRecipePage() {
  const [form,setForm]=useState({...EMPTY}),[photos,setPhotos]=useState([]),[photoUrls,setPhotoUrls]=useState([]);
  const [status,setStatus]=useState(""),[error,setError]=useState(""),[saving,setSaving]=useState(false),[preview,setPreview]=useState(false);
  const start=useRef(Date.now()), fileRef=useRef(null), submitLock=useRef(false);
  useEffect(()=>{document.title="Share Your Recipe | NectarFusions® Community Cookbook";},[]);
  useEffect(()=>{const urls=photos.map(p=>URL.createObjectURL(p));setPhotoUrls(urls);return()=>urls.forEach(URL.revokeObjectURL);},[photos]);
  const set=(key,value)=>setForm(prev=>({...prev,[key]:value}));
  const field=(key,props={})=><input value={form[key]} onChange={e=>set(key,e.target.value)} {...props}/>;
  const area=(key,props={})=><textarea value={form[key]} onChange={e=>set(key,e.target.value)} {...props}/>;
  const flavor=form.flavor==="Other / seasonal flavor"?form.otherFlavor:form.flavor;
  const recipe={recipe_title:form.title,credit_name:form.creditName||form.contributorName,honey_flavor:flavor,category:form.category,servings:form.servings,prep_time:form.prepTime,cook_time:form.cookTime,story:form.story,ingredients:form.ingredients,instructions:form.instructions,comments:form.comments};
  function choosePhotos(e) {
    const picked=Array.from(e.target.files||[]);
    e.target.value="";
    if(photos.length+picked.length>2){setError("You can add up to two photos per recipe. Remove one to replace it.");return;}
    if(picked.some(p=>!["image/jpeg","image/png","image/webp"].includes(p.type)||p.size>25*1024*1024)){setError("Choose JPG, PNG or WebP photos up to 25 MB each. On iPhone, use a compatible JPEG photo if needed.");return;}
    setError("");setPhotos(old=>[...old,...picked]);
  }
  async function submit(e) {
    e.preventDefault();
    if(submitLock.current)return;
    submitLock.current=true;setSaving(true);setError("");
    try {
      const payload=new FormData(e.currentTarget);
      payload.set("flavor",flavor);
      payload.set("creditName",form.creditName.trim()||form.contributorName.trim());
      payload.set("formStartedAt",String(start.current));
      payload.set("permission",form.permission?"yes":"no");
      payload.set("original",form.original?"yes":"no");
      for(let i=0;i<photos.length;i++) {
        const optimized=await optimizeReviewImage(photos[i]);
        payload.append("images",optimized);
      }
      const response=await fetch("/.netlify/functions/recipe-submit",{method:"POST",body:payload});
      const data=await response.json().catch(()=>({}));
      if(!response.ok||!data.submitted)throw new Error(data.error||"Your recipe could not be saved. Please try again.");
      setStatus(form.title);document.title="Recipe submitted! | NectarFusions®";window.scrollTo({top:0,behavior:"smooth"});
    }catch(err){setError(err.message); }finally{submitLock.current=false;setSaving(false);}
  }
  function another() {
    document.title="Share Your Recipe | NectarFusions® Community Cookbook";
    setForm({...EMPTY,contributorName:form.contributorName,email:form.email,creditName:form.creditName});
    setPhotos([]);setStatus("");setError("");setPreview(false);start.current=Date.now();
    window.scrollTo({top:0,behavior:"smooth"});
  }
  return <main className="cr-site">
    <header className="cr-header"><a href="/" className="cr-brand"><img src="/logo.png" alt=""/> <span>NectarFusions®</span></a><a href="/" className="cr-home">Back to the honey shop <span aria-hidden="true">↗</span></a></header>
    {status ? <section className="cr-success" aria-labelledby="recipe-sent" style={{overflowWrap:"anywhere"}}>
      <div className="cr-success-mark" aria-hidden="true">✓</div>
      <h1 id="recipe-sent" tabIndex={-1} ref={node=>{if(node)node.focus({preventScroll:true})}} style={{font:"500 clamp(36px,5vw,54px)/1.1 Georgia,serif",margin:0}}>Recipe submitted!</h1>
      <p>Thank you for sharing <strong>{status}</strong> with us! We’ll review your recipe for the community cookbook and may email you if it’s selected.</p>
      <div style={{background:"white",border:"1px solid #e5d9c9",borderRadius:18,padding:"26px 20px",width:"100%"}}>
        <h2 style={{fontSize:32}}>Stay up to date</h2>
        <p>Save your favorite honey flavors, follow your orders and check your Honey Club details with My NectarFusions.</p>
        <a href="/my" className="cr-primary" style={{color:"#241b13",margin:"8px 0 12px"}}>Create an account or sign in →</a>
        <small style={{display:"block"}}>Enter your email on the next page for a secure sign-in link. An account is optional.</small>
      </div>
      <button type="button" className="cr-secondary" onClick={another}>Submit another recipe</button>
      <a href="/">Explore our honeys</a>
    </section> : <>
    <section className="cr-hero"><div className="cr-hero-content"><p className="cr-kicker">FROM YOUR KITCHEN TO OUR COOKBOOK</p><h1>Good things<br/>grow <em>together.</em></h1><p>What delicious creation have you made with NectarFusions honey? Share your original recipe for a chance to be featured in our community cookbook.</p><a href="#recipe-form" className="cr-primary">Share my recipe <span aria-hidden="true">↓</span></a></div><div className="cr-hero-image" role="img" aria-label="NectarFusions artisan honey"><span>Made with honey.<br/>Shared with love.</span></div></section>
    <section id="recipe-form" className="cr-workspace">
      <div className="cr-intro"><p className="cr-kicker">THE COMMUNITY COOKBOOK</p><h2>Let's make something delicious.</h2><p>Share as many original recipes as you like, one submission at a time. A few ingredients, a few steps and a dash of creativity are all it takes.</p></div>
      <div className="cr-layout"><form className="cr-form" onSubmit={submit}>
        <section className="cr-section"><h3><span aria-hidden="true">01</span> The recipe</h3><div className="cr-fields">
          <Field label="Recipe name *" wide>{field("title",{name:"title",required:true,maxLength:180,placeholder:"e.g. Lemon honey & herb chicken"})}</Field>
          <Field label="NectarFusions honey *"><select name="flavor" value={form.flavor} onChange={e=>set("flavor",e.target.value)} required><option value="">Choose a flavor</option>{FLAVORS.map(f=><option key={f}>{f}</option>)}</select></Field>
          <Field label="Recipe category *"><select name="category" value={form.category} onChange={e=>set("category",e.target.value)} required><option value="">Choose a category</option>{CATEGORIES.map(x=><option key={x}>{x}</option>)}</select></Field>
          {form.flavor==="Other / seasonal flavor"&&<Field label="Which flavor? *" wide>{field("otherFlavor",{required:true,maxLength:160,placeholder:"Tell us the flavor"})}</Field>}
          <Field label="Servings">{field("servings",{name:"servings",maxLength:80,placeholder:"e.g. 4"})}</Field>
          <Field label="Prep time">{field("prepTime",{name:"prepTime",maxLength:80,placeholder:"e.g. 10 min"})}</Field>
          <Field label="Cook time">{field("cookTime",{name:"cookTime",maxLength:80,placeholder:"e.g. 20 min"})}</Field>
          <Field label="The story behind your recipe" wide help="What makes this recipe special?">{area("story",{name:"story",maxLength:5000,rows:3,placeholder:"A family favorite, a happy accident, your go-to weeknight meal..."})}</Field>
        </div></section>
        <section className="cr-section"><h3><span aria-hidden="true">02</span> Let's get cooking</h3><div className="cr-fields">
          <Field label="Ingredients *" help="One ingredient and its measurement per line. Include the amount of honey." wide>{area("ingredients",{name:"ingredients",required:true,maxLength:8000,rows:7,placeholder:"2 tbsp NectarFusions lemon honey\n1 tbsp olive oil\n..."})}</Field>
          <Field label="Instructions *" help="Write each step on a new line, in cooking order." wide>{area("instructions",{name:"instructions",required:true,maxLength:12000,rows:8,placeholder:"Whisk the honey and olive oil together.\n..."})}</Field>
          <Field label="Extra tips or comments" help="Optional. These comments are for our review team and won't appear on your recipe page." wide>{area("comments",{name:"comments",maxLength:5000,rows:3,placeholder:"Ingredient swaps, questions, anything else you'd like us to know..."})}</Field>
        </div></section>
        <section className="cr-section"><h3><span aria-hidden="true">03</span> Show us what you made</h3><p className="cr-muted">Add up to two original photos. A picture of your finished dish and a close-up work beautifully. Photos are optional.</p>
          <div className="cr-upload-grid">{photos.map((p,i)=><div className="cr-uploaded" key={p.name+"-"+i}><img src={photoUrls[i]} alt={"Your recipe photo "+(i+1)}/><button type="button" aria-label={"Remove photo "+(i+1)} onClick={()=>setPhotos(old=>old.filter((_,j)=>i!==j))}>Remove</button></div>)}
          {photos.length<2&&<button type="button" className="cr-upload" onClick={()=>fileRef.current?.click()}><span aria-hidden="true">＋</span><strong>Add {photos.length?"another photo":"a photo"}</strong><small>JPG, PNG or WebP</small></button>}</div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={choosePhotos} className="cr-hidden" tabIndex={-1}/>
          <small className="cr-muted">{photos.length} of 2 photos selected · Up to 25 MB each, optimized on submission</small>
        </section>
        <section className="cr-section"><h3><span aria-hidden="true">04</span> Give your creation credit</h3><div className="cr-fields">
          <Field label="Your name *">{field("contributorName",{name:"contributorName",required:true,maxLength:120,autoComplete:"name",placeholder:"Your full name"})}</Field>
          <Field label="Your email *" help="Private. Used only to contact you about your submission.">{field("email",{name:"email",type:"email",required:true,maxLength:320,autoComplete:"email",placeholder:"you@example.com"})}</Field>
          <Field label="Name for publication" wide help="Use your preferred name, first name, nickname or Anonymous. If blank we use your submitted name.">{field("creditName",{name:"creditName",maxLength:120,placeholder:"How you'd like to be credited"})}</Field>
        </div>
        <div className="cr-permission">
          <label><input type="checkbox" required checked={form.original} onChange={e=>set("original",e.target.checked)}/><span>I confirm I am 18 or older and this is my original recipe and that I own or have permission to share any submitted photos.</span></label>
          <label><input type="checkbox" required checked={form.permission} onChange={e=>set("permission",e.target.checked)}/><span>I give NectarFusions® nonexclusive permission to reproduce, edit for clarity, and publish my recipe and submitted photos with my chosen attribution in print and digital cookbooks, on its website, and in related promotional materials. I understand publication is not guaranteed, and no payment is promised.</span></label>
          <p>Your contact details and private comments won't be published. <a href="/policies" target="_blank" rel="noreferrer">Website policies</a>.</p>
        </div>
        <div className="cr-honeypot" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
        </section>
        {error&&<div className="cr-error" role="alert">{error}</div>}
        <button type="button" className="cr-secondary cr-mobile-preview" onClick={()=>setPreview(v=>!v)}>{preview?"Hide recipe preview":"Preview my cookbook page"}</button>
        {preview&&<div className="cr-mobile-only"><RecipeSheet recipe={recipe} photos={photoUrls}/></div>}
        <button className="cr-primary cr-submit" type="submit" disabled={saving}>{saving?"Saving your recipe…":"Submit my recipe"} <span aria-hidden="true">→</span></button><p className="cr-muted cr-note">Every recipe is reviewed before it can be selected for publication.</p>
      </form><aside className="cr-preview"><p className="cr-kicker">A LITTLE PREVIEW</p><h3>Your cookbook page</h3><p className="cr-muted">See your creation take shape as you write. Final published pages may be edited for layout and clarity.</p><RecipeSheet recipe={recipe} photos={photoUrls}/></aside></div>
    </section></>}
    <footer className="cr-footer"><img src="/logo.png" alt=""/><div><strong>NectarFusions®</strong><p>Michigan honey. A community of delicious ideas.</p></div><a href="/">Visit the shop</a></footer>
  </main>;
}
