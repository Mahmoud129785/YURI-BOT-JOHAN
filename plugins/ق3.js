

export const section = {
  id: "riva-games",
  title: "الألعاب",
  body: "الألعاب:",
  commands: [
  [
    "سؤال",
    "لغز والجواب بالرد"
  ],
  [
    "اكس",
    "لعبة إكس أو"
  ],
  [
    "احزر",
    "خمّن شخصية الأنمي من الصورة"
  ],
  [
    "عين",
    "خمّن شخصية الأنمي من العين"
  ],
  [
    "كورة",
    "خمّن لاعب الكورة من الصورة"
  ],
  [
    "احزر-عاصمة",
    "خمّن عاصمة الدولة"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق3'];
handler.help = ['ق3 — الألعاب'];
handler.tags = ['main'];

export default handler;
