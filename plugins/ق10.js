

export const section = {
  id: "ai",
  title: "الذكاء",
  body: "أوامر الذكاء الاصطناعي:",
  commands: [
  [
    "gpt",
    "اسأل GPT (بيدعم الصور)"
  ],
  [
    "claude",
    "اسأل Claude"
  ],
  [
    "gpt6",
    "اسأل GPT-6"
  ],
  [
    "deepseek",
    "اسأل DeepSeek"
  ],
  [
    "glm",
    "اسأل GLM"
  ],
  [
    "qwen",
    "اسأل Qwen"
  ],
  [
    "gemma",
    "اسأل Gemma"
  ],
  [
    "gptoss",
    "اسأل GPT-OSS"
  ],
  [
    "llama33",
    "اسأل Llama 3.3"
  ],
  [
    "minimax",
    "اسأل MiniMax (بيدعم الصور)"
  ]
]
};

const handler = (m, ctx) => {
  const { renderSection } = ctx.sections;
  return renderSection(section, m, ctx);
};
handler.command = ['ق10'];
handler.help = ['ق10 — الذكاء'];
handler.tags = ['main'];

export default handler;
