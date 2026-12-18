import { ActivityIndicator, Image, Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, space } from '../theme/theme';

export default function GoogleSignInButton({ busy, seconds, onPress }) {
  const disabled = busy || seconds > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, disabled && styles.disabled, pressed && styles.pressed]}
    >
      {busy ? <ActivityIndicator color={colors.brand} /> : (
        <Image accessibilityIgnoresInvertColors source={require('../../assets/google-mark.png')} style={styles.icon} />
      )}
      <Text style={styles.label}>{busy ? 'Signing in…' : seconds ? `Retry in ${seconds}s` : 'Sign in with Google'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: colors.card, minHeight: 50, borderRadius: radius.sm, borderWidth: 1, borderColor: '#747775', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md },
  disabled: { opacity: 0.65 },
  pressed: { backgroundColor: colors.tint },
  label: { color: '#1F1F1F', fontSize: 15, fontWeight: '600' },
  icon: { width: 19, height: 19 },
});
