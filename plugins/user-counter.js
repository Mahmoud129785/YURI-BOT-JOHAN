

const handler = async (m, ctx) => {
  const chat = m.chat;
  const who = m.sender || m.senderNumber || 'unknown';
  const mine = ctx.db.get(`count:user:${chat}:${who}`, 0);
  const inChat = ctx.db.get(`count:chat:${chat}`, 0);
  const total = ctx.db.get('count:total', 0);
  const first = ctx.db.get(`count:first:${chat}`, 0);
  const since = first ? new Date(first).toLocaleDateString('ar-EG') : 'لسه مش معروف';
  const where = m.isGroup ? 'الجروب ده' : 'الشات ده';
  return ctx.reply([
    `رسايلك في ${where}: ${mine}`,
    `رسايل ${where} كلها: ${inChat}`,
    `إجمالي الرسايل عند البوت: ${total}`,
    `العدّ بدأ من: ${since}`
  ].join('\n'));
};

handler.command = ['رسايل', 'عد-رسائل'];
handler.help = ['رسايل — عدد رسايلك في الشات ده'];
handler.tags = ['main'];

export default handler;
