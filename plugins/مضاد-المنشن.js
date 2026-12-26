const ACTION = (chat) => `anti:tag:action:${chat}`;

let __built = null;
const getBase = (ctx) => {
  if (!__built) __built = ctx.tools.makeTogglePlugin(ctx.tools.ANTI_BY_KEY.get('tag'), {
  aliases: ['مضاد-منشن-جماعي'],
  extraLines: (ctx, m) => [`الإجراء: ${ctx.db.get(ACTION(m.chat)) === 'kick' ? 'حذف وطرد' : 'حذف الرسالة'}`, 'للإجراء: .مضاد-المنشن ضبط حذف | طرد'],
});
  return __built;
};

const base = (m, ctx) => getBase(ctx)(m, ctx);
const wrapped = async (m, ctx) => {
  const arg = String(ctx.args?.[0] || m.text || '').trim().toLowerCase();
  if (['ضبط', 'set'].includes(arg)) {
    if (!m.isGroup) return ctx.reply('الأمر ده للجروبات بس.');
    if (!(m.isOwner || m.isAdmin)) return ctx.reply('الأمر ده للمشرفين بس.');
    const act = String(ctx.args?.[1] || '').trim().toLowerCase();
    const map = { حذف: 'delete', delete: 'delete', طرد: 'kick', kick: 'kick' };
    if (!map[act]) return ctx.reply('اختار: حذف أو طرد.\nمثال: .مضاد-المنشن ضبط طرد');
    ctx.db.set(`anti:tag:${m.chat}`, 'on');
    ctx.db.set(ACTION(m.chat), map[act]);
    return ctx.reply(`مضاد المنشن: مفعل، والإجراء ${map[act] === 'kick' ? 'حذف وطرد' : 'حذف الرسالة'}.`);
  }
  return getBase(ctx)(m, ctx);
};
wrapped.command = ['مضاد-المنشن'];
wrapped.help = ['مضاد-المنشن'];
wrapped.tags = ['protection'];

export default wrapped;
