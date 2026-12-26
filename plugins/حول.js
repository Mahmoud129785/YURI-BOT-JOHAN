

const NAMES = {
  'دولار': 'USD', 'دولار-امريكي': 'USD', 'مصري': 'EGP', 'جنيه': 'EGP', 'جنية': 'EGP', 'جنيه-مصري': 'EGP',
  'ريال': 'SAR', 'سعودي': 'SAR', 'درهم': 'AED', 'اماراتي': 'AED', 'يورو': 'EUR', 'دينار': 'KWD',
  'ليرة': 'TRY', 'باوند': 'GBP', 'استرليني': 'GBP', 'فرنك': 'CHF', 'ين': 'JPY', 'يوان': 'CNY', 'روبل': 'RUB',
  'دولار-كندي': 'CAD', 'دولار-استرالي': 'AUD', 'قطري': 'QAR', 'كويتي': 'KWD', 'عماني': 'OMR', 'بحريتي': 'BHD'
};
const code = (v) => {
  const key = String(v || '').trim().replace(/^ل/, '').replace(/[أإآ]/g, 'ا').toLowerCase();
  return NAMES[key] || String(v || '').trim().toUpperCase();
};
const handler = async (m, ctx) => {
  const parts = String(m.text || '').trim().split(/\s+/).filter(Boolean);
  const amount = Number(parts[0]);
  const from = code(parts[1]);
  const to = code(parts[2]);
  if (!Number.isFinite(amount) || !from || !to) return ctx.reply('الصيغة: .حول 100 USD EGP');
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`, { signal: AbortSignal.timeout(20000) });
    const data = await res.json().catch(() => null);
    const rate = data?.rates?.[to];
    if (!rate) throw new Error('العملة مش معروفة');
    const value = amount * Number(rate);
    return ctx.reply(`${amount} ${from} = ${value.toFixed(2)} ${to}`);
  } catch (error) {
    return ctx.reply(`فشل: ${String(error?.message || error).slice(0, 90)}`);
  }
};

handler.command = ['حول'];
handler.help = ['حول <مبلغ> <من> <إلى> — تحويل عملات'];
handler.tags = ['tools'];

export default handler;
