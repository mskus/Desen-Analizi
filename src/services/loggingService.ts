import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { PatternData } from '../types';

export type AccessLogType =
  | 'visit'
  | 'exit'
  | 'login_screen_viewed'
  | 'login_abandoned'
  | 'login_success'
  | 'login_failed'
  | 'manual_logout'
  | 'forced_logout'
  | 'account_registered'
  | 'demo_started'
  | 'demo_expired'
  | 'subscription_requested'
  | 'subscription_approved'
  | 'role_changed'
  | 'gmail_sent'
  | 'share_created'
  | 'share_opened'
  | 'pattern_saved'
  | 'pattern_deleted'
  | 'pattern_opened'
  | 'pattern_edited'
  | 'pattern_exported'
  | 'pattern_imported'
  | 'machine_saved'
  | 'machine_deleted'
  | 'planner_applied'
  | 'tab_changed';

export interface DeviceInfo {
  browser: string;
  os: string;
  isMobile: boolean;
  deviceType?: 'Telefon' | 'Tablet' | 'Masaüstü';
  deviceBrand?: string;
  deviceModel?: string;
  hardware?: string;
  architecture?: string;
  userAgent: string;
  screen?: string;
  language?: string;
  timezone?: string;
  connectionType?: string;
}

export interface LocationInfo {
  ip: string;
  city: string;
  country: string;
  countryCode?: string;
  region: string;
  org?: string;
  latitude?: number;
  longitude?: number;
  displayLocation: string;
}

export interface AccessLogItem {
  id: string;
  type: AccessLogType;
  timestamp: string;
  sessionId?: string;
  clientId?: string;
  duration?: string;
  actionTitle?: string;
  details?: string;
  severity?: 'info' | 'warning' | 'danger';
  isWarning?: boolean;
  tabName?: string;
  entryUrl?: string;
  referrer?: string;
  patternId?: string;
  patternTitle?: string;
  shareToken?: string;
  device: DeviceInfo;
  location: LocationInfo;
  shareOrigin?: {
    location: string;
    device: string;
    timestamp: string;
    ip: string;
  };
}

export interface SharedLinkMeta {
  stoken: string;
  patternId: string;
  patternTitle: string;
  createdAt: string;
  createdLocation: LocationInfo;
  createdDevice: DeviceInfo;
}

export interface ActiveUser {
  sessionId: string;
  clientId?: string;
  startedAt?: string;
  lastActiveAt: string;
  currentTab?: string;
  currentPatternId?: string;
  currentPatternTitle?: string;
  lastAction?: string;
  pageUrl?: string;
  device: DeviceInfo;
  location: LocationInfo;
}

export const ACTIVE_ONLINE_WINDOW_MS = 120 * 1000; // 120 seconds live window

const CACHED_LOGS_KEY = 'warpknitt_cached_logs';
const CACHED_LOC_SESSION_KEY = 'warpknitt_session_location_v2';
const CLIENT_ID_KEY = 'warpknitt_client_author_id';
const LOCATION_TTL_MS = 15 * 60 * 1000; // 15 min cache

