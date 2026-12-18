# HB+ Portal

I built HB+ Portal for the HB+ IT internship assessment. The same JavaScript screens run in a browser and in Expo builds for Android and iOS. Anyone with a verified Google account on the configured domain can sign in. The default domain is `hbplus.fit`. The dashboard shows your profile and session status. Administrators can change user roles and review access activity.

## Live Demo
- **Web App:** https://hb-plus-fit.netlify.app
- **Privacy Policy:** https://hb-plus-fit.netlify.app/privacy.html

```mermaid
flowchart LR
  Web["Browser · Expo Router"] -->|"HttpOnly cookies"| BFF["Express BFF"]
  BFF -->|"PKCE / user JWT"| Auth["Supabase Auth"]
  Native["Android / iOS · Expo Router"] -->|"PKCE / encrypted device storage"| Auth
  Auth --> Google["Google OAuth"]
  Auth --> Hook["Before User Created hook"]
  BFF -->|"User JWT"| DB["PostgreSQL · RLS"]
  Native -->|"User JWT"| DB
  Hook --> DB
```

| Choice                           | Why I used it                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Expo Router and React Native Web | One route tree and layout library for the web and both native apps.                                                                            |
| Express and `serverless-http`    | The browser API stays the same on Netlify and a regular Node host. Express owns the cookies and the OAuth code exchange.                       |
| Supabase Auth and PostgreSQL     | Google sign-in, PKCE, JWKS, a signup hook, and database policies that apply even to direct API calls.                                          |
| SecureStore and AsyncStorage     | The native session can exceed what device key storage accepts as a single value. The app encrypts the session and keeps the key on the device. |
| Jest and Supertest               | I can exercise the redirect, cookies, JWT verification and role checks without a Google client or a live database.                             |

## Screenshots

### Blocked Non-Domain Sign-In (`@gmail.com`)

With domain restriction locked to `@hbplus.fit`, personal Google accounts are rejected by the Supabase `before_user_created` Auth Hook and redirected back with the required error message.

![HB+ Portal login screen showing the domain restriction error message](docs/screenshots/login-error.png)

### Protected Dashboard & Admin View (Local Test Pass)

Captured locally by temporarily switching `ALLOWED_DOMAIN` and `public.allowed_email_domains` to `gmail.com` to verify the protected Dashboard, `ES256` / `HttpOnly` cookie session metadata, Admin User Directory, and masked Access Audit Log before locking the app back to `hbplus.fit`.

![HB+ Portal dashboard with profile, session security status, User Directory, and masked access audit log](docs/screenshots/dashboard.png)

## Run locally

Install Node 22 and run `npm ci` from this directory. PowerShell users can use `npm.cmd` or `npx.cmd` if their execution policy blocks npm’s PowerShell wrapper.

PowerShell

```powershell
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Bash on macOS or Linux

```bash
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Put the generated value in `COOKIE_SECRET` and fill in the Supabase URL and publishable key. The older anon key works through the corresponding fallback variables. Variables starting with `EXPO_PUBLIC_` are embedded in the app, so keep privileged credentials and Google’s client secret out of them.

1. Run `supabase/schema.sql` in the Supabase SQL Editor. Enable the Postgres Before User Created hook and select `public.before_user_created`.
2. Create a Google OAuth Web application. Its authorized redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`. Set the Google client ID and secret in the Supabase Google provider settings. Use an ES256 or RS256 JWT signing key in Supabase.
3. Set the Supabase Site URL to the portal URL and add its callback. Local split-origin development uses `http://localhost:3000/api/auth/callback?state=*` if the API origin differs from the Site URL. Add `hbplusauth://auth/callback` for development and installed native builds. Use `localhost` consistently on both local ports. The `state` query parameter is generated per login.
4. Start `npm run server` and `npm run web` in separate terminals. Open `http://localhost:8081`. For a same-origin local preview, set both origins to `http://localhost:3000`, clear `ALLOWED_CORS_ORIGINS` and `EXPO_PUBLIC_API_URL`, build with `npm run build`, then restart the API.
5. After an eligible user signs in once, promote them in the SQL Editor with `update public.profiles set role = 'admin' where email = 'your-admin@hbplus.fit';`. Sign in again or refresh the dashboard.

