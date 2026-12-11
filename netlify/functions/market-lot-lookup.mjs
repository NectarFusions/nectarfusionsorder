import { db,ok,bad } from "./_square.mjs";
export default async(req)=>{
 if(req.method!=="POST")return bad("POST only",405);
 try{
  const {code}=await req.json();
  if(typeof code!=="string"||!code.trim()||code.length>160)return bad("Invalid label.");
  const supa=db();const value=code.trim();
  const cols="id,lot_code,item_id,status,source_lot_ids";
  // The printed human-readable lot number and the encoded barcode can differ.
  // Query both exact values and reject ambiguity; do not guess by flavor.
  const [byBarcode,byLot]=await Promise.all([
    supa.from("nfos_lots").select(cols).eq("barcode_value",value).limit(2),
    supa.from("nfos_lots").select(cols).eq("lot_code",value).limit(2)
  ]);
  if(byBarcode.error)throw byBarcode.error;
  if(byLot.error)throw byLot.error;
  const matches=[...new Map([...byBarcode.data,...byLot.data].map(row=>[row.id,row])).values()];
  if(!matches.length)return bad("This lot number is not registered. Ask a team member to check the label.",404);
  if(matches.length!==1)return bad("This lot code is ambiguous. Scan its unique barcode.",409);
  const lot=matches[0];
  // The registered shared bundle is a reference, not an independent stock item.
  if(lot.lot_code==="NF-261203-BGB-01"){
    const ids=lot.source_lot_ids||[];
    if(ids.length!==2||new Set(ids).size!==2)return bad("The bundle needs two registered component lots.",409);
    const {data:parts,error:pe}=await supa.from("nfos_lots").select(cols).in("id",ids);
    if(pe)throw pe;
    const components=[];
    for(const part of parts||[]){
      if(part.status!=="available")return bad("A component bear lot is unavailable.",409);
      const {data:sku,error:se}=await supa.from("nfos_items").select("item_type,active,legacy_flavor_id,legacy_size_id,legacy_texture").eq("id",part.item_id).maybeSingle();
      if(se)throw se;
      if(!sku?.active||sku.item_type!=="finished_good"||sku.legacy_size_id!=="gift-bear-6oz"||sku.legacy_texture!=="regular")return bad("Invalid bundle component lot.",409);
      const {data:f,error:fe}=await supa.from("flavors").select("id,name,active").eq("id",sku.legacy_flavor_id).maybeSingle();
      if(fe)throw fe;
      const role=f?.name.trim().toLowerCase()==="original"?"raw":f?.name.trim().toLowerCase()==="wild cranberry"?"cranberry":null;
      if(!f?.active||!role)return bad("Invalid bundle component flavor.",409);
      components.push({id:part.id,code:part.lot_code,flavorId:f.id,flavorName:f.name,sizeId:sku.legacy_size_id,texture:"regular",role});
    }
    if(components.length!==2||new Set(components.map(x=>x.role)).size!==2)return bad("Bundle requires one raw and one cranberry bear.",409);
    return ok({lot:{id:lot.id,code:lot.lot_code,flavorName:"Raw + Cranberry Bear Bundle",sizeId:"gift-bear-pair",texture:"regular",components}});
  }
  if(!["available","depleted"].includes(lot.status))return bad("This lot is not released for sale. Ask a team member.",409);
  const {data:item,error}=await supa.from("nfos_items").select("item_type,active,legacy_flavor_id,legacy_size_id,legacy_texture").eq("id",lot.item_id).maybeSingle();
  if(error)throw error;
  if(!item)return bad("This lot is missing its product record. Ask a team member.",409);
  if(item.item_type!=="finished_good")return bad("This label is for an ingredient or supply, not a finished jar. Ask a team member for the correct label.",409);
  if(!item.active)return bad("This product is inactive. Ask a team member.",409);
  if(!item.legacy_flavor_id||!["4oz","7oz","1lb","gift-bear-6oz","gift-bear-13oz","gift-tin-red-tartan","gift-tin-winter-holly","gift-tin-candy-cane-green","gift-globe-snowman","gift-globe-gingerbread","gift-globe-dog","gift-globe-santa","gift-globe-nutcracker"].includes(item.legacy_size_id))return bad("This lot is not linked to a supported shop product and size. Ask a team member.",409);
  const {data:flavor,error:fe}=await supa.from("flavors").select("id,name,active").eq("id",item.legacy_flavor_id).maybeSingle();
  if(fe)throw fe;
  if(!flavor?.active)return bad("This honey is no longer available for sale.",409);
  if(item.legacy_size_id.startsWith("gift-")&&lot.status!=="available")return bad("This gift lot is not available for sale.",409);
  return ok({lot:{id:lot.id,code:lot.lot_code,flavorId:flavor.id,flavorName:flavor.name,sizeId:item.legacy_size_id,texture:item.legacy_texture||"regular"}});
 }catch(e){console.error("Market lot lookup:",e.message);return bad("Lot lookup temporarily unavailable.",503);}
};
