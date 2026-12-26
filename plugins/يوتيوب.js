

const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const handler = async (m, ctx) => {
  const { QUALITIES, sessionId, setSession, ytIdFrom, ytInfo, ytSearch } = ctx.media;
  const text = String(m.text || '').trim();
  if (!text) return ctx.reply('اكتب لينك أو اسم الفيديو: .يوتيوب <لينك أو اسم>');
  try {
    const id = ytIdFrom(text);
    if (id) {
      const info = await ytInfo(id);
      setSession(sessionId(m), { kind: 'youtube', videoId: id, title: info.title });
      return ctx.choices({
                title: short(info.title, 60),
        body: 'اختار الجودة:',
        options: QUALITIES.map((quality) => ({ id: `.يوتيوب-جودة ${quality.name}`, label: quality.label }))
      });
    }
    const results = await ytSearch(text, 8);
    if (!results.length) return ctx.reply('مفيش نتايج للبحث ده.');
    setSession(sessionId(m), { kind: 'youtube-search', items: results });
    return ctx.choices({
            title: `نتايج: ${short(text, 40)}`,
      body: 'اختار فيديو:',
      options: results.map((video, index) => ({ id: `.يوتيوب-اختيار ${index + 1}`, label: short(video.title, 50) }))
    });
  } catch (error) {
    return ctx.reply(`فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['يوتيوب'];
handler.help = ['يوتيوب <لينك أو اسم> — تحميل فيديو أو صوت'];
handler.tags = ['download'];

export default handler;
