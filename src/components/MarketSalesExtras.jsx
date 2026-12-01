import { Fragment } from "react";

const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const ideas = [
  [/chipotle|smoky|smokey|smoked/, ["Glaze grilled chicken or salmon", "Drizzle over pizza or tacos", "Stir into BBQ sauce"]],
  [/jalapeno/, ["Finish tacos or nachos", "Whisk into lime vinaigrette", "Pair with cream cheese and crackers"]],
  [/thai|chili|pepper/, ["Drizzle over stir-fries", "Glaze chicken wings", "Finish roasted vegetables"]],
  [/applewood/, ["Brush over grilled pork", "Mix into barbecue sauce", "Pair with sharp cheddar"]],
  [/cinnamon/, ["Stir into coffee or oatmeal", "Drizzle over baked apples", "Spread on toast"]],
  [/vanilla/, ["Sweeten coffee or chai", "Drizzle over yogurt or pancakes", "Use in baking"]],
  [/lemon/, ["Stir into hot or iced tea", "Whisk into salad dressing", "Glaze fish or chicken"]],
  [/espresso|coffee/, ["Stir into lattes", "Drizzle over ice cream", "Mix into brownie batter"]],
  [/cocoa|chocolate/, ["Drizzle over strawberries", "Spread on toast", "Swirl into warm milk"]],
  [/cranberry/, ["Serve with brie", "Glaze turkey or pork", "Stir into tea"]],
  [/blueberry/, ["Drizzle over pancakes", "Swirl into yogurt", "Serve with goat cheese"]],
  [/raspberry/, ["Drizzle over cheesecake", "Whisk into vinaigrette", "Pair with dark chocolate"]],
  [/strawberry/, ["Top biscuits or waffles", "Swirl into yogurt", "Sweeten lemonade"]],
  [/peach/, ["Glaze grilled chicken", "Drizzle over ricotta", "Stir into iced tea"]],
  [/dragon\s*fruit/, ["Drizzle over smoothie bowls", "Sweeten sparkling water", "Top fresh fruit"]],
  [/passion\s*fruit/, ["Drizzle over yogurt", "Mix into lemonade", "Whisk into citrus dressing"]],
  [/pomegranate/, ["Drizzle over roasted vegetables", "Whisk into vinaigrette", "Pair with feta"]],
  [/elderberry/, ["Stir into tea", "Drizzle over oatmeal", "Mix into sparkling water"]],
  [/pumpkin/, ["Stir into coffee", "Drizzle over pancakes", "Mix into pumpkin bread"]],
  [/acai/, ["Top smoothie bowls", "Drizzle over granola", "Swirl into yogurt"]],
  [/butterfly pea/, ["Sweeten iced tea", "Stir into lemonade", "Drizzle over yogurt"]],
  [/original|natural|raw|plain/, ["Sweeten tea or coffee", "Whisk into marinades", "Drizzle over toast or cheese"]],
];

export function honeyServingIdeas(name) {
  return ideas.find(([pattern])=>pattern.test(normalize(name)))?.[1] ||
    ["Drizzle over toast or yogurt", "Stir into tea", "Try in dressings or marinades"];
}

const dollars = n => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:Number.isInteger(n)?0:2}).format(n);
export function MarketBundle({bundle, size, jars=0, saved=0, onBrowse, compact=false}) {
  const count = Number(bundle?.count), total = Number(bundle?.price), unit = Number(size?.price);
  if (!size?.id || !Number.isInteger(count) || count<2 || !Number.isFinite(total) || total<=0 || !Number.isFinite(unit) || unit*count<=total) return null;
  const remainder = Math.max(0, Number(jars)||0)%count;
  const need = count-remainder;
  const complete = jars>0 && remainder===0;
  const savings = unit*count-total;
  return <section aria-label="Bundle savings" style={{padding:compact?12:16,border:"1px solid #E9CF87",borderRadius:14,background:"#FFF8E5",color:"#4A3313",margin:compact?"0 0 12px":"0 0 16px"}}>
    <div style={{fontSize:11,fontWeight:800,letterSpacing:".09em",textTransform:"uppercase"}}>Mix &amp; match</div>
    <strong style={{display:"block",fontSize:compact?17:22,marginTop:4}}>{count} jars for {dollars(total)}</strong>
    <div style={{fontSize:13,marginTop:4}}>{size.label} jars · Save {dollars(savings)} per bundle</div>
    {jars>0 && <>
      <div role="progressbar" aria-label="Bundle progress" aria-valuemin={0} aria-valuemax={count} aria-valuenow={complete?count:remainder} style={{height:7,background:"#EADDBA",borderRadius:8,overflow:"hidden",marginTop:10}}>
        <div style={{height:"100%",background:"#B88C18",width:((complete?count:remainder)/count*100)+"%"}}/>
      </div>
      <div role="status" style={{fontSize:13,fontWeight:700,marginTop:6}}>{complete ? "Bundle complete!"+(saved>0?" You've saved "+dollars(saved)+".":"") : "Add "+need+" more eligible "+(need===1?"jar":"jars")+" to complete your "+(jars>=count?"next ":"")+"bundle."}</div>
    </>}
    {!complete && <button type="button" className="btn" onClick={onBrowse} style={{marginTop:10,padding:"8px 12px",fontSize:13}}>Explore flavors</button>}
  </section>;
}

export function MarketFavorites({favorites,onChoose}) {
  if (!favorites.length) return null;
  return <section style={{margin:"18px 0"}} aria-label="Customer favorites">
    <h2 style={{fontSize:19,margin:"0 0 10px"}}>Customer favorites</h2>
    <div style={{display:"grid",gridTemplateColumns:"repeat("+favorites.length+",minmax(0,1fr))",gap:8}}>
      {favorites.map(({flavor,image})=><button type="button" key={flavor.id} onClick={()=>onChoose(flavor)} style={{minWidth:0,border:"1px solid #E7DCC9",borderRadius:12,background:"#fff",padding:8,textAlign:"center",font:"inherit",fontSize:12,fontWeight:700,color:"#4A3313",cursor:"pointer",overflowWrap:"anywhere"}}>
        {image ? <img src={image} alt="" style={{display:"block",width:"100%",aspectRatio:"1",objectFit:"contain",borderRadius:8,marginBottom:7}}/> : <div style={{height:64,background:flavor.hex||"#F7C41C",borderRadius:8,marginBottom:7}}/>}
        {flavor.name}
      </button>)}
    </div>
  </section>;
}

export function MarketServingIdeas({name}) {
  return <div style={{background:"#FFF9EF",borderRadius:9,padding:"9px 10px",margin:"8px 0",fontSize:12,color:"#4A3313",lineHeight:1.5}}>
    <strong>Ways to enjoy it</strong>
    <ul style={{paddingLeft:16,margin:"4px 0 0"}}>{honeyServingIdeas(name).map(idea=><li key={idea}>{idea}</li>)}</ul>
  </div>;
}
