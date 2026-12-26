
import sharp from 'sharp';

const LEVELS = 6;

function posterize(buffer) {
  const step = 255 / (LEVELS - 1);
  for (let i = 0; i < buffer.length; i++) {
    buffer[i] = Math.round(Math.round(buffer[i] / step) * step);
  }
  return buffer;
}

export async function cartoonize(input) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  posterize(data);
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .linear(1.3, -38.4)
    .modulate({ saturation: 0.7 })
    .jpeg({ quality: 90 })
    .toBuffer();
}

const handler = async (m, ctx) => {
  const target = m.quoted?.isMedia && /image/i.test(String(m.quoted.mediaType || '')) ? m.quoted : null;
  if (!target) return ctx.reply('ابعت صورة أو اعمل ريبلاي على صورة.');
  try {
    const input = await ctx.download(target);
    if (!input || !input.length) return ctx.reply('مقدرتش أنزل الصورة.');
    const out = await cartoonize(input);
    return await ctx.image(out, { caption: 'الصورة اتحولت لرسم مانجا/كرتون.' });
  } catch (error) {
    return ctx.reply(`حصلت مشكلة وإحنا بنحول الصورة: ${String(error?.message || error).slice(0, 80)}`);
  }
};

handler.command = ['كرتون'];
handler.help = ['كرتون — يحول الصورة لرسم كرتوني (بالرد على صورة)'];
handler.tags = ['image'];

export default handler;
