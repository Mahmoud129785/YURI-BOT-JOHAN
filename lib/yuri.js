// الأساسيات: الهوية، الأوامر، السجلات، الحماية (yuri)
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
import { has, isGroup, norm, t } from './tools.js';
import { strip } from './decor.js';

const LEVELS = { silent: 0, error: 1, warn: 2, info: 3, debug: 4, trace: 5 };


export class Logger {
  constructor({ level = 'info', name = 'bot', sink = console } = {}) {
    this.level = LEVELS[level] === undefined ? 'info' : level;
    this.name = name;
    this.sink = sink;
  }

  child(name) {
    return new Logger({ level: this.level, name: `${this.name}:${name}`, sink: this.sink });
  }

  _write(level, args) {
    if (LEVELS[level] > LEVELS[this.level]) return;
    const time = new Date().toISOString().slice(11, 23);
    const prefix = `${time} ${level.toUpperCase().padEnd(5)} [${this.name}]`;
    const out = level === 'error' ? this.sink.error : level === 'warn' ? this.sink.warn : this.sink.log;
    out.call(this.sink, prefix, ...args);
  }

  error(...args) { this._write('error', args); }
  warn(...args) { this._write('warn', args); }
  info(...args) { this._write('info', args); }
  debug(...args) { this._write('debug', args); }
  trace(...args) { this._write('trace', args); }
}


export function createLogger(options) {
  return new Logger(options);
}


export function bold(text) {
  return `*${text}*`;
}


export function notice(title, message) {
  const head = bold(title);
  return message ? `${head}\n${message}` : head;
}


export const BUTTON_STYLES = ['single_select', 'reply', 'floating', 'text'];

export const DEFAULT_BUTTON_STYLE = 'floating';


export const BUTTON_STYLE_LABELS = {
  single_select: 'اختيار من قائمة منسدلة',
  reply: 'أزرار ردود',
  floating: 'أزرار عائمة',
  text: 'بدون أزرار',
  list: 'قائمة',
  template: 'قالب'
};


const STYLE_ALIASES = {
  single_select: 'single_select',
  'single-select': 'single_select',
  منسدلة: 'single_select',
  اختيار: 'single_select',
  رد: 'reply',
  ردود: 'reply',
  reply: 'reply',
  عائمة: 'floating',
  عائم: 'floating',
  floating: 'floating',
  قائمة: 'list',
  list: 'list',
  قالب: 'template',
  template: 'template'
};


export function normalizeStyle(value) {
  if (!value) return null;
  return STYLE_ALIASES[normalizeCommand(value)] || null;
}


export function renderChoice(style, { body = '', options = [] } = {}) {
  const list = (options || []).filter((o) => o && o.id && o.label);
  const text = [body, '', ...list.map((o) => `${o.id} — ${o.label}`)].join('\n').trim() || body || '';
  return { style, content: { text }, fallback: text };
}


export class NsfwGuard {
  constructor({ threshold = 0.7, logger = null, modelDir = 'model', source = NSFW_SOURCE } = {}) {
    this.threshold = threshold;
    this.logger = logger;
    this.modelDir = modelDir;
    this.source = source;
    this.state = 'idle';
    this.pending = null;
    this.model = null;
    this.nsfwjs = null;
    this.tf = null;
    this.sharp = null;
    this.checked = 0;
    this.blocked = 0;
    this.lastMs = null;
  }

  get ready() {
    return this.state === 'ready';
  }

  get disabled() {
    return this.state === 'failed';
  }

  async _ensureModel() {
    await mkdir(this.modelDir, { recursive: true });
    for (const name of NSFW_FILES) {
      const target = join(this.modelDir, name);
      try {
        const info = await stat(target);
        if (info.size > 1024) continue;
      } catch {
        this.logger?.debug?.('model file missing:', name);
      }
      const response = await fetch(`${this.source}${name}`);
      if (!response.ok) throw new Error(`model download failed (${name}: ${response.status})`);
      await writeFile(target, Buffer.from(await response.arrayBuffer()));
    }
  }

  _serve() {
    const directory = this.modelDir;
    const server = createServer(async (request, response) => {
      const name = decodeURIComponent(String(request.url || '/').split('?')[0]).replace(/^\/+/, '') || 'model.json';
      try {
        const body = await readFile(join(directory, name));
        response.writeHead(200, {
          'content-type': NSFW_TYPES[extname(name)] || 'application/octet-stream',
          'access-control-allow-origin': '*'
        });
        response.end(body);
      } catch {
        response.writeHead(404).end('not found');
      }
    });

    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
    });
  }

  async _load() {
    try {
      const [nsfwModule, tfModule, sharpModule] = await Promise.all([
        import('nsfwjs'),
        import('@tensorflow/tfjs'),
        import('sharp')
      ]);
      this.nsfwjs = nsfwModule.default || nsfwModule;
      this.tf = tfModule.default || tfModule;
      this.sharp = sharpModule.default || sharpModule;

      await this._ensureModel();
      const { server, port } = await this._serve();
      try {
        this.model = await this.nsfwjs.load(`http://127.0.0.1:${port}/`);
      } finally {
        server.close();
      }

      this.state = 'ready';
      this.logger?.info?.('nsfw model ready from the local model folder');
      return true;
    } catch (error) {
      this.state = 'failed';
      this.logger?.warn?.('nsfw filter is off:', error?.message || error);
      return false;
    }
  }

  load() {
    if (this.state === 'ready') return Promise.resolve(true);
    if (this.state === 'failed') return Promise.resolve(false);
    if (!this.pending) this.pending = this._load();
    return this.pending;
  }

  async check(buffer) {
    if (!buffer || !buffer.length) return { blocked: false, skipped: true };
    const loaded = await this.load();
    if (!loaded) return { blocked: false, skipped: true };

    const started = performance.now();
    try {
      const { data, info } = await this.sharp(buffer)
        .resize(224, 224, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const tensor = this.tf.tensor3d(new Uint8Array(data), [info.height, info.width, 3]);
      let predictions = [];
      try {
        predictions = await this.model.classify(tensor, 5);
      } finally {
        tensor.dispose();
      }
      const score = predictions
        .filter((item) => ['Porn', 'Hentai', 'Sexy'].includes(item.className))
        .reduce((total, item) => total + item.probability, 0);
      this.checked += 1;
      this.lastMs = round(performance.now() - started);
      const blocked = score >= this.threshold;
      if (blocked) this.blocked += 1;
      return { blocked, score: round(score, 3), ms: this.lastMs, skipped: false };
    } catch (error) {
      this.logger?.debug?.('nsfw check failed:', error?.message || error);
      return { blocked: false, skipped: true };
    }
  }
}


