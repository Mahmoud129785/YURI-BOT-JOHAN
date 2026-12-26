import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { CRC_TABLE, b64url, pinSearchRawPage, rotatingPick, sha256, thumbJpeg, trayWebp, uploadToServer, Builder, fetchBuffer, resizeBuffer, PREFIXES } from '../lib/kit.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { downloadMediaMessage, generateWAMessageFromContent, getContentType, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import sharp from 'sharp';
import crypto from 'node:crypto';
import https from 'node:https';
import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function makeZip(files) {
  const entries = [];
  const chunks = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const data = file.data;
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    chunks.push(local, name, data);
    entries.push({ name, crc, size: data.length, offset });
    offset += local.length + name.length + data.length;
  }

  const centralStart = offset;
  for (const entry of entries) {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(0, 12);
    header.writeUInt16LE(0, 14);
    header.writeUInt32LE(entry.crc, 16);
    header.writeUInt32LE(entry.size, 20);
    header.writeUInt32LE(entry.size, 24);
    header.writeUInt16LE(entry.name.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(entry.offset, 42);
    chunks.push(header, entry.name);
    offset += header.length + entry.name.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(offset - centralStart, 12);
  end.writeUInt32LE(centralStart, 16);
  end.writeUInt16LE(0, 20);
  chunks.push(end);

  return Buffer.concat(chunks);
}

const stickerWebp = (buffer) => sharp(buffer)

async function sendStickerPack(ctx, chat, images, { name, publisher, description, quoted = null, animated = false }) {
  const files = [];
  const stickers = [];
  for (const image of images) {
    try {
      const webp = await stickerWebp(image);
      const fileName = `${b64url(sha256(webp))}.webp`;
      files.push({ name: fileName, data: webp });
      stickers.push({ fileName, isAnimated: animated === true, emojis: [''], accessibilityLabel: '', isLottie: false, mimetype: 'image/webp' });
    } catch {}
  }
  if (!stickers.length) throw new Error('مفيش صورة اتصلحت كملصق.');

  const tray = await trayWebp(files[0].data);
  const trayIconFileName = 'tray_icon.webp';
  files.push({ name: trayIconFileName, data: tray });

  const archive = makeZip(files);
  const packUpload = await uploadToServer(ctx.conn, archive, { hkdf: 'WhatsApp Sticker Pack Keys', mediaPath: '/mms/sticker-pack' });
  const thumbnail = await thumbJpeg(tray);
  const thumbUpload = await uploadToServer(ctx.conn, thumbnail, {
    hkdf: 'WhatsApp Sticker Pack Thumbnail Keys',
    mediaPath: '/mms/thumbnail-sticker-pack',
    mediaKey: packUpload.mediaKey
  });

  await ctx.conn.relayMessage(chat, {
    messageContextInfo: { messageSecret: crypto.randomBytes(32) },
    stickerPackMessage: {
      stickerPackId: `Pack_${crypto.randomBytes(8).toString('hex')}`,
      name,
      publisher,
      packDescription: description,
      stickers,
      fileLength: packUpload.fileLength,
      fileSha256: packUpload.fileSha256,
      fileEncSha256: packUpload.fileEncSha256,
      mediaKey: packUpload.mediaKey,
      directPath: packUpload.directPath,
      mediaKeyTimestamp: Math.floor(Date.now() / 1000),
      stickerPackSize: packUpload.fileLength,
      stickerPackOrigin: 2,
      trayIconFileName,
      thumbnailDirectPath: thumbUpload.directPath,
      thumbnailSha256: thumbUpload.fileSha256,
      thumbnailEncSha256: thumbUpload.fileEncSha256,
      thumbnailHeight: 252,
      thumbnailWidth: 252,
      imageDataHash: thumbUpload.fileSha256.toString('base64')
    }
  }, quoted ? { quoted } : {});
  return stickers.length;
}


const MAX_ITEMS = 5;

const handler = async (m, ctx) => {

  const parts = String(m.text || '').trim().split(/\s+/).filter(Boolean);
  const query = parts.filter((part) => !/^\d+$/.test(part)).join(' ');
  const count = Math.min(Math.max(Number(parts.find((part) => /^\d+$/.test(part))) || 3, 1), MAX_ITEMS);
  if (!query) return ctx.reply('اكتب كلمة البحث: .حزمة-متحركة <كلمة> [العدد]');

  try {
    let found = await searchVideos(query, count);
    if (!found.length) found = await searchVideos(`${query} gif`, count);
    if (!found.length) return ctx.reply(`مفيش فيديوهات لـ ${query}.`);

    const stickers = [];
    for (const item of found) {
      try {
        const video = await videoBuffer(item.info);
        stickers.push(await animatedWebp(video));
      } catch {}
    }
    if (!stickers.length) return ctx.reply('مقدرتش أحول الفيديوهات لملصقات.');

    for (const sticker of stickers) {
      try {
        await ctx.sticker(sticker);
        await new Promise((r) => setTimeout(r, 300));
      } catch {}
    }

    try {
      const countSent = await sendStickerPack(ctx, m.chat, stickers, {
        name: `${query}`.slice(0, 30),
        publisher: 'نيوا',
        description: `ملصقات متحركة: ${query}`.slice(0, 80),
        quoted: m,
        animated: true
      });
      return ctx.reply(`الحزمة المتحركة جاهزة: ${countSent} ملصق.`);
    } catch (error) {
      return ctx.reply(`الملصقات اتبعتت، بس الحزمة فشلت: ${String(error?.message || error).slice(0, 90)}`);
    }
  } catch (error) {
    return ctx.reply(`فشل: ${String(error?.message || error).slice(0, 100)}`);
  }
};

handler.command = ['حزمة-متحركة', 'حزمه-متحركه'];
handler.help = ['حزمة-متحركة <كلمة> [العدد] — ملصقات متحركة'];
handler.tags = ['sticker'];

export default handler;

const UA_MOB = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';
const QUALITIES = ['720w', '480w', '360w', '240w'];
const MAX_STICKER_BYTES = 500 * 1024;
const MAX_SECONDS = 10;

const run = (cmd, args, timeoutMs) => new Promise((resolve) => {
  const child = spawn(cmd, args);
  let out = '';
  let err = '';
  const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
  child.stdout.on('data', (chunk) => { out += chunk.toString(); });
  child.stderr.on('data', (chunk) => { err += chunk.toString(); });
  child.on('error', (error) => { clearTimeout(timer); resolve({ code: -1, out, err: String(error.message) }); });
  child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
});

function videoInfoOf(pin) {
  const lists = [pin?.videos?.video_list, pin?.video?.video_list, pin?.pin?.videos?.video_list].filter(Boolean);
  for (const list of lists) {
    const formats = Object.values(list).filter((item) => item?.url);
    if (!formats.length) continue;
    const best = formats.sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)))[0];
    return {
      signature: pin?.videos?.video_signature || pin?.video?.video_signature || null,
      url: best.url,
      hls: formats.find((item) => /\.m3u8/i.test(item.url))?.url || null
    };
  }
  const pages = pin?.story_pin_data?.pages_preview || pin?.story_pin_data?.pages;
  if (!Array.isArray(pages)) return null;
  for (const page of pages) {
    for (const block of page?.blocks || []) {
      const list = block?.video?.video_list;
      if (!list) continue;
      const formats = Object.values(list).filter((item) => item?.url);
      if (!formats.length) continue;
      const best = formats.sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)))[0];
      return {
        signature: block.video_signature || null,
        url: best.url,
        hls: list?.V_HLSV3_MOBILE?.url || list?.V_HLSV4_HLS?.url || null
      };
    }
  }
  return null;
}

