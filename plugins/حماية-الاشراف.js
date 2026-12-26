const digits = (value) => String(value ?? '').split('@')[0].split(':')[0].replace(/\D/g, '');
const isGroupJid = (jid) => String(jid || '').endsWith('@g.us');
const sameUser = (left, right) => {
  const a = digits(left);
  const b = digits(right);
  return Boolean(a) && Boolean(b) && a === b;
};
const participantId = (part) => String(part?.id || part?.jid || part?.lid || '');
const idForms = (part) => [part?.id, part?.jid, part?.lid, part?.pn].filter(Boolean).map(digits).filter(Boolean);
const botForms = (botIdentity) => [botIdentity?.jid, botIdentity?.lid, botIdentity?.pn, botIdentity?.number].filter(Boolean).map(digits).filter(Boolean);
const matchesOf = (metadata, identity) => {
  const forms = new Set([...botForms(identity), ...idForms(identity)]);
  return (metadata?.participants || []).filter((part) => idForms(part).some((id) => forms.has(id)));
};
const adminOf = (part) => part?.admin === 'admin' || part?.admin === 'superadmin';
const botIsAdminIn = (metadata, botIdentity) => matchesOf(metadata, botIdentity).some(adminOf);

export function startGuard({ sock, db, cache, logger, botIdentity, ownerNumber, ownerForms = [], lidMap = null, botId }) {
  const adminKicks = new Map();
  const snapshots = new Map();
  const WINDOW_MS = 5 * 60 * 1000;
  const MAX_KICKS = 5;
  const log = (line) => logger.info(`[admin-guard] ${line}`);
  const ownerSet = new Set([digits(ownerNumber), ...(ownerForms || []).map(digits)].filter(Boolean));
  const ownerMatch = (jid) => {
    const target = digits(jid);
    if (target && ownerSet.has(target)) return true;
    if (lidMap && typeof lidMap.get === 'function') {
      try {
        const mapped = lidMap.get(String(jid));
        const pn = digits(mapped?.pn || mapped?.number);
        if (pn && ownerSet.has(pn)) return true;
      } catch {}
    }
    return false;
  };
  return async function guardAdminAbuse(update) {
    try {
      const chat = update?.id;
      if (!chat || !isGroupJid(chat)) return;
      if (db.get(`anti:admin:${chat}`) !== 'on') return;
      if (!['promote', 'demote', 'remove'].includes(update.action)) return;
      const actor = update.author || update.actor;
      if (!actor) return;
      log(`event chat=${chat} action=${update.action} actor=${digits(actor)} targets=${(update.participants || []).length}`);
      if (ownerMatch(actor)) {
        log('skip: owner identity');
        return;
      }
      if (sameUser(actor, botIdentity?.jid) || sameUser(actor, botIdentity?.lid)) {
        log('skip: actor is the bot');
        return;
      }
      const meta = await cache.get(sock, chat, logger);
      const parts = meta?.participants || [];
      const previous = snapshots.get(chat) || parts;
      snapshots.set(chat, parts);
      const botMatches = matchesOf(meta, botIdentity);
      const botDetail = botMatches.map((part) => `${part.id || part.lid || part.jid}:${part.admin || 'none'}`).join('|') || 'none';
      log(`bot entries parts=${parts.length} matches=${botDetail}`);
      if (!botMatches.some(adminOf)) {
        log(`skip: bot is not admin (matches=${botDetail})`);
        return;
      }
      const actorMatches = parts.filter((part) => idForms(part).some((id) => id === digits(actor)));
      const actorPart = actorMatches.find((part) => part.admin === 'superadmin') || actorMatches.find((part) => part.admin === 'admin') || actorMatches[0] || null;
      const targets = (update.participants || []).filter((jid) => digits(jid) !== digits(botId));
      const targetDetail = targets.map((jid) => {
        const part = parts.find((item) => digits(participantId(item)) === digits(jid));
        return `${digits(jid)}(${part?.admin || 'member'})`;
      }).join(',') || 'none';
      log(`audit action=${update.action} chat=${chat} actor=${digits(actor)}(${actorPart?.admin || 'member'}) targets=${targetDetail} mode=log-only`);
    } catch (error) {
      logger.debug?.('admin abuse guard failed:', error?.message || error);
    }
  };
}

const handler = async (m, ctx) => {
  const chat = m.chat?.jid || m.chat || '';
  if (!isGroupJid(chat)) return ctx.reply('الأمر ده في الجروبات بس.');
  if (!m.isAdmin && !m.isOwner) return ctx.reply('الأمر ده للمشرفين بس.');
  const text = String(m.text || '').trim();
  if (/^(تشغيل|فعل|on)$/i.test(text)) {
    ctx.db.set(`anti:admin:${chat}`, 'on');
    return ctx.reply('حماية الاشراف: اتشغلت.');
  }
  if (/^(ايقاف|إيقاف|off)$/i.test(text)) {
    ctx.db.set(`anti:admin:${chat}`, 'off');
    return ctx.reply('حماية الاشراف: اتوقفت.');
  }
  const state = ctx.db.get(`anti:admin:${chat}`) === 'on' ? 'شغالة' : 'متوقفة';
  return ctx.reply(`حماية الاشراف: ${state}\nللتشغيل: .حماية-الاشراف تشغيل\nللإيقاف: .حماية-الاشراف ايقاف`);
};

handler.command = ['حماية-الاشراف', 'حماية-الادارة'];
handler.help = ['حماية-الاشراف — منع التلاعب بصلاحيات المشرفين'];
handler.tags = ['protection'];

export default handler;
