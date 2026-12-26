import makeWASocket, { useMultiFileAuthState, makeCacheableSignalKeyStore, Browsers } from '@whiskeysockets/baileys';
import { header } from '../lib/kit.js';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const masked = (value) => String(value || '').replace(/\d(?=\d{3})/g, '•');
const ACTIVE = new Map();
const THROTTLE = new Map();
const CODE_WAIT_MS = 25000;
const LINK_WAIT_MS = 120000;
const KEEP_MS = 10 * 60 * 1000;
const THROTTLE_MS = 15 * 60 * 1000;
const SESSIONS_DIR = new URL('../sessions', import.meta.url).pathname;

const STEPS = [
  'افتح واتساب على الرقم.',
  'الأجهزة المرتبطة ← ربط جهاز.',
  'اختار «ربط برقم الهاتف».',
  'اكتب الكود اللي فوق.'
];

const debug = process.env.PAIR_DEBUG === '1' ? (...args) => console.log(...args) : () => {};

const SILENT = (() => {
  const logger = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return logger; } };
  return logger;
})();

function number(text) {
  const normalized = String(text || '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  let digits = normalized.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  while (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

const isThrottle = (error) => /rate|429|too many|overlimit|flood/i.test(String(error?.message || error || ''));
const isRestart = (statusCode) => statusCode === 515 || statusCode === 428 || statusCode === 408;

function openPairing(target, options = {}) {
  const live = ACTIVE.get(target);
  if (live && live.expiresAt > Date.now() && live.code) return { promise: Promise.resolve(live.code), reused: true, done: live.resolve ? Promise.resolve() : Promise.resolve() };
  const blockedUntil = THROTTLE.get(target) || 0;
  if (blockedUntil > Date.now()) {
    const minutes = Math.max(1, Math.ceil((blockedUntil - Date.now()) / 60000));
    return { promise: Promise.reject(new Error(`واتساب عامل حد لطلبات الكود للرقم ده. جرب تاني بعد ${minutes} دقيقة.`)), reused: false };
  }

  let settle = {};
  const promise = new Promise((resolve, reject) => { settle.resolve = resolve; settle.reject = reject; });
  const dir = options.dir || join(SESSIONS_DIR, target);
  const entry = { code: '', sock: null, dir, expiresAt: Date.now() + KEEP_MS, done: false };
  const linked = new Promise((resolve) => { entry.resolve = resolve; });
  ACTIVE.set(target, entry);

  const fail = (error) => {
    if (entry.done) return;
    entry.done = true;
    ACTIVE.delete(target);
    clearTimeout(entry.codeTimer);
    clearTimeout(entry.linkTimer);
    settle.reject(error);
  };

  const finish = async () => {
    if (entry.done) return;
    entry.done = true;
    ACTIVE.delete(target);
    clearTimeout(entry.codeTimer);
    clearTimeout(entry.linkTimer);
    entry.resolve?.();
  };

  const connect = async () => {
    const { state, saveCreds } = await useMultiFileAuthState(entry.dir);
    const sock = makeWASocket({
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, SILENT) },
      logger: SILENT,
      browser: Browsers.macOS('Safari'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      printQRInTerminal: false
    });
    entry.sock = sock;
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', async (update) => {
      const status = update.connection || (update.qr ? 'qr' : 'update');
      debug(`[pair] number=${masked(target)} state=${status} registered=${Boolean(sock.authState.creds.registered)} qr=${update.qr ? 'yes' : 'no'}`);
      if (update.qr && !entry.code) {
        try {
          const value = await sock.requestPairingCode(target);
          entry.code = String(value || '');
          entry.expiresAt = Date.now() + KEEP_MS;
          debug(`[pair] number=${masked(target)} issued code length=${entry.code.length}`);
          clearTimeout(entry.codeTimer);
          settle.resolve(entry.code);
          entry.linkTimer = setTimeout(() => {
            if (entry.linked) return;
            debug(`[pair] number=${masked(target)} link timeout`);
            entry.notify?.('مقدرتش أربط الرقم. الكود انتهت صلاحيته — جرب تاني من الأول.');
            fail(new Error('الكود خلص من غير ربط'));
          }, LINK_WAIT_MS);
        } catch (error) {
          if (isThrottle(error)) {
            THROTTLE.set(target, Date.now() + THROTTLE_MS);
            debug(`[pair] number=${masked(target)} throttled`);
          }
          fail(error);
        }
        return;
      }
      if (status === 'open') {
        entry.linked = true;
        debug(`[pair] number=${masked(target)} linked user=${sock.user?.id || 'none'}`);
        entry.notify?.(`تم ربط الرقم ${masked(target)} بالبوت.`);
        try { sock.ev.removeAllListeners('connection.update'); } catch {}
        setTimeout(() => { try { sock.end(undefined); } catch {} }, 1500);
        if (options.onLinked === null) {
          entry.resolve?.();
        } else if (typeof options.onLinked === 'function') {
          setTimeout(() => { try { options.onLinked(target); } catch (error) { debug(`[pair] onLinked failed ${error?.message || error}`); } }, 3000);
        } else {
          setTimeout(() => {
            const subs = globalThis.__newwaSubs;
            if (!subs) return;
            subs.start(target).catch((error) => debug(`[pair] number=${masked(target)} sub start failed ${error?.message || error}`));
          }, 3000);
        }
        await finish();
        return;
      }
      if (status === 'close' && !entry.linked) {
        const statusCode = update.lastDisconnect?.error?.output?.statusCode;
        if (sock.authState.creds.registered || isRestart(statusCode)) {
          debug(`[pair] number=${masked(target)} restart after pairing (${statusCode || 'registered'})`);
          try { sock.ev.removeAllListeners('connection.update'); } catch {}
          try { sock.end(undefined); } catch {}
          setTimeout(() => { connect().catch((error) => fail(error)); }, 1200);
          return;
        }
        fail(new Error('الاتصال اتقفل قبل الربط'));
      }
    });
  };

  entry.codeTimer = setTimeout(() => {
    if (entry.code) return;
    fail(new Error('مفيش رد من واتساب'));
  }, CODE_WAIT_MS);

  mkdir(dir, { recursive: true })
    .then(() => connect())
    .catch((error) => fail(error));

  return { promise, reused: false, entry, done: linked };
}

