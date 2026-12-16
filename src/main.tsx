import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerNetworkOnlyServiceWorker } from './utils/pwaManager';

registerNetworkOnlyServiceWorker();

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  const originUrl = `${window.location.origin}/`;
  const upsertLink = (rel: string, href: string, hreflang?: string) => {
    const selector = hreflang
      ? `link[rel="${rel}"][hreflang="${hreflang}"]`
      : `link[rel="${rel}"]:not([hreflang])`;
    let el = document.head.querySelector(selector) as HTMLLinkElement | null;
    if (!el) {
      el = document.createElement('link');
      el.rel = rel;
      if (hreflang) el.hreflang = hreflang;
      document.head.appendChild(el);
    }
    el.href = href;
  };
  upsertLink('canonical', originUrl);
  upsertLink('alternate', originUrl, 'tr');
  upsertLink('alternate', originUrl, 'x-default');

  let ogUrl = document.head.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
  if (!ogUrl) {
    ogUrl = document.createElement('meta');
    ogUrl.setAttribute('property', 'og:url');
    document.head.appendChild(ogUrl);
  }
  ogUrl.content = originUrl;
}

createRoot(document.getElementById('root')!).render(<App />);
