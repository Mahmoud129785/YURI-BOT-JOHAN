import { toolsLib } from '../lib/kit.js';

const { MONO, base64url, PAGE_URL, JWT_SECRET, getDurationMinutes, cleanUploadUrl, extractText, sleep, BASE_stt, PN, lidToPn, pnToLid, knownLids, dbRef } = toolsLib;

import { downloadMediaMessage, generateWAMessageFromContent, getContentType, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import { Builder, fetchBuffer, resizeBuffer, PREFIXES, asDir, DIVIDER_HEAD, DIVIDER_TAIL } from '../lib/kit.js';
import sharp from 'sharp';
import crypto from 'node:crypto';
import https from 'node:https';
import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readFileSync as __readRightsFile } from 'node:fs';

const divider = (context = '') => {
  const dir = asDir(context, 'ltr');
  return `${DIVIDER_HEAD}${dir === 'rtl' ? '˼🏮˹' : '˹🏮˼'}${DIVIDER_TAIL}`;
};

const mono = (text) => String(text || '').replace(/[A-Za-z]/g, (ch) => MONO[ch] || ch);

function stretchWord(word) {
  const chars = [...String(word)];
  if (chars.length < 2) return word;
  const arabic = /[\u0621-\u064A]/;
  if (!chars.some((ch) => arabic.test(ch))) return word;

  const NON_JOINING = new Set(['ا', 'أ', 'إ', 'آ', 'د', 'ذ', 'ر', 'ز', 'و', 'ؤ', 'ة', 'ء', 'ى']);
  const gaps = chars.length - 1;
  const total = Math.max(1, Math.round(chars.length * 1.2));
  let out = '';
  let left = total;
  for (let i = 0; i < chars.length; i += 1) {
    out += chars[i];
    if (i === gaps) break;
    if (NON_JOINING.has(chars[i])) continue;
    const share = Math.ceil(left / (gaps - i));
    out += 'ـ'.repeat(Math.max(0, share));
    left -= share;
  }
  return out;
}

function stretch(text) {
  return String(text || '')
    .split(/\s+/)
    .map((word) => word
      .split(/([^\u0621-\u064A]+)/)
      .map((part) => (part.length > 1 && /[\u0621-\u064A]/.test(part) ? stretchWord(part) : part))
      .join(''))
    .join(' ');
}

const header = (title, emoji = '🌸', context = '') => {
  const dir = asDir(context || title, 'rtl');
  const line = divider(dir);
  return `${line}\n${dir === 'rtl' ? `˼${emoji}˹` : `˹${emoji}˼`} *${stretch(mono(title))}* 🌿\n${line}`;
};

const footer = (owner = 'Johan', context = 'rtl') => {
  const dir = asDir(context, 'rtl');
  const line = divider(dir);
  return `${line}\n> 🌷 *${mono('MADE BY')}* ${mono(String(owner).toUpperCase())} 🍃\n${line}`;
};


const isStr = v => typeof v === 'string' && v.length > 0

const userOf = jid => (isStr(jid) ? jid.split('@')[0].split(':')[0] : '')

const isLid = jid => isStr(jid) && /@lid$/.test(jid)

function clean(jid) {
  if (!isStr(jid)) return jid
  const t = jid.trim()
  const at = t.indexOf('@')
  if (at < 0) return t
  const user = t.slice(0, at).split(':')[0]
  let server = t.slice(at + 1)
  if (server === 'c.us') server = 's.whatsapp.net'
  return `${user}@${server}`
}

function learn(lid, pn) {
  const l = userOf(lid), p = userOf(pn)
  if (!l || !p || l === p || !/^\d+$/.test(p) || !/^\d+$/.test(l)) return false
  knownLids.add(l)
  if (lidToPn.get(l) === p) return false
  lidToPn.set(l, p); pnToLid.set(p, l)
  if (dbRef) { try { dbRef.lids[l] = p } catch { } }
  return true
}

function toPn(jid) {
  const c = clean(jid)
  if (!isLid(c)) return c
  const pn = lidToPn.get(userOf(c))
  return pn ? pn + PN : c
}

async function resolve(conn, jid) {
  const c = clean(jid)
  if (!isLid(c)) return c
  const hit = toPn(c)
  if (!isLid(hit)) return hit
  try {
    const repo = conn?.signalRepository?.lidMapping
    if (repo?.getPNForLID) {
      const pn = await repo.getPNForLID(c)
      if (pn) { learn(c, pn); const r = toPn(c); if (!isLid(r)) return r }
    }
  } catch { }
  return c
}

function createGuestBearer(userId = crypto.randomUUID()) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = { userId };
  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(payload));
  const data = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(data).digest('base64').replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return { userId, token: `${data}.${signature}` };
}

