import { StyleSheet } from 'react-native';

export const colors = {
  surface: '#F6F8F7', card: '#FFFFFF', border: '#E3E8E5', ink: '#0F172A', muted: '#475569',
  brand: '#0F766E', tint: '#E2F2ED', deep: '#133C36', error: '#DC2626', errorTint: '#FEF2F2',
};
export const space = { xs: 6, sm: 12, md: 18, lg: 24, xl: 32 };
export const radius = { sm: 8, md: 14, lg: 22, pill: 100 };
export const breakpoints = { desktop: 900 };

export const ui = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  title: { color: colors.ink, fontSize: 30, fontWeight: '700', letterSpacing: -0.8 },
  section: { color: colors.ink, fontSize: 19, fontWeight: '700', letterSpacing: -0.3 },
  text: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  secondary: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
});
