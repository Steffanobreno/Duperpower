# Woofers Dog Spa — app

Scheduling, routes and checkout for a mobile grooming business. Owner app (installable on the
phone) now; client online booking and SMS come next. Plan and decisions: `replica/`.

## Run locally

```bash
cp .env.example .env.local      # set DATABASE_URL
npm install
npm run db:migrate              # creates the tables
npm run db:seed                 # Woofers services, prices, hours and SMS texts
npm run dev                     # http://localhost:3000 → create the owner login
```

Checks: `npm run typecheck`, `npm run lint`, `npm run test:e2e` (needs the dev server and a
fresh database).

Each test in `tests/e2e/` says in its header what it needs. Run each on a fresh database right
after `slice.mjs` (tests change the data: one changes the owner's password, one locks the login
with wrong tries). A few need more:
- `app-open.mjs` and `offline.mjs`: a production build (`npm run build && npm start`). The dev
  server never prefetches, and it blocks its own files when opened from another address (the
  offline test's relay on 127.0.0.1:3099).
- `remove-client.mjs`: after `booking.mjs` too (Ana Silva comes from it).
- `report-card.mjs`: after `grooms.mjs`.
- Email tests (`abandoned-send-all`, `lifecycle`, `password-reset`, `receipts`): a local mail
  catcher (`SMTP_HOST`/`SMTP_PORT` on the server, its folder as `MAIL_DIR`).
- `billing`, `discounts`, `email-provider`, `google-maps`, `marketing`, `nearby`, `team-backup`,
  `repeat`: their fake servers or setup, as their headers say.

## Environment

| variable | needed | what for |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres (Supabase or Neon in production) |
| `DB_PREPARE` | optional | `1` turns prepared statements on for Neon's pooled URL (one round trip per query instead of two); `0` turns them off everywhere. Unset: on for direct URLs, off for `-pooler` ones |
| `GOOGLE_MAPS_API_KEY` | optional | address geocoding and the route map; restrict it to your domain |
| `APP_URL` | later | links sent to clients |
