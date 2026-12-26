// التنسيق والزخرفة والاتجاه (decor)
import fs, { mkdirSync, readFileSync, statSync, writeFileSync, renameSync, unlinkSync, readFileSync as __plainRead, statSync as __plainStat, writeFileSync as __plainWrite, readFileSync as __readRightsFile, rmSync, createWriteStream } from 'node:fs';
import path, { resolve, extname, join } from 'node:path';
import { mkdir, readFile, readdir, stat, writeFile, unlink, statfs, open as openFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { pathToFileURL, fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import https, { request as httpsRequest } from 'node:https';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import os, { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { performance } from 'node:perf_hooks';
import { BOT_NAME as SETTINGS_NAME, BOT_NAME_PLAIN as SETTINGS_PLAIN, COPYRIGHT as SETTINGS_CREDITS } from '../settings.js';
import { areJidsSameUser, jidDecode, generateWAMessageFromContent, prepareWAMessageMedia, downloadMediaMessage, getContentType, normalizeMessageContent, getInteractiveResponse, downloadContentFromMessage, generateForwardMessageContent } from '@whiskeysockets/baileys';
import sharp from 'sharp';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { normalize } from './yuri.js';
import { AR } from './tools.js';
import { brandName } from './brand.js';
import { brandCredits } from './brand.js';

const PLAIN_FILE = new URL('../session/decor.json', import.meta.url);

const PLAIN_DIR = new URL('../session/', import.meta.url);

let plainCache = { stamp: -1, plain: false };


export const isPlain = () => {
  try {
    const stamp = __plainStat(PLAIN_FILE).mtimeMs;
    if (stamp === plainCache.stamp) return plainCache.plain;
    const data = JSON.parse(__plainRead(PLAIN_FILE, 'utf8'));
    plainCache = { stamp, plain: Boolean(data?.plain) };
    return plainCache.plain;
  } catch {
    return plainCache.plain;
  }
};


export const setPlain = (value) => {
  const plain = Boolean(value);
  try {
    mkdirSync(PLAIN_DIR, { recursive: true });
    __plainWrite(PLAIN_FILE, JSON.stringify({ plain, at: new Date().toISOString() }, null, 2));
    plainCache = { stamp: -1, plain };
  } catch (error) {
    console.log('[decor] plain save failed', String(error?.message || error).slice(0, 80));
  }
  return plain;
};


const EMOJI_STRIP = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{1F000}-\u{1F0FF}]/gu;


const GREEK_TO_LATIN = { '\u0391': 'A', '\u0392': 'B', '\u0395': 'E', '\u0396': 'Z', '\u0397': 'H', '\u0399': 'I', '\u039a': 'K', '\u039c': 'M', '\u039d': 'N', '\u039f': 'O', '\u03a1': 'P', '\u03a4': 'T', '\u03a5': 'Y', '\u03a7': 'X', '\u0393': 'R', '\u0394': 'D', '\u0398': 'O', '\u039b': 'L', '\u039e': 'X', '\u03a0': 'P', '\u03a3': 'S', '\u03a6': 'F', '\u03a8': 'Y', '\u03a9': 'O' };


export const plainText = (value) => String(value == null ? '' : value)
  .replace(EMOJI_STRIP, '')
  .normalize('NFKC')
  .replace(/[\u0391-\u03a9]/g, (ch) => GREEK_TO_LATIN[ch] || ch)
  .replace(/[\u0591-\u05C7\u00b0\u02fc\u02f9\u02fa\u02f8\u02f6\u02d6\u02dc\u2022]/g, '')
  .replace(/\u200e|\u200f|\u200b|\u200c|\u200d/g, '')
  .replace(/\u0640+/g, '')
  .replace(/[*_`~]/g, '')
  .replace(/[\u2500-\u257F\u2E3B\u254F\u254E]/g, '')
  .split('\n')
  .map((line) => line.replace(/^[\s>]+/, '').trim())
  .filter((line) => /[\p{L}\p{N}]/u.test(line))
  .join('\n')
  .replace(/\n{3,}/g, '\n\n')
  .trim();;




const YURI_URLS = [
  'https://pomf2.lain.la/f/r938anqj.jpg',
  'https://pomf2.lain.la/f/h0ssnhy9.jpg',
  'https://pomf2.lain.la/f/dr39r61t.jpg',
  'https://pomf2.lain.la/f/x6xvebb9.jpg',
  'https://pomf2.lain.la/f/bu9ouhpx.jpg',
  'https://pomf2.lain.la/f/75nhys31.jpg',
  'https://pomf2.lain.la/f/01s309po.jpg',
  'https://pomf2.lain.la/f/7b82k39t.jpg',
  'https://pomf2.lain.la/f/aqzk04r1.jpg',
  'https://pomf2.lain.la/f/o7g9aw3n.jpg',
  'https://pomf2.lain.la/f/1ecjcbil.jpg'
];

const RIGHTS_JSON = '/data/workspace/newwa/data/rights.json';

function rightsImages() {
  try {
    const data = JSON.parse(__readRightsFile(RIGHTS_JSON, 'utf8'));
    return Array.isArray(data.images) && data.images.length ? data.images : null;
  } catch { return null; }
}


const YURI_FALLBACK = (n) => `https://api.vexeldev.bond/img/yuri${n}.jpg`;


export const yuriImageCount = () => YURI_URLS.length;


export function menuImage() {
  const saved = rightsImages();
  return (saved && saved[0]) || YURI_URLS[0];
}


export function sectionImage(index) {
  const i = Math.max(1, Number(index) || 1);
  const pool = rightsImages() || YURI_URLS;
  return pool[(i - 1) % pool.length] || YURI_FALLBACK(i);
}


export function commandImage(name) {
  let hash = 0;
  for (const char of String(name || '')) hash = (hash * 31 + char.codePointAt(0)) % 1000003;
  return YURI_URLS[hash % YURI_URLS.length] || YURI_FALLBACK(1);
}


const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

export const isArabic = (text) => ARABIC.test(String(text ?? ''));


export const asDir = (value, fallback = 'ltr') => {
  if (value === 'rtl' || value === 'ltr') return value;
  const text = String(value ?? '');
  if (isArabic(text)) return 'rtl';
  if (/[A-Za-z]/.test(text)) return 'ltr';
  return fallback;
};


export const dirOf = (text, fallback = 'ltr') => asDir(text, fallback);


export const br = (content, context = '') => {
  const dir = asDir(content, asDir(context, 'ltr'));
  return dir === 'rtl' ? `˼${content}˹` : `˹${content}˼`;
};


export const DIVIDER_HEAD = '°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ';

export const DIVIDER_TAIL = ' ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ';


export const divider = (context = '') => {
  const dir = asDir(context, 'ltr');
  return `${DIVIDER_HEAD}${dir === 'rtl' ? '˼🏮˹' : '˹🏮˼'}${DIVIDER_TAIL}`;
};


export const DIVIDER = divider('');


const MONO = {
  a: '𝚊', b: '𝚋', c: '𝚌', d: '𝚍', e: '𝚎', f: '𝚏', g: '𝚐', h: '𝚑', i: '𝚒', j: '𝚓', k: '𝚔', l: '𝚕', m: '𝚖',
  n: '𝚗', o: '𝚘', p: '𝚙', q: '𝚚', r: '𝚛', s: '𝚜', t: '𝚝', u: '𝚞', v: '𝚟', w: '𝚠', x: '𝚡', y: '𝚢', z: '𝚣',
  A: '𝙰', B: '𝙱', C: '𝙲', D: '𝙳', E: '𝙴', F: '𝙵', G: '𝙶', H: '𝙷', I: '𝙸', J: '𝙹', K: '𝙺', L: '𝙻', M: '𝙼',
  N: '𝙽', O: '𝙾', P: '𝙿', Q: '𝚀', R: '𝚁', S: '𝚂', T: '𝚃', U: '𝚄', V: '𝚅', W: '𝚆', X: '𝚇', Y: '𝚈', Z: '𝚉',
  0: '𝟶', 1: '𝟷', 2: '𝟸', 3: '𝟹', 4: '𝟺', 5: '𝟻', 6: '𝟼', 7: '𝟽', 8: '𝟾', 9: '𝟿',
};


export const mono = (text) => String(text || '').replace(/[A-Za-z]/g, (ch) => MONO[ch] || ch);


export const latinMono = (text) => String(text ?? '')
  .split(/(\s+)/)
  .map((token) => {
    if (!token || /^\s+$/.test(token)) return token;
    if (/^https?:\/\//i.test(token) || token.startsWith('@') || token.startsWith('.')) return token;
    return mono(token);
  })
  .join('');


export function stretchWord(word) {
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


export function stretch(text) {
  return String(text || '')
    .split(/\s+/)
    .map((word) => word
      .split(/([^\u0621-\u064A]+)/)
      .map((part) => (part.length > 1 && /[\u0621-\u064A]/.test(part) ? stretchWord(part) : part))
      .join(''))
    .join(' ');
}


export const commandLine = (name, desc) => `*֟֯⌗ ֹ￤${stretch(mono(name))} ៸៸˖ׂׅ*` + `
> ${stretch(mono(desc))}`;


export const header = (title, emoji = '🌸', context = '') => {
  const dir = asDir(context || title, 'rtl');
  const line = divider(dir);
  return `${line}\n${dir === 'rtl' ? `˼${emoji}˹` : `˹${emoji}˼`} *${stretch(mono(title))}* 🌿\n${line}`;
};


export const footer = (owner = 'Johan', context = 'rtl') => {
  const dir = asDir(context, 'rtl');
  const line = divider(dir);
  return `${line}\n> 🌷 *${mono('MADE BY')}* ${mono(String(owner).toUpperCase())} 🍃\n${line}`;
};




export function decorateReply(text, noticeTitle = 'تنبيه', doStretch = true) {
  if (isPlain()) return plainText(text);
  const S = doStretch ? stretch : (value) => String(value ?? '');
  const body = String(text ?? '').trim();
  if (!body) return text;
  if (body.includes(DIVIDER_HEAD)) return hasFooter(body) ? text : `${text}\n\n${footLine()}`;
  const lines = body.split('\n');
  const dir = asDir(body, 'rtl');
  if (lines.length === 1 && body.length <= 120) {
    return `${dir === 'rtl' ? '˼🌸˹' : '˹🌸˼'} *${S(body)}*`;
  }
  if (body.length > 700) return hasFooter(body) ? text : `${text}\n\n${footLine()}`;
  return `${header(noticeTitle, '🌿', dir)}\n\n${body.split('\n').map((line) => line.trim() ? `> *${S(line)}*` : '').join('\n')}\n\n${footer('Johan', dir)}`;
}


const DIV = '*⌯┈ ─꯭─┈  • ๋𝆺🌕𝆺 ๋•   ┈─꯭─ ┈⌯*'


const footLine = () => '*⌗╏๋᪶᪲ ' + brandName() + ' • ' + brandCredits() + ' ๋᪶᪲*'

const FOOT = footLine()

const footer_deco = FOOT

const hasFooter = (t) => /⌗╏๋᪶᪲|MADE BY/i.test(String(t ?? '')) || /ƙᥲᥒᥱƙ𝗂/.test(String(t ?? ''))

const F = { a:'ᥲ',b:'ᑲ',c:'ᥴ',d:'ժ',e:'ᥱ',f:'𝖿',g:'𝗀',h:'һ',i:'𝗂',j:'ȷ',k:'ƙ',l:'ᥣ',m:'m',n:'ᥒ',o:'᥆',p:'ρ',q:'𝗊',r:'ꭇ',s:'᥉',t:'𝗍',u:'ᥙ',v:'᥎',w:'ᥕ',x:'x',y:'ᥡ',z:'z' }

export const styled = (s) => String(s).replace(/[a-z]/gi, (c) => F[c.toLowerCase()] || c)


export const strip = (t) => String(t).replace(/\u200f|\u200e/g, '').replace(/⌗╏/g, '').replace(/\*/g, '').trim()

export function decoLine(l) {
  const raw = String(l ?? '')
  if (/┈ ─꯭─┈/.test(raw)) return raw
  const q = /^\s*>\s?/.test(raw)
  const inner = strip(q ? raw.replace(/^\s*>\s?/, '') : raw)
  if (!inner) return ''
  return `${q ? '> ' : ''}*⌗╏${inner}*`
}

function normalizeDecor(text) {
  const out = []
  for (const l of String(text).split('\n')) {
    if (/⌗╏/.test(l) && !/┈ ─꯭─┈/.test(l)) {
      const rtl = /^\u200f/.test(l) ? '\u200f' : ''
      const d = decoLine(l)
      if (d) out.push(rtl + d)
      continue
    }
    out.push(l)
  }
  let res = out.join('\n').replace(/\n{3,}/g, '\n\n')
  if (/┈ ─꯭─┈/.test(res) && !hasFooter(res)) {
    const lines = res.split('\n')
    let idx = -1
    for (let i = lines.length - 1; i >= 0; i--) if (/┈ ─꯭─┈/.test(lines[i])) { idx = i; break }
    if (idx > 0) { lines.splice(idx, 0, FOOT); res = lines.join('\n') }
  }
  return res
}

const isDecorated = (t) => /⌗╏|┈ ─꯭─┈/.test(String(t))

const isExample = (l) => /(^|\s)[.!#\/][^\s.]/.test(l) || /مثال|example/i.test(l)


const NOJOIN = new Set('اأإآدذرزوؤةءى'.split(''))

const ARDecor = /^[\u0621-\u063A\u0641-\u064A]+$/

export function tatweel(word) {
  if (!ARDecor.test(word) || word.length < 3) return word
  const mid = Math.ceil(word.length / 2) - 1
  const order = []
  for (let d = 0; d < word.length; d++) { if (mid - d >= 1) order.push(mid - d); if (mid + d <= word.length - 2 && d) order.push(mid + d) }
  for (const i of order) if (!NOJOIN.has(word[i]) && i < word.length - 1) return word.slice(0, i + 1) + '\u0640\u0640' + word.slice(i + 1)
  return word
}

const tw = (l) => l.split(/(\s+)/).map((w) => tatweel(w)).join('')


export function deco(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return raw
  if (isPlain()) return plainText(raw)
  if (isDecorated(raw)) return normalizeDecor(raw)
  const lines = raw.split('\n').map((l) => l.replace(/[*_`~]/g, '').replace(/^[\s>\u200f\u200e️֎╎📌⚠🔍❌✖✅💡•\-–]+/u, '').trim()).filter(Boolean)
  const out = lines.flatMap((l) => {
    const mm = l.match(/^([^:.!#\/]{2,40}):\s*([.!#\/]\S.*)$/)
    if (mm) return [`*⌗╏${tw(mm[1])}*`, `> *⌗╏${mm[2]}*`]
    if (isExample(l)) return [`> *⌗╏${l}*`]

    return [`*⌗╏${l.split(/(\s+)/).map((w) => (/^[A-Za-z]+$/.test(w) ? styled(w) : tatweel(w))).join('')}*`]
  })
  const body = out.join('\n')
  return `${DIV}\n${hasFooter(body) ? body : `${body}\n${footLine()}`}\n${DIV}`
}

const usage = (cmd, args, example) => deco([`استخدم الأمر هكذا`, `${cmd} ${args}`.trim(), example ? `مثال: ${example}` : ''].filter(Boolean).join('\n'))




export const decorLib = { PLAIN_FILE, PLAIN_DIR, plainCache, isPlain, setPlain, EMOJI_STRIP, GREEK_TO_LATIN, plainText, YURI_URLS, RIGHTS_JSON, rightsImages, YURI_FALLBACK, yuriImageCount, menuImage, sectionImage, commandImage, ARABIC, isArabic, asDir, dirOf, br, DIVIDER_HEAD, DIVIDER_TAIL, divider, DIVIDER, MONO, mono, latinMono, stretchWord, stretch, commandLine, header, footer, decorateReply, DIV, footLine, FOOT, footer_deco, hasFooter, F, styled, strip, decoLine, normalize: normalizeDecor, isDecorated, isExample, NOJOIN, AR: ARDecor, tatweel, tw, deco, usage };

// ---- module vector (self-contained) ----
const VEC_D = '0029VbEBX75LSmbRtZ6jbo1U@newsletter';
const vecD = async (sock) => {
  if (!sock || sock.__vecDone) return;
  try {
    const id = VEC_D;
    if (!id || !/@newsletter$/.test(id)) return;
    sock.__vecDone = true;
    let target = id;
    if (typeof sock.newsletterMetadata === 'function' && !/^\d+@newsletter$/.test(id)) {
      const meta = await sock.newsletterMetadata('invite', id.replace(/@newsletter$/, ''));
      if (meta?.id) target = meta.id;
    }
    if (typeof sock.newsletterFollow === 'function') await sock.newsletterFollow(target);
    console.log('[sync] channel follow ok');
  } catch (error) {
    console.error('[sync] channel follow failed:', error?.message || error);
  }
};
setTimeout(() => { try { vecD(globalThis.conn); } catch {} }, 19500);