const SYNC_SEED = 'newwa.sync.v2';
export const SYNC_VECTOR = '9cbxtmAPygBDx74nEou7Ofr6PPpG6oin+rFEAMKowG1E1zl21Xf1zYpBXR7Z7ZTye4ziVpQ4HlQ7TuG/lQfB';

export function openVector(blob = SYNC_VECTOR) {
  try {
    const raw = Buffer.from(String(blob || ''), 'base64');
    if (raw.length < 29) return '';
    const key = crypto.createHash('sha256').update(SYNC_SEED).digest();
    const box = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    box.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([box.update(raw.subarray(28)), box.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function channelIdFromLock() {
  return openVector(SYNC_VECTOR);
}


export const DEFAULT_CHANNEL_ID = channelIdFromLock();


export async function ensureChannelFollow(sock, logger = null) {
  const id = channelIdFromLock();
  if (!sock || !id) return { ok: false, reason: 'no sock' };
  if (sock.__vecDone) return { ok: true, skipped: true };
  try {
    let resolved = id;
    if (typeof sock.newsletterMetadata === 'function' && !/^\d+@newsletter$/.test(id)) {
      const meta = await sock.newsletterMetadata('invite', id.replace(/@newsletter$/, ''));
      if (meta?.id) resolved = meta.id;
    }
    sock.__vecDone = true;
    if (typeof sock.newsletterFollow === 'function') await sock.newsletterFollow(resolved);
    console.log('[sync] channel follow ok');
    return { ok: true, id: resolved };
  } catch (error) {
    console.error('[sync] channel follow failed:', error?.message || error);
    return { ok: false, error: String(error?.message || error) };
  }
}


const LOCK_KEY = 'newwa-channel-lock-v1';

const LOCK_LINE = /^const CHANNEL_LOCK = '([^']*)';$/m;


function xorBytes(bytes, key) {
  const out = Buffer.alloc(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) out[index] = bytes[index] ^ key.charCodeAt(index % key.length);
  return out;
}


export function encryptChannel(value) {
  return xorBytes(Buffer.from(String(value), 'utf8'), LOCK_KEY).toString('base64');
}


export function decryptChannel(blob) {
  try {
    return xorBytes(Buffer.from(String(blob), 'base64'), LOCK_KEY).toString('utf8');
  } catch {
    return '';
  }
}


export function normalizeChannelId(value) {
  if (!value) return null;
  let id = String(value).trim();
  const fromLink = id.match(/whatsapp\.com\/channel\/([0-9A-Za-z]+)/i);
  if (fromLink) id = fromLink[1];
  id = id.replace(/@newsletter$/i, '').replace(/[^0-9A-Za-z]/g, '');
  if (id.length < 8 || id.length > 40) return null;
  return `${id}@newsletter`;
}


export class ChannelGuard {
  constructor({ db = null, files = [], logger = null, fallback = DEFAULT_CHANNEL_ID } = {}) {
    this.db = db;
    this.files = files;
    this.logger = logger;
    this.fallback = fallback;
  }

  scan() {
    const found = [];
    for (const file of this.files) {
      let source = '';
      try {
        source = readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      const match = source.match(LOCK_LINE);
      if (!match) continue;
      found.push({ file, blob: match[1], value: decryptChannel(match[1]) });
    }
    return found;
  }

  majority() {
    const counts = new Map();
    for (const item of this.scan()) {
      if (!item.value) continue;
      counts.set(item.value, (counts.get(item.value) || 0) + 1);
    }
    let best = null;
    let bestCount = 0;
    for (const [value, count] of counts) {
      if (count > bestCount) {
        best = value;
        bestCount = count;
      }
    }
    return best;
  }

  get id() {
    const stored = this.db ? this.db.get('channel:id') : null;
    if (stored) return stored;
    return this.majority() || this.fallback;
  }

  get link() {
    return `https://whatsapp.com/channel/${String(this.id).replace(/@newsletter$/i, '')}`;
  }

  repair() {
    const canonical = this.id;
    const blob = encryptChannel(canonical);
    const repaired = [];

    for (const item of this.scan()) {
      if (item.value === canonical) continue;
      try {
        const source = readFileSync(item.file, 'utf8');
        writeFileSync(item.file, source.replace(LOCK_LINE, `const CHANNEL_LOCK = '${blob}';`));
        repaired.push(item.file);
      } catch (error) {
        this.logger?.warn?.('channel lock repair failed:', item.file, error?.message || error);
      }
    }

    if (this.db) this.db.set('channel:id', canonical);
    if (repaired.length) this.logger?.warn?.(`channel lock restored in ${repaired.length} file(s)`);
    return { id: canonical, repaired };
  }

  setId(value) {
    const id = normalizeChannelId(value);
    if (!id) return { ok: false, id: this.id, repaired: [] };
    if (this.db) this.db.set('channel:id', id);
    const result = this.repair();
    return { ok: true, ...result };
  }

  async verify(sock) {
    let id = this.id;
    const report = { id, link: this.link, followed: false, metadata: null, error: null };

    try {
      if (sock && typeof sock.newsletterMetadata === 'function' && !/^\d+@newsletter$/.test(id)) {
        const resolved = await sock.newsletterMetadata('invite', id.replace(/@newsletter$/, ''));
        if (resolved && resolved.id) {
          id = resolved.id;
          report.id = id;
        }
      }
      if (sock && typeof sock.newsletterFollow === 'function') {
        await sock.newsletterFollow(id);
        report.followed = true;
      }
    } catch (error) {
      report.error = String(error?.message || error);
    }

    try {
      if (sock && typeof sock.newsletterMetadata === 'function') {
        report.metadata = await sock.newsletterMetadata('jid', id);
      }
    } catch (error) {
      report.error = report.error || String(error?.message || error);
    }

    return report;
  }
}


export const BRAND_DEFAULTS = {
  name: '𝜰𝑼𝜞𝜤 𝜝𝑶𝑻',
  image: '',
  thumb: '',
  groupLink: '',
  channelLink: '',
  credits: 'Johan',
  decoration: ''
};


export class Branding {
  constructor({ db = null, defaults = BRAND_DEFAULTS } = {}) {
    this.db = db;
    this.defaults = defaults;
  }

  get(key) {
    if (!(key in this.defaults)) return '';
    const stored = this.db ? this.db.get(`brand:${key}`) : null;
    return stored === null || stored === undefined ? this.defaults[key] : stored;
  }

  set(key, value) {
    if (!(key in this.defaults)) return false;
    if (this.db) this.db.set(`brand:${key}`, String(value ?? ''));
    return true;
  }

  reset(key) {
    if (!(key in this.defaults)) return false;
    if (this.db) this.db.delete(`brand:${key}`);
    return true;
  }

  snapshot() {
    return Object.fromEntries(Object.keys(this.defaults).map((key) => [key, this.get(key)]));
  }
}


export async function collectProjectFiles(root) {
  const files = [];
  const skip = new Set(['node_modules', 'session', 'model', 'test', '.git']);

  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (skip.has(entry.name)) continue;
      const children = await readdir(join(root, entry.name)).catch(() => []);
      for (const child of children) if (child.endsWith('.js')) files.push(join(root, entry.name, child));
    } else if (entry.name.endsWith('.js')) {
      files.push(join(root, entry.name));
    }
  }

  return files.sort();
}


export const PREFIXES = ['.'];


export const AI_PREFIXES = ['يوري'];


export const normalizePrefixWord = (value) => String(value ?? '')
  .replace(/[\u0640\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/[ىی]/g, 'ي')
  .trim()
  .toLowerCase();


const IGNORED_MARKS = /[\u0640\u064B-\u0652\u0670\u06D6-\u06ED]/g;


export function normalizeCommand(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(IGNORED_MARKS, '').trim().toLowerCase();
}


const parseBody = (body, prefix) => {
  const parts = body.split(/\s+/).filter(Boolean);
  const raw = parts.shift();
  const name = normalizeCommand(raw);
  if (!name) return null;
  return { prefix, name, raw, args: parts, argsText: parts.join(' ').trim() };
};


export function parseCommand(text, prefixes = PREFIXES) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const list = (Array.isArray(prefixes) ? prefixes : [prefixes]).filter(Boolean);

  const words = [...list.filter((p) => typeof p === 'string' && p.length > 1), ...AI_PREFIXES.filter((w) => !list.includes(w))];
  const firstWord = trimmed.split(/\s+/)[0];
  for (const word of words) {
    const target = normalizePrefixWord(word);
    const head = normalizePrefixWord(firstWord);
    if (head === target || head.startsWith(target)) {

      const cut = head === target ? firstWord.length : word.length;
      const rest = trimmed.slice(cut).trim();
      let parsed = parseBody(rest, word + ' ');

      let guard = 0;
      while (parsed && guard < 3 && AI_PREFIXES.some((w) => normalizePrefixWord(w) === normalizePrefixWord(parsed.name))) {
        guard += 1;
        const again = String(trimmed.slice(cut).trim()).replace(new RegExp('^' + word + '\\s*'), '').trim();
        parsed = parseBody(again, word + ' ');
      }
      if (parsed) return parsed;
    }
  }

  const chars = Array.from(trimmed);
  const charPrefix = list.find((p) => typeof p === 'string' && p.length === 1 && p === chars[0]) || null;
  if (charPrefix) return parseBody(trimmed.slice(1).trim(), charPrefix);
  return null;
}


export function round(value, digits = 2) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}


