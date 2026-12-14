'use client';

import { useEffect, useState } from 'react';
import { INSTALLABLE_EVENT, isIos, isStandalone, recentlyDismissed, rememberDismissed } from './install';

type Mode = 'none' | 'prompt' | 'ios';

/** "Install the app" card. Hidden once installed, on unsupported browsers, or after being dismissed. */
export default function InstallBanner() {
  const [mode, setMode] = useState<Mode>('none');
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if (isStandalone() || recentlyDismissed()) return;

    const sync = () => {
      if (window.__xvInstallPrompt) setMode('prompt');
      else if (isIos()) setMode('ios');
    };
    const onInstalled = () => setMode('none');

    sync();
    window.addEventListener(INSTALLABLE_EVENT, sync);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener(INSTALLABLE_EVENT, sync);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function install() {
    const event = window.__xvInstallPrompt;
    if (!event) return;
    await event.prompt();
    await event.userChoice.catch(() => undefined);
    window.__xvInstallPrompt = null; // a prompt can only be used once
    setMode('none');
  }

  function dismiss() {
    rememberDismissed();
    setMode('none');
  }

  if (mode === 'none') return null;

  return (
    <aside className="pwa-banner" aria-label="Install the X-VTU app">
      <img src="/icons/icon-192.png" alt="" width={44} height={44} />
      <div className="pwa-text">
        <strong>Install the X-VTU app</strong>
        <span>
          {mode === 'ios' && showSteps
            ? 'Tap the Share button in Safari, then choose “Add to Home Screen”.'
            : 'Add it to your home screen for faster access, like any other app.'}
        </span>
      </div>
      {mode === 'prompt' ? (
        <button type="button" className="pwa-install" onClick={install}>Install</button>
      ) : (
        <button type="button" className="pwa-install" onClick={() => setShowSteps((v) => !v)}>
          {showSteps ? 'Got it' : 'How?'}
        </button>
      )}
      <button type="button" className="pwa-close" onClick={dismiss} aria-label="Dismiss">×</button>
    </aside>
  );
}