import sharp from 'sharp';

const API = 'https://api.vexeldev.bond/api/ai-tools/image-edit';
const TIMEOUT = 180000;
const MAX_INPUT = 10 * 1024 * 1024;

const handler = async (m, ctx) => {
  const text = String(m.text || '').trim();
  const target = m.quoted?.isMedia ? m.quoted : (m.isMedia ? m : null);
  if (!target) return ctx.reply('رد على صورة واكتب التعديل: .تعديل-صورة <الوصف>\nمثال: .تعديل-صورة خليها أبيض وأسود');
  if (!text) return ctx.reply('اكتب التعديل المطلوب: .تعديل-صورة <الوصف>\nمثال: .تعديل-صورة خليها أبيض وأسود');
  try {
    const buffer = await ctx.download(target);
    if (!buffer || !buffer.length) return ctx.reply('مقدرتش أنزل الصورة.');
    if (buffer.length > MAX_INPUT) return ctx.reply('الصورة كبيرة أوي، ابعت صورة أصغر.');
    const image = await sharp(buffer).jpeg({ quality: 92 }).toBuffer();
    await ctx.reply('بعدّل الصورة، ممكن تاخد شوية ثواني.');
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image: `data:image/jpeg;base64,${image.toString('base64')}`, prompt: text }),
      signal: AbortSignal.timeout(TIMEOUT)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !data?.image) {
      const reason = String(data?.error || data?.message || `HTTP ${res.status}`).slice(0, 120);
      throw new Error(reason);
    }
    const raw = String(data.image).replace(/^data:[^;]+;base64,/, '');
    const edited = Buffer.from(raw, 'base64');
    if (!edited.length) throw new Error('رد فاضي من السيرفر');
    const jpeg = await sharp(edited).jpeg({ quality: 92 }).toBuffer();
    return await ctx.image(jpeg, { caption: text.slice(0, 120) });
  } catch (error) {
    const message = String(error?.message || error);
    const reason = /timeout|aborted/i.test(message) ? 'السيرفر اتأخر، جرب تاني.' : message.slice(0, 140);
    return ctx.reply(`مش قادر أعدل الصورة: ${reason}`);
  }
};

handler.command = ['تعديل-صورة'];
handler.help = ['تعديل-صورة <الوصف> — يعدل صورة مردود عليها بالذكاء الاصطناعي'];
handler.tags = ['ai'];

export default handler;
