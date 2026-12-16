import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type PromptListener = (event: BeforeInstallPromptEvent | null) => void;
type InstalledListener = (installed: boolean) => void;

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let appInstalledFlag = false;
const promptListeners = new Set<PromptListener>();
const installedListeners = new Set<InstalledListener>();
let globalEventsBound = false;

function detectStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean })?.standalone === true;
  return standaloneMedia || iosStandalone;
}

function detectIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function bindGlobalInstallListeners(): void {
  if (globalEventsBound || typeof window === 'undefined') return;
  globalEventsBound = true;
  appInstalledFlag = detectStandaloneDisplay();

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    promptListeners.forEach((cb) => cb(deferredInstallPrompt));
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    appInstalledFlag = true;
    promptListeners.forEach((cb) => cb(null));
    installedListeners.forEach((cb) => cb(true));
  });
}

// Capture beforeinstallprompt as early as possible on module load
bindGlobalInstallListeners();

/**
 * Registers the strict Network-Only Service Worker (public/sw.js) and clears
 * any stale browser Cache Storage keys so offline copies can never remain.
 */
export function registerNetworkOnlyServiceWorker(): void {
  if (typeof window === 'undefined') return;

  // Actively purge any existing Cache Storage buckets on startup
  if ('caches' in window) {
    window.caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => window.caches.delete(key))))
      .catch(() => {});
  }

  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch((err) => {
        console.warn('Service worker registration notice:', err);
      });
  });
}

export interface PwaInstallState {
  /** True when the browser fired beforeinstallprompt and app is not installed yet. */
  canPromptInstall: boolean;
  /** True when already running as an installed standalone desktop/tablet app. */
  isInstalled: boolean;
  /** True on iOS Safari where manual Share -> Add to Home Screen instructions are needed. */
  isIOS: boolean;
  /** Triggers the native desktop/tablet install prompt. */
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

export function usePwaInstall(): PwaInstallState {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(
    () => deferredInstallPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(
    () => appInstalledFlag || detectStandaloneDisplay()
  );
  const [isIOS] = useState<boolean>(() => detectIOSDevice());

  useEffect(() => {
    bindGlobalInstallListeners();
    setPromptEvent(deferredInstallPrompt);
    setIsInstalled(appInstalledFlag || detectStandaloneDisplay());

    const onPrompt: PromptListener = (ev) => setPromptEvent(ev);
    const onInstalled: InstalledListener = (inst) => setIsInstalled(inst);

    promptListeners.add(onPrompt);
    installedListeners.add(onInstalled);

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const handleDisplayChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        appInstalledFlag = true;
        setIsInstalled(true);
        setPromptEvent(null);
      }
    };
    mediaQuery?.addEventListener?.('change', handleDisplayChange);

    return () => {
      promptListeners.delete(onPrompt);
      installedListeners.delete(onInstalled);
      mediaQuery?.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > => {
    const activePrompt = promptEvent || deferredInstallPrompt;
    if (!activePrompt) return 'unavailable';
    try {
      await activePrompt.prompt();
      const choice = await activePrompt.userChoice;
      if (choice.outcome === 'accepted') {
        deferredInstallPrompt = null;
        appInstalledFlag = true;
        setPromptEvent(null);
        setIsInstalled(true);
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  }, [promptEvent]);

  return {
    canPromptInstall: !isInstalled && Boolean(promptEvent),
    isInstalled,
    isIOS,
    promptInstall,
  };
}
