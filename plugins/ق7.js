
export const section = {
  id: "convert",
  title: "التحويل",
  body: "التحويل:",
  commands: [
  [
    "ملصق",
    "يحول الفيديو أو الصورة لملصق"
  ],
  [
    "لصورة",
    "يحول الملصق لصورة"
  ],
  [
    "لفيديو",
    "يحول الملصق المتحرك لفيديو"
  ],
  [
    "لصوت",
    "يحول الفيديو لصوت — ريكورد أو ملف صوتي"
  ],
  [
    "لرابط",
    "يرفع أي وسائط ويجيب الرابط"
  ],
  [
    "ملصق-صوتي",
    "يحول الفيديو اللي بصوت لملصق صوتي"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق7'];
handler.help = ['ق7 — التحويل'];
handler.tags = ['main'];

export default handler;
