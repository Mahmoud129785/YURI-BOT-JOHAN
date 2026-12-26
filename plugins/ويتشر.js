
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
async function watchApi(path, params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  const query = search.toString();
  const res = await fetch(`https://api.vexeldev.bond/api/${path}${query ? `?${query}` : ''}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}


const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const serverName = (s) => (/pixeldrain|^PD$/i.test(String(s?.host || s?.server || '')) ? 'pixeldrain' : 'mediafire');
const showServers = (ctx, m, name, ep, groups) => ctx.choices({
  title: `${short(name, 40)} — حلقة ${ep?.id ?? ''}`,
  body: 'اختار السيرفر:',
  options: groups.slice(0, 10).map((g, i) => ({ id: `.ويتشر-سيرفر ${i + 1}`, label: g.server, description: `${g.items.length} جودة شغالة` }))
});
const showQualities = (ctx, m, name, ep, group, body) => ctx.choices({
  title: `${short(name, 40)} — حلقة ${ep?.id ?? ''}`,
  body: `${body} (${group?.server || ''})`,
  options: (group?.items || []).slice(0, 10).map((s, i) => ({ id: `.ويتشر-جودة ${i + 1}`, label: s.quality || '—', description: s.size ? `الحجم ${s.size}` : 'تحميل النسخة دي' }))
});
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const handler = async (m, ctx) => {
  const text = String(m.text || '').trim();
  const session = getSession(sessionId(m)) || {};

  if (m.command === 'ويتشر-عمل') {
    const index = Number(text) - 1;
    const item = session.kind === 'watch-anime-search' ? session.items?.[index] : null;
    if (!item) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .ويتشر');
    const data = await watchApi('download/witcher', { stage: 'series', name: item.name });
    const episodes = (data.episodes || []).slice(0, 10);
    if (!episodes.length) return ctx.reply('مفيش حلقات للعمل ده.');
    setSession(sessionId(m), { kind: 'watch-anime-series', name: item.name, episodes });
    return ctx.choices({
      title: short(item.name, 50),
      body: `عدد الحلقات: ${data.episodes_count || episodes.length}\nاختار الحلقة:`,
      options: episodes.map((ep, i) => ({ id: `.ويتشر-حلقة ${i + 1}`, label: short(ep.name || ep.id, 50), description: `حلقة ${ep.id}` }))
    });
  }

  if (m.command === 'ويتشر-حلقة') {
    const index = Number(text) - 1;
    const ep = session.kind === 'watch-anime-series' ? session.episodes?.[index] : null;
    if (!ep || !session.name) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .ويتشر');
    const data = await watchApi('download/witcher', { stage: 'episode', name: session.name, ep: ep.id });
    const candidates = (data.servers || []).filter((s) => /pixeldrain|mediafire|^PD$|^MF$/i.test(String(s.host || s.server || '')));
    if (!candidates.length) return ctx.reply('مفيش سيرفر مناسب للحلقة دي (pixeldrain أو mediafire).');
    const checked = await Promise.all(candidates.map(async (s) => {
      const server = serverName(s);
      try {
        const link = await watchApi('download/witcher', { stage: 'link', name: session.name, ep: ep.id, server, quality: s.quality });
        const direct = link?.download?.direct;
        if (!direct) return null;
        return { server, quality: s.quality || '', direct, size: link?.download?.size || null, headers: link?.download?.headers || {} };
      } catch {
        return null;
      }
    }));
    const servers = checked.filter(Boolean);
    if (!servers.length) return ctx.reply('سيرفرات الحلقة دي مش شغالة دلوقتي. جرّب حلقة تانية أو بعد شوية.');
    const groups = [];
    for (const entry of servers) {
      let group = groups.find((g) => g.server === entry.server);
      if (!group) { group = { server: entry.server, items: [] }; groups.push(group); }
      group.items.push(entry);
    }
    setSession(sessionId(m), { ...session, kind: 'watch-anime-server', groups, ep });
    return showServers(ctx, m, session.name, ep, groups);
  }

  if (m.command === 'ويتشر-سيرفر') {
    const index = Number(text) - 1;
    const group = session.kind === 'watch-anime-server' ? session.groups?.[index] : null;
    if (!group || !session.name || !session.ep) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .ويتشر');
    setSession(sessionId(m), { ...session, kind: 'watch-anime-quality', group });
    return showQualities(ctx, m, session.name, session.ep, group, 'اختار الجودة:');
  }

  if (m.command === 'ويتشر-جودة') {
    const index = Number(text) - 1;
    const pick = session.kind === 'watch-anime-quality' ? session.group?.items?.[index] : null;
    if (!pick || !session.name || !session.ep) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .ويتشر');
    const server = serverName(pick);
    const quality = pick.quality || '';
    try {
      const direct = pick.direct;
      if (!direct) throw new Error('مفيش لينك مباشر');
      await ctx.reply('⏳ بحمّل الحلقة…');
      console.log('[witcher] download start', server, quality);
      const file = await parDownload(direct, { maxBytes: 500 * 1024 * 1024, ext: 'mp4', headers: pick.headers || {} });
      console.log('[witcher] download done', Math.round(file.size / 1048576) + 'MB');
      try {
        await ctx.conn.sendMessage(m.chat, {
          document: { url: file.path },
          mimetype: 'video/mp4',
          fileName: `${session.name} - ${session.ep.id} - ${quality}.mp4`,
          caption: `${session.name} — حلقة ${session.ep.id} — ${quality}`
        }, { quoted: m });
      } finally {
        await unlink(file.path).catch(() => {});
      }
      return true;
    } catch (error) {
      await ctx.reply(`سيرفر ${server} (${quality}) فشل: ${short(error?.message || error, 40)}. اختار جودة تانية.`);
      return showQualities(ctx, m, session.name, session.ep, session.group, 'اختار جودة تانية:');
    }
  }

  if (!text) return ctx.reply('اكتب اسم الأنمي: .ويتشر <اسم>');
  const data = await watchApi('download/witcher', { stage: 'search', q: text });
  const results = (data.results || []).slice(0, 8);
  if (!results.length) return ctx.reply('مفيش نتايج للبحث ده.');
  setSession(sessionId(m), { kind: 'watch-anime-search', items: results });
  return ctx.choices({
    title: `ويتشر: ${short(text, 40)}`,
    body: 'اختار العمل:',
    options: results.map((item, i) => ({ id: `.ويتشر-عمل ${i + 1}`, label: short(item.name, 55), description: item.type || '' }))
  });
};

handler.command = ['ويتشر', 'ويتشر-عمل', 'ويتشر-حلقة', 'ويتشر-سيرفر', 'ويتشر-جودة'];
handler.help = ['ويتشر <اسم> — بحث وتحميل أنمي'];
handler.tags = ['download'];

export default handler;

import { createWriteStream } from 'node:fs';
import { downloadToFilePar as parDownload } from '../lib/kit.js';
import { unlink, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

async function downloadToFile(url, { maxBytes = 500 * 1024 * 1024, ext = 'bin', headers = {} } = {}) {
  const control = new AbortController();
  let idle = setTimeout(() => control.abort(), 60000);
  const kick = () => {
    clearTimeout(idle);
    idle = setTimeout(() => control.abort(), 60000);
  };
  let path = null;
  try {
    const res = await fetch(url, { signal: control.signal, headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36', ...(headers || {}) } });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new Error(`حجمه ${Math.ceil(declared / 1048576)} ميجا`);
    const room = await statfs(tmpdir());
    if (Number(room.bavail) * Number(room.bsize) < maxBytes + 268435456) throw new Error('مفيش مساحة كفاية');
    path = join(tmpdir(), `newwa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
    let total = 0;
    const meter = new Transform({
      transform(chunk, encoding, done) {
        total += chunk.length;
        if (total > maxBytes) return done(new Error('الملف أكبر من الحد'));
        kick();
        done(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(res.body), meter, createWriteStream(path));
    if (!total) throw new Error('الملف نزل فاضي');
    return { path, size: total };
  } catch (error) {
    if (path) await unlink(path).catch(() => {});
    if (error?.name === 'AbortError') throw new Error('التحميل اتأخر');
    throw error;
  } finally {
    clearTimeout(idle);
  }
}