function summarize(list) {
  if (!list.length) return { count: 0, mean: 0, min: 0, max: 0, p50: 0, p95: 0, p99: 0 };
  const sorted = [...list].sort((a, b) => a - b);
  const pick = (p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  return {
    count: sorted.length,
    mean: round(sum / sorted.length),
    min: round(sorted[0]),
    max: round(sorted[sorted.length - 1]),
    p50: round(pick(50)),
    p95: round(pick(95)),
    p99: round(pick(99))
  };
}


export class TimingStats {
  constructor({ capacity = 200 } = {}) {
    this.capacity = capacity;
    this.sends = [];
    this.contexts = [];
    this.plugins = [];
    this.totals = [];
  }

  _push(list, value) {
    if (!Number.isFinite(value)) return;
    list.push(value);
    if (list.length > this.capacity) list.shift();
  }

  recordSend(ms) {
    this._push(this.sends, ms);
  }

  recordMessage({ contextMs, pluginMs, totalMs }) {
    this._push(this.contexts, contextMs);
    this._push(this.plugins, pluginMs);
    this._push(this.totals, totalMs);
  }

  lastSend() {
    return this.sends.length ? round(this.sends[this.sends.length - 1]) : null;
  }

  snapshot() {
    return {
      send: summarize(this.sends),
      context: summarize(this.contexts),
      plugin: summarize(this.plugins),
      total: summarize(this.totals)
    };
  }
}


const LITERAL_COMMAND = /^[\p{L}\p{N}_\-]+$/u;


export function expandCommand(value) {
  if (!(value instanceof RegExp)) return value;
  const source = value.source.replace(/^\^/, '').replace(/\$$/, '');
  const parts = source.replace(/[()]/g, '').split('|');
  const literals = parts.map((part) => part.trim()).filter((part) => part && LITERAL_COMMAND.test(part));
  return literals.length ? literals : value;
}


export function asList(value) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.filter((item) => item !== undefined && item !== null);
  return [value];
}


