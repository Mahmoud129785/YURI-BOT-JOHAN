import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import makeWASocket, { useMultiFileAuthState, makeCacheableSignalKeyStore, Browsers } from '@whiskeysockets/baileys';
import { TELEGRAM, BOT_NAME } from '../settings.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(HERE, 'data');
const STATE_FILE = join(DATA_DIR, 'state.json');
const PHOTO_CACHE = join(DATA_DIR, 'photo.json');
const SESSIONS_DIR = join(HERE, '..', 'sessions');
const API = 'https://api.telegram.org';
const PHOTO_URL = String(TELEGRAM?.photo || '').trim() || 'https://pomf2.lain.la/f/r938anqj.jpg';

const CODE_TTL_MS = 10 * 60 * 1000;
const LINK_WAIT_MS = 3 * 60 * 1000;
const THROTTLE_MS = 15 * 60 * 1000;
const USER_COOLDOWN_MS = 30 * 1000;
const MEMBERSHIP_TTL_MS = 10 * 60 * 1000;

const LEVELS = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 };

function createLogger({ name = 'yuri-tg', level = 'info' } = {}) {
  const make = (tag) => {
    const write = (kind, args) => {
      if ((LEVELS[kind] ?? 3) > (LEVELS[level] ?? 3)) return;
      console.log(new Date().toISOString().slice(11, 23), kind.toUpperCase().padEnd(5), `[${tag}]`, ...args);
    };
    return {
      level,
      info: (...args) => write('info', args),
      warn: (...args) => write('warn', args),
      error: (...args) => write('error', args),
      debug: (...args) => write('debug', args),
      trace: () => {},
      child: (sub) => make(`${tag}:${sub}`)
    };
  };
  return make(name);
}

