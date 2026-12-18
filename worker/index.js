// Ollie Approved Sourdough: payment "back office" (Cloudflare Worker).
// It works out the price itself and asks Stripe to start a card / Apple Pay charge.
// The Stripe secret key is NOT in this file: add it in Cloudflare as a secret named STRIPE_SECRET_KEY.
// POST /           price an order and start a Stripe payment
// POST /subscribe  the "Are you hungry?" pop-up sign-up (a gift on the first order)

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

// "Are you hungry?" pop-up: signing up with an email earns a one-time gift on that email's first paid order.
// Sign-ups are kept as Stripe customers (metadata hungry_signup = yes), so the list lives in the Stripe dashboard.
// Pick the offer here (and change the pop-up's wording in index.html to match):
//   "free-mini"  a free mini loaf, baker's choice, added to the order at $0
//   "dollars"    SIGNUP_DOLLARS off when the order is at least SIGNUP_MIN dollars
//   "percent"    SIGNUP_PERCENT off the order
const SIGNUP_OFFER = "free-mini";
const SIGNUP_PERCENT = 10, SIGNUP_DOLLARS = 3, SIGNUP_MIN = 20;
const SIGNUP_CODE = "HUNGRY"; // tags the payment, so each email gets the gift once

// What the sign-up gift does to an order of `cents`: { off: cents taken off, line: text for the receipt }
function signupGift(cents) {
  if (SIGNUP_OFFER === "free-mini") return { off: 0, line: "1 x Free mini loaf (100g), baker's choice: sign-up gift" };
  if (SIGNUP_OFFER === "dollars") return cents >= SIGNUP_MIN * 100 ? { off: SIGNUP_DOLLARS * 100, line: `$${SIGNUP_DOLLARS} off for signing up` } : null;
  const off = Math.round(cents * SIGNUP_PERCENT / 100);
  return { off, line: `${SIGNUP_PERCENT}% off for signing up: -$${(off / 100).toFixed(2)}` };
}

async function stripe(env, path, params, method = params ? "POST" : "GET") {
  const url = "https://api.stripe.com/v1/" + path + (method === "GET" && params ? "?" + new URLSearchParams(params) : "");
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "GET" ? undefined : new URLSearchParams(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `Stripe answered ${res.status}`);
  return data;
}

// The signed-up customer for this email, or null
async function findSignup(env, email) {
  const found = await stripe(env, "customers", { email, limit: "10" }, "GET");
  return found.data.find(c => c.metadata?.hungry_signup === "yes") || null;
}

// True if this customer already paid for an order with the sign-up discount
async function usedSignupDiscount(env, customerId) {
  const pis = await stripe(env, "payment_intents", { customer: customerId, limit: "100" }, "GET");
  return pis.data.some(p => p.metadata?.discount === SIGNUP_CODE && (p.status === "succeeded" || p.status === "processing"));
}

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

    const clean = (s, max = 300) => String(s || "").slice(0, max).trim();
    const okEmail = e => /^\S+@\S+\.\S+$/.test(e);

    // POST /subscribe  { email }: the pop-up's sign-up
    if (new URL(request.url).pathname === "/subscribe") {
      try {
        const email = clean((await request.json()).email, 200).toLowerCase();
        if (!okEmail(email)) throw new Error("Please enter a valid email address.");
        if (!env.STRIPE_SECRET_KEY) return reply({ error: "Sign-up isn't switched on yet." }, 500);
        const existing = (await stripe(env, "customers", { email, limit: "1" }, "GET")).data[0];
        const meta = { "metadata[hungry_signup]": "yes", "metadata[hungry_signed_up]": new Date().toISOString().slice(0, 10) };
        if (existing) { if (existing.metadata?.hungry_signup !== "yes") await stripe(env, `customers/${existing.id}`, meta); }
        else await stripe(env, "customers", { email, description: "Signed up from the Are you hungry? pop-up", ...meta });
        return reply({ ok: true, offer: SIGNUP_OFFER });
      } catch (e) {
        return reply({ error: e.message || "Something went wrong." }, 400);
      }
    }

    try {
      const o = await request.json();
      const c = o.customer || {};
      if (!clean(c.name) || !okEmail(clean(c.email)) || !clean(c.pickup)) throw new Error("Please add your name, email and pickup day.");
      let { cents, lines } = priceOrder(o);
      if (!env.STRIPE_SECRET_KEY) return reply({ error: "Payment couldn't start: the STRIPE_SECRET_KEY secret isn't set in Cloudflare." }, 500);

      // The pop-up's one-time gift on the first paid order of a signed-up email
      let discount = 0, gift = null, signup = null;
      try {
        signup = await findSignup(env, clean(c.email).toLowerCase());
        if (signup && !(await usedSignupDiscount(env, signup.id))) {
          gift = signupGift(cents);
          if (gift) { discount = gift.off; cents -= discount; lines = [...lines, gift.line]; }
        }
      } catch { discount = 0; gift = null; } // never block a payment over the gift check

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
      if (signup) form.set("customer", signup.id);
      if (gift) { form.set("metadata[discount]", SIGNUP_CODE); form.set("metadata[gift]", gift.line.slice(0, 200)); }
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
      return reply({ clientSecret: pi.client_secret, amount: cents, discount, gift: gift?.line || "", lines });
    } catch (e) {
      return reply({ error: e.message || "Something went wrong." }, 400);
    }
  },
};
