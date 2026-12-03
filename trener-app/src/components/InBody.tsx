/** InBody analýza: zápis meraní trénerom, porovnanie, grafy a fotka výpisu. Klient vidí iba na čítanie. */
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { supabase, must, safeFileName, signedUrl, uploadMedia } from '../lib/supabase';
import { useLoad } from '../lib/hooks';
import { diffDays, fmtDate, today } from '../lib/dates';
import { num, parseNum } from '../lib/format';
import type { Appointment, BodyMeasurement, Client } from '../lib/types';
import { Button, Card, Empty, Field, Icon, Input, Modal, Tabs, Textarea, useAction } from './ui';
import { LineChart } from './LineChart';
import { AppointmentModal } from './forms';
import { parseInBody } from '../lib/inbodyParse';
import { readInBodyText } from '../lib/inbodyRead';

type Key = 'weight_kg' | 'skeletal_muscle_kg' | 'fat_mass_kg' | 'body_fat_pct' | 'visceral_fat_level' | 'bmr_kcal' | 'inbody_score'
  | 'total_body_water_l' | 'protein_kg' | 'minerals_kg' | 'whr' | 'ecw_tbw';

/** better: +1 = vyššie je lepšie, -1 = nižšie je lepšie, 0 = neutrálne */
export const INBODY_FIELDS: { key: Key; label: string; unit: string; digits: number; better: 1 | -1 | 0; main?: boolean }[] = [
  { key: 'weight_kg', label: 'Hmotnosť', unit: 'kg', digits: 1, better: 0, main: true },
  { key: 'skeletal_muscle_kg', label: 'Kostrová svalová hmota', unit: 'kg', digits: 1, better: 1, main: true },
  { key: 'fat_mass_kg', label: 'Tuková hmota', unit: 'kg', digits: 1, better: -1, main: true },
  { key: 'body_fat_pct', label: 'Percento tuku', unit: '%', digits: 1, better: -1, main: true },
  { key: 'visceral_fat_level', label: 'Viscerálny tuk (úroveň)', unit: '', digits: 0, better: -1, main: true },
  { key: 'bmr_kcal', label: 'Bazálny metabolizmus', unit: 'kcal', digits: 0, better: 1, main: true },
  { key: 'inbody_score', label: 'InBody skóre', unit: 'b.', digits: 0, better: 1, main: true },
  { key: 'total_body_water_l', label: 'Celková voda v tele', unit: 'l', digits: 1, better: 0 },
  { key: 'protein_kg', label: 'Bielkoviny', unit: 'kg', digits: 1, better: 1 },
  { key: 'minerals_kg', label: 'Minerály', unit: 'kg', digits: 2, better: 0 },
  { key: 'whr', label: 'Pomer pás / boky', unit: '', digits: 2, better: -1 },
  { key: 'ecw_tbw', label: 'ECW / TBW', unit: '', digits: 3, better: 0 },
];
const SEGMENTS = [
  { key: 'ra', label: 'Pravá ruka' }, { key: 'la', label: 'Ľavá ruka' }, { key: 'tr', label: 'Trup' },
  { key: 'rl', label: 'Pravá noha' }, { key: 'll', label: 'Ľavá noha' },
];

function Delta({ cur, prev, better, unit, digits }: { cur?: number | null; prev?: number | null; better: 1 | -1 | 0; unit: string; digits: number }) {
  if (cur == null || prev == null) return <span className="muted">–</span>;
  const d = Number(cur) - Number(prev);
  if (Math.abs(d) < Math.pow(10, -digits) / 2) return <span className="muted">±0</span>;
  const good = better === 0 ? null : better * d > 0;
  return <span className={good == null ? '' : good ? 'delta-good' : 'delta-bad'}>{d > 0 ? '+' : ''}{num(d, digits)}{unit ? ` ${unit}` : ''}</span>;
}