For native OAuth, run `npx expo run:android` with Android Studio and an emulator or device. On macOS, run `npx expo run:ios` with Xcode. Use `npx expo start --dev-client` for later development sessions. Expo Go can preview the login screen but cannot receive the custom OAuth redirect. [Expo authentication guide](https://docs.expo.dev/guides/authentication/)

## How access works

The database hook checks the normalized address before creating a first-time account. The web callback and native adapter repeat the exact domain check after Google sign-in. The code checks the full domain after the single `@` and verifies the email through Supabase. Google’s `hd` hint plays no part in authorization. PostgreSQL checks the domain, Google provider, active session and role on protected queries.

On web, the BFF ties a short-lived signed cookie to the callback state and PKCE verifier. It exchanges the code and writes access and refresh cookies. The browser sends them automatically, and the BFF returns the profile and display-safe JWT metadata. Both browser storage areas stay empty. The BFF verifies asymmetric signatures against JWKS, checks the authenticated user and confirms that the session still exists. Legacy HS256 uses Supabase Auth to validate the token. Native uses Supabase’s PKCE client and stores authenticated ciphertext in AsyncStorage with its key in Keychain or Keystore. [Supabase PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) · [Supabase signing keys](https://supabase.com/docs/guides/auth/signing-keys)

The profile row is the source of roles. PostgreSQL policies limit standard users to their own profile. A trigger serializes role changes, protects the last administrator, and records changes in the same transaction. The signup hook records masked rejection events using the hook role’s grants. The BFF also emits masked warnings and revokes sessions when existing accounts are blocked.

Five domain rejections within two minutes start a 30-second cooldown. The web counter is signed and held in a cookie, and native records it on the device. Both counters can be reset by clearing client state. Express also limits API traffic per IP. Its in-memory limits reset at Netlify cold starts and are per instance, so configure Supabase Auth’s own rate limits as well. The Express deployment assumes one trusted proxy in front of the application. [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)

### Review without an @hbplus.fit account

First try a Gmail account against the default setup. The expected message is **Access restricted. Please login using your official domain email.** For a successful test, use a separate Supabase project, activate `gmail.com` using the snippet in `schema.sql`, and set both `ALLOWED_DOMAIN` and `EXPO_PUBLIC_ALLOWED_DOMAIN` to `gmail.com`. Restart the server and Expo or rebuild the web export. Add the account as a Google test user if the OAuth app is in testing mode. Remove the temporary database domain and restore both variables to `hbplus.fit` before any production build.

## Deploy

**Netlify.** Import this repository and use the checked-in `netlify.toml`. Set `NODE_ENV=production` for the Functions scope, the Supabase URL and publishable key, and a fresh `COOKIE_SECRET`. Set both `WEB_ORIGIN` and `API_ORIGIN` to the deployed HTTPS origin. Leave CORS and the public API URL unset; the browser calls `/api` on its own origin. Set the Supabase Site URL to the same HTTPS origin. If the callback has a different origin from the Site URL, allow the specific `/api/auth/callback?state=*` URL. Verify `/api/health` returns JSON and that the callback issues secure cookies. The API rewrite appears before the SPA fallback in both files because Netlify reads `_redirects` first. [Netlify redirect ordering](https://docs.netlify.com/manage/routing/redirects/overview/#rule-processing-order)

**Docker, Render, Railway or VPS.** Run `docker build -t hbplus-auth-app .` and supply the same API environment at runtime. On a regular Node host, the build command is `npm ci && npm run build` and the start command is `npm run server`. Set both origins to the public HTTPS endpoint and let the host supply `PORT`. The standalone process serves `dist/` alongside the API. Use the host’s reverse proxy or your own HTTPS proxy on a VPS.

## Project layout

| Path                               | Contents                                                       |
| ---------------------------------- | -------------------------------------------------------------- |
| `app/`                             | Router screens, native callback route and protected layout.    |
| `src/`                             | Shared UI, auth context, theme and platform-specific adapters. |
| `server/` and `netlify/functions/` | Express API, standalone entry and Netlify adapter.             |
| `supabase/schema.sql`              | Tables, Google signup hook, policies, and role protection.     |
| `public/`                          | Static-host fallback and response headers.                     |
| `__tests__/`                       | Validation, cooldown, masking and API tests.                   |

## Checks

```bash
npm test
npx expo install --check
npx expo export --platform web
```

For a live check, try a direct logged-out visit to `/dashboard`, cancel a Google login, exercise the five-attempt cooldown, and test both roles. In DevTools, confirm that Local Storage and Session Storage are empty and that `hb_at` and `hb_rt` are HttpOnly, Secure on HTTPS, and SameSite=Lax. Sign out and revisit `/dashboard` to verify the guard.

## Screenshots

- Login error — `docs/screenshots/login-error.png`
- Dashboard — `docs/screenshots/dashboard.png`
- DevTools cookies — `docs/screenshots/devtools-cookies.png`
