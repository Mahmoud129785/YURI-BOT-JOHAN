

export const section = {
  id: "fun",
  title: "الترفيه",
  body: "الترفيه:",
  commands: [
  [
    "هل",
    "سؤال وجواب عشوائي"
  ],
  [
    "جمال",
    "نسبة الجمال"
  ],
  [
    "ذكاء",
    "نسبة الذكاء"
  ],
  [
    "غباء",
    "نسبة الغباء"
  ],
  [
    "رجولتي",
    "نسبة الرجولة"
  ],
  [
    "كذبي",
    "نسبة الكذب"
  ],
  [
    "شبهي",
    "أقرب عضو ليك"
  ],
  [
    "طلاق",
    "عضوين عشوائيين"
  ],
  [
    "اعدام",
    "عضو عشوائي"
  ],
  [
    "نرد",
    "صورة نرد"
  ],
  [
    "ميمز",
    "صورة ميمز"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق4'];
handler.help = ['ق4 — الترفيه'];
handler.tags = ['main'];

export default handler;