class TelegramError extends Error {
  constructor(description, code, retryAfter) {
    super(description);
    this.name = 'TelegramError';
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

class Telegram {
  constructor(token, { logger = console } = {}) {
    this.token = token;
    this.logger = logger;
    this.offset = 0;
  }

  async call(method, params = {}, { timeoutMs = 45000 } = {}) {
    const res = await fetch(`${API}/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(timeoutMs)
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok) {
      throw new TelegramError(
        String(data?.description || `HTTP ${res.status}`),
        Number(data?.error_code || res.status),
        data?.parameters?.retry_after
      );
    }
    return data.result;
  }

  getMe({ timeoutMs = 45000 } = {}) {
    return this.call('getMe', {}, { timeoutMs });
  }

  deleteWebhook() {
    return this.call('deleteWebhook', { drop_pending_updates: false });
  }

  setMyCommands(commands) {
    return this.call('setMyCommands', { commands });
  }

  getUpdates({ timeout = 25 } = {}) {
    return this.call(
      'getUpdates',
      { offset: this.offset, timeout, allowed_updates: ['message'] },
      { timeoutMs: timeout * 1000 + 15000 }
    );
  }

  sendMessage(chatId, html, { replyTo = null, silent = false, keyboard = null } = {}) {
    return this.call('sendMessage', {
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      disable_notification: silent,
      ...(keyboard ? { reply_markup: keyboard } : {}),
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {})
    });
  }

  editMessage(chatId, messageId, html) {
    return this.call('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: html,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true }
    });
  }

  deleteMessage(chatId, messageId) {
    return this.call('deleteMessage', { chat_id: chatId, message_id: messageId });
  }

  chatAction(chatId, action = 'typing') {
    return this.call('sendChatAction', { chat_id: chatId, action }).catch(() => null);
  }

  async sendPhoto(chatId, { fileId = '', path = '', url = '', caption = '' } = {}) {
    const base = { chat_id: chatId, parse_mode: 'HTML', caption };
    if (fileId) return this.call('sendPhoto', { ...base, photo: fileId });
    if (url) return this.call('sendPhoto', { ...base, photo: url });
    const bytes = await readFile(path);
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
    form.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'welcome.jpg');
    const res = await fetch(`${API}/bot${this.token}/sendPhoto`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(45000)
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok) throw new TelegramError(String(data?.description || `HTTP ${res.status}`), data?.error_code);
    return data.result;
  }

  async sendSticker(chatId, { fileId = '', path = '' } = {}) {
    if (fileId) return this.call('sendSticker', { chat_id: chatId, sticker: fileId });
    const bytes = await readFile(path);
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('sticker', new Blob([bytes], { type: 'image/webp' }), 'sticker.webp');
    const res = await fetch(`${API}/bot${this.token}/sendSticker`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(45000)
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok) throw new TelegramError(String(data?.description || `HTTP ${res.status}`), data?.error_code);
    return data.result;
  }
}

const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC = /[\u06F0-\u06F9]/g;
const FULLWIDTH = /[\uFF10-\uFF19]/g;
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00A0]/g;

function toLatinDigits(input) {
  return String(input ?? '')
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(FULLWIDTH, (d) => String(d.charCodeAt(0) - 0xff10));
}

function mask(digits) {
  const value = String(digits || '');
  if (value.length <= 6) return value;
  return `${value.slice(0, 3)}${'•'.repeat(Math.max(1, value.length - 6))}${value.slice(-3)}`;
}

function pretty(digits) {
  return `+${mask(String(digits || ''))}`;
}

function normalizeNumber(raw, { defaultCountry = '20' } = {}) {
  const cleaned = toLatinDigits(String(raw ?? '')).replace(INVISIBLE, ' ').trim();
  if (!cleaned) return { ok: false, reason: 'empty' };

  const hadPlus = /^\+/.test(cleaned);
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) return { ok: false, reason: 'no-digits' };

  if (digits.startsWith('00')) digits = digits.replace(/^0+/, '');

  if (digits.startsWith('0')) {
    digits = defaultCountry + digits.replace(/^0+/, '');
  } else if (digits.startsWith(defaultCountry) && digits[defaultCountry.length] === '0') {
    digits = defaultCountry + digits.slice(defaultCountry.length).replace(/^0+/, '');
  } else if (!hadPlus && digits.length === 10 && digits.startsWith('1')) {
    digits = defaultCountry + digits;
  }

  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');

  const min = hadPlus ? 9 : 10;
  if (!/^\d+$/.test(digits) || digits.length < min || digits.length > 15) {
    return { ok: false, reason: 'length', digits };
  }

  return { ok: true, digits, e164: `+${digits}`, pretty: pretty(digits) };
}

let state = { users: {} };

function loadState() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    state = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
    if (!state || typeof state !== 'object' || !state.users) state = { users: {} };
  } catch {
    state = { users: {} };
  }
  return state;
}

function flush() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${STATE_FILE}.tmp`;
    writeFileSync(tmp, JSON.stringify(state, null, 2));
    renameSync(tmp, STATE_FILE);
  } catch {}
}

const getUser = (tgId) => state.users[String(tgId)] || null;

function findChatByNumber(number) {
  const target = String(number || '');
  for (const [chatId, value] of Object.entries(state.users)) {
    if (String(value?.number || '') === target) return chatId;
  }
  return null;
}

function rememberUser(tgId, patch) {
  const key = String(tgId);
  state.users[key] = { ...(state.users[key] || {}), ...patch, updatedAt: new Date().toISOString() };
  flush();
  return state.users[key];
}

let cfg = { botName: 'بوت يوري', channel: '', developer: '' };

function configure(next = {}) {
  cfg = { ...cfg, ...next };
}

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const block = (...lines) => `<blockquote>${lines.filter((line) => line !== '').join('\n')}</blockquote>`;

const STEPS = [
  'الخطـوات',
  '١ · افتح واتساب',
  '٢ · الأجهزة المرتبطة',
  '٣ · ربط جهاز',
  '٤ · ربط برقم الهاتف',
  '٥ · اكتب الكود'
];

const footer = () => (cfg.developer ? block(cfg.developer) : '');

const EXAMPLE = '\u200e+201000000000';
const numberChip = () => `<code>${EXAMPLE}</code>`;

const joinLines = (...parts) => parts.filter(Boolean).join('\n');

const ui = {
  welcome: () => joinLines(block('ابـعـت رقمـك', numberChip()), '', block(...STEPS), '', footer()),
  codeCard: ({ code }) => block('كـود الربـط', `<code>${esc(code)}</code>`),
  linkedCard: ({ pretty: shown }) =>
    joinLines(block('تـم الربـط', esc(shown)), '', block('جـرب <code>.اوامر</code> في أي جروب أو في الخاص')),
  alreadyCard: ({ pretty: shown }) =>
    joinLines(block('الرقم متنصب خلاص', esc(shown)), '', block('لو عايز تنصبه من جديد، ابعت الرقم تاني')),
  badNumber: ({ raw, hint }) =>
    joinLines(block('الرقم مش مكتمل', esc(String(raw).slice(0, 40)), hint ? esc(hint) : ''), '', block('ابعت الرقم بالصيغة الدولية', numberChip())),
  throttled: ({ minutes }) => {
    const value = Number(minutes) || 1;
    const label = value === 1 ? 'دقيقة' : value === 2 ? 'دقيقتين' : value <= 10 ? `${value} دقايق` : `${value} دقيقة`;
    return block('واتساب رفض دلوقتي', `جرب بعد ${esc(label)}`);
  },
  failed: ({ reason }) => block('مقدرتش أطلّع الكود', esc(reason)),
  busy: () => block('في عملية تنصيب شغالة', 'استنى الكود اللي وصلك يخلص'),
  needNumber: () => block('ابـعـت رقمـك', numberChip()),
  linkTimeout: () => block('الكود خلص من غير ربط', 'ابعت رقمك تاني وأنا أطلّعلك كود جديد'),
  statusCard: ({ pretty: shown, since, online }) =>
    block('حالة التنصيب', esc(shown), online ? 'شغال' : 'مش متصل دلوقتي', esc(since)),
  loggedOutCard: ({ pretty: shown }) =>
    block('الجهاز اتشال من واتساب', esc(shown), 'لو انت اللي شلته، ابعت رقمك تاني وأنا أطلّعلك كود جديد'),
  reconnectCard: ({ pretty: shown }) =>
    block('الربط اتقطع قبل ما يخلص', esc(shown), 'ابعت رقمك تاني وأنا أطلّعلك كود جديد'),
  joinCard: () =>
    joinLines(block('الاشتراك مطلوب', 'اشترك في القناة الأول، وبعدين ابعت رقمك'), '', cfg.channel ? block(cfg.channel) : ''),
  helpCard: () =>
    joinLines(block('بوت يوري', '/start — تنصيب رقم جديد', '/status — حالة رقمك'), '', cfg.channel ? block(cfg.channel) : '')
};

async function runPairWorker(target, sessionsDir) {
  const say = (payload) => process.stdout.write(`${JSON.stringify(payload)}\n`);
  if (!target || !sessionsDir) {
    say({ type: 'error', message: 'missing arguments' });
    process.exit(1);
  }

  const dir = join(sessionsDir, target);
  const isThrottle = (error) => /rate|429|too many|overlimit|flood/i.test(String(error?.message || error || ''));
  const isRestart = (statusCode) => statusCode === 515 || statusCode === 428 || statusCode === 408;
  const SILENT = (() => {
    const logger = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return logger; } };
    return logger;
  })();

  let sock = null;
  let codeIssued = false;
  let linked = false;
  let closing = false;

  const credsComplete = async () => {
    const started = Date.now();
    while (Date.now() - started < 15000) {
      try {
        const creds = JSON.parse(readFileSync(join(dir, 'creds.json'), 'utf8'));
        if (creds?.account && creds?.me?.id) return true;
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
  };

  const hardClose = async () => {
    if (closing) return;
    closing = true;
    try { sock?.ev?.removeAllListeners?.('connection.update'); } catch {}
    try { sock?.ev?.removeAllListeners?.('creds.update'); } catch {}
    try { sock?.end?.(undefined); } catch {}
    try { sock?.ws?.close?.(); } catch {}
    setTimeout(() => {
      try { sock?.ws?.terminate?.(); } catch {}
      process.exit(0);
    }, 400);
  };

  const connect = async () => {
    mkdirSync(sessionsDir, { recursive: true });
    const { state: authState, saveCreds } = await useMultiFileAuthState(dir);
    sock = makeWASocket({
      auth: { creds: authState.creds, keys: makeCacheableSignalKeyStore(authState.keys, SILENT) },
      logger: SILENT,
      browser: Browsers.macOS('Safari'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      printQRInTerminal: false
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      if (closing) return;
      const status = update.connection || (update.qr ? 'qr' : 'update');

      if (update.qr && !codeIssued) {
        try {
          const code = String((await sock.requestPairingCode(target)) || '');
          codeIssued = true;
          say({ type: 'code', code });
          setTimeout(() => {
            if (linked || closing) return;
            say({ type: 'timeout' });
            hardClose();
          }, LINK_WAIT_MS);
        } catch (error) {
          if (isThrottle(error)) say({ type: 'throttle', message: String(error?.message || error).slice(0, 120) });
          else say({ type: 'error', message: String(error?.message || error).slice(0, 160) });
          hardClose();
        }
        return;
      }

      if (status === 'open') {
        linked = true;
        say({ type: 'linked', user: sock.user?.id || '' });
        await credsComplete();
        await hardClose();
        return;
      }

      if (status === 'close') {
        const statusCode = update.lastDisconnect?.error?.output?.statusCode;
        if (linked) return;
        if (sock.authState.creds.registered || isRestart(statusCode)) {
          setTimeout(() => {
            connect().catch((error) => {
              say({ type: 'error', message: String(error?.message || error) });
              hardClose();
            });
          }, 1200);
          return;
        }
        say({ type: 'error', message: 'الاتصال اتقفل قبل الربط' });
        hardClose();
      }
    });
  };

  setTimeout(() => {
    if (!codeIssued) {
      say({ type: 'error', message: 'مفيش رد من واتساب' });
      hardClose();
    }
  }, 30000);

  setTimeout(() => hardClose(), CODE_TTL_MS + LINK_WAIT_MS + 15000);

  connect().catch((error) => {
    say({ type: 'error', message: String(error?.message || error).slice(0, 160) });
    hardClose();
  });
}

function createPairing({ logger, onLinked, sessionsDir }) {
  const active = new Map();
  const throttle = new Map();
  const SELF = fileURLToPath(import.meta.url);

  function open(target, { notify = () => {} } = {}) {
    const live = active.get(target);
    if (live && !live.done) {
      if (live.code) return { promise: Promise.resolve(live.code), reused: true };
      return { promise: live.promise, reused: true };
    }

    const blockedUntil = throttle.get(target) || 0;
    if (blockedUntil > Date.now()) {
      const minutes = Math.max(1, Math.ceil((blockedUntil - Date.now()) / 60000));
      const error = new Error(`واتساب عامل حد لطلبات الكود للرقم ده. جرب تاني بعد ${minutes} دقيقة.`);
      error.throttled = minutes;
      return { promise: Promise.reject(error), reused: false };
    }

    const settle = {};
    const promise = new Promise((resolve, reject) => {
      settle.resolve = resolve;
      settle.reject = reject;
    });

    const entry = { code: '', done: false, linked: false, notify, promise, child: null };
    active.set(target, entry);

    const child = spawn(process.execPath, [SELF, '--pair-worker', target, sessionsDir], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NODE_ENV: 'production' }
    });
    entry.child = child;

    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        let message = null;
        try { message = JSON.parse(line); } catch { continue; }
        handle(message);
      }
    });
    child.stderr.on('data', (chunk) => logger.debug?.(`[pair-worker] ${String(chunk).trim().slice(0, 200)}`));

