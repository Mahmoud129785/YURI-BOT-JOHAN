
import { execFile, spawn } from 'node:child_process';
import { writeFile, readFile, unlink } from 'node:fs/promises';
import { existsSync, writeFileSync, unlinkSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import crypto, { randomBytes } from 'node:crypto';

const MAX_STICKER_BYTES = 500 * 1024;
const MAX_SECONDS = 10;

const run = (args) => new Promise((resolve, reject) => {
  execFile('ffmpeg', args, { timeout: 45000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (error) return reject(new Error(String(stderr || error.message).split('\n').slice(-2).join(' ')));
    resolve(stdout);
  });
});

const kindOf = (buffer) => {
  if (!buffer || buffer.length < 12) return 'unknown';
  const head = buffer.subarray(0, 4).toString('latin1');
  if (head === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (head === 'OggS') return 'audio';
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return 'webm';
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image';
  if (buffer[0] === 0x89 && buffer[1] === 0x50) return 'image';
  if (head === 'GIF8') return 'image';
  if (buffer.subarray(4, 8).toString('latin1') === 'ftyp' || head === 'moov' || head === 'mdat') return 'video';
  return 'unknown';
};

let _protoPatched = false;
function patchProto(M) {
  if (_protoPatched || !M) return;
  _protoPatched = true;
  const patches = [
    [M, 'audioStickerMessage', 1074, M.FutureProofMessage],
    [M.StickerMessage, 'audioMessage', 210, M.AudioMessage]
  ];
  for (const item of patches) {
    const type = item[0];
    const field = item[1];
    const tag = item[2];
    const schema = item[3];
    if (!type || !schema) continue;
    const origEncode = type.encode;
    type.encode = (message, writer) =>
      message[field]
        ? schema.encode(message[field], origEncode(message, writer).uint32(tag).fork()).ldelim()
        : origEncode(message, writer);
  }
}

async function extractAudioM4a(inputBuffer, maxSec) {
  const id = Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  const inPath = join(tmpdir(), 'hza_in_' + id + '.mp4');
  const outPath = join(tmpdir(), 'hza_out_' + id + '.m4a');
  writeFileSync(inPath, inputBuffer);
  try {
    let hasAudio = true;
    try {
      const p = spawn('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type', '-of', 'default=noprint_wrappers=1:nokey=1', inPath]);
      let out = '';
      p.stdout.on('data', (d) => { out += d.toString(); });
      await new Promise((r) => p.on('close', r));
      hasAudio = out.includes('audio');
    } catch (error) {
      hasAudio = false;
    }
    if (!hasAudio) return null;
    await run(['-y', '-i', inPath, '-t', String(maxSec || MAX_SECONDS), '-vn', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', outPath]);
    if (!existsSync(outPath)) return null;
    const buf = readFileSync(outPath);
    return buf.length ? buf : null;
  } finally {
    try { if (existsSync(inPath)) unlinkSync(inPath); } catch {}
    try { if (existsSync(outPath)) unlinkSync(outPath); } catch {}
  }
}

async function videoToAnimatedWebp(buffer) {
  const inPath = join(tmpdir(), 'hzi_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex') + '.mp4');
  writeFileSync(inPath, buffer);
  const attempts = [
    { fps: 12, size: 512, q: 40, comp: 4 },
    { fps: 10, size: 512, q: 30, comp: 6 },
    { fps: 8, size: 400, q: 30, comp: 6 },
    { fps: 6, size: 320, q: 25, comp: 6 }
  ];
  let chosen = null;
  try {
    for (let i = 0; i < attempts.length; i++) {
      const a = attempts[i];
      const outPath = join(tmpdir(), 'hzo_' + Date.now() + '_' + i + '.webp');
      const vf = 'fps=' + a.fps + ',scale=' + a.size + ':' + a.size + ':force_original_aspect_ratio=decrease:flags=lanczos,pad=' + a.size + ':' + a.size + ':(ow-iw)/2:(oh-ih)/2:color=0x00000000';
      await run(['-y', '-i', inPath, '-vf', vf, '-c:v', 'libwebp', '-lossless', '0', '-compression_level', String(a.comp), '-q:v', String(a.q), '-loop', '0', '-an', '-t', String(MAX_SECONDS), outPath]);
      if (existsSync(outPath)) {
        const buf = readFileSync(outPath);
        try { unlinkSync(outPath); } catch {}
        chosen = buf;
        if (buf.length <= MAX_STICKER_BYTES) break;
      }
    }
    if (!chosen || !chosen.length) throw new Error('فشل تحويل الفيديو لملصق');
    return chosen;
  } finally {
    try { if (existsSync(inPath)) unlinkSync(inPath); } catch {}
  }
}

async function sendStickerWithAudio(conn, chat, stickerBuffer, m4aBuffer, seconds, quoted) {
  const { prepareWAMessageMedia } = await import('@whiskeysockets/baileys');
  let audioMessage = null;
  if (m4aBuffer) {
    const prepAud = await prepareWAMessageMedia({ audio: m4aBuffer, mimetype: 'audio/mp4', ptt: false, seconds: seconds || 3 }, { upload: conn.waUploadToServer });
    audioMessage = prepAud.audioMessage;
  }
  const p = await prepareWAMessageMedia({ sticker: stickerBuffer, isAnimated: true }, { upload: conn.waUploadToServer });
  patchProto(p.constructor);
  const payload = {
    ...p,
    stickerMessage: {
      ...p.stickerMessage,
      height: p.stickerMessage?.height || 512,
      width: p.stickerMessage?.width || 512,
      isAnimated: true,
      ...(audioMessage ? { audioMessage } : {})
    },
    messageContextInfo: { messageSecret: crypto.randomBytes(32) }
  };
  await conn.relayMessage(chat, payload, quoted ? { quoted } : {});
}

const handler = async (m, ctx) => {
  const target = m.quoted?.isMedia ? m.quoted : (m.isMedia ? m : null);
  if (!target) return ctx.reply('رد على فيديو فيه صوت عشان أحوله ملصق صوتي.');
  const buffer = await ctx.download(target);
  if (!buffer || !buffer.length) return ctx.reply('مقدرتش أنزل الملف.');
  const type = kindOf(buffer);
  if (type === 'unknown') return ctx.reply('الملف ده مش فيديو ولا ملصق.');
  try {
    const [webp, audio] = await Promise.all([videoToAnimatedWebp(buffer), extractAudioM4a(buffer, MAX_SECONDS)]);
    await sendStickerWithAudio(ctx.conn, m.chat, webp, audio, MAX_SECONDS, m);
    return true;
  } catch (error) {
    return ctx.reply(`مش قادر أعمل الملصق الصوتي: ${String(error?.message || error).slice(0, 100)}`);
  }
};

handler.command = ['ملصق-صوتي', 'ملصق_صوتي'];
handler.help = ['ملصق-صوتي — يحول الفيديو اللي بصوت لملصق صوتي'];
handler.tags = ['tools'];

export default handler;
