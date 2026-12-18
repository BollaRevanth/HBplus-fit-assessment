import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AdminPanel from '../../src/components/AdminPanel';
import AuditLogCard from '../../src/components/AuditLogCard';
import BrandLogo from '../../src/components/BrandLogo';
import ErrorBanner from '../../src/components/ErrorBanner';
import RoleBadge from '../../src/components/RoleBadge';
import SecurityStatusCard from '../../src/components/SecurityStatusCard';
import { useAuth } from '../../src/context/AuthContext';
import { config } from '../../src/lib/config';
import { breakpoints, colors, radius, space, ui } from '../../src/theme/theme';

const platformLabels = {
  web: 'Web · HttpOnly Cookie',
  android: 'Android · Encrypted Keystore',
  ios: 'iOS · Encrypted Keychain',
};

export default function Dashboard() {
  const { session, signOut, busy, error, verify } = useAuth();
  const { user, profile, platform, jwtMeta } = session;
  const { width } = useWindowDimensions();
  const wide = width >= breakpoints.desktop;
  const router = useRouter();
  const [revision, setRevision] = useState(0);
  const [failedAvatar, setFailedAvatar] = useState('');
  const refreshRole = useCallback(() => { void verify(); }, [verify]);
  const name = user.fullName || user.email.split('@')[0];
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase() || 'HB';
  const avatar = /^https:\/\/(?:[a-z0-9-]+\.)+googleusercontent\.com\//i.test(user.avatarUrl || '') ? user.avatarUrl : null;

  async function logout() {
    if (await signOut()) router.replace('/login');
  }

  function roleChanged() {
    setRevision(current => current + 1);
    refreshRole();
  }

  return (
    <SafeAreaView style={ui.page}>
      <ScrollView contentContainerStyle={styles.viewport} keyboardShouldPersistTaps="handled">
        <View style={styles.container}>
          <View style={styles.header}>
            <BrandLogo compact />
            <View style={styles.headerActions}>
              <Text style={styles.chip}>{platformLabels[platform]}</Text>
              <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={logout} style={styles.logout}>
                {busy && <ActivityIndicator color={colors.brand} />}
                <Text numberOfLines={1} style={styles.logoutLabel}>{busy ? 'Signing out…' : 'Sign out'}</Text>
              </Pressable>
            </View>
          </View>
          {error === 'network' && <ErrorBanner>Unable to sign out. Please check your connection and try again.</ErrorBanner>}
          <Text accessibilityRole="header" style={ui.title}>Dashboard</Text>
          <View style={[styles.grid, wide && styles.wide]}>
            <View style={styles.column}>
              <View style={ui.card}>
                <Text accessibilityRole="header" style={ui.section}>Your profile</Text>
                <View style={ui.row}>
                  {avatar && avatar !== failedAvatar ? (
                    <Image source={{ uri: avatar }} onError={() => setFailedAvatar(avatar)} style={styles.avatar} />
                  ) : <View style={styles.avatar}><Text style={styles.initials}>{initials}</Text></View>}
                  <View style={styles.identity}>
                    <Text style={styles.name}>{name}</Text>
                    <Text style={ui.secondary}>{user.email}</Text>
                  </View>
                </View>
                <View style={ui.row}>
                  <Text style={styles.chip}>Authorized @{config.allowedDomain} accounts</Text>
                  <RoleBadge role={profile.role} />
                </View>
                <Text style={ui.caption}>Last sign-in · {profile.last_login_at ? new Date(profile.last_login_at).toLocaleString() : 'Unavailable'}</Text>
              </View>
              {profile.role === 'admin' ? <AdminPanel onChange={roleChanged} onAccessChanged={refreshRole} /> : (
                <View style={ui.card}>
                  <Text accessibilityRole="header" style={ui.section}>Standard User Access</Text>
                  <Text style={ui.secondary}>You can view your profile and session details. Administrators manage user roles and review access activity.</Text>
                </View>
              )}
            </View>
            <View style={styles.column}>
              <SecurityStatusCard jwtMeta={jwtMeta} />
              {profile.role === 'admin' && <AuditLogCard revision={revision} onAccessChanged={refreshRole} />}
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  viewport: { alignItems: 'center', paddingTop: space.md, paddingBottom: space.xl, flexGrow: 1 },
  container: { width: '100%', maxWidth: 1180 + 2 * space.md, paddingHorizontal: space.md, gap: space.lg },
  header: { ...ui.row, justifyContent: 'space-between', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.md },
  headerActions: { ...ui.row, maxWidth: '100%' },
  logout: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    gap: space.xs, minHeight: 40, paddingHorizontal: space.sm,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm,
  },
  logoutLabel: { color: colors.brand, fontWeight: '700', fontSize: 14 },
  chip: { ...ui.caption, color: colors.deep, fontWeight: '700', backgroundColor: colors.tint, borderRadius: radius.pill, paddingVertical: 5, paddingHorizontal: 9, overflow: 'hidden' },
  grid: { gap: space.md },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flex: 1, minWidth: 0, gap: space.md },
  avatar: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint },
  identity: { flex: 1, minWidth: 135, gap: 2 },
  initials: { fontSize: 19, color: colors.brand, fontWeight: '700' },
  name: { fontSize: 18, color: colors.ink, fontWeight: '700' },
});
