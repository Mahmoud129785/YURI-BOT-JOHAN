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

const handler = async (m, ctx) => {
  const target = m.quoted?.isMedia ? m.quoted : (m.isMedia ? m : null);
  if (!target) return ctx.reply('رد على ملصق أو صورة مع الأمر.');
  const id = randomBytes(4).toString('hex');
  const input = join(tmpdir(), `img_${id}.in`);
  const output = join(tmpdir(), `img_${id}.png`);
  try {
    const buffer = await ctx.download(target);
    if (!buffer || !buffer.length) return ctx.reply('مقدرتش أنزل الملف.');
    const kind = kindOf(buffer);
    if (kind === 'webm' || kind === 'video') {
      await writeFile(input, buffer);
      await run(['-y', '-loglevel', 'error', '-i', input, '-frames:v', '1', '-vcodec', 'png', output]);
      const frame = await readFile(output);
      if (!frame.length) return ctx.reply('مقدرتش أطلع صورة من الملف ده.');
      return await ctx.image(frame);
    }
    if (kind !== 'webp' && kind !== 'image') return ctx.reply('الملف ده مش ملصق ولا صورة.');
    const image = await sharp(buffer).png().toBuffer();
    return await ctx.image(image);
  } catch (error) {
    return ctx.reply(`مش قادر أحول الملف لصورة: ${String(error?.message || error).slice(0, 100)}`);
  } finally {
    unlink(input).catch(() => null);
    unlink(output).catch(() => null);
  }
};

handler.command = ['لصورة', 'لصوره'];
handler.help = ['لصورة — يحول ملصق أو فيديو لصورة'];
handler.tags = ['tools'];

export default handler;
