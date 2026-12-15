import { ThemePaletteId, UiScaleMode } from '../types';

export interface ThemePaletteDefinition {
  id: ThemePaletteId;
  name: string;
  badge: string;
  description: string;
  mode: 'dark' | 'light';
  swatches: [string, string, string, string];
  swatchLabels: [string, string, string, string];
}

export const DEFAULT_THEME_PALETTE: ThemePaletteId = 'standard';
export const DEFAULT_UI_SCALE: UiScaleMode = 'standard';

export const UI_APPEARANCE_STORAGE_KEY = 'warpknitt_ui_appearance_v1';

/**
 * Gözü yormayan, düşük parlamalı 8 adet VS Code ilhamlı renk paleti
 */
export const THEME_PALETTES: ThemePaletteDefinition[] = [
  {
    id: 'standard',
    name: 'Antrasit Stüdyo',
    badge: 'Varsayılan',
    description:
      'Sıcak antrasit zemin, yumuşak krem yazılar, sakin deniz yeşili ve net turuncu aksiyonlarla dengeli uzun çalışma paleti.',
    mode: 'dark',
    swatches: ['#EFE8DD', '#76ABAE', '#303841', '#E86A42'],
    swatchLabels: ['Krem Metin', 'Teal Vurgu', 'Antrasit Panel', 'Mercan Aksiyon'],
  },
  {
    id: 'vscode_dark_plus',
    name: 'VS Code Dark+',
    badge: 'Klasik Koyu',
    description:
      'VS Code Dark+ nötr grafit katmanları, yormayan yumuşak açık gri metin ve sakin mavi vurgularla sıfır göz kamaşması.',
    mode: 'dark',
    swatches: ['#D4D4D4', '#569CD6', '#252526', '#D1865A'],
    swatchLabels: ['Yumuşak Gri', 'VS Code Mavi', 'Grafit Panel', 'Sıcak Bakır'],
  },
  {
    id: 'nord_polar',
    name: 'Nord Polar Night',
    badge: 'İskandinav Mat',
    description:
      'Kuzey buz mavisi tonlarıyla düşük kontrastlı, mat lacivert-gri yüzeyler; saatlerce süren desen çizimleri için.',
    mode: 'dark',
    swatches: ['#D8DEE9', '#88C0D0', '#3B4252', '#D08770'],
    swatchLabels: ['Kar Grisi', 'Buz Mavisi', 'Kutup Panel', 'Mat Terracotta'],
  },
  {
    id: 'tokyo_night',
    name: 'Tokyo Night Storm',
    badge: 'Gece Fırtınası',
    description:
      'Yumuşak gece laciverti üzerinde lavanta-gümüş tipografi ve sakin safir tonları; düşük ortam ışığında ideal netlik.',
    mode: 'dark',
    swatches: ['#C0CAF5', '#7AA2F7', '#24283B', '#E0AF68'],
    swatchLabels: ['Sis Beyazı', 'Safir Mavi', 'Gece Paneli', 'Sıcak Amber'],
  },
  {
    id: 'catppuccin_mocha',
    name: 'Catppuccin Mocha',
    badge: 'Pastel Koyu',
    description:
      'Sıcak kadifemsi koyu zeminler üzerinde pastel gökyüzü ve yumuşak şeftali aksiyonlar; yüksek renk uyumu.',
    mode: 'dark',
    swatches: ['#CDD6F4', '#89B4FA', '#262637', '#FAB387'],
    swatchLabels: ['Pastel Metin', 'Yumuşak Mavi', 'Mocha Yüzey', 'Şeftali Vurgu'],
  },
  {
    id: 'one_dark_soft',
    name: 'One Dark Soft',
    badge: 'Mat Kömür',
    description:
      'Dengeli mat kömür gri zemin, gümüş metinler ve yumuşak bakır-mavi geçişler ile keskin ama yorucu olmayan görünüm.',
    mode: 'dark',
    swatches: ['#D7DAE0', '#61AFEF', '#282C34', '#D19A66'],
    swatchLabels: ['Gümüş Metin', 'Sakin Gök', 'Kömür Panel', 'Mat Bakır'],
  },
  {
    id: 'gruvbox_soft',
    name: 'Gruvbox Material',
    badge: 'Sıcak Toprak',
    description:
      'Mavi ışığı azaltılmış sıcak kahve-grafit zemin ve krem tipografi; özellikle hassas gözler için retro stüdyo konforu.',
    mode: 'dark',
    swatches: ['#EBDBB2', '#83A598', '#32302F', '#D65D0E'],
    swatchLabels: ['Sıcak Krem', 'Adaçayı Teal', 'Toprak Panel', 'Yanık Turuncu'],
  },
  {
    id: 'quiet_light',
    name: 'Quiet Light',
    badge: 'Aydınlık Kağıt',
    description:
      'Parlama yapmayan kırık beyaz kağıt tonu ve koyu füme yazılar; güneşli atölye ve ofislerde gözü yormadan netlik sağlar.',
    mode: 'light',
    swatches: ['#F5F5F5', '#3A6E7A', '#333333', '#C25934'],
    swatchLabels: ['Mat Kağıt', 'Koyu Teal', 'Füme Yazı', 'Sıcak Kiremit'],
  },
];

