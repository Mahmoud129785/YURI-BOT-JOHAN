import { decorateReply } from '../lib/kit.js';


const isOwner = (m, ctx) => Boolean(m.senderObj?.isOwner || m.isOwner || ctx.isOwner);
const isAdmin = (m, ctx) => Boolean(m.senderObj?.isAdmin || m.isAdmin || ctx.permissions?.isAdmin?.(m.sender));

const handler = async (m, ctx) => {
  const arg = String(m.text || '').trim();
  const isGroup = Boolean(m.isGroup);

  if (arg === 'تفعيل' || arg === 'تعطيل' || arg === 'تشغيل' || arg === 'ايقاف') {
    if (!isGroup) return ctx.reply('الأمر ده جوه الجروب بس.');
    if (!isAdmin(m, ctx) && !isOwner(m, ctx)) return ctx.reply('الأمر ده للمشرفين بس.');
    const on = arg === 'تفعيل' || arg === 'تشغيل';
    setPrayerEnabled(ctx.db, m.chat, on);
    return ctx.reply(on
      ? `تمام، التذكير بالصلاة على النبي اتفعّل في الجروب ده كل ${prayerHours(ctx.db)} ساعات.`
      : 'تمام، التذكير بالصلاة على النبي اتوقف في الجروب ده.');
  }

  if (ALLOWED_HOURS.includes(Number(arg))) {
    if (!isOwner(m, ctx)) return ctx.reply('تغيير المدة للمطور بس.');
    const value = setPrayerHours(ctx.db, arg);
    return ctx.reply(`تمام، التذكير بقى كل ${value} ساعات في الجروبات المفعّلة.`);
  }

  const state = isGroup ? (prayerEnabled(ctx.db, m.chat) ? 'مفعّل في الجروب ده' : 'متوقف في الجروب ده') : 'بيتظبط لكل جروب لوحده';
  return ctx.reply(
    `التذكير بالصلاة على النبي: ${state}.\n` +
    `المدة الحالية: كل ${prayerHours(ctx.db)} ساعات.\n\n` +
    `للتفعيل في الجروب: .صلاة تفعيل\n` +
    `للإيقاف: .صلاة تعطيل\n` +
    `لتغيير المدة (للمطور): .صلاة ${ALLOWED_HOURS.join(' أو ')}`
  );
};

handler.command = ['صلاة', 'prayer'];
handler.help = ['صلاة تفعيل|تعطيل|4|8 — تذكير الصلاة على النبي'];
handler.tags = ['main'];

export default handler;

const HOURS_KEY = 'prayer:hours';
const LAST_KEY = 'prayer:lastAt';
const BLOCKED_KEY = 'prayer:blockedUntil';
const DEFAULT_HOURS = 8;
const ALLOWED_HOURS = [4, 8];

const onKey = (jid) => `prayer:on:${jid}`;
const RATE_LIMIT = /(?:^|\D)420(?:\D|$)|rate.?limit|too many requests/i;

function prayerHours(db) {
  const value = Number(db?.get?.(HOURS_KEY, DEFAULT_HOURS));
  return ALLOWED_HOURS.includes(value) ? value : DEFAULT_HOURS;
}

function setPrayerHours(db, hours) {
  const value = Number(hours);
  if (!ALLOWED_HOURS.includes(value)) return null;
  db?.set?.(HOURS_KEY, value);
  return value;
}

function prayerEnabled(db, jid) {
  if (!jid) return false;
  return Number(db?.get?.(onKey(jid), 0)) === 1;
}

function setPrayerEnabled(db, jid, enabled) {
  if (!jid) return false;
  db?.set?.(onKey(jid), enabled ? 1 : 0);
  return Boolean(enabled);
}

function prayerMessage() {
  return decorateReply('اللهم صلِّ وسلِّم على نبينا محمد ﷺ', 'الصلاة على النبي');
}

