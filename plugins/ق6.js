

export const section = {
  id: "stickers",
  title: "الملصقات",
  body: "الملصقات:",
  commands: [
  [
    "ملصقات",
    "ملصقات من بحث: .ملصقات <كلمة> | <العدد>"
  ],
  [
    "حزمة",
    "حزمة ملصقات: .حزمة <كلمة>"
  ],
  [
    "حزمة-متحركة",
    "ملصقات متحركة: .حزمة-متحركة <كلمة> [العدد]"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق6'];
handler.help = ['ق6 — الملصقات'];
handler.tags = ['main'];

export default handler;
