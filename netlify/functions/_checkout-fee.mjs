// Retail checkout: NectarFusions absorbs payment processing fees.
// Keep the existing quote API shape for older clients, but never surcharge.
export const onlineCheckoutServiceFee = () => 0;

export const onlineCheckoutQuote = (baseCents) => {
  const base = Math.max(0, Math.round(Number(baseCents) || 0));
  return { base_cents: base, service_fee_cents: 0, total_cents: base };
};

// Only fulfillment charges already approved and recorded by the database
// are passed on to Square. No client-supplied amounts or processing fees.
export const retailFulfillmentCharges = (order) =>
  order.fee_cents > 0
    ? [{
        name: order.method === "ship" ? "Shipping" : "Local delivery",
        amount_money: { amount: order.fee_cents, currency: "USD" },
        calculation_phase: "TOTAL_PHASE",
      }]
    : [];
