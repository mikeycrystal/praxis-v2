import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../services/supabase';

let enabled = false;
const listeners = new Set<() => void>();
const publish = (next: boolean) => {
  if (enabled === next) return;
  enabled = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

// One feed-level controller; only subscribed cards rerender when the flag changes.
export function useBiggerPictureFlagController(userId?: string, isGuestMode = false) {
  useEffect(() => {
    let cancelled = false;
    let request = 0;
    publish(false);
    if (!userId && !isGuestMode) return;
    const check = async () => {
      const current = ++request;
      try {
        const { data, error } = await supabase.rpc('feature_enabled', { flag_key: 'bigger_picture' });
        if (!cancelled && current === request) publish(!error && data === true);
      } catch {
        if (!cancelled && current === request) publish(false);
      }
    };
    void check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      cancelled = true;
      subscription.remove();
      publish(false);
    };
  }, [userId, isGuestMode]);
}

export const useBiggerPictureFlag = () =>
  useSyncExternalStore(subscribe, () => enabled, () => false);