    function handle(message) {
      if (message.type === 'code') {
        entry.code = String(message.code || '');
        logger.info(`[pair] ${target} code issued (${entry.code.length})`);
        settle.resolve(entry.code);
        return;
      }
      if (message.type === 'linked') {
        entry.linked = true;
        logger.info(`[pair] ${target} linked ${message.user || ''}`);
        notify({ type: 'linked' });
        return;
      }
      if (message.type === 'timeout') {
        logger.warn(`[pair] ${target} link timeout`);
        notify({ type: 'timeout' });
        return;
      }
      if (message.type === 'throttle') {
        throttle.set(target, Date.now() + THROTTLE_MS);
        const error = new Error(message.message || 'واتساب رفض الطلب');
        error.throttled = Math.ceil(THROTTLE_MS / 60000);
        if (!entry.code) settle.reject(error);
        else notify({ type: 'throttle', minutes: error.throttled });
        return;
      }
      if (message.type === 'error') {
        logger.warn(`[pair] ${target} error: ${message.message}`);
        if (!entry.code) settle.reject(new Error(message.message || 'فشل الاقتران'));
        else notify({ type: 'failed', reason: message.message });
      }
    }

    child.on('exit', () => {
      entry.done = true;
      active.delete(target);
      if (entry.linked) {
        setTimeout(() => {
          try { onLinked?.(target); } catch (error) { logger.error(`[pair] onLinked failed ${error?.message || error}`); }
        }, 1500);
      } else if (!entry.code) {
        settle.reject(new Error('عملية الاقتران قفلت قبل ما تطلع كود'));
      }
    });

    setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
    }, CODE_TTL_MS + LINK_WAIT_MS + 40000);

    return { promise, reused: false, entry };
  }

  const isActive = (target) => {
    const entry = active.get(target);
    return Boolean(entry && !entry.done);
  };

  return { open, isActive, active };
}

function createBrain({ tg, pairing, installs, remember, lookup, welcomeCard, settings = {}, log = () => {} }) {
  const pending = new Map();
  const lastAsk = new Map();
  const membership = new Map();

  const isDeveloper = (chatId) => Boolean(settings.developerId) && String(chatId) === String(settings.developerId);

  const channelUsername = () => {
    const raw = String(settings.forceSub || '').trim();
    const match = raw.match(/(?:t\.me\/|@)([A-Za-z0-9_]{4,})/);
    return match ? `@${match[1]}` : '';
  };

  const channelUrl = () => {
    const username = channelUsername();
    return username ? `https://t.me/${username.slice(1)}` : '';
  };

  async function subscribed(chatId) {
    const username = channelUsername();
    if (!username || isDeveloper(chatId)) return true;

    const cached = membership.get(chatId);
    if (cached && Date.now() - cached.at < MEMBERSHIP_TTL_MS) return cached.ok;

    try {
      const member = await tg.call('getChatMember', { chat_id: username, user_id: Number(chatId) });
      const status = String(member?.status || '');
      const ok = status !== 'left' && status !== 'kicked';
      membership.set(chatId, { ok, at: Date.now() });
      return ok;
    } catch (error) {
      log(`force-sub check skipped: ${error?.message || error}`);
      membership.set(chatId, { ok: true, at: Date.now() });
      return true;
    }
  }

  function friendlyError(error) {
    const text = String(error?.message || error || '');
    if (error?.throttled) return { kind: 'throttle', minutes: error.throttled };
    if (/invalid|not a whatsapp|unregistered|no such|bad request/i.test(text)) {
      return { kind: 'invalid', reason: 'واتساب مش عارف الرقم ده — اتأكد إنه رقم واتساب فعلي واكتبه بالصيغة الدولية.' };
    }
    return { kind: 'failed', reason: text.slice(0, 120) || 'حصل خطأ غير معروف' };
  }

  async function handleNumber(chatId, raw) {
    const parsed = normalizeNumber(raw);
    if (!parsed.ok) {
      const hint = parsed.reason === 'length' && parsed.digits ? `عدد الأرقام اللي وصلني: ${parsed.digits.length}` : '';
      await tg.sendMessage(chatId, ui.badNumber({ raw: String(raw).slice(0, 40), hint }));
      return;
    }

    const { digits } = parsed;
    const shown = pretty(digits);

    if (installs.isRunning(digits)) {
      await tg.sendMessage(chatId, ui.alreadyCard({ pretty: shown }));
      return;
    }

    const notify = async (event) => {
      try {
        if (event.type === 'linked') {
          await tg.sendMessage(chatId, ui.linkedCard({ pretty: shown }));
          remember(chatId, { number: digits, installedAt: new Date().toISOString() });
        } else if (event.type === 'timeout') {
          await tg.sendMessage(chatId, ui.linkTimeout());
        } else if (event.type === 'throttle') {
          await tg.sendMessage(chatId, ui.throttled({ minutes: event.minutes || 15 }));
        } else if (event.type === 'failed') {
          await tg.sendMessage(chatId, ui.failed({ reason: event.reason || 'الاتصال اتقفل قبل الربط' }));
        }
      } catch (error) {
        log('notify failed:', error?.message || error);
      }
    };

    await tg.chatAction(chatId);
    const result = pairing.open(digits, { notify });

    try {
      const code = await result.promise;
      const text = String(code);
      const display = text.length === 8 ? `${text.slice(0, 4)}-${text.slice(4)}` : text;
      const card = ui.codeCard({ code: display });
      const keyboard = { inline_keyboard: [[{ text: 'نسخ الكود', copy_text: { text: display } }]] };
      try {
        await tg.sendMessage(chatId, card, { keyboard });
      } catch (error) {
        if (/reply markup|inline keyboard|button|copy_text/i.test(String(error?.message || error))) {
          log(`copy button rejected, sending without it: ${error?.message || error}`);
          await tg.sendMessage(chatId, card);
        } else {
          throw error;
        }
      }
      remember(chatId, { number: digits, lastCodeAt: new Date().toISOString() });
      log(`[pair] ${digits} code sent (${result.reused ? 'reused' : 'new'})`);
    } catch (error) {
      const mapped = friendlyError(error);
      if (mapped.kind === 'throttle') await tg.sendMessage(chatId, ui.throttled({ minutes: mapped.minutes }));
      else await tg.sendMessage(chatId, ui.failed({ reason: mapped.reason }));
      log(`[pair] ${digits} failed: ${error?.message || error}`);
    }
  }

  async function handleMessage(message) {
    const chat = message.chat;
    const chatId = chat.id;

    if (chat.type !== 'private') {
      await tg.sendMessage(chatId, 'التنصيب بيتم في الخاص — ابعتلي هناك.').catch(() => null);
      return;
    }

    if (!(await subscribed(chatId))) {
      const url = channelUrl();
      const keyboard = url ? { inline_keyboard: [[{ text: 'القناة', url }]] } : null;
      await tg.sendMessage(chatId, ui.joinCard(), keyboard ? { keyboard } : {});
      return;
    }

    const text = String(message.text || '').trim();
    const contactPhone = message.contact?.phone_number || '';

    if (text.startsWith('/')) {
      const command = text.split(/[\s@]/)[0].toLowerCase();
      if (command === '/status') {
        const saved = lookup(chatId);
        if (!saved?.number) {
          await tg.sendMessage(chatId, ui.needNumber());
          return;
        }
        const online = installs.isRunning(saved.number);
        const since = saved.installedAt ? new Date(saved.installedAt).toLocaleDateString('ar-EG') : '—';
        await tg.sendMessage(chatId, ui.statusCard({ pretty: pretty(saved.number), since, online }));
        return;
      }
      if (command === '/help') {
        await tg.sendMessage(chatId, ui.helpCard());
        return;
      }
      if (welcomeCard) await welcomeCard(chatId);
      else await tg.sendMessage(chatId, ui.welcome());
      return;
    }

    if (contactPhone) {
      await handleNumber(chatId, contactPhone);
      return;
    }

    if (!text) {
      await tg.sendMessage(chatId, ui.needNumber());
      return;
    }

    if (pending.has(chatId)) {
      await tg.sendMessage(chatId, ui.busy());
      return;
    }

    const last = lastAsk.get(chatId) || 0;
    if (!isDeveloper(chatId) && Date.now() - last < USER_COOLDOWN_MS) {
      await tg.sendMessage(chatId, ui.busy());
      return;
    }
    lastAsk.set(chatId, Date.now());

    pending.set(chatId, Date.now());
    try {
      await handleNumber(chatId, text);
    } finally {
      pending.delete(chatId);
    }
  }

  return { handleMessage, handleNumber };
}