function clampStr(val: string | undefined, max: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

export function getPersistentClientId(): string {
  if (typeof localStorage === 'undefined') return 'usr_unknown';
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id || !/^[a-zA-Z0-9_-]{3,128}$/.test(id)) {
      id = `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return `usr_${Date.now().toString(36)}`;
  }
}

export function getCachedAccessLogs(): AccessLogItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CACHED_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedAccessLogs(logs: AccessLogItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CACHED_LOGS_KEY, JSON.stringify(logs.slice(0, 400)));
  } catch {
    // Ignore storage quota errors
  }
}

function appendLocalCachedLog(item: AccessLogItem): void {
  const existing = getCachedAccessLogs();
  saveCachedAccessLogs([item, ...existing.filter((l) => l.id !== item.id)]);
}

interface HighEntropyDeviceHints {
  model?: string;
  platform?: string;
  platformVersion?: string;
  architecture?: string;
  bitness?: string;
  browserFull?: string;
}

let cachedHighEntropyHints: HighEntropyDeviceHints | null = null;
let cachedGpuRenderer: string | null = null;
let highEntropyPromise: Promise<HighEntropyDeviceHints | null> | null = null;

function detectGpuRenderer(): string | undefined {
  if (cachedGpuRenderer !== null) return cachedGpuRenderer || undefined;
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) {
      cachedGpuRenderer = '';
      return undefined;
    }
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rawRenderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const cleaned = rawRenderer
      .replace(/^ANGLE\s*\(([^,]+),\s*/i, '')
      .replace(/Direct3D11.*$/i, '')
      .replace(/OpenGL.*$/i, '')
      .replace(/\s+\)/g, ')')
      .replace(/\)+$/g, '')
      .trim()
      .slice(0, 70);
    cachedGpuRenderer = cleaned;
    return cleaned || undefined;
  } catch {
    cachedGpuRenderer = '';
    return undefined;
  }
}

function mapAndroidModelCode(rawCode: string): { brand: string; friendly: string } {
  const code = rawCode.trim();
  const up = code.toUpperCase();

  // Samsung Galaxy models
  if (up.startsWith('SM-')) {
    const prefix5 = up.slice(0, 6);
    const samsungMap: Record<string, string> = {
      'SM-S93': 'Samsung Galaxy S25 Serisi',
      'SM-S92': 'Samsung Galaxy S24 Serisi',
      'SM-S91': 'Samsung Galaxy S23 Serisi',
      'SM-S90': 'Samsung Galaxy S22 Serisi',
      'SM-G99': 'Samsung Galaxy S21 Serisi',
      'SM-G98': 'Samsung Galaxy S20 Serisi',
      'SM-S72': 'Samsung Galaxy S24 FE',
      'SM-S71': 'Samsung Galaxy S23 FE',
      'SM-F95': 'Samsung Galaxy Z Fold6',
      'SM-F94': 'Samsung Galaxy Z Fold5',
      'SM-F93': 'Samsung Galaxy Z Fold4',
      'SM-F74': 'Samsung Galaxy Z Flip6',
      'SM-F73': 'Samsung Galaxy Z Flip5',
      'SM-A56': 'Samsung Galaxy A56',
      'SM-A55': 'Samsung Galaxy A55',
      'SM-A54': 'Samsung Galaxy A54',
      'SM-A53': 'Samsung Galaxy A53',
      'SM-A52': 'Samsung Galaxy A52',
      'SM-A35': 'Samsung Galaxy A35',
      'SM-A34': 'Samsung Galaxy A34',
      'SM-A25': 'Samsung Galaxy A25',
      'SM-A16': 'Samsung Galaxy A16',
      'SM-A15': 'Samsung Galaxy A15',
      'SM-A14': 'Samsung Galaxy A14',
      'SM-M55': 'Samsung Galaxy M55',
      'SM-M54': 'Samsung Galaxy M54',
      'SM-M34': 'Samsung Galaxy M34',
      'SM-X91': 'Samsung Galaxy Tab S9 Ultra',
      'SM-X81': 'Samsung Galaxy Tab S9+',
      'SM-X71': 'Samsung Galaxy Tab S9',
      'SM-X61': 'Samsung Galaxy Tab S9 FE+',
      'SM-X51': 'Samsung Galaxy Tab S9 FE',
      'SM-X21': 'Samsung Galaxy Tab A9+',
      'SM-X11': 'Samsung Galaxy Tab A9',
    };
    if (up.startsWith('SM-S928')) return { brand: 'Samsung', friendly: `Samsung Galaxy S24 Ultra (${code})` };
    if (up.startsWith('SM-S918')) return { brand: 'Samsung', friendly: `Samsung Galaxy S23 Ultra (${code})` };
    if (up.startsWith('SM-S908')) return { brand: 'Samsung', friendly: `Samsung Galaxy S22 Ultra (${code})` };
    if (up.startsWith('SM-S938')) return { brand: 'Samsung', friendly: `Samsung Galaxy S25 Ultra (${code})` };
    const mapped = samsungMap[prefix5];
    return {
      brand: 'Samsung',
      friendly: mapped ? `${mapped} (${code})` : `Samsung Galaxy (${code})`,
    };
  }

  if (/^REDMI/i.test(code)) return { brand: 'Xiaomi', friendly: `Xiaomi ${code}` };
  if (/^POCO/i.test(code)) return { brand: 'POCO', friendly: `Xiaomi ${code}` };
  if (/^MI\s/i.test(code) || /^2[12345]\d{5,}/.test(up) || /^M2\d{3}/.test(up)) {
    return { brand: 'Xiaomi', friendly: `Xiaomi / Redmi (${code})` };
  }
  if (/^PIXEL/i.test(code)) return { brand: 'Google', friendly: `Google ${code}` };
  if (/^CPH\d/i.test(up)) return { brand: 'OPPO', friendly: `OPPO (${code})` };
  if (/^RMX\d/i.test(up)) return { brand: 'Realme', friendly: `Realme (${code})` };
  if (/^V2\d{3}/i.test(up)) return { brand: 'Vivo', friendly: `Vivo (${code})` };
  if (/^(LE2|NE2|DN2|IN2|GM1|KB2|PHB|CPH2449|CPH2581)/i.test(up) || /ONEPLUS/i.test(up)) {
    return { brand: 'OnePlus', friendly: `OnePlus (${code})` };
  }
  if (/^(ELS|ANA|NOH|ABR|JAD|LNA|ALN|BRE|VOG|ELE|MAR|STK|ANY|RMO|REA|BVL|PGT)/i.test(up)) {
    return { brand: 'Huawei / Honor', friendly: `Huawei / Honor (${code})` };
  }
  if (/^MOTO/i.test(code) || /^XT\d{4}/i.test(up)) {
    return { brand: 'Motorola', friendly: `Motorola (${code})` };
  }
  if (/^GM\s?\d|^GENERAL MOBILE/i.test(up)) {
    return { brand: 'General Mobile', friendly: `General Mobile (${code})` };
  }
  if (/^TECNO|^INFINIX|^ITEL/i.test(up)) {
    return { brand: code.split(/\s+/)[0], friendly: code };
  }
  return { brand: 'Android', friendly: code };
}

function inferApplePhoneModel(gpu?: string): string {
  if (typeof window === 'undefined') return 'Apple iPhone';
  const w = Math.min(window.screen.width, window.screen.height);
  const h = Math.max(window.screen.width, window.screen.height);
  const dpr = Math.round((window.devicePixelRatio || 1) * 10) / 10;

  let sizeHint = '';
  if (w === 440 && h === 956) sizeHint = '16 Pro Max';
  else if (w === 402 && h === 874) sizeHint = '16 Pro';
  else if (w === 430 && h === 932) sizeHint = '14/15/16 Plus · Pro Max';
  else if (w === 393 && h === 852) sizeHint = '14 Pro / 15 / 16';
  else if (w === 428 && h === 926) sizeHint = '12/13 Pro Max · 14 Plus';
  else if (w === 390 && h === 844) sizeHint = '12 / 13 / 14';
  else if (w === 414 && h === 896) sizeHint = dpr >= 3 ? 'XS Max / 11 Pro Max' : 'XR / 11';
  else if (w === 375 && h === 812) sizeHint = 'X / XS / 11 Pro / Mini';
  else if (w === 375 && h === 667) sizeHint = 'SE / 8';

  const gpuTag = gpu && /Apple/i.test(gpu) && gpu !== 'Apple GPU' ? ` · ${gpu}` : '';
  return sizeHint ? `Apple iPhone (${sizeHint}${gpuTag})` : `Apple iPhone (${w}x${h})`;
}

export async function hydrateDetailedDeviceInfo(): Promise<DeviceInfo> {
  if (!cachedHighEntropyHints && typeof navigator !== 'undefined') {
    const navWithUAData = navigator as Navigator & {
      userAgentData?: {
        getHighEntropyValues?: (hints: string[]) => Promise<{
          model?: string;
          platform?: string;
          platformVersion?: string;
          architecture?: string;
          bitness?: string;
          fullVersionList?: Array<{ brand: string; version: string }>;
        }>;
      };
    };

    if (navWithUAData.userAgentData?.getHighEntropyValues) {
      if (!highEntropyPromise) {
        highEntropyPromise = navWithUAData.userAgentData
          .getHighEntropyValues([
            'model',
            'platform',
            'platformVersion',
            'architecture',
            'bitness',
            'fullVersionList',
          ])
          .then((vals) => {
            const realBrand = vals.fullVersionList?.find(
              (b) => b.brand && !/Not.?A.?Brand|Chromium/i.test(b.brand)
            );
            cachedHighEntropyHints = {
              model: vals.model?.trim() || undefined,
              platform: vals.platform?.trim() || undefined,
              platformVersion: vals.platformVersion?.trim() || undefined,
              architecture: vals.architecture?.trim() || undefined,
              bitness: vals.bitness?.trim() || undefined,
              browserFull: realBrand
                ? `${realBrand.brand.replace('Google ', '')} ${realBrand.version.split('.')[0]}`
                : undefined,
            };
            return cachedHighEntropyHints;
          })
          .catch(() => null);
      }
      await highEntropyPromise;
    }
  }
  return detectDeviceInfo();
}

export function detectDeviceInfo(): DeviceInfo {
  if (typeof navigator === 'undefined') {
    return {
      browser: 'Bilinmiyor',
      os: 'Bilinmiyor',
      isMobile: false,
      deviceType: 'Masaüstü',
      deviceBrand: 'Bilinmiyor',
      deviceModel: 'Bilinmiyor',
      userAgent: '',
    };
  }
  const ua = navigator.userAgent || '';
  const hints = cachedHighEntropyHints;
  const gpu = detectGpuRenderer();

  const isIPadOSDesktopMode =
    /Macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  const isTablet =
    isIPadOSDesktopMode || /iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua);
  const isPhone =
    !isTablet &&
    /iPhone|iPod|Android.*Mobile|BlackBerry|IEMobile|Opera Mini|webOS/i.test(ua);
  const isMobile = isPhone || isTablet;
  const deviceType: 'Telefon' | 'Tablet' | 'Masaüstü' = isTablet
    ? 'Tablet'
    : isPhone
    ? 'Telefon'
    : 'Masaüstü';

  // Browser + major version
  const matchVer = (rx: RegExp, label: string): string | null => {
    const m = ua.match(rx);
    return m ? `${label} ${m[1]}` : null;
  };
  let browser =
    hints?.browserFull ||
    matchVer(/SamsungBrowser\/(\d+)/, 'Samsung Internet') ||
    matchVer(/OPR\/(\d+)/, 'Opera') ||
    matchVer(/Edg(?:A|iOS)?\/(\d+)/, 'Edge') ||
    matchVer(/Firefox\/(\d+)/, 'Firefox') ||
    matchVer(/FxiOS\/(\d+)/, 'Firefox') ||
    matchVer(/CriOS\/(\d+)/, 'Chrome') ||
    matchVer(/Chrome\/(\d+)/, 'Chrome') ||
    matchVer(/Version\/(\d+).*Safari/, 'Safari') ||
    (ua.includes('Safari') ? 'Safari' : 'Bilinmeyen Tarayıcı');

  // OS + exact version (upgraded via High-Entropy Client Hints when available)
  let os = 'Bilinmeyen İŞ';
  const androidMatch = ua.match(/Android\s+([0-9.]+)/i);
  const iosMatch = ua.match(/(?:iPhone|iPad|iPod).*OS\s+([0-9_]+)/i);
  const macMatch = ua.match(/Mac OS X\s+([0-9_]+)/i);
  const winMatch = ua.match(/Windows NT\s+([0-9.]+)/i);

  if (hints?.platform === 'Android' && hints.platformVersion) {
    os = `Android ${hints.platformVersion.split('.').slice(0, 2).join('.')}`;
  } else if (androidMatch) {
    os = `Android ${androidMatch[1]}`;
  } else if (isIPadOSDesktopMode) {
    os = 'iPadOS';
  } else if (iosMatch) {
    os = `${/iPad/i.test(ua) ? 'iPadOS' : 'iOS'} ${iosMatch[1].replace(/_/g, '.')}`;
  } else if (hints?.platform === 'Windows' && hints.platformVersion) {
    const majorWin = parseInt(hints.platformVersion.split('.')[0], 10);
    os = majorWin >= 13 ? 'Windows 11' : 'Windows 10';
  } else if (winMatch) {
    const nt = winMatch[1];
    os = nt === '10.0' ? 'Windows 10/11' : `Windows (NT ${nt})`;
  } else if (hints?.platform === 'macOS' && hints.platformVersion) {
    os = `macOS ${hints.platformVersion.split('.').slice(0, 2).join('.')}`;
  } else if (macMatch) {
    os = `macOS ${macMatch[1].replace(/_/g, '.')}`;
  } else if (ua.includes('Mac')) {
    os = 'macOS';
  } else if (ua.includes('CrOS')) {
    os = 'ChromeOS';
  } else if (ua.includes('Linux')) {
    os = 'Linux';
  }

  // Detailed Device Brand & Model identification
  let deviceBrand = 'Bilinmiyor';
  let deviceModel =
    deviceType === 'Masaüstü' ? 'Masaüstü Bilgisayar' : 'Mobil Cihaz';

  if (isIPadOSDesktopMode || /iPad/i.test(ua)) {
    deviceBrand = 'Apple';
    const w = typeof window !== 'undefined' ? Math.min(window.screen.width, window.screen.height) : 0;
    const h = typeof window !== 'undefined' ? Math.max(window.screen.width, window.screen.height) : 0;
    deviceModel = w && h ? `Apple iPad (${w}x${h})` : 'Apple iPad';
  } else if (/iPhone/i.test(ua)) {
    deviceBrand = 'Apple';
    deviceModel = inferApplePhoneModel(gpu);
  } else if (/Android/i.test(ua) || hints?.platform === 'Android') {
    const hintModel = hints?.model && hints.model.toUpperCase() !== 'K' ? hints.model : '';
    const uaModelMatch = ua.match(/Android\s+[0-9.]+;\s*([^;)]+?)(?:\s+Build\/|\))/i);
    const uaModel =
      uaModelMatch && uaModelMatch[1] && uaModelMatch[1].trim().toUpperCase() !== 'K'
        ? uaModelMatch[1].trim()
        : '';
    const rawModel = hintModel || uaModel;
    if (rawModel) {
      const mapped = mapAndroidModelCode(rawModel);
      deviceBrand = mapped.brand;
      deviceModel = mapped.friendly;
    } else {
      deviceBrand = 'Android';
      const gpuLabel = gpu ? ` · ${gpu}` : '';
      deviceModel = `${isTablet ? 'Android Tablet' : 'Android Telefon'}${gpuLabel}`;
    }
  } else if (/Macintosh/i.test(ua) || hints?.platform === 'macOS') {
    deviceBrand = 'Apple';
    const isArm =
      hints?.architecture === 'arm' ||
      (gpu ? /Apple\s*(M\d|GPU)/i.test(gpu) : false);
    const chipHint = gpu && /Apple\s*M\d/i.test(gpu) ? gpu : isArm ? 'Apple Silicon' : 'Intel / Mac';
    deviceModel = `Apple Mac (${chipHint})`;
  } else if (/Windows/i.test(ua) || hints?.platform === 'Windows') {
    deviceBrand = 'Windows PC';
    const gpuTag = gpu ? ` · ${gpu.split('/')[0].trim()}` : '';
    deviceModel = `${os} PC${gpuTag}`;
  } else if (/CrOS/i.test(ua)) {
    deviceBrand = 'Chromebook';
    deviceModel = 'Chromebook';
  } else if (/Linux/i.test(ua)) {
    deviceBrand = 'Linux PC';
    deviceModel = `Linux Bilgisayar${gpu ? ` · ${gpu.split('/')[0].trim()}` : ''}`;
  }

  // Hardware summary (CPU cores, RAM, GPU)
  const hwParts: string[] = [];
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0) {
    hwParts.push(`${navigator.hardwareConcurrency} Çekirdek`);
  }
  const navMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof navMem === 'number' && navMem > 0) {
    hwParts.push(`${navMem} GB RAM`);
  }
  if (gpu) {
    hwParts.push(gpu);
  }
  const hardware = hwParts.length > 0 ? hwParts.join(' · ') : undefined;

  const architecture =
    hints?.architecture
      ? `${hints.architecture.toUpperCase()}${hints.bitness ? ` ${hints.bitness}-bit` : ''}`
      : undefined;

  const dpr =
    typeof window !== 'undefined' && window.devicePixelRatio
      ? Math.round(window.devicePixelRatio * 10) / 10
      : 1;
  const screen =
    typeof window !== 'undefined'
      ? `${window.screen.width}x${window.screen.height}${dpr > 1 ? ` (@${dpr}x)` : ''}`
      : undefined;
  const language = navigator.language || undefined;
  const timezone =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;

  const navConn = (
    navigator as Navigator & { connection?: { effectiveType?: string; type?: string } }
  ).connection;
  const connectionType = navConn?.effectiveType || navConn?.type || undefined;

  return {
    browser: browser.slice(0, 60),
    os: os.slice(0, 60),
    isMobile,
    deviceType,
    deviceBrand: clampStr(deviceBrand, 40),
    deviceModel: deviceModel.slice(0, 110),
    hardware: clampStr(hardware, 140),
    architecture: clampStr(architecture, 32),
    userAgent: ua.slice(0, 350),
    screen: clampStr(screen, 40),
    language: clampStr(language, 24),
    timezone: clampStr(timezone, 60),
    connectionType: clampStr(connectionType, 24),
  };
}

let cachedLocation: LocationInfo | null = (() => {
  if (typeof sessionStorage !== 'undefined') {
    try {
      const saved = sessionStorage.getItem(CACHED_LOC_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { data: LocationInfo; fetchedAt: number };
        if (parsed?.data?.ip && parsed.data.ip !== 'İnternet İstemcisi' && Date.now() - parsed.fetchedAt < LOCATION_TTL_MS) {
          return parsed.data;
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
})();

let locationFetchPromise: Promise<LocationInfo> | null = null;
let lastVisitLogId: string | null = null;
let sessionActionsCount = 0;

function getQuickFallbackLocation(): LocationInfo {
  const tz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Istanbul'
      : 'Europe/Istanbul';
  const city = tz.split('/')[1]?.replace(/_/g, ' ') || 'İstanbul';
  return {
    ip: 'Alınıyor...',
    city,
    country: 'Türkiye',
    region: tz.split('/')[0] || '',
    displayLocation: `${city} (Saat Dilimi)`,
  };
}

function saveLocationToSessionCache(loc: LocationInfo): void {
  cachedLocation = loc;
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(
        CACHED_LOC_SESSION_KEY,
        JSON.stringify({ data: loc, fetchedAt: Date.now() })
      );
    } catch {
      // ignore
    }
  }
}

export async function fetchLocationInfo(forceRefresh = false): Promise<LocationInfo> {
  if (!forceRefresh && cachedLocation && cachedLocation.ip !== 'Alınıyor...') {
    return cachedLocation;
  }
  if (!forceRefresh && locationFetchPromise) {
    return locationFetchPromise;
  }

  locationFetchPromise = (async () => {
    // 1. Primary: ipwho.is (fast, CORS-friendly, free, returns IP, city, region, country, ISP, lat/lon)
    try {
      const res = await fetch('https://ipwho.is/', { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const data = await res.json();
        if (data && data.success !== false && data.ip) {
          const city = data.city || 'Bilinmiyor';
          const country = data.country || 'Türkiye';
          const region = data.region || '';
          const loc: LocationInfo = {
            ip: String(data.ip).slice(0, 64),
            city: String(city).slice(0, 80),
            country: String(country).slice(0, 80),
            countryCode: data.country_code ? String(data.country_code).slice(0, 8) : undefined,
            region: String(region).slice(0, 80),
            org: data.connection?.isp || data.connection?.org ? String(data.connection?.isp || data.connection?.org).slice(0, 120) : undefined,
            latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
            longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
            displayLocation: `${city}${region && region !== city ? `, ${region}` : ''}, ${country}`.slice(0, 140),
          };
          saveLocationToSessionCache(loc);
          return loc;
        }
      }
    } catch {
      // try next provider
    }

    // 2. Fallback: ipapi.co
    try {
      const res = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ip && !data.error) {
          const city = data.city || 'Bilinmiyor';
          const country = data.country_name || data.country || 'Türkiye';
          const region = data.region || '';
          const loc: LocationInfo = {
            ip: String(data.ip).slice(0, 64),
            city: String(city).slice(0, 80),
            country: String(country).slice(0, 80),
            countryCode: data.country_code ? String(data.country_code).slice(0, 8) : undefined,
            region: String(region).slice(0, 80),
            org: data.org ? String(data.org).slice(0, 120) : undefined,
            latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
            longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
            displayLocation: `${city}${region && region !== city ? `, ${region}` : ''}, ${country}`.slice(0, 140),
          };
          saveLocationToSessionCache(loc);
          return loc;
        }
      }
    } catch {
      // try next provider
    }

    // 3. Fallback: geojs.io
    try {
      const res = await fetch('https://get.geojs.io/v1/ip/geo.json', { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ip) {
          const city = data.city || 'Bilinmiyor';
          const country = data.country || 'Türkiye';
          const region = data.region || '';
          const lat = parseFloat(data.latitude);
          const lon = parseFloat(data.longitude);
          const loc: LocationInfo = {
            ip: String(data.ip).slice(0, 64),
            city: String(city).slice(0, 80),
            country: String(country).slice(0, 80),
            countryCode: data.country_code ? String(data.country_code).slice(0, 8) : undefined,
            region: String(region).slice(0, 80),
            org: data.organization_name || data.organization ? String(data.organization_name || data.organization).slice(0, 120) : undefined,
            latitude: Number.isFinite(lat) ? lat : undefined,
            longitude: Number.isFinite(lon) ? lon : undefined,
            displayLocation: `${city}${region && region !== city ? `, ${region}` : ''}, ${country}`.slice(0, 140),
          };
          saveLocationToSessionCache(loc);
          return loc;
        }
      }
    } catch {
      // try ipify
    }

    // 4. Last fallback: IP only via ipify
    try {
      const res2 = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(2000) });
      if (res2.ok) {
        const d2 = await res2.json();
        if (d2 && d2.ip) {
          const fb = getQuickFallbackLocation();
          const loc: LocationInfo = {
            ...fb,
            ip: String(d2.ip).slice(0, 64),
            displayLocation: `${fb.city}, ${fb.country}`,
          };
          saveLocationToSessionCache(loc);
          return loc;
        }
      }
    } catch {
      // ignore
    }

    locationFetchPromise = null;
    return cachedLocation || getQuickFallbackLocation();
  })();

  return locationFetchPromise;
}

// Unique per-tab session ID for live presence tracking
export function getSessionId(): string {
  if (typeof sessionStorage !== 'undefined') {
    let sid = sessionStorage.getItem('warpknitt_session_id');
    if (!sid || !/^[a-zA-Z0-9_-]{3,128}$/.test(sid)) {
      sid = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      sessionStorage.setItem('warpknitt_session_id', sid);
    }
    return sid;
  }
  return `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

function getSessionStartTime(): number {
  if (typeof sessionStorage !== 'undefined') {
    let st = sessionStorage.getItem('warpknitt_session_start');
    if (!st) {
      st = Date.now().toString();
      sessionStorage.setItem('warpknitt_session_start', st);
    }
    return parseInt(st, 10) || Date.now();
  }
  return Date.now();
}

// Live presence context updated by App.tsx as the user navigates or acts
const presenceContext: {
  currentTab: string;
  currentPatternId?: string;
  currentPatternTitle?: string;
  lastAction: string;
} = {
  currentTab: 'Simülasyon',
  lastAction: 'Siteye giriş yaptı',
};

export function updatePresenceContext(partial: {
  currentTab?: string;
  currentPatternId?: string;
  currentPatternTitle?: string;
  lastAction?: string;
}): void {
  if (partial.currentTab !== undefined) presenceContext.currentTab = partial.currentTab;
  if (partial.currentPatternId !== undefined) presenceContext.currentPatternId = partial.currentPatternId;
  if (partial.currentPatternTitle !== undefined) presenceContext.currentPatternTitle = partial.currentPatternTitle;
  if (partial.lastAction !== undefined) presenceContext.lastAction = partial.lastAction;
}

// Heartbeat presence ping for Live Active Users in Firestore
export async function sendPresencePing(allowWhenHidden = false): Promise<void> {
  if (!auth.currentUser) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!allowWhenHidden && typeof document !== 'undefined' && document.hidden) return;

  const sessionId = getSessionId();
  const clientId = getPersistentClientId();
  const device = detectDeviceInfo();
  const location = cachedLocation || getQuickFallbackLocation();
  const pageUrl =
    typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}`.slice(0, 200)
      : '/';

  const activeUserDoc: ActiveUser = {
    sessionId,
    clientId,
    startedAt: new Date(getSessionStartTime()).toISOString(),
    lastActiveAt: new Date().toISOString(),
    currentTab: clampStr(presenceContext.currentTab, 60),
    currentPatternId: clampStr(presenceContext.currentPatternId, 128),
    currentPatternTitle: clampStr(presenceContext.currentPatternTitle, 150),
    lastAction: clampStr(presenceContext.lastAction, 200),
    pageUrl,
    device,
    location,
  };

  try {
    await setDoc(doc(db, 'active_users', sessionId), activeUserDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `active_users/${sessionId}`);
  }
}

// Start presence ping heartbeat loop (updates Firestore every 25s while visible + immediately on focus/location/device hints)
export function startPresencePing(): () => void {
  // Immediate ping so device shows up live right away
  const initialTimer = setTimeout(() => {
    sendPresencePing(true);
    // Resolve exact Android/Mac/Windows hardware model via User-Agent Client Hints AND real IP/location
    Promise.all([hydrateDetailedDeviceInfo(), fetchLocationInfo()])
      .then(([detailedDevice, loc]) => {
        sendPresencePing(true);
        if (lastVisitLogId) {
          const patch: Partial<AccessLogItem> = { device: detailedDevice };
          if (loc && loc.ip && loc.ip !== 'Alınıyor...') {
            patch.location = loc;
          }
          setDoc(doc(db, 'access_logs', lastVisitLogId), patch, { merge: true }).catch(() => {});
        }
      })
      .catch(() => {});
  }, 350);

  const interval = setInterval(() => {
    sendPresencePing(false);
  }, 25000);

  const handleVisibility = () => {
    if (!document.hidden) {
      hasLoggedExit = false;
      sendPresencePing(true);
    }
  };
  const handleFocus = () => {
    hasLoggedExit = false;
    sendPresencePing(true);
  };
  const handleOnline = () => {
    sendPresencePing(true);
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
  }

  return () => {
    clearTimeout(initialTimer);
    clearInterval(interval);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    }
  };
}

// Generic detailed activity logger (pattern save/delete/edit/open/export/import, machine save/delete, planner, tab change)
export async function logActivityEvent(params: {
  type: AccessLogType;
  actionTitle: string;
  details?: string;
  severity?: 'info' | 'warning' | 'danger';
  isWarning?: boolean;
  tabName?: string;
  patternId?: string;
  patternTitle?: string;
  updatePresence?: boolean;
}): Promise<void> {
  sessionActionsCount++;
  const sessionId = getSessionId();
  const clientId = getPersistentClientId();
  const device = await hydrateDetailedDeviceInfo();
  const location = cachedLocation || (await fetchLocationInfo());
  const logId = `log-${params.type}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

  const logItem: AccessLogItem = {
    id: logId,
    type: params.type,
    timestamp: new Date().toISOString(),
    sessionId,
    clientId,
    actionTitle: clampStr(params.actionTitle, 160),
    details: clampStr(params.details, 400),
    severity: params.severity,
    isWarning: params.isWarning,
    tabName: clampStr(params.tabName || presenceContext.currentTab, 60),
    patternId: clampStr(params.patternId, 128),
    patternTitle: clampStr(params.patternTitle, 150),
    device,
    location,
  };

  updatePresenceContext({
    ...(params.tabName ? { currentTab: params.tabName } : {}),
    ...(params.patternId ? { currentPatternId: params.patternId } : {}),
    ...(params.patternTitle ? { currentPatternTitle: params.patternTitle } : {}),
    lastAction: `${params.actionTitle}${params.patternTitle ? `: ${params.patternTitle}` : ''}`.slice(0, 200),
  });

  try {
    await setDoc(doc(db, 'access_logs', logId), logItem);
    appendLocalCachedLog(logItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `access_logs/${logId}`);
  }

  if (params.updatePresence !== false) {
    sendPresencePing(true);
  }
}

