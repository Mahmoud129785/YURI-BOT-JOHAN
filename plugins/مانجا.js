import { join } from 'node:path';
import { createWriteStream } from 'node:fs';
import { unlink, statfs, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';


const CHAPTER_CACHE = '/tmp/newwa-chapters';
const chapterPath = (slug, number) => `${CHAPTER_CACHE}/${String(slug).replace(/[^a-zA-Z0-9_-]/g, '_')}-${number}.pdf`;
async function freshChapterPath(slug, number) {
  try {
    const file = chapterPath(slug, number);
    const info = await stat(file);
    if (Date.now() - info.mtimeMs > 45 * 60 * 1000) return null;
    return file;
  } catch { return null; }
}
async function storeChapter(slug, number, buffer) {
  try {
    await mkdir(CHAPTER_CACHE, { recursive: true });
    await writeFile(chapterPath(slug, number), buffer);
  } catch {}
}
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
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const TYPE = 'manga';

async function downloadToFile(url, { maxBytes = 60 * 1024 * 1024, ext = 'bin' } = {}) {
  const control = new AbortController();
  let idle = setTimeout(() => control.abort(), 60000);
  const kick = () => {
    clearTimeout(idle);
    idle = setTimeout(() => control.abort(), 60000);
  };
  let path = null;
  try {
    const res = await fetch(url, { signal: control.signal, headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36' } });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new Error(`حجمه ${Math.ceil(declared / 1048576)} ميجا`);
    const room = await statfs(tmpdir());
    const free = Number(room.bavail) * Number(room.bsize);
    if (free < maxBytes + 67108864) throw new Error('مفيش مساحة كفاية على السيرفر');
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
    console.log(`[media] rss=${Math.round(process.memoryUsage().rss / 1048576)}MB size=${Math.round(total / 1024)}KB ext=${ext}`);
    return { path, size: total };
  } catch (error) {
    if (path) await unlink(path).catch(() => {});
    if (error?.name === 'AbortError') throw new Error('التحميل اتأخر واتقفل');
    throw error;
  } finally {
    clearTimeout(idle);
  }
}

const handler = async (m, ctx) => {
  const text = String(m.text || '').trim();
  const session = getSession(sessionId(m)) || {};

  if (m.command === 'مانجا-سلسلة') {
    const index = Number(text) - 1;
    const item = session.kind === 'watch-manga-search' ? session.items?.[index] : null;
    if (!item) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .مانجا');
    const data = await watchApi('manga', { slug: item.slug });
    const all = data.series?.chapters || [];
    const chapters = all.slice(-10).reverse();
    if (!chapters.length) return ctx.reply('مفيش فصول متاحة للعمل ده.');
    setSession(sessionId(m), { kind: 'watch-manga-series', slug: item.slug, title: item.title, chapters });
    return ctx.choices({
      title: short(item.title, 50),
      body: `عدد الفصول: ${all.length}\nاختار الفصل:`,
      options: chapters.map((chapter, i) => ({ id: `.مانجا-فصل ${i + 1}`, label: `فصل ${chapter.number}`, description: chapter.pages ? `${chapter.pages} صفحة` : '' }))
    });
  }

  if (m.command === 'مانجا-فصل') {
    const index = Number(text) - 1;
    const chapter = session.kind === 'watch-manga-series' ? session.chapters?.[index] : null;
    if (!chapter || !session.slug) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .مانجا');
    const url = `https://api.vexeldev.bond/api/manga?slug=${encodeURIComponent(session.slug)}&chapter=${encodeURIComponent(chapter.number)}&format=pdf`;
    const label = `${session.title || session.slug} — فصل ${chapter.number}`;
    const fail = async (reason) => ctx.reply([`مقدرتش أبعت الملف: ${reason}`, '', 'حمّل الفصل من اللينك ده:', url].join('\n'));
    try {
      const limit = Number(process.env.WATCH_MAX_MB || 60) * 1024 * 1024;
      const cached = await freshChapterPath(session.slug, chapter.number);
      if (cached) {
        await ctx.conn.sendMessage(m.chat, { document: { url: cached }, mimetype: 'application/pdf', fileName: `${session.slug}-${chapter.number}.pdf`, caption: label }, { quoted: m });
        return true;
      }
      await ctx.reply('⏳ بجهّز الفصل…');
      const file = await downloadToFile(url, { maxBytes: limit, ext: 'pdf' });
      await storeChapter(session.slug, chapter.number, await readFile(file.path)).catch(() => {});
      try {
        await ctx.conn.sendMessage(m.chat, { document: { url: file.path }, mimetype: 'application/pdf', fileName: `${session.slug}-${chapter.number}.pdf`, caption: label }, { quoted: m });
      } finally {
        await unlink(file.path).catch(() => {});
      }
      return true;
    } catch (error) {
      return await fail(String(error?.message || error).slice(0, 80));
    }
  }

  if (!text) return ctx.reply('اكتب الاسم: .مانجا <اسم>');
  const data = await watchApi('manga', { q: text });
  const results = (data.results || []).filter((item) => item.type === TYPE).slice(0, 8);
  if (!results.length) return ctx.reply('مفيش نتايج للبحث ده.');
  setSession(sessionId(m), { kind: 'watch-manga-search', items: results });
  return ctx.choices({
    title: `مانجا: ${short(text, 40)}`,
    body: 'اختار العمل:',
    options: results.map((item, i) => ({ id: `.مانجا-سلسلة ${i + 1}`, label: short(item.title, 55), description: item.chapters ? `${item.chapters} فصل` : '' }))
  });
};

handler.command = ['مانجا', 'مانجا-سلسلة', 'مانجا-فصل'];
handler.help = ['مانجا <اسم> — بحث وقراءة'];
handler.tags = ['download'];

export default handler;
