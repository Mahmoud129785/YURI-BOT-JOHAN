import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';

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
const TYPE = 'manhwa';

const handler = async (m, ctx) => {
  const text = String(m.text || '').trim();
  const session = getSession(sessionId(m)) || {};

  if (m.command === 'مانهوا-سلسلة') {
    const index = Number(text) - 1;
    const item = session.kind === 'watch-manga-search' ? session.items?.[index] : null;
    if (!item) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .مانهوا');
    const data = await watchApi('manga', { slug: item.slug });
    const all = data.series?.chapters || [];
    const chapters = all.slice(-10).reverse();
    if (!chapters.length) return ctx.reply('مفيش فصول متاحة للعمل ده.');
    setSession(sessionId(m), { kind: 'watch-manga-series', slug: item.slug, title: item.title, chapters });
    return ctx.choices({
      title: short(item.title, 50),
      body: `عدد الفصول: ${all.length}\nاختار الفصل:`,
      options: chapters.map((chapter, i) => ({ id: `.مانهوا-فصل ${i + 1}`, label: `فصل ${chapter.number}`, description: chapter.pages ? `${chapter.pages} صفحة` : '' }))
    });
  }

  if (m.command === 'مانهوا-فصل') {
    const index = Number(text) - 1;
    const chapter = session.kind === 'watch-manga-series' ? session.chapters?.[index] : null;
    if (!chapter || !session.slug) return ctx.reply('الجلسة انتهت. ابحث تاني بـ .مانهوا');
    const url = `https://api.vexeldev.bond/api/manga?slug=${encodeURIComponent(session.slug)}&chapter=${encodeURIComponent(chapter.number)}&format=pdf`;
    const label = `${session.title || session.slug} — فصل ${chapter.number}`;
    const fail = async (reason) => ctx.reply([`مقدرتش أبعت الملف: ${reason}`, '', 'حمّل الفصل من اللينك ده:', url].join('\n'));
    try {
      const cached = await freshChapterPath(session.slug, chapter.number);
      if (cached) {
        const buffer = await readFile(cached);
        if (buffer.length) {
          await ctx.conn.sendMessage(m.chat, { document: buffer, mimetype: 'application/pdf', fileName: `${session.slug}-${chapter.number}.pdf`, caption: label }, { quoted: m });
          return true;
        }
      }
      await ctx.reply('⏳ بجهّز الفصل…');
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) return await fail(`HTTP ${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      await storeChapter(session.slug, chapter.number, buffer);
      const limit = Number(process.env.WATCH_MAX_MB || 60) * 1024 * 1024;
      if (buffer.length > limit) return await fail(`حجمه ${Math.round(buffer.length / 1024 / 1024)} ميجا`);
      await ctx.conn.sendMessage(m.chat, { document: buffer, mimetype: 'application/pdf', fileName: `${session.slug}-${chapter.number}.pdf`, caption: label }, { quoted: m });
      return true;
    } catch (error) {
      return await fail(String(error?.message || error).slice(0, 80));
    }
  }

  if (!text) return ctx.reply('اكتب الاسم: .مانهوا <اسم>');
  const data = await watchApi('manga', { q: text });
  const results = (data.results || []).filter((item) => item.type === TYPE).slice(0, 8);
  if (!results.length) return ctx.reply('مفيش نتايج للبحث ده.');
  setSession(sessionId(m), { kind: 'watch-manga-search', items: results });
  return ctx.choices({
    title: `مانهوا: ${short(text, 40)}`,
    body: 'اختار العمل:',
    options: results.map((item, i) => ({ id: `.مانهوا-سلسلة ${i + 1}`, label: short(item.title, 55), description: item.chapters ? `${item.chapters} فصل` : '' }))
  });
};

handler.command = ['مانهوا', 'مانهوا-سلسلة', 'مانهوا-فصل'];
handler.help = ['مانهوا <اسم> — بحث وقراءة'];
handler.tags = ['download'];

export default handler;