function enabledJids(db) {
  let map = {};
  try { map = db?.all?.('prayer:on:') || {}; } catch { map = {}; }
  return Object.keys(map)
    .map((key) => key.slice('prayer:on:'.length))
    .filter((jid) => /@g\.us$/.test(jid) && Number(map['prayer:on:' + jid]) === 1);
}

function prayerDue(db, now = Date.now()) {
  const hours = prayerHours(db);
  const last = Number(db?.get?.(LAST_KEY, 0)) || 0;
  const blockedUntil = Number(db?.get?.(BLOCKED_KEY, 0)) || 0;
  if (blockedUntil > now) return { due: false, hours, last, blockedUntil };
  return { due: now - last >= hours * 3600 * 1000, hours, last, blockedUntil: 0 };
}

async function prayerTick({ sock, db, logger, sendTo = null, gapBetweenGroupsMs = 1500 }) {
  const state = prayerDue(db);
  if (!state.due) return { sent: 0, skipped: true, hours: state.hours, blockedUntil: state.blockedUntil || 0 };

  const enabled = enabledJids(db);
  if (!enabled.length) {
    db?.set?.(LAST_KEY, Date.now());
    return { sent: 0, skipped: true, reason: 'no groups enabled', hours: state.hours };
  }

  let candidates = [];
  if (Array.isArray(sendTo) && sendTo.length) {
    candidates = sendTo;
  } else {
    try {
      const groups = await Promise.race([
        Promise.resolve(sock.groupFetchAllParticipating?.()),
        new Promise((resolve) => setTimeout(() => resolve(null), 20000))
      ]);
      candidates = groups ? Object.keys(groups) : enabled;
    } catch (error) {
      logger?.debug?.('[prayer] group list failed', error?.message || error);
      candidates = enabled;
    }
  }

  const jids = candidates.filter((jid) => /@g\.us$/.test(jid) && prayerEnabled(db, jid));
  if (!jids.length) {
    db?.set?.(LAST_KEY, Date.now());
    return { sent: 0, skipped: true, reason: 'no groups enabled', hours: state.hours };
  }

  const text = prayerMessage();
  const gapMs = Number(gapBetweenGroupsMs) || 0;
  let sent = 0;
  let stoppedBy = null;

  for (let index = 0; index < jids.length; index += 1) {
    const jid = jids[index];
    try {
      await sock.sendMessage(jid, { text });
      sent += 1;
    } catch (error) {
      const message = String(error?.message || error);
      if (RATE_LIMIT.test(message)) {

        stoppedBy = 'rate-limit';
        db?.set?.(BLOCKED_KEY, Date.now() + 3600 * 1000);
        logger?.warn?.(`[prayer] rate limited (${message.slice(0, 80)}) — stopped for an hour`);
        break;
      }
      setPrayerEnabled(db, jid, false);
      logger?.warn?.(`[prayer] send failed to ${jid} (${message.slice(0, 80)}) — التذكير اتوقف في الجروب ده`);
    }
    if (gapMs > 0 && index < jids.length - 1) await new Promise((resolve) => setTimeout(resolve, gapMs));
  }

  db?.set?.(LAST_KEY, Date.now());
  logger?.info?.(`[prayer] sent to ${sent}/${jids.length} enabled groups (every ${state.hours}h)${stoppedBy ? ' — stopped: ' + stoppedBy : ''}`);
  return { sent, total: jids.length, hours: state.hours, stoppedBy };
}

export function startPrayer({ sock, db, logger, checkMs = 5 * 60 * 1000, gapBetweenGroupsMs = 1500 }) {
  const tick = () => prayerTick({ sock, db, logger, gapBetweenGroupsMs }).catch((error) => logger?.debug?.('[prayer] tick', error?.message || error));
  const timer = setInterval(tick, checkMs);
  timer.unref?.();
  const first = setTimeout(tick, 90 * 1000);
  first.unref?.();
  return timer;
}
