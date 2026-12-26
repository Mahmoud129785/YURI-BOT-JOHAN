const handler = async (m, ctx) => {
  const ms = m.timing.contextMs.toFixed(2);
  const fallback = `السرعة: ${ms} مللي ثانية`;
  const rich = ctx.meta.rich().text("بنج").table([["البند", "القيمة"], ["السرعة", `${ms} مللي ثانية`]]);
  return ctx.meta.send(rich, { fallback });
};

handler.command = ["بنج"];
handler.help = ["بنج — سرعة البوت"];
handler.tags = ["main"];

export default handler;
