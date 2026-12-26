import { execFile } from 'node:child_process';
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
  if (buffer.subarray(4, 8).toString('latin1') === 'ftyp' || head === 'moov' || head === 'mdat') return 'video';
  return 'unknown';
};

const handler = async (m, ctx) => {
  const target = m.quoted?.isMedia ? m.quoted : (m.isMedia ? m : null);
  if (!target) return ctx.reply('رد على فيديو أو رسالة صوتية عشان أحولها ريكورد.');
  const id = randomBytes(4).toString('hex');
  const input = join(tmpdir(), `aud_${id}.in`);
  const output = join(tmpdir(), `aud_${id}.mp3`);
  try {
    const buffer = await ctx.download(target);
    if (!buffer || !buffer.length) return ctx.reply('مقدرتش أنزل الملف.');
    const kind = kindOf(buffer);
    if (kind === 'image' || kind === 'webp') return ctx.reply('الميديا دي مفيش فيها صوت أصلًا.');
    if (kind === 'unknown') return ctx.reply('الملف ده مش فيديو ولا صوت.');
    await writeFile(input, buffer);
    await run(['-y', '-loglevel', 'error', '-i', input, '-vn', '-acodec', 'libmp3lame', '-q:a', '4', output]);
    const audio = await readFile(output);
    if (!audio.length) return ctx.reply('الملف الناتج فاضي.');
    return await ctx.conn.sendMessage(m.chat, { audio, mimetype: 'audio/mpeg', ptt: true });
  } catch (error) {
    const message = String(error?.message || error);
    if (/does not contain any stream|Output file .* does not contain|no stream|Output file is empty|Error opening output files|Invalid argument|Nothing was written/i.test(message)) {
      return ctx.reply('الميديا دي مفيش فيها صوت أصلًا.');
    }
    return ctx.reply(`مش قادر أحول الملف لصوت: ${message.slice(0, 100)}`);
  } finally {
    unlink(input).catch(() => null);
    unlink(output).catch(() => null);
  }
};

handler.command = ['لصوت'];
handler.help = ['لصوت — يحول فيديو أو صوت لريكورد صوتي'];
handler.tags = ['tools'];

export default handler;