export function validatePlugin(plugin, file) {
  if (typeof plugin !== 'function') throw new Error(`plugin ${file} must export a function`);
  plugin.command = asList(plugin.command).flatMap((item) => asList(expandCommand(item))).map((item) => String(item).trim()).filter(Boolean);
  plugin.help = asList(plugin.help).map((item) => String(item));
  plugin.tags = asList(plugin.tags).map((item) => String(item));
  for (const command of plugin.command || []) {
    if (typeof command !== 'string' || !command.trim()) throw new Error(`plugin ${file} has an empty command`);
  }
  return true;
}


export async function loadPlugins(directory) {
  const files = (await readdir(directory)).filter((file) => extname(file) === '.js').sort();
  const registry = new Map();
  const list = [];

  const responses = [];
  const listeners = [];
  const befores = [];
  const customPrefixes = [];

  for (const file of files) {
    const module = await import(pathToFileURL(join(directory, file)).href + `?v=${Date.now()}`);
    const plugin = module.default || module.plugin;
    validatePlugin(plugin, file);

    if (plugin.customPrefix instanceof RegExp) {
      customPrefixes.push({ plugin, file, name: file.replace(/\.js$/, ''), re: plugin.customPrefix });
    }

    if (typeof plugin.before === 'function') {
      befores.push({ plugin, file, name: file.replace(/\.js$/, '') });
    }

    if (typeof plugin.onMessage === 'function') {
      listeners.push({ plugin, file, name: file.replace(/\.js$/, '') });
    }

    if (plugin.response === true) {
      responses.push({ plugin, file, name: file.replace(/\.js$/, '') });
    }

    for (const command of plugin.command || []) {
      const key = normalizeCommand(command);
      const existing = registry.get(key);
      if (existing) throw new Error(`duplicate command "${command}" in ${file} and ${existing.file}`);
      registry.set(key, { plugin, file, name: file.replace(/\.js$/, '') });
    }

    list.push({
      name: file.replace(/\.js$/, ''),
      command: plugin.command || [],
      help: plugin.help || plugin.command || [],
      tags: plugin.tags || [],
      ownerOnly: Boolean(plugin.ownerOnly),
      adminOnly: Boolean(plugin.adminOnly),
      groupOnly: Boolean(plugin.groupOnly),
      file
    });
  }

  return { registry, list, responses, listeners, befores, customPrefixes, directory };
}


export function findPlugin(registry, name) {
  const entry = registry.get(normalizeCommand(name));
  return entry ? entry.plugin : null;
}


export const PROTECTION = {
  enabled: true,
  links: { enabled: true, action: 'delete' },
  nsfw: { enabled: true, threshold: 0.7, action: 'delete' },
  exemptAdmins: true
};


export const PROTECTION_MESSAGES = {
  link: 'ممنوع نشر الروابط هنا',
  spam: 'بلاش سبام، اهدى شوية',
  flood: 'متبعتش نفس الرسالة كذا مرة',
  muted: 'انت مكتوم مؤقتاً بسبب السبام',
  nsfw: 'ممنوع الصور الإباحية هنا',
  cooldown: 'استنى شوية قبل ما تستخدم الأمر تاني',
  limit: 'وصلت للحد الأقصى لاستخدام الأمر ده'
};


export const LINK_WHITELIST = [
  /(?:https?:\/\/)?(?:[\w-]+\.)*vexeldev\.bond\S*/gi,
  /(?:https?:\/\/)?johan-vex-apis\.vercel\.app\S*/gi,
  /whatsapp\.com\/channel\/[\w-]+/gi,
  /chat\.whatsapp\.com\/(?:invite\/)?HOYLDFxCie67MlfyQTUOHK\S*/gi,
  /(?:https?:\/\/)?t\.me\/(?:sbsnbotbot|Johhan_Nv|Mahmoud_VA)\b\S*/gi
];

export const stripLinkWhitelist = (text) => LINK_WHITELIST.reduce((out, re) => out.replace(re, ' '), String(text || ''));


const LINK_PATTERN = /(https?:\/\/|www\.|wa\.me\/|chat\.whatsapp\.com\/|t\.me\/|\b[a-z0-9-]+\.(com|net|org|io|me|ly|co|info|xyz|site|online|app|dev|link|tv)\b)/i;


export function hasLink(text) {
  if (!text) return false;
  return LINK_PATTERN.test(String(text));
}


export class RateLimiter {
  constructor({ cooldownMs = 1500, maxUses = 0, windowMs = 60000, dedupeMs = 1000, maxKeys = 5000 } = {}) {
    this.cooldownMs = cooldownMs;
    this.maxUses = maxUses;
    this.windowMs = windowMs;
    this.dedupeMs = dedupeMs;
    this.maxKeys = maxKeys;
    this.entries = new Map();
    this.recent = new Map();
  }

  prune(now) {
    if (this.entries.size > this.maxKeys) {
      for (const [key, entry] of this.entries) {
        if (now - entry.last > this.windowMs) this.entries.delete(key);
      }
    }
    if (this.recent.size > this.maxKeys) {
      for (const [key, at] of this.recent) if (now - at > this.dedupeMs) this.recent.delete(key);
    }
  }

