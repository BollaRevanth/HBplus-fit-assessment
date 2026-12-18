export const config = {
  allowedDomain: (process.env.EXPO_PUBLIC_ALLOWED_DOMAIN || 'hbplus.fit').trim().toLowerCase(),
  apiUrl: (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, ''),
};
