let built = null;
const handler = async (m, ctx) => {
  if (!built) built = ctx.tools.makeTogglePlugin(ctx.tools.ANTI_BY_KEY.get('spam'), { aliases: ['منع-السبام'] });
  return built(m, ctx);
};
handler.command = ['مضاد-الاسبام', 'منع-السبام'];
handler.help = ['مضاد-الاسبام'];
handler.tags = ['protection'];

export default handler;
