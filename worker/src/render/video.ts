import { z } from 'zod';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AiGateway } from '../ai/gateway.js';
import { untrusted } from '../sanitize.js';
import { skillsFor } from '../skills.js';
import { findPhotos, tradeProfile, type Photo } from './photos.js';
import { THEME_OF, type Facts, type Style } from './site.js';

/**
 * Short vertical videos (Reels / TikTok / Shorts, 1080×1920, ~20 s) for a client's business:
 * the AI writes a short script (hook, 4 scenes, call to action); each scene is a real photo of the trade with a designed caption
 * in the business's colours, animated with a slow zoom and fades; an end card shows the name and the call to action.
 * Silent by design (captions carry the message): the client adds a trending sound in the app when posting.
 */
export const VideoScriptSchema = z.object({
  hook: z.string().min(3).max(60),
  scenes: z.array(z.object({ caption: z.string().min(3).max(70), photo_search: z.string().min(3).max(60) })).min(3).max(5),
  cta: z.string().min(3).max(40),
  post_text: z.string().min(10).max(400),
});
export type VideoScript = z.infer<typeof VideoScriptSchema>;
const LANG: Record<string, string> = { fr: 'French', en: 'English', nl: 'Dutch', pt: 'Portuguese' };

export async function writeVideoScript(o: { ai: Pick<AiGateway, 'generate'>; taskId?: string; listing: string; category?: string | null; city?: string | null; lang: string; theme?: string; feedback?: string[] }) {
  return o.ai.generate({ roleKey: 'specialist_worker', taskId: o.taskId, tier: 'standard', allowDowngrade: true, schema: VideoScriptSchema, maxTokens: 1500, temperature: 0.7,
    messages: [{ role: 'user', content: `${skillsFor('production', 'short video social reel copywriting')}
Write the script of a 20-second vertical video (Instagram Reels / TikTok) promoting this local business${o.theme ? `, theme: ${o.theme}` : ''}.
Captions are shown on screen (no voice): each must be readable in 3 seconds. Language: ${LANG[o.lang] ?? 'English'} (photo_search in English).
Return JSON {hook (first screen, max 6 words, makes people stop scrolling), scenes: [3-5 × {caption (max 9 words), photo_search (English stock-photo search for THIS trade, concrete)}],
cta (max 5 words), post_text (the text to publish with the video: 1-2 sentences + 3-5 relevant hashtags)}.
Use ONLY facts from the listing; never invent prices, promotions, reviews, awards or opening hours. Trade: ${o.category ?? ''}. City: ${o.city ?? ''}.
${o.feedback?.length ? `Fix these problems found by a reviewer:\n${o.feedback.map((f) => `- ${f}`).join('\n')}\n` : ''}
${untrusted('business-listing', o.listing, 2500)}` }] });
}

