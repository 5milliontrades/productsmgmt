import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../lib/usePWAInstall.ts';

export const PWAInstallButton: React.FC<{ variant?: 'light' | 'dark' }> = ({
  variant = 'light',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
          variant === 'dark'
            ? 'bg-white text-[#18181B] hover:bg-zinc-200'
            : 'border border-[#D6D2C9] bg-white text-[#18181B] hover:bg-[#F2F0EB]'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#D6D2C9] bg-white text-[#18181B] rounded-md hover:bg-[#F2F0EB] transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-lg bg-white border border-[#E5E2DC] p-6">
              <h3 className="font-display text-xl font-semibold text-[#18181B]">
                Install Pietra Atelier
              </h3>
              <p className="mt-2 text-sm text-[#52525B] leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Scroll down and select <strong>Add to Home Screen</strong> for offline showroom access.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 bg-[#18181B] text-white text-sm font-medium rounded-md hover:bg-zinc-800 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ lastSyncedAt?: string | null }> = ({ lastSyncedAt }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-md bg-[#18181B] border border-[#B08D57]/40 px-4 py-2 text-xs font-medium text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-[#B08D57]" />
      <span>
        Offline Mode — Showing cached catalogue
        {lastSyncedAt ? ` (Synced ${new Date(lastSyncedAt).toLocaleDateString()})` : ''}
      </span>
    </div>
  );
};
