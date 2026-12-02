/** Fotky pred/po: nahrávanie, porovnanie s posuvníkom a obrázok na zdieľanie. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../lib/auth';
import { supabase, must, MEDIA_BUCKET, safeFileName } from '../lib/supabase';
import { useLoad } from '../lib/hooks';
import { diffDays, fmtDate, today } from '../lib/dates';
import { num, parseNum } from '../lib/format';
import type { Client } from '../lib/types';
import { Button, Card, Checkbox, Empty, Field, Icon, Input, Modal, Select, useAction, useToast } from './ui';

export interface ProgressPhoto { id: string; trainer_id: string; client_id: string; taken_on: string; pose: Pose; path: string; uploaded_by: string | null; created_at: string; weight_kg?: number | null }

const kg = (p?: ProgressPhoto) => (p?.weight_kg != null ? `${num(p.weight_kg, 1)} kg` : '');
/** rozdiel váhy medzi fotkami, napr. „−21,8 kg“ */
export function weightDiff(a?: ProgressPhoto, b?: ProgressPhoto): string {
  if (a?.weight_kg == null || b?.weight_kg == null) return '';
  const d = Math.round((b.weight_kg - a.weight_kg) * 10) / 10;
  return `${d > 0 ? '+' : d < 0 ? '−' : ''}${num(Math.abs(d), 1)} kg`;
}
/** štítok na fotke: váha veľkým, dátum pod ním */
function Tag({ p, now, side }: { p: ProgressPhoto; now?: boolean; side: 'l' | 'r' }) {
  return <span className={`ba-tag ${side}`}><b>{now ? 'TERAZ' : ''}{now && p.weight_kg != null ? ' · ' : ''}{kg(p)}</b><small>{fmtDate(p.taken_on, true)}</small></span>;
}
const lbl = (p: ProgressPhoto) => [kg(p), fmtDate(p.taken_on, true)].filter(Boolean).join(' · ');
type Pose = 'front' | 'side' | 'back' | 'other';
const POSE: Record<Pose, string> = { front: 'Spredu', side: 'Z boku', back: 'Zozadu', other: 'Iné' };

/** zmenší fotku z mobilu (≈ 4–8 MB) na max. 1600 px JPEG (≈ 300 kB) */
export async function downscaleImage(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
    return await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', 0.85));
  } catch {
    return file;
  }
}

async function signAll(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(paths, 3600);
  const out: Record<string, string> = {};
  for (const r of data ?? []) if (r.path && r.signedUrl) out[r.path] = r.signedUrl;
  return out;
}

