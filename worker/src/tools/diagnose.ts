// Read-only production diagnostics: aggregated counts only (no names, emails or message bodies are printed).
import { loadConfig } from '../config.js';
import { connect } from '../db.js';

const sql = connect(loadConfig().databaseUrl);
const show = (title: string, rows: unknown) => console.log(`\n== ${title}\n${JSON.stringify(rows, null, 1)}`);
try {
  show('opportunities by status/decision', await sql`select status, decision, count(*)::int n from public.opportunities group by 1,2 order by 3 desc`);
  show('opportunities by source', await sql`select source_key, count(*)::int n, count(*) filter (where buyer_contact ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$')::int with_email from public.opportunities group by 1 order by 2 desc`.catch((e) => String(e.message)));
  show('top decision reasons', await sql`select left(regexp_replace(reason, ':.*$', ''), 80) reason, count(*)::int n from public.opportunities, unnest(decision_reasons) reason group by 1 order by 2 desc limit 15`);
  show('score distribution', await sql`select width_bucket(score, 0, 100, 10) bucket, count(*)::int n from public.opportunities where score is not null group by 1 order by 1`);
  show('leads by stage', await sql`select stage, count(*)::int n from public.leads group by 1`);
  show('messages by direction/status', await sql`select direction, status, count(*)::int n from public.messages group by 1,2`);
  show('approvals by type/status', await sql`select action_type, status, count(*)::int n from public.approvals group by 1,2 order by 3 desc`);
  show('tasks by type/status', await sql`select type, status, count(*)::int n from public.tasks group by 1,2 order by 1,2`);
  show('sources', await sql`select key, kind, enabled, health, consecutive_failures, left(last_error, 200) last_error, items_found_total, next_run_at from public.sources order by key`);
  show('discovery results (latest per source)', await sql`select distinct on (input->>'source_key') input->>'source_key' src, status, output, finished_at from public.tasks where type = 'discovery.run_source' order by input->>'source_key', created_at desc`.catch((e) => String(e.message)));
  show('last directory searches', await sql`select finished_at, status, output from public.tasks where type = 'discovery.run_source' and input->>'source_key' = 'osm_businesses'
      order by created_at desc limit 10`.catch((e) => String(e.message)));
  show('directory waiting list', await sql`select o.status, o.decision, count(*)::int n from public.opportunities o join public.sources s on s.key = o.source_key
      where s.kind = 'directory' group by 1,2 order by 3 desc`.catch((e) => String(e.message)));
  show('comms policy', await sql`select value from public.settings where key = 'comms.policy'`.catch((e) => String(e.message)));
  show('mockup failures by cause', await sql`select t.created_at, t.attempts, case when t.error ~* 'quality bar' then 'review score too low' when t.error ~* 'static checks' then 'static checks'
      when t.error ~* 'timed out|timeout' then 'timeout' when t.error ~* 'no AI model|unavailable|rate|quota|429' then 'AI providers unavailable' when t.error ~* 'not found' then 'lead/message not found'
      when t.error ~* 'zod|schema|json|parse|invalid' then 'AI answer invalid (format)' else 'other: ' || left(regexp_replace(t.error, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+', '<email>', 'g'), 60) end cause,
      l.stage, (select m.classification->>'model' from public.messages m where m.id::text = t.input->>'message_id') triggered_by, (select m.classification->>'intent' from public.messages m where m.id::text = t.input->>'message_id') intent
      from public.tasks t left join public.leads l on l.id::text = t.input->>'lead_id' where t.type = 'lead.mockup' order by t.created_at desc limit 10`.catch((e) => String(e.message)));
  show('bounces by day (first emails)', await sql`select date_trunc('day', m.sent_at)::date d, count(*)::int sent, count(*) filter (where l.lost_reason = 'email bounced')::int bounced,
      count(*) filter (where o.external_id like 'wikidata:%')::int via_wikidata, count(*) filter (where o.external_id like 'osm:%')::int via_osm
      from public.messages m join public.conversations c on c.id = m.conversation_id join public.leads l on l.id = c.lead_id join public.opportunities o on o.id = l.opportunity_id
      where m.direction = 'outbound' and m.status = 'sent' and m.idempotency_key like 'outreach:%' group by 1 order by 1 desc limit 7`.catch((e) => String(e.message)));
  show('replies by trade / country / offer (counts only)', await sql`select coalesce(o.analysis->>'category','?') trade, coalesce(o.analysis->>'country','?') country,
      case when (o.analysis->>'redesign')::boolean then 'site défaillant' when o.analysis->>'need' = 'website' then 'sans site' else 'marketing' end offer,
      count(distinct l.id)::int contacted,
      count(distinct l.id) filter (where exists (select 1 from public.messages m join public.conversations c on c.id = m.conversation_id where c.lead_id = l.id and m.direction = 'inbound'
        and coalesce(m.classification->>'automated','') = '' and m.classification->>'intent' not in ('unsubscribe')))::int human_replies,
      count(distinct l.id) filter (where l.lost_reason = 'unsubscribed')::int stop,
      count(distinct l.id) filter (where l.stage in ('proposal','negotiating','won'))::int mockup_or_more
      from public.leads l join public.opportunities o on o.id = l.opportunity_id join public.sources s on s.key = l.source
      where s.kind = 'directory' and l.stage <> 'qualified' group by 1,2,3 having count(distinct l.id) >= 3 order by 4 desc limit 25`.catch((e) => String(e.message)));
  show('reply intents (non-automatic, counts only)', await sql`select coalesce(m.classification->>'category','?') category, coalesce(m.classification->>'intent','?') intent, count(*)::int n
      from public.messages m join public.conversations c on c.id = m.conversation_id where m.direction = 'inbound' and c.lead_id is not null and coalesce(m.classification->>'automated','') = ''
      group by 1,2 order by 3 desc`.catch((e) => String(e.message)));
  show('send failures by cause', await sql`select date_trunc('hour', created_at) h, case when error ~* '5\.4\.5|daily.*(limit|quota)|sending limit|limit exceeded' then 'Gmail daily sending limit'
      when error ~* '4\.7\.|rate|too many|temporar|421|450|451' then 'Gmail rate limit / temporary' when error ~* 'auth|535|password|credentials' then 'mailbox login'
      when error ~* 'timed out|timeout' then 'timeout' else 'other: ' || left(regexp_replace(error, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+', '<email>', 'g'), 80) end cause, count(*)::int n
      from public.tasks where type = 'comms.send' and status in ('dead','retry_wait') and created_at > now() - interval '3 days' group by 1,2 order by 1 desc limit 12`.catch((e) => String(e.message)));
  show('prospecting emails sent per hour (today)', await sql`select date_trunc('hour', sent_at) h, count(*) filter (where idempotency_key like 'outreach:%')::int first, count(*) filter (where idempotency_key like 'followup:%')::int followups
      from public.messages where direction = 'outbound' and status = 'sent' and sent_at >= now() - interval '24 hours' group by 1 order by 1`.catch((e) => String(e.message)));
  show('messages with send errors', await sql`select status, count(*)::int n, left(regexp_replace(coalesce(last_error,''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+', '<email>', 'g'), 120) err from public.messages
      where direction = 'outbound' and last_error is not null and updated_at > now() - interval '3 days' group by 1,3 order by 2 desc limit 8`.catch((e) => String(e.message)));
  show('task errors', await sql`select type, status, left(regexp_replace(error, '(:.*$)|([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+)', '', 'g'), 90) err, count(*)::int n from public.tasks where error is not null group by 1,2,3 order by 4 desc limit 15`);
  show('pending task age', await sql`select type, min(created_at) oldest, min(run_after) next_run_after from public.tasks where status = 'pending' group by 1`.catch((e) => String(e.message)));
  show('settings', await sql`select key, value from public.settings where key in ('business.mode','comms.policy','scoring.rules','system.kill_switch','autonomy.policy')`);
  show('worker heartbeats', await sql`select worker_id, status, last_seen_at, tasks_succeeded, tasks_failed, note from public.worker_heartbeats order by last_seen_at desc limit 8`);
  // Public-safe: counts only (no addresses, names or subjects).
  show('outbound emails by status', await sql`select status, count(*)::int n, max(sent_at) last_sent from public.messages where direction = 'outbound' group by 1`);
  show('inbound emails by category', await sql`select coalesce(classification->>'category', 'unclassified') category, count(*)::int n from public.messages where direction = 'inbound' group by 1`);
  show('inbound linked to prospects (public-safe)', await sql`select m.created_at, m.classification->>'category' category, m.classification->>'intent' intent,
      (m.from_addr ~* '(mailer-daemon|postmaster|no-?reply)') as automated, l.stage
      from public.messages m join public.conversations c on c.id = m.conversation_id join public.leads l on l.id = c.lead_id where m.direction = 'inbound' order by m.created_at desc limit 20`);
  // Why a prospect has not received its first email yet (counts only).
  show('leads waiting for a first email', await sql`select l.stage, coalesce(m.status, 'no draft yet') first_message, coalesce(t.status, 'no task') outreach_task,
      left(regexp_replace(coalesce(t.error, ''), '(:.*$)|([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+)', '', 'g'), 80) task_error, count(*)::int n, min(l.created_at) oldest
      from public.leads l
      left join lateral (select m.status from public.messages m join public.conversations c on c.id = m.conversation_id where c.lead_id = l.id and m.idempotency_key like 'outreach:%' limit 1) m on true
      left join lateral (select t.status, t.error from public.tasks t where t.entity_id::text = l.id::text and t.type like 'lead.%' and t.type not in ('lead.followup','lead.mockup','lead.proposal_reminder','lead.respond') order by t.created_at desc limit 1) t on true
      where l.stage in ('new','qualified') group by 1,2,3,4 order by 5 desc`.catch((e) => String(e.message)));
  show('first-email drafting failures by cause', await sql`select case when error ~* 'quality bar' then 'review score too low twice' when error ~* 'compliance gate' then 'compliance/spam gate: ' || coalesce(substring(error from 'gate: ([a-z /-]{3,40})'), '?')
      when error ~* 'timeout|timed out' then 'timeout' when error ~* 'no AI model|unavailable|rate' then 'AI providers unavailable' else 'other' end cause, attempts, count(*)::int n, max(created_at) last
      from public.tasks where type = 'lead.draft_outreach' and status = 'dead' group by 1, 2`.catch((e) => String(e.message)));
  show('first emails sent today vs daily cap', await sql`select (select count(*)::int from public.messages where direction = 'outbound' and status = 'sent' and idempotency_key like 'outreach:%' and sent_at >= date_trunc('day', now())) sent_today,
      (select count(*)::int from public.messages where direction = 'outbound' and status = 'approved' and idempotency_key like 'outreach:%') approved_waiting,
      (select value from public.settings where key = 'prospecting.policy') policy`.catch((e) => String(e.message)));
  show('funnel (counts only)', await sql`select
      (select count(*)::int from public.messages where direction = 'outbound' and status = 'sent' and idempotency_key like 'outreach:%') first_emails_total,
      (select count(*)::int from public.messages where direction = 'outbound' and status = 'sent' and idempotency_key like 'outreach:%' and sent_at >= date_trunc('day', now())) first_emails_today,
      (select count(*)::int from public.messages where direction = 'outbound' and status = 'sent' and idempotency_key like 'followup:%') followups_total,
      (select count(*)::int from public.leads where lost_reason = 'email bounced') bounced,
      (select count(*)::int from public.leads where lost_reason = 'unsubscribed') unsubscribed,
      (select count(*)::int from public.messages m join public.conversations c on c.id = m.conversation_id where m.direction = 'inbound' and c.lead_id is not null and m.classification is not null and m.classification->>'automated' is null) human_replies,
      (select count(*)::int from public.messages where direction = 'inbound' and classification->>'automated' = 'autoreply') auto_replies,
      (select count(*)::int from public.leads where quote ? 'mockup_sent_at') mockups_sent,
      (select count(*)::int from public.messages where direction = 'inbound' and classification->>'model' like 'rule:%') button_clicks,
      (select count(*)::int from public.leads where stage = 'won') orders,
      (select count(*)::int from public.invoices where status = 'paid') paid_invoices,
      (select count(*)::int from public.hosted_sites) sites_online,
      (select count(*)::int from public.subscriptions where status = 'active') active_subscriptions`.catch((e) => String(e.message)));
  show('bounces since the freshness filter (leads created after 2026-11-28 18:30 UTC)', await sql`select count(*)::int contacted,
      count(*) filter (where l.lost_reason = 'email bounced')::int bounced from public.leads l join public.sources s on s.key = l.source
      where s.kind = 'directory' and l.stage <> 'qualified' and l.created_at > '2026-11-28T18:30:00Z'`.catch((e) => String(e.message)));
  show('replies by intent (counts only)', await sql`select coalesce(m.classification->>'intent','?') intent, coalesce(m.classification->>'model','?') via, count(*)::int n
      from public.messages m join public.conversations c on c.id = m.conversation_id where m.direction = 'inbound' and c.lead_id is not null and m.classification->>'automated' is null group by 1,2 order by 3 desc`.catch((e) => String(e.message)));
  show('bounces by source and country (counts only)', await sql`select o.source_key, coalesce(o.analysis->>'country','?') country, o.external_id like 'wikidata:%' as via_wikidata,
      count(*)::int contacted, count(*) filter (where l.lost_reason = 'email bounced')::int bounced
      from public.leads l join public.opportunities o on o.id = l.opportunity_id where l.stage <> 'qualified' group by 1,2,3 order by 4 desc`.catch((e) => String(e.message)));
  show('mailbox', await sql`select last_poll_at, last_error is not null as has_error from public.mailbox_state`);
} catch (e) { console.error('diagnose failed:', (e as Error).message); process.exitCode = 1; }
finally { await sql.end({ timeout: 5 }); }
