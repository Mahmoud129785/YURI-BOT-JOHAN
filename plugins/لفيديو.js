import { execFile } from 'node:child_process';
import sharp from 'sharp';
import { writeFile, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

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
  if (head === 'ftyp') return 'video';
  return 'unknown';
};

const toMp4 = async (source, output) => {
  await run(['-y', '-loglevel', 'error', '-i', source, '-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', output]);
};

const stillToMp4 = async (source, output) => {
  await run(['-y', '-loglevel', 'error', '-loop', '1', '-i', source, '-t', '3', '-r', '30', '-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', output]);
};

const handler = async (m, ctx) => {
  const target = m.quoted?.isMedia ? m.quoted : (m.isMedia ? m : null);
  if (!target) return ctx.reply('رد على ملصق أو صورة عشان أحولها فيديو.');
  const id = randomBytes(4).toString('hex');
  const input = join(tmpdir(), `stk_${id}.in`);
  const output = join(tmpdir(), `stk_${id}.mp4`);
  try {
    const buffer = await ctx.download(target);
    if (!buffer || !buffer.length) return ctx.reply('مقدرتش أنزل الملف.');
    const kind = kindOf(buffer);
    if (kind === 'video') {
      return ctx.reply('ده فيديو أصلاً.');
    }
    if (kind === 'webm') {
      await writeFile(input, buffer);
      await toMp4(input, output);
    } else if (kind === 'webp' || kind === 'image') {
      const meta = await sharp(buffer, { animated: true }).metadata().catch(() => null);
      const animated = Number(meta?.pages || 1) > 1;
      if (animated) {
        const gif = await sharp(buffer, { animated: true }).gif().toBuffer();
        await writeFile(input, gif);
        await toMp4(input, output);
      } else {
        const png = await sharp(buffer).png().toBuffer();
        await writeFile(input, png);
        await stillToMp4(input, output);
      }
    } else {
      return ctx.reply('الملف ده مش ملصق ولا صورة أعرف أحولها.');
    }
    const video = await readFile(output);
    if (!video.length) return ctx.reply('الملف الناتج فاضي.');
    return await ctx.video(video);
  } catch (error) {
    return ctx.reply(`مش قادر أحول الملف لفيديو: ${String(error?.message || error).slice(0, 100)}`);
  } finally {
    unlink(input).catch(() => null);
    unlink(output).catch(() => null);
  }
};

handler.command = ['لفيديو'];
handler.help = ['لفيديو — يحول ملصق أو صورة لفيديو'];
handler.tags = ['tools'];

export default handler;
