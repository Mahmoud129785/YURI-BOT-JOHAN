

const MAX_BYTES = 64 * 1024 * 1024;
const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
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
const handler = async (m, ctx) => {
const { QUALITIES, getSession, labelOf, sendMedia, sessionId, setSession, ytIdFrom, ytInfo } = ctx.media;
  const index = Number(String(m.text || '').trim()) - 1;
  const session = getSession(sessionId(m));
  if (!session || session.kind !== 'platform-search' || !session.items?.[index]) {
    return ctx.reply('الجلسة انتهت. ابحث تاني بأمر .بحث');
  }
  const item = session.items[index];
  const link = item.url || item.media;
  if (!link) return ctx.reply('النتيجة دي ملهاش لينك.');

  try {
    const videoId = ytIdFrom(link);
    if (videoId) {
      const info = await ytInfo(videoId);
      setSession(sessionId(m), { kind: 'youtube', videoId, title: info.title });
      return ctx.choices({
                title: short(info.title, 60),
        body: 'اختار الجودة:',
        options: QUALITIES.map((quality) => ({ id: `.يوتيوب-جودة ${quality.name}`, label: quality.label }))
      });
    }

    const info = await apiGet({ url: link });
    const format = pickFormat(info.formats);
    if (!format) return ctx.reply('مفيش ملف قابل للتحميل في النتيجة دي.');
    const sizeMb = Number(format.sizeMb || 0);
    if (sizeMb && sizeMb * 1024 * 1024 > MAX_BYTES) {
      return ctx.reply(`الملف حجمه ${Math.round(sizeMb)} ميجا، وأكبر من الحجم اللي واتساب بيقبله.`);
    }
    const caption = [labelOf(info.platform || session.platform), short(info.title || item.title, 80)].filter(Boolean).join('\n');
    await sendMedia(ctx, m.chat, { url: format.url, kind: kindOf(format), caption, filename: info.title || item.title });
    return true;
  } catch (error) {
    return ctx.reply(`التحميل فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['بحث-اختيار'];
handler.help = ['بحث-اختيار <رقم> — ينزّل نتيجة من البحث'];
handler.tags = ['search'];

export default handler;

const API = 'https://api.vexeldev.bond';
async function apiGet(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  const res = await fetch(`${API}/api/download/all?${query}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}
