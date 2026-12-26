
const COUNTRIES = {
  'مصر': [26.8206, 30.8025],
  'السعودية': [23.8859, 45.0792],
  'اليمن': [15.5527, 48.5164],
  'العراق': [33.2232, 43.6793],
  'الأردن': [30.5852, 36.2384],
  'الجزائر': [28.0339, 1.6596],
  'المغرب': [31.7917, -7.0926],
  'تونس': [33.8869, 9.5375],
  'ليبيا': [26.3351, 17.2283],
  'فلسطين': [31.9522, 35.2332],
  'سوريا': [34.8021, 38.9968],
  'تركيا': [38.9637, 35.2433],
  'فرنسا': [46.6034, 1.8883],
  'ألمانيا': [51.1657, 10.4515],
  'إيطاليا': [41.8719, 12.5674],
  'إسبانيا': [40.4637, -3.7492],
  'أمريكا': [37.0902, -95.7129],
  'البرازيل': [-14.235, -51.9253],
  'اليابان': [36.2048, 138.2529]
};

const toRad = (value) => (value * Math.PI) / 180;

const distance = (a, b) => {
  const [lat1, lon1] = a;
  const [lat2, lon2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

const handler = async (m, ctx) => {
  const parts = String(m.text || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return ctx.reply('الصيغة: .مسافة مصر السعودية');
  const first = COUNTRIES[parts[0]];
  const second = COUNTRIES[parts[1]];
  if (!first || !second) return ctx.reply('الدولة مش في القايمة. المتاح: ' + Object.keys(COUNTRIES).slice(0, 12).join('، '));
  const km = distance(first, second);
  return ctx.reply(`${parts[0]} و${parts[1]}: ${Math.round(km)} كم`);
};

handler.command = ['مسافة'];
handler.help = ['مسافة <دولة> <دولة> — المسافة بالكيلومتر'];
handler.tags = ['tools'];

export default handler;
