

export const section = {
  id: "reactions",
  title: "الرياكشنات",
  body: "الرياكشنات:",
  commands: [
  [
    "صفع",
    "ملصق صفع"
  ],
  [
    "ضحك",
    "ملصق ضحك"
  ],
  [
    "حزن",
    "ملصق حزن"
  ],
  [
    "لطم",
    "ملصق لطم"
  ],
  [
    "لكم",
    "ملصق لكم"
  ],
  [
    "بكاء",
    "ملصق بكاء"
  ],
  [
    "خجل",
    "ملصق خجل"
  ],
  [
    "كف",
    "ملصق كف"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق5'];
handler.help = ['ق5 — الرياكشنات'];
handler.tags = ['main'];

export default handler;
