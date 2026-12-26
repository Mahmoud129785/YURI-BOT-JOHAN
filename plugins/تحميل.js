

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
const handler = async (m, ctx) => {
const { QUALITIES, labelOf, sendMedia, sessionId, setSession, spotFromUrl, ytIdFrom, ytInfo } = ctx.media;
  const link = String(m.text || '').trim().split(/\s+/).find(isLink);
  if (!link) return ctx.reply('ابعت اللينك مع الأمر: .تحميل <لينك>');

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

    if (/open\.spotify\.com|spotify\.com\//i.test(link)) {
      const tracks = await spotFromUrl(link);
      if (!tracks.length) return ctx.reply('مفيش حاجة قابلة للتحميل في اللينك ده.');
      setSession(sessionId(m), { kind: 'spotify', items: tracks });
      return ctx.choices({
                title: 'سبوتيفاي',
        body: 'اختار الأغنية:',
        options: tracks.map((track, index) => ({
          id: `.سبوتيفاي-اختيار ${index + 1}`,
          label: short(`${track.title} — ${track.artist}`, 55)
        }))
      });
    }

    const info = await apiGet({ url: link });
    const format = pickFormat(info.formats);
    if (!format) return ctx.reply('مفيش ملف قابل للتحميل في اللينك ده.');
    const sizeMb = Number(format.sizeMb || 0);
    if (sizeMb && sizeMb * 1024 * 1024 > MAX_BYTES) {
      return ctx.reply(`الملف حجمه ${Math.round(sizeMb)} ميجا، وأكبر من الحجم اللي واتساب بيقبله.`);
    }
    const caption = [
      labelOf(info.platform),
      short(info.title, 80),
      info.uploader ? `@${clean(info.uploader)}` : ''
    ].filter(Boolean).join('\n');
    await sendMedia(ctx, m.chat, { url: format.url, kind: kindOf(format), caption, filename: info.title || info.platform });
    return true;
  } catch (error) {
    return ctx.reply(`التحميل فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['تحميل', 'dl'];
handler.help = ['تحميل <لينك> — تحميل من أي منصة'];
handler.tags = ['download'];

export default handler;

const API = 'https://api.vexeldev.bond';
async function apiGet(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  const res = await fetch(`${API}/api/download/all?${query}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}
