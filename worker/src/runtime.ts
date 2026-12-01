import type { Sql } from './db.js';
import { getSetting, logEvent } from './db.js';
import { AiGateway, type FetchLike } from './ai/gateway.js';
import { claim, defer, enqueue, fail, heartbeat, type TaskRow } from './queue.js';
import { DeferError, PermanentError } from './errors.js';
import { LeaseLostError, type Handler } from './agents/context.js';
import { analyzeOpportunity, runSource, scoreOpportunityTask } from './agents/opportunity.js';
import { draftOutreach, triageMessage } from './agents/sales.js';
import { deliverProject, planProject, prepareDelivery, produceDeliverable, reviewDeliverable } from './agents/production.js';
import { quoteLead } from './agents/pricing.js';
import { followUp, pollInbox, sendOutbox } from './agents/comms.js';
import { respondToLead } from './agents/negotiation.js';
import { captureFeedback } from './agents/feedback.js';
import { marketingReview } from './agents/marketing.js';
import { prospectMockup, proposalReminder, reviseMockup } from './agents/mockup.js';
import { getPlans, offerSubscription, subscriptionCycle } from './agents/subscriptions.js';
import { reviseCreatives } from './agents/revise.js';
import { connectHostingDomain, publishHosting, scheduleHostingRenewals } from './agents/hosting.js';
import { gmailTransport, type MailTransport } from './email/transport.js';
import { analyticsSnapshot, healthCheck, strategyReview } from './agents/intelligence.js';
import { scrubSecrets } from './sanitize.js';

/** Log lines are public on a public repository: no email addresses, no business names, no message content. */
export function publicLogLine(msg: string): string {
  return msg.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>').split(/: (?=[^:]*$)|\(score|\. /)[0].slice(0, 110);
}

export const HANDLERS: Record<string, Handler> = {
  'discovery.run_source': runSource,
  'opportunity.analyze': analyzeOpportunity,
  'opportunity.score': scoreOpportunityTask,
  'lead.draft_outreach': draftOutreach,
  'comms.triage': triageMessage,
  'project.plan': planProject,
  'production.execute': produceDeliverable,
  'qa.review': reviewDeliverable,
  'project.prepare_delivery': prepareDelivery,
  'project.deliver': deliverProject,
  'pricing.quote': quoteLead,
  'comms.send': sendOutbox,
  'comms.poll_inbox': pollInbox,
  'lead.followup': followUp,
  'lead.respond': respondToLead,
  'feedback.capture': captureFeedback,
  'analytics.snapshot': analyticsSnapshot,
  'strategy.review': strategyReview,
  'marketing.review': marketingReview,
  'lead.mockup': prospectMockup, 'lead.proposal_reminder': proposalReminder, 'lead.revise_mockup': reviseMockup,
  'subscription.offer': offerSubscription, 'subscription.cycle': subscriptionCycle, 'creative.revise': reviseCreatives, 'hosting.publish': publishHosting, 'hosting.connect_domain': connectHostingDomain,
  'system.health_check': healthCheck,
};

export interface RuntimeOptions {
  sql: Sql; workerId: string; env?: NodeJS.ProcessEnv; fetchFn?: FetchLike; timeBudgetMs?: number; runUrl?: string;
  /** company mailbox (null = not configured). Defaults to Gmail from env. */
  mail?: MailTransport | null;
  /** stop after this many tasks (tests) */
  maxTasks?: number;
  log?: (msg: string) => void;
}

