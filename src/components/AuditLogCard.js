import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { authService } from '../lib/authService';
import { colors, space, ui } from '../theme/theme';
import ErrorBanner from './ErrorBanner';

const labels = {
  LOGIN_SUCCESS: 'Signed in', LOGOUT: 'Signed out', DOMAIN_BLOCKED: 'Domain blocked', ROLE_CHANGED: 'Role changed',
};

export default function AuditLogCard({ revision, onAccessChanged }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setError(false);
    authService.auditLogs().then(value => {
      if (active) setRows(value);
    }).catch(failure => {
      if (!active) return;
      setError(true);
      if ([401, 403].includes(failure.status) || failure.code === 'forbidden') onAccessChanged();
    });
    return () => { active = false; };
  }, [revision, onAccessChanged]);

  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.section}>Access audit log</Text>
      {error && <ErrorBanner>Unable to load recent access activity.</ErrorBanner>}
      {!error && !rows && <ActivityIndicator color={colors.brand} />}
      {rows?.length === 0 && <Text style={ui.secondary}>No access events yet.</Text>}
      {rows?.map(row => (
        <View key={row.id} style={styles.entry}>
          <View style={ui.row}>
            <Text style={styles.event}>{labels[row.event_type]}</Text>
            <Text style={ui.caption}>{row.metadata?.platformKnown === false ? 'Provider' : row.platform}</Text>
          </View>
          <Text style={ui.secondary}>{row.email_masked} · {new Date(row.created_at).toLocaleString()}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { gap: space.xs / 2, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm },
  event: { ...ui.text, fontWeight: '600' },
});
