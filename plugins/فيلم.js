import { unlink } from 'node:fs/promises';
import { downloadToFilePar as parDownload, probeUrl } from '../lib/kit.js';

const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';
const BASES = ['https://akwam.ss', 'https://old.akwam.ss', 'https://akwam.it', 'https://akwam.to', 'https://akwam.cx'];
const LIMIT = 2048 * 1024 * 1024;
const SESSIONS = (globalThis.__newwaSessions ||= new Map());
const SESSION_TTL = 10 * 60 * 1000;
const sessionId = (m) => `${m.chat?.jid || ''}:${m.sender?.lid || m.sender || ''}`;
const setSession = (id, data) => SESSIONS.set(id, { ...data, at: Date.now() });
const getSession = (id) => {
  const found = SESSIONS.get(id);
  if (!found) return null;
  if (Date.now() - found.at > SESSION_TTL) { SESSIONS.delete(id); return null; }
  return found;
};

const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const decodeEntities = (value) => String(value || '')
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#0?39;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&nbsp;/g, ' ');
const absolute = (href, base) => { try { return new URL(href, base).toString(); } catch { return ''; } };
const hostOf = (url) => { try { return new URL(url).host.replace(/^www\./, ''); } catch { return ''; } };
const domainOf = (host) => {
  const parts = String(host || '').split('.').filter(Boolean);
  return parts.length > 2 ? parts.slice(-2).join('.') : String(host || '');
};
const megabytes = (bytes) => {
  if (!bytes) return '';
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(1)} جيجا`;
  return `${Math.round(bytes / 1048576)} ميجا`;
};

let siteBase = null;
let siteAt = 0;

const fetchText = async (url, referer, ms = 25000) => {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(ms),
    headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8', ...(referer ? { referer } : {}) }
  });
  const text = await res.text();
  return { status: res.status, url: res.url || url, text };
};

const findBase = async (force = false) => {
  if (!force && siteBase && Date.now() - siteAt < 10 * 60 * 1000) return siteBase;
  const started = Date.now();
  const probes = BASES.map(async (candidate) => {
    const page = await fetchText(`${candidate}/search?q=inception`, null, 8000);
    if (page.status !== 200 || !page.text.includes('entry-box')) throw new Error('dead');
    return new URL(page.url).origin;
  });
  try {
    const origin = await Promise.any(probes);
    siteBase = origin;
    siteAt = Date.now();
    console.log('[akwam] base', siteBase, `${Date.now() - started}ms`);
    return siteBase;
  } catch {
    if (siteBase) return siteBase;
    throw new Error('موقع اكوام مش راد دلوقتي');
  }
};

const parseSearch = (html, base) => {
  const items = [];
  const seen = new Set();
  for (const block of html.split('class="entry-box').slice(1)) {
    const link = block.match(/href="([^"]*\/(?:movie|series)\/[^"]+)"/);
    if (!link) continue;
    const url = absolute(decodeEntities(link[1]), base);
    if (!url || seen.has(url)) continue;
    const title = (block.match(/alt="([^"]+)"/) || [])[1] || (block.match(/<h3[^>]*>([^<]+)<\/h3>/) || [])[1] || '';
    if (!title) continue;
    seen.add(url);
    const rating = (block.match(/class="label rating"><i[^>]*><\/i>([\d.]+)/) || [])[1] || '';
    const quality = (block.match(/class="label quality">([^<]+)</) || [])[1] || '';
    items.push({
      url,
      title: clean(decodeEntities(title)),
      rating: clean(rating),
      quality: clean(quality),
      type: /\/series\//.test(url) ? 'series' : 'movie'
    });
    if (items.length >= 16) break;
  }
  return items.sort((a, b) => (a.type === b.type ? 0 : a.type === 'movie' ? -1 : 1)).slice(0, 10);
};

const parseQualities = (html, base) => {
  const labels = new Map();
  for (const m of html.matchAll(/<a href="#tab-(\d+)"[^>]*>([^<]+)<\/a>/g)) labels.set(m[1], clean(m[2]));
  const entries = [];
  for (const chunk of html.split('data-server="').slice(1)) {
    const serverId = (chunk.match(/^(\d+)/) || [])[1] || '';
    const qualityId = (chunk.match(/data-quality="(\d+)"/) || [])[1] || '';
    const head = chunk.slice(0, 2000);
    const dl = head.match(/href="([^"]*\/download\/[^"]+)"/);
    if (!dl) continue;
    const after = chunk.slice(dl.index, dl.index + 500);
    const size = after.match(/([\d.]+)\s*(TB|GB|MB)/i);
    entries.push({
      serverId,
      quality: labels.get(qualityId) || (qualityId ? `${qualityId}p` : 'جودة'),
      page: absolute(decodeEntities(dl[1]), base),
      sizeLabel: size ? `${size[1]} ${size[2].toUpperCase()}` : ''
    });
  }
  return entries;
};

const parseEpisodes = (html, base) => {
  const out = [];
  const seen = new Set();
  for (const m of html.matchAll(/href="([^"]*\/episode\/[^"]+)"/g)) {
    const url = absolute(decodeEntities(m[1]), base);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    let label = '';
    try {
      const tail = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '');
      label = clean(tail.replace(/-/g, ' '));
    } catch { label = ''; }
    const number = Number((url.match(/الحلقة-(\d+)/) || url.match(/-(\d+)$/) || [])[1] || 0);
    out.push({ url, label: label || `حلقة ${number || out.length + 1}`, number });
  }
  out.sort((a, b) => a.number - b.number);
  return out.slice(0, 10);
};

const resolveOnce = async (entry) => {
  try {
    const page = await fetchText(entry.page, null, 12000);
    if (page.status !== 200) return null;
    const link = page.text.match(/href="(https?:\/\/[^"]+\.(?:mp4|mkv|avi|webm|zip|rar))"[^>]*download/i)
      || page.text.match(/href="(https?:\/\/[^"]+\.(?:mp4|mkv|avi|webm|zip|rar))"/i);
    if (!link) return null;
    const direct = decodeEntities(link[1]);
    const probe = await probeUrl(direct, { referer: entry.page });
    if ([403, 404, 410, 451].includes(probe.status)) {
      console.log('[akwam] dead', entry.quality, hostOf(direct), probe.status);
      return null;
    }
    const total = probe.total || 0;
    if (total && total > LIMIT) return null;
    if (!probe.ok) console.log('[akwam] unverified', entry.quality, hostOf(direct), probe.error || probe.status);
    return { ...entry, direct, host: hostOf(direct), size: total, sizeLabel: entry.sizeLabel || megabytes(total) };
  } catch {
    return null;
  }
};

const resolveEntry = async (entry) => {
  const first = await resolveOnce(entry);
  if (first) return first;
  const second = await resolveOnce(entry);
  if (!second) console.log('[akwam] dropped', entry.quality, entry.sizeLabel);
  return second;
};

const collect = async (pageUrl) => {
  const base = await findBase();
  let page = await fetchText(pageUrl);
  if (page.status !== 200) {
    const fresh = await findBase(true);
    if (fresh && !pageUrl.startsWith(fresh)) page = await fetchText(pageUrl.replace(/^https?:\/\/[^/]+/, fresh));
  }
  if (page.status !== 200) throw new Error(`الصفحة رجعت ${page.status}`);
  const entries = parseQualities(page.text, page.url || pageUrl);
  if (!entries.length) return { entries: [], groups: [] };
  const checked = await Promise.all(entries.slice(0, 8).map((entry) => resolveEntry(entry)));
  const working = checked.filter(Boolean);
  const groups = [];
  for (const entry of working) {
    const server = domainOf(entry.host) || 'سيرفر';
    let group = groups.find((g) => g.server === server);
    if (!group) { group = { server, items: [] }; groups.push(group); }
    if (!group.items.some((item) => item.quality === entry.quality)) group.items.push(entry);
  }
  return { entries: working, groups };
};

const showQualities = (ctx, title, group, body) => ctx.choices({
  title: short(title, 40),
  body: `${body} (${group?.server || ''})`,
  options: (group?.items || []).slice(0, 10).map((q, i) => ({
    id: `.فيلم-جودة ${i + 1}`,
    label: q.quality || '—',
    description: q.sizeLabel ? `الحجم ${q.sizeLabel}` : 'تحميل النسخة دي'
  }))
});

const showServers = (ctx, title, groups) => ctx.choices({
  title: short(title, 40),
  body: 'اختار السيرفر:',
  options: groups.slice(0, 10).map((g, i) => ({
    id: `.فيلم-سيرفر ${i + 1}`,
    label: g.server,
    description: `${g.items.length} جودة شغالة`
  }))
});

const present = async (ctx, session, m, title, pageUrl) => {
  const { groups } = await collect(pageUrl);
  if (!groups.length) {
    await ctx.reply(`"${short(title, 40)}" — مفيش نسخة شغالة على اكوام دلوقتي. جرّب اسم تاني أو بعد شوية.`);
    return;
  }
  if (groups.length === 1) {
    setSession(sessionId(m), { ...session, kind: 'akwam-quality', group: groups[0], title });
    return showQualities(ctx, title, groups[0], 'اختار الجودة:');
  }
  setSession(sessionId(m), { ...session, kind: 'akwam-server', groups, title });
  return showServers(ctx, title, groups);
};

const handler = async (m, ctx) => {
  const text = String(m.text || '').trim().replace(/^[.\/!]?\s*(?:فيلم|film)\s+/u, '').trim();
  const session = getSession(sessionId(m)) || {};

  if (m.command === 'فيلم-تحميل') {
    const index = Number(text) - 1;
    const item = session.kind === 'akwam-search' ? session.items?.[index] : null;
    if (!item) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .فيلم');
    if (item.type === 'series') {
      const page = await fetchText(item.url);
      if (page.status !== 200) return ctx.reply(`صفحة المسلسل مش رادة (${page.status}). جرّب تاني.`);
      const episodes = parseEpisodes(page.text, page.url || item.url);
      if (!episodes.length) return ctx.reply(`"${short(item.title, 40)}" — مفيش حلقات ظاهرة على اكوام.`);
      setSession(sessionId(m), { ...session, kind: 'akwam-episodes', episodes, title: item.title });
      return ctx.choices({
        title: short(item.title, 40),
        body: 'ده مسلسل — اختار الحلقة:',
        options: episodes.map((ep, i) => ({ id: `.فيلم-حلقة ${i + 1}`, label: short(ep.label, 45), description: 'تحميل الحلقة' }))
      });
    }
    return present(ctx, session, m, item.title, item.url);
  }

  if (m.command === 'فيلم-حلقة') {
    const index = Number(text) - 1;
    const ep = session.kind === 'akwam-episodes' ? session.episodes?.[index] : null;
    if (!ep?.url || !session.title) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .فيلم');
    return present(ctx, session, m, `${session.title} — ${ep.label}`, ep.url);
  }

  if (m.command === 'فيلم-سيرفر') {
    const index = Number(text) - 1;
    const group = session.kind === 'akwam-server' ? session.groups?.[index] : null;
    if (!group || !session.title) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .فيلم');
    setSession(sessionId(m), { ...session, kind: 'akwam-quality', group });
    return showQualities(ctx, session.title, group, 'اختار الجودة:');
  }

  if (m.command === 'فيلم-جودة') {
    const index = Number(text) - 1;
    const quality = session.kind === 'akwam-quality' ? session.group?.items?.[index] : null;
    if (!quality || !session.title) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .فيلم');
    const label = `${quality.quality || 'نسخة'}`;
    await ctx.reply('⏳ بحمّل الفيلم…');
    try {
      console.log('[akwam] download start', label, quality.host);
      const startedAt = Date.now();
      const file = await parDownload(quality.direct, { maxBytes: LIMIT, ext: 'mp4', headers: { referer: quality.page }, label: 'فيلم' });
      console.log('[akwam] download done', megabytes(file.size), Math.round((Date.now() - startedAt) / 1000) + 's');
      await ctx.conn.sendMessage(m.chat, {
        document: { url: file.path },
        mimetype: 'video/mp4',
        fileName: `${short(session.title, 60)} - ${label}.mp4`,
        caption: `${session.title} — ${label}`
      }, { quoted: m });
      await unlink(file.path).catch(() => {});
      return true;
    } catch (error) {
      console.log('[akwam] failed', label, String(error?.message || error).slice(0, 120));
      await ctx.reply(`${label} فشلت: ${short(error?.message || error, 60)}. اختار جودة تانية.`);
      return showQualities(ctx, session.title, session.group, 'اختار جودة تانية:');
    }
  }

  if (!text) return ctx.reply('اكتب اسم الفيلم: .فيلم <اسم>');
  const base = await findBase();
  console.log('[akwam] search', text);
  const tokens = text.split(/\s+/).filter((token) => token.length > 1);
  const variants = [...new Set([text, text.replace(/^ال/, ''), ...(tokens.length > 1 ? tokens.slice(0, 3) : [])])].filter(Boolean).slice(0, 4);
  const merged = new Map();
  const searches = await Promise.allSettled(variants.map((variant) => fetchText(`${base}/search?q=${encodeURIComponent(variant)}`, null, 12000)));
  for (const result of searches) {
    if (result.status !== 'fulfilled' || result.value.status !== 200) continue;
    for (const item of parseSearch(result.value.text, result.value.url || base)) {
      if (!merged.has(item.url)) merged.set(item.url, item);
    }
  }
  const results = [...merged.values()]
    .map((item, index) => ({ item, index, score: tokens.filter((token) => item.title.toLowerCase().includes(token.toLowerCase())).length }))
    .sort((a, b) => (b.score - a.score) || (a.index - b.index))
    .map((entry) => entry.item)
    .slice(0, 10);
  if (!results.length) return ctx.reply(`مفيش نتايج لـ "${short(text, 30)}" على اكوام. جرّب الاسم بالإنجليزي أو جزء منه.`);
  setSession(sessionId(m), { kind: 'akwam-search', items: results });
  return ctx.choices({
    title: `فيلم: ${short(text, 40)}`,
    body: 'اختار من اكوام:',
    options: results.map((item, i) => ({
      id: `.فيلم-تحميل ${i + 1}`,
      label: short(item.title, 55),
      description: [item.type === 'series' ? 'مسلسل' : 'فيلم', item.quality, item.rating ? `تقييم ${item.rating}` : ''].filter(Boolean).join(' · ')
    }))
  });
};

handler.command = ['فيلم', 'فيلم-تحميل', 'فيلم-حلقة', 'فيلم-سيرفر', 'فيلم-جودة'];
handler.help = ['فيلم <اسم> — بحث وتحميل أفلام من اكوام'];
handler.tags = ['download'];

export { parDownload as downloadToFile };
export default handler;
