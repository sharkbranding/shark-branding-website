/**
 * Jednoduchá náhrada Supabase REST API pre UI testy v prehliadači (Playwright page.route).
 * Tabuľky sú v pamäti, podporuje základné filtre PostgREST, single/maybeSingle, count a zaznamenáva zápisy.
 */
import { deflateSync } from 'node:zlib';
let seq = 0;

/** jednofarebný PNG (3×4) – náhrada fotiek v úložisku */
function png(r, g, b, w = 30, h = 40) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; const shade = y < h * 0.25 ? 1.15 : 1; raw[o] = Math.min(255, r * shade); raw[o + 1] = Math.min(255, g * shade); raw[o + 2] = Math.min(255, b * shade); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
import { readFileSync, existsSync } from 'node:fs';
const demo = (path) => { const d = process.env.DEMO_IMG_DIR; const f = d && `${d}/${path.split('/').pop().replace('.jpg', '.png')}`; return f && existsSync(f) ? readFileSync(f) : null; };
const imgFor = (path) => demo(path) ?? (path.includes('after') || path.endsWith('2.jpg') ? png(90, 160, 120) : png(170, 110, 90));
export function createMock(tables, rpc = {}) {
  const writes = [];
  const match = (row, key, raw) => {
    if (key.includes('.')) return true; // filtre na vnorených tabuľkách ignorujeme
    const v = row[key];
    const [op, ...rest] = raw.split('.');
    const val = rest.join('.');
    const s = v == null ? null : String(v);
    switch (op) {
      case 'eq': return s === val;
      case 'neq': return s !== val;
      case 'is': return val === 'null' ? v == null : String(v) === val;
      case 'in': return val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).includes(s);
      case 'gte': return s != null && s >= val;
      case 'gt': return s != null && s > val;
      case 'lte': return s != null && s <= val;
      case 'lt': return s != null && s < val;
      default: return true;
    }
  };
  async function handle(route) {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const headers = req.headers();
    const wantsObject = (headers['accept'] ?? '').includes('vnd.pgrst.object');
    const reply = (status, body, extra = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...extra }, body: body === undefined ? '' : JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.pathname.startsWith('/auth/v1/')) { if (method === 'POST') writes.push({ method: 'AUTH', table: url.pathname, body: req.postData() ? JSON.parse(req.postData()) : null }); return reply(200, {}); }
    if (url.pathname.startsWith('/storage/v1/')) {
      const sp = decodeURIComponent(url.pathname.replace('/storage/v1/', ''));
      if (method === 'POST' && sp === 'object/sign/media') {
        const { paths } = JSON.parse(req.postData() ?? '{}');
        return reply(200, paths.map((p) => ({ path: p, signedURL: `/object/sign/media/${p}?token=t`, error: null })));
      }
      if (method === 'GET' && /^object\/(sign\/|authenticated\/)?media\//.test(sp)) {
        return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: imgFor(sp) });
      }
      if (method === 'POST' && sp.startsWith('object/media/')) { writes.push({ method: 'UPLOAD', table: sp.slice('object/media/'.length), body: null }); return reply(200, { Key: sp }); }
      return reply(200, { Key: 'x', signedURL: '/x' });
    }
    const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([\w]+)/);
    if (!m) return reply(404, {});
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    if (m[1]) {
      writes.push({ method: 'RPC', table: m[2], body });
      const fn = rpc[m[2]];
      return reply(200, fn ? fn(body) : null);
    }
    const table = m[2];
    const rows = (tables[table] ??= []);
    const filters = [...url.searchParams.entries()].filter(([k]) => !['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k));
    const sel = rows.filter((r) => filters.every(([k, v]) => match(r, k, v)));
    if (method === 'GET' || method === 'HEAD') {
      if ((headers['prefer'] ?? '').includes('count=exact')) {
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(0, sel.length - 1)}/${sel.length}`, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }, body: method === 'HEAD' ? '' : JSON.stringify(sel) });
      }
      if (wantsObject) return sel.length ? reply(200, sel[0]) : reply(406, { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' });
      return reply(200, sel);
    }
    if (method === 'POST') {
      const list = (Array.isArray(body) ? body : [body]).map((r) => ({ id: `new-${++seq}`, ...r }));
      rows.push(...list);
      writes.push({ method, table, body });
      return reply(201, wantsObject ? list[0] : list);
    }
    if (method === 'PATCH') {
      for (const r of sel) Object.assign(r, body);
      writes.push({ method, table, body, filters: Object.fromEntries(filters) });
      return reply(200, wantsObject ? sel[0] : sel);
    }
    if (method === 'DELETE') {
      tables[table] = rows.filter((r) => !sel.includes(r));
      writes.push({ method, table, filters: Object.fromEntries(filters) });
      return reply(200, sel);
    }
    return reply(405, {});
  }
  return { handle, writes, tables };
}

/** falošná relácia supabase-js uložená v localStorage */
export function sessionScript(user) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp, email: user.email })}.sig`;
  const session = { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp,
    user: { id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
  return `localStorage.setItem('sb-localhost-auth-token', ${JSON.stringify(JSON.stringify(session))});`;
}
