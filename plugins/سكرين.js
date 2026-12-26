import { join } from 'node:path';
import { UAMedia as UA, REFERER, refererFor, cleanMedia as clean } from '../lib/kit.js';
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


const isLink = (value) => /^https?:\/\//i.test(clean(value));
const handler = async (m, ctx) => {

  const link = String(m.text || '').trim().split(/\s+/).find(isLink);
  if (!link) return ctx.reply('ابعت اللينك: .سكرين <لينك>');
  try {
    const image = await fetchMedia(`https://image.thum.io/get/fullpage/${link}`);
    return ctx.image(image, { caption: link });
  } catch (error) {
    return ctx.reply(`فشل: ${String(error?.message || error).slice(0, 90)}`);
  }
};

handler.command = ['سكرين'];
handler.help = ['سكرين <لينك> — صورة من الصفحة'];
handler.tags = ['tools'];

export default handler;
