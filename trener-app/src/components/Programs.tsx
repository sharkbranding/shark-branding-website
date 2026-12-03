/** Programy na predaj: šablóna DOMA FIT a PDF materiály sprístupnené kupujúcim klientom. */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase, must, safeFileName, signedUrl, uploadMedia, MEDIA_BUCKET } from '../lib/supabase';
import { fetchClients } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { fmtDate, mondayOf, addDays, today } from '../lib/dates';
import { eur, parseNum } from '../lib/format';
import type { Client, Payment, TrainingPlan } from '../lib/types';
import { newVariableSymbol, validIban } from '../lib/payqr';
import { fetchMyPaymentAccount, PaymentQR, type PayAccount } from './PaymentQR';
import { Badge, Button, Card, Checkbox, Empty, Field, Input, Modal, Select, Textarea, useAction } from './ui';

export interface Doc { id: string; title: string; description: string | null; path: string; price_eur: number | null; template_plan_id: string | null; created_at: string }
interface ReadyProgram { prefix: string; title: string; mark: string; rpc: string; desc: string }
const READY_PROGRAMS: ReadyProgram[] = [
  { prefix: 'DOMA FIT', title: 'DOMA FIT', mark: 'DF', rpc: 'add_doma_fit_template',
    desc: '10 týždňov · 3 tréningy týždenne (A spodná časť + core, B horná časť + core, C full body) · minibandy a odporová guma. Všetkých 30 tréningov s cvikmi, sériami, časmi, pauzami, tempom a dýchaním.' },
  { prefix: 'STRONG BODY', title: 'STRONG BODY', mark: 'SB', rpc: 'add_strong_body_template',
    desc: '10 týždňov · 3 fázy · 3× týždenne full body (A, B, C) len s dvoma jednoručkami, 40–45 min. Všetkých 30 tréningov so sériami, opakovaniami, váhami Level 1 / 2 / 3, pauzami, tempom a dýchaním.' },
];

interface Access { id: string; document_id: string; client_id: string; granted_at: string; payment_id?: string | null; plan_id?: string | null }

