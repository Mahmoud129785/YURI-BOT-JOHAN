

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
const PLATFORM = 'telegram';

const handler = async (m, ctx) => {
const { labelOf, sendMedia } = ctx.media;
  const text = String(m.text || '').trim();
  if (!text) return ctx.reply('ابعت لينك: .تليجرام <لينك>');
  if (!isLink(text)) return ctx.reply('تليجرام لينك بس، مفيش بحث.');
  try {
    const info = await apiGet({ url: text.split(/\s+/)[0] });
    const format = pickFormat(info.formats);
    if (!format) return ctx.reply('مفيش ملف قابل للتحميل في اللينك ده.');
    const sizeMb = Number(format.sizeMb || 0);
    if (sizeMb && sizeMb * 1024 * 1024 > MAX_BYTES) {
      return ctx.reply(`الملف حجمه ${Math.round(sizeMb)} ميجا، وأكبر من الحجم اللي واتساب بيقبله.`);
    }
    const caption = [labelOf(info.platform || PLATFORM), short(info.title, 80), info.uploader ? `@${clean(info.uploader)}` : ''].filter(Boolean).join('\n');
    await sendMedia(ctx, m.chat, { url: format.url, kind: kindOf(format), caption, filename: info.title || PLATFORM });
    return true;
  } catch (error) {
    return ctx.reply(`فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['تليجرام'];
handler.help = ['تليجرام <لينك> — تحميل من تليجرام'];
handler.tags = ['download'];

export default handler;

const API = 'https://api.vexeldev.bond';
async function apiGet(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  const res = await fetch(`${API}/api/download/all?${query}`, { signal: AbortSignal.timeout(60000) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(String(data?.error || data?.message || `HTTP ${res.status}`).slice(0, 100));
  if (!data) throw new Error(`HTTP ${res.status}`);
  return data;
}
