

export const section = {
  id: "admin",
  title: "المشرفين",
  body: "أوامر المشرفين:",
  commands: [
  [
    "كتم",
    "كتم عضو (رد أو منشن)"
  ],
  [
    "طرد",
    "طرد عضو من الجروب"
  ],
  [
    "ترقية",
    "ترقية عضو لمشرف"
  ],
  [
    "تخفيض",
    "تخفيض مشرف لعضو"
  ],
  [
    "جروب",
    "إعدادات الجروب"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق1'];
handler.help = ['ق1 — المشرفين'];
handler.tags = ['main'];

export default handler;
