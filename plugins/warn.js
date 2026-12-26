

const LIMIT = 3;

const targetOf = (m, ctx) => {
  if (m.quoted && m.quoted.senderJid) return m.quoted.senderJid;
  if (m.mentionedJids && m.mentionedJids.length) return m.mentionedJids[0];
  const num = String(m.text || '').replace(/\D/g, '');
  return num ? `${num}@s.whatsapp.net` : null;
};

const pnOf = async (ctx, value) => {
  const raw = String(value || '');
  if (!raw) return '';
  const sync = ctx.tools?.toPn?.(raw) || raw;
  if (!ctx.tools?.isLid?.(String(sync))) return String(sync);
  const resolved = await ctx.tools?.resolve?.(ctx.conn, raw).catch(() => null);
  return String(resolved && !ctx.tools?.isLid?.(String(resolved)) ? resolved : sync);
};

const handler = async (m, ctx) => {
  const command = m.command;
  const chat = m.chat;
  const who = targetOf(m, ctx);

  if (command === 'إنذارات') {
    const all = ctx.db.all(`warn:${chat}:`);
    const rows = Object.entries(all).filter(([, v]) => Number(v) > 0);
    if (!rows.length) return ctx.reply('مفيش إنذارات.');
    const sorted = rows.sort((a, b) => Number(b[1]) - Number(a[1]));
    const handles = await Promise.all(sorted.map(([key]) => pnOf(ctx, key.split(':').pop())));
    const lines = sorted.map(([key, v], index) => `${String(handles[index]).split('@')[0]}: ${v}/${LIMIT}`);
    return ctx.reply(['إنذارات الجروب:', ...lines].join('\n'));
  }

  if (command === 'الغاء' && /^(كتم|الكتم|كتم العضو)$/.test(String(m.text || '').trim())) {
    if (!who) return ctx.reply('منشن الشخص أو رد على رسالته.');
    const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
    const ownerDigits = String(ctx.settings?.DEVELOPER_NUMBER || '').replace(/\D/g, '');
    const meta = await ctx.conn.groupMetadata(chat).catch(() => null);
    const groupOwner = meta?.owner || meta?.ownerPn || null;
    const part = (meta?.participants || []).find((x) => [x.id, x.jid, x.lid, x.pn].filter(Boolean).some((v) => digits(v) === digits(who)));
    const forms = new Set([digits(who)]);
    for (const v of [part?.id, part?.jid, part?.lid, part?.pn]) if (v) forms.add(digits(v));
    try {
      const pn = await ctx.lid?.resolve?.(who).catch(() => null);
      if (pn) forms.add(digits(pn));
    } catch {}
    if (ownerDigits && forms.has(ownerDigits)) return ctx.reply('مش ممكن — ده مالك البوت');
    if (groupOwner && (forms.has(digits(groupOwner)) || forms.has(digits(meta?.ownerPn)))) return ctx.reply('مش ممكن — ده مالك الجروب');
    if (m.bot && [m.bot.jid, m.bot.lid, m.bot.pn].filter(Boolean).some((value) => forms.has(digits(value)))) return ctx.reply('مش هعمل ده على نفسي.');
    const raw = [who, part?.id, part?.jid, part?.lid, part?.pn];
    try {
      const pnRaw = await ctx.lid?.resolve?.(who).catch(() => null);
      if (pnRaw) raw.push(pnRaw);
    } catch {}
    for (const value of raw) {
      if (!value) continue;
      ctx.db.delete(`mute:${chat}:${value}`);
      ctx.db.delete(`mute:${chat}:${digits(value)}`);
    }
    return ctx.reply('اتفك الكتم.');
  }

  if (!who) return ctx.reply('اعمل منشن أو رد على رسالة العضو.');

  const key = `warn:${chat}:${who}`;
  const current = Number(ctx.db.get(key, 0)) || 0;

  if (command === 'إلغاء') {
    const next = Math.max(0, current - 1);
    ctx.db.set(key, next);
    const shownWho = String(await pnOf(ctx, who)).split('@')[0];
    return ctx.reply(`اتشال إنذار عن ${shownWho}. العدد بقى ${next}/${LIMIT}.`);
  }

  const next = current + 1;
  ctx.db.set(key, next);
  if (next < LIMIT) {
    const shownTarget = String(await pnOf(ctx, who)).split('@')[0];
    return ctx.reply(`إنذار ${next}/${LIMIT} لـ ${shownTarget}.`);
  }

  try {
    await ctx.conn.groupParticipantsUpdate(chat, [who], 'remove');
  } catch (e) {
    return ctx.reply(`وصل ${LIMIT} إنذارات، بس مش قادر أطرده: ${String(e?.message || e).slice(0, 60)}`);
  }
  const meta = await ctx.conn.groupMetadata(chat).catch(() => null);
  const still = (meta?.participants || []).find((p) => String(p.id).split('@')[0] === who.split('@')[0]);
  if (still) return ctx.reply(`وصل ${LIMIT} إنذارات، بس واتساب رفض الطرد.`);
  ctx.db.set(key, 0);
  return ctx.reply(`وصل ${LIMIT} إنذارات واتطرد.`);
};

handler.command = ['إنذار', 'الغاء', 'إنذارات'];
handler.help = ['إنذار <عضو> — إنذار 1/3 · إلغاء — يشيل إنذار · إلغاء كتم — فك الكتم · إنذارات — قائمة'];
handler.tags = ['admin'];
handler.adminOnly = true;
handler.groupOnly = true;

export default handler;
