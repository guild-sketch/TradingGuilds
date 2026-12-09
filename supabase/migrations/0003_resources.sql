-- Phase 2: public resource guide (YouTube channels/videos, links) and glossary.
-- Anyone can read; only the signed-in owner can add, edit or delete.

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('channel', 'video', 'link')),
  url text not null,
  title text,            -- optional override; videos fill in from YouTube when empty
  author text,
  topic text not null default 'General',
  note text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table public.glossary_terms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  term text not null,
  definition text not null,
  position int not null default 0
);

do $$
declare t text;
begin
  foreach t in array array['resources', 'glossary_terms'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "public read" on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "owner update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "owner delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

grant select on public.resources, public.glossary_terms to anon;
grant select, insert, update, delete on public.resources, public.glossary_terms to authenticated;

-- Starter content, owned by the first (only) user. Edit or delete it from the site.
do $$
declare owner uuid := (select id from auth.users order by created_at limit 1);
begin
  if owner is null then return; end if;

  insert into public.resources (user_id, kind, url, title, author, topic, note, position) values
    (owner, 'channel', 'https://www.youtube.com/@ttrades_edu', 'TTrades', 'TTrades', 'Fractal model', 'Home of the fractal model (TTFM). Start with the fundamentals playbook.', 1),
    (owner, 'video', 'https://www.youtube.com/watch?v=TNybDCtwBnc', 'TTrades Playbook | Fractal Model Fundamentals (TTFM)', 'TTrades', 'Fractal model', null, 2),
    (owner, 'video', 'https://www.youtube.com/watch?v=yiuFUp0kFz8', 'How To Start Day Trading In 2026 [Full Tutorial]', 'TJR', 'Getting started', null, 10),
    (owner, 'video', 'https://www.youtube.com/watch?v=8LRQIDAzyv8', 'Trading Explained For Complete Beginners - In 17 Minutes', 'Jason Graystone', 'Getting started', null, 11),
    (owner, 'video', 'https://www.youtube.com/watch?v=j3684ELatt0', 'How To Day Trade: The Ultimate Beginner Guide', 'TradingLab', 'Getting started', null, 12),
    (owner, 'video', 'https://www.youtube.com/watch?v=m4WOwgUMQuc', 'The BEST Candlestick Pattern Guide You''ll EVER FIND', 'Data Trader', 'Price action', null, 20),
    (owner, 'video', 'https://www.youtube.com/watch?v=gOOgSVOELnM', 'How To ACURATELY Find a Daily Bias Everyday', 'Hudson Shaffer', 'Bias and sessions', null, 30),
    (owner, 'video', 'https://www.youtube.com/watch?v=FsGRDsouWXk', 'EXPOSING my Asia Session Strategy', 'kbtrades', 'Bias and sessions', null, 31),
    (owner, 'video', 'https://www.youtube.com/watch?v=Xpbz3ppWV8k', null, null, 'More to watch', null, 40),
    (owner, 'video', 'https://www.youtube.com/watch?v=J0w-GEGsHtk', null, null, 'More to watch', null, 41);

  insert into public.glossary_terms (user_id, term, definition, position) values
    (owner, 'HTF / LTF', 'Higher timeframe and lower timeframe. The HTF sets the bias and the target; the LTF is where the entry is timed.', 1),
    (owner, 'Timeframe pairing', 'The HTF candle being traded matched with the LTF chart used to execute it, for example a 4H candle traded from the 15m chart.', 2),
    (owner, 'Swing point', 'A candle whose high (or low) is beyond the candles on either side of it. Price has to form one before a reversal is in play.', 3),
    (owner, 'Candle 2 (C2)', 'The HTF candle expected to cause the reversal. Marking its time and level is the first job of the model.', 4),
    (owner, 'C3 / C4', 'The continuation candles after Candle 2. Entries are taken as C3 or C4 develops.', 5),
    (owner, 'Liquidity sweep', 'Price trading through an obvious prior high or low, taking the resting orders there, before reversing.', 6),
    (owner, 'Red-folder news', 'High-impact scheduled releases such as CPI, NFP and FOMC. Spreads widen and price can jump; stand aside around them.', 7),
    (owner, 'R-multiple', 'Profit or loss divided by the amount risked. A trade that makes twice its risk is +2R; a full stop-out is -1R.', 8);
end $$;
