

const KEY = { روابط: 'protect:links', اباحية: 'protect:nsfw', 'إباحية': 'protect:nsfw', nsfw: 'protect:nsfw', links: 'protect:links' };

const handler = async (m, ctx) => {
  const args = (m.args || []).map((a) => String(a).trim());
  const what = KEY[args[0]];
  const action = args[1];
  const chat = m.chat;
  const state = (key) => (ctx.db.get(`${key}:${chat}`, 1) !== 0 ? 'شغال' : 'مقفول');

  if (!what || !['تشغيل', 'ايقاف', 'إيقاف', 'وقف', 'حالة'].includes(action)) {
    return ctx.reply([
      'حماية الجروب:',
      `الروابط: ${state('protect:links')}`,
      `الإباحية: ${state('protect:nsfw')}`,
      '',
      'للتغيير: حماية روابط تشغيل / حماية روابط ايقاف',
      'حماية اباحية تشغيل / حماية اباحية ايقاف'
    ].join('\n'));
  }
  if (action === 'حالة') return ctx.reply(`الروابط: ${state(what)} · الإباحية: ${state('protect:nsfw')}`);

  const on = action === 'تشغيل' ? 1 : 0;
  ctx.db.set(`${what}:${chat}`, on);
  const label = what === 'protect:links' ? 'مضاد الروابط' : 'مضاد الإباحية';
  return ctx.reply(`${label} بقى ${on ? 'شغال' : 'مقفول'} في الجروب ده.`);
};

handler.command = ['حماية'];
handler.help = ['حماية — مضاد الروابط والإباحية'];
handler.tags = ['admin'];
handler.adminOnly = true;
handler.groupOnly = true;

export default handler;
