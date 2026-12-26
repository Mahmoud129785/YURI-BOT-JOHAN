

export const section = {
  id: "generate",
  title: "التوليد",
  body: "التوليد:",
  commands: [
  [
    "تعديل-صورة",
    "تعديل صورة بالذكاء الاصطناعي"
  ],
  [
    "توليد",
    "توليد صورة من وصف (Flux / Nano Banana / Duck)"
  ],
  [
    "توليد-فيديو",
    "توليد فيديو من وصف (محرك 1 أو 2)"
  ]
]
};

section.picker = {
  label: 'اختار التوليد',
  rows: [
    ['تعديل-صورة', 'تعديل صورة بالذكاء الاصطناعي'],
    ['توليد', 'توليد صورة من وصف'],
    ['توليد-فيديو', 'توليد فيديو من وصف']
  ]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق8'];
handler.help = ['ق8 — التوليد'];
handler.tags = ['main'];

export default handler;