export interface UiAppearancePrefs {
  theme: ThemePaletteId;
  scale: UiScaleMode;
  highContrastBorders: boolean;
}

const VALID_THEMES: ThemePaletteId[] = [
  'standard',
  'vscode_dark_plus',
  'nord_polar',
  'tokyo_night',
  'catppuccin_mocha',
  'one_dark_soft',
  'gruvbox_soft',
  'quiet_light',
];

const LEGACY_THEME_MAP: Record<string, ThemePaletteId> = {
  vivid: 'tokyo_night',
  simple_light: 'quiet_light',
  pure_black: 'vscode_dark_plus',
  classic_steel: 'nord_polar',
};

const VALID_SCALES: UiScaleMode[] = ['xs_compact', 'compact', 'standard', 'comfortable', 'large'];

export function normalizeThemeId(val: unknown): ThemePaletteId {
  if (typeof val === 'string') {
    if (VALID_THEMES.includes(val as ThemePaletteId)) {
      return val as ThemePaletteId;
    }
    if (val in LEGACY_THEME_MAP) {
      return LEGACY_THEME_MAP[val];
    }
  }
  return DEFAULT_THEME_PALETTE;
}

export function normalizeUiScale(val: unknown): UiScaleMode {
  return typeof val === 'string' && VALID_SCALES.includes(val as UiScaleMode)
    ? (val as UiScaleMode)
    : DEFAULT_UI_SCALE;
}

export function loadLocalUiAppearance(): UiAppearancePrefs {
  try {
    const raw = window.localStorage.getItem(UI_APPEARANCE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UiAppearancePrefs>;
      return {
        theme: normalizeThemeId(parsed.theme),
        scale: normalizeUiScale(parsed.scale),
        highContrastBorders: Boolean(parsed.highContrastBorders),
      };
    }
  } catch {
    // ignore storage access issues
  }
  return {
    theme: DEFAULT_THEME_PALETTE,
    scale: DEFAULT_UI_SCALE,
    highContrastBorders: false,
  };
}

export function saveLocalUiAppearance(prefs: UiAppearancePrefs): void {
  try {
    window.localStorage.setItem(UI_APPEARANCE_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage access issues
  }
}

export function applyUiAppearanceToDocument(prefs: UiAppearancePrefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const meta = THEME_PALETTES.find((p) => p.id === prefs.theme);
  const mode = meta?.mode === 'light' ? 'light' : 'dark';
  root.setAttribute('data-wk-theme', prefs.theme);
  root.setAttribute('data-wk-mode', mode);
  root.setAttribute('data-wk-scale', prefs.scale);
  root.setAttribute('data-wk-contrast', prefs.highContrastBorders ? 'high' : 'normal');
  root.style.colorScheme = mode;
}

export function isActiveThemeLight(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-wk-mode') === 'light';
}

export function getActiveCanvasColorHex(fallback = '#222831'): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--wk-canvas')
    .trim();
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw) ? raw : fallback;
}

export function hexToNormalizedRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) {
    return { r: 0.133, g: 0.157, b: 0.192 };
  }
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}
