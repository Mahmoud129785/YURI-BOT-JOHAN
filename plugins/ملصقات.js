import { downloadMediaMessage, generateWAMessageFromContent, getContentType, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import { UA_MOB, searchImages, Builder, fetchBuffer, resizeBuffer, PREFIXES } from '../lib/kit.js';
import sharp from 'sharp';
import crypto from 'node:crypto';
import https from 'node:https';
import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

async function fetchImage(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA_MOB, referer: 'https://www.pinterest.com/' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`الصورة مش راضية تنزل (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

async function toSticker(url) {
  const buffer = await fetchImage(url);
  return sharp(buffer)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 88 })
    .toBuffer();
}


const handler = async (m, ctx) => {

  const text = String(m.text || '').trim();
  if (!text) return ctx.reply('اكتب كلمة البحث: .ملصقات <كلمة> | <العدد>');
  const [queryPart, countPart] = text.split('|');
  const query = queryPart.trim();
  const count = Math.min(Math.max(Number(String(countPart || '').trim()) || 10, 1), 20);
  try {
    const urls = await searchImages(query, count);
    if (!urls.length) return ctx.reply(`مفيش نتايج لـ ${query}.`);
    let sent = 0;
    for (const url of urls) {
      try {
        await ctx.sticker(await toSticker(url));
        sent += 1;
        await new Promise((r) => setTimeout(r, 300));
      } catch {}
    }
    if (!sent) return ctx.reply('مقدرتش أحوّل النتايج لملصقات.');
    return true;
  } catch (error) {
    return ctx.reply(`فشل: ${String(error?.message || error).slice(0, 100)}`);
  }
};

handler.command = ['ملصقات'];
handler.help = ['ملصقات <كلمة> | <العدد> — ملصقات من البحث'];
handler.tags = ['sticker'];

export default handler;
