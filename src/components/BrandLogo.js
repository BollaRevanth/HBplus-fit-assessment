import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space, ui } from '../theme/theme';

export default function BrandLogo({ compact = false }) {
  return (
    <View style={ui.row} accessible accessibilityLabel="HB+ Internal Staff Portal">
      <View style={[styles.mark, compact && styles.small]}>
        <Text style={styles.markLabel}>HB<Text style={styles.plus}>+</Text></Text>
      </View>
      <View style={styles.lockup}>
        <Text style={styles.label}>{compact ? 'HB+ Staff Portal' : 'Internal Staff Portal'}</Text>
        <Text style={ui.caption}>Internal Workspace</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { backgroundColor: colors.deep, width: 52, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  small: { width: 44, height: 44, borderRadius: radius.sm },
  markLabel: { color: '#fff', fontSize: 18, fontWeight: '800', letterSpacing: -1 },
  plus: { color: '#9DE5CB' },
  lockup: { gap: space.xs / 2 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '700' },
});