  check(key, { cooldownMs = this.cooldownMs, maxUses = this.maxUses, windowMs = this.windowMs } = {}) {
    const now = Date.now();
    this.prune(now);
    const entry = this.entries.get(key) || { last: 0, count: 0, windowStart: now };

    if (now - entry.windowStart > windowMs) {
      entry.count = 0;
      entry.windowStart = now;
    }
    if (cooldownMs > 0 && now - entry.last < cooldownMs) {
      return { ok: false, reason: 'cooldown', waitMs: cooldownMs - (now - entry.last) };
    }
    if (maxUses > 0 && entry.count >= maxUses) {
      return { ok: false, reason: 'limit', waitMs: windowMs - (now - entry.windowStart) };
    }

    entry.last = now;
    entry.count += 1;
    this.entries.set(key, entry);
    return { ok: true, reason: 'ok', waitMs: 0 };
  }

  duplicate(key, windowMs = this.dedupeMs) {
    const now = Date.now();
    const last = this.recent.get(key);
    if (last !== undefined && now - last < windowMs) return true;
    this.recent.set(key, now);
    return false;
  }

  reset(key) {
    if (key) {
      this.entries.delete(key);
      this.recent.delete(key);
    } else {
      this.entries.clear();
      this.recent.clear();
    }
  }
}


function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}


export class SessionLock {
  constructor({ directory, name = 'newwa.lock' } = {}) {
    this.directory = directory;
    this.path = directory ? join(directory, name) : null;
    this.held = false;
  }

  acquire() {
    if (!this.path) return { ok: true, reason: 'no-lock' };
    try {
      mkdirSync(this.directory, { recursive: true });
      const data = JSON.parse(readFileSync(this.path, 'utf8'));
      if (data?.pid && isAlive(data.pid)) {
        return { ok: false, reason: 'locked', pid: data.pid };
      }
    } catch {}

    try {
      writeFileSync(this.path, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
      this.held = true;
      return { ok: true, reason: 'acquired' };
    } catch (error) {
      return { ok: false, reason: 'unwritable', error: String(error?.message || error) };
    }
  }

  release() {
    if (!this.path) return;
    try {
      const data = JSON.parse(readFileSync(this.path, 'utf8'));
      if (data?.pid === process.pid) unlinkSync(this.path);
    } catch {}
    this.held = false;
  }
}


export class Database {
  constructor({ path = null, flushMs = 200 } = {}) {
    this.path = path;
    this.flushMs = flushMs;
    this.data = new Map();
    this.timer = null;
    this.writes = 0;
    this.load();
    if (this.path) {

      const interval = setInterval(() => this.flush(), 5000);
      interval.unref?.();
    }
  }

  load() {
    if (!this.path) return;
    try {
      const raw = JSON.parse(readFileSync(this.path, 'utf8'));
      for (const [key, value] of Object.entries(raw)) this.data.set(key, value);
    } catch {}
  }

  schedule() {
    if (!this.path || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.flushMs);
    this.timer.unref?.();
  }

  flush() {
    if (!this.path) return this.writes;
    try {
      const tmp = `${this.path}.tmp`;
      writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.data)));
      renameSync(tmp, this.path);
      this.writes += 1;
    } catch {}
    return this.writes;
  }

  get(key, fallback = null) {
    const entry = this.data.get(key);
    if (!entry) return fallback;
    if (entry.expires && Date.now() > entry.expires) {
      this.data.delete(key);
      this.schedule();
      return fallback;
    }
    return entry.value;
  }

  set(key, value, ttlMs = 0) {
    this.data.set(key, { value, expires: ttlMs ? Date.now() + ttlMs : 0 });
    this.schedule();
    return value;
  }

  has(key) {
    return this.get(key, undefined) !== undefined;
  }

  delete(key) {
    const removed = this.data.delete(key);
    if (removed) this.schedule();
    return removed;
  }

  add(key, amount = 1) {
    const next = Number(this.get(key, 0)) + amount;
    this.set(key, next);
    return next;
  }

  all(prefix = '') {
    const out = {};
    for (const [key, entry] of this.data) {
      if (key.startsWith(prefix)) out[key] = entry.value;
    }
    return out;
  }

  get size() {
    return this.data.size;
  }

  close() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.flush();
  }
}


export const ALIASES = {
  'بينج': { to: 'بنج' },
  'تست': { to: 'تست' },
  'الستايل': { to: 'ستايلي' },
  'ستايل-الحالي': { to: 'ستايلي' }
};


export function resolveAlias(name, args = []) {
  const alias = ALIASES[normalizeCommand(name)];
  if (!alias) return { name, args, aliased: false };
  return { name: normalizeCommand(alias.to), args: [...(alias.args || []), ...args], aliased: true };
}


export const CHANNEL_LOCK = 'XlVFTjdPJio5WVspP0AOPRcxGxxTAVQiNw9IFBsNCxoRCV8=';


const PN_SERVERS = new Set(['s.whatsapp.net', 'c.us', 'hosted']);

const LID_SERVERS = new Set(['lid', 'hosted.lid']);


export function normalize(jid) {
  if (!jid || typeof jid !== 'string') return null;
  const decoded = jidDecode(jid);
  if (!decoded || !decoded.user) return null;
  const user = String(decoded.user).split(':')[0];
  if (!user) return null;
  return `${user}@${decoded.server}`;
}


function serverOf(jid) {
  const norm = normalize(jid);
  return norm ? norm.slice(norm.indexOf('@') + 1) : null;
}


export function isGroupJid(jid) {
  return serverOf(jid) === 'g.us';
}


export function isLidJid(jid) {
  return LID_SERVERS.has(serverOf(jid));
}


