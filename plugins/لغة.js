
const OPTIONS = [
  ['ar', 'عربي'],
  ['en', 'English']
];

const handler = async (m, ctx) => {
  const { LANG_LABELS, normalizeLang, t: translate } = ctx.tools;
  const lang = ctx.lang === 'en' ? 'en' : 'ar';
  const tr = (key) => (typeof ctx.t === 'function' ? ctx.t(key) : translate(lang, key));

  if (m.command === 'لغتي') {
    return ctx.reply(tr('lang.current'));
  }

  const arg = String(m.text || '').trim();
  if (!arg) {
    return ctx.choices({
      title: tr('lang.title'),
      body: tr('lang.pick'),
      options: OPTIONS.map(([id, label]) => ({ id: `.لغة ${id}`, label, description: LANG_LABELS[id] }))
    });
  }

  const picked = normalizeLang(arg);
  if (!picked) return ctx.reply(tr('lang.bad'));

  ctx.db.set('lang', picked);
  ctx.db.flush?.();
  return ctx.reply(translate(picked, 'lang.done'));
};

handler.command = ['لغة', 'لغتي', 'language'];
handler.help = ['لغة — تغيير لغة البوت (عربي / English)', 'لغتي — عرض لغة البوت الحالية'];
handler.ownerOnly = true;
handler.hidden = true;
handler.tags = ['main'];

export default handler;
