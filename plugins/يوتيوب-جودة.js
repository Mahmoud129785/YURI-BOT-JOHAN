

const MAX_BYTES = 64 * 1024 * 1024;
const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const handler = async (m, ctx) => {
  const { getSession, sendMedia, sessionId, ytConvert } = ctx.media;
  const quality = String(m.text || '').trim().split(/\s+/)[0] || '';
  const session = getSession(sessionId(m));
  if (!session || session.kind !== 'youtube' || !session.videoId) {
    return ctx.reply('اختار الفيديو الأول بأمر .يوتيوب');
  }
  if (!quality) return ctx.reply('اختار الجودة من القايمة.');
  try {
    const file = await ytConvert(session.videoId, quality);
    if (file.size && file.size > MAX_BYTES) {
      return ctx.reply(`الملف حجمه ${Math.round(file.size / 1048576)} ميجا، وأكبر من الحجم اللي واتساب بيقبله.`);
    }
    const caption = [short(session.title, 70), `الجودة: ${file.quality.label}`].filter(Boolean).join('\n');
    await sendMedia(ctx, m.chat, {
      url: file.url,
      kind: file.quality.kind,
      caption,
      filename: file.filename || session.title
    });
    return true;
  } catch (error) {
    return ctx.reply(`التحميل فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['يوتيوب-جودة'];
handler.help = ['يوتيوب-جودة <جودة> — ينزّل الفيديو أو الصوت'];
handler.tags = ['download'];

export default handler;