export function ProgramsTab() {
  const { session } = useAuth();
  const nav = useNavigate();
  const { data, error, reload } = useLoad(async () => {
    const [docs, access, templates, clients, settings] = await Promise.all([
      supabase.from('documents').select('*').order('created_at', { ascending: false }).then(must),
      supabase.from('document_access').select('*').then(must),
      supabase.from('training_plans').select('*').eq('is_template', true).order('name').then(must),
      fetchClients(),
      supabase.from('trainer_settings').select('iban').maybeSingle().then(must),
    ]);
    const acc = access as Access[];
    const payIds = acc.map((a) => a.payment_id).filter(Boolean) as string[];
    const pays = payIds.length ? must(await supabase.from('payments').select('*').in('id', payIds)) as Payment[] : [];
    return { docs: docs as Doc[], access: acc, templates: templates as TrainingPlan[], clients, pays, iban: (settings as { iban: string | null } | null)?.iban ?? null };
  }, []);
  const [upload, setUpload] = useState(false);
  const [grant, setGrant] = useState<Doc | null>(null);
  const { busy, run } = useAction();
  if (!data && error) return <Empty>Programy sa nepodarilo načítať. Databáza ešte nemá poslednú aktualizáciu – v Supabase spusti SQL aktualizáciu (SQL Editor → Run) a obnov stránku.<br /><span className="small muted">{error}</span></Empty>;
  if (!data) return <Empty>Načítavam…</Empty>;
  const name = (id: string) => data.clients.find((c) => c.id === id)?.full_name ?? '?';

  async function addProgram(p: ReadyProgram) {
    const id = await run(async () => must(await supabase.rpc(p.rpc)) as string, `Program ${p.title} pridaný do knižnice`);
    if (id) await reload();
  }
  async function openDoc(d: Doc) {
    const url = await signedUrl(d.path, 600);
    if (url) window.open(url, '_blank');
  }
  async function markPaid(p: Payment) {
    if (!confirm(`Potvrdiť, že prišla platba ${eur(p.amount_eur)}? Klientovi sa program hneď odomkne.`)) return;
    await run(async () => { must(await supabase.from('payments').update({ status: 'paid', paid_on: today() }).eq('id', p.id).select('id')); await reload(); }, 'Zaplatené – program je odomknutý');
  }
  async function revoke(a: Access) {
    if (!confirm(`Odobrať prístup klientovi ${name(a.client_id)}?`)) return;
    await run(async () => { must(await supabase.from('document_access').delete().eq('id', a.id).select('id')); await reload(); });
  }
  async function deleteDoc(d: Doc) {
    const n = data!.access.filter((a) => a.document_id === d.id).length;
    if (!confirm(`Naozaj vymazať PDF „${d.title}“?${n ? `\n\nPrístup k nemu stratí aj ${n} ${n === 1 ? 'klient' : 'klientov'}.` : ''}\n\nTúto akciu nejde vrátiť späť.`)) return;
    await run(async () => {
      must(await supabase.from('documents').delete().eq('id', d.id).select('id'));
      await supabase.storage.from(MEDIA_BUCKET).remove([d.path]);
      await reload();
    }, 'PDF vymazané');
  }
  async function deleteTemplate(p: ReadyProgram, tpl: TrainingPlan) {
    if (!confirm(`Naozaj vymazať program ${p.title} z knižnice?\n\nKlienti, ktorým si ho už priradil, ho majú ako vlastnú kópiu – tá im zostane. Program môžeš kedykoľvek pridať späť.`)) return;
    await run(async () => { must(await supabase.from('training_plans').delete().eq('id', tpl.id).select('id')); await reload(); }, `Program ${p.title} vymazaný z knižnice`);
  }

  return (
    <div className="stack">
      <div>
        <h3 style={{ margin: '4px 0 2px' }}>1. Tréningové programy</h3>
        <p className="small muted" style={{ margin: 0 }}>Hotové programy s tréningami. Klientovi ho priradíš v jeho profile → Tréningy → Nový plán → „Zo šablóny“.</p>
      </div>
      {READY_PROGRAMS.map((p) => {
        const tpl = data.templates.find((t) => t.name.startsWith(p.prefix));
        return (
          <Card key={p.prefix} title={<span className="row"><span className="brand-mark" style={{ width: 28, height: 28, fontSize: '.8rem' }}>{p.mark}</span> {p.title} {tpl ? <Badge tone="green">V knižnici</Badge> : <Badge>Nepridaný</Badge>}</span>}>
            <div className="stack">
              <p className="small muted" style={{ margin: 0 }}>{p.desc}</p>
              {tpl ? (
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <Button icon="edit" onClick={() => nav(`/t/plan/${tpl.id}`)}>Otvoriť a upraviť</Button>
                  <Button variant="danger" icon="trash" onClick={() => deleteTemplate(p, tpl)} busy={busy}>Vymazať program</Button>
                </div>
              ) : <div><Button variant="primary" icon="plus" onClick={() => addProgram(p)} busy={busy}>Pridať {p.title} do knižnice</Button></div>}
            </div>
          </Card>
        );
      })}

      <div style={{ marginTop: 10 }}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: '4px 0 2px' }}>2. PDF na predaj</h3>
            <p className="small muted" style={{ margin: 0 }}>Nahraj PDF, nastav cenu a sprístupni ho klientovi, ktorý ho kúpil.</p>
          </div>
          <Button variant="primary" icon="plus" onClick={() => setUpload(true)}>Nahrať PDF</Button>
        </div>
      </div>
      {data.docs.length === 0 ? <Card><Empty>Zatiaľ tu nie je žiadne PDF. Klikni na „Nahrať PDF“.</Empty></Card> : data.docs.map((d) => {
        const acc = data.access.filter((a) => a.document_id === d.id);
        return (
          <Card key={d.id} title={<span>{d.title}{d.price_eur != null && <span className="muted"> · {eur(d.price_eur)}</span>}</span>}>
            <div className="stack">
              {d.description && <p className="small muted" style={{ margin: 0 }}>{d.description}</p>}
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <Button icon="eye" onClick={() => openDoc(d)}>Otvoriť PDF</Button>
                <Button variant="primary" icon="user" onClick={() => setGrant(d)}>Sprístupniť klientovi</Button>
                <Button variant="danger" icon="trash" onClick={() => deleteDoc(d)} busy={busy}>Vymazať PDF</Button>
              </div>
              <div className="small">
                <div className="muted" style={{ marginBottom: 6 }}>{acc.length === 0 ? 'Zatiaľ ho nemá žiadny klient.' : `Klienti s prístupom (${acc.length}):`}</div>
                {acc.length > 0 && <div className="stack-sm">
                  {acc.map((a) => {
                    const p = data.pays.find((x) => x.id === a.payment_id);
                    const waiting = p && p.status !== 'paid';
                    return (
                      <div key={a.id} className="row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <Link to={`/t/klienti/${a.client_id}`} style={{ fontWeight: 600 }}>{name(a.client_id)}</Link>
                        {waiting ? <Badge tone="amber">čaká na platbu</Badge> : p ? <Badge tone="green">zaplatené</Badge> : <Badge>zadarmo</Badge>}
                        {waiting && <Button size="sm" variant="primary" icon="check" onClick={() => markPaid(p!)}>Zaplatené</Button>}
                        <Button size="sm" variant="ghost" icon="x" onClick={() => revoke(a)}>Odobrať prístup</Button>
                      </div>
                    );
                  })}
                </div>}
              </div>
            </div>
          </Card>
        );
      })}
      <p className="small muted">Videá cvikov: v Knižnici → Cviky pri cviku vlož odkaz na YouTube – klientovi sa prehrá priamo v aplikácii pod „Ukážka“.</p>
      <UploadDocModal open={upload} onClose={() => setUpload(false)} trainerId={session!.user.id} templates={data.templates} onSaved={reload} />
      <GrantModal doc={grant} clients={data.clients} access={data.access} iban={data.iban} onClose={() => setGrant(null)} onSaved={reload} />
    </div>
  );
}

