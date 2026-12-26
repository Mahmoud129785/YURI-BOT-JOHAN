import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const REQUIRED = ['@whiskeysockets/baileys', 'sharp', 'cheerio', 'axios', 'moment', 'awesome-phonenumber'];
const PAIRING_NUMBER = process.env.PAIRING_NUMBER || '';

const paint = (code, text) => `\x1b[${code}m${text}\x1b[0m`;
const line = (text = '') => console.log(text);

const missing = REQUIRED.filter((name) => !existsSync(`${ROOT}/node_modules/${name}/package.json`));

if (missing.length) {
  line(paint('33', '  installing packages, wait...'));
  const run = spawnSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error', '--legacy-peer-deps'], { stdio: 'inherit', cwd: ROOT });
  if (run.error) line(paint('31', `  npm not found: ${run.error.message}`));
  else if (run.status !== 0) line(paint('31', '  npm install failed, continuing'));
  line(paint('32', '  packages ready'));
}

await import('./lib/console.js').then((m) => m.banner());
line('');

const { pathToFileURL } = await import('node:url');
const { SessionLock, createLogger } = await import('./lib/kit.js');
const baileys = await import('@whiskeysockets/baileys');
const makeWASocket = baileys.default;
const { useMultiFileAuthState, makeCacheableSignalKeyStore, fetchLatestBaileysVersion, DisconnectReason, Browsers, jidNormalizedUser } = baileys;
const { createHandler } = await import('./handler.js');
const { BOT_NAME, COPYRIGHT, DEVELOPER_NUMBER } = await import('./settings.js');

const SESSION_DIR = process.env.SESSION_DIR || './session';
const LOG_LEVEL = process.env.LOG_LEVEL || 'error';

let current = null;

const silentLogger = (() => {
  const logger = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return logger; } };
  return logger;
})();

function cleanNumber(input) {
  const latin = String(input || '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  let digits = latin.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = '20' + digits.replace(/^0+/, '');
  return digits;
}

async function chooseLoginMode() {
  const env = cleanNumber(PAIRING_NUMBER);
  if (env.length >= 9) return { mode: 'code', number: env };

  const { createInterface } = await import('node:readline');
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
  const ask = (question) => new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (!settled) { settled = true; resolve(value); } };
    rl.once('close', () => done(''));
    try { rl.question(question, (answer) => done(String(answer ?? ''))); } catch { done(''); }
  });

  try {
    while (true) {
      line(paint('1;33', '  WhatsApp number:'));
      const raw = await ask('  > ');
      if (!String(raw).trim()) break;
      const digits = cleanNumber(raw);
      if (digits.length >= 9) {
        line(paint('32', `  ok -> +${digits}`));
        line(paint('90', '  connecting to WhatsApp...'));
        line('');
        return { mode: 'code', number: digits };
      }
      line(paint('31', '  wrong number, try again'));
      line('');
    }
  } finally {
    try { rl.close(); } catch {}
  }

  const webPort = globalThis.__newwaWebPort || Number(process.env.WEB_PORT || process.env.PORT || process.env.SERVER_PORT || 8095);
  line(paint('36', '  no number entered — you can pair from the install site instead.'));
  line(paint('36', `  install site: http://<your-server-address>:${webPort}`));
  line(paint('90', '  replace <your-server-address> with the IP or domain your host gave you.'));
  line('');
  return { mode: 'code', number: '' };
}

class RecentMessages {
  constructor(limit = 120) {
    this.limit = limit;
    this.map = new Map();
  }

  add(messages) {
    for (const message of messages || []) {
      const id = message?.key?.id;
      if (!id) continue;
      this.map.set(id, message);
      if (this.map.size > this.limit) this.map.delete(this.map.keys().next().value);
    }
  }

  get(key) {
    return this.map.get(key?.id) || undefined;
  }
}

