const MODE = (chat) => `anti:link:mode:${chat}`;
const label = (v) => (v === 'kick' ? 'طرد فوري' : v === 'warn' ? 'تحذير (3 = طرد)' : 'مسح تلقائي');
const KEY = (chat) => `anti:link:${chat}`;
const ANTI = () => ({ key: 'link', cmd: 'مانع-الروابط', name: 'مانع الروابط', scope: 'group' });

const handler = async (m, ctx) => {
  const anti = ctx.tools.ANTI_BY_KEY.get('link') || ANTI();
  if (!m.isGroup) return ctx.reply('الأمر ده للجروبات بس.');
  if (!(m.isOwner || m.isAdmin)) return ctx.reply('الأمر ده للمشرفين بس.');
  const arg = String(ctx.args?.[0] || m.text || '').trim().toLowerCase();
  const on = ['تفعيل', 'تشغيل', 'on', 'enable'].includes(arg);
  const off = ['تعطيل', 'ايقاف', 'إيقاف', 'off', 'disable'].includes(arg);
  const set = ['ضبط', 'set'].includes(arg);
  if (on) {
    ctx.tools.setAnti(ctx.db, anti, m.chat, true);
    if (!ctx.db.get(MODE(m.chat))) ctx.db.set(MODE(m.chat), 'delete');
    return ctx.reply(`مانع الروابط: مفعل، والإجراء ${label(ctx.db.get(MODE(m.chat)))}.`);
  }
  if (off) {
    ctx.tools.setAnti(ctx.db, anti, m.chat, false);
    return ctx.reply('مانع الروابط: معطل.');
  }
  if (set) {
    const map = { مسح: 'delete', حذف: 'delete', delete: 'delete', تحذير: 'warn', warn: 'warn', طرد: 'kick', kick: 'kick' };
    const act = map[String(ctx.args?.[1] || '').trim().toLowerCase()];
    if (!act) return ctx.reply('اختار: مسح أو تحذير أو طرد.\nمثال: .مانع-الروابط ضبط تحذير');
    ctx.tools.setAnti(ctx.db, anti, m.chat, true);
    ctx.db.set(MODE(m.chat), act);
    return ctx.reply(`مانع الروابط: مفعل، والإجراء ${label(act)}.`);
  }
  const state = ctx.tools.isAntiOn(ctx.db, anti, m.chat) ? 'مفعل' : 'معطل';
  return ctx.reply(`مانع الروابط: ${state}.\nالإجراء: ${label(ctx.db.get(MODE(m.chat)) || 'delete')}.\nللتفعيل: .مانع-الروابط تفعيل\nللتعطيل: .مانع-الروابط تعطيل\nللإجراء: .مانع-الروابط ضبط مسح | تحذير | طرد\nبيحذف أي لينك، ورسايل الأوامر مستثناة.`);
};

handler.command = ['مانع-الروابط', 'منع-الروابط', 'مانع-روابط-التواصل'];
handler.help = ['مانع-الروابط — يمنع أي لينك في الجروب'];
handler.tags = ['protection'];

export default handler;