// Debounced edit logger so rapid canvas drawing/table edits never spam Firestore quota
let editLogTimer: ReturnType<typeof setTimeout> | null = null;
let lastEditLoggedAt = 0;
export function logPatternEditedDebounced(patternId: string, patternTitle: string, details: string): void {
  const now = Date.now();
  if (editLogTimer) clearTimeout(editLogTimer);
  const delay = now - lastEditLoggedAt > 12000 ? 4000 : 12000;
  editLogTimer = setTimeout(() => {
    lastEditLoggedAt = Date.now();
    logActivityEvent({
      type: 'pattern_edited',
      actionTitle: 'Desen Düzenlendi',
      details,
      patternId,
      patternTitle,
    }).catch(() => {});
  }, delay);
}

// Log site entry/visit to Firestore and local cache
export async function logSiteVisit(initialTab?: string, initialPatternTitle?: string): Promise<void> {
  getSessionStartTime();
  const sessionId = getSessionId();
  const clientId = getPersistentClientId();
  const [device, location] = await Promise.all([
    hydrateDetailedDeviceInfo(),
    fetchLocationInfo(),
  ]);
  const logId = `log-visit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  lastVisitLogId = logId;

  const entryUrl =
    typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}`.slice(0, 200)
      : '/';
  const referrer =
    typeof document !== 'undefined' && document.referrer
      ? document.referrer.slice(0, 200)
      : 'Doğrudan Giriş';

  if (initialTab) {
    updatePresenceContext({
      currentTab: initialTab,
      currentPatternTitle: initialPatternTitle,
      lastAction: 'Siteye giriş yaptı',
    });
  }

  const logItem: AccessLogItem = {
    id: logId,
    type: 'visit',
    timestamp: new Date().toISOString(),
    sessionId,
    clientId,
    actionTitle: 'Siteye Giriş Yapıldı',
    tabName: clampStr(initialTab || presenceContext.currentTab, 60),
    patternTitle: clampStr(initialPatternTitle, 150),
    entryUrl,
    referrer,
    details: `${device.deviceModel || device.os} · ${device.browser} · ${location.displayLocation}`,
    device,
    location,
  };

  try {
    await setDoc(doc(db, 'access_logs', logId), logItem);
    appendLocalCachedLog(logItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `access_logs/${logId}`);
  }

  sendPresencePing(true);
}

