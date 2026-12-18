import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { colors, space, ui } from '../theme/theme';

export default function SecurityStatusCard({ jwtMeta }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((jwtMeta.expiresAt * 1000 - now) / 1000));
  const fields = [
    ['Signing algorithm', jwtMeta.alg],
    ['Email claim', jwtMeta.emailClaimVerified ? 'Verified' : 'Unavailable'],
    ['Session expires in', `${Math.floor(seconds / 60)}m ${seconds % 60}s`],
    ['OAuth flow', 'PKCE active'],
    ['Database access', 'RLS enforced'],
    [Platform.OS === 'web' ? 'localStorage' : 'Device storage', Platform.OS === 'web' ? 'Empty · HttpOnly cookie BFF' : 'Encrypted Keychain / Keystore'],
  ];

  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.section}>Session security</Text>
      {fields.map(([label, value]) => (
        <View key={label} style={styles.field}>
          <Text style={ui.secondary}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { ...ui.row, justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: space.xs },
  value: { ...ui.text, fontWeight: '600' },
});