/** Deterministic scheduler: enqueue due work idempotently (safe to run concurrently / repeatedly). */
export async function scheduleDueWork(sql: Sql, now = new Date(), runId = String(now.getTime())): Promise<Record<string, number>> {
  // One task that cannot be scheduled (e.g. a guard limit) must never stop the rest of the cycle.
  let scheduleErrors = 0;
  const safeEnqueue = (db: Sql, a: Parameters<typeof enqueue>[1]) => enqueue(db, a).catch((e: Error) => { scheduleErrors++; console.error(`could not schedule ${a.type}: ${e.message.slice(0, 160)}`); return ''; });
  const recovered = Number((await sql`select public.recover_expired_leases() as n`)[0].n);
  const expired = Number((await sql`select public.expire_approvals() as n`)[0].n);
  const executed = Number((await sql`select public.execute_approved_actions() as n`)[0].n);
  let sources = 0;
  const due = await sql`select key, name, interval_minutes from public.sources where enabled and kind in ('api','rss','directory') and next_run_at <= ${now}`;
  for (const s of due) {
    const slot = Math.floor(now.getTime() / (Number(s.interval_minutes) * 60_000));
    await safeEnqueue(sql, { type: 'discovery.run_source', key: `discovery:${s.key}:${slot}`, role: 'opportunity_scout', entityType: 'source',
      entityId: s.key as string, input: { source_key: s.key }, priority: 70, title: `Discover: ${s.name}`, timeoutSeconds: 260 });
    await sql`update public.sources set next_run_at = ${new Date(now.getTime() + Number(s.interval_minutes) * 60_000)} where key = ${s.key}`;
    sources++;
  }
  const day = now.toISOString().slice(0, 10);
  if (now.getUTCHours() < 2) await sql`select public.apply_retention()`; // once per night (pg_cron also runs it when available)
  await safeEnqueue(sql, { type: 'analytics.snapshot', key: `analytics:${day}:${Math.floor(now.getUTCHours() / 6)}`, role: 'business_intelligence', priority: 20, title: 'Metrics snapshot' });
  await safeEnqueue(sql, { type: 'system.health_check', key: `health:${day}:${Math.floor(now.getUTCHours() / 6)}`, role: 'orchestrator', priority: 25, title: 'System health check' });
  const week = Math.floor(now.getTime() / (7 * 86_400_000));
  await safeEnqueue(sql, { type: 'marketing.review', key: `marketing:v2:${day}`, role: 'marketing_strategist', priority: 15, title: 'Daily marketing review', timeoutSeconds: 240 });
  await safeEnqueue(sql, { type: 'strategy.review', key: `strategy:${week}`, role: 'executive_strategist', priority: 10, title: 'Weekly strategy review', timeoutSeconds: 300 });
  // CRM reminders and follow-ups surface as alerts (once).
  const reminders = await sql`update public.reminders set notified_at = now() where done_at is null and notified_at is null and due_at <= now() returning id, title, entity_type, entity_id`;
  for (const r of reminders) await logEvent(sql, String(r.entity_type), String(r.entity_id), 'reminder_due', `Reminder due: ${r.title}`, {}, 'warning');
  const followUps = await sql`select id, title, follow_ups_sent from public.leads where stage = 'contacted' and next_follow_up_at <= now()`;
  for (const l of followUps) await safeEnqueue(sql, { type: 'lead.followup', key: `followup:${l.id}:${Number(l.follow_ups_sent) + 1}`, role: 'sales_agent', entityType: 'lead',
    entityId: String(l.id), input: { lead_id: l.id }, priority: 55, title: `Follow-up: ${String(l.title).slice(0, 70)}` });
  // A first email whose draft failed the quality review gets a completely fresh attempt the next day (twice); after that the lead is set aside.
  const stuck = await sql`select l.id, l.title, count(t.id)::int as dead from public.leads l join public.tasks t on t.entity_id::text = l.id::text and t.type = 'lead.draft_outreach'
      where l.stage = 'qualified' and not exists (select 1 from public.conversations c where c.lead_id = l.id)
      group by l.id, l.title having bool_and(t.status = 'dead') and max(t.created_at) < now() - interval '20 hours'`;
  for (const l of stuck) {
    if (Number(l.dead) >= 3) await sql`update public.leads set stage = 'disqualified', lost_reason = 'first email draft failed review 3 times' where id = ${l.id} and stage = 'qualified'`;
    else await safeEnqueue(sql, { type: 'lead.draft_outreach', key: `outreach:${l.id}:retry${l.dead}`, role: 'sales_agent', entityType: 'lead', entityId: String(l.id),
      input: { lead_id: l.id }, priority: 58, title: `Draft outreach (new attempt): ${String(l.title).slice(0, 70)}`, timeoutSeconds: 200 });
  }
  // A prospect who said yes must always get an answer: a failed mockup is tried again once, then the sales agent replies personally.
  const noMockup = await sql`select l.id, l.title, count(t.id)::int as dead, (array_agg(t.input->>'message_id' order by t.created_at desc))[1] as message_id
      from public.leads l join public.tasks t on t.entity_id::text = l.id::text and t.type = 'lead.mockup'
      where l.stage in ('contacted','engaged') and coalesce(l.quote->>'mockup_sent_at', '') = ''
        -- only a real "yes" (positive reply or the button): a mockup started by an automatic reply is never retried
        and exists (select 1 from public.messages m where m.id::text = t.input->>'message_id' and coalesce(m.classification->>'automated', '') = ''
          and (m.classification->>'intent' = 'positive' or m.classification->>'model' = 'rule:interested-button'))
      group by l.id, l.title having bool_and(t.status = 'dead') and max(t.created_at) < now() - interval '6 hours'`;
  for (const l of noMockup) {
    if (Number(l.dead) < 2) await safeEnqueue(sql, { type: 'lead.mockup', key: `mockup:${l.id}:retry${l.dead}`, role: 'specialist_worker', entityType: 'lead', entityId: String(l.id),
      input: { lead_id: l.id, message_id: l.message_id }, priority: 83, title: `Free preview (new attempt): ${String(l.title).slice(0, 70)}`, timeoutSeconds: 420 });
    else if (l.message_id) await safeEnqueue(sql, { type: 'lead.respond', key: `respond:${l.message_id}:after-mockup`, role: 'negotiation_agent', entityType: 'lead', entityId: String(l.id),
      input: { lead_id: l.id, message_id: l.message_id }, priority: 82, title: `Respond to client: ${String(l.title).slice(0, 70)}`, timeoutSeconds: 220 });
  }
  // Recurring revenue: a few days after a delivery, the monthly pack is offered (once); active subscriptions start a new month when due.
  const plan = (await getPlans(sql)).social_monthly;
  const offers = plan ? await sql`select p.lead_id, l.title from public.projects p join public.leads l on l.id = p.lead_id join public.opportunities o on o.id = l.opportunity_id
      where p.status in ('delivered','accepted','closed') and p.subscription_id is null and o.analysis->>'prospect' = 'true'
        and coalesce(l.quote->>'subscription_offered_at', '') = '' and not exists (select 1 from public.subscriptions s where s.lead_id = p.lead_id)
      group by p.lead_id, l.title having max(p.delivered_at) < now() - make_interval(days => ${plan.offer_after_days ?? 3})` : [];
  for (const o of offers) await safeEnqueue(sql, { type: 'subscription.offer', key: `sub-offer:${o.lead_id}`, role: 'sales_agent', entityType: 'lead', entityId: String(o.lead_id),
    input: { lead_id: o.lead_id }, priority: 57, title: `Monthly pack offer: ${String(o.title).slice(0, 70)}`, timeoutSeconds: 240 });
  // A subscription paused for an unpaid month resumes as soon as that month is paid.
  await sql`update public.subscriptions s set status = 'active', paused_reason = null where s.status = 'paused' and s.paused_reason = 'previous month not paid yet'
      and (select public.project_is_paid(p.id) from public.projects p where p.subscription_id = s.id order by p.cycle desc nulls last limit 1)`;
  const months = await sql`select id, cycles from public.subscriptions where status = 'active' and next_cycle_at <= now()`;
  for (const d of months) await safeEnqueue(sql, { type: 'subscription.cycle', key: `sub-cycle:${d.id}:${Number(d.cycles) + 1}`, role: 'project_manager', entityType: 'subscription', entityId: String(d.id),
    input: { subscription_id: d.id }, priority: 60, title: `Monthly subscription: month ${Number(d.cycles) + 1}`, timeoutSeconds: 120 });
  // Yearly renewal of the "website online" option: the owner is reminded a month before.
  await scheduleHostingRenewals(sql);
  // Proposals without a decision (no reply, or "maybe later"): the same offer again, with a "not interested" button.
  const proposals = await sql`select id, title, coalesce((quote->>'reminders')::int, 0) as n from public.leads where stage = 'proposal' and next_follow_up_at <= now() and quote ? 'mockup_sent_at'`;
  for (const l of proposals) await safeEnqueue(sql, { type: 'lead.proposal_reminder', key: `proposal-reminder:${l.id}:${Number(l.n) + 1}`, role: 'sales_agent', entityType: 'lead',
    entityId: String(l.id), input: { lead_id: l.id }, priority: 56, title: `Proposal reminder: ${String(l.title).slice(0, 70)}`, timeoutSeconds: 240 });
  await safeEnqueue(sql, { type: 'comms.poll_inbox', key: `comms.poll:${runId}`, role: 'mail_clerk', priority: 95, title: 'Check company mailbox', timeoutSeconds: 120 });
  await safeEnqueue(sql, { type: 'comms.send', key: `comms.send:${runId}`, role: 'mail_clerk', priority: 4, title: 'Send approved emails', timeoutSeconds: 180 });
  return { recovered, expired, executed, sources, reminders: reminders.length, follow_ups: followUps.length, schedule_errors: scheduleErrors };
}

