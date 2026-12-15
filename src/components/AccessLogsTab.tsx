import React, { useState, useEffect, useMemo } from 'react';
import {
  AccessLogItem,
  AccessLogType,
  ActiveUser,
  ACTIVE_ONLINE_WINDOW_MS,
  subscribeToAccessLogs,
  subscribeToActiveUsers,
  deleteAccessLog,
  getSessionId,
  getPersistentClientId,
  getCachedAccessLogs,
} from '../services/loggingService';
import {
  ShieldAlert,
  Lock,
  Unlock,
  Search,
  Monitor,
  Smartphone,
  Tablet,
  MapPin,
  Share2,
  ExternalLink,
  Trash2,
  Check,
  Clock,
  Radio,
  LogOut,
  LogIn,
  Globe,
  Users,
  Activity,
  Save,
  FolderOpen,
  Edit3,
  Download,
  Upload,
  Cpu,
  Compass,
  Filter,
  X,
  Wifi,
  AlertTriangle,
  History,
  FileSpreadsheet,
} from 'lucide-react';

interface AccessLogsTabProps {
  onSelectPatternById?: (patternId: string) => void;
  onForceLogoutAll?: () => Promise<void>;
}

type LogsSubTab = 'events' | 'people' | 'ips';
type EventCategoryFilter =
  | 'all'
  | 'warnings'
  | 'entry_exit'
  | 'patterns'
  | 'machine'
  | 'shares'
  | 'navigation';

function isWarningLog(log: AccessLogItem): boolean {
  return Boolean(
    log.isWarning ||
      log.severity === 'warning' ||
      log.severity === 'danger' ||
      log.type === 'login_failed' ||
      log.type === 'login_abandoned'
  );
}

// SHA-256 digest of the access passcode (avoids storing literal plaintext secret in source)
const PASSCODE_SHA256 =
  '0e06a93f7888d926e3f96ca2d5607e220ed183f20b5332e885a0bfae947d2241';

// Pure-JS SHA-256 fallback for non-HTTPS LAN browsers where crypto.subtle is unavailable
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let msg = ascii + '\x80';
  while ((msg.length % 64) - 56) msg += '\x00';
  for (let i = 0; i < msg.length; i++) {
    const j = msg.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function computeSha256Hex(input: string): Promise<string> {
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const bytes = new TextEncoder().encode(input);
      const buf = await window.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below
  }
  return sha256Fallback(input);
}

function getSafeMapsUrl(lat?: number, lon?: number): string | null {
  if (
    typeof lat !== 'number' ||
    typeof lon !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  return `https://www.google.com/maps?q=${lat.toFixed(5)},${lon.toFixed(5)}`;
}

function getPersonKey(item: {
  clientId?: string;
  sessionId?: string;
  location?: { ip?: string };
  device?: { os?: string; browser?: string; deviceModel?: string };
}): string {
  if (item.clientId && item.clientId !== 'usr_unknown') {
    return item.clientId;
  }
  const ip = item.location?.ip && item.location.ip !== 'Alınıyor...' && item.location.ip !== 'İnternet İstemcisi'
    ? item.location.ip
    : 'ip_yok';
  const os = item.device?.os || 'os_yok';
  const browser = (item.device?.browser || 'br_yok').split(' ')[0];
  return `legacy_${ip}_${os}_${browser}`;
}

function formatDateTimeTR(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatRelativeTimeTR(iso: string | undefined, nowMs: number): string {
  if (!iso) return '-';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '-';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 12) return 'Şimdi aktif';
  if (diffSec < 60) return `${diffSec}sn önce`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} sa önce`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} gün önce`;
}

