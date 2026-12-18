import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { authService } from '../lib/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [retryAt, setRetryAt] = useState(0);
  const authenticated = Boolean(session);
  const manual = useRef(false);
  const checkingRequest = useRef(null);

  const showError = useCallback((code, seconds) => {
    setError(code);
    if (seconds > 0) setRetryAt(Date.now() + seconds * 1000);
  }, []);

  const verify = useCallback((initial = false) => {
    if (checkingRequest.current || manual.current) return checkingRequest.current;
    const request = (async () => {
      try {
        const current = await authService.session();
        setSession(current.authenticated ? current : null);
        if (current.retryAfter) setRetryAt(Date.now() + current.retryAfter * 1000);
        if (current.error && (current.error !== 'expired' || !initial)) setError(current.error);
      } catch (failure) {
        setSession(null);
        setError(failure.code || 'network');
      } finally {
        checkingRequest.current = null;
        setChecking(false);
      }
    })();
    checkingRequest.current = request;
    return request;
  }, []);

  useEffect(() => {
    void verify(true);
  }, [verify]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && authenticated) void verify();
    });
    if (Platform.OS === 'web') {
      const onFocus = () => { if (authenticated) void verify(); };
      const onPageShow = event => {
        if (event.persisted && manual.current && !authenticated) {
          manual.current = false;
          setBusy(false);
          setError('cancelled');
        }
        onFocus();
      };
      window.addEventListener('focus', onFocus);
      window.addEventListener('pageshow', onPageShow);
      return () => {
        subscription.remove();
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('pageshow', onPageShow);
      };
    }
    return () => subscription.remove();
  }, [verify, authenticated]);

  useEffect(() => {
    if (!session) return;
    const expiresIn = session.jwtMeta.expiresAt * 1000 - Date.now();
    const timer = setTimeout(() => void verify(), Math.max(1000, Math.min(expiresIn + 250, 60_000)));
    return () => clearTimeout(timer);
  }, [session, verify]);

  async function signIn() {
    if (manual.current) return;
    manual.current = true;
    setBusy(true);
    setError(null);
    try {
      await checkingRequest.current;
      const current = await authService.signIn();
      if (current?.authenticated) {
        setRetryAt(0);
        setSession(current);
      }
      if (Platform.OS === 'web') return;
    } catch (failure) {
      showError(failure.code || 'network', failure.retryAfter);
    }
    manual.current = false;
    setBusy(false);
  }

  async function signOut() {
    if (manual.current) return false;
    manual.current = true;
    setBusy(true);
    setError(null);
    try {
      await checkingRequest.current;
      await authService.signOut();
      setSession(null);
      return true;
    } catch {
      setError('network');
      return false;
    } finally {
      manual.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthContext.Provider value={{ session, checking, busy, error, retryAt, showError, signIn, signOut, verify }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
