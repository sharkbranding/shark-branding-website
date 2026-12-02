import { useEffect, useState } from 'react';
import { supabase, must } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { combineLocal, fmtDate, fmtDateTime, monthStart, today, toISO } from '../lib/dates';
import { eur, parseNum } from '../lib/format';
import { APPT_KIND_LABEL, APPT_STATUS_LABEL, PAY_STATUS_LABEL } from '../lib/labels';
import type { Appointment, AppointmentStatus, Client, PackageUsage, Payment } from '../lib/types';
import { Button, Checkbox, ErrorBox, Field, Input, Modal, Select, Textarea, useAction } from './ui';

function useClientPackages(clientId: string | undefined) {
  const [list, setList] = useState<PackageUsage[]>([]);
  useEffect(() => {
    if (!clientId) { setList([]); return; }
    supabase.from('package_usage').select('*').eq('client_id', clientId).order('valid_from', { ascending: false })
      .then(({ data }) => setList((data ?? []) as PackageUsage[]));
  }, [clientId]);
  return list;
}

// ---------------------------------------------------------------------------
// Termín
// ---------------------------------------------------------------------------
export function AppointmentModal({ open, onClose, onSaved, appointment, clients, defaultClientId, defaultDate }: {
  open: boolean; onClose: () => void; onSaved: () => void; appointment?: Appointment | null; clients: Client[];
  defaultClientId?: string; defaultDate?: string;
}) {
  const { session } = useAuth();
  const editing = Boolean(appointment);
  const [clientId, setClientId] = useState('');
  const [kind, setKind] = useState<Appointment['kind']>('personal');
  const [date, setDate] = useState(today());
  const [time, setTime] = useState('17:00');
  const [duration, setDuration] = useState('60');
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');
  const [packageId, setPackageId] = useState('');
  const [status, setStatus] = useState<AppointmentStatus>('scheduled');
  const [deducted, setDeducted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();
  const packages = useClientPackages(clientId || undefined).filter((p) => p.kind === 'package');

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (appointment) {
      const d = new Date(appointment.starts_at);
      setClientId(appointment.client_id); setKind(appointment.kind); setDate(toISO(d));
      setTime(d.toTimeString().slice(0, 5)); setDuration(String(appointment.duration_min));
      setLocation(appointment.location ?? ''); setNote(appointment.note ?? ''); setPackageId(appointment.package_id ?? '');
      setStatus(appointment.status); setDeducted(appointment.deducted);
    } else {
      setClientId(defaultClientId ?? ''); setKind('personal'); setDate(defaultDate ?? today()); setTime('17:00');
      setDuration('60'); setLocation(''); setNote(''); setPackageId(''); setStatus('scheduled'); setDeducted(false);
    }
  }, [open, appointment, defaultClientId, defaultDate]);

  // nový termín: predvyplň platný balík
  useEffect(() => {
    if (editing || packageId || kind !== 'personal') return;
    const valid = packages.find((p) => p.active && (!p.valid_until || p.valid_until >= date) && (p.sessions_left ?? 1) > 0);
    if (valid) setPackageId(valid.id);
  }, [packages, editing, kind, date, packageId]);

  async function save() {
    if (!clientId) { setError('Vyberte klienta.'); return; }
    const startsAt = combineLocal(date, time);
    let st = status;
    if (editing && appointment && startsAt !== new Date(appointment.starts_at).toISOString() && status === 'scheduled') st = 'rescheduled';
    const row = {
      trainer_id: session!.user.id, client_id: clientId, kind, starts_at: startsAt, duration_min: Number(duration) || 60,
      location: location || null, note: note || null, package_id: packageId || null, status: st,
      deducted: st === 'cancelled' || st === 'no_show' ? deducted : st === 'completed',
    };
    const ok = await run(async () => {
      if (editing) must(await supabase.from('appointments').update(row).eq('id', appointment!.id).select('id'));
      else must(await supabase.from('appointments').insert(row).select('id'));
      return true;
    }, 'Termín uložený');
    if (ok) { onSaved(); onClose(); }
  }

  async function remind() {
    const c = clients.find((x) => x.id === clientId);
    if (!c) return;
    await run(async () => {
      must(await supabase.from('messages').insert({
        trainer_id: session!.user.id, client_id: clientId, kind: 'reminder', reminder_type: 'appointment',
        body: `Pripomínam náš termín: ${APPT_KIND_LABEL[kind]} ${fmtDate(date)} o ${time}${location ? `, ${location}` : ''}.`,
      }).select('id'));
    }, 'Pripomienka odoslaná klientovi');
  }

  async function remove() {
    if (!appointment || !confirm('Naozaj vymazať termín?')) return;
    const ok = await run(async () => { must(await supabase.from('appointments').delete().eq('id', appointment.id).select('id')); return true; }, 'Termín vymazaný');
    if (ok) { onSaved(); onClose(); }
  }

  const selectedPkg = packages.find((p) => p.id === packageId);
  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Upraviť termín' : 'Nový termín'}
      footer={<>
        {editing && <Button variant="danger" onClick={remove}>Vymazať</Button>}
        {editing && <Button icon="bell" onClick={remind}>Pripomenúť klientovi</Button>}
        <Button onClick={onClose}>Zrušiť</Button>
        <Button variant="primary" onClick={save} busy={busy}>Uložiť</Button>
      </>}>
      <div className="form-grid">
        <ErrorBox error={error} />
        <Field label="Klient" className="span-all">
          <Select value={clientId} onChange={(e) => { setClientId(e.target.value); setPackageId(''); }} disabled={editing}>
            <option value="">— vyberte —</option>
            {clients.filter((c) => c.status !== 'archived' || c.id === clientId).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </Select>
        </Field>
        <Field label="Typ">
          <Select value={kind} onChange={(e) => setKind(e.target.value as Appointment['kind'])}>
            {Object.entries(APPT_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Dátum"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Čas"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        <Field label="Trvanie (min)"><Input type="number" min={15} step={15} value={duration} onChange={(e) => setDuration(e.target.value)} /></Field>
        <Field label="Miesto / odkaz"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Gym, Google Meet…" /></Field>
        <Field label="Balík tréningov" hint={selectedPkg?.sessions_total ? `Zostáva ${selectedPkg.sessions_left} z ${selectedPkg.sessions_total}` : undefined}>
          <Select value={packageId} onChange={(e) => setPackageId(e.target.value)}>
            <option value="">— bez balíka —</option>
            {packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sessions_left}/{p.sessions_total})</option>)}
          </Select>
        </Field>
        {editing && (
          <Field label="Stav" className="span-all">
            <div className="row">
              {(Object.keys(APPT_STATUS_LABEL) as AppointmentStatus[]).map((s) => (
                <button type="button" key={s} className={`btn btn-sm ${status === s ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => { setStatus(s); if (s === 'no_show') setDeducted(true); if (s === 'cancelled') setDeducted(false); }}>{APPT_STATUS_LABEL[s]}</button>
              ))}
            </div>
          </Field>
        )}
        {editing && packageId && (status === 'cancelled' || status === 'no_show') && (
          <div className="span-all warn-box">
            <Checkbox checked={deducted} onChange={setDeducted} label="Odpočítať tréning z balíka" />
          </div>
        )}
        {editing && packageId && status === 'completed' && <div className="span-all info-box">Absolvovaný termín sa odpočíta z balíka.</div>}
        <Field label="Poznámka" className="span-all"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {editing && appointment && <p className="small muted span-all">Vytvorené pre termín {fmtDateTime(appointment.starts_at)}</p>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Platba
// ---------------------------------------------------------------------------
export function PaymentModal({ open, onClose, onSaved, payment, clients, defaultClientId }: {
  open: boolean; onClose: () => void; onSaved: () => void; payment?: Payment | null; clients: Client[]; defaultClientId?: string;
}) {
  const { session } = useAuth();
  const [clientId, setClientId] = useState('');
  const [packageId, setPackageId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [period, setPeriod] = useState('');
  const [due, setDue] = useState(today());
  const [status, setStatus] = useState<Payment['status']>('unpaid');
  const [paidOn, setPaidOn] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();
  const packages = useClientPackages(clientId || undefined);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setClientId(payment?.client_id ?? defaultClientId ?? '');
    setPackageId(payment?.package_id ?? '');
    setAmount(payment ? String(payment.amount_eur) : '');
    setDescription(payment?.description ?? '');
    setPeriod(payment?.period_month?.slice(0, 7) ?? '');
    setDue(payment?.due_date ?? today());
    setStatus(payment?.status ?? 'unpaid');
    setPaidOn(payment?.paid_on ?? '');
  }, [open, payment, defaultClientId]);

  function pickPackage(id: string) {
    setPackageId(id);
    const p = packages.find((x) => x.id === id);
    if (p && !payment) {
      if (p.price_eur != null) setAmount(String(p.price_eur));
      setDescription(p.name);
      if (p.kind === 'monthly') setPeriod(monthStart(today()).slice(0, 7));
    }
  }

  async function save() {
    const amt = parseNum(amount);
    if (!clientId) { setError('Vyberte klienta.'); return; }
    if (amt == null || amt < 0) { setError('Zadajte sumu v eurách.'); return; }
    const row = {
      trainer_id: session!.user.id, client_id: clientId, package_id: packageId || null, amount_eur: amt,
      description: description || null, period_month: period ? `${period}-01` : null, due_date: due, status,
      paid_on: status === 'paid' ? (paidOn || today()) : null,
    };
    const ok = await run(async () => {
      if (payment) must(await supabase.from('payments').update(row).eq('id', payment.id).select('id'));
      else must(await supabase.from('payments').insert(row).select('id'));
      return true;
    }, 'Platba uložená');
    if (ok) { onSaved(); onClose(); }
  }
  async function remove() {
    if (!payment || !confirm('Vymazať platbu?')) return;
    const ok = await run(async () => { must(await supabase.from('payments').delete().eq('id', payment.id).select('id')); return true; });
    if (ok) { onSaved(); onClose(); }
  }

  return (
    <Modal open={open} onClose={onClose} title={payment ? 'Upraviť platbu' : 'Zapísať platbu'}
      footer={<>{payment && <Button variant="danger" onClick={remove}>Vymazať</Button>}<Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Uložiť</Button></>}>
      <div className="form-grid">
        <ErrorBox error={error} />
        <Field label="Klient" className="span-all">
          <Select value={clientId} onChange={(e) => { setClientId(e.target.value); setPackageId(''); }}>
            <option value="">— vyberte —</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </Select>
        </Field>
        <Field label="Balík / paušál">
          <Select value={packageId} onChange={(e) => pickPackage(e.target.value)}>
            <option value="">— bez väzby —</option>
            {packages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Suma (€)"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Obdobie (mesiac)"><Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field>
        <Field label="Splatnosť"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <Field label="Stav">
          <Select value={status} onChange={(e) => setStatus(e.target.value as Payment['status'])}>
            {Object.entries(PAY_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        {status === 'paid' && <Field label="Dátum úhrady"><Input type="date" value={paidOn || today()} onChange={(e) => setPaidOn(e.target.value)} /></Field>}
        <Field label="Popis" className="span-all"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Balík / paušál
// ---------------------------------------------------------------------------
export function PackageModal({ open, onClose, onSaved, clientId, pkg }: {
  open: boolean; onClose: () => void; onSaved: () => void; clientId: string; pkg?: PackageUsage | null;
}) {
  const { session } = useAuth();
  const [kind, setKind] = useState<'package' | 'monthly'>('package');
  const [name, setName] = useState('');
  const [total, setTotal] = useState('10');
  const [from, setFrom] = useState(today());
  const [until, setUntil] = useState('');
  const [price, setPrice] = useState('');
  const [active, setActive] = useState(true);
  const [createPayment, setCreatePayment] = useState(true);
  const { busy, run } = useAction();

  useEffect(() => {
    if (!open) return;
    setKind(pkg?.kind ?? 'package'); setName(pkg?.name ?? ''); setTotal(pkg?.sessions_total != null ? String(pkg.sessions_total) : '10');
    setFrom(pkg?.valid_from ?? today()); setUntil(pkg?.valid_until ?? ''); setPrice(pkg?.price_eur != null ? String(pkg.price_eur) : '');
    setActive(pkg?.active ?? true); setCreatePayment(!pkg);
  }, [open, pkg]);

  async function save() {
    const row = {
      trainer_id: session!.user.id, client_id: clientId, kind,
      name: name || (kind === 'package' ? `Balík ${total} tréningov` : 'Mesačný paušál'),
      sessions_total: kind === 'package' ? Number(total) || null : null, valid_from: from, valid_until: until || null,
      price_eur: parseNum(price), active,
    };
    const ok = await run(async () => {
      if (pkg) { must(await supabase.from('packages').update(row).eq('id', pkg.id).select('id')); return true; }
      const created = must(await supabase.from('packages').insert(row).select('id').single()) as { id: string };
      if (createPayment && row.price_eur != null) {
        must(await supabase.from('payments').insert({
          trainer_id: session!.user.id, client_id: clientId, package_id: created.id, amount_eur: row.price_eur,
          description: row.name, due_date: from, period_month: kind === 'monthly' ? monthStart(from) : null,
        }).select('id'));
      }
      return true;
    }, 'Uložené');
    if (ok) { onSaved(); onClose(); }
  }
  return (
    <Modal open={open} onClose={onClose} title={pkg ? 'Upraviť spoluprácu' : 'Nový balík / paušál'}
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Uložiť</Button></>}>
      <div className="form-grid">
        <Field label="Typ">
          <Select value={kind} onChange={(e) => setKind(e.target.value as 'package' | 'monthly')}>
            <option value="package">Balík tréningov</option>
            <option value="monthly">Mesačný paušál</option>
          </Select>
        </Field>
        <Field label="Názov"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'package' ? 'Balík 10 tréningov' : 'Online koučing'} /></Field>
        {kind === 'package' && <Field label="Počet tréningov"><Input type="number" min={1} value={total} onChange={(e) => setTotal(e.target.value)} /></Field>}
        <Field label={kind === 'package' ? 'Cena balíka (€)' : 'Mesačne (€)'}><Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        <Field label="Platné od"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Platné do"><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
        <div className="span-all row">
          <Checkbox checked={active} onChange={setActive} label="Aktívne" />
          {!pkg && <Checkbox checked={createPayment} onChange={setCreatePayment} label="Vytvoriť platbu" />}
        </div>
      </div>
    </Modal>
  );
}

export function PaymentStatusBadge({ p }: { p: Payment }) {
  if (p.status === 'paid') return <span className="badge badge-green">Uhradená {p.paid_on ? fmtDate(p.paid_on) : ''}</span>;
  if (p.status === 'cancelled') return <span className="badge badge-gray">Stornovaná</span>;
  if (p.due_date < today()) return <span className="badge badge-red">Po splatnosti</span>;
  return <span className="badge badge-amber">Neuhradená</span>;
}

export function PackageSummary({ p }: { p: PackageUsage }) {
  const expired = p.valid_until && p.valid_until < today();
  return (
    <div className="stack-sm">
      <div className="row-between"><b>{p.name}</b>{!p.active || expired ? <span className="badge badge-gray">{expired ? 'Platnosť vypršala' : 'Neaktívne'}</span> : <span className="badge badge-green">Aktívne</span>}</div>
      {p.kind === 'package' ? (
        <>
          <div className="kpis">
            <div className="stat"><span className="stat-value">{p.sessions_total}</span><span className="stat-label">zakúpené</span></div>
            <div className="stat"><span className="stat-value">{p.sessions_used}</span><span className="stat-label">využité</span></div>
            <div className="stat"><span className="stat-value" style={{ color: (p.sessions_left ?? 0) <= 2 ? 'var(--red)' : undefined }}>{p.sessions_left}</span><span className="stat-label">zostáva</span></div>
          </div>
          <div className="progress"><span style={{ width: `${Math.min(100, (p.sessions_used / (p.sessions_total || 1)) * 100)}%` }} /></div>
        </>
      ) : <span className="muted small">Mesačný paušál {eur(p.price_eur)}</span>}
      <span className="small muted">Platnosť {fmtDate(p.valid_from)} – {p.valid_until ? fmtDate(p.valid_until) : 'bez obmedzenia'}{p.kind === 'package' && p.price_eur != null ? ` · ${eur(p.price_eur)}` : ''}</span>
    </div>
  );
}