const fallbackLog = createLogger({ name: 'yuri-tg' });

function cachedPhotoId() {
  try { return JSON.parse(readFileSync(PHOTO_CACHE, 'utf8')).fileId || ''; } catch { return ''; }
}

function cachePhotoId(fileId) {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(PHOTO_CACHE, JSON.stringify({ fileId }));
  } catch {}
}

export async function startTelegram({ subs = null, logger = fallbackLog } = {}) {
  const token = String(TELEGRAM?.token || '').trim();
  if (!token) {
    console.log('[telegram] disabled — no token configured, running WhatsApp only');
    return null;
  }

  const tg = new Telegram(token, { logger });
  const PROBE_TIMEOUT_MS = Number(process.env.TELEGRAM_PROBE_MS || 8000);
  const PROBE_ATTEMPTS = 3;
  const RETRY_DELAY_MS = Number(process.env.TELEGRAM_RETRY_MS || 60000);

  async function probe() {
    let last;
    for (let attempt = 1; attempt <= PROBE_ATTEMPTS; attempt += 1) {
      try {
        return await tg.getMe({ timeoutMs: PROBE_TIMEOUT_MS });
      } catch (error) {
        last = error;
        if (attempt < PROBE_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, 1000 * (2 ** (attempt - 1))));
      }
    }
    fallbackLog.warn(`[telegram] unreachable at boot (${last?.message || last}), retrying in background`);
    return null;
  }

  let recoveryTimer = null;
  let recoveryTries = 0;

  function scheduleRecovery() {
    if (recoveryTimer) return;
    recoveryTimer = setTimeout(async () => {
      recoveryTimer = null;
      recoveryTries += 1;
      let online = null;
      try {
        online = await tg.getMe({ timeoutMs: PROBE_TIMEOUT_MS });
      } catch {
        online = null;
      }
      if (!online) {
        if (recoveryTries % 5 === 0) fallbackLog.warn(`[telegram] still unreachable after ${recoveryTries} tries, retrying`);
        scheduleRecovery();
        return;
      }
      try {
        await boot(online);
        fallbackLog.info('[telegram] recovered');
      } catch (error) {
        logger.error(`[telegram] late start failed: ${error?.message || error}`);
        scheduleRecovery();
      }
    }, RETRY_DELAY_MS);
    recoveryTimer.unref?.();
  }

  const me = await probe();
  if (!me) {
    scheduleRecovery();
    return null;
  }
  return boot(me);

  async function boot(me) {
  loadState();

  const developerId = String(TELEGRAM.developerId || '');
  let developerLabel = '';
  if (TELEGRAM.showDeveloper) {
    try {
      const chat = await tg.call('getChat', { chat_id: Number(developerId) });
      developerLabel = chat?.username ? `المطور @${chat.username}` : `المطور ${chat?.first_name || ''}`.trim();
    } catch (error) {
      logger.debug?.(`[telegram] developer lookup failed: ${error?.message || error}`);
    }
  }

  const channel = String(TELEGRAM.forceSub || '').trim();
  configure({
    botName: BOT_NAME,
    channel: channel ? `القناة ${channel}` : '',
    developer: developerLabel
  });

  const installs = {
    isRunning: (digits) => {
      try { return Boolean(subs?.isRunning?.(digits)); } catch { return false; }
    },
    start: async (digits) => {
      if (!subs) throw new Error('sub manager is not available');
      return subs.start(digits);
    }
  };

  async function notifyBroken(number, reason = 'incomplete') {
    const chatId = findChatByNumber(number);
    if (!chatId) return;
    const card = reason === 'logged-out'
      ? ui.loggedOutCard({ pretty: `+${number}` })
      : ui.reconnectCard({ pretty: `+${number}` });
    await tg.sendMessage(chatId, card).catch(() => null);
  }

  function watch(entry) {
    const sock = entry?.sock;
    if (!sock || sock.__yuriWatched) return entry;
    sock.__yuriWatched = true;
    sock.ev.on('connection.update', (update) => {
      if (update.connection !== 'close') return;
      const code = update.lastDisconnect?.error?.output?.statusCode;
      if (code === 401 || code === 403) {
        logger.warn(`[telegram] ${entry.number} device removed (${code})`);
        notifyBroken(entry.number, 'logged-out').catch(() => null);
      }
    });
    return entry;
  }

  async function startInstall(digits) {
    try {
      const entry = await installs.start(digits);
      watch(entry);
      logger.info(`[telegram] ${digits} session started`);
    } catch (error) {
      logger.error(`[telegram] ${digits} start failed: ${error?.message || error}`);
      await notifyBroken(digits).catch(() => null);
    }
  }

  async function sendWelcome(chatId) {
    const caption = ui.welcome();
    try {
      const fileId = cachedPhotoId();
      const sent = await tg.sendPhoto(chatId, fileId ? { fileId, caption } : { url: PHOTO_URL, caption });
      const fresh = sent?.photo?.[sent.photo.length - 1]?.file_id;
      if (!fileId && fresh) cachePhotoId(fresh);
    } catch (error) {
      logger.warn(`[telegram] photo failed: ${error?.message || error}`);
      await tg.sendMessage(chatId, caption);
    }
  }

  const pairing = createPairing({
    logger: logger.child('pair'),
    sessionsDir: SESSIONS_DIR,
    onLinked: (digits) => startInstall(digits)
  });

  const brain = createBrain({
    tg,
    pairing,
    installs,
    remember: rememberUser,
    lookup: getUser,
    welcomeCard: sendWelcome,
    settings: TELEGRAM,
    log: (...args) => logger.info(...args)
  });

  await tg.deleteWebhook().catch(() => null);
  fallbackLog.info(`[telegram] bot @${me.username} ready`);

  if (process.argv.includes('--check')) {
    return { tg, brain, me, stop: () => null };
  }

  let stopped = false;

  (async () => {
    let backoff = 1000;
    let conflicts = 0;
    let polls = 0;
    fallbackLog.info('[telegram] polling started');
    while (!stopped) {
      let updates = [];
      try {
        updates = await tg.getUpdates({ timeout: 25 });
        backoff = 1000;
        conflicts = 0;
        polls += 1;
        if (updates.length) logger.info(`[telegram] got ${updates.length} update(s)`);
        if (polls % 20 === 0) logger.info(`[telegram] poll alive (${polls} cycles)`);
      } catch (error) {
        if (error?.code === 409) {
          conflicts += 1;
          if (conflicts === 1 || conflicts % 10 === 0) {
            logger.warn(`[telegram] another process is polling this token, waiting for it to free up (${conflicts})`);
          }
          await new Promise((resolve) => setTimeout(resolve, 20000));
          continue;
        }
        logger.warn(`[telegram] getUpdates failed: ${error?.message || error}`);
        await new Promise((resolve) => setTimeout(resolve, backoff));
        backoff = Math.min(backoff * 2, 30000);
        continue;
      }
      for (const update of updates) {
        tg.offset = update.update_id + 1;
        if (!update.message) continue;
        brain.handleMessage(update.message).catch((error) => logger.error(`[telegram] handler failed: ${error?.message || error}`));
      }
    }
  })();

  return { tg, brain, me, stop: () => { stopped = true; } };
  }
}

const ARGS = process.argv.slice(2);
const IS_WORKER = ARGS[0] === '--pair-worker';
const IS_MAIN = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;

if (IS_WORKER) {
  runPairWorker(ARGS[1], ARGS[2]);
} else if (IS_MAIN) {
  startTelegram()
    .then((instance) => {
      if (!instance) process.exitCode = 1;
      else if (process.argv.includes('--check')) process.exit(0);
    })
    .catch((error) => {
      fallbackLog.error('startup failed:', error?.stack || error?.message || error);
      process.exitCode = 1;
    });
}