async function transcribeAudio(filePath) {
  const guest = createGuestBearer();
  const client = axios.create({ timeout: 30000, validateStatus: () => true });

  const headersBase = {
    'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36',
    authorization: `Bearer ${guest.token}`,
    'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    referer: PAGE_URL,
    'sec-ch-ua': '"Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"',
    'sec-ch-ua-mobile': '?1',
    'sec-ch-ua-platform': '"Android"'
  };

  await client.get(PAGE_URL, {
    headers: {
      'user-agent': headersBase['user-agent'],
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'accept-language': headersBase['accept-language'],
      referer: BASE_stt,
      'upgrade-insecure-requests': '1',
      'sec-ch-ua': headersBase['sec-ch-ua'],
      'sec-ch-ua-mobile': '?1',
      'sec-ch-ua-platform': headersBase['sec-ch-ua-platform'],
      'sec-fetch-site': 'none',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-user': '?1',
      'sec-fetch-dest': 'document'
    }
  });

  const fileName = path.basename(filePath);
  const durationMinutes = await getDurationMinutes(filePath);

  const presignRes = await client.get(`${BASE_stt}/api/resource/upload/presign?filename=${encodeURIComponent(fileName)}`, {
    headers: { ...headersBase, accept: '*/*', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }
  });
  if (presignRes.status < 200 || presignRes.status >= 300 || presignRes.data?.code !== 100000 || !presignRes.data?.data?.upload_url) {
    throw new Error(`فشل presign: ${JSON.stringify(presignRes.data)}`);
  }

  const uploadUrl = presignRes.data.data.upload_url;
  const fileSize = fs.statSync(filePath).size;
  const url = new URL(uploadUrl);

  const audioUrl = await new Promise((resolve, reject) => {
    const req = https.request(url, { method: 'PUT', headers: { 'Content-Length': fileSize } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(cleanUploadUrl(uploadUrl));
        else reject(new Error(`فشل رفع الملف HTTP ${res.statusCode}: ${body}`));
      });
    });
    req.on('error', reject);
    fs.createReadStream(filePath).on('error', reject).pipe(req);
  });

  const quotaRes = await client.post(`${BASE_stt}/api/transcribe/check-guest-quota`, { duration_minutes: durationMinutes }, {
    headers: { ...headersBase, accept: 'application/json', 'content-type': 'application/json', origin: BASE_stt, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }
  });
  if (quotaRes.status < 200 || quotaRes.status >= 300 || quotaRes.data?.code !== 100000 || !quotaRes.data?.data?.allowed) {
    throw new Error('الحصة منتهية أو غير مسموح بها');
  }

  const transcribeRes = await client.post(`${BASE_stt}/api/transcribe/`, { audio_url: audioUrl, language_code: '', file_name: fileName, scenario: 'auto' }, {
    headers: { ...headersBase, accept: 'application/json', 'content-type': 'application/json', origin: BASE_stt, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }
  });
  if (transcribeRes.status < 200 || transcribeRes.status >= 300 || transcribeRes.data?.code !== 100000 || !transcribeRes.data?.data?.id) {
    throw new Error(`فشل إرسال الطلب: ${JSON.stringify(transcribeRes.data)}`);
  }

  const taskId = transcribeRes.data.data.id;
  for (let i = 0; i < 40; i += 1) {
    const { status, data } = await client.get(`${BASE_stt}/api/transcribe/${taskId}`, {
      headers: { ...headersBase, accept: '*/*', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }
    });
    if (data?.code === 100001 || data?.message === 'Need Login') throw new Error('يتطلب تسجيل دخول');
    if (status >= 200 && status < 300 && data?.code === 100000) {
      const task = data.data;
      const text = extractText(data);
      if (task?.status === 'succeeded' || task?.status === 'success' || task?.status === 'completed' || text) return text;
      if (task?.status === 'failed' || task?.status === 'error') throw new Error(task?.error ?? data?.message ?? 'فشل التحويل');
    }
    await sleep(3000);
  }
  throw new Error('انتهت مهلة الانتظار');
}

async function transcribeBuffer(buffer, ext = 'ogg') {
  const file = path.join('/tmp', `stt_${Date.now()}.${ext}`);
  fs.writeFileSync(file, buffer);
  try {
    return await transcribeAudio(file);
  } finally {
    try { fs.unlinkSync(file); } catch {}
  }
}


const audioMime = (mime) => /^audio\//i.test(String(mime || '')) || /ogg|opus|mpeg|mp3|m4a|wav|amr/i.test(String(mime || ''));

const handler = async (m, ctx) => {


  const target = m.quoted || m;
  const mime = target?.mimetype || target?.msg?.mimetype || target?.message?.audioMessage?.mimetype || '';
  const isVoice = Boolean(target?.message?.audioMessage) || target?.type === 'audioMessage' || audioMime(mime);

  if (!isVoice) {
    return ctx.reply([
      header('الصوت للنص', '🎧'),
      '',
      '> *رد على رسالة صوتية أو ملف صوت عشان أحوّله نص.*'
    ].join('\n'));
  }

  await ctx.reply([header('الصوت للنص', '🎧'), '', '> *⏳ بسمع الرسالة…*'].join('\n'));

  try {
    const buffer = target?.download ? await target.download() : await ctx.download(target);
    if (!buffer || !buffer.length) throw new Error('مش قادر أنزّل الصوت');
    const text = await transcribeBuffer(buffer, 'ogg');
    if (!text) return ctx.reply([header('الصوت للنص', '🎧'), '', '> *❌ مفهمتش أي كلام في الصوت*'].join('\n'));
    return ctx.reply([header('النص', '🎧'), '', `> *${stretch(text)}*`, '', footer()].join('\n'));
  } catch (error) {
    return ctx.reply([header('الصوت للنص', '🎧'), '', `> *❌ حصل خطأ: ${error?.message || error}*`].join('\n'));
  }
};

handler.command = ['لنص'];
handler.help = ['لنص — يحوّل رسالة صوتية لنص'];
handler.tags = ['tools'];

export default handler;
