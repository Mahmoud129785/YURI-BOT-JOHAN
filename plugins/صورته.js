
const handler = async (m, ctx) => {
  const who = m.mentionedJids?.[0] || m.quoted?.senderJid || m.sender || null;
  if (!who) return ctx.reply('مش قادر أحدد العضو.');
  try {
    let pp = await ctx.conn.profilePictureUrl(who, 'image').catch(() => null);
    if (!pp) pp = await ctx.conn.profilePictureUrl(who, 'preview').catch(() => null);
    if (!pp) return ctx.reply('العضو ده مفيش عنده صورة بروفايل.');
    const name = await ctx.conn.getName(who).catch(() => null);
    return await ctx.image({ url: pp }, { caption: name ? String(name) : '' });
  } catch (error) {
    return ctx.reply('حصلت مشكلة وإحنا بنجيب الصورة.');
  }
};

handler.command = ['صورته'];
handler.help = ['صورته — صورة بروفايل عضو'];
handler.tags = ['tools'];

export default handler;
