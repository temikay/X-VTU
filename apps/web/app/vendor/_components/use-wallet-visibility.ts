'use client';

import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'xv_wallet_balance_visible';
const CHANGE_EVENT = 'xv:wallet-visibility';

export function useWalletVisibility() {
  const [showBalance, setShowBalance] = useState(true);

  useEffect(() => {
    const readPreference = () => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        setShowBalance(saved !== 'false');
      } catch {
        setShowBalance(true);
      }
    };

    readPreference();

    window.addEventListener(CHANGE_EVENT, readPreference);
    window.addEventListener('storage', readPreference);

    return () => {
      window.removeEventListener(CHANGE_EVENT, readPreference);
      window.removeEventListener('storage', readPreference);
    };
  }, []);

  const toggleBalance = useCallback(() => {
    const next = !showBalance;

    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // The current page can still update if storage is unavailable.
    }

    setShowBalance(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [showBalance]);

  return { showBalance, toggleBalance };
}
