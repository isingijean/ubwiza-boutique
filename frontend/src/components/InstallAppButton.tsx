import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

const HINT_DISMISSED_KEY = 'ubwiza-install-ios-hint-dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (window.navigator as any).standalone === true;

const isIOS = () =>
  /iphone|ipad|ipod/i.test(window.navigator.userAgent) ||
  (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);

export default function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [hintDismissed, setHintDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(HINT_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showHintCard, setShowHintCard] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isStandalone()) return null;
  if (!installPrompt && (!isIOS() || hintDismissed)) return null;

  const dismissHint = () => {
    try {
      window.localStorage.setItem(HINT_DISMISSED_KEY, '1');
    } catch {
      /* private browsing: hint returns next visit */
    }
    setHintDismissed(true);
    setShowHintCard(false);
  };

  const install = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') setInstallPrompt(null);
    } catch {
      /* browser refused the prompt; the button stays available */
    }
  };

  const iOSHint = (
    <div className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
      <Share size={14} className="mt-0.5 shrink-0" />
      <div className="flex-1">
        Install this app on iPhone/iPad: tap <strong>Share</strong>, then choose <strong>Add to Home Screen</strong>.
      </div>
      <button onClick={dismissHint} aria-label="Dismiss install hint" className="shrink-0 text-indigo-400 hover:text-indigo-600">
        <X size={14} />
      </button>
    </div>
  );

  if (compact) {
    return (
      <>
        <button
          onClick={() => (installPrompt ? install() : setShowHintCard((v) => !v))}
          aria-label="Install app"
          title={installPrompt ? 'Install app' : 'How to install on iPhone/iPad'}
          className="p-2.5 rounded-xl bg-indigo-50 text-indigo-700"
        >
          {installPrompt ? <Download size={18} /> : <Share size={18} />}
        </button>
        {showHintCard && !hintDismissed && (
          <div className="fixed top-16 left-4 right-4 z-50">{iOSHint}</div>
        )}
      </>
    );
  }

  return (
    <div className="space-y-2">
      {installPrompt ? (
        <button
          onClick={install}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
        >
          <Download size={15} /> Install App
        </button>
      ) : (
        !hintDismissed && iOSHint
      )}
    </div>
  );
}
