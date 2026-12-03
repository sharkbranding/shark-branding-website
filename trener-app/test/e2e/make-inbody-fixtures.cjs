// Vytvorí ukážkový výpis InBody (vymyslené hodnoty) ako PDF s textom a ako „fotku“ (PNG) na test automatického čítania.
// Spustenie: NODE_PATH=$(npm root -g) node test/e2e/make-inbody-fixtures.cjs
const { chromium } = require('playwright');
const path = require('node:path');
const OUT = path.join(__dirname, 'fixtures');
const scale = (a) => a.map((n) => `<span>${n}</span>`).join('');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:Arial,sans-serif;width:800px;margin:30px;color:#111;background:#fff;font-size:15px}
h1{font-size:28px;margin:0 0 6px} h2{font-size:17px;background:#222;color:#fff;padding:4px 8px;margin:22px 0 8px}
.hdr{display:flex;gap:30px;border:2px solid #111;padding:8px 12px}
table{border-collapse:collapse;width:100%} td{border-bottom:1px solid #999;padding:5px 6px}
.v{font-weight:bold;text-align:right} .r{color:#555;text-align:right}
.bar{display:grid;grid-template-columns:200px 1fr 70px;align-items:center;border-bottom:1px solid #999;padding:6px 0}
.sc{display:flex;justify-content:space-between;font-size:11px;color:#444}
</style></head><body>
<h1>InBody270</h1>
<div class="hdr"><span>ID 0042</span><span>Height 168cm</span><span>Age 31</span><span>Gender Female</span><span>Test Date / Time 2026.11.20 09:15</span></div>
<h2>Body Composition Analysis</h2>
<table>
<tr><td>Total Body Water (L)</td><td class="v">33.1</td><td class="r">(29.8~36.4)</td></tr>
<tr><td>Protein (kg)</td><td class="v">8.9</td><td class="r">(8.0~9.8)</td></tr>
<tr><td>Minerals (kg)</td><td class="v">3.12</td><td class="r">(2.75~3.37)</td></tr>
<tr><td>Body Fat Mass (kg)</td><td class="v">21.5</td><td class="r">(12.6~20.2)</td></tr>
<tr><td>Weight (kg)</td><td class="v">66.6</td><td class="r">(49.1~66.5)</td></tr>
</table>
<h2>Muscle-Fat Analysis</h2>
<div class="bar"><b>Weight (kg)</b><div class="sc">${scale([55, 70, 85, 100, 115, 130, 145, 160, 175])}</div><b>66.6</b></div>
<div class="bar"><b>SMM Skeletal Muscle Mass (kg)</b><div class="sc">${scale([70, 80, 90, 100, 110, 120, 130, 140, 150])}</div><b>24.5</b></div>
<div class="bar"><b>Body Fat Mass (kg)</b><div class="sc">${scale([40, 60, 80, 100, 160, 220, 280, 340, 400])}</div><b>21.5</b></div>
<h2>Obesity Analysis</h2>
<div class="bar"><b>PBF Percent Body Fat (%)</b><div class="sc">${scale([8, 13, 18, 23, 28, 33, 38, 43, 48])}</div><b>32.3</b></div>
<h2>Research Parameters</h2>
<table>
<tr><td>InBody Score</td><td class="v">72/100 Points</td></tr>
<tr><td>Visceral Fat Level</td><td class="v">Level 8</td></tr>
<tr><td>Basal Metabolic Rate</td><td class="v">1366 kcal</td></tr>
<tr><td>Waist-Hip Ratio</td><td class="v">0.89</td><td class="r">(0.75~0.85)</td></tr>
</table>
</body></html>`;

(async () => {
  require('node:fs').mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 860, height: 1100 } });
  await p.setContent(html);
  await p.pdf({ path: `${OUT}/inbody.pdf`, format: 'A4', printBackground: true });
  // „fotka“: mierne natočená, sivé pozadie, trocha rozmazania
  await p.setContent(`<body style="margin:0;background:#8a8a85;width:900px;height:1180px;overflow:hidden">
    <div style="transform:rotate(-1.6deg) translate(18px,14px);filter:blur(.5px) brightness(.96);background:#f6f4ee;width:860px;box-shadow:0 8px 30px #0006">${html.replace(/^[\s\S]*<body>|<\/body>[\s\S]*$/g, '')}</div></body>`);
  await p.addStyleTag({ content: html.match(/<style>([\s\S]*)<\/style>/)[1].replace(/body\{[^}]*\}/, '') + 'div{font-family:Arial,sans-serif;font-size:15px}' });
  await p.screenshot({ path: `${OUT}/inbody-foto.jpg`, type: 'jpeg', quality: 80 });
  await b.close();
  console.log('ok');
})();