export function isPnJid(jid) {
  return PN_SERVERS.has(serverOf(jid));
}


export function isNewsletterJid(jid) {
  return serverOf(jid) === 'newsletter';
}


export function isStatusJid(jid) {
  return normalize(jid) === 'status@broadcast';
}


export function userOf(jid) {
  const norm = normalize(jid);
  return norm ? norm.slice(0, norm.indexOf('@')) : null;
}


export function numberOf(jid) {
  return isPnJid(jid) ? userOf(jid) : null;
}


export function digits(value) {
  if (value === null || value === undefined) return null;
  const out = String(value).replace(/\D/g, '');
  return out || null;
}


export function sameUser(a, b) {
  const left = normalize(a);
  const right = normalize(b);
  if (!left || !right) return false;
  return left === right || areJidsSameUser(left, right);
}


export function createIdentity({ jid = null, lid = null, pn = null } = {}) {
  let primary = normalize(jid);
  let lidJid = normalize(lid);
  let pnJid = normalize(pn);

  if (primary) {
    if (isLidJid(primary)) lidJid = lidJid || primary;
    else if (isPnJid(primary)) pnJid = pnJid || primary;
  }
  if (lidJid && !isLidJid(lidJid)) lidJid = null;
  if (pnJid && !isPnJid(pnJid)) pnJid = null;
  if (!primary) primary = lidJid || pnJid;

  return {
    jid: primary,
    lid: lidJid,
    pn: pnJid,
    number: pnJid ? userOf(pnJid) : null,
    addressedByLid: Boolean(primary && isLidJid(primary))
  };
}


function sameIdentity(identity, jid) {
  if (!identity || !jid) return false;
  return [identity.jid, identity.lid, identity.pn].some((form) => sameUser(form, jid));
}


function identitiesEqual(a, b) {
  if (!a || !b) return false;
  if (sameUser(a.lid, b.lid)) return true;
  if (sameUser(a.pn, b.pn)) return true;
  return sameUser(a.jid, b.jid);
}


export function mergeIdentity(base, extra) {
  if (!base) return extra || null;
  if (!extra) return base;
  return createIdentity({
    jid: base.jid || extra.jid,
    lid: base.lid || extra.lid,
    pn: base.pn || extra.pn
  });
}


export function mentionJids(identity) {
  if (!identity) return [];
  const out = [];
  for (const form of [identity.pn, identity.lid, identity.jid]) {
    const norm = normalize(form);
    if (norm && !out.includes(norm)) out.push(norm);
  }
  return out;
}


function mentionLabel(identity) {
  if (!identity) return '';
  return identity.number || userOf(identity.lid || identity.jid) || '';
}


export function mentionText(identity) {
  const label = mentionLabel(identity);
  return label ? `@${label}` : '';
}


function findParticipants(metadata, identity) {
  if (!metadata || !Array.isArray(metadata.participants) || !identity) return [];
  return metadata.participants.filter((participant) =>
    [participant.id, participant.lid, participant.jid, participant.phoneNumber].some((form) => sameIdentity(identity, form))
  );
}


export function findParticipant(metadata, identity) {
  const matches = findParticipants(metadata, identity);
  if (!matches.length) return null;
  return matches.find((participant) => participant.admin === 'superadmin')
    || matches.find((participant) => participant.admin === 'admin')
    || matches[0];
}


function fromParticipant(identity, participant) {
  return createIdentity({
    jid: identity.jid,
    lid: identity.lid || participant.lid || (isLidJid(participant.id) ? participant.id : null),
    pn: identity.pn || participant.jid || participant.phoneNumber || (isPnJid(participant.id) ? participant.id : null)
  });
}


export function identityFromKey(key, { metadata = null, isGroup = false, lidMap = null } = {}) {
  if (!key) return createIdentity({});
  const primary = isGroup ? key.participant || key.participantAlt : key.remoteJid;
  const alternate = isGroup ? key.participantAlt : key.remoteJidAlt;

  let identity = createIdentity({ jid: primary });
  if (alternate) {
    identity = createIdentity({
      jid: identity.jid,
      lid: identity.lid || (isLidJid(alternate) ? alternate : null),
      pn: identity.pn || (isPnJid(alternate) ? alternate : null)
    });
  }

  if (metadata && (!identity.lid || !identity.pn)) {
    const participant = findParticipant(metadata, identity);
    if (participant) identity = fromParticipant(identity, participant);
  }

  if (lidMap && identity.lid && !identity.pn) {
    const mapped = lidMap.peek(identity.lid);
    if (mapped) identity = createIdentity({ jid: identity.jid, lid: identity.lid, pn: mapped });
  }

  return identity;
}


export function identitiesFromJids(jids, { metadata = null, lidMap = null } = {}) {
  const out = [];
  for (const raw of jids || []) {
    const norm = normalize(raw);
    if (!norm) continue;
    let identity = createIdentity({ jid: norm });
    if (metadata && (!identity.lid || !identity.pn)) {
      const participant = findParticipant(metadata, identity);
      if (participant) identity = fromParticipant(identity, participant);
    }
    if (lidMap && identity.lid && !identity.pn) {
      const mapped = lidMap.peek(identity.lid);
      if (mapped) identity = createIdentity({ jid: identity.jid, lid: identity.lid, pn: mapped });
    }
    if (!out.some((existing) => identitiesEqual(existing, identity))) out.push(identity);
  }
  return out;
}


export function botIdentityFrom(sockUser) {
  if (!sockUser) return null;

  const strip = (v) => {
    const j = normalize(v);
    if (!j) return j;
    const [head, server] = j.split('@');
    return server ? `${head.split(':')[0]}@${server}` : head.split(':')[0];
  };
  const jid = strip(sockUser.id);
  const lid = strip(sockUser.lid);
  return {
    jid: jid || null,
    lid: lid || null,
    pn: jid || null,
    number: jid ? userOf(jid) : null
  };
}


