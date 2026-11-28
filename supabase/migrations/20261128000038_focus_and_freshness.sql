-- Focus on the current offer (websites and visuals for local businesses): developer job-board sources are switched off,
-- and the few contacts they produced receive no more follow-ups. Re-enable a source in Settings at any time.
update public.sources set enabled = false where kind <> 'directory' and key <> 'manual';
update public.leads set next_follow_up_at = null
  where stage = 'contacted' and source in (select key from public.sources where kind <> 'directory' and key <> 'manual');

-- Fewer bounces: OpenStreetMap listings not updated (or confirmed) for 4 years are not contacted.
update public.sources set config = config || '{"max_age_years": 4}'::jsonb where key = 'osm_businesses';

-- Prospecting emails go out on weekday mornings in the recipient's time zone (when replies are most likely).
insert into public.settings(key, value, description) values
 ('prospecting.send_window', '{"days": [1, 2, 3, 4, 5], "from_hour": 8, "to_hour": 13}',
  'Days (1 = Monday … 5 = Friday) and local hours when prospecting emails and follow-ups are sent.')
on conflict (key) do nothing;