async function searchVideos(query, limit = 5) {
  const entries = [];
  const seen = new Set();
  let bookmark = null;
  for (let page = 0; page < 3; page += 1) {
    try {
      const res = await pinSearchRawPage(query, bookmark);
      for (const pin of res.pins) {
        const id = pin?.id || pin?.images?.['236x']?.url || pin?.images?.originals?.url;
        if (id && seen.has(id)) continue;
        if (id) seen.add(id);
        const info = videoInfoOf(pin);
        if (info) entries.push({ info, title: pin?.title || pin?.grid_title || query });
      }
      if (!res.next || entries.length >= Math.max(limit * 2, 16)) break;
      bookmark = res.next;
    } catch {
      break;
    }
  }
  return rotatingPick('vid:' + String(query || '').trim().toLowerCase(), limit, entries);
}

async function hlsToMp4(hlsUrl) {
  const out = join(tmpdir(), `hzm_${Date.now()}.mp4`);
  const result = await run('ffmpeg', ['-y', '-i', hlsUrl, '-c', 'copy', '-c:a', 'aac', '-movflags', '+faststart', out], 120000);
  if (result.code !== 0 || !existsSync(out)) throw new Error(`ffmpeg: ${result.err.slice(-160)}`);
  const buffer = readFileSync(out);
  try { unlinkSync(out); } catch {}
  return buffer;
}

