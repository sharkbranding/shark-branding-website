import { useState } from 'react';
import type { Client } from '../lib/types';
import { COOP_LABEL, STATUS_LABEL } from '../lib/labels';
import { parseNum } from '../lib/format';
import { Field, Input, Select, Textarea } from './ui';

export type ClientDraft = Partial<Client>;

export const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

/** moduly podľa typu spolupráce */
export function modulesFor(c: Client['cooperation']) {
  return c === 'personal'
    ? { mod_training: true, mod_nutrition: false, mod_checkins: false, mod_calendar: true, mod_messages: true, mod_progress: true }
    : { mod_training: true, mod_nutrition: true, mod_checkins: true, mod_calendar: true, mod_messages: true, mod_progress: true };
}

export function ClientForm({ value, onChange, showStatus }: { value: ClientDraft; onChange: (v: ClientDraft) => void; showStatus?: boolean }) {
  const [allergies, setAllergies] = useState((value.allergies ?? []).join(', '));
  const [intol, setIntol] = useState((value.intolerances ?? []).join(', '));
  const set = <K extends keyof Client>(k: K, v: Client[K] | null) => onChange({ ...value, [k]: v });
  const txt = (k: keyof Client) => ({ value: (value[k] as string | null) ?? '', onChange: (e: { target: { value: string } }) => set(k, e.target.value as never) });
  return (
    <div className="stack">
      <div className="form-grid">
        <Field label="Meno a priezvisko *"><Input required {...txt('full_name')} /></Field>
        <Field label="E-mail" hint="Potrebný pre pozvánku do klientskej zóny"><Input type="email" {...txt('email')} /></Field>
        <Field label="Telefón"><Input type="tel" {...txt('phone')} /></Field>
        <Field label="Dátum narodenia"><Input type="date" {...txt('birth_date')} /></Field>
        <Field label="Výška (cm)"><Input inputMode="decimal" value={value.height_cm ?? ''} onChange={(e) => set('height_cm', parseNum(e.target.value))} /></Field>
        <Field label="Typ spolupráce">
          <Select value={value.cooperation ?? 'personal'} onChange={(e) => onChange({ ...value, cooperation: e.target.value as Client['cooperation'], ...(value.id ? {} : modulesFor(e.target.value as Client['cooperation'])) })}>
            {Object.entries(COOP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        {showStatus && (
          <Field label="Stav">
            <Select value={value.status ?? 'active'} onChange={(e) => set('status', e.target.value as Client['status'])}>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
        )}
      </div>
      <div className="form-grid">
        <Field label="Cieľ" className="span-all"><Textarea rows={2} {...txt('goal')} /></Field>
        <Field label="Skúsenosti"><Textarea rows={2} {...txt('experience')} /></Field>
        <Field label="Časové možnosti"><Textarea rows={2} {...txt('availability')} /></Field>
        <Field label="Dostupné vybavenie"><Textarea rows={2} {...txt('equipment')} /></Field>
        <Field label="Pohybové obmedzenia / zranenia"><Textarea rows={2} {...txt('limitations')} /></Field>
        <Field label="Stravovacie preferencie"><Textarea rows={2} {...txt('food_preferences')} /></Field>
        <Field label="Alergie" hint="Oddeľte čiarkou, napr. orechy, lepok">
          <Input value={allergies} onChange={(e) => { setAllergies(e.target.value); set('allergies', splitList(e.target.value)); }} />
        </Field>
        <Field label="Intolerancie" hint="Napr. laktóza">
          <Input value={intol} onChange={(e) => { setIntol(e.target.value); set('intolerances', splitList(e.target.value)); }} />
        </Field>
      </div>
    </div>
  );
}
