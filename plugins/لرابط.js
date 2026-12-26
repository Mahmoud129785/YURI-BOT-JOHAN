import { randomBytes } from 'node:crypto';

const kindOf = (buffer) => {
  if (!buffer || buffer.length < 12) return 'unknown';
  const head = buffer.subarray(0, 4).toString('latin1');
  if (head === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return 'webm';
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image';
  if (buffer[0] === 0x89 && buffer[1] === 0x50) return 'image';
  if (head === 'GIF8') return 'image';
  if (buffer.subarray(4, 8).toString('latin1') === 'ftyp' || head === 'moov' || head === 'mdat') return 'video';
  return 'unknown';
};

const EXT = { webp: 'webp', webm: 'webm', image: 'jpg', video: 'mp4', unknown: 'bin' };

const handler = async (m, ctx) => {
  const target = m.quoted?.isMedia ? m.quoted : (m.isMedia ? m : null);
  if (!target) return ctx.reply('رد على صورة أو فيديو أو ملف عشان أرفعه وأجيب اللينك.');
  try {
    const buffer = await ctx.download(target);
    if (!buffer || !buffer.length) return ctx.reply('مقدرتش أنزل الملف.');
    const ext = EXT[kindOf(buffer)] || 'bin';
    const form = new FormData();
    form.append('file', new Blob([buffer]), `file_${randomBytes(4).toString('hex')}.${ext}`);
    const res = await fetch('https://tmpfiles.org/api/v1/upload', { method: 'POST', body: form, signal: AbortSignal.timeout(60000) });
    const data = await res.json().catch(() => null);
    const link = data?.data?.url || '';
    if (!link) return ctx.reply('السيرفر رفض الرفع، جرب تاني.');
    return ctx.reply(link.replace('tmpfiles.org/', 'tmpfiles.org/dl/'));
  } catch (error) {
    return ctx.reply(`مش قادر أرفع الملف: ${String(error?.message || error).slice(0, 100)}`);
  }
};

handler.command = ['لرابط'];
handler.help = ['لرابط — يرفع الميديا ويرجع لينك'];
handler.tags = ['tools'];

export default handler;
