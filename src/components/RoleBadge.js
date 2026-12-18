import { StyleSheet, Text } from 'react-native';
import { colors, radius } from '../theme/theme';

export default function RoleBadge({ role }) {
  return <Text style={[styles.badge, role === 'admin' && styles.admin]}>{role === 'admin' ? 'ADMIN' : 'USER'}</Text>;
}

const styles = StyleSheet.create({
  badge: { color: colors.muted, backgroundColor: colors.surface, fontSize: 11, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  admin: { color: colors.deep, backgroundColor: colors.tint },
});
