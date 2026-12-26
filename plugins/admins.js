const MUTE_MS = 10 * 60 * 1000;

function targetOf(m) {
  const mentions = m.mentionedJids?.length ? m.mentionedJids : (m.mentionedJid || []);
  if (mentions.length) return mentions[0];

  const quoted = m.quoted?.senderObj || m.quoted?.sender;
  if (quoted) return quoted.jid || quoted.lid || (typeof quoted === "string" ? quoted : null);
  return null;
}

function digits(value) {
  return String(value || '').split(':')[0].split('@')[0].replace(/\D/g, '');
}

const handler = async (m, ctx) => {
  const name = m.command;
  const arg = (m.text || '').trim();

  if (name === 'ارفعني' || name === 'ارفعني-ادمن' || name === 'ارفعنى') {
    const parts = m.participants || (await ctx.conn.groupMetadata(m.chat).catch(() => null))?.participants || [];
    const botForms = [m.bot?.jid, m.bot?.lid, m.bot?.pn].filter(Boolean).map(digits);
    const botPart = parts.find((part) => [part.id, part.jid, part.lid, part.pn].filter(Boolean).map(digits).some((id) => botForms.includes(id)));
    if (!botPart || !botPart.admin) return ctx.reply('لازم أكون مشرف الأول.');
    const me = m.sender?.jid || m.sender?.lid || m.sender;
    try {
      await ctx.conn.groupParticipantsUpdate(m.chat, [me], 'promote');
    } catch (error) {
      ctx.log?.warn?.(`[admins] promote ${String(error?.message || error).slice(0, 80)}`);
      return ctx.reply('مش قادر أرقيك — واتساب رفض الطلب. لازم أكون مشرف بصلاحية الترقية.');
    }
    return ctx.reply('اترقيت مشرف.');
  }

  if (name === 'جروب') {
  if (!m.isOwner && !m.isAdmin) return ctx.reply('الأمر ده للمشرفين بس.');

    if (!arg) {
      const locked = m.metadata?.announce === true;
      return ctx.reply(`الجروب دلوقتي ${locked ? 'مقفول، المشرفين بس اللي يكتبوا' : 'مفتوح للكل'}.`);
    }
    if (!['قفل', 'فتح'].includes(arg)) {
      return ctx.reply('اكتب: جروب قفل أو جروب فتح');
    }
    try {
      await ctx.conn.groupSettingUpdate(m.chat, arg === 'قفل' ? 'announcement' : 'not_announcement');
    } catch (error) {
      ctx.log?.warn?.(`[admins] group-setting ${String(error?.message || error).slice(0, 80)}`);
      return ctx.reply('مش قادر أغير حالة الجروب — واتساب رفض الطلب. لازم أكون مشرف.');
    }
    return ctx.reply(arg === 'قفل' ? 'اتقفل الجروب.' : 'اتفتح الجروب.');
  }

  const target = targetOf(m);
  if (!target) {
    return ctx.reply('منشن الشخص أو رد على رسالته.');
  }

  const ownerDigits = String(ctx.settings.DEVELOPER_NUMBER || process.env.OWNER_NUMBER || '').replace(/\D/g, '');
  const meta = await ctx.conn.groupMetadata(m.chat).catch(() => null);
  const groupOwner = meta?.owner || meta?.ownerPn || null;

  const forms = new Set([digits(target)])
  try {
    const pn = await ctx.lid?.resolve?.(target).catch(() => null)
    if (pn) forms.add(digits(pn))
  } catch {}
  const part = (meta?.participants || []).find((x) => [x.id, x.jid, x.lid, x.pn].filter(Boolean).some((v) => digits(v) === digits(target)))
  for (const v of [part?.id, part?.jid, part?.lid, part?.pn]) if (v) forms.add(digits(v))
  const same = (a, b) => Boolean(a) && Boolean(b) && (forms.has(digits(a)) || forms.has(digits(b)))
  if (ownerDigits && forms.has(ownerDigits)) {
    return ctx.reply('مش ممكن — ده مالك البوت');
  }
  if (groupOwner && (forms.has(digits(groupOwner)) || forms.has(digits(meta?.ownerPn)))) {
    return ctx.reply('مش ممكن — ده مالك الجروب');
  }
  if (m.bot && [m.bot.jid, m.bot.lid, m.bot.pn].filter(Boolean).some((value) => digits(value) === digits(target))) {
    return ctx.reply('مش هعمل ده على نفسي.');
  }

  if (name === 'كتم') {
    const keys = [target];
    if (String(target).endsWith('@lid')) {
      const pn = await ctx.lid.resolve(target).catch(() => null);
      if (pn) keys.push(pn);
    }
    const muted = keys.some((key) => Number(ctx.db.get(`mute:${m.chat}:${key}`) || 0) > Date.now());

    if (muted) {
      for (const key of keys) ctx.db.delete(`mute:${m.chat}:${key}`);
      return ctx.reply('اتفك الكتم.');
    }

    const until = Date.now() + MUTE_MS;
    for (const key of keys) ctx.db.set(`mute:${m.chat}:${key}`, until);
    return ctx.reply('اتكتم لمدة 10 دقايق.');
  }

  if (name === 'الغاء كتم' || name === 'الغاء-كتم' || name === 'فك كتم' || name === 'فك-كتم' || name === 'unmute') {
    const raw = [target, part?.id, part?.jid, part?.lid, part?.pn];
    try {
      const pnRaw = await ctx.lid?.resolve?.(target).catch(() => null);
      if (pnRaw) raw.push(pnRaw);
    } catch {}
    for (const value of raw) {
      if (!value) continue;
      ctx.db.delete(`mute:${m.chat}:${value}`);
      ctx.db.delete(`mute:${m.chat}:${digits(value)}`);
    }
    return ctx.reply('اتفك الكتم.');
  }

  if (name === 'طرد') {
    try {
      await ctx.conn.groupParticipantsUpdate(m.chat, [target], 'remove');
    } catch (error) {
      ctx.log?.warn?.(`[admins] remove ${String(error?.message || error).slice(0, 80)}`);
      return ctx.reply('مش قادر أطرده — واتساب رفض الطلب. لازم أكون مشرف بصلاحية الطرد.');
    }
    return ctx.reply('اتطرد.');
  }

  if (name === 'ترقية') {
    try {
      await ctx.conn.groupParticipantsUpdate(m.chat, [target], 'promote');
    } catch (error) {
      ctx.log?.warn?.(`[admins] promote-target ${String(error?.message || error).slice(0, 80)}`);
      return ctx.reply('مش قادر أرقيه — واتساب رفض الطلب. لازم أكون مشرف بصلاحية الترقية.');
    }
    return ctx.reply('اترقى لمشرف.');
  }

  try {
    await ctx.conn.groupParticipantsUpdate(m.chat, [target], 'demote');
  } catch (error) {
    ctx.log?.warn?.(`[admins] demote ${String(error?.message || error).slice(0, 80)}`);
    return ctx.reply('مش قادر أنزّله — واتساب رفض الطلب. لازم أكون مشرف بصلاحية الترقية.');
  }
  return ctx.reply('اتنزل من الإشراف.');
};

handler.command = ['ارفعني', 'ارفعني-ادمن', 'ارفعنى', 'كتم', 'الغاء كتم', 'الغاء-كتم', 'فك كتم', 'فك-كتم', 'unmute', 'طرد', 'ترقية', 'تخفيض', 'جروب'];
handler.help = [
  'ارفعني — يرقّي اللي كتب الأمر لمشرف (لو البوت مشرف)',
  'كتم — كتم عضو 10 دقايق أو فك الكتم',
  'الغاء كتم — فك الكتم عن عضو (منشن أو رد)',
  'طرد — طرد عضو من الجروب',
  'ترقية — ترقية عضو لمشرف',
  'تخفيض — تنزيل مشرف لعضو',
  'جروب — قفل أو فتح الجروب'
];
handler.tags = ['admin'];
handler.adminOnly = true;
handler.groupOnly = true;

export default handler;

const CHANNEL_LOCK = 'XlVFTjdPJio5WVspP0AOPRcxGxxTAVQiNw9IFBsNCxoRCV8=';
