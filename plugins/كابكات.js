

const MAX_BYTES = 64 * 1024 * 1024;
const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const isLink = (value) => /^https?:\/\//i.test(clean(value));
const kindOf = (format) => {
  if (format?.kind) return format.kind;
  return /^(mp3|m4a|opus|ogg|wav|aac)$/i.test(format?.ext || '') ? 'audio' : 'video';
};
const pickFormat = (formats) => {
  const list = Array.isArray(formats) ? formats.filter((item) => item && item.url && !/m3u8/i.test(item.ext || '')) : [];
  return list.find((item) => item.kind === 'video' || item.kind === 'file')
    || list.find((item) => item.kind === 'image' || item.kind === 'photo')
    || list.find((item) => item.kind === 'audio')
    || list[0]
    || null;
};
const PLATFORM = 'capcut';

const handler = async (m, ctx) => {
const { labelOf, sendMedia, sessionId, setSession } = ctx.media;
  const text = String(m.text || '').trim();
  if (!text) return ctx.reply('اكتب لينك أو كلمة: .كابكات <لينك أو كلمة>');
  try {
    if (isLink(text)) {
      await ctx.reply('بيحمّل…');
      const apiStart = Date.now();
      const info = await apiGet({ url: text.split(/\s+/)[0] });
      console.log(`[كابكات] api=${Date.now() - apiStart}ms sizeMb=${info?.formats?.[0]?.sizeMb || '?'} link=${text.split(/\s+/)[0].slice(0, 120)}`);
      const format = pickFormat(info.formats);
      if (!format) return ctx.reply('مفيش ملف قابل للتحميل في اللينك ده.');
      const sizeMb = Number(format.sizeMb || 0);
      if (sizeMb && sizeMb * 1024 * 1024 > MAX_BYTES) {
        return ctx.reply(`الملف حجمه ${Math.round(sizeMb)} ميجا، وأكبر من الحجم اللي واتساب بيقبله.`);
      }
      const caption = [labelOf(info.platform || PLATFORM), short(info.title, 80), info.uploader ? `@${clean(info.uploader)}` : ''].filter(Boolean).join('\n');
      await sendMedia(ctx, m.chat, { url: format.url, kind: kindOf(format), caption, filename: info.title || PLATFORM });
      return true;
    }
    const searchStart = Date.now();
    const data = await apiGet({ platform: PLATFORM, q: text });
    console.log(`[كابكات] search=${Date.now() - searchStart}ms results=${(data?.results || []).length}`);
    const results = (data.results || []).slice(0, 8);
    if (!results.length) return ctx.reply('مفيش نتايج للبحث ده.');
    setSession(sessionId(m), { kind: 'platform-search', items: results, platform: PLATFORM });
    return ctx.choices({
            title: `${labelOf(PLATFORM)}: ${short(text, 40)}`,
      body: 'اختار نتيجة:',
      options: results.map((item, index) => ({ id: `.بحث-اختيار ${index + 1}`, label: short(item.title || `نتيجة ${index + 1}`, 55) }))
    });
  } catch (error) {
    const message = String(error?.message || error);
    if (/timeout|abort|ETIMEDOUT/i.test(message)) return ctx.reply('السيرفر اتأخر، جرب تاني.');
    return ctx.reply(`فشل: ${short(message, 100)}`);
  }
};

handler.command = ['كابكات'];
handler.help = ['كابكات <لينك أو كلمة> — تحميل أو بحث في كابكات'];
handler.tags = ['download'];

export default handler;

const API = 'https://api.vexeldev.bond';
async function apiGet(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  const res = await fetch(`${API}/api/download/all?${query}`, { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}
