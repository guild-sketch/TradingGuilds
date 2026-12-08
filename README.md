# Trading Journal

A private trade log for MES and MNQ micro futures, built around the fractal model.

- **Next.js** on **Vercel**, **Supabase** for login, Postgres and screenshot storage.
- Every table has row-level security: each user sees only their own trades. No trade data lives in this repo.

## Setup
1. Create a Supabase project and run `supabase/migrations/0001_journal.sql` in its SQL editor.
2. In Supabase → Authentication, create your user, then turn off public sign-ups.
3. Link Supabase to the Vercel project (Vercel Marketplace), which sets the env vars in `.env.example`.
4. `npm install && npm run dev`. Tests: `npm test`.
