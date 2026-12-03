import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './components/ui';
import './styles.css';

// Hostiteľ (napr. Netlify v bezplatnom pláne) môže dole vložiť vlastný štítok.
// Ak ho nájdeme, posunieme spodnú navigáciu nad neho, aby sa neprekrývali.
const markBadge = () => {
  const has = Boolean(document.querySelector('iframe[title="Powered by Netlify"], #nl-badge-frame'));
  document.documentElement.classList.toggle('has-host-badge', has);
};
new MutationObserver(markBadge).observe(document.documentElement, { childList: true, subtree: true });
markBadge();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
