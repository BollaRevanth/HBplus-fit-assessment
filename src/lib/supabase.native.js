import 'react-native-url-polyfill/auto';
import 'react-native-get-random-values';
import { createClient, processLock } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { largeSecureStore } from './largeSecureStore';

let client;
export const nativeStorageKey = 'hbplus-auth-session';
export function supabaseClient() {
  if (client) return client;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw Object.assign(new Error('Supabase native configuration missing'), { code: 'network' });
  client = createClient(url, key, {
    auth: {
      storageKey: nativeStorageKey,
      storage: largeSecureStore,
      lock: processLock,
      flowType: 'pkce',
      detectSessionInUrl: false,
      autoRefreshToken: true,
      persistSession: true,
    },
  });
  const setRefresh = state => {
    if (state === 'active') void client.auth.startAutoRefresh();
    else void client.auth.stopAutoRefresh();
  };
  AppState.addEventListener('change', setRefresh);
  setRefresh(AppState.currentState);
  return client;
}
