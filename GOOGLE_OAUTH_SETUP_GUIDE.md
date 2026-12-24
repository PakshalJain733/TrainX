# TrainX — Google OAuth Configuration Guide (Google Calendar & Meet)

> **Note:** Read-only setup guide derived from `Backend/src/utils/googleMeet.js`, `Backend/src/routes/googleAuth.routes.js`, and `Backend/src/app.js`. No credentials or secret values are included.

---

## 1. Exact Production Backend Base URL & Redirect URI
The codebase references **two** backend deployment hosts (frontend is `https://trainingportal.getflytechnologies.com`):
- **GetFly VPS Backend (Primary):** `https://api.trainingportal.getflytechnologies.com` *(from `Backend/.env.example` `JWT_ISSUER` and `Frontend/src/utils/api.js:21,50`)*
- **Render Backend (Vercel rewrite target):** `https://trainx-6w8m.onrender.com` *(from `vercel.json`, `Frontend/vercel.json`, and `Frontend/src/utils/api.js:31,53`)*

> **Important mismatch found:** `googleMeet.js:41` has a hardcoded fallback of `https://trainingportal.getflytechnologies.com/api/google/auth/callback` (**missing `api.`**). Always set `GOOGLE_REDIRECT_URI` **explicitly** in `Backend/.env` rather than relying on the fallback.

Add the exact backend callback URL under **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID → Authorized redirect URIs**:

- **Production (GetFly VPS Backend):**
  ```
  https://api.trainingportal.getflytechnologies.com/api/google/auth/callback
  ```
- **Production (Render Backend, if OAuth runs on Render):**
  ```
  https://trainx-6w8m.onrender.com/api/google/auth/callback
  ```
- **Local Development:**
  ```
  http://localhost:5000/api/google/auth/callback
  ```
  *(Replace `5000` with your backend `PORT` if different.)*

### Why both `/api/google/auth/callback` and `/api/v1/google/auth/callback` exist
`Backend/src/app.js` mounts the **exact same** `googleAuthRoutes` router twice:
- Line 296: `app.use('/api/google/auth', googleAuthRoutes)`
- Line 300: `app.use('/api/v1/google/auth', googleAuthRoutes)`

`Backend/.env.example` and `googleMeet.js` both standardize on **`/api/google/auth/callback`**, so register `/api/google/auth/callback` and set `GOOGLE_REDIRECT_URI` to match it character-for-character.

---

## 2. Exact OAuth Scopes Required
Defined in `Backend/src/utils/googleMeet.js`:
```
https://www.googleapis.com/auth/calendar.events
https://www.googleapis.com/auth/calendar
https://www.googleapis.com/auth/userinfo.email
```
- `calendar.events` — **necessary** to create, patch (reschedule), and delete Calendar events with Meet links.
- `userinfo.email` — **necessary** for `oauth2.userinfo.get()` to retrieve and display the linked Google email.
- `calendar` — **broader than strictly required** (full calendar management/ACL access), though currently requested by `SCOPES`. Add all 3 to your **OAuth consent screen** while using the current code unchanged.

---

## 3. Required Google Cloud Console APIs
Enable the following in **APIs & Services → Library**:
1. **Google Calendar API** — required for creating, updating (rescheduling), and deleting events and generating Google Meet conference links (`conferenceDataVersion: 1`).
2. **OAuth consent screen** — configure as *External* (or *Internal* for Google Workspace orgs). While in *Testing* mode, add every TrainX admin/mentor Google email under **Test users**.

---

## 4. Authorized JavaScript Origins
The backend uses the **server-side Authorization Code flow** (redirect-based), so Authorized JavaScript origins are not strictly required for token exchange. If you configure them in Google Cloud Console, add:
- Production: `https://trainingportal.getflytechnologies.com`
- Local Dev (optional): `http://localhost:5173`

---

## 5. Exact Environment Variable Names & Formats (`Backend/.env`)
Add these keys to `Backend/.env` (never commit real values to Git):

```env
GOOGLE_CLIENT_ID=<your-oauth-client-id>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<your-oauth-client-secret>
GOOGLE_REDIRECT_URI=https://api.trainingportal.getflytechnologies.com/api/google/auth/callback
```

Optional system-level fallback (not required when admins/mentors connect individually):
```env
GOOGLE_REFRESH_TOKEN=<optional-system-refresh-token>
```

