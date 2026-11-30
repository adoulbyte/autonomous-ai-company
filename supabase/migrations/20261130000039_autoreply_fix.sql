-- Automatic acknowledgements ("thank you for your mail… we cannot answer every message personally") were taken for human
-- replies. Reclassify them, and close the leads whose free mockup was triggered by one (no reminders will be sent to them).
with auto as (
  update public.messages m set classification = coalesce(m.classification, '{}'::jsonb)
      || jsonb_build_object('automated', 'autoreply', 'category', 'other', 'intent', 'not_applicable', 'summary', 'Automatic acknowledgement (reclassified)')
  where m.direction = 'inbound' and coalesce(m.classification->>'automated', '') = ''
    and left(lower(m.body), 2500) ~ '(thank(s| you) for (your|the) (e-?mail|mail|message)|merci (pour|de) votre (e-?mail|mail|message|courriel)|dank voor (uw|je) (e-?mail|mail|bericht))'
    and left(lower(m.body), 2500) ~ '(automatic|automated|automatique|automatisch|auto-?reply|do not reply|ne pas répondre|cannot (answer|respond to) (all|every)|checking this (mail|e-?mail)? ?(account|box|inbox)|out of (the )?office|ticket (number|#)|we will (get back|respond|reply))'
  returning m.id
)
update public.leads l set stage = 'lost', lost_reason = 'automatic reply mistaken for interest', next_follow_up_at = null
where l.stage = 'proposal' and exists (
  select 1 from public.tasks t join auto a on a.id::text = t.input->>'message_id'
  where t.type = 'lead.mockup' and t.input->>'lead_id' = l.id::text);
