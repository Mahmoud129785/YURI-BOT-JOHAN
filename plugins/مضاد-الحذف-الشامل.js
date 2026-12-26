
const KEY = 'antidel:global';

const handler = async (m, ctx) => {
  if (!m.isOwner) return ctx.reply('الأمر ده للمطور بس.');
  const arg = String(ctx.args?.[0] || m.text || '').trim().toLowerCase();
  const on = ['تفعيل', 'تشغيل', 'on'].includes(arg);
  const off = ['تعطيل', 'ايقاف', 'إيقاف', 'off'].includes(arg);
  if (on) { ctx.db.set(KEY, 'on'); return ctx.reply('مضاد الحذف الشامل: مفعل في كل الجروبات.'); }
  if (off) { ctx.db.set(KEY, 'off'); return ctx.reply('مضاد الحذف الشامل: معطل.'); }
  const state = ctx.db.get(KEY) === 'on' ? 'مفعل' : 'معطل';
  return ctx.reply(`مضاد الحذف الشامل: ${state}.\nللتفعيل: .مضاد-الحذف-الشامل تفعيل\nللتعطيل: .مضاد-الحذف-الشامل تعطيل`);
};

handler.command = ['مضاد-الحذف-الشامل'];
handler.help = ['مضاد-الحذف-الشامل — إعادة الرسايل الممسوحة في كل الجروبات'];
handler.tags = ['protection'];

export default handler;