export async function executeTask(o: RuntimeOptions, ai: AiGateway, task: TaskRow): Promise<'succeeded' | string> {
  const handler = HANDLERS[task.type];
  const log = o.log ?? (() => {});
  if (!handler) { await fail(o.sql, task.id, o.workerId, `no handler for task type ${task.type}`, false); return 'dead'; }
  const hb = setInterval(() => { heartbeat(o.sql, task.id, o.workerId).catch(() => {}); }, 30_000);
  const timeoutMs = task.timeout_seconds * 1000;
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      handler({ sql: o.sql, ai, task, workerId: o.workerId, env: o.env ?? process.env, fetchFn: o.fetchFn as typeof fetch | undefined,
        mail: o.mail === undefined ? gmailTransport(o.env ?? process.env) : o.mail,
        heartbeat: async (p, n) => { await heartbeat(o.sql, task.id, o.workerId, p, n); } }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`task timed out after ${task.timeout_seconds}s`)), timeoutMs); }),
    ]);
    log(`✓ ${task.type} ${task.id}`);
    return 'succeeded';
  } catch (e) {
    const err = e as Error;
    const msg = scrubSecrets(`${err.name}: ${err.message}`);
    if (err instanceof LeaseLostError) { log(`! lease lost ${task.id}`); return 'lease_lost'; }
    if (err instanceof DeferError) { log(`… deferred ${task.type}: ${publicLogLine(msg)}`); return defer(o.sql, task.id, o.workerId, err.seconds, msg); }
    const state = await fail(o.sql, task.id, o.workerId, msg, !(err instanceof PermanentError));
    log(`✗ ${task.type} ${task.id} → ${state}: ${publicLogLine(msg)}`);   // full detail is stored in the database, not in public logs
    return state;
  } finally {
    clearInterval(hb); if (timer) clearTimeout(timer);
  }
}

