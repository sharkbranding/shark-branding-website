/**
 * Jednoduchá náhrada Supabase REST API pre UI testy v prehliadači (Playwright page.route).
 * Tabuľky sú v pamäti, podporuje základné filtre PostgREST, single/maybeSingle, count a zaznamenáva zápisy.
 */
let seq = 0;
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
    if (url.pathname.startsWith('/storage/v1/')) return reply(200, { Key: 'x', signedURL: '/x' });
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
