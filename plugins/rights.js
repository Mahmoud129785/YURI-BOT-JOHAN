import { toolsLib } from '../lib/kit.js';

const { PN, lidToPn, pnToLid, knownLids, dbRef } = toolsLib;


import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Builder, fetchBuffer, resizeBuffer, PREFIXES } from '../lib/kit.js';
import { dirname } from 'node:path';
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

async function uploadToPomf(buffer, filename = 'image.jpg') {
  if (!buffer || !buffer.length) return null;
  const { execFile } = await import('node:child_process');
  const { writeFile, unlink } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const path = join(tmpdir(), `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`);
  try {
    await writeFile(path, buffer);
    const out = await new Promise((resolve, reject) => {
      execFile('curl', ['-sS', '--max-time', '60', '-A', 'Mozilla/5.0', '-F', `files[]=@${path};type=image/jpeg`, 'https://pomf.lain.la/upload.php'], { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
    });
    const data = JSON.parse(out);
    return data?.files?.[0]?.url || null;
  } catch {
    return null;
  } finally {
    await unlink(path).catch(() => {});
  }
}


const RIGHTS_FILE = '/data/workspace/newwa/data/rights.json';
const PENDING_KEY = (who) => `rights:pending:${who}`;
const PENDING_TTL = 10 * 60 * 1000;

function readRights() {
  try { return JSON.parse(readFileSync(RIGHTS_FILE, 'utf8')); } catch { return {}; }
}

function saveRights(patch) {
  const next = { ...readRights(), ...patch };
  try { mkdirSync(dirname(RIGHTS_FILE), { recursive: true }); writeFileSync(RIGHTS_FILE, JSON.stringify(next, null, 2)); } catch {}
  return next;
}

const DEVELOPER_ONLY = ['حقوق-روابط', 'حقوق-كريتيد', 'حقوق-زخرفة', 'حقوق-رابط-قناة', 'حقوق-عرض'];

const MENU = {
  developer: [
    { id: '.حقوق-صور', label: 'تغيير الصور', description: 'صور البوت' },
    { id: '.حقوق-اسم', label: 'تغيير الاسم', description: 'اسم البوت' },
    { id: '.حقوق-روابط', label: 'تغيير الروابط', description: 'الجروب والقناة' },
    { id: '.حقوق-كريتيد', label: 'تغيير الكريتيد', description: 'نص الحقوق' },
    { id: '.حقوق-زخرفة', label: 'تغيير الزخرفة', description: 'زخرفة الرسائل' },
    { id: '.حقوق-رابط-قناة', label: 'تغيير رابط القناة', description: 'رابط العرض' },
    { id: '.حقوق-عرض', label: 'عرض الحقوق', description: 'كل القيم الحالية' }
  ],
  installer: [
    { id: '.حقوق-اسم', label: 'تغيير الاسم', description: 'اسم البوت' },
    { id: '.حقوق-صور', label: 'تغيير الصور', description: 'صور البوت' }
  ]
};

const ASK = {
  images: 'ابعت الصور اللي عايز تحطها للبوت.',
  name: 'اكتب الاسم الجديد في رسالة واحدة (أو .حقوق-اسم <الاسم>).',
  links: 'ابعت: جروب <رابط> أو قناة <رابط>.',
  credit: 'اكتب نص الكريتيد الجديد في رسالة واحدة (أو .حقوق-كريتيد <النص>).',
  decor: 'ابعت الزخرفة.',
  channellink: 'ابعت رابط القناة اللي هيظهر في الحقوق.'
};

function groupLink(value) {
  return /^https:\/\/chat\.whatsapp\.com\/[0-9A-Za-z]+$/i.test(value);
}

function channelLink(value) {
  return /^https:\/\/whatsapp\.com\/channel\/[0-9A-Za-z]+$/i.test(value);
}


const IMAGE_SLOTS = 17;

function distribute(urls, count) {
  if (!urls.length) return [];
  const out = [];
  for (let i = 0; i < count; i += 1) out.push(urls[i % urls.length]);
  return out;
}

function currentImages(brand) {
  const saved = readRights().images;
  if (Array.isArray(saved) && saved.length) return saved;
  const single = brand.get('image');
  return single ? [single] : [];
}

async function mediaBuffers(m, ctx) {
  const out = [];
  const list = m.mediaGroup && Array.isArray(m.mediaGroup) ? m.mediaGroup : null;
  const sources = list ? list : (m.isMedia ? [m] : (m.quoted?.isMedia ? [m.quoted] : []));
  for (const item of sources) {
    try {
      const buffer = await ctx.download(item);
      if (buffer && buffer.length) out.push(buffer);
    } catch {}
  }
  return out;
}

const handler = async (m, ctx) => {

  const name = m.command;
  if (!name) return consumePending(m, ctx);
  const args = (m.text || '').trim();
  const rights = ctx.rights || {};
  const brand = ctx.brand;

  if (!rights.canManage) return ctx.reply('الأمر ده لصاحب البوت بس.');
  if (DEVELOPER_ONLY.includes(name) && !rights.isDeveloper) return ctx.reply('ده لصاحب البوت بس.');

  const ask = (action, who) => {
    try { ctx.db.set(PENDING_KEY(who), JSON.stringify({ action, at: Date.now() })); } catch {}
    return ctx.reply(ASK[action] || 'ابعت القيمة الجديدة.');
  };

  const who = String(m.sender || m.senderObj?.jid || '');

  if (name === 'حقوق') {
    const media = await mediaBuffers(m, ctx);
    if (media.length) {
      const limit = Math.max(1, currentImages(brand).length);
      const take = media.length > limit ? media.slice(0, limit) : media;
      const left = Math.max(0, media.length - limit);
      const uploaded = [];
      for (const buffer of take) {
        const url = await uploadToPomf(buffer, 'bot.jpg');
        if (url) uploaded.push(url);
      }
      if (!uploaded.length) return ctx.reply('مقدرتش أرفع الصور.');
      const urls = distribute(uploaded, limit);
      const next = saveRights({ images: urls });
      try { brand.set('image', next.images[0]); if (next.images[1]) brand.set('thumb', next.images[1]); } catch {}
      return ctx.reply(`تم تغيير ${uploaded.length} صورة${left ? ` — ${left} صورة اتسابت` : ''}.\n${urls.join('\n')}`);
    }

    const options = rights.isDeveloper ? MENU.developer : MENU.installer;
    const saved = currentImages(brand);
    const body = [
      rights.isDeveloper ? 'كل الحقوق متاحة ليك كصاحب البوت.' : 'تقدر تغيّر اسم البوت والصور بس.',
      `الاسم: ${brand.get('name')}`,
      `عدد صور البوت: ${saved.length}`,
      `الكريتيد: ${brand.get('credits') || '—'}`
    ].join('\n');
    return ctx.choices({ body, title: 'حقوق', options });
  }

  if (name === 'حقوق-عرض') {
    const saved = currentImages(brand);
    return ctx.reply([
      `الاسم: ${brand.get('name')}`,
      `صور البوت (${saved.length}): ${saved.join(' | ') || 'مفيش'}`,
      `رابط الجروب: ${brand.get('groupLink') || 'مفيش'}`,
      `رابط القناة: ${brand.get('channelLink') || 'مفيش'}`,
      `الكريتيد: ${brand.get('credits') || 'مفيش'}`,
      `الزخرفة: ${brand.get('decoration') || 'مفيش'}`
    ].join('\n'));
  }

  if (name === 'حقوق-صور') {
    if (!args) return ask('images', who);
    const parts = args.split(/\s+/).filter(Boolean);
    for (const part of parts) if (!/^https?:\/\//i.test(part)) return ctx.reply('لازم روابط صور تبدأ بـ http');
    const limit = Math.max(1, currentImages(brand).length);
    const given = parts.length > limit ? parts.slice(0, limit) : parts;
    const left = Math.max(0, parts.length - limit);
    const urls = distribute(given, limit);
    const next = saveRights({ images: urls });
    try { brand.set('image', next.images[0]); if (next.images[1]) brand.set('thumb', next.images[1]); } catch {}
    return ctx.reply(`تم تغيير ${urls.length} صورة${left ? ` — ${left} اتسابت` : ''}.`);
  }

  if (name === 'حقوق-اسم') {
    if (!args) return ask('name', who);
    brand.set('name', args);
    try { const { setBrand } = await import('../lib/kit.js'); setBrand({ name: args, plainName: String(args) === String(ctx.settings?.BOT_NAME || '') ? String(ctx.settings?.BOT_NAME_PLAIN || 'YURI BOT') : String(args).normalize('NFKC') }); } catch {}
    saveRights({ name: args });
    return ctx.reply(`تم. اسم البوت بقى: ${args}`);
  }

  if (name === 'حقوق-روابط') {
    if (!args) return ask('links', who);
    const [kind, ...rest] = args.split(/\s+/);
    const link = rest.join(' ').trim();
    if (kind === 'جروب') {
      if (!groupLink(link)) return ctx.reply('رابط الجروب لازم يبقى https://chat.whatsapp.com/...');
      brand.set('groupLink', link);
      saveRights({ groupLink: link });
      return ctx.reply('تم تغيير رابط الجروب.');
    }
    if (kind === 'قناة') {
      if (!channelLink(link)) return ctx.reply('رابط القناة لازم يبقى https://whatsapp.com/channel/...');
      brand.set('channelLink', link);
      saveRights({ channelLink: link });
      return ctx.reply('تم تغيير رابط القناة.');
    }
    return ctx.reply('اكتب: جروب <رابط> أو قناة <رابط>');
  }

  if (name === 'حقوق-رابط-قناة') {
    if (!args) return ask('channellink', who);
    if (!channelLink(args)) return ctx.reply('رابط القناة لازم يبقى https://whatsapp.com/channel/...');
    brand.set('channelLink', args);
    saveRights({ channelLink: args });
    return ctx.reply('تم تغيير رابط القناة.');
  }

  if (name === 'حقوق-كريتيد') {
    if (!args) return ask('credit', who);
    brand.set('credits', args);
    try { const { setBrand } = await import('../lib/kit.js'); setBrand({ credits: args }); } catch {}
    saveRights({ credits: args });
    return ctx.reply('تم تغيير الكريتيد.');
  }

  if (name === 'حقوق-زخرفة') {
    if (!args) return ask('decor', who);
    brand.set('decoration', args);
    saveRights({ decoration: args });
    return ctx.reply('تم تغيير الزخرفة.');
  }

};


const IMAGE_WINDOW_MS = 2500;
const imageCollectors = new Map();

async function finishImages(key) {
  const state = imageCollectors.get(key);
  if (!state || state.processing) return;
  state.processing = true;
  const buffers = state.buffers.splice(0, state.buffers.length);
  const { ctx, who, brand } = state;
  const cleanup = () => { if (!state.buffers.length) imageCollectors.delete(key); else { state.processing = false; finishImages(key).catch(() => {}); } };
  try {
    if (!buffers.length) {
      await ctx.reply('مفيش صورة وصلت. ابعت الصور تاني.');
      return;
    }
    const take = buffers.length > IMAGE_SLOTS ? buffers.slice(0, IMAGE_SLOTS) : buffers;
    const left = Math.max(0, buffers.length - IMAGE_SLOTS);
    const uploaded = [];
    let failed = 0;
    for (const buffer of take) {
      let url = null;
      for (let attempt = 0; attempt < 3 && !url; attempt += 1) {
        try { url = await uploadToPomf(buffer, 'bot.jpg'); } catch { url = null; }
        if (!url) await new Promise((resolve) => setTimeout(resolve, 900));
      }
      if (url) uploaded.push(url); else failed += 1;
    }
    if (!uploaded.length) {
      await ctx.reply('مقدرتش أرفع الصور. جرّب تاني.');
      return;
    }
    const urls = distribute(uploaded, IMAGE_SLOTS);
    const next = saveRights({ images: urls });
    try { brand.set('image', next.images[0]); if (next.images[1]) brand.set('thumb', next.images[1]); } catch {}
    const map = urls.map((url, index) => `${index + 1}: ${url.split('/').pop()}`).join('\n');
    await ctx.reply(`تم تغيير ${uploaded.length} صورة على ${IMAGE_SLOTS} خانة${left ? ` — ${left} صورة زيادة اتسابت` : ''}${failed ? ` — ${failed} صورة فشل رفعها` : ''}.\n${map}`);
  } catch (error) {
    console.log('[rights] images failed', String(error?.message || error).slice(0, 120));
    try { await ctx.reply('مقدرتش أحفظ الصور: ' + String(error?.message || error).slice(0, 80)); } catch {}
  } finally {
    try { ctx.db.delete(PENDING_KEY(who)); } catch {}
    cleanup();
  }
}

async function saveImages(m, ctx, pending, who, brand) {
  const key = `${who}:${m.chat?.jid || m.chat || ''}`;
  const buffers = await mediaBuffers(m, ctx);
  let state = imageCollectors.get(key);
  if (!state) {
    state = { buffers: [], ctx, who, brand, timer: null };
    imageCollectors.set(key, state);
  }
  state.ctx = ctx;
  state.brand = brand;
  if (buffers.length) state.buffers.push(...buffers);
  if (state.timer) clearTimeout(state.timer);
  state.timer = setTimeout(() => { finishImages(key).catch(() => {}); }, IMAGE_WINDOW_MS);
  return true;
}

async function consumePending(m, ctx) {
  const rights = ctx.rights || {};
  const who = String(m.sender || m.senderObj?.jid || '');
  const raw = (() => { try { return ctx.db.get(PENDING_KEY(who)); } catch { return null; } })();
  if (!(rights.canManage || rights.isDeveloper || ctx.isOwner || m.senderObj?.isOwner)) return false;
  if (!raw) return false;
  let pending = null;
  try { pending = JSON.parse(raw); } catch { pending = null; }
  if (!pending || Date.now() - Number(pending.at || 0) > PENDING_TTL) {
    try { ctx.db.delete(PENDING_KEY(who)); } catch {}
    return false;
  }
  const body = String(m.rawText || ctx.rawText || m.body || m.text || '').trim();
  const brand = ctx.brand;

  if (!body && pending.action !== 'images') return false;

  if (body && /^[.!#\/\\]/.test(body)) {
    try { ctx.db.delete(PENDING_KEY(who)); } catch {}
    return false;
  }

  const text = body;

  if (pending.action === 'images') {
    try {
      return await saveImages(m, ctx, pending, who, brand);
    } catch (error) {
      console.log('[rights] images failed', String(error?.message || error).slice(0, 120));
      try { ctx.db.delete(PENDING_KEY(who)); } catch {}
      await ctx.reply('مقدرتش أحفظ الصور: ' + String(error?.message || error).slice(0, 80));
      return true;
    }
  }

  if (false) {
    const buffers = await mediaBuffers(m, ctx);
    if (!buffers.length) return false;
    const limit = Math.max(1, currentImages(brand).length);
    const take = buffers.length > limit ? buffers.slice(0, limit) : buffers;
    const left = Math.max(0, buffers.length - limit);
    const uploaded = [];
    for (const buffer of take) {
      const url = await uploadToPomf(buffer, 'bot.jpg');
      if (url) uploaded.push(url);
    }
    try { ctx.db.delete(PENDING_KEY(who)); } catch {}
    if (!uploaded.length) { await ctx.reply('مقدرتش أرفع الصور.'); return true; }
    const urls = distribute(uploaded, limit);
    const next = saveRights({ images: urls });
    try { brand.set('image', next.images[0]); if (next.images[1]) brand.set('thumb', next.images[1]); } catch {}
    await ctx.reply(`تم تغيير ${uploaded.length} صورة${left ? ` — ${left} صورة اتسابت` : ''}.\n${urls.join('\n')}`);
    return true;
  }

  if (!text) return false;

  if (pending.action === 'name') {
    try { const { setBrand } = await import('../lib/kit.js'); setBrand({ name: text, plainName: String(text).normalize('NFKC') }); } catch {} brand.set('name', text); saveRights({ name: text }); }
  else if (pending.action === 'credit') { brand.set('credits', text); saveRights({ credits: text }); }
  else if (pending.action === 'decor') { brand.set('decoration', text); saveRights({ decoration: text }); }
  else if (pending.action === 'links') {
    const [kind, ...rest] = text.split(/\s+/);
    const link = rest.join(' ').trim();
    if (kind === 'جروب' && groupLink(link)) { brand.set('groupLink', link); saveRights({ groupLink: link }); }
    else if (kind === 'قناة' && channelLink(link)) { brand.set('channelLink', link); saveRights({ channelLink: link }); }
    else { await ctx.reply('اكتب: جروب <رابط> أو قناة <رابط>'); return true; }
  } else if (pending.action === 'channellink') {
    if (!channelLink(text)) { await ctx.reply('رابط القناة لازم يبقى https://whatsapp.com/channel/...'); return true; }
    brand.set('channelLink', text);
    saveRights({ channelLink: text });
  } else return false;

  try { ctx.db.delete(PENDING_KEY(who)); } catch {}
  await ctx.reply('تم الحفظ.');
  return true;
}

handler.onMessage = async (m, ctx) => consumePending(m, ctx);

handler.before = async (m, ctx) => {
  try {
    const who = String(m.sender || m.senderObj?.jid || '');
    const key = `${who}:${m.chat?.jid || m.chat || ''}`;
    if (imageCollectors.has(key) && (m.isMedia || m.mediaGroup || m.quoted?.isMedia)) {
      await saveImages(m, ctx, { action: 'images' }, who, ctx.brand);
      return true;
    }
    const handled = await consumePending(m, ctx);
    return handled === true;
  } catch {
    return false;
  }
};

handler.command = ['حقوق', 'حقوق-اسم', 'حقوق-صور', 'حقوق-روابط', 'حقوق-كريتيد', 'حقوق-زخرفة', 'حقوق-رابط-قناة', 'حقوق-عرض'];
handler.help = ['حقوق — منيو الحقوق'];
handler.tags = ['owner'];

export default handler;
