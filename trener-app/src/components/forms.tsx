import { useEffect, useState } from 'react';
import { supabase, must } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { combineLocal, fmtDate, fmtDateTime, monthStart, today, toISO } from '../lib/dates';
import { eur, parseNum } from '../lib/format';
import { APPT_KIND_LABEL, APPT_STATUS_LABEL, PAY_STATUS_LABEL } from '../lib/labels';
import type { Appointment, AppointmentStatus, Client, PackageUsage, Payment } from '../lib/types';
import { Button, Checkbox, ErrorBox, Field, Input, Modal, Select, Textarea, useAction } from './ui';
import { PaymentQR } from './PaymentQR';
import { newVariableSymbol } from '../lib/payqr';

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
// Výber klienta s možnosťou rýchlo založiť nového (stačí meno)
// ---------------------------------------------------------------------------
export type ClientChoice = { id: string } | { newName: string } | null;

export function ClientCombo({ clients, value, onChange, disabled, autoFocus }: {
  clients: Client[]; value: ClientChoice; onChange: (v: ClientChoice) => void; disabled?: boolean; autoFocus?: boolean;
}) {
  const selected = value && 'id' in value ? clients.find((c) => c.id === value.id) : null;
  const [text, setText] = useState(selected?.full_name ?? (value && 'newName' in value ? value.newName : ''));
  const [open, setOpen] = useState(false);
  useEffect(() => { if (selected) setText(selected.full_name); }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const needle = text.trim().toLowerCase();
  const matches = clients.filter((c) => c.status !== 'archived' && (!needle || c.full_name.toLowerCase().includes(needle))).slice(0, 6);
  const exact = clients.find((c) => c.full_name.trim().toLowerCase() === needle);
  return (
    <div style={{ position: 'relative' }}>
      <Input value={text} disabled={disabled} autoFocus={autoFocus} placeholder="Meno klienta, napr. Janka" aria-label="Klient"
        onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { setText(e.target.value); setOpen(true); const t = e.target.value.trim(); const ex = clients.find((c) => c.full_name.trim().toLowerCase() === t.toLowerCase()); onChange(ex ? { id: ex.id } : t ? { newName: t } : null); }} />
      {open && !disabled && (matches.length > 0 || (needle && !exact)) && (
        <div className="card" style={{ position: 'absolute', left: 0, right: 0, top: '100%', marginTop: 4, zIndex: 10, padding: 6 }}>
          {matches.map((c) => (
            <button key={c.id} type="button" className="list-item" style={{ width: '100%', background: 'none', border: 0, font: 'inherit', cursor: 'pointer', padding: '8px 10px', borderRadius: 12 }}
              onMouseDown={(e) => e.preventDefault()} onClick={() => { setText(c.full_name); onChange({ id: c.id }); setOpen(false); }}>
              <span className="grow" style={{ textAlign: 'left' }}><b>{c.full_name}</b></span>
            </button>
          ))}
          {needle && !exact && (
            <button type="button" className="list-item" style={{ width: '100%', background: 'none', border: 0, font: 'inherit', cursor: 'pointer', padding: '8px 10px', color: 'var(--accent-text)', fontWeight: 700 }}
              onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange({ newName: text.trim() }); setOpen(false); }}>
              + Nový klient „{text.trim()}“
            </button>
          )}
        </div>
      )}
      {value && 'newName' in value && <div className="small" style={{ marginTop: 4, color: 'var(--accent-text)', fontWeight: 600 }}>Uložením sa založí nový klient „{value.newName}“.</div>}
    </div>
  );
}

/** Založí klienta iba s menom (zvyšok sa doplní neskôr v profile). */
export async function createQuickClient(trainerId: string, name: string): Promise<string> {
  const r = must(await supabase.from('clients').insert({ trainer_id: trainerId, full_name: name, cooperation: 'personal', mod_nutrition: false, mod_checkins: false })
    .select('id').single()) as { id: string };
  return r.id;
}

/** platný balík klienta k dátumu */
export async function findPackage(clientId: string, date: string): Promise<string | null> {
  const { data } = await supabase.from('package_usage').select('*').eq('client_id', clientId).eq('active', true).eq('kind', 'package');
  const list = (data ?? []) as PackageUsage[];
  const ok = list.find((p) => p.valid_from <= date && (!p.valid_until || p.valid_until >= date) && (p.sessions_left ?? 1) > 0)
    ?? list.find((p) => p.valid_from <= date && (!p.valid_until || p.valid_until >= date));
  return ok?.id ?? null;
}

/** Rýchla zmena stavu termínu (prišiel / neprišiel / späť). */
export async function setAttendance(appt: Pick<Appointment, 'id'>, status: AppointmentStatus, deducted = false) {
  must(await supabase.from('appointments').update({ status, deducted: status === 'completed' ? true : deducted }).eq('id', appt.id).select('id'));
}

