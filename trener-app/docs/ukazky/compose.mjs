// Poskladá prezentačné obrázky (1080×1350, 2×) z obrazoviek aplikácie.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const DIR = process.argv[2];
const OUT = `${DIR}/out`; mkdirSync(OUT, { recursive: true });
const img = (n) => `file://${DIR}/shots/${n}.png`;

const phone = (shot, { w = 440, rot = 0, x = 0, y = 0, z = 1, scale = 1 } = {}) => `
  <div class="phone" style="width:${w}px;transform:translate(${x}px,${y}px) rotate(${rot}deg) scale(${scale});z-index:${z}">
    <div class="screen">
      <div class="status"><span>9:41</span><span class="icons"><i class="sig"></i><i class="wifi"></i><i class="bat"></i></span></div>
      <img src="${img(shot)}">
    </div>
    <div class="island"></div>
  </div>`;

const css = `
* { box-sizing: border-box; margin: 0; }
body { width: 1080px; height: 1350px; overflow: hidden; font-family: 'Inter', sans-serif; background: #0a0d14; color: #fff; position: relative; }
.bg { position: absolute; inset: 0; background:
  radial-gradient(900px 600px at 85% -5%, rgba(197,241,53,.30), transparent 60%),
  radial-gradient(700px 500px at -10% 105%, rgba(197,241,53,.14), transparent 60%),
  linear-gradient(180deg, #0d1220 0%, #0a0d14 100%); }
.grid { position: absolute; inset: 0; background-image: linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px); background-size: 54px 54px; mask-image: radial-gradient(ellipse at 50% 20%, #000 30%, transparent 75%); }
.top { position: absolute; left: 80px; right: 80px; top: 78px; z-index: 5; }
.brand { display: inline-flex; align-items: center; gap: 14px; padding: 10px 20px 10px 10px; border-radius: 999px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.10); font-weight: 600; font-size: 22px; color: #d0d5dd; }
.brand b { width: 40px; height: 40px; border-radius: 12px; background: #c5f135; color: #0a0d14; display: grid; place-items: center; font-weight: 800; font-size: 22px; }
h1 { font-size: 76px; line-height: 1.02; letter-spacing: -.035em; font-weight: 800; margin-top: 34px; }
h1 em { font-style: normal; color: #c5f135; }
p.sub { margin-top: 22px; font-size: 28px; line-height: 1.4; color: #98a2b3; max-width: 860px; font-weight: 450; }
.chips { display: flex; gap: 10px; margin-top: 26px; flex-wrap: wrap; }
.chip { padding: 9px 16px; border-radius: 999px; background: rgba(197,241,53,.10); border: 1px solid rgba(197,241,53,.35); color: #dff59b; font-size: 19px; font-weight: 600; }
.stage { position: absolute; left: 0; right: 0; bottom: -250px; display: flex; justify-content: center; align-items: flex-end; }
.phone { position: relative; flex: none; border-radius: 66px; padding: 14px; background: linear-gradient(145deg, #2b3140, #0b0d12 40%, #1b1f28);
  box-shadow: 0 0 0 2px #3a4152 inset, 0 50px 120px -20px rgba(0,0,0,.8), 0 0 80px -10px rgba(197,241,53,.18); margin: 0 -40px; }
.screen { position: relative; border-radius: 52px; overflow: hidden; background: #f5f6f8; aspect-ratio: 390 / 888; }
.screen img { display: block; width: 100%; }
.status { height: 44px; padding: 0 34px; display: flex; align-items: center; justify-content: space-between; font-weight: 650; font-size: 17px; color: #101828; background: #f5f6f8; }
.icons { display: flex; gap: 6px; align-items: center; }
.icons i { display: block; background: #101828; }
.sig { width: 18px; height: 11px; clip-path: polygon(0 100%, 25% 100%, 25% 70%, 50% 70%, 50% 40%, 75% 40%, 75% 0, 100% 0, 100% 100%); }
.wifi { width: 16px; height: 11px; border-radius: 16px 16px 2px 2px; clip-path: polygon(50% 100%, 0 25%, 100% 25%); }
.bat { width: 26px; height: 12px; border-radius: 3px; box-shadow: 0 0 0 1.5px #101828; background: linear-gradient(90deg, #101828 75%, transparent 75%) !important; }
.island { position: absolute; top: 26px; left: 50%; transform: translateX(-50%); width: 122px; height: 34px; border-radius: 20px; background: #000; }
.foot { position: absolute; left: 80px; bottom: 56px; z-index: 6; font-size: 20px; color: #667085; font-weight: 500; }
`;

