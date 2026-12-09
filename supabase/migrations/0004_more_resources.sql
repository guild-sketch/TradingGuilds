-- More starter resources: creator channels, two more videos, and CME/Topstep reading.
-- Safe to run twice: rows whose URL already exists are skipped.
do $$
declare owner uuid := (select id from auth.users order by created_at limit 1);
begin
  if owner is null then return; end if;

  insert into public.resources (user_id, kind, url, title, author, topic, note, position)
  select owner, v.kind, v.url, v.title, v.author, v.topic, v.note, v.position
  from (values
    ('video',   'https://www.youtube.com/watch?v=CqMIh-Vvhbg', 'Intro To TTrades Fractal Model [Indicator & Settings]', 'TTrades', 'Fractal model', 'Sets up the fractal model indicator so the setups are marked on your chart.', 3),
    ('video',   'https://www.youtube.com/watch?v=z6dum9NZKTs', 'Risk Management Protocol for Futures Prop Firms', 'Tanja Trades', 'Risk and prop firms', 'Position sizing and risk tiers for funded futures accounts.', 25),
    ('link',    'https://www.topstep.com/blog/risk-management-for-day-traders', 'Risk management for new day traders', 'Topstep', 'Risk and prop firms', null, 26),
    ('link',    'https://www.cmegroup.com/education/videos/micro-e-mini-futures-overview.html', 'Micro E-mini futures overview (video)', 'CME Group', 'Futures basics', 'Straight from the exchange: what the micro contracts are and how they trade.', 50),
    ('link',    'https://www.cmegroup.com/education/courses/understanding-micro-futures-contracts-at-cme-group', 'Understanding Micro futures contracts (free course)', 'CME Group', 'Futures basics', null, 51),
    ('link',    'https://www.cmegroup.com/education/courses/building-a-trade-plan/keep-a-trade-log', 'Building a trade plan: keep a trade log', 'CME Group', 'Futures basics', 'Why the journal on this site matters.', 52),
    ('channel', 'https://www.youtube.com/channel/UCGHBUXjDCeiIXNdKR0HUZnA', 'TJR', 'TJR', 'Channels to follow', null, 60),
    ('channel', 'https://www.youtube.com/channel/UCMncigsRCmRNJ-WuwnWwjEg', 'Hudson Shaffer', 'Hudson Shaffer', 'Channels to follow', null, 61),
    ('channel', 'https://www.youtube.com/channel/UCHyoJf1L7XckC-EcXie4V-w', 'kbtrades', 'kbtrades', 'Channels to follow', null, 62),
    ('channel', 'https://www.youtube.com/channel/UCwIsRM8qBXobpAnzVJ0c4IQ', 'Data Trader', 'Data Trader', 'Channels to follow', null, 63),
    ('channel', 'https://www.youtube.com/channel/UCCbv0qixG-cyokxEY3kELtg', 'TradingLab', 'TradingLab', 'Channels to follow', null, 64),
    ('channel', 'https://www.youtube.com/channel/UCCDu1S_OmR5XtM-AzL-_U1Q', 'Jason Graystone', 'Jason Graystone', 'Channels to follow', null, 65),
    ('channel', 'https://www.youtube.com/channel/UCcNF8uo5xFNPf4vGg3W3NaA', 'Tanja Trades', 'Tanja Trades', 'Channels to follow', null, 66)
  ) as v(kind, url, title, author, topic, note, position)
  where not exists (select 1 from public.resources r where r.url = v.url);
end $$;
