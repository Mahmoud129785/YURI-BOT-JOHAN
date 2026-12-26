import { execFile } from 'node:child_process';
import { writeFile, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';

const run = (args) => new Promise((resolve, reject) => {
  execFile('ffmpeg', args, { timeout: 90000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (error) return reject(new Error(String(stderr || error.message).split('\n').slice(-2).join(' ')));
    resolve(stdout);
  });
});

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

const STICKER_FILTER = 'fps=12,scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';

const handler = async (m, ctx) => {
  const target = m.quoted?.isMedia ? m.quoted : (m.isMedia ? m : null);
  if (!target) return ctx.reply('رد على صورة أو فيديو عشان أحوله ملصق.');
  const id = randomBytes(4).toString('hex');
  const input = join(tmpdir(), `stk_${id}.in`);
  const output = join(tmpdir(), `stk_${id}.webp`);
  try {
    const buffer = await ctx.download(target);
    if (!buffer || !buffer.length) return ctx.reply('مقدرتش أنزل الملف.');
    const kind = kindOf(buffer);
    if (kind === 'webm' || kind === 'video') {
      await writeFile(input, buffer);
      await run(['-y', '-loglevel', 'error', '-i', input, '-vf', STICKER_FILTER, '-c:v', 'libwebp', '-lossless', '0', '-compression_level', '4', '-q:v', '45', '-loop', '0', '-an', '-t', '6', output]);
      const sticker = await readFile(output);
      if (!sticker.length) return ctx.reply('الملصق الناتج فاضي.');
      return await ctx.sticker(sticker);
    }
    if (kind !== 'webp' && kind !== 'image') return ctx.reply('الملف ده مش صورة ولا ملصق.');
    const sticker = await sharp(buffer, { animated: true })
      .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 80 })
      .toBuffer();
    return await ctx.sticker(sticker);
  } catch (error) {
    return ctx.reply(`مش قادر أعمل الملصق: ${String(error?.message || error).slice(0, 100)}`);
  } finally {
    unlink(input).catch(() => null);
    unlink(output).catch(() => null);
  }
};

handler.command = ['ملصق', 'لملصق'];
handler.help = ['ملصق — يحول صورة أو فيديو لملصق'];
handler.tags = ['tools'];

export default handler;