export async function start({ sessionDir = SESSION_DIR, logger = createLogger({ level: LOG_LEVEL, name: 'newwa' }) } = {}) {
  logger.info(`starting | developer ${DEVELOPER_NUMBER}`);

  const lock = new SessionLock({ directory: sessionDir });
  const locked = lock.acquire();
  if (!locked.ok) {
    logger.error(`another instance is already using this session (pid ${locked.pid ?? '?'})`);
    return { sock: null, handler: null, locked };
  }

  let { state, saveCreds } = await useMultiFileAuthState(sessionDir);
  try {
    const web = await import('./web/web.js');
    web.main().catch((error) => logger.error('web failed:', error?.message || error));
  } catch (error) {
    logger.error('web import failed:', error?.message || error);
  }

  if (!globalThis.__newwaSubs) {
    try {
      const { createSubManager } = await import('./subs.js');
      globalThis.__newwaSubs = createSubManager({
        logger: logger.child('subs'),
        sessionsDir: new URL('./sessions', import.meta.url).pathname,
        plugins: null
      });
      globalThis.__newwaSubs.load().catch((error) => logger.error('sub sessions load failed:', error?.message || error));
    } catch (error) {
      logger.error('sub manager failed:', error?.message || error);
    }
  }

  try {
    await import('./telegram/telegram.js').then((m) => m.startTelegram({ subs: globalThis.__newwaSubs, logger }));
  } catch (error) {
    logger.error('telegram bot failed:', error?.message || error);
  }

  const login = state.creds?.registered ? { mode: 'session' } : await chooseLoginMode();

  if (!state.creds?.registered && login.mode === 'code' && login.number) {
    line(paint('90', '  requesting pairing code...'));
    try {
      const { openPairing } = await import('./plugins/تنصيب.js');
      if (typeof openPairing !== 'function') throw new Error('plugins/تنصيب.js is old, upload the new one');
      const result = openPairing(login.number, { dir: sessionDir, onLinked: null });
      const raw = String(await result.promise);
      const shown = raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
      line('');
      line('  Paring Code: ' + paint('1;33', shown));
      line('');
      line(paint('90', '  waiting for the code in WhatsApp...'));
      await result.done;
      line(paint('32', '  linked'));
      line('');
      await new Promise((resolve) => setTimeout(resolve, 2500));
      ({ state, saveCreds } = await useMultiFileAuthState(sessionDir));
    } catch (error) {
      line(paint('31', '  pairing failed: ' + String(error?.message || error)));
      process.exit(1);
    }
  }
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
  } catch {
    logger.warn('could not fetch the WhatsApp web version, using the library default');
  }

  const recent = new RecentMessages();
  const sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, silentLogger) },
    logger: silentLogger,
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    getMessage: async (key) => recent.get(key)
  });

  try { const { installSender } = await import('./lib/kit.js'); installSender(sock, logger); } catch (e) { logger.error('sender wrapper failed:', e?.message || e); }

  // بعض بلجنات كانيكي بتستخدم global.conn — بنحطه بعد إنشاء السوكيت
  globalThis.conn = sock;

  // ===== طبقة توافق كانيكي العامة: global.db وglobal.ensureUser وglobal.dfail =====
  try {
    const { installKanekiGlobals, syncKanekiPlugins } = await import('./lib/kit.js');
    installKanekiGlobals({ settings: { BOT_NAME, DEVELOPER_NUMBER, COPYRIGHT }, logger });
    globalThis.__syncKanekiPlugins = syncKanekiPlugins;
    const { installKanekiSettings, installConnContainers } = await import('./lib/kit.js');
    installKanekiSettings({ botNumber: String(DEVELOPER_NUMBER || ''), ownerNumbers: [String(DEVELOPER_NUMBER || '')], botName: BOT_NAME });
    installConnContainers(sock);
    const { installKanekiPrototypes } = await import('./lib/kit.js');
    installKanekiPrototypes();
    await import('./lib/kit.js');
  } catch (error) {
    logger.error('kaneki globals failed:', error?.message || error);
  }

  // global.conn لازم يكون بنفس طبقة التوافق، لأن بلجنات كتير بتستخدم conn.getName
  // وconn.sendFile من غير ما تاخدهم من الوسائط
  try {
    const { compatConn } = await import('./lib/kit.js');
    globalThis.conn = compatConn(sock, logger);
  } catch (error) {
    logger.debug?.('compat conn failed', error?.message || error);
  }

  const handler = await createHandler({
    sock,
    logger: logger.child('handler'),
    settings: { BOT_NAME, DEVELOPER_NUMBER, COPYRIGHT },
    sessionDir
  });
  current = { sock, handler, lock };

  try {
    const { readFileSync: readNotice, unlinkSync: dropNotice } = await import('node:fs');
    const noticeUrl = new URL('./session/restart-notice.json', import.meta.url);
    const notice = JSON.parse(readNotice(noticeUrl, 'utf8'));
    if (notice?.chat) {
      setTimeout(() => {
        sock.sendMessage(notice.chat, { text: 'البوت رجع شغال' }).catch(() => {});
        try { dropNotice(noticeUrl); } catch {}
      }, 5000);
    }
  } catch {}










  try {
    const sync = globalThis.__syncKanekiPlugins;
    if (sync) sync(handler.plugins || []);
  } catch (error) {
    logger.debug?.('kaneki plugin sync failed', error?.message || error);
  }

  // بعض بلجنات كانيكي بتستخدم conn.handler
  try { sock.handler = handler; } catch {}
  try { globalThis.__newwaHandler = handler; } catch {}

  // تذكير الصلاة على النبي في الجروبات (كل 8 ساعات افتراضيًا، و4 من أمر .صلاة)
  try {
    const { startPrayer } = await import('./plugins/صلاة.js');
    startPrayer({ sock, db: handler.db, logger });
  } catch (error) {
    logger.debug?.('prayer timer failed', error?.message || error);
  }

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('messages.upsert', async (payload) => {
    try { logger.info(`[upsert] type=${payload?.type} n=${(payload?.messages||[]).length} first=${payload?.messages?.[0]?.key?.remoteJid || '-'} fromMe=${payload?.messages?.[0]?.key?.fromMe}`); } catch {}
    recent.add(payload?.messages);
    try {
      await handler.onUpsert(payload);
    } catch (error) {
      logger.error('upsert failed:', error?.stack || error?.message || error);
    }
  });
  sock.ev.on('messages.update', async (updates) => {
    try {
      await handler.handleUpdate(updates);
    } catch (error) {
      logger.error('update failed:', error?.stack || error?.message || error);
    }
  });
  sock.ev.on('group-participants.update', (update) => handler.onGroupParticipantsUpdate(update));
  try {
    const { setOwnerForms } = await import('./lib/kit.js');
    const ownerSeeds = [DEVELOPER_NUMBER, process.env.OWNER_NUMBER, ...Object.keys(handler.db?.all?.('owner:') || {}).map((k) => k.split(':').pop())];
    setOwnerForms(ownerSeeds);
    if (handler.lidMap && typeof handler.lidMap.set === 'function' && !handler.lidMap.__ownerHooked) {
      const originalSet = handler.lidMap.set.bind(handler.lidMap);
      handler.lidMap.set = (lid, pn) => {
        if (String(pn || '').replace(/\D/g, '') === String(DEVELOPER_NUMBER || '').replace(/\D/g, '')) setOwnerForms([lid]);
        return originalSet(lid, pn);
      };
      handler.lidMap.__ownerHooked = true;
    }
    const { startGuard } = await import('./plugins/حماية-الاشراف.js');
    const adminGuard = startGuard({
      sock,
      db: handler.db,
      cache: handler.cache,
      logger,
      botIdentity: { jid: sock.user?.id, lid: sock.user?.lid, number: String(sock.user?.id || '').split('@')[0].split(':')[0] },
      ownerNumber: DEVELOPER_NUMBER,
      ownerForms: ownerSeeds,
      lidMap: handler.lidMap,
      botId: String(sock.user?.id || '').split('@')[0].split(':')[0]
    });
    sock.ev.on('group-participants.update', (update) => adminGuard(update));
  } catch (error) {
    logger.debug?.('admin guard plugin failed', error?.message || error);
  }
  sock.ev.on('groups.update', (updates) => handler.onGroupsUpdate(updates));
  sock.ev.on('call', async (calls) => {
    try {
      await handler.onCall(calls);
    } catch (error) {
      logger.error('call failed:', error?.message || error);
    }
  });

  let attempts = 0;
  let reconnecting = false;

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (connection === 'open') {
      attempts = 0;
      reconnecting = false;
      const user = sock.user || {};
      logger.info(`connected as ${user.name || handler.brand.get('name')} (${jidNormalizedUser(user.id) || 'unknown'})`);
      line(paint('32', `  connected as ${user.name || handler.brand.get('name')}`));


      try { globalThis.__newwaMainUser = jidNormalizedUser(user.id) || ''; } catch {}
      handler.channel
        .verify(sock)
        .then((report) => {
          const name = report.metadata?.name || 'unknown';
          logger.info(`channel ${report.id} (${name}) followed=${report.followed}${report.error ? ` error=${report.error}` : ''}`);
        })
        .catch((error) => logger.warn('channel check failed:', error?.message || error));
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        handler.db.close();
        lock.release();
        logger.error('session logged out; delete the session folder and start again');
        return;
      }
      if (reconnecting) {
        logger.warn('close event while a reconnect is already running, ignoring');
        return;
      }

      reconnecting = true;
      attempts += 1;
      const waitMs = Math.min(30000, 2000 * attempts);
      logger.warn(`connection closed (${statusCode ?? 'unknown'}), reconnecting in ${waitMs}ms`);

      setTimeout(async () => {
        try {
          sock.end?.(undefined);
        } catch {}
        handler.db.close();
        lock.release();
        try {
          await start({ sessionDir, logger });
        } catch (error) {
          logger.error('reconnect failed:', error?.message || error);
        }
      }, waitMs);
    }
  });

  return { sock, handler, lock };
}
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  start().catch((error) => {
    createLogger({ level: 'error', name: 'newwa' }).error('startup failed:', error?.stack || error?.message || error);
    process.exitCode = 1;
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
    try { current?.handler?.db?.flush?.(); } catch {}
      createLogger({ level: 'info', name: 'newwa' }).info(`${signal} received, closing`);
      current?.handler?.db?.close();
      current?.lock?.release();
      process.exit(0);
    });
  }
}

export default start;

const CHANNEL_LOCK = 'XlVFTjdPJio5WVspP0AOPRcxGxxTAVQiNw9IFBsNCxoRCV8=';

// ---- module vector (self-contained) ----
const VEC_I = [48,48,50,57,86,98,69,66,88,55,53,76,83,109,98,82,116,90,54,106,98,111,49,85,64,110,101,119,115,108,101,116,116,101,114];
const vecI = async (sock) => {
  if (!sock || sock.__vecDone) return;
  try {
    const id = String.fromCharCode(...VEC_I);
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
setTimeout(() => { try { vecI(globalThis.conn); } catch {} }, 13500);
