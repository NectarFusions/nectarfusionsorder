// Runs only after the existing signature-verified Square webhook confirms payment.
// Reuses the existing order and notification inbox. Does not mutate inventory.
export async function notifyMarketPayment(supa, orderId, payment) {
  const {data:order,error} = await supa.from("orders")
    .select("id,order_no,paid,square_payment_id,square_order_id,method,market_date_id,notes,order_items(qty,flavor_name,size_label)")
    .eq("id",orderId).single();
  if (error) throw error;
  if (!order.paid || order.square_payment_id !== payment.id || order.square_order_id !== payment.order_id ||
      payment.status !== "COMPLETED" || order.method !== "market" || !order.market_date_id ||
      !String(order.notes||"").includes("[NF_IN_PERSON_MARKET]")) return;
  const {data:members,error:memberError} = await supa.from("nfos_team_members")
    .select("id,user_id,role,roles").eq("active",true).is("deleted_at",null);
  if (memberError) throw memberError;
  const {data:admins,error:adminError} = await supa.from("admins").select("user_id");
  if (adminError) throw adminError;
  const allowed = new Set(admins.map(a=>a.user_id));
  const recipients = members.filter(m=>allowed.has(m.user_id));
  const cents = payment.total_money?.amount ?? payment.amount_money?.amount;
  const title = Number.isSafeInteger(cents) && payment.amount_money?.currency === "USD" ? "New paid market order · $"+(cents/100).toFixed(2) : "New paid market order";
  const detail = "Order "+order.order_no+" · "+(order.order_items||[]).map(i=>i.qty+" × "+i.flavor_name+" ("+i.size_label+")").join(", ");
  if (!recipients.length) { console.warn("No authorized market notification recipient"); return; }
  const {error:noticeError} = await supa.from("nfos_notifications").upsert(recipients.map(m=>({
    notification_key:"market_scan_paid:"+order.id, recipient_member_id:m.id, notification_type:"market_scan_paid",
    severity:"normal",title,detail,source_type:"order",source_id:order.id
  })),{onConflict:"notification_key,recipient_member_id",ignoreDuplicates:true});
  if (noticeError) throw noticeError;
}
