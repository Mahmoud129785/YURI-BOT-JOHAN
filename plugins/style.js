const STYLES = [
  ['single_select', 'قائمة منسدلة', 'اختار من لستة منسدلة'],
  ['reply', 'أزرار ردود', 'أزرار جوّه الرسالة'],
  ['floating', 'أزرار عائمة', 'أزرار تحت الرسالة'],
  ['text', 'بدون أزرار', 'رسالة نص عادية']
];

const LABELS = Object.fromEntries(STYLES.map(([id, label]) => [id, label]));
const DESCS = Object.fromEntries(STYLES.map(([id, , desc]) => [id, desc]));
const WORDS = { single_select: 'منسدلة', reply: 'ردود', floating: 'عائمة', text: 'نص' };

const EN_LABELS = {
  single_select: 'Dropdown list',
  reply: 'Reply buttons',
  floating: 'Floating buttons',
  text: 'No buttons'
};

const ALIASES = {
  منسدلة: 'single_select',
  قائمة: 'single_select',
  اختيار: 'single_select',
  رد: 'reply',
  ردود: 'reply',
  عائمة: 'floating',
  عايمة: 'floating',
  عائم: 'floating',
  عايم: 'floating',
  single_select: 'single_select',
  reply: 'reply',
  floating: 'floating',
  text: 'text',
  بدون: 'text',
  نص: 'text'
};

const handler = async (m, ctx) => {
  const { t: translate } = ctx.tools;
  const name = m.command;
  const arg = (m.text || '').trim();
  const lang = ctx.lang === 'en' ? 'en' : 'ar';
  const tr = (key) => (typeof ctx.t === 'function' ? ctx.t(key) : translate(lang, key));
  const nameOf = (id) => (lang === 'en' ? EN_LABELS[id] || id : LABELS[id] || id);
  const current = nameOf(ctx.buttonStyle);

  if (name === 'ستايلي') {
    return ctx.reply(`${tr('style.current')}: ${current}`);
  }

  if (!arg) {
    return ctx.choices({
      body: `${tr('style.pick')}\n${tr('style.current')}: ${current}`,
      title: tr('style.title'),
      options: STYLES.map(([id, label, desc]) => ({
        id: lang === 'en' ? `.ستايل ${id}` : `.ستايل ${WORDS[id]}`,
        label: lang === 'en' ? EN_LABELS[id] : label,
        description: lang === 'en' ? EN_LABELS[id] : desc
      }))
    });
  }

  const style = LABELS[arg] ? arg : ALIASES[arg];
  if (!style) {
    const names = STYLES.map(([id, label]) => (lang === 'en' ? EN_LABELS[id] : label)).join(' · ');
    return ctx.reply(`${tr('style.bad')}. المتاح: ${names}`);
  }

  ctx.db.set('style', style);
  for (const key of Object.keys(ctx.db.all?.('style:') || {})) ctx.db.delete(key);
  ctx.db.flush?.();
  return ctx.reply(`${tr('style.done')}: ${nameOf(style)}`);
};

handler.command = ['ستايل', 'ستايلي', 'ازرار', 'أزرار'];
handler.help = ['ازرار — تغيير شكل أزرار البوت'];
handler.tags = ['main'];

export default handler;
