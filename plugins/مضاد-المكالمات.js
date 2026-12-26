
const ON = 'anti:g_call';
const BLOCK = 'anti:g_call:block';

const handler = async (m, ctx) => {
  if (!m.isOwner) return ctx.reply('الأمر ده للمطور بس.');
  const arg = String(ctx.args?.[0] || m.text || '').trim().toLowerCase();
  const on = ['تفعيل', 'تشغيل', 'on'].includes(arg);
  const off = ['تعطيل', 'ايقاف', 'إيقاف', 'off'].includes(arg);
  const block = ['حظر', 'block'].includes(arg);
  const reject = ['رفض', 'reject'].includes(arg);
  if (on) { ctx.db.set(ON, 'on'); return ctx.reply('مضاد المكالمات: مفعل.'); }
  if (off) { ctx.db.set(ON, 'off'); return ctx.reply('مضاد المكالمات: معطل.'); }
  if (block) { ctx.db.set(ON, 'on'); ctx.db.set(BLOCK, 'on'); return ctx.reply('مضاد المكالمات: مفعل، وبيقفل المتصل.'); }
  if (reject) { ctx.db.set(ON, 'on'); ctx.db.set(BLOCK, 'off'); return ctx.reply('مضاد المكالمات: مفعل، بيرفض بس من غير حظر.'); }
  const state = ctx.db.get(ON) === 'on' ? 'مفعل' : 'معطل';
  const mode = ctx.db.get(BLOCK) === 'off' ? 'رفض بس' : 'رفض وحظر المتصل';
  return ctx.reply(`مضاد المكالمات: ${state}.\nالإجراء: ${mode}.\nللتفعيل: .مضاد-المكالمات تفعيل\nللتعطيل: .مضاد-المكالمات تعطيل\nحظر: .مضاد-المكالمات حظر | رفض`);
};

handler.command = ['مضاد-المكالمات'];
handler.help = ['مضاد-المكالمات — رفض المكالمات الواردة'];
handler.tags = ['protection'];

export default handler;