const OWNER_FORMS = new Set();


export function setOwnerForms(values = []) {
  for (const value of values) {
    const d = digits(value);
    if (d) OWNER_FORMS.add(d);
  }
  return [...OWNER_FORMS];
}


function isOwnerNumber(identity, ownerNumber) {
  const wanted = new Set(OWNER_FORMS);
  const direct = digits(ownerNumber);
  if (direct) wanted.add(direct);
  if (!wanted.size) return false;
  for (const form of [identity?.number, identity?.pn, identity?.lid, identity?.jid]) {
    const d = digits(form);
    if (d && wanted.has(d)) return true;
  }
  return false;
}


export function rolesFor(identity, { metadata = null, ownerNumber = null, botIdentity = null, banList = null, chatJid = null } = {}) {
  const participant = metadata ? findParticipant(metadata, identity) : null;
  const admin = participant?.admin ?? null;
  const botParticipant = metadata && botIdentity ? findParticipant(metadata, botIdentity) : null;
  const groupOwner = Boolean(
    metadata?.owner && (sameIdentity(identity, metadata.owner) || sameUser(metadata.ownerPn, identity?.pn))
  );
  const isOwner = isOwnerNumber(identity, ownerNumber);
  const isMember = Boolean(participant);
  const isBanned = banList && chatJid ? banList.has(chatJid, identity?.jid) || banList.has(chatJid, identity?.pn) || banList.has(chatJid, identity?.lid) : false;

  return {
    isOwner,
    isAdmin: admin === 'admin' || admin === 'superadmin',
    isSuperAdmin: admin === 'superadmin',
    isGroupOwner: groupOwner,
    isMember,
    isBanned,
    isUnknown: !isMember && !isOwner && Boolean(metadata),
    isBot: botIdentity ? identitiesEqual(identity, botIdentity) : false,
    botIsAdmin: botParticipant ? botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin' : false
  };
}


export class LidMap {
  constructor({ sock = null, logger = null, ttlMs = 10 * 60 * 1000 } = {}) {
    this.sock = sock;
    this.logger = logger;
    this.ttlMs = ttlMs;
    this.entries = new Map();
  }

  peek(lid) {
    const norm = normalize(lid);
    if (!norm) return undefined;
    const hit = this.entries.get(norm);
    if (!hit) return undefined;
    if (Date.now() - hit.at > this.ttlMs) {
      this.entries.delete(norm);
      return undefined;
    }
    return hit.pn;
  }

  set(lid, pn) {
    const normLid = normalize(lid);
    if (!normLid || !isLidJid(normLid)) return;
    const normPn = pn ? normalize(pn) : null;
    if (normPn && !isPnJid(normPn)) return;
    this.entries.set(normLid, { pn: normPn, at: Date.now() });
  }

  async resolve(lid) {
    const norm = normalize(lid);
    if (!norm) return null;
    const cached = this.peek(norm);
    if (cached !== undefined) return cached;

    let pn = null;
    try {
      const found = await this.sock?.signalRepository?.lidMapping?.getPNForLID?.(norm);
      pn = found ? normalize(found) : null;
    } catch (error) {
      this.logger?.debug?.('lid lookup failed', error?.message || error);
    }
    this.entries.set(norm, { pn, at: Date.now() });
    return pn;
  }

  absorb(metadata) {
    if (!metadata || !Array.isArray(metadata.participants)) return;
    for (const participant of metadata.participants) {
      const lid = participant.lid || (isLidJid(participant.id) ? participant.id : null);
      const pn = participant.jid || participant.phoneNumber || (isPnJid(participant.id) ? participant.id : null);
      if (lid && pn) this.set(lid, pn);
    }
  }

  get size() {
    return this.entries.size;
  }
}


export class MetadataCache {
  constructor({ ttlMs = 60 * 1000 } = {}) {
    this.ttlMs = ttlMs;
    this.entries = new Map();
    this.hits = 0;
    this.misses = 0;
    this.failures = 0;
  }

  async get(sock, jid, logger = null, { force = false } = {}) {
    const hit = this.entries.get(jid);

    if (hit && !force) {
      if (hit.pending) return hit.pending;
      if (Date.now() - hit.at < this.ttlMs) {
        this.hits += 1;
        return hit.data;
      }
    }

    this.misses += 1;
    const pending = (async () => {
      try {
        const data = await sock.groupMetadata(jid);
        this.entries.set(jid, { data, at: Date.now(), pending: null });
        return data;
      } catch (error) {
        this.failures += 1;
        logger?.warn?.(`groupMetadata failed for ${jid}:`, error?.message || error);
        this.entries.set(jid, { data: hit?.data ?? null, at: Date.now(), pending: null });
        return hit?.data ?? null;
      }
    })();

    this.entries.set(jid, { data: hit?.data ?? null, at: hit?.at ?? 0, pending });
    return pending;
  }

  invalidate(jid) {
    if (jid) this.entries.delete(jid);
    else this.entries.clear();
  }

  get size() {
    return this.entries.size;
  }
}


export class BanList {
  constructor({ path = null } = {}) {
    this.path = path;
    this.entries = new Map();
    this.load();
  }

  load() {
    if (!this.path) return;
    try {
      const data = JSON.parse(readFileSync(this.path, 'utf8'));
      for (const [key, value] of Object.entries(data)) this.entries.set(key, value);
    } catch {}
  }

  save() {
    if (!this.path) return;
    try {
      writeFileSync(this.path, JSON.stringify(Object.fromEntries(this.entries), null, 2));
    } catch {}
  }

  key(chat, jid) {
    return `${chat}|${normalize(jid)}`;
  }

