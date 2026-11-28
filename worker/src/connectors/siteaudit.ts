/**
 * Quick, factual check of a business's existing website (one request to its home page, public data only).
 * Only gaps that can be verified objectively are reported — they are quoted in the first email, so they must be true:
 *  - unreachable: the site cannot be opened (no answer, error page) over https nor http;
 *  - no_https: the site is only served without encryption (browsers show "Not secure");
 *  - not_mobile: the page has no mobile viewport (it does not adapt to phones).
 */
export type SiteGap = 'unreachable' | 'no_https' | 'not_mobile';

async function get(url: string, fetchFn: typeof fetch): Promise<{ ok: boolean; finalUrl: string; html: string } | null> {
  try {
    const r = await fetchFn(url, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (compatible; site-check/1.0)', accept: 'text/html' }, signal: AbortSignal.timeout(9000) });
    const html = /text\/html/i.test(r.headers.get('content-type') ?? '') ? (await r.text()).slice(0, 300_000) : '';
    return { ok: r.ok, finalUrl: r.url || url, html };
  } catch { return null; }
}

export async function auditWebsite(website: string, fetchFn: typeof fetch = fetch): Promise<SiteGap[]> {
  let host: string;
  try { host = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).host; } catch { return []; }
  if (!host.includes('.') || /^(www\.)?(facebook|instagram|linktr|google|wixsite|pagesjaunes)\./i.test(host)) return [];   // not their own site
  const https = await get(`https://${host}/`, fetchFn);
  if (https?.ok) return /name=["']viewport["']/i.test(https.html) || !https.html ? [] : ['not_mobile'];
  const http = await get(`http://${host}/`, fetchFn);
  if (http?.ok) {
    const gaps: SiteGap[] = [];
    if (!http.finalUrl.startsWith('https://')) gaps.push('no_https');
    if (http.html && !/name=["']viewport["']/i.test(http.html)) gaps.push('not_mobile');
    return gaps;
  }
  return https === null && http === null ? ['unreachable'] : (https && !https.ok && http && !http.ok ? ['unreachable'] : []);
}

export const GAP_TEXT: Record<string, Record<SiteGap, string>> = {
  fr: { unreachable: 'leur site internet ne s’ouvre pas actuellement (nous avons essayé en https et en http)',
        no_https: 'leur site n’est pas sécurisé (pas de HTTPS) : les navigateurs affichent « Non sécurisé » à leurs visiteurs',
        not_mobile: 'leur site ne s’adapte pas aux téléphones (il s’affiche en version ordinateur, très petit, sur mobile)' },
  en: { unreachable: 'their website does not open at the moment (we tried both https and http)',
        no_https: 'their website is not secure (no HTTPS): browsers show "Not secure" to their visitors',
        not_mobile: 'their website does not adapt to phones (it shows the desktop version, very small, on mobile)' },
};
