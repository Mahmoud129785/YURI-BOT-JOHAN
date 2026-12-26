

export const section = {
  id: "voice",
  title: "محادثة صوتية",
  body: "محادثة صوتية:",
  commands: [
  ["صوت عصام الشوالي", "معلق كورة"],
  ["صوت حفيظ دراجي", "معلق كورة"],
  ["صوت مدحت شلبي", "معلق مصري"],
  ["صوت أبو فلة", "يوتيوبر"],
  ["صوت Morgan Freeman", "actor & narrator"],
  ["صوت العم", "راجل كبير حكيم"],
  ["صوت Elon Musk", "businessman"],
  ["صوت مياو ليفا", "أنمي"],
  ["صوت Adele", "singer"],
  ["صوت Scarlett Johansson", "actress"]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق17'];
handler.help = ['ق17 — محادثة صوتية'];
handler.tags = ['main'];

export default handler;
