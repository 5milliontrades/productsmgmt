import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, X, CheckCircle2 } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const CHECK_INTERVAL_MS = 3 * 60 * 1000;

interface VersionPayload {
  version?: string;
  builtAt?: string;
}

export const PWAUpdatePrompt: React.FC = () => {
  const [remoteVersion, setRemoteVersion] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [upToDateToast, setUpToDateToast] = useState(false);

  const currentVersion =
    typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkSw = () => {
        if (navigator.onLine) {
          registration.update().catch(() => undefined);
        }
      };
      setInterval(checkSw, CHECK_INTERVAL_MS);
      window.addEventListener('online', checkSw);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkSw();
      });
    },
    onRegisterError(err) {
      console.warn('Service worker registration error:', err);
    },
  });

  const checkRemoteVersion = useCallback(
    async (manual = false) => {
      if (!navigator.onLine || import.meta.env.DEV) {
        if (manual) {
          setUpToDateToast(true);
          setTimeout(() => setUpToDateToast(false), 2600);
        }
        return;
      }
      try {
        const resp = await fetch(`/version.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as VersionPayload;
        if (data.version && data.version !== currentVersion) {
          setRemoteVersion(data.version);
          setDismissed(false);
        } else if (manual) {
          setUpToDateToast(true);
          setTimeout(() => setUpToDateToast(false), 2600);
        }
      } catch {
        // Ignore offline/transient checks
      }
    },
    [currentVersion],
  );

  useEffect(() => {
    // Check immediately on mount, periodically, and when app returns to foreground
    checkRemoteVersion(false);
    const id = window.setInterval(() => checkRemoteVersion(false), CHECK_INTERVAL_MS);
    const onOnline = () => checkRemoteVersion(false);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkRemoteVersion(false);
    };
    const onManualCheck = () => checkRemoteVersion(true);

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pietra:check-update', onManualCheck);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pietra:check-update', onManualCheck);
    };
  }, [checkRemoteVersion]);

  const handleApplyUpdate = async () => {
    setUpdating(true);
    try {
      if (needRefresh) {
        await updateServiceWorker(true);
      }
      // Clear old static asset caches only (keeps IndexedDB offline data & Firebase login intact)
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.includes('workbox-precache') || k.includes('public-catalogue-api'))
            .map((k) => caches.delete(k)),
        );
      }
      // Guarantee fresh reload even if SW activation already fired
      window.location.reload();
    } catch {
      window.location.reload();
    }
  };

  const hasUpdate = (needRefresh || Boolean(remoteVersion)) && !dismissed;

  if (upToDateToast && !hasUpdate) {
    return (
      <div className="fixed safe-bottom right-4 z-50 bg-[#18181B] text-white text-xs px-4 py-2.5 rounded-md shadow-lg flex items-center gap-2 no-print">
        <CheckCircle2 className="w-4 h-4 text-[#B08D57]" />
        <span>App is on the latest version ({currentVersion}).</span>
      </div>
    );
  }

  if (!hasUpdate) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed safe-bottom left-4 right-4 sm:left-auto sm:right-4 sm:max-w-sm z-50 bg-white border border-[#B08D57] rounded-lg shadow-xl p-4 no-print"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#18181B]">
            New App Update Ready
          </p>
          <p className="text-[11px] text-[#52525B] leading-relaxed">
            A newer version{remoteVersion ? ` (${remoteVersion})` : ''} has been published. Refresh once to apply updates — no reinstall needed.
          </p>
        </div>
        <button
          type="button"
          aria-label="Dismiss update notification"
          onClick={() => {
            setDismissed(true);
            setNeedRefresh(false);
          }}
          className="text-[#6F6C66] hover:text-[#18181B] p-0.5"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          disabled={updating}
          onClick={handleApplyUpdate}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${updating ? 'animate-spin' : ''}`} />
          {updating ? 'Updating...' : 'Update Now'}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="px-3 py-2 text-xs text-[#52525B] border border-[#E5E2DC] rounded-md hover:bg-[#F2F0EB]"
        >
          Later
        </button>
      </div>
    </div>
  );
};
