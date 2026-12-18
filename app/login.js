import { useEffect, useState } from 'react';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import BrandLogo from '../src/components/BrandLogo';
import ErrorBanner from '../src/components/ErrorBanner';
import GoogleSignInButton from '../src/components/GoogleSignInButton';
import LoadingView from '../src/components/LoadingView';
import { useAuth } from '../src/context/AuthContext';
import { messages } from '../src/lib/authErrors';
import { config } from '../src/lib/config';
import { colors, radius, space, ui } from '../src/theme/theme';

export default function Login() {
  const { checking, session, busy, error, retryAt, showError, signIn } = useAuth();
  const params = useLocalSearchParams();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [now, setNow] = useState(Date.now);
  const seconds = Math.max(0, Math.ceil((retryAt - now) / 1000));

  useEffect(() => {
    if (checking || !Object.hasOwn(messages, params.error)) return;
    showError(params.error, Math.min(120, Math.max(0, Number(params.retryAfter) || 0)));
    router.replace('/login');
  }, [checking, params.error, params.retryAfter, router, showError]);

  useEffect(() => {
    setNow(Date.now());
    if (!retryAt || retryAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [retryAt]);

  if (checking) return <LoadingView />;
  if (session) return <Redirect href="/dashboard" />;
  const message = error === 'rate_limited' && !seconds ? null : messages[error];

  return (
    <SafeAreaView style={ui.page}>
      <ScrollView contentContainerStyle={styles.center} keyboardShouldPersistTaps="handled">
        <View style={[ui.card, styles.card, width < 500 && styles.smallCard]}>
          <BrandLogo />
          <View style={styles.divider} />
          <View style={styles.intro}>
            <Text accessibilityRole="header" style={ui.title}>Sign in</Text>
            <Text style={ui.secondary}>Sign in with your official @{config.allowedDomain} Google account.</Text>
          </View>
          <Text style={styles.chip}>Restricted to @{config.allowedDomain} accounts</Text>
          <ErrorBanner>{message}</ErrorBanner>
          <GoogleSignInButton busy={busy} seconds={seconds} onPress={() => void signIn()} />
          <Text style={styles.note}>OAuth 2.0 PKCE · {Platform.OS === 'web' ? 'HttpOnly Cookie' : 'Encrypted Keystore'}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space.md },
  card: { width: '100%', maxWidth: 440, padding: space.xl, gap: space.lg, boxShadow: '0px 16px 48px rgba(15, 55, 45, 0.07)' },
  smallCard: { padding: space.lg },
  divider: { height: 1, backgroundColor: colors.border },
  intro: { gap: space.xs },
  chip: { alignSelf: 'flex-start', backgroundColor: colors.tint, color: colors.deep, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 11, overflow: 'hidden', fontSize: 12, fontWeight: '600' },
  note: { ...ui.caption, textAlign: 'center' },
});
