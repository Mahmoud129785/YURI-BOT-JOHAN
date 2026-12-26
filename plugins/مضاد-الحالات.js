const MODE = (chat) => `anti:status:mode:${chat}`;
const label = (v) => (v === 'kick' ? 'طرد فوري' : v === 'warn' ? 'تحذير (3 = طرد)' : 'مسح تلقائي');

let __built = null;
const getBase = (ctx) => {
  if (!__built) __built = ctx.tools.makeTogglePlugin(ctx.tools.ANTI_BY_KEY.get('status'), {
  extraLines: (ctx, m) => [`الإجراء: ${label(ctx.db.get(MODE(m.chat)) || 'delete')}`, 'للإجراء: .مضاد-الحالات ضبط مسح | تحذير | طرد'],
});
  return __built;
};

const wrapped = async (m, ctx) => {
  const arg = String(ctx.args?.[0] || m.text || '').trim().toLowerCase();
  if (['ضبط', 'set'].includes(arg)) {
    if (!m.isGroup) return ctx.reply('الأمر ده للجروبات بس.');
    if (!(m.isOwner || m.isAdmin)) return ctx.reply('الأمر ده للمشرفين بس.');
    const act = String(ctx.args?.[1] || '').trim().toLowerCase();
    const map = { مسح: 'delete', حذف: 'delete', delete: 'delete', تحذير: 'warn', warn: 'warn', طرد: 'kick', kick: 'kick' };
    if (!map[act]) return ctx.reply('اختار: مسح أو تحذير أو طرد.\nمثال: .مضاد-الحالات ضبط تحذير');
    ctx.db.set(`anti:status:${m.chat}`, 'on');
    ctx.db.set(MODE(m.chat), map[act]);
    return ctx.reply(`مضاد الحالات والستوري: مفعل، والإجراء ${label(map[act])}.`);
  }
  return getBase(ctx)(m, ctx);
};
wrapped.command = ['مضاد-الحالات', 'مضاد-ستوري', 'مضاد-حالة-الواتساب'];
wrapped.help = ['مضاد-الحالات — مضاد الحالات والستوري'];
wrapped.tags = ['protection'];

export default wrapped;
