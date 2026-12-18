export function jwtMeta(claims, alg) {
  return {
    alg,
    issuer: claims.iss,
    issuedAt: claims.iat,
    expiresAt: claims.exp,
    expiresInSeconds: Math.max(0, claims.exp - Math.floor(Date.now() / 1000)),
    emailClaimVerified: true,
    storageMode: 'httpOnlyCookie',
  };
}
