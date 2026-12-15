import { GuideBarConfig, GuideBarId } from '../types';

export interface SoftYarnSwatch {
  name: string;
  hex: string;
}

export interface SoftYarnPalette {
  id: string;
  name: string;
  description: string;
  colors: Record<GuideBarId, string>;
}

/**
 * Gözü yormayan, koyu VS Code temaları ve aydınlık kağıt zeminlerde net ayrışan tekstil iplik renkleri
 */
export const SOFT_YARN_SWATCHES: SoftYarnSwatch[] = [
  { name: 'Deniz Mavisi', hex: '#6B9EC8' },
  { name: 'Petrol Turkuaz', hex: '#5EA3AA' },
  { name: 'Adaçayı Yeşili', hex: '#6FA88E' },
  { name: 'Boz Zeytin', hex: '#8EA67A' },
  { name: 'Hardal Kehribar', hex: '#CFA163' },
  { name: 'Terracotta Kili', hex: '#C97E6B' },
  { name: 'Gül Kurusu', hex: '#C97E93' },
  { name: 'Pudra Mürdüm', hex: '#B287A8' },
  { name: 'Lavanta Sis', hex: '#9788C2' },
  { name: 'Kobalt Pastel', hex: '#738EC9' },
  { name: 'Kum Beji', hex: '#C6AE8A' },
  { name: 'Gümüş Keten', hex: '#9AAABB' },
];

export const SOFT_YARN_PALETTES: SoftYarnPalette[] = [
  {
    id: 'vscode-balanced',
    name: 'VS Code Dengeli',
    description: 'Tüm koyu ve açık temalarda yüksek tarak ayrımı sunan yumuşak tonlar',
    colors: {
      GB1: '#6B9EC8',
      GB2: '#C97E93',
      GB3: '#6FA88E',
      GB4: '#CFA163',
      GB5: '#9788C2',
      GB6: '#5EA3AA',
    },
  },
  {
    id: 'natural-textile',
    name: 'Doğal Keten & Toprak',
    description: 'Halı, döşemelik ve doğal lif üretimleri için mat tonlar',
    colors: {
      GB1: '#6FA88E',
      GB2: '#C97E6B',
      GB3: '#738EC9',
      GB4: '#C6AE8A',
      GB5: '#B287A8',
      GB6: '#5EA3AA',
    },
  },
  {
    id: 'nord-matte',
    name: 'İskandinav Mat',
    description: 'Serin, düşük parlamalı ve modern tekstil stüdyo uyumu',
    colors: {
      GB1: '#738EC9',
      GB2: '#C97E93',
      GB3: '#8EA67A',
      GB4: '#CFA163',
      GB5: '#9788C2',
      GB6: '#5EA3AA',
    },
  },
  {
    id: 'velvet-warm',
    name: 'Peluş & Kadife Sıcak',
    description: 'Sıcak kil, gül kurusu, kehribar ve adaçayı uyumu',
    colors: {
      GB1: '#C97E6B',
      GB2: '#CFA163',
      GB3: '#6FA88E',
      GB4: '#6B9EC8',
      GB5: '#B287A8',
      GB6: '#C6AE8A',
    },
  },
  {
    id: 'technical-mesh',
    name: 'Teknik Örme & File',
    description: 'Çok taraklı karmaşık desenlerde hızlı katman okuma paleti',
    colors: {
      GB1: '#5EA3AA',
      GB2: '#C6AE8A',
      GB3: '#9788C2',
      GB4: '#C97E6B',
      GB5: '#8EA67A',
      GB6: '#6B9EC8',
    },
  },
];

export const DEFAULT_SOFT_BAR_COLORS: Record<GuideBarId, string> =
  SOFT_YARN_PALETTES[0].colors;

const LEGACY_HARSH_COLORS = new Set([
  '#3b82f6',
  '#ec4899',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#06b6d4',
  '#ef4444',
]);

export function hasHarshYarnColors(
  guideBars: Record<GuideBarId, GuideBarConfig>
): boolean {
  return (Object.keys(guideBars) as GuideBarId[]).some((id) => {
    const c = guideBars[id]?.color?.toLowerCase();
    return Boolean(c && LEGACY_HARSH_COLORS.has(c));
  });
}