export function InBodyCard({ client, readOnly }: { client: Client; readOnly?: boolean }) {
  const { data, reload } = useLoad(async () => {
    const [m, next] = await Promise.all([
      supabase.from('body_measurements').select('*').eq('client_id', client.id).eq('inbody', true).order('measured_on', { ascending: false }).then(must),
      supabase.from('appointments').select('*').eq('client_id', client.id).eq('kind', 'progress').in('status', ['scheduled', 'rescheduled'])
        .gte('starts_at', new Date().toISOString()).order('starts_at').limit(1).then((r) => (r.data ?? []) as Appointment[]),
    ]);
    return { list: [...(m as BodyMeasurement[])].sort((a, b) => (a.measured_on < b.measured_on ? 1 : -1)), next: next[0] ?? null };
  }, [client.id]);
  const [form, setForm] = useState<BodyMeasurement | 'new' | null>(null);
  const [detail, setDetail] = useState<BodyMeasurement | null>(null);
  const [plan, setPlan] = useState(false);
  const [chart, setChart] = useState<'composition' | 'weight' | 'pct'>('composition');

  if (!data) return <Card title="InBody analýza"><Empty>Načítavam…</Empty></Card>;
  const [cur, prev] = data.list;
  const first = data.list[data.list.length - 1];
  const asc = [...data.list].reverse();
  const since = cur ? diffDays(today(), cur.measured_on) : null;
  const series = (k: Key) => asc.filter((x) => x[k] != null).map((x) => ({ x: x.measured_on, y: Number(x[k]) }));

  return (
    <Card title={<span className="row"><span className="badge badge-teal">InBody</span> analýza tela</span>}
      actions={!readOnly && <Button size="sm" variant="primary" icon="plus" onClick={() => setForm('new')}>Nové meranie</Button>}>
      {!cur ? (
        <Empty action={!readOnly && <Button icon="plus" onClick={() => setForm('new')}>Zapísať prvé meranie</Button>}>
          {readOnly ? 'Zatiaľ nemáš InBody meranie.' : 'Zatiaľ žiadne InBody meranie.'}
        </Empty>
      ) : (
        <div className="stack">
          <div className="row-between small">
            <span className="muted">Posledné meranie <b style={{ color: 'var(--text)' }}>{fmtDate(cur.measured_on, true)}</b>{since != null && since > 0 ? ` · pred ${since} d` : ''}{data.list.length > 1 ? ` · ${data.list.length} meraní` : ''}</span>
            {data.next ? <span className="badge badge-blue">Ďalšie: {fmtDate(new Date(data.next.starts_at).toISOString().slice(0, 10))}</span>
              : !readOnly && <button className="btn btn-ghost btn-sm" onClick={() => setPlan(true)}><Icon name="calendar" size={14} /> Naplánovať ďalšie</button>}
          </div>
          {!readOnly && since != null && since >= 28 && !data.next && <div className="warn-box">Od posledného merania uplynulo {since} dní – je čas na ďalšie.</div>}

          <div className="inbody-grid">
            {INBODY_FIELDS.filter((f) => f.main && cur[f.key] != null).map((f) => (
              <div key={f.key} className="inbody-kpi">
                <span className="stat-label">{f.label}</span>
                <span className="stat-value">{num(Number(cur[f.key]), f.digits)}<small> {f.unit}</small></span>
                <span className="small"><Delta cur={cur[f.key]} prev={prev?.[f.key]} better={f.better} unit={f.unit} digits={f.digits} /> <span className="muted">od minula</span></span>
              </div>
            ))}
          </div>

          {data.list.length > 1 && (
            <>
              <Tabs tabs={[{ key: 'composition', label: 'Svaly a tuk' }, { key: 'weight', label: 'Hmotnosť' }, { key: 'pct', label: '% tuku' }]} value={chart} onChange={setChart} />
              {chart === 'composition' && <LineChart unit="kg" series={[
                { label: 'Svalová hmota', color: '#2f9e44', points: series('skeletal_muscle_kg') },
                { label: 'Tuková hmota', color: '#e8590c', points: series('fat_mass_kg') },
              ].filter((s) => s.points.length)} />}
              {chart === 'weight' && <LineChart unit="kg" series={[{ label: 'Hmotnosť', color: '#7ab800', points: series('weight_kg') }]} />}
              {chart === 'pct' && <LineChart unit="%" series={[{ label: '% tuku', color: '#e8590c', points: series('body_fat_pct') }]} />}

              <div className="table-wrap">
                <table className="compare">
                  <thead><tr><th></th><th className="right">Prvé<br />{fmtDate(first.measured_on)}</th><th className="right">Teraz<br />{fmtDate(cur.measured_on)}</th><th className="right">Celkovo</th></tr></thead>
                  <tbody>
                    {INBODY_FIELDS.filter((f) => cur[f.key] != null || first[f.key] != null).map((f) => (
                      <tr key={f.key}><td>{f.label}</td>
                        <td className="num">{first[f.key] != null ? num(Number(first[f.key]), f.digits) : '–'}</td>
                        <td className="num"><b>{cur[f.key] != null ? num(Number(cur[f.key]), f.digits) : '–'}</b></td>
                        <td className="num"><Delta cur={cur[f.key]} prev={first[f.key]} better={f.better} unit={f.unit} digits={f.digits} /></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="list">
            {data.list.map((x) => (
              <button key={x.id} className="list-item" style={{ width: '100%', background: 'none', border: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid var(--border)' }} onClick={() => setDetail(x)}>
                <span className="grow"><b>{fmtDate(x.measured_on, true)}</b>
                  <span className="meta" style={{ display: 'block' }}>{[x.weight_kg != null && `${num(Number(x.weight_kg), 1)} kg`, x.skeletal_muscle_kg != null && `svaly ${num(Number(x.skeletal_muscle_kg), 1)} kg`, x.body_fat_pct != null && `tuk ${num(Number(x.body_fat_pct), 1)} %`].filter(Boolean).join(' · ')}</span></span>
                {x.photo_path && <Icon name="camera" size={16} className="muted" />}
                <Icon name="arrow" size={15} className="muted" />
              </button>
            ))}
          </div>
        </div>
      )}
      <InBodyForm open={form !== null} client={client} edit={form === 'new' ? null : form} previous={cur ?? null} onClose={() => setForm(null)} onSaved={reload} />
      <InBodyDetail m={detail} client={client} readOnly={readOnly} onClose={() => setDetail(null)} onEdit={(m) => { setDetail(null); setForm(m); }} onDeleted={() => { setDetail(null); void reload(); }} />
      {!readOnly && <AppointmentModal open={plan} onClose={() => setPlan(false)} onSaved={reload} clients={[client]} defaultClientId={client.id} defaultKind="progress" />}
    </Card>
  );
}

function InBodyForm({ open, client, edit, previous, onClose, onSaved }: { open: boolean; client: Client; edit: BodyMeasurement | null; previous: BodyMeasurement | null; onClose: () => void; onSaved: () => void }) {
  const { session } = useAuth();
  const [v, setV] = useState<Record<string, string>>({});
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [seg, setSeg] = useState(false);
  const [scan, setScan] = useState<{ state: 'idle' | 'busy' | 'done' | 'fail'; msg: string; pct?: number; filled?: string[] }>({ state: 'idle', msg: '' });
  const { busy, run } = useAction();
  useEffect(() => {
    if (!open) return;
    const init: Record<string, string> = {};
    if (edit) {
      for (const f of INBODY_FIELDS) if (edit[f.key] != null) init[f.key] = String(edit[f.key]);
      for (const s of SEGMENTS) {
        if (edit.seg_lean?.[s.key] != null) init[`lean_${s.key}`] = String(edit.seg_lean[s.key]);
        if (edit.seg_fat?.[s.key] != null) init[`fat_${s.key}`] = String(edit.seg_fat[s.key]);
      }
    }
    setV(init); setDate(edit?.measured_on ?? today()); setNote(edit?.note ?? ''); setPhoto(null); setScan({ state: 'idle', msg: '' });
    setSeg(Boolean(edit?.seg_lean || edit?.seg_fat));
  }, [open, edit]);

  async function pickFile(f: File | null) {
    setPhoto(f);
    if (!f) return;
    setScan({ state: 'busy', msg: 'Čítam výpis…' });
    try {
      const text = await readInBodyText(f, (msg, pct) => setScan({ state: 'busy', msg, pct }));
      const { values, date: d } = parseInBody(text);
      const keys = Object.keys(values) as Key[];
      if (!keys.length) { setScan({ state: 'fail', msg: 'Z výpisu sa nepodarilo prečítať žiadne hodnoty. Skús ostrejšiu fotku (celý výpis, rovno, bez odleskov) alebo PDF – alebo hodnoty prepíš ručne.' }); return; }
      setV((old) => { const n = { ...old }; for (const k of keys) n[k] = String(values[k]).replace('.', ','); return n; });
      if (d && !edit) setDate(d);
      setScan({ state: 'done', msg: '', filled: keys.map((k) => INBODY_FIELDS.find((x) => x.key === k)!.label) });
    } catch (e) {
      console.error(e);
      setScan({ state: 'fail', msg: 'Výpis sa nepodarilo prečítať (skontroluj internet). Súbor sa aj tak uloží k meraniu – hodnoty prepíš ručne.' });
    }
  }

  const val = (k: string) => parseNum(v[k] ?? '');
  // dopočítané hodnoty, ak chýbajú
  const w = val('weight_kg');
  const autoPct = w && val('fat_mass_kg') != null && !v.body_fat_pct ? (val('fat_mass_kg')! / w) * 100 : null;

  async function save() {
    const row: Record<string, unknown> = { trainer_id: session!.user.id, client_id: client.id, measured_on: date, inbody: true, note: note || null };
    for (const f of INBODY_FIELDS) row[f.key] = val(f.key);
    if (row.body_fat_pct == null && autoPct != null) row.body_fat_pct = Math.round(autoPct * 10) / 10;
    if (['visceral_fat_level', 'bmr_kcal', 'inbody_score'].some((k) => row[k] != null)) for (const k of ['visceral_fat_level', 'bmr_kcal', 'inbody_score']) if (row[k] != null) row[k] = Math.round(row[k] as number);
    const lean = Object.fromEntries(SEGMENTS.map((s) => [s.key, val(`lean_${s.key}`)]).filter(([, x]) => x != null));
    const fat = Object.fromEntries(SEGMENTS.map((s) => [s.key, val(`fat_${s.key}`)]).filter(([, x]) => x != null));
    row.seg_lean = Object.keys(lean).length ? lean : null;
    row.seg_fat = Object.keys(fat).length ? fat : null;
    if (INBODY_FIELDS.every((f) => row[f.key] == null)) { alert('Zadaj aspoň jednu hodnotu.'); return; }
    const ok = await run(async () => {
      if (photo) row.photo_path = await uploadMedia(`${client.trainer_id}/${client.id}/inbody/${safeFileName(photo.name)}`, photo);
      if (edit) must(await supabase.from('body_measurements').update(row).eq('id', edit.id).select('id'));
      else must(await supabase.from('body_measurements').insert(row).select('id'));
      return true;
    }, 'InBody meranie uložené');
    if (ok) { onSaved(); onClose(); }
  }

  const input = (k: string, label: string, unit: string, placeholder?: string) => (
    <Field key={k} label={`${label}${unit ? ` (${unit})` : ''}`}>
      <Input inputMode="decimal" aria-label={label} placeholder={placeholder} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
    </Field>
  );
  const prevHint = (k: Key) => (previous?.[k] != null ? `minule ${num(Number(previous[k]), 2)}` : undefined);
  return (
    <Modal open={open} onClose={onClose} title={edit ? 'Upraviť InBody meranie' : 'Nové InBody meranie'} wide
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy || scan.state === 'busy'}>Uložiť meranie</Button></>}>
      <div className="stack">
        <div className="inbody-scan">
          <b>Nahraj výpis InBody – hodnoty sa vyplnia samé</b>
          <span className="small muted">Fotka z galérie, odfotený výpis alebo PDF z aplikácie InBody.</span>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <label className="btn btn-primary btn-md"><Icon name="up" /> Vybrať fotku alebo PDF
              <input type="file" accept="image/*,application/pdf" hidden aria-label="Vybrať fotku alebo PDF" onChange={(e) => { void pickFile(e.target.files?.[0] ?? null); e.target.value = ''; }} /></label>
            <label className="btn btn-secondary btn-md"><Icon name="camera" /> Odfotiť
              <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void pickFile(e.target.files?.[0] ?? null); e.target.value = ''; }} /></label>
          </div>
          {photo && <span className="small">Súbor: <b>{photo.name}</b> (uloží sa k meraniu)</span>}
          {scan.state === 'busy' && <div className="small"><span className="spinner-inline" /> {scan.msg}{scan.pct != null ? ` ${scan.pct} %` : ''}</div>}
          {scan.state === 'done' && <div className="ok-box small">Načítal som {scan.filled!.length} {scan.filled!.length === 1 ? 'hodnotu' : scan.filled!.length < 5 ? 'hodnoty' : 'hodnôt'}: {scan.filled!.join(', ')}. <b>Skontroluj ich podľa výpisu</b> a doplň, čo chýba.</div>}
          {scan.state === 'fail' && <div className="warn-box small">{scan.msg}</div>}
        </div>
        <p className="small muted">Hodnoty môžeš aj prepísať ručne. Vyplň len to, čo potrebuješ – ostatné môže ostať prázdne.</p>
        <div className="form-grid">
          <Field label="Dátum merania"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <h3>Hlavné hodnoty</h3>
        <div className="form-grid">
          {INBODY_FIELDS.filter((f) => f.main).map((f) => input(f.key, f.label, f.unit, prevHint(f.key)))}
        </div>
        {autoPct != null && <p className="small muted">Percento tuku sa dopočíta: {num(autoPct, 1)} %</p>}
        <h3>Zloženie tela</h3>
        <div className="form-grid">
          {INBODY_FIELDS.filter((f) => !f.main).map((f) => input(f.key, f.label, f.unit, prevHint(f.key)))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setSeg(!seg)}>{seg ? 'Skryť segmentálnu analýzu' : '+ Segmentálna analýza (ruky, trup, nohy)'}</button>
        {seg && (
          <div className="table-wrap">
            <table className="compare">
              <thead><tr><th></th><th>Svalová hmota (kg)</th><th>Tuková hmota (kg)</th></tr></thead>
              <tbody>{SEGMENTS.map((s) => (
                <tr key={s.key}><td>{s.label}</td>
                  <td><input className="input input-sm" inputMode="decimal" aria-label={`${s.label} svaly`} value={v[`lean_${s.key}`] ?? ''} onChange={(e) => setV({ ...v, [`lean_${s.key}`]: e.target.value })} /></td>
                  <td><input className="input input-sm" inputMode="decimal" aria-label={`${s.label} tuk`} value={v[`fat_${s.key}`] ?? ''} onChange={(e) => setV({ ...v, [`fat_${s.key}`]: e.target.value })} /></td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <Field label="Poznámka"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="napr. meranie ráno nalačno" /></Field>
      </div>
    </Modal>
  );
}

function InBodyDetail({ m, client, readOnly, onClose, onEdit, onDeleted }: { m: BodyMeasurement | null; client: Client; readOnly?: boolean; onClose: () => void; onEdit: (m: BodyMeasurement) => void; onDeleted: () => void }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const { run } = useAction();
  useEffect(() => { setPhoto(null); if (m?.photo_path) signedUrl(m.photo_path).then(setPhoto); }, [m?.photo_path]);
  if (!m) return null;
  const bmi = m.weight_kg && client.height_cm ? Number(m.weight_kg) / ((Number(client.height_cm) / 100) ** 2) : null;
  return (
    <Modal open onClose={onClose} title={`InBody ${fmtDate(m.measured_on, true)}`}
      footer={!readOnly && <>
        <Button variant="danger" icon="trash" onClick={async () => { if (!confirm('Vymazať meranie?')) return; const ok = await run(async () => { must(await supabase.from('body_measurements').delete().eq('id', m.id).select('id')); return true; }, 'Vymazané'); if (ok) onDeleted(); }} aria-label="Vymazať" />
        <Button icon="edit" onClick={() => onEdit(m)}>Upraviť</Button>
      </>}>
      <div className="stack">
        <table className="compare"><tbody>
          {INBODY_FIELDS.filter((f) => m[f.key] != null).map((f) => <tr key={f.key}><td>{f.label}</td><td className="num"><b>{num(Number(m[f.key]), f.digits)}</b> {f.unit}</td></tr>)}
          {bmi && <tr><td>BMI</td><td className="num"><b>{num(bmi, 1)}</b></td></tr>}
        </tbody></table>
        {(m.seg_lean || m.seg_fat) && (
          <table className="compare">
            <thead><tr><th>Segment</th><th className="right">Svaly (kg)</th><th className="right">Tuk (kg)</th></tr></thead>
            <tbody>{SEGMENTS.map((s) => <tr key={s.key}><td>{s.label}</td><td className="num">{m.seg_lean?.[s.key] ?? '–'}</td><td className="num">{m.seg_fat?.[s.key] ?? '–'}</td></tr>)}</tbody>
          </table>
        )}
        {m.note && <p className="small pre">{m.note}</p>}
        {m.photo_path && (photo ? (/\.pdf$/i.test(m.photo_path)
          ? <a className="btn btn-secondary btn-md" href={photo} target="_blank" rel="noreferrer"><Icon name="eye" /> Otvoriť výpis (PDF)</a>
          : <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="Výpis InBody" style={{ width: '100%', borderRadius: 16 }} /></a>) : <span className="small muted">Načítavam výpis…</span>)}
      </div>
    </Modal>
  );
}
