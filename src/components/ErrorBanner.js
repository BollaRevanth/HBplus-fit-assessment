import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme/theme';

export default function ErrorBanner({ children }) {
  if (!children) return null;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.banner}>
      <Text style={styles.message}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { padding: space.sm, backgroundColor: colors.errorTint, borderWidth: 1, borderColor: '#FECACA', borderRadius: radius.sm },
  message: { color: '#991B1B', fontSize: 14, lineHeight: 20 },
});
