import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, space, ui } from '../theme/theme';

export default function LoadingView() {
  return (
    <View style={styles.container} accessibilityState={{ busy: true }}>
      <ActivityIndicator color={colors.brand} size="large" />
      <Text style={ui.secondary}>Verifying your session…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { ...ui.page, alignItems: 'center', justifyContent: 'center', gap: space.sm },
});
