

export const section = {
  id: "developer",
  title: "المطور",
  body: "أوامر المطور:",
  commands: [
  [
    "المطور",
    "معلومات المطور والتواصل"
  ],
  [
    "ضيف",
    "إضافة بلوجن من كود مردود عليه"
  ],
  [
    "امسح",
    "حذف بلوجن"
  ],
  [
    "كشف",
    "بحث في كود البلوجنات"
  ],
  [
    "ملفاتي",
    "قايمة البلوجنات وأحجامها"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق15'];
handler.help = ['ق15 — المطور'];
handler.tags = ['main'];

export default handler;
