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
    name: 'Karbon CAD',
    badge: 'Varsayılan',
    description:
      'Saf nötr grafit zemin ve tek sakin çelik mavi vurgu; mavi/kahve sapması olmadığı için kumaş rengini bozmaz.',
    mode: 'dark',
    swatches: ['#16181C', '#1E2127', '#E2E5EA', '#5B9BD5'],
    swatchLabels: ['Tuval Zemin', 'Panel Yüzey', 'Nötr Metin', 'Tek Vurgu'],
  },
  {
    id: 'vscode_dark_plus',
    name: 'VS Code Dark+',
    badge: 'Klasik Koyu',
    description:
      'VS Code Dark+ nötr grafit katmanları, yumuşak açık gri metin ve tek sakin mavi vurgu ile sıfır göz kamaşması.',
    mode: 'dark',
    swatches: ['#1E1E1E', '#252526', '#D4D4D4', '#569CD6'],
    swatchLabels: ['Tuval Zemin', 'Grafit Panel', 'Yumuşak Gri', 'Tek Vurgu'],
  },
  {
    id: 'nord_polar',
    name: 'Stüdyo Taş Grisi',
    badge: 'Orta Koyu Mat',
    description:
      'En az göz yoran orta-koyu taş grisi yüzey ve tek buz mavisi vurgu; koyu zemindeki yazı parlamasını keser.',
    mode: 'dark',
    swatches: ['#232528', '#2B2E33', '#E5E7EB', '#6FA8DC'],
    swatchLabels: ['Taş Zemin', 'Mat Panel', 'Yumuşak Metin', 'Tek Vurgu'],
  },
  {
    id: 'tokyo_night',
    name: 'Tokyo Night Storm',
    badge: 'Gece Laciverti',
    description:
      'Yumuşak gece laciverti üzerinde lavanta-gümüş tipografi ve tek safir vurgu; düşük ortam ışığında ideal netlik.',
    mode: 'dark',
    swatches: ['#1F2335', '#24283B', '#C0CAF5', '#7AA2F7'],
    swatchLabels: ['Gece Zemin', 'Panel Yüzey', 'Sis Beyazı', 'Tek Vurgu'],
  },
  {
    id: 'catppuccin_mocha',
    name: 'Catppuccin Mocha',
    badge: 'Pastel Koyu',
    description:
      'Kadifemsi koyu zeminler üzerinde pastel metin ve tek yumuşak gök mavisi vurgu; yüksek renk uyumu.',
    mode: 'dark',
    swatches: ['#1E1E2E', '#262637', '#CDD6F4', '#89B4FA'],
    swatchLabels: ['Mocha Zemin', 'Panel Yüzey', 'Pastel Metin', 'Tek Vurgu'],
  },
  {
    id: 'one_dark_soft',
    name: 'Gece Füme & Gümüş',
    badge: 'Sıfır Gürültü',
    description:
      'Sıfır renk gürültüsü ile tüm odak ve renk kontrastını tamamen kumaş desenine bırakan nötr füme palet.',
    mode: 'dark',
    swatches: ['#141517', '#1C1D21', '#EAECEF', '#94A3B8'],
    swatchLabels: ['Füme Zemin', 'Kömür Panel', 'Nötr Metin', 'Gümüş Vurgu'],
  },
  {
    id: 'gruvbox_soft',
    name: 'Adaçayı & Kömür',
    badge: 'Düşük Mavi Işık',
    description:
      'Mavi ışığı düşük sıcak kömür zemin ve sakin organik adaçayı yeşil vurgu ile uzun oturum konforu.',
    mode: 'dark',
    swatches: ['#191B1A', '#222523', '#E3E6E1', '#6FAF95'],
    swatchLabels: ['Kömür Zemin', 'Panel Yüzey', 'Krem Metin', 'Adaçayı Vurgu'],
  },
  {
    id: 'quiet_light',
    name: 'Tekstil Atölyesi',
    badge: 'Aydınlık Mat',
    description:
      'Parlamayan mat kırık taş zemin, koyu füme yazılar ve tek petrol vurgu; güneşli ofis ve atölye ortamları için.',
    mode: 'light',
    swatches: ['#ECEEEB', '#F5F6F4', '#1F2421', '#2F6F8F'],
    swatchLabels: ['Mat Taş', 'Açık Panel', 'Koyu Yazı', 'Petrol Vurgu'],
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
