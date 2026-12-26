
const KEY = 'protect:nsfw:';
const DEFAULT_ON = true;

const current = (ctx, chat) => ctx.db.get(KEY + chat, DEFAULT_ON ? 1 : 0) !== 0;

const handler = async (m, ctx) => {
  if (!m.isGroup) return ctx.reply('الأمر ده للجروبات بس.');
  if (!(m.isOwner || m.isAdmin)) return ctx.reply('الأمر ده للمشرفين بس.');
  const action = String(m.text || '').trim();
  const on = current(ctx, m.chat);
  const state = on ? 'مفعل' : 'معطل';
  if (!action) return ctx.reply(`منع الصور الإباحية: ${state}.\nللتفعيل: .منع-الاباحي تفعيل\nللتعطيل: .منع-الاباحي تعطيل`);
  if (['تفعيل', 'on', 'تشغيل'].includes(action)) {
    ctx.db.set(KEY + m.chat, 1);
    return ctx.reply('منع الصور الإباحية: مفعل.');
  }
  if (['تعطيل', 'off', 'ايقاف', 'إيقاف'].includes(action)) {
    ctx.db.set(KEY + m.chat, 0);
    return ctx.reply('منع الصور الإباحية: معطل.');
  }
  return ctx.reply(`الحالة الحالية: ${state}.\nاستخدم: تفعيل أو تعطيل أو الحالة.`);
};

handler.command = ['منع-الاباحي'];
handler.help = ['منع-الاباحي — منع الصور الإباحية'];
handler.tags = ['tools'];

export default handler;
