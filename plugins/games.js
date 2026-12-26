

const TIMEOUT = 60000;
const POINTS = 2000;
const ATTEMPTS = 2;
const BASE = 'https://raw.githubusercontent.com/SungReved/games/main/Src';

const SOURCES = {
  احزر: `${BASE}/احزر.json`,
  عين: `${BASE}/عين.json`,
};

const PROMPTS = {
  احزر: 'دي صورة شخصية أنمي. مين الشخصية؟',
  عين: 'دي عين شخصية أنمي. مين الشخصية؟',
};

const CAPITALS_FILE = new URL('../data/عواصم.json', import.meta.url);

const games = new Map();

const pick = (list) => list[Math.floor(Math.random() * list.length)];

const shuffle = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const handler = async (m, ctx) => {

  const chatJid = (typeof m.chat === 'string' ? m.chat : (m.chat?.jid || ctx.chat?.jid)) || m.key?.remoteJid;
  const who = (typeof m.sender === 'string' ? m.sender : (m.sender?.lid || m.sender?.jid)) || 'unknown';
  const commandName = typeof m.command === 'string' ? m.command : (m.commandObj?.name || m.command?.name);
  const rawText = String(m.body ?? m.text ?? '');
  const tap = rawText.match(/^\s*game:(\d+)\s*$/);
  const response = tap ? `game:${tap[1]}` : String(m.response?.id || (typeof m.response === 'string' ? m.response : '') || '');

  if (response.startsWith('game:')) {
    const active = games.get(chatJid);
    if (!active) return false;
    const index = Number(response.split(':')[1]);
    if (!Number.isInteger(index) || index < 1 || index > active.options.length) return false;
    const answer = active.options[index - 1];
    if (answer === active.correct) {
      clearTimeout(active.timer);
      games.delete(chatJid);
      const total = ctx.db.add(`points:${chatJid}:${who}`, POINTS);
      await ctx.reply(`إجابة صح. خدت ${POINTS} نقطة، ورصيدك ${total}.`);
      return true;
    }
    active.attempts -= 1;
    if (active.attempts <= 0) {
      clearTimeout(active.timer);
      games.delete(chatJid);
      await ctx.reply(`الإجابة الصح: ${active.correct}.`);
      return true;
    }
    await ctx.reply(`غلط. فاضل ${active.attempts} محاولة.`);
    return true;
  }

  const name = commandName;
  if (!SOURCES[name] && name !== 'احزر-عاصمة') return false;

  if (games.get(chatJid)) {
    await ctx.reply('فيه لعبة شغالة. خلّصها الأول.');
    return true;
  }

  let data;
  try {
    if (name === 'احزر-عاصمة') {
      const { readFile } = await import('node:fs/promises');
      data = JSON.parse(await readFile(CAPITALS_FILE, 'utf8'));
    } else {
      const res = await fetch(SOURCES[name]);
      if (!res.ok) throw new Error(`source ${res.status}`);
      data = await res.json();
    }
  } catch {
    await ctx.reply('مقدرتش أجيب بيانات اللعبة دلوقتي.');
    return true;
  }
  if (!Array.isArray(data) || !data.length) {
    await ctx.reply('مقدرتش أجيب بيانات اللعبة دلوقتي.');
    return true;
  }

  const item = pick(data);
  const isCapitals = name === 'احزر-عاصمة';
  const correct = isCapitals ? item?.response : item?.name;
  if (!correct || (!isCapitals && !item?.img)) {
    await ctx.reply('مقدرتش أجيب بيانات اللعبة دلوقتي.');
    return true;
  }

  const style = typeof ctx.buttonStyle === 'function' ? ctx.buttonStyle() : ctx.buttonStyle;
  const optionCount = style === 'floating' ? 3 : 4;
  const options = [correct];
  let guard = 0;
  while (options.length < optionCount && guard < 400) {
    guard += 1;
    const other = isCapitals ? pick(data)?.response : pick(data)?.name;
    if (other && !options.includes(other)) options.push(other);
  }
  if (options.length < optionCount) {
    await ctx.reply('مقدرتش أجهز الاختيارات.');
    return true;
  }
  const shuffled = shuffle(options);

  const prompt = isCapitals ? `عاصمة ${item.question} إيه؟` : PROMPTS[name];
  await ctx.choices({
    title: name,
    body: `${prompt}\nعندك ${TIMEOUT / 1000} ثانية و${ATTEMPTS} محاولات.`,
    footer: `الجائزة ${POINTS} نقطة`,
    ...(isCapitals ? {} : { image: item.img }),
    options: shuffled.map((option, index) => ({ id: `game:${index + 1}`, label: option }))
  });

  games.set(chatJid, {
    game: name,
    correct,
    options: shuffled,
    attempts: ATTEMPTS,
    timer: setTimeout(() => {
      const still = games.get(chatJid);
      if (still && still.correct === correct) {
        games.delete(chatJid);
        ctx.reply(`الوقت خلص. الإجابة الصح: ${correct}.`).catch(() => {});
      }
    }, TIMEOUT)
  });
  return true;
};

handler.command = ['احزر', 'عين', 'احزر-عاصمة'];
handler.response = true;

handler.onMessage = handler;
handler.help = ['احزر — خمّن شخصية الأنمي', 'عين — خمّن الشخصية من العين', 'احزر-عاصمة — خمّن عاصمة الدولة'];
handler.tags = ['games'];

export default handler;