> **Important:** The existing `GOOGLE_CALENDAR_API_KEY` cannot perform OAuth2 Calendar writes or generate Google Meet links — OAuth2 Client ID & Client Secret are required.

---

## 6. How OAuth Callback & Token Storage Work
1. Admin clicks **Connect Google Calendar** on `/admin/live-sessions` (or mentor on `/mentor/live-sessions` / `/mentor/profile`).
2. Frontend sends an authenticated `POST /api/google/auth/initiate` with `{ returnTo: window.location.pathname }`.
3. Backend verifies the JWT (`authenticateToken`) and role allowlist (`super_admin`, `college_admin`, `mentor`, `trainer`, `coordinator`), derives `userId` strictly from `req.user`, and creates an **HMAC-SHA256 signed `state`** containing `{ userId, returnTo, iat, nonce }` (15-minute expiry).
4. Backend returns `{ success: true, authUrl }` requesting `access_type: 'offline'` and `prompt: 'consent'` so Google issues a `refresh_token`.
5. Browser redirects to Google Consent → Google redirects back to `GET /api/google/auth/callback?code=...&state=...`.
6. `handleAuthCallback` verifies the signed `state` using `crypto.timingSafeEqual`, checks the 15-minute TTL, exchanges `code` for tokens, fetches the linked Google email via `oauth2.userinfo.get()`, and stores tokens in:
   - `user_oauth_tokens` (`user_id`, `provider='google'`, `email`, `refresh_token`, `access_token`, `expiry_date`)
   - Mirrors `google_calendar_email` and `google_refresh_token` in `users`.
7. Tokens are **never** exposed to the frontend; only `{ connected, email }` status is returned.

---

## 7. How to Connect Google Calendar as a TrainX Administrator
1. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in `Backend/.env` and restart the backend server.
2. Log in to TrainX as a **College Admin** or **Super Admin**.
3. Open **Academics & Practice → Online Sessions** (`/admin/live-sessions`).
4. Click **Connect Google Calendar**.
5. Choose your Google account, grant the Calendar & Email permissions, and wait for the redirect back to `/admin/live-sessions?google_connected=true&email=...`.
6. Confirm the green banner reads **Google Calendar Connected** with your Google email address.

---

## 8. How to Verify Successful Connection & Token Refresh
1. **Connection status check:** Call `GET /api/google/auth/user-status` (authenticated) — should return `{ success: true, connected: true, email: "<your-email>" }`.
2. **System credential check:** Call `GET /api/google/auth/status` — should return `configured: true`, `hasCredentials: true`, `credentialSource: "env"`.
3. **End-to-end Meet test:** Schedule a test session targeting 1 test student email on `/admin/live-sessions`. Confirm:
   - Event appears on your Google Calendar in **Asia/Kolkata (IST)** timezone with a real `https://meet.google.com/...` link.
   - Test student receives the email **`New Online Training Session Scheduled – TrainX`** with a working **`JOIN GOOGLE MEET`** button.
4. **Reschedule & Cancel test:** Reschedule the test session (confirm same Calendar event updates and Meet URL is preserved), then cancel it (confirm Calendar event is removed and cancellation email arrives once).
5. **Token refresh:** `googleMeet.js` initializes the OAuth2 client using the stored `refresh_token`. `googleapis` automatically exchanges the `refresh_token` for a fresh `access_token` whenever it expires — no manual re-login is needed unless the token is revoked or the OAuth app stays in Google's *Testing* mode (in Testing mode, refresh tokens expire after **7 days**).

---

## 9. How to Disconnect or Revoke Access Safely
- **Actual behaviour of `POST /api/google/auth/disconnect`:** `disconnectUserOAuthToken(userId)` in `googleMeet.js:178–193` **only deletes TrainX's locally stored tokens** (`DELETE FROM user_oauth_tokens` and clears `users.google_calendar_email` / `users.google_refresh_token`). It does **NOT** call Google's OAuth revocation endpoint (`https://oauth2.googleapis.com/revoke`).
- **Full revocation on Google's side:** To invalidate the refresh token with Google itself, visit [Google Account Third-Party Access](https://myaccount.google.com/permissions), find your TrainX OAuth app, and click **Remove Access**.