// Log site exit when tab is closed or navigated away
let hasLoggedExit = false;
export async function logSiteExit(): Promise<void> {
  if (hasLoggedExit) return;
  hasLoggedExit = true;

  const sessionId = getSessionId();
  const clientId = getPersistentClientId();
  const startTime = getSessionStartTime();
  const elapsedSecs = Math.max(1, Math.round((Date.now() - startTime) / 1000));
  const mins = Math.floor(elapsedSecs / 60);
  const secs = elapsedSecs % 60;
  const duration = mins > 0 ? `${mins} dk ${secs} sn` : `${secs} sn`;

  const device = detectDeviceInfo();
  const location = cachedLocation || getQuickFallbackLocation();
  const logId = `log-exit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  const logItem: AccessLogItem = {
    id: logId,
    type: 'exit',
    timestamp: new Date().toISOString(),
    sessionId,
    clientId,
    duration,
    actionTitle: 'Siteden Çıkış Yapıldı',
    tabName: clampStr(presenceContext.currentTab, 60),
    patternTitle: clampStr(presenceContext.currentPatternTitle, 150),
    details: `Oturum süresi: ${duration} · Yapılan işlem: ${sessionActionsCount} · Son sekme: ${presenceContext.currentTab}`,
    device,
    location,
  };

  try {
    if (auth.currentUser) {
      deleteDoc(doc(db, 'active_users', sessionId)).catch(() => {});
    }
    await setDoc(doc(db, 'access_logs', logId), logItem);
    appendLocalCachedLog(logItem);
  } catch {
    // Ignore teardown errors
  }
}

// Log when someone lands on the initial site password gate screen
let lastLoginScreenLogId: string | null = null;
let hasLoggedLoginAbandon = false;

export function resetLoginAbandonGuard(): void {
  hasLoggedLoginAbandon = false;
}

export async function logLoginScreenViewed(): Promise<void> {
  hasLoggedLoginAbandon = false;
  getSessionStartTime();
  const sessionId = getSessionId();
  const clientId = getPersistentClientId();

  updatePresenceContext({
    currentTab: 'Şifre Ekranı (Giriş Bekliyor)',
    lastAction: 'İlk şifre ekranına girdi',
  });
  sendPresencePing(true);

  const [device, location] = await Promise.all([
    hydrateDetailedDeviceInfo(),
    fetchLocationInfo(),
  ]);

  const entryUrl =
    typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}`.slice(0, 200)
      : '/';
  const referrer =
    typeof document !== 'undefined' && document.referrer
      ? document.referrer.slice(0, 200)
      : 'Doğrudan Giriş';

  const logId = `log-gate-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  lastLoginScreenLogId = logId;

  const logItem: AccessLogItem = {
    id: logId,
    type: 'login_screen_viewed',
    timestamp: new Date().toISOString(),
    sessionId,
    clientId,
    severity: 'info',
    isWarning: false,
    actionTitle: 'Şifre Ekranına Girildi',
    tabName: 'Şifre Ekranı',
    entryUrl,
    referrer,
    details: `İlk şifre ekranı açıldı · ${device.deviceModel || device.os} · ${device.browser} · ${location.displayLocation}`,
    device,
    location,
  };

  try {
    await setDoc(doc(db, 'access_logs', logId), logItem);
    appendLocalCachedLog(logItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `access_logs/${logId}`);
  }

  sendPresencePing(true);
}

// Log WARNING when someone leaves the password screen without logging in (or after failed attempts)
export function logLoginScreenAbandoned(params: {
  failedAttempts: number;
  enteredAtMs: number;
}): void {
  if (hasLoggedLoginAbandon) return;
  hasLoggedLoginAbandon = true;

  const sessionId = getSessionId();
  const clientId = getPersistentClientId();
  const elapsedSecs = Math.max(1, Math.round((Date.now() - params.enteredAtMs) / 1000));
  const mins = Math.floor(elapsedSecs / 60);
  const secs = elapsedSecs % 60;
  const duration = mins > 0 ? `${mins} dk ${secs} sn` : `${secs} sn`;

  const device = detectDeviceInfo();
  const location = cachedLocation || getQuickFallbackLocation();
  const logId = `log-abandon-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  const hadFailures = params.failedAttempts > 0;
  const logItem: AccessLogItem = {
    id: logId,
    type: 'login_abandoned',
    timestamp: new Date().toISOString(),
    sessionId,
    clientId,
    duration,
    severity: hadFailures ? 'danger' : 'warning',
    isWarning: true,
    actionTitle: hadFailures
      ? 'UYARI: Giriş Yapamadan Çıktı'
      : 'UYARI: Şifre Girmeden Çıktı',
    tabName: 'Şifre Ekranı',
    details: hadFailures
      ? `UYARI: ${params.failedAttempts} kez hatalı şifre denedi ve giriş yapamadan sayfadan ayrıldı · Bekleme: ${duration}`
      : `UYARI: Şifre ekranını açtı ancak şifre girmeden sayfadan ayrıldı · Bekleme: ${duration}`,
    device,
    location,
  };

  try {
    if (auth.currentUser) {
      deleteDoc(doc(db, 'active_users', sessionId)).catch(() => {});
    }
    setDoc(doc(db, 'access_logs', logId), logItem).catch(() => {});
    appendLocalCachedLog(logItem);
    if (lastLoginScreenLogId) {
      setDoc(
        doc(db, 'access_logs', lastLoginScreenLogId),
        { isWarning: true, severity: hadFailures ? 'danger' : 'warning' },
        { merge: true }
      ).catch(() => {});
    }
  } catch {
    // Ignore teardown errors
  }
}

