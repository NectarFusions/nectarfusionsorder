import { db, ok, bad } from "./_square.mjs";

// Public read-only endpoint. Return only IDs already associated with the public market calendar.
export default async (req) => {
  if (req.method !== "GET") return bad("GET only",405);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {timeZone:"America/Detroit",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const get = type => parts.find(p=>p.type===type).value;
    const today = get("year")+"-"+get("month")+"-"+get("day");
    const {data,error} = await db().from("nfos_market_sessions").select("market_date_id").eq("status","open").eq("market_day",today).not("market_date_id","is",null);
    if (error) throw error;
    return new Response(JSON.stringify({marketDateIds:[...new Set(data.map(x=>x.market_date_id))]}),{headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  } catch (e) { console.error("Market session lookup failed",e); return bad("Market availability unavailable",503); }
};
