# 破產及公司清盤 Quiz PWA

Hong Kong bankruptcy (Cap. 6 series) and company winding-up (Cap. 32 series) quiz PWA. Binary images are stored as .b64 text and decoded by build.mjs during deployment.

## Admin reporting (v4.5.0)

Participants report nickname / play times / progress / scores to
`api/report.js`; the admin views them at `/admin.html` (backed by
`api/admin.js`). One-time Vercel setup:

1. In the Vercel project, add the free **Upstash Redis** storage
   (Storage tab → Create → Upstash Redis) and connect it to this
   project. This injects `KV_REST_API_URL` / `KV_REST_API_TOKEN`
   (or the `UPSTASH_REDIS_REST_*` pair — both are supported).
2. In Project Settings → Environment Variables, add
   `ADMIN_PASSWORD` with a password only the admin knows.
3. Redeploy (push to `main` or Redeploy in the dashboard).
4. Open `https://bankruptcy-quiz-pwa.vercel.app/admin.html` and
   sign in with that password.

No password or token is stored in this repo. Without the env vars,
`/api/report` returns 503 and the quiz simply plays on without
reporting.
