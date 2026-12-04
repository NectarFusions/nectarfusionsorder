import { db,ok,bad } from "./_square.mjs";
export default async(req)=>{
 if(req.method!=="POST")return bad("POST only",405);
 try{
  const {code}=await req.json();
  if(typeof code!=="string"||!code.trim()||code.length>160)return bad("Invalid label.");
  const supa=db();const value=code.trim();
  const cols="id,lot_code,item_id,status";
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
  if(!["available","depleted"].includes(lot.status))return bad("This lot is not released for sale. Ask a team member.",409);
  const {data:item,error}=await supa.from("nfos_items").select("item_type,active,legacy_flavor_id,legacy_size_id,legacy_texture").eq("id",lot.item_id).maybeSingle();
  if(error)throw error;
  if(!item)return bad("This lot is missing its product record. Ask a team member.",409);
  if(item.item_type!=="finished_good")return bad("This label is for an ingredient or supply, not a finished jar. Ask a team member for the correct label.",409);
  if(!item.active)return bad("This product is inactive. Ask a team member.",409);
  if(!item.legacy_flavor_id||!["4oz","7oz","1lb","gift-bear-6oz","gift-bear-13oz"].includes(item.legacy_size_id))return bad("This lot is not linked to a supported shop product and size. Ask a team member.",409);
  const {data:flavor,error:fe}=await supa.from("flavors").select("id,name,active").eq("id",item.legacy_flavor_id).maybeSingle();
  if(fe)throw fe;
  if(!flavor?.active)return bad("This honey is no longer available for sale.",409);
  return ok({lot:{id:lot.id,code:lot.lot_code,flavorId:flavor.id,flavorName:flavor.name,sizeId:item.legacy_size_id,texture:item.legacy_texture||"regular"}});
 }catch(e){console.error("Market lot lookup:",e.message);return bad("Lot lookup temporarily unavailable.",503);}
};