export function ProgressPhotos({ client, trainer }: { client: Client; trainer?: boolean }) {
  const { session } = useAuth();
  const { data, reload } = useLoad(async () => {
    const rows = must(await supabase.from('progress_photos').select('*').eq('client_id', client.id).order('taken_on')) as ProgressPhoto[];
    return { rows, urls: await signAll(rows.map((r) => r.path)) };
  }, [client.id]);
  const [pose, setPose] = useState<Pose>('front');
  const [beforeId, setBeforeId] = useState('');
  const [mode, setMode] = useState<'slider' | 'time' | 'side'>('slider');
  const [ti, setTi] = useState(0);
  const [upload, setUpload] = useState(false);
  const [consent, setConsent] = useState(!!client.photo_consent);
  const { busy, run } = useAction();
  const toast = useToast();

  const list = useMemo(() => (data?.rows ?? []).filter((p) => p.pose === pose), [data, pose]);
  const poses = useMemo(() => (['front', 'side', 'back', 'other'] as Pose[]).filter((p) => data?.rows.some((r) => r.pose === p)), [data]);
  useEffect(() => { if (poses.length && !poses.includes(pose)) setPose(poses[0]); }, [poses, pose]);
  useEffect(() => { setBeforeId(list[0]?.id ?? ''); setTi(Math.max(0, list.length - 1)); }, [list]);

  if (!data) return null;
  const before = list.find((p) => p.id === beforeId);
  const after = list[list.length - 1];
  const older = list.slice(0, -1).reverse(); // od najnovšej po najstaršiu
  const canShare = !trainer || consent;

  async function remove(p: ProgressPhoto) {
    if (!confirm(`Vymazať fotku z ${fmtDate(p.taken_on)}?`)) return;
    await run(async () => {
      must(await supabase.from('progress_photos').delete().eq('id', p.id).select('id'));
      if (trainer) await supabase.storage.from(MEDIA_BUCKET).remove([p.path]);
      await reload();
    }, 'Fotka vymazaná');
  }
  async function toggleConsent(v: boolean) {
    const ok = await run(async () => { must(await supabase.rpc('set_photo_consent', { p_value: v })); return true; }, v ? 'Ďakujeme za súhlas' : 'Súhlas odvolaný');
    if (ok) setConsent(v);
  }
  async function exportImage() {
    if (!before || !after) return;
    await run(async () => {
      const blob = await composeBeforeAfter(before, after, trainer ? undefined : client.full_name.split(' ')[0]);
      const file = new File([blob], `pred-po-${after.taken_on}.jpg`, { type: 'image/jpeg' });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try { await nav.share({ files: [file], title: 'Pred a po' }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('Obrázok uložený');
    });
  }

  const shown = list[Math.min(ti, list.length - 1)];

  return (
    <Card title="Fotky pred a po" actions={<Button size="sm" variant="primary" icon="camera" onClick={() => setUpload(true)}>Pridať fotku</Button>}>
      {!data.rows.length ? (
        <Empty>{trainer ? 'Zatiaľ žiadne fotky. Pridaj prvú (spredu, z boku, zozadu) – o pár týždňov uvidíte rozdiel.' : 'Odfoť sa spredu, z boku a zozadu. O pár týždňov uvidíš rozdiel 💪'}</Empty>
      ) : (
        <div className="stack">
          {poses.length > 1 && <div className="chips">
            {poses.map((p) => <button key={p} type="button" className={`chip ${pose === p ? 'active' : ''}`} onClick={() => setPose(p)}>{POSE[p]}</button>)}
          </div>}
          {list.length < 2 ? (
            <>
              {after && <div className="ba"><img src={data.urls[after.path]} alt="Teraz" /><Tag p={after} now side="r" /></div>}
              <div className="small muted">Na porovnanie treba aspoň 2 fotky v polohe „{POSE[pose]}“ z rôznych dní.</div>
            </>
          ) : (
            <>
              <div className="seg" role="tablist">
                <button type="button" role="tab" aria-selected={mode === 'slider'} className={mode === 'slider' ? 'on' : ''} onClick={() => setMode('slider')}>Posuvník</button>
                {list.length > 2 && <button type="button" role="tab" aria-selected={mode === 'time'} className={mode === 'time' ? 'on' : ''} onClick={() => setMode('time')}>Časová os</button>}
                <button type="button" role="tab" aria-selected={mode === 'side'} className={mode === 'side' ? 'on' : ''} onClick={() => setMode('side')}>Vedľa seba</button>
              </div>

              {mode === 'time' && shown ? (
                <>
                  <div className="ba">
                    {list.map((p, i) => <img key={p.id} src={data.urls[p.path]} alt={i === ti ? `Fotka ${fmtDate(p.taken_on)}` : ''} style={{ opacity: i === ti ? 1 : 0, transition: 'opacity .2s' }} />)}
                    <span className={`ba-tag ${ti === list.length - 1 ? 'r' : 'l'}`}>{ti === list.length - 1 ? 'TERAZ' : `pred ${Math.abs(diffDays(after!.taken_on, shown.taken_on))} dňami`} · {lbl(shown)}</span>
                  </div>
                  <div className="photo-timeline">
                    <span className="small muted">najstaršia</span>
                    <input type="range" min={0} max={list.length - 1} step={1} value={ti} aria-label="Časová os fotiek" onChange={(e) => setTi(Number(e.target.value))} />
                    <span className="small muted">teraz</span>
                  </div>
                  <div className="small muted" style={{ textAlign: 'center' }}>Posúvaj lištu doľava – uvidíš, ako si vyzeral/a skôr.</div>
                </>
              ) : before && after && (
                <>
                  {mode === 'slider'
                    ? <BeforeAfterSlider before={data.urls[before.path]} after={data.urls[after.path]} beforeTag={<Tag p={before} side="l" />} afterTag={<Tag p={after} now side="r" />} />
                    : <div className="ba-side">
                        <figure><img src={data.urls[before.path]} alt="Pred" /><figcaption>{lbl(before)}</figcaption></figure>
                        <figure><img src={data.urls[after.path]} alt="Teraz" /><figcaption className="now">TERAZ · {lbl(after)}</figcaption></figure>
                      </div>}
                  {mode === 'slider' && <div className="small muted" style={{ textAlign: 'center' }}>Ťahaj lištu v strede doľava a doprava ↔</div>}
                  <div>
                    <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>Porovnať s fotkou z:</div>
                    <div className="photo-strip">
                      {older.map((p) => (
                        <button key={p.id} type="button" className={`photo-thumb pick ${p.id === beforeId ? 'sel' : ''}`} aria-pressed={p.id === beforeId} onClick={() => setBeforeId(p.id)}>
                          <img src={data.urls[p.path]} alt={`Fotka ${fmtDate(p.taken_on)}`} loading="lazy" />
                          <span className="pt-l">{fmtDate(p.taken_on)}{p.weight_kg != null ? <><br />{kg(p)}</> : null}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <span className="small">{weightDiff(before, after) && <b className="kg-diff">{weightDiff(before, after)}</b>} <span className="muted">za {Math.abs(diffDays(after.taken_on, before.taken_on))} dní</span></span>
                    {canShare ? <Button size="sm" icon="send" onClick={exportImage} busy={busy}>{trainer ? 'Obrázok na Instagram' : 'Uložiť / zdieľať'}</Button>
                      : <span className="small muted">🔒 Klient nedal súhlas na zdieľanie</span>}
                  </div>
                </>
              )}
            </>
          )}
          <details className="photo-all">
            <summary className="small">Všetky fotky ({data.rows.length})</summary>
            <div className="photo-strip" style={{ marginTop: 8 }}>
              {data.rows.slice().reverse().map((p) => (
                <div key={p.id} className="photo-thumb">
                  <img src={data.urls[p.path]} alt={`${POSE[p.pose]} ${fmtDate(p.taken_on)}`} loading="lazy" />
                  <span className="pt-l">{fmtDate(p.taken_on)} · {POSE[p.pose]}</span>
                  {(trainer || p.uploaded_by === session?.user.id) && <button className="pt-x" aria-label="Vymazať fotku" onClick={() => remove(p)}><Icon name="x" size={12} /></button>}
                </div>
              ))}
            </div>
          </details>
        </div>
      )}
      {!trainer && <div style={{ marginTop: 14 }}><Checkbox checked={consent} onChange={toggleConsent} label={<span className="small">Súhlasím, aby tréner použil moje fotky pred/po ako referenciu (napr. na Instagrame). Súhlas môžem kedykoľvek zrušiť.</span>} /></div>}
      {trainer && <div className="small muted" style={{ marginTop: 12 }}>Súhlas so zverejnením: {consent ? <b style={{ color: 'var(--green)' }}>áno ✓</b> : <b>nie</b>} (zapína si ho klient sám v aplikácii)</div>}
      <UploadPhotoModal open={upload} onClose={() => setUpload(false)} client={client} onSaved={reload} />
    </Card>
  );
}

export function BeforeAfterSlider({ before, after, beforeTag, afterTag }: { before?: string; after?: string; beforeTag: ReactNode; afterTag: ReactNode }) {
  const [x, setX] = useState(50);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  const move = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setX(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div className="ba" ref={ref}
      onPointerDown={(e) => { drag.current = true; (e.target as Element).setPointerCapture?.(e.pointerId); move(e.clientX); }}
      onPointerMove={(e) => drag.current && move(e.clientX)}
      onPointerUp={() => { drag.current = false; }} onPointerCancel={() => { drag.current = false; }}>
      <img src={after} alt="Po" draggable={false} />
      <img src={before} alt="Pred" draggable={false} style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />
      {beforeTag}
      {afterTag}
      <div className="ba-line" style={{ left: `${x}%` }}><span className="ba-knob">‹ ›</span></div>
      <input className="ba-range" type="range" min={0} max={100} value={x} aria-label="Posuvník pred a po" onChange={(e) => setX(Number(e.target.value))} />
    </div>
  );
}

function UploadPhotoModal({ open, onClose, client, onSaved }: { open: boolean; onClose: () => void; client: Client; onSaved: () => void }) {
  const [files, setFiles] = useState<{ file: File; pose: Pose }[]>([]);
  const [date, setDate] = useState(today());
  const [weight, setWeight] = useState('');
  const { busy, run } = useAction();
  useEffect(() => {
    if (!open) return;
    setFiles([]); setDate(today()); setWeight('');
    // predvyplniť poslednú zapísanú váhu
    supabase.from('body_measurements').select('weight_kg').eq('client_id', client.id).not('weight_kg', 'is', null).order('measured_on', { ascending: false }).limit(1)
      .then(({ data }) => { const w = (data as { weight_kg: number }[] | null)?.[0]?.weight_kg; if (w != null) setWeight(String(w).replace('.', ',')); });
  }, [open, client.id]);
  function pick(list: FileList | null) {
    const order: Pose[] = ['front', 'side', 'back'];
    setFiles(Array.from(list ?? []).slice(0, 6).map((file, i) => ({ file, pose: order[i] ?? 'other' })));
  }
  async function save() {
    if (!files.length) { alert('Vyber fotky.'); return; }
    const ok = await run(async () => {
      for (const f of files) {
        const blob = await downscaleImage(f.file);
        const path = `${client.trainer_id}/${client.id}/progress/${safeFileName('foto.jpg')}`;
        const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (error) throw new Error(error.message);
        must(await supabase.from('progress_photos').insert({ trainer_id: client.trainer_id, client_id: client.id, taken_on: date, pose: f.pose, path, weight_kg: parseNum(weight) }).select('id'));
      }
      return true;
    }, files.length > 1 ? 'Fotky uložené' : 'Fotka uložená');
    if (ok) { onSaved(); onClose(); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Pridať fotky"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Uložiť</Button></>}>
      <div className="stack">
        <div className="tip-box small">
          <b>Nahraj pôvodnú fotku z galérie, nie snímku obrazovky</b> (inak budú na fotke aj biele okraje a hodiny).<br />
          <b>Tip pre rovnaké fotky:</b> rovnaké miesto, rovnaké svetlo (ideálne ráno nalačno), rovnaká vzdialenosť a oblečenie. Mobil vo výške pása.
        </div>
        <Field label="Fotky (môžeš vybrať naraz spredu, z boku, zozadu)"><input type="file" accept="image/*" multiple onChange={(e) => pick(e.target.files)} /></Field>
        <div className="form-grid">
          <Field label="Dátum"><Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Váha (kg)"><Input inputMode="decimal" placeholder="napr. 65,4" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
        </div>
        {files.map((f, i) => (
          <div key={i} className="row" style={{ gap: 10 }}>
            <img src={URL.createObjectURL(f.file)} alt="" style={{ width: 52, height: 68, objectFit: 'cover', borderRadius: 8 }} />
            <Select value={f.pose} onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, pose: e.target.value as Pose } : x)))}>
              {(Object.keys(POSE) as Pose[]).map((p) => <option key={p} value={p}>{POSE[p]}</option>)}
            </Select>
          </div>
        ))}
        <p className="small muted">Fotky sú súkromné – vidíš ich iba ty a tvoj tréner.</p>
      </div>
    </Modal>
  );
}

/** obrázok 1080×1350 (Instagram) – pred a po vedľa seba */
async function composeBeforeAfter(before: ProgressPhoto, after: ProgressPhoto, name?: string): Promise<Blob> {
  const load = async (path: string) => {
    const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(path);
    if (error || !data) throw new Error('Fotku sa nepodarilo načítať.');
    return createImageBitmap(data);
  };
  const [a, b] = await Promise.all([load(before.path), load(after.path)]);
  const W = 1080, H = 1350, pad = 24, top = 120, bottom = 110;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#0b0d12'; g.fillRect(0, 0, W, H);
  const cw = (W - pad * 3) / 2, ch = H - top - bottom;
  const cover = (img: ImageBitmap, x: number) => {
    const k = Math.max(cw / img.width, ch / img.height);
    const sw = cw / k, sh = ch / k;
    g.save(); g.beginPath(); g.roundRect(x, top, cw, ch, 22); g.clip();
    g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, top, cw, ch); g.restore();
  };
  cover(a, pad); cover(b, pad * 2 + cw);
  g.fillStyle = '#fff'; g.font = '800 54px Inter, system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText(name ? `${name} – pred a po` : 'PRED  →  PO', W / 2, 78);
  const tag = (text: string, x: number, color: string) => {
    g.font = '800 34px Inter, system-ui, sans-serif';
    const w = g.measureText(text).width + 40;
    g.fillStyle = color; g.beginPath(); g.roundRect(x - w / 2, top + ch - 70, w, 52, 26); g.fill();
    g.fillStyle = color === '#c5f135' ? '#0b0d12' : '#fff'; g.fillText(text, x, top + ch - 32);
  };
  tag('PRED', pad + cw / 2, 'rgba(0,0,0,.65)'); tag('PO', pad * 2 + cw * 1.5, '#c5f135');
  g.fillStyle = '#9aa3b2'; g.font = '600 30px Inter, system-ui, sans-serif';
  g.fillText(lbl(before), pad + cw / 2, H - bottom + 48);
  g.fillText(lbl(after), pad * 2 + cw * 1.5, H - bottom + 48);
  g.fillStyle = '#c5f135'; g.font = '800 30px Inter, system-ui, sans-serif';
  const wd = weightDiff(before, after);
  g.fillText(`${wd ? wd + ' · ' : ''}${Math.abs(diffDays(after.taken_on, before.taken_on))} dní práce · Coach Mario`, W / 2, H - 22);
  return new Promise((res, rej) => cv.toBlob((x) => (x ? res(x) : rej(new Error('Obrázok sa nepodarilo vytvoriť.'))), 'image/jpeg', 0.9));
}
