import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const VIDEO_URL = process.env.YURI_TEST_VIDEO_URL || 'https://files.catbox.moe/3vv99e.mp4';
const CACHE = join(process.env.HOME || tmpdir(), '.cache', 'yuri-test.mp4');
const TIMEOUT_MS = 15000;
const ATTEMPTS = 2;
const FAIL_TEXT = 'مش قادر أجيب فيديو التست دلوقتي، جرب تاني بعد شوية';

const describe = (error) => {
  const cause = error?.cause?.code || error?.cause?.message || '';
  return `${error?.name || 'Error'}: ${error?.message || error}${cause ? ` (${cause})` : ''}`;
};

const download = async () => {
  const res = await fetch(VIDEO_URL, {
    headers: { 'user-agent': 'Mozilla/5.0', accept: '*/*' },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 1000) throw new Error(`short body ${buffer.length}B`);
  return buffer;
};

const loadVideo = async () => {
  try {
    if (existsSync(CACHE) && statSync(CACHE).size > 1000) return readFileSync(CACHE);
  } catch (error) {
    console.error(`[تست] cache read failed file=${CACHE} ${describe(error)}`);
  }
  let last;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const buffer = await download();
      try {
        mkdirSync(dirname(CACHE), { recursive: true });
        writeFileSync(CACHE, buffer);
      } catch (error) {
        console.error(`[تست] cache write failed file=${CACHE} ${describe(error)}`);
      }
      console.log(`[تست] video ready ${buffer.length}B from ${VIDEO_URL} attempt=${attempt}`);
      return buffer;
    } catch (error) {
      last = error;
      console.error(`[تست] fetch failed url=${VIDEO_URL} attempt=${attempt}/${ATTEMPTS} ${describe(error)}`);
      if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  throw last;
};

const sendNote = async (m, ctx) => {
  try {
    await ctx.react('⏳');
    const buffer = await loadVideo();
    await ctx.conn.sendMessage(m.chat, { video: buffer, mimetype: 'video/mp4', ptv: true }, { quoted: m });
    await ctx.react('');
    return true;
  } catch (error) {
    await ctx.react('').catch(() => {});
    console.error(`[تست] gave up after ${ATTEMPTS} attempts url=${VIDEO_URL} ${describe(error)}`);
    return ctx.reply(FAIL_TEXT);
  }
};

const handler = async (m, ctx) => sendNote(m, ctx);

handler.before = async (m, ctx) => {
  const text = String(m.text || '').trim().replace(/^[^\p{L}\p{N}]+/u, '');
  if (text !== 'تست') return false;
  await sendNote(m, ctx);
  return true;
};

handler.command = ['تست', 'test'];
handler.help = ['تست، فيديو دائري للتأكد إن البوت شغال'];
handler.tags = ['tools'];

export default handler;
