# ecom-api

REST API for Ecom Manager, the inventory system for an online seller on Meesho, Flipkart, Amazon and Myntra.
NestJS 12, Prisma 7, PostgreSQL 17, Swagger, JWT.

The web app lives in the sibling repo `ecom-web`. Architecture rules are in `../CLAUDE.md`.

## Run it locally

Requirements: Node.js 22.12+ and Docker.

```bash
npm install
cp .env.example .env          # set JWT_ACCESS_SECRET (the command is in the file)
npm run db:up                 # PostgreSQL on localhost:5433, Adminer on http://localhost:8081,
                              # Mailpit (catches every email, e.g. reset links) on http://localhost:8025
npm run db:migrate            # create the tables
npm run db:seed               # the admin panel login (admin@ecom.local / Admin@12345), nothing else
npm run admin:add -- --email you@example.com   # another admin, or a new password for one (asks for it)

npm run dev                   # starts the database if needed, then the API on http://localhost:4000/api
```

Swagger is at http://localhost:4000/docs.
Businesses (firms) and their logins are added in the admin panel at http://localhost:3100/admin, never by a command.
Each firm has its own logins and sees only its own data. There is no sign-up. "Forgot password?" emails land in Mailpit.
`npm run db:down` stops the database.

## Deploy (Vercel + Neon)

The API runs as a Vercel project in Singapore (`sin1`, set in `vercel.json`) next to a Neon Postgres database.
Production builds apply new migrations first (`npm run db:deploy`), so a deploy never needs a manual migrate.

1. The database is the Neon project linked in `.neon` (branch `production`, Singapore); `neon.ts` holds its policy.
   `neon env pull` writes its addresses to the git-ignored `.env.neon` (`envFiles` in `neon.ts`). Never put them in
   `.env`: that is the local database, and Prisma would send local migrations to the live one.
2. In Vercel, import this repo as its own project. Add these in Settings → Environment Variables (Production), then
   deploy:

   | Setting | Value |
   |---|---|
   | `DATABASE_URL` | Neon's pooled address (`-pooler` in the host), used by the app |
   | `DATABASE_URL_UNPOOLED` | Neon's direct address, used by migrations during the build |
   | `JWT_ACCESS_SECRET` | a new random value, never the local one: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
   | `WEB_APP_URL` | the web app's `https://` address (reset links point there; the API won't start without https) |
   | `TRUST_PROXY` | `true` |
   | `SWAGGER_ENABLED` | `false`, unless you want docs at `/docs` |
   | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` | all five, or product photos are turned off (Vercel's disk doesn't keep files) |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | the mailbox that sends reset emails; without `SMTP_HOST` "Forgot password?" is hidden. Port 465 needs `SMTP_SECURE=true` |

   Optional, with local defaults: `MAX_LOGIN_DEVICES` (3), `JWT_ACCESS_TTL_MINUTES` (15), `REFRESH_TOKEN_TTL_DAYS` (30).
   Leave `CORS_ORIGINS` and `COOKIE_SECURE` empty. A changed setting takes effect after a redeploy.
3. Create the first admin login once, from this folder, with Neon's **unpooled** address (PowerShell):

   ```powershell
   $env:DATABASE_URL = "<DATABASE_URL_UNPOOLED from .env.neon>"
   $env:NODE_ENV = "production"
   $env:SEED_ADMIN_EMAIL = "you@example.com"
   $env:SEED_ADMIN_PASSWORD = "<a strong password>"
   npm run db:seed
   ```

   Close that terminal afterwards so the next local command doesn't touch the live database.
   `npm run admin:add` works the same way for another admin or a forgotten password.
4. Deploy `ecom-web` with `API_URL` set to this project's address, put the web address in `WEB_APP_URL` here, and
   redeploy. Then add the firms and their logins at `<web address>/admin`.

## Checks

```bash
npm run lint && npm run typecheck && npm run build
```

GitHub Actions runs the same checks on every push (`.github/workflows/ci.yml`).