/**
 * INSTANT pattern share link creation (0ms delay).
 */
export function createSharedPatternLink(pattern: PatternData): { url: string; stoken: string } {
  const stoken = `st-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
  const baseUrl = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
  const url = `${baseUrl}?patId=${encodeURIComponent(pattern.id)}&stoken=${encodeURIComponent(stoken)}`;

  (async () => {
    try {
      const device = detectDeviceInfo();
      const location = await fetchLocationInfo();
      const sessionId = getSessionId();
      const clientId = getPersistentClientId();

      const linkMeta: SharedLinkMeta = {
        stoken,
        patternId: pattern.id,
        patternTitle: pattern.title,
        createdAt: new Date().toISOString(),
        createdLocation: location,
        createdDevice: device,
      };

      await setDoc(doc(db, 'shared_links', stoken), linkMeta);

      const logId = `log-share-${stoken}`;
      const logItem: AccessLogItem = {
        id: logId,
        type: 'share_created',
        timestamp: new Date().toISOString(),
        actionTitle: 'Paylaşım Linki Oluşturuldu',
        details: `Desen linki oluşturuldu (${pattern.title})`,
        patternId: pattern.id,
        patternTitle: pattern.title,
        shareToken: stoken,
        sessionId,
        clientId,
        device,
        location,
      };

      updatePresenceContext({
        currentPatternId: pattern.id,
        currentPatternTitle: pattern.title,
        lastAction: `Paylaşım linki oluşturdu: ${pattern.title}`,
      });

      await setDoc(doc(db, 'access_logs', logId), logItem);
      appendLocalCachedLog(logItem);
      sendPresencePing(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shared_links/${stoken}`);
    }
  })();

  return { url, stoken };
}

