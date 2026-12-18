/* ============================================================
   PAY LINK  —  /.netlify/functions/pay-link

   POST { token }  →  { url }

   Builds a Square-hosted checkout page for one order.

   The token is the ONLY thing the client sends. Everything that
   matters — what's in the order, what it costs — is read back
   out of Postgres here. The browser never gets to say what it
   owes. If it could, someone would tell us $0.00.
   ============================================================ */

import { square, db, site, ok, bad } from "./_square.mjs";
import { onlineCheckoutServiceFee } from "./_checkout-fee.mjs";
import { holidayCollectionDiscountCents, HOLIDAY_COLLECTION_IDS } from "../../src/lib/holidayCollections.mjs";

const typeName = (t) => (t === "spun" ? "Spun" : "Regular");

export default async (req) => {
  if (req.method !== "POST") return bad("POST only", 405);

  let token;
  try { ({ token } = await req.json()); } catch { return bad("Bad JSON"); }
  if (!token) return bad("No token");

  const supa = db();
  const { data: o, error } = await supa
    .from("orders")
    .select("*, order_items(*)")
    .eq("token", token)
    .single();

  if (error || !o) return bad("Order not found", 404);
  if (o.status === "cancelled") return bad("That order is cancelled");
  if (o.paid) return bad("That order is already paid");

  // Already made one? Hand back the same link rather than a second one.
  if (o.square_link_url) return ok({ url: o.square_link_url });

  const lineItems = o.order_items.map((i) => ({
    name: i.item_kind === "hive_sponsorship" ? `Annual Hive Sponsorship — ${i.flavor_name}` : HOLIDAY_COLLECTION_IDS.has(i.size_id) ? i.size_label : `${i.size_label} ${typeName(i.type)} — ${i.flavor_name}`,
    quantity: String(i.qty),
    base_price_money: { amount: i.unit_cents, currency: "USD" },
  }));

  /* The bundle discount lives in Postgres, not Square. Rather than
     rebuild the 3-for-$20 rule inside Square's catalog, we send the
     difference as a single discount line. One source of truth. */
  const listTotal = o.order_items.reduce((s, i) => s + i.qty * i.unit_cents, 0);
  // nf-jar-return-immediate-v2: Split the server-approved jar return
  // credit from any bundle discount. Client notes cannot set discount amounts.
  const allDiscounts = Math.max(0, listTotal - o.subtotal_cents);
  const promisedJarReturn = Math.max(0, Number(o.jar_return_discount_cents || 0));
  if (!Number.isInteger(promisedJarReturn) || promisedJarReturn > allDiscounts) {
    return bad("Invalid jar return discount. Contact NectarFusions.", 409);
  }
  const holidayDiscount = Math.min(Math.max(0, allDiscounts - promisedJarReturn), holidayCollectionDiscountCents(o.order_items));
  const bundleDiscount = allDiscounts - promisedJarReturn - holidayDiscount;

  const checkoutBaseCents =
    Number(o.subtotal_cents || 0) + Number(o.fee_cents || 0);
  const serviceFeeCents = onlineCheckoutServiceFee(checkoutBaseCents);

  const serviceCharges = [
    ...(o.fee_cents > 0
      ? [{
          name: o.method === "ship" ? "Shipping" : "Local delivery",
          amount_money: { amount: o.fee_cents, currency: "USD" },
          calculation_phase: "TOTAL_PHASE",
        }]
      : []),
    ...(serviceFeeCents > 0
      ? [{
          name: "Online Checkout Service Fee",
          amount_money: { amount: serviceFeeCents, currency: "USD" },
          calculation_phase: "TOTAL_PHASE",
        }]
      : []),
  ];

  const orderBody = {
    location_id: process.env.SQUARE_LOCATION_ID,
    reference_id: o.order_no,
    line_items: lineItems,
    ...((bundleDiscount > 0 || promisedJarReturn > 0 || holidayDiscount > 0) && {
      discounts: [
        ...(holidayDiscount > 0 ? [{
          name: "Holiday Honey Collections — 2 for $55",
          amount_money: { amount: holidayDiscount, currency: "USD" }, scope: "ORDER",
        }] : []),
        ...(bundleDiscount > 0 ? [{
          name: "Bundle — 3 for $20",
          amount_money: { amount: bundleDiscount, currency: "USD" }, scope: "ORDER",
        }] : []),
        ...(promisedJarReturn > 0 ? [{
          name: "Jar Return Reward — bring jars to pickup/delivery",
          amount_money: { amount: promisedJarReturn, currency: "USD" }, scope: "ORDER",
        }] : []),
      ],
    }),
    ...(serviceCharges.length > 0 && {
      service_charges: serviceCharges,
    }),
  };

  const res = await square("/v2/online-checkout/payment-links", {
    body: {
      idempotency_key: `order-${o.id}`,
      order: orderBody,
      checkout_options: {
        redirect_url: `${site()}/order/${o.token}`,
        ask_for_shipping_address: false,
        merchant_support_email: "info@nectar-fusions.com",
      },
      ...(o.email ? { pre_populated_data: {buyer_email:o.email} } : {}),
      description: `NectarFusions order #${o.order_no}`,
    },
  });

  const link = res.payment_link;

  await supa.from("orders").update({
    square_link_url: link.url,
    square_link_id: link.id,
    square_order_id: link.order_id,
  }).eq("id", o.id);

  return ok({ url: link.url });
};
