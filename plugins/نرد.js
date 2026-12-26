import { join } from 'node:path';
import { UAMedia as UA, REFERER, refererFor } from '../lib/kit.js';
import { rmSync, createWriteStream } from 'node:fs';
import { unlink, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import * as cheerio from 'cheerio';

const MAX_IMAGE_BYTES = 16 * 1024 * 1024;


async function fetchMedia(url, maxBytes = MAX_IMAGE_BYTES) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(60000),
    headers: {
      'user-agent': UA,
      accept: '*/*',
      ...(refererFor(url) ? { referer: REFERER } : {})
    }
  });
  if (!res.ok) throw new Error(`الملف مش راضي ينزل (${res.status})`);
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new Error('الملف أكبر من الحد المسموح.');
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('الملف أكبر من الحد المسموح.');
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  if (!buffer.length) throw new Error('الملف نزل فاضي.');
  return buffer;
}


const DICE = ["https://raw.githubusercontent.com/Dark-Man747/worker-bot/main/dado/dado1.webp", "https://raw.githubusercontent.com/Dark-Man747/worker-bot/main/dado/dado2.webp", "https://raw.githubusercontent.com/Dark-Man747/worker-bot/main/dado/dado3.webp", "https://raw.githubusercontent.com/Dark-Man747/worker-bot/main/dado/dado4.webp", "https://raw.githubusercontent.com/Dark-Man747/worker-bot/main/dado/dado5.webp", "https://raw.githubusercontent.com/Dark-Man747/worker-bot/main/dado/dado6.webp"];

const handler = async (m, ctx) => {

  const url = DICE[Math.floor(Math.random() * DICE.length)];
  try {
    const sticker = await fetchMedia(url);
    return ctx.sticker(sticker);
  } catch (error) {
    return ctx.reply(`مش قادر أجيب النرد دلوقتي: ${String(error?.message || error).slice(0, 80)}`);
  }
};

handler.command = ['نرد'];
handler.help = ['نرد — صورة نرد'];
handler.tags = ['fun'];

export default handler;
