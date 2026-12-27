// Checkout picture ("scene"), shared by the shop (index.html) and the layout editor (arrange.html).
//
// How it works: every order is reduced to a scene key, L{loaves shown}-K{boxes? 0/1}-G{bags}-S{minis/treats shown}.
// Each key has a layout: a list of slots (box stack, bags, loaf spots, small spots) placed in loaf-width units,
// bottoms on a ground line at 0 (negative = higher). The shop fills the slots with whatever was ordered, so a
// new bread only needs its drawing and a size: "big" fills loaf slots, "small" fills small slots.
// Layouts come from assets/layouts.json (made in arrange.html). Any key missing there uses defaultLayout().
(function () {
  const H = 100 / 1.45; // the scene frame is 1.45 : 1
  const HR = { loaf: 571 / 480, mini: 527 / 445, treat: .9, box: 445 / 640, bag: 473 / 360 };
  const MINI_BAG = new URLSearchParams(location.search).get("minibag") || "under";

  // What the picture shows for an order. More than 3 loaves, or more than 3 packs, brings out a bag (max 2).
  function sceneFor(loafCount, packCount, smallCount) {
    const box = packCount > 0;
    const bags = Math.min(2, (loafCount > 3 ? Math.ceil((loafCount - 3) / 4) : 0) + (packCount > 3 ? 1 : 0));
    const n = Math.min(loafCount, box && bags ? 2 : 3); // with boxes and bags only 2 loaves stand out
    return { n, box, bags, ms: Math.min(smallCount, 3), nBox: Math.min(packCount, 3) };
  }
  const keyOf = s => `L${s.n}-K${s.box ? 1 : 0}-G${s.bags}-S${s.ms}`;
  function parseKey(k) { const m = /^L(\d)-K(\d)-G(\d)-S(\d)$/.exec(k); return m && { n: +m[1], box: m[2] === "1", bags: +m[3], ms: +m[4] }; }

  // Every scene an order can produce, with a plain-English name
  function allKeys() {
    const out = [];
    for (const box of [false, true]) for (let bags = 0; bags <= 2; bags++) for (let n = 0; n <= 3; n++) for (let ms = 0; ms <= 3; ms++) {
      if (!n && !box && !ms) continue;
      if (bags && !box && n !== 3) continue;          // without boxes, bags only come from 4+ loaves
      if (bags && box && n === 3) continue;            // with boxes and bags only 2 loaves stand out
      if (bags === 2 && box && n !== 2) continue;      // 2 bags with boxes means lots of loaves
      out.push(keyOf({ n, box, bags, ms }));
    }
    return out;
  }
  function label(k) {
    const s = parseKey(k), p = [];
    if (s.n) p.push(s.n === 3 && s.bags && !s.box ? "4+ loaves" : `${s.n} loa${s.n === 1 ? "f" : "ves"}`);
    if (s.box) p.push("boxes");
    if (s.ms) p.push(`${s.ms} mini${s.ms > 1 ? "s" : ""}`);
    if (s.bags) p.push(`${s.bags} bag${s.bags > 1 ? "s" : ""}`);
    return p.join(" + ");
  }

  const rnd = (i, k, seed) => { const x = Math.sin((i + 1) * 12.9898 + k * 78.233 + seed * 3.7) * 43758.5453; return x - Math.floor(x); };

  // Starting layouts (Grace's Canva drawings where she drew them, best guesses elsewhere)
  function defaultLayout(k) {
    const { n, box, bags, ms } = parseKey(k), slots = [];
    const BAG = 1.48, BOX = box && bags && n >= 2 ? 1.25 : 1.6, MINI = .6;
    const side = box && (!bags || n < 2); // boxes on the left, everything else tucked in on the right
    const put = (slot, x, b, w, z, extra = {}) => slots.push({ slot, x, b, w, z, rot: 0, flip: false, ...extra });
    let spots = [], miniSpots = [];
    if (box) {
      put("box", 0, -.22, BOX, 4);
      const sp = .72;
      if (bags && !side) {
        spots = [[-sp * BOX, 0], [sp * BOX, .02], [0, .14]];
        miniSpots = !n ? (ms === 1 ? [[.85, 0]] : ms === 2 ? [[.8, -.05], [.32, .2]] : [[.85, -.3], [.43, 0], [1.3, 0]])
          : ms === 1 ? [[-1.45, .06]] : ms === 2 ? [[-1.6, .1], [1.35, .12]] : [[-1.6, .1], [0, .14], [.55, .18]];
      } else if (n === 3 && ms) {
        spots = [[-1.2, -.5], [-1.85, 0], [.87, .02]];
        miniSpots = [[-.87, .06], [1.35, .08], [1.92, .06]];
      } else {
        spots = n === 1 ? [[1.0, -.2]] : n === 2 ? [[1.28, -.5], [.72, .1]] : [[1.12, -.63], [.9, 0], [1.95, 0]];
        miniSpots = n ? [[-.3, .15], [.2, .17], [-.75, .17]] : ms === 1 ? [[.85, 0]] : ms === 2 ? [[.8, -.05], [.32, .2]] : [[.85, -.3], [.43, 0], [1.3, 0]];
      }
      if (bags === 1) put("bag", side ? -1.5 : -.9 * BOX, side ? -.05 : -.15, side ? 1.3 : BAG, 0, { rot: -3, flip: true });
      if (bags === 2) { put("bag", -1.45 * BOX, -.3, BAG, 0, { rot: -3, flip: true }); put("bag", 1.17 * BOX, -.32, BAG, 0, { rot: 3 }); }
    } else {
      spots = n === 1 ? [[0, 0]] : n === 2 ? [[-.3, 0], [.3, .02]] : [[0, -.62], [-.44, 0], [.44, .02]];
      const wide = n === 3 && ms === 3 && !bags; // Grace's drawing: loaves spread wide, minis in a row between
      if (wide) spots = [[-.67, -.7], [-1.19, 0], [1.18, -.08]];
      if (bags) {
        put("bag", -.62, -.25, BAG, 0, { rot: -3 });
        if (bags === 2) put("bag", 0, -.55, BAG, -1, { rot: 4, flip: true });
        spots = spots.map(([x, y]) => [x + .15, y]);
      }
      const xr = n ? Math.max(...spots.slice(0, n).map(p => p[0])) + .5 : 0; // right edge of the loaves
      miniSpots = wide ? [[-.38, -.08], [-.02, -.33], [.44, -.06]]
        : n ? (ms === 1 ? [[xr + .12, .06]] : ms === 2 ? [[xr + .3, -.1], [xr + .02, .1]] : [[xr + .32, -.3], [xr + .04, .06], [xr + .58, .08]])
        : ms === 2 ? [[-.27, 0], [.27, .02]] : ms === 3 ? [[0, -.34], [-.34, 0], [.34, .02]] : [[0, 0]];
    }
    spots.slice(0, n).forEach(([x, y], i) => put("loaf", x, y, 1, 10 + (y > 0 ? 2 : 0) + i, { flip: i % 2 === 1, rot: Math.round(rnd(i, 3, n) * 12 - 6) }));
    miniSpots.slice(0, ms).forEach(([x, y], i) => put("small", x, y, MINI * (n || box ? 1 : 1.25), 20 + (y >= 0 ? 4 : 0) + i, { flip: i % 2 === 1, rot: Math.round(rnd(i, 5, ms) * 10 - 5) }));
    return slots;
  }

  // Fill a layout's slots with the order: loaves into loaf slots, minis/treats into small slots, the box stack grows from its slot
  function fill(slots, { loaves = [], smalls = [], boxes = [] }) {
    const items = [];
    let li = 0, si = 0;
    for (const s of slots) {
      if (s.slot === "box") {
        const nb = Math.max(1, Math.min(boxes.length, 3));
        for (let i = 0; i < nb; i++) items.push({ ...s, kind: "box", x: s.x + (i % 2 ? .04 : -.03), b: s.b - i * s.w * .3, z: s.z + i, rot: (s.rot || 0) + [-3, 2, -1][i], size: boxes[i] || 4, slotRef: s });
      } else if (s.slot === "bag") items.push({ ...s, kind: "bag", slotRef: s });
      else if (s.slot === "loaf") { const it = loaves[li++]; if (it) items.push({ ...s, kind: "loaf", src: it.src, slotRef: s }); }
      else if (s.slot === "small") { const it = smalls[si++]; if (it) items.push({ ...s, kind: it.treat ? "treat" : "mini", src: it.src, slotRef: s }); }
    }
    return items;
  }

  // Fit: scale the whole scene into the frame; a loaf never gets wider than 38% of it. Pass fit to hold a scale (editor drags).
  function fitOf(items) {
    const hOf = it => it.w * HR[it.kind];
    const x0 = Math.min(...items.map(i => i.x - i.w / 2)), x1 = Math.max(...items.map(i => i.x + i.w / 2));
    const y0 = Math.min(...items.map(i => i.b - hOf(i))), y1 = Math.max(...items.map(i => i.b));
    return { k: Math.min(94 / (x1 - x0), (H - 8) / (y1 - y0), 38), cx: (x0 + x1) / 2, y1 };
  }

  function render(items, fit) {
    if (!items.length) return "";
    const f = fit || fitOf(items), ground = H - 4;
    return items.map((it, idx) => ({ it, idx })).sort((a, b) => a.it.z - b.it.z).map(({ it, idx }) => {
      const w = it.w * f.k, h = it.w * HR[it.kind] * f.k, left = 50 + (it.x - f.cx) * f.k, top = ground - (f.y1 - it.b) * f.k - h / 2;
      const pos = `left:${left.toFixed(2)}%;top:${(top / H * 100).toFixed(2)}%;width:${w.toFixed(2)}%;z-index:${Math.round(it.z) + 2}`;
      const tf = `translate(-50%,-50%) rotate(${it.rot || 0}deg)`, data = `data-idx="${idx}"`;
      if (it.kind === "bag") return `<img ${data} class="loose shop-bag" src="assets/shop-bag${it.flip ? "-flip" : ""}.webp" alt="" style="${pos};transform:${tf}" />`;
      if (it.kind === "box") return `<img ${data} class="loose box" src="assets/pack-box${it.size}.webp" alt="" style="${pos};transform:${tf}" />`;
      if (it.kind === "treat") return `<img ${data} class="loose" src="${it.src}" alt="" style="${pos};transform:${tf}${it.flip ? " scaleX(-1)" : ""}" />`;
      if (it.kind === "mini") return `<span ${data} class="wrapped mini-bag" style="${pos};transform:${tf}${it.flip ? " scaleX(-1)" : ""}">` +
        `<span class="w-flip"><img class="w-white" src="assets/mini-bag-fill.webp" alt="" />${MINI_BAG === "under" ? `<img class="w-white" src="assets/mini-bag-white.webp" alt="" />` : ""}` +
        `<img class="w-bread mini" src="${it.src}" alt="" />` +
        `<img class="w-wrap" src="assets/${MINI_BAG === "over" ? "mini-bag-white-on-top" : "mini-bag"}.webp" alt="" /></span></span>`;
      return `<span ${data} class="wrapped" style="${pos};transform:${tf}">` +
        `<span class="w-flip${it.flip ? " flipped" : ""}"><img class="w-fill" src="assets/bread-wrap-fill.webp" alt="" />` +
        `<img class="w-bread${it.src.includes("pretzel") ? " pretzel" : ""}${it.flip ? " flipped" : ""}" src="${it.src}" alt="" />` +
        `<img class="w-wrap" src="assets/bread-wrap${it.flip ? "-flipped" : ""}.webp" alt="" /></span></span>`;
    }).join("");
  }

  // Saved layouts: assets/layouts.json, or a preview saved from the editor on this device
  let saved = {};
  function setLayouts(obj) { saved = (obj && obj.layouts) || {}; }
  function layoutFor(k) { return saved[k] || defaultLayout(k); }
  const ready = fetch("assets/layouts.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => {
    let preview = null;
    try { preview = JSON.parse(localStorage.getItem("oas-layouts-preview") || "null"); } catch (e) {}
    setLayouts(preview || j);
    return { file: j, preview: !!preview };
  });

  // Shop entry point: order -> html
  function scene({ loaves = [], smalls = [], packs = [] }) {
    const s = sceneFor(loaves.length, packs.length, smalls.length), slots = layoutFor(keyOf(s));
    const items = fill(slots, { loaves: loaves.slice(0, s.n), smalls: smalls.slice(0, s.ms), boxes: packs.slice(0, s.nBox) });
    // Scale and centre exactly as the editor shows this scene (always a full 3-box stack there),
    // so every piece sits where it was placed even when the order has only 1 or 2 boxes.
    const asEditor = fill(slots, { loaves: loaves.slice(0, s.n), smalls: smalls.slice(0, s.ms), boxes: s.box ? [4, 6, 4] : [] });
    return render(items, asEditor.length ? fitOf(asEditor) : undefined);
  }

  window.OASScene = { sceneFor, keyOf, parseKey, allKeys, label, defaultLayout, fill, fitOf, render, layoutFor, setLayouts, ready, scene, H, HR };
})();