function run(cmd: string, args: string[], cwd: string, timeoutMs = 120_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd }); let err = '';
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('close', (code) => { clearTimeout(t); code === 0 ? resolve() : reject(new Error(`${cmd} failed: ${err.slice(-300)}`)); });
    p.on('error', (e) => { clearTimeout(t); reject(e); });
  });
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** One 1080×1920 frame: photo background, dark gradient, caption in the brand font/colours. */
function frameHtml(o: { photo?: Photo; caption: string; small?: string; theme: { fonts: [string, string]; primary: string; accent: string; dark: string }; kind: 'hook' | 'scene' | 'end'; name: string }) {
  const t = o.theme; const fonts = [...new Set(t.fonts)].map((f) => `family=${f.replace(/ /g, '+')}:wght@600;700;800`).join('&');
  const bg = o.photo ? `background:${t.dark} url('${esc(o.photo.url)}') center/cover no-repeat` : `background:linear-gradient(160deg,${t.primary},${t.dark})`;
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fonts}&display=swap">
<style>*{box-sizing:border-box}body{margin:0;width:1080px;height:1920px;overflow:hidden;font-family:'${t.fonts[1]}',Arial,sans-serif}
.f{position:relative;width:1080px;height:1920px;${bg};display:flex;flex-direction:column;justify-content:${o.kind === 'scene' ? 'flex-end' : 'center'};padding:${o.kind === 'scene' ? '0 90px 330px' : '0 90px'};color:#fff}
.f:before{content:"";position:absolute;inset:0;background:${o.kind === 'scene' ? 'linear-gradient(180deg,rgba(0,0,0,.05) 35%,rgba(0,0,0,.78) 100%)' : 'rgba(0,0,0,.55)'}}
.f>*{position:relative}.name{position:absolute;top:120px;left:90px;right:90px;font-family:'${t.fonts[0]}',Georgia,serif;font-size:48px;font-weight:700;letter-spacing:.5px;text-align:${o.kind === 'scene' ? 'left' : 'center'}}
.cap{font-family:'${t.fonts[0]}',Georgia,serif;font-weight:800;line-height:1.08;font-size:${o.kind === 'hook' ? 112 : o.kind === 'end' ? 96 : 84}px;text-align:${o.kind === 'scene' ? 'left' : 'center'};text-shadow:0 4px 24px rgba(0,0,0,.35)}
.bar{width:120px;height:12px;border-radius:6px;background:${t.accent};margin:0 0 34px ${o.kind === 'scene' ? '0' : 'auto'};${o.kind === 'scene' ? '' : 'margin-right:auto'}}
.small{margin-top:40px;font-size:44px;text-align:center;opacity:.95}.cta{display:inline-block;margin:56px auto 0;background:${t.accent};color:${t.dark};font-weight:800;font-size:52px;padding:30px 60px;border-radius:999px}</style></head>
<body><div class="f">${o.kind !== 'end' ? `<div class="name">${esc(o.name)}</div>` : ''}<div class="bar"></div><div class="cap">${esc(o.caption)}</div>
${o.kind === 'end' && o.small ? `<div class="small">${esc(o.small)}</div>` : ''}${o.kind === 'end' ? `<div style="text-align:center"><span class="cta">${esc(o.name)}</span></div>` : ''}</div></body></html>`;
}

/** Renders the video (MP4, H.264, silent). Needs ffmpeg and the machine's Chrome (see render/screenshot.ts). */
export async function renderVideo(o: { script: VideoScript; facts: Facts; photos: Photo[]; themeKey: string; style?: Style; env: NodeJS.ProcessEnv }): Promise<{ mp4: Buffer; cover: Buffer } | null> {
  const { chromium } = await import('playwright-core');
  const { browserPath } = await import('./screenshot.js');
  const exe = browserPath(o.env);
  if (!exe) return null;
  const theme = THEME_OF(o.themeKey, o.style);
  const frames = [
    { kind: 'hook' as const, caption: o.script.hook, photo: o.photos[0] },
    ...o.script.scenes.map((s, i) => ({ kind: 'scene' as const, caption: s.caption, photo: o.photos[(i + 1) % Math.max(o.photos.length, 1)] })),
    { kind: 'end' as const, caption: o.script.cta, small: [o.facts.city, o.facts.address].filter(Boolean)[0] ?? undefined, photo: o.photos[0] },
  ];
  const dir = mkdtempSync(join(tmpdir(), 'video-'));
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, javaScriptEnabled: false });
    await page.route('**/*', (r) => { const u = r.request().url(); return u.startsWith('data:') || u === 'about:blank' || (/^https:\/\//.test(u) && ['image', 'font', 'stylesheet'].includes(r.request().resourceType())) ? r.continue() : r.abort(); });
    for (const [i, f] of frames.entries()) {
      await page.setContent(frameHtml({ ...f, theme, name: o.facts.name }), { waitUntil: 'load', timeout: 45000 }).catch(() => undefined);
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
      writeFileSync(join(dir, `f${i}.jpg`), await page.screenshot({ type: 'jpeg', quality: 90 }));
    }
    await page.close();
  } finally { await browser.close(); }
  // Each frame: 4 s (hook 3 s), slow zoom, fade in/out; then concatenated.
  const list: string[] = [];
  for (const [i, f] of frames.entries()) {
    const d = f.kind === 'hook' ? 3 : 4; const n = d * 30;
    // A single still image in: zoompan itself produces the n frames (looping the input would multiply the work).
    await run('ffmpeg', ['-y', '-i', `f${i}.jpg`, '-vf',
      `scale=1620:2880,zoompan=z='min(zoom+0.0009,1.10)':d=${n}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=30,fade=t=in:st=0:d=0.35,fade=t=out:st=${d - 0.35}:d=0.35,format=yuv420p`,
      '-frames:v', String(n), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-an', `s${i}.mp4`], dir, 180_000);
    list.push(`file 's${i}.mp4'`);
  }
  writeFileSync(join(dir, 'list.txt'), list.join('\n'));
  await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', '-movflags', '+faststart', 'out.mp4'], dir);
  const mp4 = readFileSync(join(dir, 'out.mp4')); const cover = readFileSync(join(dir, 'f0.jpg'));
  rmSync(dir, { recursive: true, force: true });
  return { mp4, cover };
}

/** Script + photos + video for one business (used by the sample email now, and by the catalog item once validated). */
export async function buildShortVideo(o: { ai: Pick<AiGateway, 'generate'>; taskId?: string; env: NodeJS.ProcessEnv; fetchFn?: typeof fetch; listing: string; facts: Facts;
  category?: string | null; city?: string | null; lang: string; style?: Style; theme?: string }) {
  const s = await writeVideoScript({ ai: o.ai, taskId: o.taskId, listing: o.listing, category: o.category, city: o.city, lang: o.lang, theme: o.theme });
  const profile = tradeProfile(o.category);
  const photos = await findPhotos([...new Set([...s.data.scenes.map((x) => x.photo_search), ...profile.queries])], 6, o.env, o.fetchFn);
  const video = await renderVideo({ script: s.data, facts: o.facts, photos, themeKey: profile.theme, style: o.style, env: o.env });
  return { script: s.data, video, photos, model: s.model };
}
