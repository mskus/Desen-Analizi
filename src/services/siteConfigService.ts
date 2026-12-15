import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SiteBrandingSeoConfig } from '../types';

export const DEFAULT_SITE_CONFIG: SiteBrandingSeoConfig = {
  brandName: 'WARPKNITT',
  logoUrl: '',
  faviconUrl: '',
  seoTitle: 'WARPKNITT — Çözgülü Örme Desen Tasarımı, Tahar Planlama & Kumaş Simülatörü',
  seoDescription:
    'Raşel ve triko çözgülü örme makineleri için GB1–GB6 tarak hareketleri, tahar ve hedef tel planlama, ilmek yapısı simülasyonu, rack tansiyon ve gramaj hesabı platformu.',
  googleVerification: '',
  yandexVerification: '',
  bingVerification: '',
  updatedAt: '',
};

export function extractMetaContentToken(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  if (match && match[1]) {
    return match[1].trim().slice(0, 120);
  }
  return trimmed.replace(/[<>"']/g, '').trim().slice(0, 120);
}

export function normalizeSiteConfig(
  raw?: Partial<SiteBrandingSeoConfig> | null
): SiteBrandingSeoConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SITE_CONFIG };
  }
  return {
    brandName:
      typeof raw.brandName === 'string' && raw.brandName.trim()
        ? raw.brandName.trim().slice(0, 80)
        : DEFAULT_SITE_CONFIG.brandName,
    logoUrl: typeof raw.logoUrl === 'string' ? raw.logoUrl.trim().slice(0, 90000) : '',
    faviconUrl: typeof raw.faviconUrl === 'string' ? raw.faviconUrl.trim().slice(0, 90000) : '',
    seoTitle:
      typeof raw.seoTitle === 'string' && raw.seoTitle.trim()
        ? raw.seoTitle.trim().slice(0, 140)
        : DEFAULT_SITE_CONFIG.seoTitle,
    seoDescription:
      typeof raw.seoDescription === 'string' && raw.seoDescription.trim()
        ? raw.seoDescription.trim().slice(0, 320)
        : DEFAULT_SITE_CONFIG.seoDescription,
    googleVerification: extractMetaContentToken(raw.googleVerification || ''),
    yandexVerification: extractMetaContentToken(raw.yandexVerification || ''),
    bingVerification: extractMetaContentToken(raw.bingVerification || ''),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 60) : '',
    ...(typeof raw.updatedBy === 'string' && raw.updatedBy
      ? { updatedBy: raw.updatedBy.slice(0, 200) }
      : {}),
  };
}

export function subscribeToSiteConfig(
  onUpdate: (cfg: SiteBrandingSeoConfig) => void
): () => void {
  return onSnapshot(
    doc(db, 'site_config', 'public'),
    (snap) => {
      if (snap.exists()) {
        onUpdate(normalizeSiteConfig(snap.data() as Partial<SiteBrandingSeoConfig>));
      } else {
        onUpdate({ ...DEFAULT_SITE_CONFIG });
      }
    },
    (err) => {
      console.warn('Site config subscription fallback:', err);
      onUpdate({ ...DEFAULT_SITE_CONFIG });
    }
  );
}

export async function saveSiteConfig(
  cfg: SiteBrandingSeoConfig,
  adminEmail: string
): Promise<SiteBrandingSeoConfig> {
  const clean = normalizeSiteConfig({
    ...cfg,
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail || 'admin',
  });

  if (clean.logoUrl.length > 90000) {
    throw new Error('Logo dosyası çok büyük. Lütfen 80 KB altında bir görsel seçin.');
  }
  if (clean.faviconUrl.length > 90000) {
    throw new Error('Sekme ikonu (favicon) dosyası çok büyük. Lütfen daha küçük bir görsel seçin.');
  }

  try {
    await setDoc(doc(db, 'site_config', 'public'), clean);
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'site_config/public');
    throw err;
  }
}

function upsertHeadMeta(
  attrName: 'name' | 'property',
  attrValue: string,
  contentValue: string
): void {
  if (typeof document === 'undefined') return;
  const selector = `meta[${attrName}="${attrValue}"]`;
  const existing = document.head.querySelector(selector) as HTMLMetaElement | null;
  const clean = (contentValue || '').trim();
  if (!clean) {
    if (existing && existing.dataset.wkDynamic === '1') {
      existing.remove();
    }
    return;
  }
  if (existing) {
    existing.setAttribute('content', clean);
  } else {
    const meta = document.createElement('meta');
    meta.setAttribute(attrName, attrValue);
    meta.setAttribute('content', clean);
    meta.dataset.wkDynamic = '1';
    document.head.appendChild(meta);
  }
}

export function applySiteConfigToHead(cfg: SiteBrandingSeoConfig): void {
  if (typeof document === 'undefined') return;

  const title = (cfg.seoTitle || DEFAULT_SITE_CONFIG.seoTitle).trim();
  const description = (cfg.seoDescription || DEFAULT_SITE_CONFIG.seoDescription).trim();

  if (title) {
    document.title = title;
    upsertHeadMeta('property', 'og:title', title);
    upsertHeadMeta('name', 'twitter:title', title);
  }
  if (description) {
    upsertHeadMeta('name', 'description', description);
    upsertHeadMeta('property', 'og:description', description);
    upsertHeadMeta('name', 'twitter:description', description);
  }
  if (cfg.brandName) {
    upsertHeadMeta('property', 'og:site_name', cfg.brandName);
  }

  upsertHeadMeta('name', 'google-site-verification', cfg.googleVerification);
  upsertHeadMeta('name', 'yandex-verification', cfg.yandexVerification);
  upsertHeadMeta('name', 'msvalidate.01', cfg.bingVerification);

  const iconHref = (cfg.faviconUrl || '').trim() || './favicon.svg';
  const iconLinks = document.head.querySelectorAll('link[rel="icon"], link[rel="alternate icon"]');
  if (iconLinks.length > 0) {
    iconLinks.forEach((linkEl) => {
      linkEl.setAttribute('href', iconHref);
      if (iconHref.endsWith('.svg') || iconHref.startsWith('data:image/svg')) {
        linkEl.setAttribute('type', 'image/svg+xml');
      } else {
        linkEl.setAttribute('type', 'image/png');
      }
    });
  } else {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = iconHref;
    document.head.appendChild(link);
  }
}

export async function compressBrandImageToDataUrl(
  file: File,
  maxDim = 160
): Promise<string> {
  if (file.type === 'image/svg+xml') {
    const text = await file.text();
    const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    if (encoded.length <= 85000) return encoded;
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Görsel dosyası okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Geçerli bir görsel dosyası seçin.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(16, Math.round((img.width || maxDim) * scale));
        const h = Math.max(16, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Tuval bağlamı başlatılamadı.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const pngData = canvas.toDataURL('image/png');
        if (pngData.length <= 85000) {
          resolve(pngData);
          return;
        }
        const webpData = canvas.toDataURL('image/webp', 0.85);
        resolve(webpData);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
