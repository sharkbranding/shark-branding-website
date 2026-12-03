/** QR kód PAY by square – klient ho naskenuje v bankovej aplikácii a platba sa vyplní sama. */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { formatIban, payBySquare, validIban } from '../lib/payqr';
import { eur } from '../lib/format';
import { supabase } from '../lib/supabase';
import { useToast } from './ui';

export interface PayAccount { iban: string | null; account_name: string | null }

/** IBAN trénera pre prihláseného klienta */
export async function fetchMyPaymentAccount(): Promise<PayAccount | null> {
  const { data } = await supabase.rpc('my_payment_account');
  const row = ((data ?? []) as PayAccount[])[0];
  return row?.iban ? row : null;
}

export function PaymentQR({ iban, name, amount, vs, note, size = 220 }: { iban: string; name: string; amount: number; vs?: string | null; note?: string | null; size?: number }) {
  const [img, setImg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  useEffect(() => {
    let alive = true;
    setErr(null);
    if (!validIban(iban)) { setErr('Neplatný IBAN – oprav ho v Nastaveniach.'); return; }
    try {
      const code = payBySquare({ iban, name: name || 'Tréner', amount, vs, note });
      QRCode.toDataURL(code, { margin: 1, width: size * 2, errorCorrectionLevel: 'M' })
        .then((u) => { if (alive) setImg(u); }).catch((e) => alive && setErr(String(e)));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    return () => { alive = false; };
  }, [iban, name, amount, vs, note, size]);
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); toast(`${what} skopírovaný`); } catch { /* bez schránky */ }
  }
  if (err) return <div className="warn-box">{err}</div>;
  return (
    <div className="payqr">
      <div className="payqr-code" style={{ width: size, height: size }}>
        {img ? <img src={img} width={size} height={size} alt="QR kód na platbu" /> : null}
        <span className="payqr-brand">PAY by square</span>
      </div>
      <div className="payqr-info">
        <div className="payqr-amount">{eur(amount)}</div>
        <div className="small"><span className="muted">Príjemca:</span> <b>{name}</b></div>
        <div className="small row" style={{ gap: 6 }}><span className="muted">IBAN:</span> <b className="mono">{formatIban(iban)}</b>
          <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Kopírovať IBAN" onClick={() => copy(iban.replace(/\s/g, ''), 'IBAN')}>⧉</button></div>
        {vs && <div className="small row" style={{ gap: 6 }}><span className="muted">Variabilný symbol:</span> <b className="mono">{vs}</b>
          <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Kopírovať VS" onClick={() => copy(vs, 'Variabilný symbol')}>⧉</button></div>}
        {note && <div className="small"><span className="muted">Správa:</span> {note}</div>}
        <p className="small muted" style={{ margin: '6px 0 0' }}>Otvor bankovú aplikáciu → Platba → Skenovať QR. Všetko sa vyplní samo. Ak si na mobile, ulož si QR do galérie a v banke ho nahraj z obrázka.</p>
        {img && <a className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start', marginTop: 4 }} href={img} download={`platba-${vs || 'qr'}.png`}>Uložiť QR do galérie</a>}
      </div>
    </div>
  );
}