async function deliver(ctx, jid, text, code, style) {
  if (style === 'text') {
    await ctx.conn.sendMessage(jid, { text });
    return;
  }
  const card = new ctx.ui.ChoiceButtons(ctx.conn).setBody(text);
  if (typeof card.setTitle === 'function') card.setTitle('التنصيب');
  if (style === 'floating' && typeof card.setFloating === 'function') card.setFloating(true);
  card.addCopy('اضغط لنسخ الكود', code);
  await card.send(jid);
}

const handler = async (m, ctx) => {
  const digitsOf = (value) => String(value || '').replace(/\D/g, '');
  const senderJid = String(m.sender || '');
  const senderLid = String(m.senderObj?.lid || (senderJid.includes('@lid') ? senderJid : ''));
  const pn = digitsOf(m.senderNumber || (senderJid.includes('@lid') ? '' : senderJid));
  const lid = digitsOf(senderLid);
  const typed = number(m.text);
  const target = typed || (pn.length >= 8 && pn.length <= 15 ? pn : '') || (lid.length >= 8 && lid.length <= 15 ? lid : '');
  const fromLid = !typed && !pn && target === lid;
  const style = ctx.buttonStyle === 'reply' ? 'reply'
    : ctx.buttonStyle === 'text' ? 'text'
      : ctx.buttonStyle === 'single_select' ? 'list' : 'floating';

  if (!target) return ctx.reply('ابعت رقمك بالصيغة الدولية: .تنصيب 201012345678');
  if (typed && pn && typed !== pn) return ctx.reply('الرقم لازم يكون رقمك انت اللي بتبعت منه الأمر.');

  const chat = m.chat;
  const notify = (text) => { ctx.conn.sendMessage(chat, { text }).catch(() => null); };

  const manager = globalThis.__newwaSubs;
  if (manager && typeof manager.isRunning === 'function' && manager.isRunning(target)) {
    return ctx.reply(`الرقم ${masked(target)} متنصب وشغال خلاص كجلسة فرعية.`);
  }
  if (manager && typeof manager.retire === 'function') {
    try { manager.retire(target, 'reinstall'); } catch (error) { debug(`[pair] retire before install failed ${error?.message || error}`); }
  }

  let code = null;
  try {
    const result = openPairing(target);
    if (result.entry) result.entry.notify = notify;
    code = await result.promise;
  } catch (error) {
    const reason = String(error?.message || error).slice(0, 90);
    if (isThrottle(error)) return ctx.reply('واتساب رفض دلوقتي — حاول بعد شوية.');
    if (fromLid) return ctx.reply(`واتساب رفض الكود على الـLID (${reason}).\nاكتب رقمك بالصيغة الدولية: .تنصيب 201012345678`);
    return ctx.reply(`مقدرتش أطلع كود للرقم ده: ${reason}`);
  }

  const text = [header('التنصيب', '🌸'), '', `الكود: *${code}*`, '', ...STEPS].join('\n');
  await deliver(ctx, chat, text, code, style);
  return true;
};

handler.cooldownMs = 0;
handler.maxUses = 0;
handler.command = ['تنصيب'];
handler.help = ['تنصيب <رقم دولي> — كود ربط البوت على رقمك'];
handler.tags = ['main'];

export { openPairing };

export default handler;