function UploadDocModal({ open, onClose, trainerId, templates, onSaved }: { open: boolean; onClose: () => void; trainerId: string; templates: TrainingPlan[]; onSaved: () => void }) {
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState('39,99');
  const [tpl, setTpl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const { busy, run } = useAction();
  async function save() {
    if (!file) { alert('Vyber PDF súbor.'); return; }
    if (!title.trim()) { alert('Napíš názov.'); return; }
    const ok = await run(async () => {
      const path = await uploadMedia(`${trainerId}/docs/${safeFileName(file.name)}`, file);
      must(await supabase.from('documents').insert({ trainer_id: trainerId, title, description: desc || null, path, price_eur: parseNum(price), template_plan_id: tpl || null }).select('id'));
      return true;
    }, 'PDF nahraté');
    if (ok) { setFile(null); onSaved(); onClose(); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Nahrať PDF na predaj"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Nahrať</Button></>}>
      <div className="stack">
        <Field label="PDF súbor" hint="Uloží sa súkromne – otvoriť ho môže iba klient, ktorému ho sprístupníš."><input type="file" accept="application/pdf" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !title) setTitle(f.name.replace(/\.pdf$/i, '').replace(/[_.]+/g, ' ').trim()); }} /></Field>
        <Field label="Názov"><Input value={title} placeholder="napr. STRONG BODY – domáci program" onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Popis"><Textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <div className="form-grid">
          <Field label="Cena (€)"><Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label="Prepojený tréningový plán" hint="Pri sprístupnení sa môže klientovi rovno priradiť.">
            <Select value={tpl} onChange={(e) => { setTpl(e.target.value); const t = templates.find((x) => x.id === e.target.value); if (t && !title) setTitle(t.name); if (t && !desc) setDesc(t.description ?? ''); }}><option value="">— žiadny —</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

type GrantMode = 'qr' | 'paid' | 'free';
function GrantModal({ doc, clients, access, iban, onClose, onSaved }: { doc: Doc | null; clients: Client[]; access: Access[]; iban: string | null; onClose: () => void; onSaved: () => void }) {
  const { session } = useAuth();
  const nav = useNavigate();
  const [clientId, setClientId] = useState('');
  const [mode, setMode] = useState<GrantMode>('qr');
  const [assign, setAssign] = useState(true);
  const [start, setStart] = useState(addDays(mondayOf(today()), 7));
  const { busy, run } = useAction();
  if (!doc) return null;
  const has = new Set(access.filter((a) => a.document_id === doc.id).map((a) => a.client_id));
  const priced = doc.price_eur != null && doc.price_eur > 0;
  const m: GrantMode = priced ? mode : 'free';
  const noIban = m === 'qr' && !(iban && validIban(iban));
  async function save() {
    if (!clientId) { alert('Vyber klienta.'); return; }
    if (noIban) { alert('Najprv si v Nastaveniach vyplň IBAN – z neho sa vytvorí QR kód.'); return; }
    const planId = await run(async () => {
      const t = session!.user.id;
      let paymentId: string | null = null;
      if (m !== 'free') {
        const vs = newVariableSymbol();
        const p = must(await supabase.from('payments').insert({ trainer_id: t, client_id: clientId, amount_eur: doc!.price_eur, description: doc!.title, due_date: today(),
          status: m === 'paid' ? 'paid' : 'unpaid', paid_on: m === 'paid' ? today() : null, variable_symbol: vs }).select('id').single()) as { id: string };
        paymentId = p.id;
      }
      let pid: string | null = null;
      if (assign && doc!.template_plan_id) {
        pid = must(await supabase.rpc('copy_training_plan', { p_src: doc!.template_plan_id, p_client: clientId, p_start: start, p_name: null })) as string;
        // pri QR platbe zostane plán skrytý (koncept), zverejní sa automaticky po označení platby ako uhradenej
        if (m !== 'qr') must(await supabase.from('training_plans').update({ status: 'published', published_at: new Date().toISOString() }).eq('id', pid).select('id'));
      }
      must(await supabase.from('document_access').insert({ trainer_id: t, document_id: doc!.id, client_id: clientId, payment_id: paymentId, plan_id: pid }).select('id'));
      return m === 'qr' ? '' : pid ?? '';
    }, m === 'qr' ? 'Hotovo – klient uvidí QR kód na zaplatenie' : 'Sprístupnené klientovi');
    if (planId !== undefined) { onSaved(); onClose(); if (planId) nav(`/t/plan/${planId}`); }
  }
  const opt = (k: GrantMode, title: string, sub: string) => (
    <label className={`list-item ${m === k ? 'selected' : ''}`} style={{ cursor: 'pointer', alignItems: 'flex-start', border: `1.5px solid ${m === k ? 'var(--primary)' : 'var(--border)'}`, borderRadius: 12 }}>
      <input type="radio" name="grant-mode" checked={m === k} onChange={() => setMode(k)} style={{ marginTop: 4 }} />
      <div className="grow"><div className="title">{title}</div><div className="meta">{sub}</div></div>
    </label>
  );
  return (
    <Modal open onClose={onClose} title={`Sprístupniť: ${doc.title}`}
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>{m === 'qr' ? 'Poslať na zaplatenie' : 'Sprístupniť'}</Button></>}>
      <div className="stack">
        <Field label="Klient (kto si program kúpil)">
          <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">— vyber —</option>
            {clients.filter((c) => c.status !== 'archived' && !has.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </Select>
        </Field>
        <p className="small muted">Nový kupujúci? Najprv ho pridaj v Klientoch a pošli mu pozývací odkaz.</p>
        {priced && <div className="stack-sm">
          {opt('qr', `Klient zaplatí cez QR kód (${eur(doc.price_eur!)})`, 'Uvidí program zamknutý s QR kódom. Keď prídu peniaze, klikneš „Zaplatené ✓“ a program sa mu odomkne.')}
          {opt('paid', 'Už zaplatil – odomknúť hneď', 'Platba sa zapíše ako uhradená.')}
          {opt('free', 'Zadarmo', 'Bez platby.')}
          {noIban && <div className="warn-box">Na QR kód treba IBAN. <Link to="/t/nastavenia" onClick={onClose}>Vyplniť v Nastaveniach →</Link></div>}
        </div>}
        {doc.template_plan_id && <div className="stack-sm">
          <Checkbox checked={assign} onChange={setAssign} label={m === 'qr' ? 'Pripraviť aj tréningový plán v aplikácii (zobrazí sa po zaplatení)' : 'Priradiť aj tréningový plán v aplikácii'} />
          {assign && <Field label="Začiatok programu"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>}
        </div>}
      </div>
    </Modal>
  );
}

/** Klient: zakúpené programy (PDF). Nezaplatené sú zamknuté a ukazujú QR kód na platbu. */
export function MyPrograms() {
  const { data } = useLoad(async () => {
    const [docs, access] = await Promise.all([
      supabase.from('documents').select('*').order('created_at', { ascending: false }).then(must),
      supabase.from('document_access').select('*').then(must),
    ]);
    const acc = access as Access[];
    const payIds = acc.map((a) => a.payment_id).filter(Boolean) as string[];
    const pays = payIds.length ? must(await supabase.from('payments').select('*').in('id', payIds)) as Payment[] : [];
    const locked = pays.some((p) => p.status !== 'paid');
    const account = locked ? await fetchMyPaymentAccount() : null;
    return { docs: docs as Doc[], access: acc, pays, account };
  }, []);
  const { run } = useAction();
  if (!data?.docs.length) return null;
  async function open(d: Doc) {
    await run(async () => {
      const url = await signedUrl(d.path, 600);
      if (!url) throw new Error('Súbor sa nepodarilo otvoriť.');
      window.open(url, '_blank');
    });
  }
  const lockOf = (d: Doc) => {
    const a = data.access.find((x) => x.document_id === d.id);
    const p = a?.payment_id ? data.pays.find((x) => x.id === a.payment_id) : undefined;
    return p && p.status !== 'paid' ? p : null;
  };
  return (
    <Card title="Moje programy">
      <div className="stack">
        {data.docs.map((d) => {
          const p = lockOf(d);
          if (p) return <LockedProgram key={d.id} doc={d} payment={p} account={data.account} />;
          return (
            <div key={d.id} className="list-item">
              <span className="brand-mark" style={{ width: 40, height: 40, fontSize: '.85rem' }}>PDF</span>
              <div className="grow"><div className="title">{d.title}</div>{d.description && <div className="meta">{d.description}</div>}<div className="meta">od {fmtDate(d.created_at.slice(0, 10))}</div></div>
              <Button size="sm" variant="primary" onClick={() => open(d)}>Otvoriť</Button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

const PREVIEW_ROWS = ['Týždeň 1 · Tréning A – spodná časť + core', 'Týždeň 1 · Tréning B – horná časť + core', 'Týždeň 1 · Tréning C – full body', 'Týždeň 2 · Tréning A – spodná časť + core'];

function LockedProgram({ doc, payment, account }: { doc: Doc; payment: Payment; account: PayAccount | null }) {
  return (
    <div className="locked-card">
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="title" style={{ fontWeight: 700 }}>{doc.title}</div>
          {doc.description && <div className="small muted">{doc.description}</div>}
        </div>
        <Badge tone="amber">🔒 Čaká na platbu</Badge>
      </div>
      <div className="locked-preview" aria-hidden>
        {(doc.template_plan_id ? PREVIEW_ROWS : ['Strana 1 – úvod a pravidlá', 'Strana 2 – rozcvička', 'Strana 3 – tréningy']).map((r, i) => (
          <div key={i} className="lp-row"><span>🔒</span><span className="lp-b">{r}</span></div>
        ))}
      </div>
      {account?.iban ? (
        <div className="stack-sm">
          <div className="small" style={{ fontWeight: 700 }}>Zaplať cez QR kód – program sa ti odomkne, hneď ako tréner potvrdí platbu.</div>
          <PaymentQR iban={account.iban} name={account.account_name ?? 'Tréner'} amount={payment.amount_eur} vs={payment.variable_symbol} note={payment.description ?? doc.title} />
        </div>
      ) : <div className="small muted">Program sa ti odomkne po zaplatení {eur(payment.amount_eur)}. Údaje na platbu ti pošle tréner.</div>}
    </div>
  );
}

/** Klient: ostatné nezaplatené platby (balíky, paušály) s QR kódom */
export function PaymentsDue() {
  const { data } = useLoad(async () => {
    const [pays, access] = await Promise.all([
      supabase.from('payments').select('*').eq('status', 'unpaid').order('due_date').then(must),
      supabase.from('document_access').select('payment_id').then(must),
    ]);
    const linked = new Set((access as { payment_id: string | null }[]).map((a) => a.payment_id));
    const list = (pays as Payment[]).filter((p) => !linked.has(p.id));
    const account = list.length ? await fetchMyPaymentAccount() : null;
    return { list, account };
  }, []);
  if (!data?.list.length || !data.account?.iban) return null;
  const acc = data.account;
  return (
    <Card title="Na úhradu">
      <div className="stack">
        {data.list.map((p) => (
          <div key={p.id} className="stack-sm">
            <div className="row-between"><b>{p.description ?? 'Platba'}</b><span className={`badge ${p.due_date < today() ? 'badge-red' : 'badge-amber'}`}>splatné {fmtDate(p.due_date)}</span></div>
            <PaymentQR iban={acc.iban!} name={acc.account_name ?? 'Tréner'} amount={p.amount_eur} vs={p.variable_symbol} note={p.description} />
          </div>
        ))}
      </div>
    </Card>
  );
}
