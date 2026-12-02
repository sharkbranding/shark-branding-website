/** Programy na predaj: šablóna DOMA FIT a PDF materiály sprístupnené kupujúcim klientom. */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase, must, safeFileName, signedUrl, uploadMedia } from '../lib/supabase';
import { fetchClients } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { fmtDate, mondayOf, addDays, today } from '../lib/dates';
import { eur, parseNum } from '../lib/format';
import type { Client, TrainingPlan } from '../lib/types';
import { Badge, Button, Card, Checkbox, Empty, Field, Icon, Input, Modal, Select, Textarea, useAction } from './ui';

export interface Doc { id: string; title: string; description: string | null; path: string; price_eur: number | null; template_plan_id: string | null; created_at: string }
interface Access { id: string; document_id: string; client_id: string; granted_at: string }

export function ProgramsTab() {
  const { session } = useAuth();
  const nav = useNavigate();
  const { data, reload } = useLoad(async () => {
    const [docs, access, templates, clients] = await Promise.all([
      supabase.from('documents').select('*').order('created_at', { ascending: false }).then(must),
      supabase.from('document_access').select('*').then(must),
      supabase.from('training_plans').select('*').eq('is_template', true).order('name').then(must),
      fetchClients(),
    ]);
    return { docs: docs as Doc[], access: access as Access[], templates: templates as TrainingPlan[], clients };
  }, []);
  const [upload, setUpload] = useState(false);
  const [grant, setGrant] = useState<Doc | null>(null);
  const { busy, run } = useAction();
  if (!data) return <Empty>Načítavam…</Empty>;
  const doma = data.templates.find((t) => t.name.startsWith('DOMA FIT'));
  const name = (id: string) => data.clients.find((c) => c.id === id)?.full_name ?? '?';

  async function addDoma() {
    const id = await run(async () => must(await supabase.rpc('add_doma_fit_template')) as string, 'Program DOMA FIT pridaný do knižnice');
    if (id) await reload();
  }
  async function openDoc(d: Doc) {
    const url = await signedUrl(d.path, 600);
    if (url) window.open(url, '_blank');
  }
  async function revoke(a: Access) {
    if (!confirm(`Odobrať prístup klientovi ${name(a.client_id)}?`)) return;
    await run(async () => { must(await supabase.from('document_access').delete().eq('id', a.id).select('id')); await reload(); });
  }

  return (
    <div className="stack">
      <Card title={<span className="row"><span className="brand-mark" style={{ width: 28, height: 28, fontSize: '.8rem' }}>DF</span> DOMA FIT – domáci program</span>}>
        <div className="stack">
          <p className="small muted">10 týždňov · 3 tréningy týždenne (A spodná časť + core, B horná časť + core, C full body) · minibandy a odporová guma. Všetkých 30 tréningov s cvikmi, sériami, časmi, pauzami, tempom a dýchaním.</p>
          {doma ? (
            <div className="row">
              <Badge tone="green">V knižnici</Badge>
              <Button size="sm" icon="eye" onClick={() => nav(`/t/plan/${doma.id}`)}>Otvoriť a upraviť</Button>
              <span className="small muted">Klientovi ho priradíš v jeho profile → Tréningy → Nový plán → „Zo šablóny: DOMA FIT“, alebo pri sprístupnení PDF nižšie.</span>
            </div>
          ) : <Button variant="primary" icon="plus" onClick={addDoma} busy={busy}>Pridať DOMA FIT do knižnice</Button>}
          <p className="small muted">Videá cvikov: v pláne pri cviku → „Technika, video…“ vlož odkaz na YouTube (z QR kódov v PDF).</p>
        </div>
      </Card>

      <Card title="Materiály na predaj (PDF)" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setUpload(true)}>Nahrať PDF</Button>}>
        {data.docs.length === 0 ? <Empty>Nahraj PDF (napr. DOMA FIT) a sprístupni ho klientom, ktorí si ho kúpili.</Empty> : (
          <div className="stack">
            {data.docs.map((d) => {
              const acc = data.access.filter((a) => a.document_id === d.id);
              return (
                <div key={d.id} className="ex-row">
                  <div className="row-between">
                    <div className="grow"><b>{d.title}</b>{d.price_eur != null && <span className="muted"> · {eur(d.price_eur)}</span>}
                      {d.description && <div className="small muted">{d.description}</div>}</div>
                    <div className="row">
                      <Button size="sm" icon="eye" onClick={() => openDoc(d)}>Otvoriť</Button>
                      <Button size="sm" variant="primary" icon="user" onClick={() => setGrant(d)}>Sprístupniť klientovi</Button>
                    </div>
                  </div>
                  <div className="small" style={{ marginTop: 8 }}>
                    {acc.length === 0 ? <span className="muted">Zatiaľ ho nemá nikto.</span> : (
                      <div className="row" style={{ gap: 6 }}>
                        <span className="muted">Majú prístup ({acc.length}):</span>
                        {acc.map((a) => <span key={a.id} className="chip" style={{ padding: '3px 10px' }}><Link to={`/t/klienti/${a.client_id}`}>{name(a.client_id)}</Link>
                          <button className="icon-btn" style={{ width: 20, height: 20 }} aria-label="Odobrať" onClick={() => revoke(a)}><Icon name="x" size={12} /></button></span>)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <UploadDocModal open={upload} onClose={() => setUpload(false)} trainerId={session!.user.id} templates={data.templates} onSaved={reload} />
      <GrantModal doc={grant} clients={data.clients} access={data.access} onClose={() => setGrant(null)} onSaved={reload} />
    </div>
  );
}

function UploadDocModal({ open, onClose, trainerId, templates, onSaved }: { open: boolean; onClose: () => void; trainerId: string; templates: TrainingPlan[]; onSaved: () => void }) {
  const [title, setTitle] = useState('DOMA FIT – domáci tréningový program');
  const [desc, setDesc] = useState('10-týždňový domáci program s minibandom. Efektívny, jednoduchý, funkčný.');
  const [price, setPrice] = useState('39,99');
  const [tpl, setTpl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const { busy, run } = useAction();
  async function save() {
    if (!file) { alert('Vyber PDF súbor.'); return; }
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
        <Field label="PDF súbor" hint="Uloží sa súkromne – otvoriť ho môže iba klient, ktorému ho sprístupníš."><input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Názov"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Popis"><Textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <div className="form-grid">
          <Field label="Cena (€)"><Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label="Prepojený tréningový plán" hint="Pri sprístupnení sa môže klientovi rovno priradiť.">
            <Select value={tpl} onChange={(e) => setTpl(e.target.value)}><option value="">— žiadny —</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function GrantModal({ doc, clients, access, onClose, onSaved }: { doc: Doc | null; clients: Client[]; access: Access[]; onClose: () => void; onSaved: () => void }) {
  const { session } = useAuth();
  const nav = useNavigate();
  const [clientId, setClientId] = useState('');
  const [pay, setPay] = useState(true);
  const [paid, setPaid] = useState(true);
  const [assign, setAssign] = useState(true);
  const [start, setStart] = useState(addDays(mondayOf(today()), 7));
  const { busy, run } = useAction();
  if (!doc) return null;
  const has = new Set(access.filter((a) => a.document_id === doc.id).map((a) => a.client_id));
  async function save() {
    if (!clientId) { alert('Vyber klienta.'); return; }
    const planId = await run(async () => {
      const t = session!.user.id;
      must(await supabase.from('document_access').insert({ trainer_id: t, document_id: doc!.id, client_id: clientId }).select('id'));
      if (pay && doc!.price_eur != null) {
        must(await supabase.from('payments').insert({ trainer_id: t, client_id: clientId, amount_eur: doc!.price_eur, description: doc!.title, due_date: today(), status: paid ? 'paid' : 'unpaid', paid_on: paid ? today() : null }).select('id'));
      }
      let pid: string | null = null;
      if (assign && doc!.template_plan_id) {
        pid = must(await supabase.rpc('copy_training_plan', { p_src: doc!.template_plan_id, p_client: clientId, p_start: start, p_name: null })) as string;
        must(await supabase.from('training_plans').update({ status: 'published', published_at: new Date().toISOString() }).eq('id', pid).select('id'));
      }
      return pid ?? '';
    }, 'Sprístupnené klientovi');
    if (planId !== undefined) { onSaved(); onClose(); if (planId) nav(`/t/plan/${planId}`); }
  }
  return (
    <Modal open onClose={onClose} title={`Sprístupniť: ${doc.title}`}
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Sprístupniť</Button></>}>
      <div className="stack">
        <Field label="Klient (kto si program kúpil)">
          <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">— vyber —</option>
            {clients.filter((c) => c.status !== 'archived' && !has.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </Select>
        </Field>
        <p className="small muted">Nový kupujúci? Najprv ho pridaj v Klientoch a pošli mu pozývací odkaz.</p>
        {doc.price_eur != null && <div className="stack-sm">
          <Checkbox checked={pay} onChange={setPay} label={`Zapísať platbu ${eur(doc.price_eur)}`} />
          {pay && <Checkbox checked={paid} onChange={setPaid} label="Už zaplatené" />}
        </div>}
        {doc.template_plan_id && <div className="stack-sm">
          <Checkbox checked={assign} onChange={setAssign} label="Priradiť aj tréningový plán v aplikácii" />
          {assign && <Field label="Začiatok programu"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>}
        </div>}
      </div>
    </Modal>
  );
}

/** Klient: zakúpené programy (PDF) */
export function MyPrograms() {
  const { data } = useLoad(async () => must(await supabase.from('documents').select('*').order('created_at', { ascending: false })) as Doc[], []);
  const { run } = useAction();
  if (!data?.length) return null;
  async function open(d: Doc) {
    await run(async () => {
      const url = await signedUrl(d.path, 600);
      if (!url) throw new Error('Súbor sa nepodarilo otvoriť.');
      window.open(url, '_blank');
    });
  }
  return (
    <Card title="Moje programy">
      <div className="list">
        {data.map((d) => (
          <div key={d.id} className="list-item">
            <span className="brand-mark" style={{ width: 40, height: 40, fontSize: '.85rem' }}>PDF</span>
            <div className="grow"><div className="title">{d.title}</div>{d.description && <div className="meta">{d.description}</div>}<div className="meta">od {fmtDate(d.created_at.slice(0, 10))}</div></div>
            <Button size="sm" variant="primary" onClick={() => open(d)}>Otvoriť</Button>
          </div>
        ))}
      </div>
    </Card>
  );
}
