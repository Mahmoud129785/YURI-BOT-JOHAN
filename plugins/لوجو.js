


let __lib = null;
const stretch = (...a) => __lib.decor.stretch(...a);

const SHAPES = {
  'أجنحة': 'https://en.ephoto360.com/angel-wing-effect-329.html',
  'ألوان_زاهية': 'https://en.ephoto360.com/create-colorful-neon-light-text-effects-online-797.html',
  'ألوان_مائية': 'https://en.ephoto360.com/create-a-watercolor-text-effect-online-655.html',
  'أمونج_أس': 'https://en.ephoto360.com/create-a-cover-image-for-the-game-among-us-online-762.html',
  'بلاك_بنك': 'https://en.ephoto360.com/online-blackpink-style-logo-maker-effect-711.html',
  'تدرج_لوني': 'https://en.ephoto360.com/create-3d-gradient-text-effect-online-600.html',
  'تكسير_بكسل': 'https://en.ephoto360.com/create-pixel-glitch-text-effect-online-769.html',
  'توهج_متقدم': 'https://en.ephoto360.com/advanced-glow-effects-74.html',
  'توهج_نيون': 'https://en.ephoto360.com/create-impressive-neon-glitch-text-effects-online-768.html',
  'ذهب': 'https://en.ephoto360.com/create-a-luxury-gold-text-effect-online-594.html',
  'رسوم_كرتونية': 'https://en.ephoto360.com/create-a-cartoon-style-graffiti-text-effect-online-668.html',
  'رمل': 'https://en.ephoto360.com/write-in-sand-summer-beach-online-576.html',
  'سحب': 'https://en.ephoto360.com/write-text-effect-clouds-in-the-sky-online-619.html',
  'شاطئ': 'https://en.ephoto360.com/write-in-sand-summer-beach-online-free-595.html',
  'شعار_بلاك_بنك': 'https://en.ephoto360.com/create-blackpink-logo-online-free-607.html',
  'صانع_شعار': 'https://en.ephoto360.com/free-bear-logo-maker-online-673.html',
  'علم_أمريكا': 'https://en.ephoto360.com/free-online-american-flag-3d-text-effect-generator-725.html',
  'علم_نيجيريا': 'https://en.ephoto360.com/nigeria-3d-flag-text-effect-online-free-753.html',
  'غرافيتي': 'https://en.ephoto360.com/graffiti-color-199.html',
  'مجرة': 'https://en.ephoto360.com/create-galaxy-wallpaper-mobile-online-528.html',
  'مجرة_شعار': 'https://en.ephoto360.com/create-galaxy-style-free-name-logo-438.html',
  'مطر': 'https://en.ephoto360.com/foggy-rainy-text-effect-75.html',
  'ملكي': 'https://en.ephoto360.com/royal-text-effect-online-free-471.html',
  'ميزان_موسيقي': 'https://en.ephoto360.com/music-equalizer-text-effect-259.html',
  'ناروتو': 'https://en.ephoto360.com/naruto-shippuden-logo-style-text-effect-online-808.html',
  'نجوم': 'https://en.ephoto360.com/stars-night-online-1-85.html',
  'نص_تحت_الماء': 'https://en.ephoto360.com/3d-underwater-text-effect-online-682.html',
  'نص_طباعي': 'https://en.ephoto360.com/create-typography-text-effect-on-pavement-online-774.html',
  'نص_على_زجاج': 'https://en.ephoto360.com/write-text-on-wet-glass-online-589.html',
  'نص_متوهج': 'https://en.ephoto360.com/create-glowing-text-effects-online-706.html',
  'نص_مشوه': 'https://en.ephoto360.com/create-digital-glitch-text-effects-online-767.html',
  'نص_ممحو': 'https://en.ephoto360.com/create-eraser-deleting-text-effect-online-717.html',
  'نمط_1917': 'https://en.ephoto360.com/1917-style-text-effect-523.html',
  'نيون_مجرة': 'https://en.ephoto360.com/making-neon-light-text-effect-with-galaxy-style-521.html',
  'نيون_ملون': 'https://en.ephoto360.com/create-multicolored-neon-light-signatures-591.html',
  'هولوغرام': 'https://en.ephoto360.com/free-create-a-3d-hologram-text-effect-441.html',
  'ورق_مقطع': 'https://en.ephoto360.com/multicolor-3d-paper-cut-style-text-effect-658.html',
};

const NAMES = Object.keys(SHAPES);

const PAGE = 25;

function showPage(ctx) {
  const options = NAMES.map((n) => ({ id: `.لوجو ${n}`, label: stretch(n), description: `.لوجو ${n} الاسم` }));
  return ctx.choices({
    title: 'اللوجوهات',
    body: `اختار الشكل، وبعدها اكتب الاسم:\n.لوجو <الشكل> <الاسم>\nالأشكال: ${NAMES.length}`,
    options
  });
}

const handler = async (m, ctx) => {
  __lib = ctx;
  const { ephoto } = ctx.media;
  const args = String(m.text || '').trim().split(/\s+/).filter(Boolean);
  const cmdShape = m.command === 'سحب_سما' ? 'سحب' : m.command;
  const isMenu = !SHAPES[cmdShape] || cmdShape === 'لوجو';
  const first = args[0];
  const isPage = /^\d+$/.test(String(first || ''));

  if (isMenu && (isPage || !first)) return showPage(ctx);

  const shape = isMenu ? first : cmdShape;
  const name = (isMenu ? args.slice(1) : args).join(' ').trim();

  if (!SHAPES[shape]) {
    return ctx.reply(`الشكل "${shape}" مش موجود.\nالأشكال المتاحة (${NAMES.length}): ${NAMES.join(' | ')}`);
  }

  if (!name) return ctx.reply(`اكتب الاسم بعد الشكل.\nمثال: .لوجو ${shape} Johan`);

  await ctx.reply('جاري صناعة اللوجو...');
  try {
    const url = await ephoto(SHAPES[shape], name);
    return await ctx.image({ url });
  } catch (error) {
    return ctx.reply(`مش قادر أعمل اللوجو دلوقتي: ${String(error?.message || error).slice(0, 100)}`);
  }
};

handler.command = ['لوجو', 'أجنحة', 'ألوان_زاهية', 'ألوان_مائية', 'أمونج_أس', 'بلاك_بنك', 'تدرج_لوني', 'تكسير_بكسل', 'توهج_متقدم', 'توهج_نيون', 'ذهب', 'رسوم_كرتونية', 'رمل', 'سحب_سما', 'شاطئ', 'شعار_بلاك_بنك', 'صانع_شعار', 'علم_أمريكا', 'علم_نيجيريا', 'غرافيتي', 'مجرة', 'مجرة_شعار', 'مطر', 'ملكي', 'ميزان_موسيقي', 'ناروتو', 'نجوم', 'نص_تحت_الماء', 'نص_طباعي', 'نص_على_زجاج', 'نص_متوهج', 'نص_مشوه', 'نص_ممحو', 'نمط_1917', 'نيون_مجرة', 'نيون_ملون', 'هولوغرام', 'ورق_مقطع'];
handler.help = ['لوجو — كل أشكال اللوجو (بدون وسيط: قايمة الأشكال)'];
handler.tags = ['tools'];

export default handler;
