const { launch, sleep } = require("./cdp.cjs"), fs = require("fs");
(async () => { const b = await launch(9361, "art"); try { fs.mkdirSync("artes", { recursive: true }); const p = await b.page(1080, 1400, 1); await p.go("file:///" + __dirname.replace(/\\/g, "/") + "/artes.html"); await p.until("document.fonts.status==='loaded'&&[...document.images].every(i=>i.complete&&i.naturalWidth)"); await sleep(400);
  const r = await p.ev("[...document.querySelectorAll('section')].map(e=>{const r=e.getBoundingClientRect();return [e.id.slice(1),r.x,r.y+scrollY,r.width,r.height]})");
  const only = process.argv.slice(2); for (const [n, x, y, width, height] of r) if (!only.length || only.some((o) => n.startsWith(o))) await p.shot(`artes/${n}.png`, { x, y, width, height }); console.log(r.length, "artes");
} finally { await b.close(); } })().catch((e) => { console.error(e.message); process.exit(1); });
