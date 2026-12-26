

export const section = {
  id: "members",
  title: "الأعضاء",
  body: "أوامر الأعضاء:",
  commands: [
  [
    "تست",
    "تأكد إن البوت شغال"
  ],
  [
    "الوقت",
    "الساعة والتاريخ"
  ],
  [
    "رسايل",
    "عدد رسايلك في الجروب"
  ],
  [
    "بنج",
    "سرعة استجابة البوت"
  ],
  [
      "ازرار",
      "تغيير شكل الأزرار"
    ],
  [
    "حقوق",
    "حقوق البوت والمطور"
  ],
  [
    "تنصيب",
    "خطوات التنصيب وكود الربط"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق16'];
handler.help = ['ق16 — الأعضاء'];
handler.tags = ['main'];

export default handler;
