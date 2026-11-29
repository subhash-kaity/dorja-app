# Dorja

Quick commerce platform (customer, admin, delivery boy) on Next.js and Supabase.

## Status

- `supabase/schema.sql`: full PostgreSQL schema. Run it once in the Supabase SQL Editor.
- Customer site: Home (search, categories, best sellers) and Food (opening hours, menu), both read live data.
- Not built yet: login by OTP, cart, checkout and payment, tracking, admin panel, delivery boy panel.

## Run locally

```
npm install
cp .env.example .env.local   # then fill in the two Supabase values
npm run dev
```

## Deploy on Vercel

1. Import this repository in Vercel.
2. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` under Environment Variables.
3. Deploy.
