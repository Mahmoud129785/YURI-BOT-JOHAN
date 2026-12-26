const ACTION = (chat) => `anti:bot:action:${chat}`;

let __built = null;
const getBase = (ctx) => {
  if (!__built) __built = ctx.tools.makeTogglePlugin(ctx.tools.ANTI_BY_KEY.get('bot'), {
  extraLines: (ctx, m) => [`الإجراء: ${ctx.db.get(ACTION(m.chat)) === 'warn' || !ctx.db.get(ACTION(m.chat)) ? 'تحذير (3 = طرد)' : 'طرد مباشر'}`, 'للإجراء: .مضاد-البوتات ضبط تحذير | طرد'],
});
  return __built;
};;

const wrapped = async (m, ctx) => {
  const arg = String(ctx.args?.[0] || m.text || '').trim().toLowerCase();
  if (['ضبط', 'set'].includes(arg)) {
    if (!m.isGroup) return ctx.reply('الأمر ده للجروبات بس.');
    if (!(m.isOwner || m.isAdmin)) return ctx.reply('الأمر ده للمشرفين بس.');
    const act = String(ctx.args?.[1] || '').trim().toLowerCase();
    const map = { تحذير: 'warn', warn: 'warn', طرد: 'kick', kick: 'kick' };
    if (!map[act]) return ctx.reply('اختار: تحذير أو طرد.\nمثال: .مضاد-البوتات ضبط طرد');
    ctx.db.set(`anti:bot:${m.chat}`, 'on');
    ctx.db.set(ACTION(m.chat), map[act]);
    return ctx.reply(`مضاد البوتات: مفعل، والإجراء ${map[act] === 'kick' ? 'طرد مباشر' : 'تحذير (3 = طرد)'}.`);
  }
  return getBase(ctx)(m, ctx);
};
wrapped.command = ['مضاد-البوتات'];
wrapped.help = ['مضاد-البوتات'];
wrapped.tags = ['protection'];

export default wrapped;
