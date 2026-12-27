const { chromium } = require('playwright');(async()=>{const b=await chromium.launch();const e=[];
const cases=[];for(const pk of [0,3,5])for(const nl of [0,1,2,3,5])for(const mn of [0,1,2,3]){if(nl+pk+mn)cases.push([nl,pk,mn]);}
const p=await b.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1});p.on('pageerror',x=>e.push(x.message));
await p.route(/stripe|workers\.dev/,r=>r.abort());await p.addInitScript(()=>localStorage.setItem('ollie-hungry-pop','seen'));await p.goto('http://localhost:8765/');await p.waitForTimeout(300);
for(const [nl,pk,mn] of cases){
await p.evaluate(([nl,pk,mn])=>{const ids=PRODUCTS.map(p=>p.id);state.loaf=Object.fromEntries(ids.map(i=>[i,0]));for(let k=0;k<nl;k++)state.loaf[ids[k%4]]++;state.minis=Object.fromEntries(ids.map(i=>[i,0]));for(let j=0;j<mn;j++)state.minis[ids[j%4]]++;state.packs=Array.from({length:pk},(_,i)=>({size:i%2?6:4,items:{[ids[0]]:2,[ids[1]]:2},qty:1}));renderCart();},[nl,pk,mn]);
await p.waitForTimeout(250);await p.locator('.form-intro .cart-pile').first().screenshot({path:`tools/out/feed-${nl}-${pk}-${mn}.png`});}
console.log(cases.length,'errors',e.join('|')||'none');await b.close();})();