/** One bounded worker run (serverless-friendly): schedule, then drain the queue until the time budget is spent. */
export async function runWorker(o: RuntimeOptions): Promise<{ succeeded: number; failed: number; schedule: Record<string, number> }> {
  const log = o.log ?? (() => {});
  const started = Date.now();
  const budget = o.timeBudgetMs ?? (await getSetting<number>(o.sql, 'worker.time_budget_seconds', 420)) * 1000;
  await o.sql`insert into public.worker_heartbeats(worker_id, run_url) values (${o.workerId}, ${o.runUrl ?? null})
      on conflict (worker_id) do update set last_seen_at = now(), status = 'running'`;
  // Cycle cadence shown on the dashboard (every 20 min when the repository is public, every 2 h when private).
  const isPublic = (o.env ?? process.env).REPO_PRIVATE === 'false';
  await o.sql`insert into public.settings(key, value, description) values ('worker.runtime',
      ${o.sql.json({ public: isPublic, interval_minutes: isPublic ? 20 : 120, minute_offset: isPublic ? 0 : 23, last_started_at: new Date().toISOString() } as never)},
      'Cycle cadence of the agents (written by the worker).')
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  // Even if planning fails, the cycle still processes the queue and sends what was approved.
  const schedule = await scheduleDueWork(o.sql, new Date(), o.workerId).catch((e: Error) => { log(`schedule failed: ${e.message.slice(0, 200)}`); return { schedule_failed: 1 } as Record<string, number>; });
  log(`schedule: ${JSON.stringify(schedule)}`);
  const ai = new AiGateway(o.sql, o.env ?? process.env, o.fetchFn ?? fetch);
  let succeeded = 0, failed = 0, n = 0;
  try {
    while (Date.now() - started < budget - 50_000) {   // keep time to send what was approved
      if (o.maxTasks != null && n >= o.maxTasks) break;
      const [task] = await claim(o.sql, o.workerId, 1);
      if (!task) break;
      n++;
      // The machine is stopped by the job timeout: a task that could not finish before it is handed back for the next run
      // (no attempt is lost), instead of being cut in the middle.
      const hardLimit = Number((o.env ?? process.env).WORKER_HARD_LIMIT_SECONDS ?? 0);
      if (hardLimit > 0 && Date.now() + task.timeout_seconds * 1000 > started + hardLimit * 1000) {
        await defer(o.sql, task.id, o.workerId, 60, 'not enough time left in this run');
        log(`… handed back ${task.type}: not enough time left in this run`);
        continue;
      }
      const r = await executeTask(o, ai, task);
      if (r === 'succeeded') succeeded++; else failed++;
      await o.sql`update public.worker_heartbeats set last_seen_at = now(), tasks_succeeded = ${succeeded}, tasks_failed = ${failed} where worker_id = ${o.workerId}`;
    }
    // Final pass: send any email approved during this run (outreach, replies, invoices, deliveries) without waiting 2 hours.
    const hard = Number((o.env ?? process.env).WORKER_HARD_LIMIT_SECONDS ?? 0);
    const sendFits = !hard || Date.now() + 200_000 < started + hard * 1000;   // the final send pass must finish before the machine is stopped
    if ((o.maxTasks == null || n < o.maxTasks) && sendFits) {
      await enqueue(o.sql, { type: 'comms.send', key: `comms.send:end:${o.workerId}`, role: 'mail_clerk', priority: 4, title: 'Send approved emails (end of run)', timeoutSeconds: 180 });
      const [t] = await claim(o.sql, o.workerId, 1, ['comms.send']);
      if (t) { const r = await executeTask(o, ai, t); if (r === 'succeeded') succeeded++; else failed++; }
    }
  } finally {
    await o.sql`update public.worker_heartbeats set last_seen_at = now(), status = 'finished', tasks_succeeded = ${succeeded}, tasks_failed = ${failed},
        note = ${`ran ${n} tasks in ${Math.round((Date.now() - started) / 1000)}s`} where worker_id = ${o.workerId}`;
    await o.sql`delete from public.worker_heartbeats where last_seen_at < now() - interval '14 days'`;
  }
  return { succeeded, failed, schedule };
}
