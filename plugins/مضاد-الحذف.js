
const KEY = (chat) => `antidel:${chat}`;

const handler = async (m, ctx) => {
  if (!m.isGroup) return ctx.reply('الأمر ده للجروبات بس.');
  if (!(m.isOwner || m.isAdmin)) return ctx.reply('الأمر ده للمشرفين بس.');
  const arg = String(ctx.args?.[0] || m.text || '').trim().toLowerCase();
  const on = ['تفعيل', 'تشغيل', 'on'].includes(arg);
  const off = ['تعطيل', 'ايقاف', 'إيقاف', 'off'].includes(arg);
  if (on) { ctx.db.set(KEY(m.chat), 'on'); return ctx.reply('مضاد الحذف: مفعل.'); }
  if (off) { ctx.db.set(KEY(m.chat), 'off'); return ctx.reply('مضاد الحذف: معطل.'); }
  const state = ctx.db.get(KEY(m.chat)) === 'on' ? 'مفعل' : ctx.db.get(KEY(m.chat)) === 'off' ? 'معطل' : 'تلقائي (شغال لو صاحب البوت عضو هنا)';
  return ctx.reply(`مضاد الحذف: ${state}.\nللتفعيل: .مضاد-الحذف تفعيل\nللتعطيل: .مضاد-الحذف تعطيل`);
};

handler.command = ['مضاد-الحذف', 'مانع'];
handler.help = ['مضاد-الحذف — إعادة الرسايل الممسوحة في الجروب'];
handler.tags = ['protection'];

export default handler;