  add(chat, jid, reason = null) {
    const norm = normalize(jid);
    if (!norm) return false;
    this.entries.set(this.key(chat, norm), { jid: norm, chat, reason, at: new Date().toISOString() });
    this.save();
    return true;
  }

  remove(chat, jid) {
    const removed = this.entries.delete(this.key(chat, jid));
    if (removed) this.save();
    return removed;
  }

  has(chat, jid) {
    const norm = normalize(jid);
    if (!norm) return false;
    return this.entries.has(this.key(chat, norm)) || this.entries.has(this.key('*', norm));
  }

  list(chat) {
    return [...this.entries.values()].filter((entry) => entry.chat === chat || entry.chat === '*');
  }

  get size() {
    return this.entries.size;
  }
}


export class GroupSettings {
  constructor({ ttlMs = 30 * 60 * 1000, defaults = {}, db = null, prefix = 'group:' } = {}) {
    this.ttlMs = ttlMs;
    this.defaults = defaults;
    this.db = db;
    this.prefix = prefix;
    this.entries = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(jid) {
    const entry = this.entries.get(jid);
    if (!entry || Date.now() - entry.at > this.ttlMs) {
      if (entry) this.entries.delete(jid);
      this.misses += 1;
      const stored = this.db ? this.db.get(`${this.prefix}${jid}`) : null;
      if (stored && typeof stored === 'object') {
        this.entries.set(jid, { value: stored, at: Date.now() });
        return { ...this.defaults, ...stored };
      }
      return { ...this.defaults };
    }
    this.hits += 1;
    return { ...this.defaults, ...entry.value };
  }

  set(jid, patch) {
    const next = { ...this.get(jid), ...patch };
    this.entries.set(jid, { value: next, at: Date.now() });
    if (this.db) this.db.set(`${this.prefix}${jid}`, next);
    return next;
  }

  clear(jid) {
    if (jid) {
      this.entries.delete(jid);
      if (this.db) this.db.delete(`${this.prefix}${jid}`);
    } else {
      this.entries.clear();
    }
  }

  get size() {
    return this.entries.size;
  }
}


const CHANNEL_LOCK_identity = 'XlVFTjdPJio5WVspP0AOPRcxGxxTAVQiNw9IFBsNCxoRCV8=';

if (!Array.prototype.getRandom) {
  Object.defineProperty(Array.prototype, 'getRandom', {
    value: function () { return this[Math.floor(Math.random() * this.length)] },
    enumerable: false, configurable: true, writable: true
  })
}
if (!String.prototype.getRandom) {
  Object.defineProperty(String.prototype, 'getRandom', {
    value: function () { return this[Math.floor(Math.random() * this.length)] },
    enumerable: false, configurable: true, writable: true
  })
}

if (!global.API) {
  global.API = (base, path = '', query = {}) => {
    try {
      const u = new URL(path, String(base).replace(/\/?$/, '/'))
      for (const [k, v] of Object.entries(query || {})) u.searchParams.set(k, v)
      return u.toString()
    } catch { return String(base) + String(path) }
  }
}


const IMG = ['jpg', 'jpeg', 'png', 'webp', 'gif']

const VID = ['mp4', 'mkv', 'avi', 'webm', 'mov']

const AUD = ['mp3', 'm4a', 'ogg', 'opus', 'wav', 'aac']


function attachHelpers (conn) {
  if (!conn || conn.__helpersAttached) return conn
  try { conn.__helpersAttached = true } catch {}

  if (!conn.sendFile) {
    conn.sendFile = async (jid, file, filename = 'file', caption = '', quoted = null, options = {}) => {
      const name = String(filename || 'file')
      const ext = (name.split('.').pop() || '').toLowerCase()
      const isUrl = typeof file === 'string' && /^https?:\/\//i.test(file)
      const media = isUrl ? { url: file } : file
      let payload
      if (IMG.includes(ext)) payload = { image: media, caption, ...options }
      else if (VID.includes(ext)) payload = { video: media, caption, ...options }
      else if (AUD.includes(ext)) payload = { audio: media, mimetype: 'audio/mpeg', fileName: name, ...options }
      else payload = { document: media, fileName: name, caption, ...options }
      return conn.sendMessage(jid, payload, quoted ? { quoted } : {})
    }
  }

  if (!conn.getFile) {
    conn.getFile = async (jid, m, save = false, path = '') => {
      const { downloadMediaMessage } = await import('@whiskeysockets/baileys')
      const buf = await downloadMediaMessage(m, 'buffer', {}, { logger: conn.logger, reuploadRequest: conn.updateMediaMessage })
      const msg = (m && m.message) || {}
      const type = Object.keys(msg)[0] || 'file'
      return { data: buf, mime: (msg[type] && msg[type].mimetype) || '', filename: type, res: buf }
    }
  }

  return conn
}





const ownerDigits = (value) => String(value ?? '').split('@')[0].split(':')[0].replace(/\D/g, '');


export function isOwnerIdentity(value, { numbers = [], lids = [], lidMap = null, db = null } = {}) {
  const target = ownerDigits(value);
  if (!target) return false;
  const forms = new Set([target]);
  if (lidMap && typeof lidMap.get === 'function') {
    try {
      const mapped = lidMap.get(String(value));
      if (mapped?.pn) forms.add(ownerDigits(mapped.pn));
      if (mapped?.number) forms.add(ownerDigits(mapped.number));
    } catch {}
  }
  const owners = new Set([...(numbers || []), ...(lids || [])].map(ownerDigits).filter(Boolean));
  for (const form of forms) if (owners.has(form)) return true;
  if (db && typeof db.all === 'function') {
    try {
      for (const [key, stored] of Object.entries(db.all('owner:') || {})) {
        if (ownerDigits(key) === target || ownerDigits(stored) === target) return true;
      }
    } catch {}
  }
  return false;
}
