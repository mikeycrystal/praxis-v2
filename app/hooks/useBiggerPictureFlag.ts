import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabase';

// 11/28: a failed check on app resume (network not up yet) used to hide the
// button until the next reopen. Keep the last answer per account instead.
const CACHE_KEY = 'praxis.flag.bigger_picture.v1';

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
    const who = userId ?? 'guest';
    let answered = false;
    AsyncStorage.getItem(CACHE_KEY).then((raw) => {
      if (cancelled || answered || !raw) return;
      const cached = JSON.parse(raw);
      if (cached?.who === who && cached.enabled === true) publish(true);
    }).catch(() => undefined);
    const check = async () => {
      const current = ++request;
      try {
        const { data, error } = await supabase.rpc('feature_enabled', { flag_key: 'bigger_picture' });
        if (cancelled || current !== request || error) return; // keep the last answer on errors
        answered = true;
        publish(data === true);
        void AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ who, enabled: data === true })).catch(() => undefined);
      } catch {
        // Network blip: keep the last answer.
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