// Track when someone opens a shared pattern link
export async function trackSharedLinkOpened(
  stoken: string,
  patternId: string,
  patternTitle?: string
): Promise<SharedLinkMeta | null> {
  const device = detectDeviceInfo();
  const location = await fetchLocationInfo();
  const sessionId = getSessionId();
  const clientId = getPersistentClientId();

  let shareMeta: SharedLinkMeta | null = null;
  try {
    const snap = await getDoc(doc(db, 'shared_links', stoken));
    if (snap.exists()) {
      shareMeta = snap.data() as SharedLinkMeta;
    }
  } catch (e) {
    handleFirestoreError(e, OperationType.GET, `shared_links/${stoken}`);
  }

  const resolvedTitle = shareMeta?.patternTitle || patternTitle || 'Paylaşılan Desen';
  const logId = `log-open-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const logItem: AccessLogItem = {
    id: logId,
    type: 'share_opened',
    timestamp: new Date().toISOString(),
    actionTitle: 'Paylaşılan Link Açıldı',
    details: shareMeta
      ? `${shareMeta.createdLocation.displayLocation} konumundan paylaşılan "${resolvedTitle}" açıldı`
      : `"${resolvedTitle}" paylaşım linki açıldı`,
    patternId,
    patternTitle: resolvedTitle,
    shareToken: stoken,
    sessionId,
    clientId,
    device,
    location,
    shareOrigin: shareMeta
      ? {
          location: shareMeta.createdLocation.displayLocation,
          device: `${shareMeta.createdDevice.deviceModel || shareMeta.createdDevice.os} / ${shareMeta.createdDevice.browser} (${shareMeta.createdDevice.isMobile ? 'Mobil' : 'Masaüstü'})`,
          timestamp: shareMeta.createdAt,
          ip: shareMeta.createdLocation.ip,
        }
      : undefined,
  };

  updatePresenceContext({
    currentPatternId: patternId,
    currentPatternTitle: resolvedTitle,
    lastAction: `Paylaşılan linki açtı: ${resolvedTitle}`,
  });

  try {
    await setDoc(doc(db, 'access_logs', logId), logItem);
    appendLocalCachedLog(logItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `access_logs/${logId}`);
  }

  sendPresencePing(true);
  return shareMeta;
}

// Subscribe to access logs across ALL devices in real time (ordered newest first, bounded for quota efficiency)
export function subscribeToAccessLogs(
  onUpdate: (logs: AccessLogItem[]) => void,
  maxDocs = 500,
  onSyncError?: (msg: string) => void
): () => void {
  const path = 'access_logs';
  const q = query(
    collection(db, 'access_logs'),
    orderBy('timestamp', 'desc'),
    limit(Math.max(50, Math.min(2000, maxDocs)))
  );
  const unsub = onSnapshot(
    q,
    (snap) => {
      const logs: AccessLogItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as AccessLogItem;
        if (data) {
          logs.push({ ...data, id: data.id || d.id });
        }
      });
      logs.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
      saveCachedAccessLogs(logs);
      onUpdate(logs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
      if (onSyncError) {
        onSyncError(error instanceof Error ? error.message : 'Veri tabanı bağlantısı sağlanamadı');
      }
    }
  );
  return unsub;
}

// Subscribe to ALL active user docs across ALL devices (filtering by ACTIVE_ONLINE_WINDOW_MS happens live in UI + here)
export function subscribeToActiveUsers(
  onUpdate: (users: ActiveUser[]) => void,
  onSyncError?: (msg: string) => void
): () => void {
  const q = query(collection(db, 'active_users'), limit(150));
  const unsub = onSnapshot(
    q,
    (snap) => {
      const allUsers: ActiveUser[] = [];
      snap.forEach((docSnap) => {
        const u = docSnap.data() as ActiveUser;
        if (u && u.lastActiveAt) {
          allUsers.push({ ...u, sessionId: u.sessionId || docSnap.id });
        }
      });
      allUsers.sort(
        (a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime()
      );
      onUpdate(allUsers);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'active_users');
      if (onSyncError) {
        onSyncError(error instanceof Error ? error.message : 'Canlı kullanıcı listesi alınamadı');
      }
    }
  );
  return unsub;
}

export async function deleteAccessLog(logId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'access_logs', logId));
    const cached = getCachedAccessLogs();
    saveCachedAccessLogs(cached.filter((l) => l.id !== logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `access_logs/${logId}`);
  }
}

export async function removeCurrentPresenceDoc(): Promise<void> {
  if (typeof sessionStorage === 'undefined') return;
  if (!auth.currentUser) return;
  const sid = sessionStorage.getItem('warpknitt_session_id');
  if (!sid) return;
  try {
    await deleteDoc(doc(db, 'active_users', sid));
  } catch {
    // Ignore cleanup errors
  }
}

