
export const section = {
  id: 'watching',
  title: 'المشاهدة',
  body: 'المشاهدة:',
  commands: [
    ['ويتشر', 'بحث وتحميل أنمي'],
    ['فيلم', 'بحث وتحميل أفلام'],
    ['مانجا', 'بحث وقراءة مانجا'],
    ['مانهوا', 'بحث وقراءة مانهوا']
  ]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق18'];
handler.help = ['ق18 — المشاهدة'];
handler.tags = ['main'];

export default handler;
