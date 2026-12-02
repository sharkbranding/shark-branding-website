import { useEffect, useState } from 'react';
import { Button, Icon } from './ui';

interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void> }
let deferred: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; });
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** Výzva na pridanie aplikácie na plochu telefónu (Android: tlačidlo, iPhone: návod). */
export function InstallHint({ force }: { force?: boolean }) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem('install-hint-hidden') === '1'; } catch { return false; }
  });
  const [canPrompt, setCanPrompt] = useState(Boolean(deferred));
  useEffect(() => {
    const h = () => setCanPrompt(true);
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  if (isStandalone() || (hidden && !force)) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const mobile = /android|iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!mobile && !canPrompt && !force) return null;
  return (
    <div className="install-hint">
      <span className="brand-mark" style={{ width: 34, height: 34, fontSize: '.95rem' }}><Icon name="down" size={17} /></span>
      <div className="grow small">
        <b>Nainštaluj si aplikáciu</b>
        <div className="muted">{ios ? 'V Safari ťukni na Zdieľať → „Pridať na plochu“.' : canPrompt ? 'Pridaj si ju na plochu telefónu.' : 'V menu prehliadača zvoľ „Inštalovať aplikáciu“.'}</div>
      </div>
      {canPrompt && <Button size="sm" variant="primary" onClick={async () => { await deferred?.prompt(); deferred = null; setCanPrompt(false); }}>Inštalovať</Button>}
      {!force && <button className="icon-btn" aria-label="Skryť" onClick={() => { setHidden(true); try { localStorage.setItem('install-hint-hidden', '1'); } catch { /* */ } }}><Icon name="x" size={15} /></button>}
    </div>
  );
}