// ---------------------------------------------------------------------------
// Termín
// ---------------------------------------------------------------------------
export function AppointmentModal({ open, onClose, onSaved, appointment, clients, defaultClientId, defaultDate, defaultTime, defaultKind }: {
  open: boolean; onClose: () => void; onSaved: () => void; appointment?: Appointment | null; clients: Client[];
  defaultClientId?: string; defaultDate?: string; defaultTime?: string; defaultKind?: Appointment['kind'];
}) {
  const { session } = useAuth();
  const editing = Boolean(appointment);
  const [client, setClient] = useState<ClientChoice>(null);
  const [kind, setKind] = useState<Appointment['kind']>('personal');
  const [date, setDate] = useState(today());
  const [time, setTime] = useState('17:00');
  const [duration, setDuration] = useState('60');
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');
  const [packageId, setPackageId] = useState('');
  const [status, setStatus] = useState<AppointmentStatus>('scheduled');
  const [deducted, setDeducted] = useState(false);
  const [repeat, setRepeat] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();
  const clientId = client && 'id' in client ? client.id : '';
  const packages = useClientPackages(clientId || undefined).filter((p) => p.kind === 'package');

  useEffect(() => {
    if (!open) return;
    setError(null); setRepeat(0);
    if (appointment) {
      const d = new Date(appointment.starts_at);
      setClient({ id: appointment.client_id }); setKind(appointment.kind); setDate(toISO(d));
      setTime(d.toTimeString().slice(0, 5)); setDuration(String(appointment.duration_min));
      setLocation(appointment.location ?? ''); setNote(appointment.note ?? ''); setPackageId(appointment.package_id ?? '');
      setStatus(appointment.status); setDeducted(appointment.deducted);
    } else {
      setClient(defaultClientId ? { id: defaultClientId } : null); setKind(defaultKind ?? 'personal'); setDate(defaultDate ?? today()); setTime(defaultTime ?? '17:00');
      setDuration('60'); setLocation(''); setNote(''); setPackageId(''); setStatus('scheduled'); setDeducted(false);
    }
  }, [open, appointment, defaultClientId, defaultDate, defaultTime, defaultKind]);

  // nový termín: predvyplň platný balík
  useEffect(() => {
    if (editing || packageId || kind !== 'personal') return;
    const valid = packages.find((p) => p.active && (!p.valid_until || p.valid_until >= date) && (p.sessions_left ?? 1) > 0);
    if (valid) setPackageId(valid.id);
  }, [packages, editing, kind, date, packageId]);

  async function save(overrideStatus?: AppointmentStatus) {
    if (!client) { setError('Napíš meno klienta.'); return; }
    let st = overrideStatus ?? status;
    const startsAt = combineLocal(date, time);
    if (!overrideStatus && editing && appointment && startsAt !== new Date(appointment.starts_at).toISOString() && status === 'scheduled') st = 'rescheduled';
    const ok = await run(async () => {
      const cid = 'id' in client ? client.id : await createQuickClient(session!.user.id, client.newName);
      const row = {
        trainer_id: session!.user.id, client_id: cid, kind, starts_at: startsAt, duration_min: Number(duration) || 60,
        location: location || null, note: note || null, package_id: packageId || null, status: st,
        deducted: st === 'cancelled' || st === 'no_show' ? deducted : st === 'completed',
      };
      if (editing) { must(await supabase.from('appointments').update(row).eq('id', appointment!.id).select('id')); return true; }
      const rows = [row];
      for (let i = 1; i <= repeat; i++) {
        const d = new Date(startsAt); d.setDate(d.getDate() + 7 * i);
        rows.push({ ...row, starts_at: d.toISOString(), status: 'scheduled', deducted: false });
      }
      must(await supabase.from('appointments').insert(rows).select('id'));
      return true;
    }, overrideStatus === 'completed' ? 'Prišiel – odpočítané z balíka' : overrideStatus === 'no_show' ? 'Zapísané: neprišiel' : repeat ? `Uložené ${repeat + 1} termínov` : 'Termín uložený');
    if (ok) { onSaved(); onClose(); }
  }

  async function remind() {
    if (!clientId) return;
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
    <Modal open={open} onClose={onClose} title={editing ? 'Termín' : 'Zapísať do kalendára'}
      footer={<>
        {editing && <Button variant="danger" icon="trash" onClick={remove} aria-label="Vymazať" />}
        {editing && clientId && <Button icon="bell" onClick={remind}>Pripomenúť</Button>}
        <Button variant="primary" onClick={() => save()} busy={busy}>Uložiť</Button>
      </>}>
      <div className="stack">
        <ErrorBox error={error} />
        {editing && (
          <div className="grid-2" style={{ gap: 8 }}>
            <button type="button" className="btn btn-md" style={{ background: status === 'completed' ? 'var(--green)' : 'var(--green-50)', color: status === 'completed' ? '#fff' : 'var(--green)', minHeight: 56 }}
              onClick={() => save('completed')}>✓ Prišiel/a</button>
            <button type="button" className="btn btn-md" style={{ background: status === 'no_show' ? 'var(--red)' : 'var(--red-50)', color: status === 'no_show' ? '#fff' : 'var(--red)', minHeight: 56 }}
              onClick={() => save('no_show')}>✗ Neprišiel/a</button>
          </div>
        )}
        <Field label="Klient"><ClientCombo clients={clients} value={client} onChange={(v) => { setClient(v); setPackageId(''); }} disabled={editing} autoFocus={!editing && !defaultClientId} /></Field>
        <div className="form-grid">
          <Field label="Dátum"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Čas"><Input type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          <Field label="Trvanie"><Select value={duration} onChange={(e) => setDuration(e.target.value)}>
            {['30', '45', '60', '75', '90', '120'].map((m) => <option key={m} value={m}>{m} min</option>)}</Select></Field>
          <Field label="Typ">
            <Select value={kind} onChange={(e) => setKind(e.target.value as Appointment['kind'])}>
              {Object.entries(APPT_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          {!editing && (
            <Field label="Opakovať">
              <Select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))}>
                <option value={0}>Neopakovať</option>
                <option value={3}>každý týždeň · 4×</option>
                <option value={7}>každý týždeň · 8×</option>
                <option value={11}>každý týždeň · 12×</option>
              </Select>
            </Field>
          )}
          {clientId && packages.length > 0 && (
            <Field label="Balík" hint={selectedPkg?.sessions_total ? `Zostáva ${selectedPkg.sessions_left} z ${selectedPkg.sessions_total}` : undefined}>
              <Select value={packageId} onChange={(e) => setPackageId(e.target.value)}>
                <option value="">— bez balíka —</option>
                {packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sessions_left}/{p.sessions_total})</option>)}
              </Select>
            </Field>
          )}
          <Field label="Miesto"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Gym, online…" /></Field>
        </div>
        {editing && (
          <Field label="Stav">
            <div className="chips">
              {(Object.keys(APPT_STATUS_LABEL) as AppointmentStatus[]).map((s) => (
                <button type="button" key={s} className={`chip ${status === s ? 'active' : ''}`}
                  onClick={() => { setStatus(s); if (s === 'no_show' || s === 'cancelled') setDeducted(false); }}>{APPT_STATUS_LABEL[s]}</button>
              ))}
            </div>
          </Field>
        )}
        {editing && packageId && (status === 'cancelled' || status === 'no_show') && (
          <div className="warn-box"><Checkbox checked={deducted} onChange={setDeducted} label="Aj tak odpočítať tréning z balíka" /></div>
        )}
        <Field label="Poznámka"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {editing && appointment && <p className="small muted">Pôvodne {fmtDateTime(appointment.starts_at)}</p>}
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
  const { session, profile } = useAuth();
  const profileName = profile?.full_name;
  const [clientId, setClientId] = useState('');
  const [packageId, setPackageId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [period, setPeriod] = useState('');
  const [due, setDue] = useState(today());
  const [status, setStatus] = useState<Payment['status']>('unpaid');
  const [paidOn, setPaidOn] = useState('');
  const [vs, setVs] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [acct, setAcct] = useState<{ iban: string | null; account_name: string | null; business_name: string | null } | null>(null);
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
    setVs(payment ? payment.variable_symbol ?? '' : newVariableSymbol());
    setShowQr(false);
    supabase.from('trainer_settings').select('iban, account_name, business_name').maybeSingle().then(({ data }) => setAcct(data as typeof acct));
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
      paid_on: status === 'paid' ? (paidOn || today()) : null, variable_symbol: vs.replace(/\D/g, '').slice(0, 10) || null,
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
        <Field label="Variabilný symbol"><Input inputMode="numeric" maxLength={10} value={vs} onChange={(e) => setVs(e.target.value.replace(/\D/g, ''))} /></Field>
        {status === 'unpaid' && (
          <div className="span-all stack-sm">
            {acct?.iban ? <>
              <Button size="sm" icon="eye" onClick={() => setShowQr(!showQr)}>{showQr ? 'Skryť QR kód' : 'Ukázať QR kód na zaplatenie'}</Button>
              {showQr && (parseNum(amount) ?? 0) > 0 && <PaymentQR iban={acct.iban} name={acct.account_name || acct.business_name || profileName || 'Tréner'} amount={parseNum(amount)!} vs={vs} note={description} />}
              <span className="small muted">Klient tento QR kód vidí aj vo svojej aplikácii (Domov → Na úhradu).</span>
            </> : <span className="small muted">Tip: vyplň IBAN v Nastaveniach a klient dostane QR kód na zaplatenie.</span>}
          </div>
        )}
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
          description: row.name, due_date: from, period_month: kind === 'monthly' ? monthStart(from) : null, variable_symbol: newVariableSymbol(),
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

