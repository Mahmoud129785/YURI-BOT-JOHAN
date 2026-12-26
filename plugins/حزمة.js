import { downloadMediaMessage, generateWAMessageFromContent, getContentType, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import { CRC_TABLE, b64url, sha256, searchImages, thumbJpeg, trayWebp, uploadToServer, UA_MOB, Builder, fetchBuffer, resizeBuffer, PREFIXES } from '../lib/kit.js';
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
  .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .webp({ quality: 88 })
  .toBuffer();

async function sendStickerPack(ctx, chat, images, { name, publisher, description, quoted = null, animated = false }) {
  const files = [];
  const stickers = [];
  const converted = await Promise.allSettled(images.map((image) => stickerWebp(image)));
  for (const item of converted) {
    if (item.status !== 'fulfilled') continue;
    const webp = item.value;
    const fileName = `${b64url(sha256(webp))}.webp`;
    files.push({ name: fileName, data: webp });
    stickers.push({ fileName, isAnimated: animated === true, emojis: [''], accessibilityLabel: '', isLottie: false, mimetype: 'image/webp' });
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

async function fetchImage(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA_MOB, referer: 'https://www.pinterest.com/' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`الصورة مش راضية تنزل (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}


const MAX_IMAGES = 15;

const MAX_PACK = 30;

const handler = async (m, ctx) => {

  const raw = String(m.text || '').trim();
  if (!raw) return ctx.reply('اكتب كلمة البحث والعدد (اختياري): .حزمة <كلمة> [العدد]\nمثال: .حزمة قطط 20');
  const parts = raw.split(/\s+/).filter(Boolean);
  let wanted = MAX_IMAGES;
  const last = parts[parts.length - 1] || '';
  if (parts.length > 1 && /^\d+$/.test(last)) {
    wanted = Math.min(Math.max(Number(last), 1), MAX_PACK);
    parts.pop();
  }
  const query = parts.join(' ').trim();
  if (!query) return ctx.reply('اكتب كلمة البحث والعدد (اختياري): .حزمة <كلمة> [العدد]\nمثال: .حزمة قطط 20');
  try {
    const urls = await searchImages(query, wanted);
    if (!urls.length) return ctx.reply(`مفيش نتايج لـ ${query}.`);
    const fetched = await Promise.allSettled(urls.slice(0, wanted).map((url) => fetchImage(url)));
    const images = [];
    for (const item of fetched) {
      if (item.status === 'fulfilled' && images.length < wanted) images.push(item.value);
    }
    if (!images.length) return ctx.reply('مفيش صور نزلت من البحث.');
    const count = await sendStickerPack(ctx, m.chat, images, {
      name: query.slice(0, 40),
      publisher: 'نيوا',
      description: `حزمة ملصقات: ${query}`.slice(0, 80),
      quoted: m
    });
    if (count < wanted) {
      return ctx.reply(`الحزمة جاهزة: ${count} ملصق من ${wanted} طلبتهم — المصدر رجّع ${count} بس.`);
    }
    return ctx.reply(`الحزمة جاهزة: ${count} ملصق.`);
  } catch (error) {
    return ctx.reply(`فشل: ${String(error?.message || error).slice(0, 100)}`);
  }
};

handler.command = ['حزمة', 'حزمه'];
handler.help = ['حزمة <كلمة> [العدد] — حزمة ملصقات'];
handler.tags = ['sticker'];

export default handler;
