let built = null;
const handler = async (m, ctx) => {
  if (!built) built = ctx.tools.makeTogglePlugin(ctx.tools.ANTI_BY_KEY.get('bad'));
  return built(m, ctx);
};
handler.command = ['مضاد-السب'];
handler.help = ['مضاد-السب'];
handler.tags = ['protection'];

export default handler;
