# SentraScope

SentraScope is a full-stack environmental monitoring dashboard for India. It combines air quality, thermal fire, UV, CPCB, and urbanization data into one authenticated web app.

## Features

| Area | Description |
| --- | --- |
| Air quality | Live AQI data from WAQI and CPCB sources |
| Thermal hotspots | Active fire and heat anomaly data from NASA FIRMS |
| UV index | Location-based UV readings through OpenUV |
| Urbanization | Land-use and built-up area analysis with Google Earth Engine |
| Auth | Email/password accounts, JWT sessions, and email verification |
| Reports | Scheduled environmental report emails |
| Alerts | User-managed threshold settings |

## Tech Stack

- Frontend: React, Vite, TypeScript, Tailwind CSS, Leaflet
- Backend: Express, Node.js, TypeScript
- Database: Supabase Postgres with Drizzle schema definitions
- Auth: Custom email/password auth with bcrypt and JWT
- Email: Brevo transactional email
- API contracts: OpenAPI, Orval, Zod
- Workspace: pnpm monorepo

## Project Structure

```text
frontend/              React + Vite app
backend/               Express API server
database/              Drizzle schemas and Supabase SQL init script
shared/api-spec/       OpenAPI source
shared/api-zod/        Generated Zod types
shared/api-client-react/ Generated React Query client
scripts/               Development and maintenance scripts
```

## Local Setup

Install dependencies:

```bash
pnpm install
```

Create `.env` from the example file and fill in the required values:

```bash
cp .env.example .env
```

Required:

```bash
PORT=5000
DATABASE_URL=postgresql://...
SESSION_SECRET=your-long-random-secret
APP_URL=http://localhost:5173
```

Optional service keys:

```bash
WAQI_API_TOKEN=
NASA_FIRMS_MAP_KEY=
OPENUV_API_KEY=
INDIA_OGD_API_KEY=
BREVO_API_KEY=
BREVO_FROM_EMAIL=
BREVO_FROM_NAME=
GEE_SERVICE_ACCOUNT_KEY=
GEE_PROJECT_ID=
```

Initialize the Supabase tables by running `database/supabase-init.sql` in the Supabase SQL editor.

Start the backend:

```bash
pnpm --filter @workspace/api-server run dev
```

Start the frontend:

```bash
pnpm --filter @workspace/sentrascope run dev
```

Open `http://localhost:5173`.

## Useful Commands

```bash
pnpm run typecheck
pnpm run build
pnpm --filter @workspace/api-spec run codegen
pnpm --filter @workspace/db run push
```

## Email Verification

Signup creates an account and sends a verification link through Brevo. If Brevo rejects the email, the app now shows a delivery warning on the verification page and the backend logs the Brevo status/body.

Common Brevo checks:

- `BREVO_API_KEY` is active.
- `BREVO_FROM_EMAIL` is verified in Brevo.
- The sender domain is verified if using a custom domain.
- Transactional email is enabled on the Brevo account.
- The recipient is not blocked or suppressed.

## Troubleshooting

If API data is missing, check that the corresponding service key is present in `.env`. The app will still run without optional data keys, but affected dashboard panels may show limited data.

If database connection fails, verify `DATABASE_URL`. For local networks without IPv6 support, use a Supabase pooler connection string.

If email verification fails, check the backend logs for `Brevo email send failed` and confirm the Brevo sender/API settings.
