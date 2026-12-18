import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { authService } from '../lib/authService';
import { colors, radius, space, ui } from '../theme/theme';
import ErrorBanner from './ErrorBanner';
import RoleBadge from './RoleBadge';

export default function AdminPanel({ onChange, onAccessChanged }) {
  const [profiles, setProfiles] = useState(null);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      setProfiles(await authService.profiles());
    } catch (failure) {
      setError('The user directory is unavailable.');
      if ([401, 403].includes(failure.status) || failure.code === 'forbidden') onAccessChanged();
    }
  }

  useEffect(() => { void load(); }, []);

  async function change(profile) {
    if (pending) return;
    const role = profile.role === 'admin' ? 'user' : 'admin';
    const previous = profiles;
    setPending(profile.id);
    setError('');
    setNotice('');
    setProfiles(profiles.map(row => row.id === profile.id ? { ...row, role } : row));
    try {
      const updated = await authService.changeRole(profile.id, role);
      if (!updated) throw new Error('Profile missing');
      setProfiles(current => current.map(row => row.id === profile.id ? updated : row));
      setNotice(`Role updated to ${role}.`);
      onChange();
    } catch (failure) {
      setProfiles(previous);
      setError(failure.code === 'last_admin'
        ? 'The last admin must keep their role. Promote another user first.'
        : 'The role change failed. Please try again.');
      if ([401, 403].includes(failure.status) || failure.code === 'forbidden') onAccessChanged();
    } finally {
      setPending(null);
    }
  }

  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.section}>User Directory</Text>
      <ErrorBanner>{error}</ErrorBanner>
      {Boolean(notice) && <Text accessibilityLiveRegion="polite" style={ui.secondary}>{notice}</Text>}
      {!profiles && !error && <ActivityIndicator color={colors.brand} />}
      {!profiles && Boolean(error) && <Pressable accessibilityRole="button" onPress={load}><Text style={styles.action}>Reload directory</Text></Pressable>}
      {profiles?.length === 0 && <Text style={ui.secondary}>No user profiles yet.</Text>}
      {profiles?.map(profile => (
        <View key={profile.id} style={styles.entry}>
          <View style={styles.identity}>
            <Text style={ui.text}>{profile.full_name || profile.email}</Text>
            {Boolean(profile.full_name) && <Text style={ui.caption}>{profile.email}</Text>}
          </View>
          <RoleBadge role={profile.role} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Change role for ${profile.email}`}
            accessibilityState={{ disabled: Boolean(pending), busy: pending === profile.id }}
            disabled={Boolean(pending)}
            onPress={() => void change(profile)}
            style={[styles.button, pending && styles.disabled]}
          >
            <Text style={styles.action}>{pending === profile.id ? 'Saving…' : profile.role === 'admin' ? 'Make user' : 'Make admin'}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { ...ui.row, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm },
  identity: { flex: 1, minWidth: 130 },
  button: { padding: space.xs, minHeight: 36, justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.surface },
  action: { fontSize: 13, color: colors.brand, fontWeight: '700' },
  disabled: { opacity: 0.65 },
});
