-- Bounces back under 2 % (1.7 % on 60 new contacts) after the freshness filter: the owner approved a faster ramp (+10 a day).
-- 35 today, 45 on Tuesday, 55 on Wednesday, 60 a day from Thursday (counted from midnight UTC so it applies to the morning slot).
update public.settings set value = jsonb_build_object('start_per_day', 35, 'step_per_day', 10, 'max_per_day', 60, 'started_at', '2026-11-30T00:00:00Z'),
  version = version + 1, updated_by = 'migration:0040 (owner approved +10/day)' where key = 'prospecting.policy';