const slide = (name, head, sub, stage, chips = []) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"><style>${css}</style></head>
<body><div class="bg"></div><div class="grid"></div>
<div class="top"><div class="brand"><b>M</b>Mario · osobný tréner</div><h1>${head}</h1><p class="sub">${sub}</p>
${chips.length ? `<div class="chips">${chips.map((c) => `<span class="chip">${c}</span>`).join('')}</div>` : ''}</div>
<div class="stage">${stage}</div></body></html>`;

const slides = [
  ['01-aplikacia', 'Tvoj tréner<br><em>vo vrecku.</em>', 'Plány, kalendár, dochádzka, InBody a strava – v jednej modernej aplikácii pre trénera aj klientov.',
    phone('client-home', { w: 400, rot: -9, y: 40, z: 1 }) + phone('dashboard', { w: 460, z: 3, y: -40 }) + phone('calendar', { w: 400, rot: 9, y: 40, z: 2 }), ['iPhone & Android', 'Bez inštalácie z obchodu']],
  ['02-prehlad', 'Celý deň<br><em>na jeden pohľad.</em>', 'Dnešné tréningy, dochádzka, tržby za mesiac a všetko, čo treba vybaviť.',
    phone('dashboard', { w: 520, y: -10 }), ['8 tréningov denne', 'Tržby', 'Úlohy']],
  ['03-kalendar', 'Dochádzka<br><em>jedným ťuknutím.</em>', '✓ prišiel, ✗ neprišiel – tréning sa sám odpočíta z balíka a klient hneď vidí zostatok.',
    phone('calendar', { w: 470, rot: -4, x: 10, z: 2 }) + phone('month', { w: 420, rot: 6, y: 70, z: 1 }), ['Deň · týždeň · mesiac', 'Voľné hodiny']],
  ['04-trening', 'Tréningy<br><em>na mieru.</em>', 'Váha pre každú sériu, progresia jedným klikom a posledný výkon klienta priamo pri cviku.',
    phone('plan', { w: 470, rot: -5, z: 2 }) + phone('client-workout', { w: 420, rot: 6, y: 70, z: 1 }), ['40 · 45 · 50 kg', 'Superséria', 'Video techniky']],
  ['05-inbody', 'InBody<br><em>a pokrok.</em>', 'Svaly, tuk, viscerálny tuk a skóre – porovnanie s minulým aj prvým meraním.',
    phone('inbody', { w: 470, rot: -4, z: 2 }) + phone('client-progress', { w: 420, rot: 6, y: 70, z: 1 }), ['+0,7 kg svalov', '−2,7 kg tuku']],
  ['06-klient', 'Klient má<br><em>všetko v mobile.</em>', 'Zostatok balíka, dnešný tréning, spálené kalórie za mesiac a správy trénerovi.',
    phone('client-home', { w: 470, rot: -4, z: 2 }) + phone('client-workout', { w: 420, rot: 6, y: 70, z: 1 }), ['4 z 10 tréningov', 'Spálené kcal']],
  ['07-strava', 'Kalkulačka<br><em>kalórií.</em>', 'BMI, bazálny metabolizmus, denný výdaj a makrá – alebo vlastné kalórie nastavené trénerom.',
    phone('calculator', { w: 520, y: -10 }), ['BMI', 'Makrá', 'Jedálniček']],
];

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
for (const [name, h, sub, stage, chips] of slides) {
  const f = `${DIR}/${name}.html`;
  writeFileSync(f, slide(name, h, sub, stage, chips));
  await p.goto('file://' + f); await p.waitForTimeout(900);
  await p.screenshot({ path: `${OUT}/${name}.png` });
}
await b.close();
console.log('ok');