function formatElapsedTR(startIso: string | undefined, nowMs: number): string {
  if (!startIso) return '';
  const ts = new Date(startIso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(1, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return `${diffSec}sn'dir sitede`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} dk'dır sitede`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs} sa ${remMins} dk'dır sitede`;
}

function renderDeviceIcon(device?: { isMobile?: boolean; deviceType?: string }, className = 'w-3.5 h-3.5') {
  if (device?.deviceType === 'Tablet') {
    return <Tablet className={`${className} text-cyan-400 shrink-0`} />;
  }
  if (device?.isMobile || device?.deviceType === 'Telefon') {
    return <Smartphone className={`${className} text-purple-400 shrink-0`} />;
  }
  return <Monitor className={`${className} text-blue-400 shrink-0`} />;
}

interface LogTypeMeta {
  label: string;
  category: Exclude<EventCategoryFilter, 'all'>;
  badgeClass: string;
  icon: React.ReactNode;
}

function getLogTypeMeta(type: AccessLogType | string): LogTypeMeta {
  switch (type) {
    case 'visit':
      return {
        label: 'Siteye Giriş',
        category: 'entry_exit',
        badgeClass: 'bg-emerald-950 text-emerald-300 border-emerald-800',
        icon: <LogIn className="w-3 h-3" />,
      };
    case 'exit':
      return {
        label: 'Siteden Çıkış',
        category: 'entry_exit',
        badgeClass: 'bg-rose-950 text-rose-300 border-rose-800',
        icon: <LogOut className="w-3 h-3" />,
      };
    case 'login_screen_viewed':
      return {
        label: 'Şifre Ekranına Girildi',
        category: 'entry_exit',
        badgeClass: 'bg-sky-950 text-sky-200 border-sky-700',
        icon: <Lock className="w-3 h-3" />,
      };
    case 'login_abandoned':
      return {
        label: 'UYARI: Giriş Yapmadan Çıktı',
        category: 'entry_exit',
        badgeClass: 'bg-amber-950 text-amber-200 border-amber-600',
        icon: <AlertTriangle className="w-3 h-3" />,
      };
    case 'login_success':
      return {
        label: 'Şifreli Giriş Başarılı',
        category: 'entry_exit',
        badgeClass: 'bg-emerald-950 text-emerald-200 border-emerald-700',
        icon: <Unlock className="w-3 h-3" />,
      };
    case 'login_failed':
      return {
        label: 'UYARI: Hatalı Şifre Denemesi',
        category: 'entry_exit',
        badgeClass: 'bg-red-950 text-red-200 border-red-600',
        icon: <ShieldAlert className="w-3 h-3" />,
      };
    case 'manual_logout':
      return {
        label: 'Oturum Kapatıldı',
        category: 'entry_exit',
        badgeClass: 'bg-amber-950 text-amber-200 border-amber-700',
        icon: <Lock className="w-3 h-3" />,
      };
    case 'forced_logout':
      return {
        label: 'Herkes Siteden Çıkarıldı',
        category: 'entry_exit',
        badgeClass: 'bg-rose-950 text-rose-200 border-rose-700',
        icon: <ShieldAlert className="w-3 h-3" />,
      };
    case 'pattern_saved':
      return {
        label: 'Desen Kaydedildi',
        category: 'patterns',
        badgeClass: 'bg-blue-950 text-blue-300 border-blue-800',
        icon: <Save className="w-3 h-3" />,
      };
    case 'pattern_deleted':
      return {
        label: 'Desen Silindi',
        category: 'patterns',
        badgeClass: 'bg-red-950 text-red-300 border-red-800',
        icon: <Trash2 className="w-3 h-3" />,
      };
    case 'pattern_opened':
      return {
        label: 'Desen Açıldı',
        category: 'patterns',
        badgeClass: 'bg-sky-950 text-sky-300 border-sky-800',
        icon: <FolderOpen className="w-3 h-3" />,
      };
    case 'pattern_edited':
      return {
        label: 'Desen Düzenlendi',
        category: 'patterns',
        badgeClass: 'bg-indigo-950 text-indigo-300 border-indigo-800',
        icon: <Edit3 className="w-3 h-3" />,
      };
    case 'pattern_exported':
      return {
        label: 'Dışa Aktarıldı',
        category: 'patterns',
        badgeClass: 'bg-teal-950 text-teal-300 border-teal-800',
        icon: <Download className="w-3 h-3" />,
      };
    case 'pattern_imported':
      return {
        label: 'İçe Aktarıldı',
        category: 'patterns',
        badgeClass: 'bg-cyan-950 text-cyan-300 border-cyan-800',
        icon: <Upload className="w-3 h-3" />,
      };
    case 'machine_saved':
      return {
        label: 'Makine Kaydedildi',
        category: 'machine',
        badgeClass: 'bg-amber-950 text-amber-300 border-amber-800',
        icon: <Cpu className="w-3 h-3" />,
      };
    case 'machine_deleted':
      return {
        label: 'Makine Silindi',
        category: 'machine',
        badgeClass: 'bg-orange-950 text-orange-300 border-orange-800',
        icon: <Trash2 className="w-3 h-3" />,
      };
    case 'planner_applied':
      return {
        label: 'Taar Planı Uygulandı',
        category: 'machine',
        badgeClass: 'bg-yellow-950 text-yellow-300 border-yellow-800',
        icon: <Activity className="w-3 h-3" />,
      };
    case 'share_created':
      return {
        label: 'Link Paylaşıldı',
        category: 'shares',
        badgeClass: 'bg-purple-950 text-purple-300 border-purple-800',
        icon: <Share2 className="w-3 h-3" />,
      };
    case 'share_opened':
      return {
        label: 'Paylaşılan Link Açıldı',
        category: 'shares',
        badgeClass: 'bg-fuchsia-950 text-fuchsia-300 border-fuchsia-800',
        icon: <ExternalLink className="w-3 h-3" />,
      };
    case 'tab_changed':
      return {
        label: 'Sekme Gezintisi',
        category: 'navigation',
        badgeClass: 'bg-slate-900 text-slate-300 border-slate-700',
        icon: <Compass className="w-3 h-3" />,
      };
    default:
      return {
        label: String(type || 'İşlem'),
        category: 'navigation',
        badgeClass: 'bg-slate-900 text-slate-300 border-slate-700',
        icon: <Activity className="w-3 h-3" />,
      };
  }
}

function csvSafeCell(val: string | number | undefined | null): string {
  const raw = val === undefined || val === null ? '' : String(val);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

interface PersonSummary {
  personKey: string;
  clientId?: string;
  isMe: boolean;
  isOnline: boolean;
  onlineUser?: ActiveUser;
  deviceModel: string;
  deviceBrand?: string;
  hardware?: string;
  deviceType: string;
  isMobile: boolean;
  os: string;
  browser: string;
  screen?: string;
  language?: string;
  timezone?: string;
  ips: string[];
  locations: string[];
  orgs: string[];
  coords?: { lat: number; lon: number };
  firstSeen: string;
  lastSeen: string;
  visitCount: number;
  exitCount: number;
  totalActions: number;
  savedCount: number;
  deletedCount: number;
  openedCount: number;
  editedCount: number;
  machineCount: number;
  shareCount: number;
  warningCount: number;
  recentPatterns: Array<{ id?: string; title: string }>;
}

interface IpSummary {
  ip: string;
  displayLocation: string;
  city: string;
  country: string;
  org?: string;
  coords?: { lat: number; lon: number };
  deviceKeys: Set<string>;
  devicesLabel: string[];
  visitCount: number;
  totalActions: number;
  isOnline: boolean;
  firstSeen: string;
  lastSeen: string;
}

export const AccessLogsTab: React.FC<AccessLogsTabProps> = ({
  onSelectPatternById,
  onForceLogoutAll,
}) => {
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    if (
      typeof localStorage !== 'undefined' &&
      localStorage.getItem('warpknitt_logs_unlocked') === 'true'
    ) {
      return true;
    }
    if (
      typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem('warpknitt_logs_unlocked') === 'true'
    ) {
      return true;
    }
    return false;
  });

  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState(false);

  const [logs, setLogs] = useState<AccessLogItem[]>(() => getCachedAccessLogs());
  const [allActiveDocs, setAllActiveDocs] = useState<ActiveUser[]>([]);
  const [logLimit, setLogLimit] = useState<number>(500);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [activeSubTab, setActiveSubTab] = useState<LogsSubTab>('events');
  const [categoryFilter, setCategoryFilter] = useState<EventCategoryFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterPersonKey, setFilterPersonKey] = useState<string | null>(null);
  const [filterPersonLabel, setFilterPersonLabel] = useState<string | null>(null);
  const [filterIp, setFilterIp] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmKickAll, setConfirmKickAll] = useState(false);
  const [isKickingAll, setIsKickingAll] = useState(false);

  const currentSessionId = typeof sessionStorage !== 'undefined' ? getSessionId() : '';
  const currentClientId = typeof localStorage !== 'undefined' ? getPersistentClientId() : '';

  // Refresh relative timestamps & live online threshold every 10s
  useEffect(() => {
    if (!isUnlocked) return;
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 10000);
    return () => window.clearInterval(timer);
  }, [isUnlocked]);

  useEffect(() => {
    if (!isUnlocked) return;
    setSyncError(null);
    const unsubLogs = subscribeToAccessLogs(
      (fetchedLogs) => {
        setSyncError(null);
        setLogs(fetchedLogs);
      },
      logLimit,
      (errMsg) => setSyncError(errMsg)
    );
    const unsubActive = subscribeToActiveUsers(
      (users) => {
        setAllActiveDocs(users);
      },
      (errMsg) => setSyncError(errMsg)
    );
    return () => {
      unsubLogs();
      unsubActive();
    };
  }, [isUnlocked, logLimit]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const digest = await computeSha256Hex(passwordInput.trim());
    if (digest === PASSCODE_SHA256) {
      setIsUnlocked(true);
      setAuthError(false);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('warpknitt_logs_unlocked', 'true');
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('warpknitt_logs_unlocked', 'true');
      }
    } else {
      setAuthError(true);
      setPasswordInput('');
    }
  };

  const handleLockOut = () => {
    setIsUnlocked(false);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('warpknitt_logs_unlocked');
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('warpknitt_logs_unlocked');
    }
  };

  const handleDeleteLog = (id: string) => {
    deleteAccessLog(id).then(() => {
      setLogs((prev) => prev.filter((l) => l.id !== id));
      setToastMsg('Log kaydı silindi.');
      setTimeout(() => setToastMsg(null), 2000);
    });
  };

  // Live online devices across ALL platforms (within 120s heartbeat window)
  const onlineUsers = useMemo(() => {
    return allActiveDocs.filter((u) => {
      const t = new Date(u.lastActiveAt).getTime();
      return !Number.isNaN(t) && nowTick - t <= ACTIVE_ONLINE_WINDOW_MS;
    });
  }, [allActiveDocs, nowTick]);

  // Unique People & Devices aggregation across ALL history + live docs
  const peopleSummaries = useMemo<PersonSummary[]>(() => {
    const map = new Map<string, PersonSummary>();

    const ensurePerson = (item: {
      clientId?: string;
      sessionId?: string;
      timestamp: string;
      device?: AccessLogItem['device'];
      location?: AccessLogItem['location'];
    }): PersonSummary => {
      const key = getPersonKey(item);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          personKey: key,
          clientId: item.clientId,
          isMe:
            (Boolean(currentClientId) && item.clientId === currentClientId) ||
            (Boolean(currentSessionId) && item.sessionId === currentSessionId),
          isOnline: false,
          deviceModel:
            item.device?.deviceModel ||
            (item.device?.isMobile ? 'Mobil Cihaz' : 'Masaüstü Cihaz'),
          deviceBrand: item.device?.deviceBrand,
          hardware: item.device?.hardware,
          deviceType:
            item.device?.deviceType || (item.device?.isMobile ? 'Telefon' : 'Masaüstü'),
          isMobile: Boolean(item.device?.isMobile),
          os: item.device?.os || 'Bilinmiyor',
          browser: item.device?.browser || 'Bilinmiyor',
          screen: item.device?.screen,
          language: item.device?.language,
          timezone: item.device?.timezone,
          ips: [],
          locations: [],
          orgs: [],
          firstSeen: item.timestamp,
          lastSeen: item.timestamp,
          visitCount: 0,
          exitCount: 0,
          totalActions: 0,
          savedCount: 0,
          deletedCount: 0,
          openedCount: 0,
          editedCount: 0,
          machineCount: 0,
          shareCount: 0,
          warningCount: 0,
          recentPatterns: [],
        };
        map.set(key, entry);
      }

      if (
        (Boolean(currentClientId) && item.clientId === currentClientId) ||
        (Boolean(currentSessionId) && item.sessionId === currentSessionId)
      ) {
        entry.isMe = true;
      }

      if (
        item.device?.deviceModel &&
        (entry.deviceModel === 'Mobil Cihaz' ||
          entry.deviceModel === 'Android Telefon' ||
          item.device.deviceModel.length > entry.deviceModel.length)
      ) {
        entry.deviceModel = item.device.deviceModel;
      }
      if (!entry.deviceBrand && item.device?.deviceBrand) {
        entry.deviceBrand = item.device.deviceBrand;
      }
      if (!entry.hardware && item.device?.hardware) {
        entry.hardware = item.device.hardware;
      }
      if (!entry.screen && item.device?.screen) entry.screen = item.device.screen;
      if (!entry.language && item.device?.language) entry.language = item.device.language;
      if (!entry.timezone && item.device?.timezone) entry.timezone = item.device.timezone;

      const ip = item.location?.ip;
      if (ip && ip !== 'Alınıyor...' && ip !== 'İnternet İstemcisi' && !entry.ips.includes(ip)) {
        entry.ips.push(ip);
      }
      const loc = item.location?.displayLocation;
      if (loc && !entry.locations.includes(loc)) {
        entry.locations.push(loc);
      }
      const org = item.location?.org;
      if (org && !entry.orgs.includes(org)) {
        entry.orgs.push(org);
      }
      if (
        !entry.coords &&
        typeof item.location?.latitude === 'number' &&
        typeof item.location?.longitude === 'number'
      ) {
        entry.coords = { lat: item.location.latitude, lon: item.location.longitude };
      }

      const ts = new Date(item.timestamp).getTime();
      if (!Number.isNaN(ts)) {
        if (ts < new Date(entry.firstSeen).getTime()) entry.firstSeen = item.timestamp;
        if (ts > new Date(entry.lastSeen).getTime()) entry.lastSeen = item.timestamp;
      }
      return entry;
    };

    // Include live & historical active_users docs first
    for (const u of allActiveDocs) {
      const entry = ensurePerson({
        clientId: u.clientId,
        sessionId: u.sessionId,
        timestamp: u.lastActiveAt,
        device: u.device,
        location: u.location,
      });
      const isLive = nowTick - new Date(u.lastActiveAt).getTime() <= ACTIVE_ONLINE_WINDOW_MS;
      if (isLive) {
        entry.isOnline = true;
        if (
          !entry.onlineUser ||
          new Date(u.lastActiveAt).getTime() > new Date(entry.onlineUser.lastActiveAt).getTime()
        ) {
          entry.onlineUser = u;
        }
      }
    }

    // Aggregate every log event
    for (const log of logs) {
      const entry = ensurePerson({
        clientId: log.clientId,
        sessionId: log.sessionId,
        timestamp: log.timestamp,
        device: log.device,
        location: log.location,
      });
      entry.totalActions++;
      if (isWarningLog(log)) {
        entry.warningCount++;
      }
      if (log.type === 'visit' || log.type === 'login_screen_viewed') entry.visitCount++;
      else if (log.type === 'exit' || log.type === 'login_abandoned') entry.exitCount++;
      else if (log.type === 'pattern_saved') entry.savedCount++;
      else if (log.type === 'pattern_deleted') entry.deletedCount++;
      else if (log.type === 'pattern_opened') entry.openedCount++;
      else if (log.type === 'pattern_edited') entry.editedCount++;
      else if (
        log.type === 'machine_saved' ||
        log.type === 'machine_deleted' ||
        log.type === 'planner_applied'
      ) {
        entry.machineCount++;
      } else if (log.type === 'share_created' || log.type === 'share_opened') {
        entry.shareCount++;
      }

      if (
        log.patternTitle &&
        entry.recentPatterns.length < 5 &&
        !entry.recentPatterns.some((p) => p.title === log.patternTitle)
      ) {
        entry.recentPatterns.push({ id: log.patternId, title: log.patternTitle });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime();
    });
  }, [allActiveDocs, logs, currentClientId, currentSessionId, nowTick]);

  // Unique IP & Location aggregation
  const ipSummaries = useMemo<IpSummary[]>(() => {
    const map = new Map<string, IpSummary>();

    const touchIp = (item: {
      clientId?: string;
      sessionId?: string;
      timestamp: string;
      type?: AccessLogType;
      isOnline?: boolean;
      device?: AccessLogItem['device'];
      location?: AccessLogItem['location'];
    }) => {
      const ip = item.location?.ip?.trim() || 'Bilinmiyor';
      let entry = map.get(ip);
      if (!entry) {
        entry = {
          ip,
          displayLocation: item.location?.displayLocation || 'Bilinmiyor',
          city: item.location?.city || '',
          country: item.location?.country || '',
          org: item.location?.org,
          coords:
            typeof item.location?.latitude === 'number' &&
            typeof item.location?.longitude === 'number'
              ? { lat: item.location.latitude, lon: item.location.longitude }
              : undefined,
          deviceKeys: new Set<string>(),
          devicesLabel: [],
          visitCount: 0,
          totalActions: 0,
          isOnline: Boolean(item.isOnline),
          firstSeen: item.timestamp,
          lastSeen: item.timestamp,
        };
        map.set(ip, entry);
      }

      if (item.isOnline) entry.isOnline = true;
      if (item.location?.org && !entry.org) entry.org = item.location.org;
      if (
        item.location?.displayLocation &&
        (entry.displayLocation === 'Bilinmiyor' ||
          entry.displayLocation.includes('(Saat Dilimi)'))
      ) {
        entry.displayLocation = item.location.displayLocation;
      }
      if (
        !entry.coords &&
        typeof item.location?.latitude === 'number' &&
        typeof item.location?.longitude === 'number'
      ) {
        entry.coords = { lat: item.location.latitude, lon: item.location.longitude };
      }

      const pk = getPersonKey(item);
      if (!entry.deviceKeys.has(pk)) {
        entry.deviceKeys.add(pk);
        const label = `${item.device?.deviceModel || item.device?.os || 'Cihaz'} (${item.device?.browser || 'Tarayıcı'})`;
        if (!entry.devicesLabel.includes(label)) {
          entry.devicesLabel.push(label);
        }
      }

      if (item.type) {
        entry.totalActions++;
        if (item.type === 'visit') entry.visitCount++;
      }

      const ts = new Date(item.timestamp).getTime();
      if (!Number.isNaN(ts)) {
        if (ts < new Date(entry.firstSeen).getTime()) entry.firstSeen = item.timestamp;
        if (ts > new Date(entry.lastSeen).getTime()) entry.lastSeen = item.timestamp;
      }
    };

    for (const u of onlineUsers) {
      touchIp({
        clientId: u.clientId,
        sessionId: u.sessionId,
        timestamp: u.lastActiveAt,
        isOnline: true,
        device: u.device,
        location: u.location,
      });
    }
    for (const log of logs) {
      touchIp({
        clientId: log.clientId,
        sessionId: log.sessionId,
        timestamp: log.timestamp,
        type: log.type,
        device: log.device,
        location: log.location,
      });
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime();
    });
  }, [onlineUsers, logs]);

  // Filtered event logs
  const filteredLogs = useMemo(() => {
    const searchLower = searchTerm.trim().toLowerCase();
    return logs.filter((log) => {
      if (filterPersonKey && getPersonKey(log) !== filterPersonKey) {
        return false;
      }
      if (filterIp && (log.location?.ip || 'Bilinmiyor') !== filterIp) {
        return false;
      }
      if (categoryFilter === 'warnings') {
        if (!isWarningLog(log)) return false;
      } else if (categoryFilter !== 'all') {
        const meta = getLogTypeMeta(log.type);
        if (meta.category !== categoryFilter) return false;
      }
      if (!searchLower) return true;

      const haystack = [
        log.actionTitle,
        log.details,
        log.tabName,
        log.patternTitle,
        log.duration,
        log.sessionId,
        log.clientId,
        log.entryUrl,
        log.referrer,
        log.location?.displayLocation,
        log.location?.ip,
        log.location?.org,
        log.location?.city,
        log.location?.country,
        log.device?.deviceBrand,
        log.device?.deviceModel,
        log.device?.hardware,
        log.device?.architecture,
        log.device?.deviceType,
        log.device?.os,
        log.device?.browser,
        log.shareOrigin?.location,
        log.shareOrigin?.ip,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(searchLower);
    });
  }, [logs, filterPersonKey, filterIp, categoryFilter, searchTerm]);

  const filteredPeople = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return peopleSummaries;
    return peopleSummaries.filter((p) => {
      const txt = [
        p.deviceBrand,
        p.deviceModel,
        p.hardware,
        p.deviceType,
        p.os,
        p.browser,
        p.clientId,
        ...p.ips,
        ...p.locations,
        ...p.orgs,
        ...p.recentPatterns.map((rp) => rp.title),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return txt.includes(q);
    });
  }, [peopleSummaries, searchTerm]);

  const filteredIps = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return ipSummaries;
    return ipSummaries.filter((item) => {
      const txt = [
        item.ip,
        item.displayLocation,
        item.org,
        ...item.devicesLabel,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return txt.includes(q);
    });
  }, [ipSummaries, searchTerm]);

  const stats = useMemo(() => {
    let visits = 0;
    let exits = 0;
    let patternOps = 0;
    let warnings = 0;
    for (const l of logs) {
      if (isWarningLog(l)) warnings++;
      if (l.type === 'visit' || l.type === 'login_screen_viewed') visits++;
      else if (l.type === 'exit' || l.type === 'login_abandoned') exits++;
      else if (
        l.type === 'pattern_saved' ||
        l.type === 'pattern_deleted' ||
        l.type === 'pattern_opened' ||
        l.type === 'pattern_edited' ||
        l.type === 'pattern_exported' ||
        l.type === 'pattern_imported'
      ) {
        patternOps++;
      }
    }
    return { visits, exits, patternOps, warnings };
  }, [logs]);

  const handleExportCsv = () => {
    const headers = [
      'Tarih/Saat',
      'İşlem Türü',
      'Başlık',
      'Detay',
      'Sekme',
      'Desen',
      'IP Adresi',
      'Konum',
      'ISP / Sağlayıcı',
      'Koordinat',
      'Marka',
      'Cihaz Modeli',
      'Donanım / GPU',
      'Cihaz Türü',
      'İşletim Sistemi',
      'Tarayıcı',
      'Ekran',
      'Dil',
      'Saat Dilimi',
      'Süre',
      'Kişi ID',
      'Oturum ID',
    ];
    const lines = [headers.map(csvSafeCell).join(',')];
    for (const log of filteredLogs) {
      const meta = getLogTypeMeta(log.type);
      const coords =
        typeof log.location?.latitude === 'number' &&
        typeof log.location?.longitude === 'number'
          ? `${log.location.latitude.toFixed(4)}, ${log.location.longitude.toFixed(4)}`
          : '';
      lines.push(
        [
          formatDateTimeTR(log.timestamp),
          meta.label,
          log.actionTitle || meta.label,
          log.details || '',
          log.tabName || '',
          log.patternTitle || '',
          log.location?.ip || '',
          log.location?.displayLocation || '',
          log.location?.org || '',
          coords,
          log.device?.deviceBrand || '',
          log.device?.deviceModel || '',
          log.device?.hardware || '',
          log.device?.deviceType || (log.device?.isMobile ? 'Telefon' : 'Masaüstü'),
          log.device?.os || '',
          log.device?.browser || '',
          log.device?.screen || '',
          log.device?.language || '',
          log.device?.timezone || '',
          log.duration || '',
          log.clientId || '',
          log.sessionId || '',
        ]
          .map(csvSafeCell)
          .join(',')
      );
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `warpknitt_detayli_loglar_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setToastMsg(`${filteredLogs.length} kayıt CSV olarak indirildi.`);
    setTimeout(() => setToastMsg(null), 2500);
  };

  const applyPersonFilter = (personKey: string, label: string) => {
    setFilterIp(null);
    setFilterPersonKey(personKey);
    setFilterPersonLabel(label);
    setActiveSubTab('events');
  };

  const applyIpFilter = (ip: string) => {
    setFilterPersonKey(null);
    setFilterPersonLabel(null);
    setFilterIp(ip);
    setActiveSubTab('events');
  };

  if (!isUnlocked) {
    return (
      <div className="w-full max-w-md mx-auto px-4 py-12">
        <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-6 shadow-2xl space-y-4 text-center">
          <div className="w-12 h-12 bg-[#3D5A80]/40 border border-[#98C1D9]/40 rounded-full flex items-center justify-center mx-auto text-[#E0FBFC]">
            <Lock className="w-6 h-6" />
          </div>

          <div>
            <h2 className="text-base font-bold text-[#F1F5F9] tracking-tight">
              Canlı İzleme &amp; Sistem Logları
            </h2>
            <p className="text-xs text-[#A7B7CC] mt-1">
              Tüm cihazları, canlı kullanıcıları ve geçmiş hareketleri görmek için şifreyi girin.
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-3 pt-2">
            <div>
              <input
                type="password"
                inputMode="numeric"
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  if (authError) setAuthError(false);
                }}
                placeholder="6 haneli şifre"
                className={`w-full bg-[#151B26] border rounded-lg px-3 py-2.5 text-center text-sm font-mono font-bold text-[#F1F5F9] placeholder:text-[#7C90AA] focus:outline-none transition-colors ${
                  authError
                    ? 'border-rose-500 focus:border-rose-500'
                    : 'border-[#324056] focus:border-[#98C1D9]'
                }`}
                autoFocus
              />
              {authError && (
                <p className="text-xs font-semibold text-rose-400 mt-1.5 flex items-center justify-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Hatalı şifre! Tekrar deneyin.</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-[#3D5A80] hover:bg-[#496B96] text-[#F1F5F9] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>Giriş Yap</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-2 sm:px-3 py-2.5 space-y-3">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="bg-emerald-950/95 border border-emerald-700 text-emerald-100 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 fixed top-14 right-4 z-50 shadow-xl">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Sync Error Alert (only visible when Firestore rejects a read) */}
      {syncError && (
        <div className="bg-rose-950/80 border border-rose-800 rounded-xl p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span className="break-all">
            Veri tabanı senkronizasyon uyarısı: {syncError}
          </span>
        </div>
      )}

      {/* Top Header + KPI Strip + Live Online Devices */}
      <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#324056]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 bg-emerald-950/80 border border-emerald-800 rounded-lg text-emerald-400 shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-white truncate">
                Canlı İzleme & Tüm Sistem Hareketleri
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Tüm cihazlar, canlı oturumlar, IP, konum, desen ve makine işlemleri
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onForceLogoutAll && (
              <button
                type="button"
                onClick={() => setConfirmKickAll((prev) => !prev)}
                className="px-2.5 py-1.5 bg-rose-950/90 hover:bg-rose-900 border border-rose-700 text-rose-200 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                title="Tüm cihazlardan çıkış yaptır ve önbellek/çerezleri temizle"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-400" />
                <span>Herkesi Siteden At</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-2.5 py-1.5 bg-[#151B26] hover:bg-slate-800 border border-slate-700 text-emerald-300 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
              title="Filtrelenmiş logları CSV indir"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">CSV İndir</span>
            </button>
            <button
              type="button"
              onClick={handleLockOut}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
              title="Log Ekranını Kilitle"
            >
              <Lock className="w-3.5 h-3.5 text-rose-400" />
              <span>Kilitle</span>
            </button>
          </div>
        </div>

        {confirmKickAll && onForceLogoutAll && (
          <div className="bg-rose-950/50 border border-rose-800 rounded-lg p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="text-rose-100">
              <strong className="font-semibold">Tüm cihazlardan çıkış yaptır:</strong>{' '}
              Aktif tüm telefon ve bilgisayarların oturumu kapatılacak, tarayıcı önbelleği ve çerezleri temizlenecektir. Kayıtlı desenlere ve makine ayarlarına dokunulmaz.
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isKickingAll}
                onClick={() => setConfirmKickAll(false)}
                className="px-2.5 py-1.5 bg-[#151B26] hover:bg-slate-800 border border-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isKickingAll}
                onClick={async () => {
                  setIsKickingAll(true);
                  try {
                    await onForceLogoutAll();
                  } finally {
                    setIsKickingAll(false);
                    setConfirmKickAll(false);
                  }
                }}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                {isKickingAll ? 'İşleniyor...' : 'Onayla ve Herkesi At'}
              </button>
            </div>
          </div>
        )}

        {/* 6 KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <div className="bg-emerald-950/40 border border-emerald-800/80 p-2.5 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-emerald-400 text-[11px] font-medium flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                <span>Canlı Online</span>
              </span>
              <strong className="text-base font-bold text-emerald-300 font-mono tabular-nums">
                {onlineUsers.length} Cihaz
              </strong>
            </div>
            <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>

          <div className="bg-[#151B26] p-2.5 rounded-lg border border-[#324056] flex items-center justify-between">
            <div>
              <span className="text-slate-400 text-[11px] font-medium block">Kişi / Cihaz</span>
              <strong className="text-base font-bold text-blue-300 font-mono tabular-nums">
                {peopleSummaries.length}
              </strong>
            </div>
            <Users className="w-4 h-4 text-blue-400 shrink-0" />
          </div>

          <div className="bg-[#151B26] p-2.5 rounded-lg border border-[#324056] flex items-center justify-between">
            <div>
              <span className="text-slate-400 text-[11px] font-medium block">Benzersiz IP</span>
              <strong className="text-base font-bold text-cyan-300 font-mono tabular-nums">
                {ipSummaries.length}
              </strong>
            </div>
            <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
          </div>

          <div className="bg-[#151B26] p-2.5 rounded-lg border border-[#324056] flex items-center justify-between">
            <div>
              <span className="text-slate-400 text-[11px] font-medium block">Toplam Olay</span>
              <strong className="text-base font-bold text-white font-mono tabular-nums">
                {logs.length}
              </strong>
            </div>
            <Clock className="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          <div className="bg-[#151B26] p-2.5 rounded-lg border border-[#324056] flex items-center justify-between">
            <div>
              <span className="text-slate-400 text-[11px] font-medium block">Desen İşlemi</span>
              <strong className="text-base font-bold text-purple-300 font-mono tabular-nums">
                {stats.patternOps}
              </strong>
            </div>
            <Save className="w-4 h-4 text-purple-400 shrink-0" />
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveSubTab('events');
              setCategoryFilter((prev) => (prev === 'warnings' ? 'all' : 'warnings'));
            }}
            className={`p-2.5 rounded-lg border flex items-center justify-between text-left transition-colors cursor-pointer ${
              stats.warnings > 0
                ? 'bg-amber-950/35 border-amber-700/80 hover:border-amber-500'
                : 'bg-[#151B26] border-[#324056] hover:border-slate-700'
            }`}
            title="Güvenlik uyarılarını filtrele"
          >
            <div>
              <span
                className={`text-[11px] font-medium block ${
                  stats.warnings > 0 ? 'text-amber-300' : 'text-slate-400'
                }`}
              >
                Güvenlik Uyarısı
              </span>
              <strong
                className={`text-base font-bold font-mono tabular-nums ${
                  stats.warnings > 0 ? 'text-amber-300' : 'text-slate-300'
                }`}
              >
                {stats.warnings}
              </strong>
            </div>
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                stats.warnings > 0 ? 'text-amber-400' : 'text-slate-500'
              }`}
            />
          </button>
        </div>

        {/* Live Online Users Panel (Always Visible) */}
        <div className="bg-[#151B26] border border-emerald-900/60 rounded-lg p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-400 font-bold">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
              <span>Anlık Canlı Kullanıcılar (Tüm Cihazlar)</span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono">
              {onlineUsers.length} aktif oturum
            </span>
          </div>

          {onlineUsers.length === 0 ? (
            <div className="text-[11px] text-slate-400 py-2 px-1">
              Şu an aktif oturum sinyali bekleniyor...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 text-xs">
              {onlineUsers.map((u) => {
                const isMe = u.sessionId === currentSessionId;
                const mapsUrl = getSafeMapsUrl(u.location?.latitude, u.location?.longitude);
                const pKey = getPersonKey(u);
                const modelLabel =
                  u.device?.deviceModel ||
                  (u.device?.isMobile ? 'Mobil Cihaz' : 'Bilgisayar');

                const isOnPasswordGate = Boolean(
                  u.currentTab && u.currentTab.toLowerCase().includes('şifre ekranı')
                );

                return (
                  <div
                    key={u.sessionId}
                    className={`p-2.5 rounded-lg border space-y-1.5 transition-colors ${
                      isOnPasswordGate
                        ? 'bg-amber-950/25 border-amber-700/80'
                        : isMe
                        ? 'bg-emerald-950/25 border-emerald-700/80'
                        : 'bg-[#1D2432] border-[#324056] hover:border-slate-700'
                    }`}
                  >
                    {/* Top Row: Device Model + Badge + Heartbeat */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {renderDeviceIcon(u.device, 'w-4 h-4')}
                        <span className="font-bold text-white truncate">{modelLabel}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                          {u.device?.deviceType || (u.device?.isMobile ? 'Telefon' : 'Masaüstü')}
                        </span>
                        {isOnPasswordGate && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700 shrink-0 font-semibold">
                            Şifre Bekliyor
                          </span>
                        )}
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700 shrink-0 font-semibold">
                            Bu Cihaz
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-emerald-400 font-mono font-semibold shrink-0">
                        {formatRelativeTimeTR(u.lastActiveAt, nowTick)}
                      </span>
                    </div>

                    {/* Live Activity Row */}
                    <div className="bg-[#151B26] border border-[#324056]/90 rounded px-2 py-1.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                        <span className="text-blue-300 font-semibold">
                          Sekme: {u.currentTab || 'Simülasyon'}
                        </span>
                        {u.startedAt && (
                          <span className="text-[10px] text-slate-400 font-mono">
                            {formatElapsedTR(u.startedAt, nowTick)}
                          </span>
                        )}
                      </div>
                      {u.currentPatternTitle && (
                        <div className="text-[11px] text-slate-300 truncate">
                          <span className="text-slate-500">Desen: </span>
                          <span className="text-white font-medium">{u.currentPatternTitle}</span>
                        </div>
                      )}
                      {u.lastAction && (
                        <div className="text-[10px] text-amber-300/90 truncate">
                          Son işlem: {u.lastAction}
                        </div>
                      )}
                    </div>

                    {/* Location & IP Row */}
                    <div className="space-y-0.5 text-[11px] font-mono">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-emerald-400 font-sans font-semibold flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {u.location?.displayLocation || 'Konum Alınıyor'}
                          </span>
                        </span>
                        {mapsUrl && (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-sky-400 hover:text-sky-300 underline shrink-0"
                          >
                            Harita
                          </a>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-300">
                        <span>IP: {u.location?.ip || 'Alınıyor...'}</span>
                        {u.location?.org && (
                          <span className="text-slate-400 truncate max-w-[180px]">
                            · {u.location.org}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1 pt-1 text-[10px] text-slate-400">
                        <span className="truncate">
                          {u.device?.os} · {u.device?.browser}
                          {u.device?.screen ? ` · ${u.device.screen}` : ''}
                          {u.device?.connectionType ? ` · ${u.device.connectionType}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => applyPersonFilter(pKey, `${modelLabel} (${u.device?.os || ''})`)}
                          className="text-blue-400 hover:text-blue-300 font-sans font-semibold shrink-0 cursor-pointer"
                        >
                          Logları Gör
                        </button>
                      </div>
                      {u.device?.hardware && (
                        <div className="text-[10px] text-slate-500 truncate">
                          Donanım: {u.device.hardware}
                          {u.device.architecture ? ` (${u.device.architecture})` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Navigation Sub-Tabs + Global Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveSubTab('events')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'events'
                  ? 'bg-[#3D5A80] text-[#E0FBFC]'
                  : 'bg-[#151B26] text-slate-300 hover:text-white border border-[#324056]'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Tüm Olaylar ({filteredLogs.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('people')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'people'
                  ? 'bg-[#3D5A80] text-[#E0FBFC]'
                  : 'bg-[#151B26] text-slate-300 hover:text-white border border-[#324056]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Kişiler & Cihazlar ({peopleSummaries.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('ips')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'ips'
                  ? 'bg-[#3D5A80] text-[#E0FBFC]'
                  : 'bg-[#151B26] text-slate-300 hover:text-white border border-[#324056]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>IP & Konumlar ({ipSummaries.length})</span>
            </button>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="IP, şehir, ISP, cihaz, desen, işlem ara..."
              className="w-full bg-[#151B26] border border-slate-700 rounded-lg pl-8 pr-8 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-2 text-slate-500 hover:text-white cursor-pointer"
                title="Aramayı temizle"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Event Category Filters + Active Person/IP Filter Chips */}
        {activeSubTab === 'events' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#324056]/80">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Tümü' },
                  { id: 'warnings', label: `Uyarılar (${stats.warnings})` },
                  { id: 'entry_exit', label: 'Giriş / Çıkış' },
                  { id: 'patterns', label: 'Desen İşlemleri' },
                  { id: 'machine', label: 'Makine & Planlayıcı' },
                  { id: 'shares', label: 'Paylaşımlar' },
                  { id: 'navigation', label: 'Gezinti' },
                ] as Array<{ id: EventCategoryFilter; label: string }>
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                    categoryFilter === cat.id
                      ? cat.id === 'warnings'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-200 text-slate-950'
                      : cat.id === 'warnings' && stats.warnings > 0
                      ? 'bg-amber-950/70 text-amber-200 hover:text-white border border-amber-700'
                      : 'bg-[#151B26] text-slate-300 hover:text-white border border-[#324056]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {filterPersonKey && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-blue-950/90 border border-blue-700 text-blue-200 text-[11px] font-semibold">
                  <Filter className="w-3 h-3" />
                  <span>Cihaz: {filterPersonLabel || filterPersonKey}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterPersonKey(null);
                      setFilterPersonLabel(null);
                    }}
                    className="hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}

              {filterIp && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cyan-950/90 border border-cyan-700 text-cyan-200 text-[11px] font-semibold font-mono">
                  <Globe className="w-3 h-3" />
                  <span>IP: {filterIp}</span>
                  <button
                    type="button"
                    onClick={() => setFilterIp(null)}
                    className="hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}

              {logLimit < 2000 && logs.length >= logLimit && (
                <button
                  type="button"
                  onClick={() => setLogLimit(2000)}
                  className="px-2.5 py-1 rounded bg-amber-950/80 hover:bg-amber-900 border border-amber-700 text-amber-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <History className="w-3 h-3" />
                  <span>Tüm Geçmişi Yükle (2000)</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* SUB-TAB 1: ALL EVENTS STREAM */}
      {activeSubTab === 'events' && (
        <>
          {filteredLogs.length === 0 ? (
            <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-8 text-center text-slate-400 text-xs">
              Seçili filtrelere uygun kayıt bulunamadı.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredLogs.map((log) => {
                const meta = getLogTypeMeta(log.type);
                const mapsUrl = getSafeMapsUrl(log.location?.latitude, log.location?.longitude);
                const pKey = getPersonKey(log);
                const isMe =
                  (Boolean(currentClientId) && log.clientId === currentClientId) ||
                  (Boolean(currentSessionId) && log.sessionId === currentSessionId);
                const modelLabel =
                  log.device?.deviceModel ||
                  (log.device?.isMobile ? 'Mobil Cihaz' : 'Masaüstü Cihaz');

                const warningFlag = isWarningLog(log);
                const isDanger = log.severity === 'danger' || log.type === 'login_failed';

                return (
                  <div
                    key={log.id}
                    className={`rounded-xl p-3 transition-colors text-xs space-y-2 border ${
                      isDanger
                        ? 'bg-rose-950/15 border-rose-700/80 hover:border-rose-600'
                        : warningFlag
                        ? 'bg-amber-950/15 border-amber-700/80 hover:border-amber-600'
                        : 'bg-[#1D2432] border-[#324056] hover:border-slate-700'
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#324056]/80">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {warningFlag && (
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold text-[10px] tracking-wide border inline-flex items-center gap-1 ${
                              isDanger
                                ? 'bg-rose-600 text-white border-rose-500'
                                : 'bg-amber-500 text-slate-950 border-amber-400'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3" />
                            <span>UYARI</span>
                          </span>
                        )}

                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[11px] border inline-flex items-center gap-1 ${meta.badgeClass}`}
                        >
                          {meta.icon}
                          <span>{log.actionTitle || meta.label}</span>
                        </span>

                        {log.duration && (
                          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-mono text-[10px]">
                            Süre: {log.duration}
                          </span>
                        )}

                        {log.tabName && (
                          <span className="px-1.5 py-0.5 rounded bg-[#151B26] border border-[#324056] text-slate-300 text-[10px]">
                            {log.tabName}
                          </span>
                        )}

                        {isMe && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-800 text-emerald-300 text-[10px] font-semibold">
                            Bu Cihaz
                          </span>
                        )}

                        {log.patternTitle && (
                          <button
                            type="button"
                            onClick={() =>
                              log.patternId &&
                              onSelectPatternById &&
                              onSelectPatternById(log.patternId)
                            }
                            className="font-semibold text-blue-400 hover:text-blue-300 underline truncate max-w-[220px] cursor-pointer"
                            title="Deseni Aç"
                          >
                            {log.patternTitle}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-slate-300 font-mono tabular-nums text-[11px]">
                          {formatDateTimeTR(log.timestamp)}
                        </span>
                        <span className="text-slate-500 font-mono text-[10px] hidden sm:inline">
                          ({formatRelativeTimeTR(log.timestamp, nowTick)})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            applyPersonFilter(pKey, `${modelLabel} (${log.device?.os || ''})`)
                          }
                          className="px-1.5 py-0.5 rounded bg-[#151B26] hover:bg-slate-800 border border-[#324056] text-slate-300 hover:text-blue-300 text-[10px] cursor-pointer"
                          title="Bu kişinin tüm hareketlerini filtrele"
                        >
                          Kişiyi Filtrele
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLog(log.id)}
                          className="p-1 text-slate-500 hover:text-rose-400 rounded transition-colors cursor-pointer"
                          title="Logu Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Action Details Line */}
                    {log.details && (
                      <div className="bg-[#151B26] border border-[#324056]/80 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200">
                        {log.details}
                      </div>
                    )}

                    {/* Detailed 2-Column Metadata Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {/* Left: Device & Identity */}
                      <div className="bg-[#151B26] p-2.5 rounded-lg border border-[#324056] space-y-1.5">
                        <div className="flex items-center justify-between text-slate-300 font-bold border-b border-[#324056]/80 pb-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {renderDeviceIcon(log.device)}
                            <span className="truncate">{modelLabel}</span>
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono shrink-0">
                            {log.device?.deviceType ||
                              (log.device?.isMobile ? 'Telefon' : 'Masaüstü')}
                          </span>
                        </div>

                        <div className="space-y-1 font-mono text-[11px] text-slate-300">
                          {log.device?.deviceBrand && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-sans">Marka / Model:</span>
                              <span className="text-white font-semibold truncate">
                                {log.device.deviceBrand} · {modelLabel}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-sans">İşletim Sistemi:</span>
                            <span className="text-slate-200 truncate">
                              {log.device?.os || 'Bilinmiyor'}
                              {log.device?.architecture ? ` (${log.device.architecture})` : ''}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-sans">Tarayıcı:</span>
                            <span className="text-slate-200 truncate">
                              {log.device?.browser || 'Bilinmiyor'}
                            </span>
                          </div>
                          {log.device?.hardware && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-sans">Donanım / GPU:</span>
                              <span className="text-slate-300 text-[10px] truncate max-w-[230px]">
                                {log.device.hardware}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-sans">Ekran / Dil / Ağ:</span>
                            <span className="text-slate-300 truncate">
                              {[
                                log.device?.screen,
                                log.device?.language,
                                log.device?.connectionType,
                              ]
                                .filter(Boolean)
                                .join(' · ') || '-'}
                            </span>
                          </div>
                          {log.device?.timezone && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-sans">Saat Dilimi:</span>
                              <span className="text-slate-400 truncate">{log.device.timezone}</span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-sans">Kişi / Oturum ID:</span>
                            <span className="text-slate-400 text-[10px] truncate max-w-[200px]">
                              {log.clientId || '-'} / {log.sessionId || '-'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Network, Location, Coordinates & Share Origin */}
                      <div className="bg-[#151B26] p-2.5 rounded-lg border border-[#324056] space-y-1.5">
                        <div className="flex items-center justify-between text-slate-300 font-bold border-b border-[#324056]/80 pb-1">
                          <span className="flex items-center gap-1.5">
                            <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            <span>Ağ, IP & Konum Bilgileri</span>
                          </span>
                          {mapsUrl && (
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] text-sky-400 hover:text-sky-300 underline font-mono font-normal"
                            >
                              Haritada Aç
                            </a>
                          )}
                        </div>

                        <div className="space-y-1 font-mono text-[11px] text-slate-300">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-sans">Konum:</span>
                            <span className="text-emerald-400 font-bold font-sans flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {log.location?.displayLocation || 'Bilinmiyor'}
                              </span>
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-sans">IP Adresi:</span>
                            <button
                              type="button"
                              onClick={() =>
                                log.location?.ip && applyIpFilter(log.location.ip)
                              }
                              className="text-cyan-300 hover:text-cyan-200 font-semibold underline cursor-pointer"
                              title="Bu IP adresinin tüm kayıtlarını filtrele"
                            >
                              {log.location?.ip || 'Bilinmiyor'}
                            </button>
                          </div>

                          {log.location?.org && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-sans">İnternet Sağlayıcı:</span>
                              <span className="text-slate-300 truncate max-w-[220px] flex items-center gap-1">
                                <Wifi className="w-3 h-3 text-slate-500 shrink-0" />
                                <span className="truncate">{log.location.org}</span>
                              </span>
                            </div>
                          )}

                          {mapsUrl &&
                            typeof log.location?.latitude === 'number' &&
                            typeof log.location?.longitude === 'number' && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 font-sans">Koordinat:</span>
                                <a
                                  href={mapsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-sky-400 hover:underline text-[10px]"
                                >
                                  {log.location.latitude.toFixed(4)},{' '}
                                  {log.location.longitude.toFixed(4)}
                                </a>
                              </div>
                            )}

                          {(log.entryUrl || log.referrer) && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-sans">Giriş / Kaynak:</span>
                              <span className="text-slate-400 text-[10px] truncate max-w-[220px]">
                                {log.entryUrl || '/'} · {log.referrer || 'Doğrudan'}
                              </span>
                            </div>
                          )}

                          {log.type === 'share_opened' && log.shareOrigin && (
                            <div className="mt-1 pt-1 border-t border-amber-900/40 text-[10px] text-amber-300 space-y-0.5">
                              <div>
                                Paylaşan: {log.shareOrigin.location} ({log.shareOrigin.ip})
                              </div>
                              <div className="text-amber-200/80">
                                {log.shareOrigin.device} ·{' '}
                                {formatDateTimeTR(log.shareOrigin.timestamp)}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* SUB-TAB 2: PEOPLE & DEVICES DIRECTORY */}
      {activeSubTab === 'people' && (
        <div className="space-y-2">
          {filteredPeople.length === 0 ? (
            <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-8 text-center text-slate-400 text-xs">
              Kayıtlı kişi veya cihaz bulunamadı.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {filteredPeople.map((person) => {
                const mapsUrl = getSafeMapsUrl(person.coords?.lat, person.coords?.lon);
                return (
                  <div
                    key={person.personKey}
                    className={`bg-[#1D2432] border rounded-xl p-3 text-xs space-y-2.5 ${
                      person.isOnline ? 'border-emerald-800/80' : 'border-[#324056]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#324056]">
                      <div className="flex items-center gap-2 min-w-0">
                        {renderDeviceIcon(
                          { isMobile: person.isMobile, deviceType: person.deviceType },
                          'w-4 h-4'
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-white truncate">
                              {person.deviceModel}
                            </span>
                            {person.isOnline ? (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700 font-semibold">
                                Şu An Online
                              </span>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-700">
                                Çevrimdışı
                              </span>
                            )}
                            {person.isMe && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800 font-semibold">
                                Bu Cihaz
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                            {person.os} · {person.browser}
                            {person.screen ? ` · ${person.screen}` : ''}
                          </div>
                          {person.hardware && (
                            <div className="text-[10px] text-slate-500 font-mono truncate mt-0.5">
                              {person.hardware}
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          applyPersonFilter(
                            person.personKey,
                            `${person.deviceModel} (${person.os})`
                          )
                        }
                        className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Hareketlerini Gör
                      </button>
                    </div>

                    {/* IPs, Locations, ISP, First/Last Seen */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-[#151B26] p-2.5 rounded-lg border border-[#324056] font-mono text-[11px]">
                      <div className="space-y-1">
                        <div>
                          <span className="text-slate-500 font-sans block text-[10px]">
                            IP Adresleri
                          </span>
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {person.ips.length > 0 ? (
                              person.ips.map((ip) => (
                                <button
                                  key={ip}
                                  type="button"
                                  onClick={() => applyIpFilter(ip)}
                                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 hover:border-cyan-500 text-[10px] cursor-pointer"
                                >
                                  {ip}
                                </button>
                              ))
                            ) : (
                              <span className="text-slate-400">Bilinmiyor</span>
                            )}
                          </div>
                        </div>

                        <div>
                          <span className="text-slate-500 font-sans block text-[10px]">
                            Konumlar & Sağlayıcı
                          </span>
                          <div className="text-emerald-400 font-sans text-[11px]">
                            {person.locations.join(' · ') || 'Bilinmiyor'}
                          </div>
                          {person.orgs.length > 0 && (
                            <div className="text-slate-400 text-[10px] truncate">
                              {person.orgs.join(', ')}
                            </div>
                          )}
                          {mapsUrl && (
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sky-400 hover:underline text-[10px] inline-block mt-0.5"
                            >
                              Haritada Konumu Gör
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-sans">İlk Giriş:</span>
                          <span className="text-slate-300 text-[10px]">
                            {formatDateTimeTR(person.firstSeen)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-sans">Son Aktivite:</span>
                          <span className="text-white text-[10px]">
                            {formatDateTimeTR(person.lastSeen)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-sans">Kişi ID:</span>
                          <span className="text-slate-400 text-[10px] truncate max-w-[140px]">
                            {person.clientId || 'Eski Kayıt'}
                          </span>
                        </div>
                        {person.onlineUser && (
                          <div className="pt-1 border-t border-[#324056] text-[10px] text-emerald-300">
                            Şu an: {person.onlineUser.currentTab || 'Simülasyon'}
                            {person.onlineUser.currentPatternTitle
                              ? ` · ${person.onlineUser.currentPatternTitle}`
                              : ''}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Activity Breakdown Badges */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                      {person.warningCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-950 border border-amber-600 text-amber-200 font-bold">
                          UYARI: {person.warningCount}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-white">
                        Toplam: {person.totalActions}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/70 text-emerald-300">
                        Giriş: {person.visitCount}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-rose-950/60 border border-rose-800/70 text-rose-300">
                        Çıkış: {person.exitCount}
                      </span>
                      {person.savedCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-blue-950/60 border border-blue-800/70 text-blue-300">
                          Kaydedilen Desen: {person.savedCount}
                        </span>
                      )}
                      {person.deletedCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-red-950/60 border border-red-800/70 text-red-300">
                          Silinen Desen: {person.deletedCount}
                        </span>
                      )}
                      {person.openedCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-sky-950/60 border border-sky-800/70 text-sky-300">
                          Açılan: {person.openedCount}
                        </span>
                      )}
                      {person.editedCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-800/70 text-indigo-300">
                          Düzenleme: {person.editedCount}
                        </span>
                      )}
                      {person.machineCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800/70 text-amber-300">
                          Makine/Plan: {person.machineCount}
                        </span>
                      )}
                      {person.shareCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-purple-950/60 border border-purple-800/70 text-purple-300">
                          Paylaşım: {person.shareCount}
                        </span>
                      )}
                    </div>

                    {/* Recent Touched Patterns */}
                    {person.recentPatterns.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                        <span className="text-slate-500">İşlem yapılan desenler:</span>
                        {person.recentPatterns.map((rp) => (
                          <button
                            key={rp.title}
                            type="button"
                            onClick={() =>
                              rp.id && onSelectPatternById && onSelectPatternById(rp.id)
                            }
                            className="px-2 py-0.5 rounded bg-[#151B26] border border-[#324056] text-blue-300 hover:border-blue-600 truncate max-w-[180px] cursor-pointer"
                          >
                            {rp.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: IP & LOCATIONS DIRECTORY */}
      {activeSubTab === 'ips' && (
        <div className="space-y-2">
          {filteredIps.length === 0 ? (
            <div className="bg-[#1D2432] border border-[#324056] rounded-xl p-8 text-center text-slate-400 text-xs">
              Kayıtlı IP adresi bulunamadı.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredIps.map((item) => {
                const mapsUrl = getSafeMapsUrl(item.coords?.lat, item.coords?.lon);
                return (
                  <div
                    key={item.ip}
                    className={`bg-[#1D2432] border rounded-xl p-3 text-xs space-y-2 ${
                      item.isOnline ? 'border-emerald-800/80' : 'border-[#324056]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-[#324056]">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="font-mono font-bold text-cyan-300 truncate">
                            {item.ip}
                          </span>
                          {item.isOnline && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700 font-semibold">
                              Aktif
                            </span>
                          )}
                        </div>
                        <div className="text-emerald-400 font-medium flex items-center gap-1 mt-1">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{item.displayLocation}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => applyIpFilter(item.ip)}
                        className="px-2 py-1 bg-cyan-950 hover:bg-cyan-900 border border-cyan-800 text-cyan-200 rounded text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Logları Gör
                      </button>
                    </div>

                    <div className="bg-[#151B26] p-2 rounded-lg border border-[#324056] space-y-1 font-mono text-[11px]">
                      {item.org && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-sans">Sağlayıcı:</span>
                          <span className="text-slate-200 truncate max-w-[190px]">{item.org}</span>
                        </div>
                      )}
                      {mapsUrl && item.coords && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-sans">Konum Pin:</span>
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-400 hover:underline text-[10px]"
                          >
                            {item.coords.lat.toFixed(4)}, {item.coords.lon.toFixed(4)}
                          </a>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 font-sans">Cihaz / Giriş / İşlem:</span>
                        <span className="text-white">
                          {item.deviceKeys.size} cihaz · {item.visitCount} giriş ·{' '}
                          {item.totalActions} işlem
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 font-sans">Son Görülme:</span>
                        <span className="text-slate-300 text-[10px]">
                          {formatDateTimeTR(item.lastSeen)}
                        </span>
                      </div>
                    </div>

                    {item.devicesLabel.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.devicesLabel.slice(0, 4).map((dl) => (
                          <span
                            key={dl}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-[#151B26] border border-[#324056] text-slate-300 truncate max-w-full"
                          >
                            {dl}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