async function videoBuffer(info) {
  const headers = { 'user-agent': UA_MOB, referer: 'https://www.pinterest.com/' };
  if (info.signature) {
    const path = `${info.signature.slice(0, 2)}/${info.signature.slice(2, 4)}/${info.signature.slice(4, 6)}/${info.signature}`;
    for (const quality of QUALITIES) {
      try {
        const res = await fetch(`https://v1.pinimg.com/videos/iht/expMp4/${path}_${quality}.mp4`, { headers, signal: AbortSignal.timeout(20000) });
        if (!res.ok) continue;
        const buffer = Buffer.from(await res.arrayBuffer());
        if (buffer.length > 5000) return buffer;
      } catch {}
    }
  }
  if (info.url && !/\.m3u8/i.test(info.url)) {
    try {
      const res = await fetch(info.url, { headers, signal: AbortSignal.timeout(20000) });
      if (res.ok) {
        const buffer = Buffer.from(await res.arrayBuffer());
        if (buffer.length > 5000) return buffer;
      }
    } catch {}
  }
  const hls = info.hls || (info.url && /\.m3u8/i.test(info.url) ? info.url : null);
  if (hls) return hlsToMp4(hls);
  throw new Error('مفيش مصدر فيديو.');
}

async function animatedWebp(buffer) {
  const input = join(tmpdir(), `hzi_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.mp4`);
  writeFileSync(input, buffer);
  const attempts = [
    { fps: 12, size: 512, q: 40, comp: 4 },
    { fps: 10, size: 512, q: 30, comp: 6 },
    { fps: 8, size: 400, q: 30, comp: 6 },
    { fps: 6, size: 320, q: 25, comp: 6 }
  ];
  try {
    for (const [index, attempt] of attempts.entries()) {
      const out = join(tmpdir(), `hzo_${Date.now()}_${index}.webp`);
      const filter = `fps=${attempt.fps},scale=${attempt.size}:${attempt.size}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${attempt.size}:${attempt.size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
      const result = await run('ffmpeg', ['-y', '-i', input, '-vf', filter, '-c:v', 'libwebp', '-lossless', '0', '-compression_level', String(attempt.comp), '-q:v', String(attempt.q), '-loop', '0', '-an', '-t', String(MAX_SECONDS), out], 150000);
      if (result.code !== 0 || !existsSync(out)) continue;
      const webp = readFileSync(out);
      try { unlinkSync(out); } catch {}
      if (webp.length && webp.length <= MAX_STICKER_BYTES) return webp;
      if (webp.length) return webp;
    }
    throw new Error('فشل تحويل الفيديو لملصق.');
  } finally {
    try { if (existsSync(input)) unlinkSync(input); } catch {}
  }
}
