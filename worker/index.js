// Ollie Approved Sourdough: payment "back office" (Cloudflare Worker).
// It works out the price itself and asks Stripe to start a card / Apple Pay charge.
// The Stripe secret key is NOT in this file: add it in Cloudflare as a secret named STRIPE_SECRET_KEY.
// Cloudflare builds it from the worker folder of this repo on every push to main (Settings > Build, root directory /worker).

// Both domains stay allowed while the site moves from ollie-approved.com to ollieapproved.com.
const ALLOWED_ORIGINS = [
  "https://ollieapproved.com", "https://www.ollieapproved.com",
  "https://ollie-approved.com", "https://www.ollie-approved.com",
  "https://gracechg11.github.io",
];

// Keep in step with PRICES in index.html (dollars)
const PRICES = {
  loaf: { pretzel: 8, classic: 8, "honey-walnut": 10, "blueberry-lemon": 10 },
  loafOrganic: 2,
  mini: 3, miniFlavored: 1, miniOrganic: 0.5,
  box: { 4: 10, 6: 14 }, boxOrganic: { 4: 2, 6: 3 },
  treat: 4, // sweet treat, same price classic or organic
};
const NAMES = { pretzel: "Pretzel Bun", classic: "Classic Loaf", "honey-walnut": "Honey Walnut", "blueberry-lemon": "Blueberry Lemon" };
const FLAVORED = ["honey-walnut", "blueberry-lemon"];

function priceOrder(o) {
  const organic = o.recipe === "organic";
  const int = (n, max = 50) => Number.isInteger(n) && n >= 0 && n <= max ? n : 0;
  let total = 0; const lines = [];

  // Mini loaves by flavor ({ pretzel: 2, any: 1 }); older pages sent { qty, pref }
  const minis = o.minis || (o.mini ? { [NAMES[o.mini.pref] ? o.mini.pref : "any"]: o.mini.qty } : {});
  for (const [id, n] of Object.entries(minis)) {
    const q = int(n); if (!q || !(NAMES[id] || id === "any")) continue;
    const each = PRICES.mini + (FLAVORED.includes(id) ? PRICES.miniFlavored : 0) + (organic ? PRICES.miniOrganic : 0);
    total += each * q; lines.push(`${q} x ${id === "any" ? "Mini (100g), baker's choice" : NAMES[id] + " mini (100g)"}`);
  }
  for (const [id, n] of Object.entries(o.loaf || {})) {
    const q = int(n); if (!q || !NAMES[id]) continue;
    total += (PRICES.loaf[id] + (organic ? PRICES.loafOrganic : 0)) * q; lines.push(`${q} x ${NAMES[id]} loaf (500g)`);
  }
  // Packs: newer pages send boxes: [{ size, items }, ...]; older ones send a single box
  const packs = Array.isArray(o.boxes) ? o.boxes.slice(0, 10) : o.box ? [o.box] : [];
  for (const box of packs) {
    const size = Number(box?.size);
    const items = Object.entries(box?.items || {}).filter(([id]) => NAMES[id]).map(([id, n]) => [id, int(n, 6)]).filter(([, n]) => n);
    const count = items.reduce((a, [, n]) => a + n, 0);
    if (!count) continue;
    if (!PRICES.box[size] || count !== size) throw new Error(`Please fill your box with exactly ${PRICES.box[size] ? size : "4 or 6"} mini loaves.`);
    total += PRICES.box[size] + (organic ? PRICES.boxOrganic[size] : 0);
    lines.push(`Box of ${size}: ` + items.map(([id, n]) => `${n} x ${NAMES[id]}`).join(", "));
  }
  const treats = int(o.treat?.qty, 6);
  if (treats) { total += PRICES.treat * treats; lines.push(`${treats} x Sweet treat`); }
  if (!lines.length) throw new Error("Your order is empty.");
  return { cents: Math.round(total * 100), lines: [`Ingredients: ${organic ? "Organic" : "Classic"}`, ...lines] };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "POST") return reply({ ok: true, message: "Ollie payments is running." });

    try {
      const o = await request.json();
      const c = o.customer || {};
      const clean = (s, max = 300) => String(s || "").slice(0, max).trim();
      if (!clean(c.name) || !/^\S+@\S+\.\S+$/.test(clean(c.email)) || !clean(c.pickup)) throw new Error("Please add your name, email and pickup day.");
      const { cents, lines } = priceOrder(o);
      if (!env.STRIPE_SECRET_KEY) return reply({ error: "Payment couldn't start: the STRIPE_SECRET_KEY secret isn't set in Cloudflare." }, 500);

      const form = new URLSearchParams({
        amount: String(cents),
        currency: "usd",
        "automatic_payment_methods[enabled]": "true",
        receipt_email: clean(c.email),
        description: `Ollie Approved order, pickup ${clean(c.pickup)}`,
        "metadata[name]": clean(c.name),
        "metadata[phone]": clean(c.phone),
        "metadata[pickup]": clean(c.pickup),
        "metadata[order]": lines.join(" | ").slice(0, 500),
        "metadata[notes]": clean(c.notes, 500),
      });
      const res = await fetch("https://api.stripe.com/v1/payment_intents", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
      });
      const pi = await res.json();
      if (!res.ok) {
        // Pass on Stripe's reason (Stripe never includes the full key in it)
        const why = pi.error?.message || `Stripe answered ${res.status}`;
        return reply({ error: `Payment couldn't start: ${why}` }, 502);
      }
      return reply({ clientSecret: pi.client_secret, amount: cents, lines });
    } catch (e) {
      return reply({ error: e.message || "Something went wrong." }, 400);
    }
  },
};
