
let __lib = null;
const header = (...a) => __lib.decor.header(...a);
const footer = (...a) => __lib.decor.footer(...a);
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const fs = await import('node:fs/promises');
const path = await import('node:path');

const API = 'https://api.vexeldev.bond';
const IDLE_MS = 10 * 60 * 1000;

const VOICES = [
  { id: '5b67899dc9a34685ae09c94c890a606f', name: 'عصام الشوالي', desc: 'معلق كرة قدم — صوت رجولي عميق' },
  { id: 'd1e9fc34d3704984a9a25c1b3ea4f091', name: 'حفيظ دراجي', desc: 'معلق — رجولي هادي' },
  { id: '17a0c94ea4d4477290805410461a599f', name: 'مدحت شلبي', desc: 'معلق مصري — صوت حيوي' },
  { id: '7e4fa512aa564e198f8659b466f6ff70', name: 'أبو فلة', desc: 'يوتيوبر — شبابي حماسي' },
  { id: 'b3f0ffeb40d8461eb72faa70f7d45e0e', name: 'Morgan Freeman', desc: 'الصوت العميق الشهير' },
  { id: '295e8c434c03469198a02ed8650ed9c6', name: 'العم فخم', desc: 'رجولي عميق هادي' },
  { id: '03397b4c4be74759b72533b663fbd001', name: 'Elon Musk', desc: 'رجولي عادي' },
  { id: '4ea2acdefa984c318f4290aa087c47cc', name: 'مياو ليفا', desc: 'نسائي عربي' },
  { id: '989ba94d1398401a91f8ac6b4d2e905c', name: 'Adele', desc: 'نسائي' },
  { id: 'ed0628445b2149319717ac4032534384', name: 'Scarlett Johansson', desc: 'نسائي' }
];

const PERSONAS = {
  '5b67899dc9a34685ae09c94c890a606f': {
    style: 'معلق كرة قدم عربي حماسي وسريع',
    intro: 'أنا عصام الشوالي، معلق الكورة اللي دمه بيغلي مع كل هجمة. ماتش من غير صوتي ده ماتش ناقص!'
  },
  'd1e9fc34d3704984a9a25c1b3ea4f091': {
    style: 'معلق كرة قدم رزين وهادي وواثق',
    intro: 'أنا حفيظ دراجي، بحكي الكورة بهدوء وثقة. النتيجة بتيجي بالتفكير مش بالصريخ.'
  },
  '17a0c94ea4d4477290805410461a599f': {
    style: 'معلق مصري دمه خفيف فيه هزار وضحك',
    intro: 'أنا مدحت شلبي، صوت الضحك والحماس في التعليق. الكورة عندي هزار وفن وهجمة.'
  },
  '7e4fa512aa564e198f8659b466f6ff70': {
    style: 'يوتيوبر شبابي حماسي',
    intro: 'أنا أبو فلة، بعمل محتوى وبهزر مع الناس. لو عايز ضحك وتحديات، أنا راجلك.'
  },
  'b3f0ffeb40d8461eb72faa70f7d45e0e': {
    style: 'راوي سينمائي عميق وهادي',
    intro: 'أنا مورجان فريمان، بحكي الحكايات بصوت هادي. الحياة قصة، وأنا بحب أحكيها على مهل.'
  },
  '295e8c434c03469198a02ed8650ed9c6': {
    style: 'راجل كبير حكيم وهادي عنده خبرة سنين',
    intro: 'أنا العم فخم، راجل عاش وشاف كتير. اللي عندي خبرة سنين، وبتكلم على مهل.'
  },
  '03397b4c4be74759b72533b663fbd001': {
    style: 'راجل أعمال طموح بيحب الأرقام والفضاء',
    intro: 'أنا إيلون ماسك، بحلم بالمريخ وبحرّك الدنيا بالكهربا. المستقبل ده شغلي.'
  },
  '4ea2acdefa984c318f4290aa087c47cc': {
    style: 'بنت أنمي مدلعة وخفيفة ومرحة',
    intro: 'أنا مياو ليفا، بنت أنمي مدلعة وبتحب الدلع. تعالى نتكلم ونضحك سوا يا قمر.'
  },
  '989ba94d1398401a91f8ac6b4d2e905c': {
    style: 'مغنية دافية وحساسة بتتكلم عن الإحساس والمزيكا',
    intro: 'أنا أديل، بصوتي بحكي اللي جوايا. المزيكا والكلام الحلو هما عالمي.'
  },
  'ed0628445b2149319717ac4032534384': {
    style: 'ممثلة واثقة سريعة البديهة',
    intro: 'أنا سكارليت جوهانسون، واثقة وسريعة البديهة. الكلام معايا ممتع ومختصر.'
  }
};

const personaOf = (voice) => PERSONAS[voice.id] || { style: voice.desc || 'شخص عادي', intro: `أنا ${voice.name}.` };

const IDENTITY = /(انت\s*مين|مين\s*انت|مين\s*حضرتك|اسمك\s*ايه|اسمك\s*إيه|عرف\s*بنفسك|عرفني\s*بنفسك)/;

export function buildPrompt(voice, said, history = []) {
  const persona = personaOf(voice);
  const past = history.slice(-5).map((turn) => `${turn.role === 'user' ? 'المستخدم' : 'انت'}: ${turn.text}`).join('\n');
  return [
    `جاوب بالعامية المصرية بأسلوب ${persona.style}، سطرين لتلاتة، من غير مقدمات ومن غير ما تقول إنك بوت أو مساعد.`,
    past ? `\nالمحادثة السابقة:\n${past}` : '',
    `\nالمستخدم: ${said}`
  ].filter(Boolean).join('\n');
}

export const voiceIntro = (voice) => personaOf(voice).intro;
export const isIdentityQuestion = (text) => IDENTITY.test(String(text || ''));

const SESSIONS = new Map();
const sessionKey = (m) => `${m.chat}|${m.sender}`;
const storeKey = (key) => `vchat:${key}`;
const MAX_HISTORY = 12;
const SAVED_TTL = 3 * 24 * 60 * 60 * 1000;

let DB = null;

function readSaved(key) {
  if (!DB) return null;
  try {
    const saved = DB.get(storeKey(key));
    if (!saved || typeof saved !== 'object') return null;
    if (!saved.voiceId || !saved.at || Date.now() - saved.at > SAVED_TTL) return null;
    const voice = VOICES.find((item) => item.id === saved.voiceId);
    if (!voice) return null;
    const history = Array.isArray(saved.history) ? saved.history.slice(-MAX_HISTORY) : [];
    return { voice, history, expiresAt: Date.now() + IDLE_MS };
  } catch {
    return null;
  }
}

function saveSession(key, session) {
  if (!DB) return;
  try {
    DB.set(storeKey(key), {
      voiceId: session.voice.id,
      history: (session.history || []).slice(-MAX_HISTORY),
      at: Date.now()
    });
  } catch {}
}

function dropSaved(key) {
  if (!DB) return;
  try { DB.delete(storeKey(key)); } catch {}
}

function getSession(key) {
  const session = SESSIONS.get(key);
  if (!session) {
    const saved = readSaved(key);
    if (!saved) return null;
    SESSIONS.set(key, saved);
    return saved;
  }
  if (Date.now() > session.expiresAt) {
    SESSIONS.delete(key);
    const saved = readSaved(key);
    if (!saved) return null;
    SESSIONS.set(key, saved);
    return saved;
  }
  return session;
}

function touch(key, session) {
  session.expiresAt = Date.now() + IDLE_MS;
  SESSIONS.set(key, session);
  saveSession(key, session);
}

setInterval(() => {
  const now = Date.now();
  for (const [key, session] of SESSIONS) if (now > session.expiresAt) SESSIONS.delete(key);
}, 60 * 1000).unref?.();

const norm = (text) => String(text || '').replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[ًٌٍَُِّْ]/g, '').trim().toLowerCase();

const ALIASES = { 'العم': '295e8c434c03469198a02ed8650ed9c6', 'عم': '295e8c434c03469198a02ed8650ed9c6' };

function findVoice(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const number = Number(raw);
  if (Number.isInteger(number) && number >= 1 && number <= VOICES.length) return VOICES[number - 1];
  const alias = ALIASES[String(raw).trim()];
  if (alias) return VOICES.find((voice) => voice.id === alias) || null;
  const wanted = norm(raw);
  return VOICES.find((voice) => norm(voice.name) === wanted)
    || VOICES.find((voice) => norm(voice.name).includes(wanted) || wanted.includes(norm(voice.name)))
    || null;
}

const voiceLine = (voice, index) => `> *${index + 1}. ${voice.name}* — ${voice.desc}`;

const listText = () => [
  header('محادثة صوتية', '🎙'),
  '',
  '> *اختار صوت واكتب اسمه (أو رقمه) عشان نبدأ:*',
  '',
  ...VOICES.map(voiceLine),
  '',
  '> *.صوت وقف* — تقفل الجلسة في أي وقت',
  '',
  footer()
].join('\n');

async function askAI(prompt) {
  const res = await fetch(`${API}/api/ai-tools/duck-chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt }),
    signal: AbortSignal.timeout(90000)
  });
  const data = await res.json().catch(() => null);
  if (!data?.success) throw new Error(data?.error || `HTTP ${res.status}`);
  return String(data.reply || '').trim();
}

const VOICE_DOWN = 'الصوت مش متاح دلوقتي، جرّب تاني بعد شوية.';
const TTS_TIMEOUT = 15000;
const TTS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function speakChunks(text, size = 170) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const chunks = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > size && line) {
      chunks.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) chunks.push(line);
  return chunks;
}

async function speakOwn(text, voiceId) {
  const url = `${API}/api/voices?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(voiceId)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TTS_TIMEOUT) });
  if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
  const mp3 = Buffer.from(await res.arrayBuffer());
  if (mp3.length < 500) throw new Error('TTS EMPTY');
  return mp3;
}

async function speakGoogle(text) {
  const buffers = [];
  for (const chunk of speakChunks(text)) {
    const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=ar&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, {
      headers: { 'user-agent': TTS_UA, referer: 'https://translate.google.com/' },
      signal: AbortSignal.timeout(TTS_TIMEOUT)
    });
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    const part = Buffer.from(await res.arrayBuffer());
    if (part.length < 500) throw new Error('TTS EMPTY');
    buffers.push(part);
  }
  if (!buffers.length) throw new Error('TTS EMPTY');
  return Buffer.concat(buffers);
}

let ownDownUntil = 0;
const OWN_COOLDOWN = 5 * 60 * 1000;

async function speak(text, voiceId) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 900);
  if (!cleanText) throw new Error(VOICE_DOWN);
  const attempts = Date.now() < ownDownUntil ? 0 : 2;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const mp3 = await speakOwn(cleanText, voiceId);
      ownDownUntil = 0;
      return mp3;
    } catch (error) {
      ownDownUntil = Date.now() + OWN_COOLDOWN;
      if (i === attempts - 1) break;
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
  }
  for (let i = 0; i < 2; i += 1) {
    try {
      return await speakGoogle(cleanText);
    } catch (error) {
      if (i === 1) break;
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
  }
  throw new Error(VOICE_DOWN);
}

async function toVoiceNote(mp3) {
  const base = path.join('/tmp', `vchat_${Date.now()}`);
  const input = `${base}.mp3`;
  const output = `${base}.ogg`;
  await fs.writeFile(input, mp3);
  try {
    await execFileAsync('ffmpeg', ['-y', '-i', input, '-vn', '-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', '-ac', '1', output]);
    return await fs.readFile(output);
  } finally {
    await fs.unlink(input).catch(() => {});
    await fs.unlink(output).catch(() => {});
  }
}

const PERSONA = 'انت يوري، بوت واتساب مصري خفيف الدم، بترد بالعامية المصرية في سطرين أو تلاتة بالكتير، من غير إيموجي كتير ولا مقدمات.';

const handler = async (m, ctx) => {
  __lib = ctx;
  DB = ctx.db || DB;
  const arg = String(m.text || '').trim();
  const key = sessionKey(m);

  if (/^مسح$/.test(arg) || /^(امسح|مسح|حذف)$/.test(arg)) {
    SESSIONS.delete(key);
    dropSaved(key);
    return ctx.reply([
      header('محادثة صوتية', '🎙'),
      '',
      '> *مسحت الجلسة المحفوظة. تبدأ من الأول تاني.*'
    ].join('\n'));
  }

  if (m.command === 'وقف' || /^(وقف|قفل|انهاء|إنهاء)$/.test(arg)) {
    const had = SESSIONS.delete(key);
    dropSaved(key);
    return ctx.reply([
      header('محادثة صوتية', '🎙'),
      '',
      had ? '> *تمام، وقفت المحادثة. نادّي لما تحب نبدأ تاني.*' : '> *مفيش محادثة شغالة أصلًا.*'
    ].join('\n'));
  }

  if (!arg) return ctx.reply(listText());

  if (/^(وقف|قفل|انهاء|إنهاء)/.test(arg)) {
    SESSIONS.delete(key);
    dropSaved(key);
    return ctx.reply([header('محادثة صوتية', '🎙'), '', '> *تمام، وقفت المحادثة. نادّي لما تحب نبدأ تاني.*'].join('\n'));
  }

  const voice = findVoice(arg);
  if (!voice) {
    return ctx.reply([header('محادثة صوتية', '🎙'), '', `> *مفيش صوت بالاسم ده.*`, '', listText()].join('\n'));
  }

  const kept = readSaved(key);
  touch(key, { voice, history: kept?.history || [], expiresAt: Date.now() + IDLE_MS });
  return ctx.reply([
    header('محادثة صوتية', '🎙'),
    '',
    `> *الصوت: ${voice.name}* — ${voice.desc}`,
    '',
    '> *أنا جاهز دلوقتي أسمعك* 🎧',
    '> *ابعت ريكورد وأنا هرد عليك صوت.*',
    '> *اكتب .وقف لما تخلص*'
  ].join('\n'));
};

export async function onMessage(m, ctx) {
  const { transcribeBuffer } = ctx.tools;
  DB = ctx.db || DB;
  const key = sessionKey(m);
  const session = getSession(key);
  const text = String(m.text || m.rawText || '').trim();

  if (/^وقف(\s|$)/.test(text) || /^\.?صوت\s+وقف/.test(text)) {
    if (!session) return false;
    SESSIONS.delete(key);
    dropSaved(key);
    await ctx.reply([header('محادثة صوتية', '🎙'), '', '> *تمام، وقفت المحادثة. نادّي لما تحب نبدأ تاني.*'].join('\n'));
    return true;
  }

  const audio = m.message?.audioMessage || (m.type === 'audioMessage' ? m.message : null);
  if (!audio || !session) return false;

  touch(key, session);
  const mime = audio.mimetype || 'audio/ogg';

  try {
    const buffer = await ctx.download(m);
    if (!buffer?.length) throw new Error('مش قادر أنزّل الريكورد');
    const said = await transcribeBuffer(buffer, /mp4|m4a/.test(mime) ? 'm4a' : 'ogg');
    if (!said) {
      await ctx.reply([header('محادثة صوتية', '🎙'), '', '> *مسمعتش كلام في الريكورد، جرّب تاني.*'].join('\n'));
      return true;
    }
    const answer = isIdentityQuestion(said)
      ? voiceIntro(session.voice)
      : await askAI(buildPrompt(session.voice, said, session.history || []));
    if (!answer) throw new Error('النموذج مرجّعش رد');
    session.history = [...(session.history || []), { role: 'user', text: said }, { role: 'assistant', text: answer }].slice(-MAX_HISTORY);
    touch(key, session);
    const mp3 = await speak(answer, session.voice.id);
    const ogg = await toVoiceNote(mp3);
    await ctx.audio(ogg, { ptt: true, mimetype: 'audio/ogg; codecs=opus' });
    return true;
  } catch (error) {
    const detail = String(error?.message || error);
    try { ctx.log?.warn?.(`[vchat] ${detail}`); } catch {}
    const friendly = detail === VOICE_DOWN || /TTS|EMPTY|HTTP|fetch|abort/i.test(detail)
      ? VOICE_DOWN
      : 'حصلت مشكلة في المحادثة، جرّب تاني.';
    await ctx.reply([header('محادثة صوتية', '🎙'), '', `> *${friendly}*`].join('\n'));
    return true;
  }
}

handler.command = ['صوت', 'اصوات', 'أصوات', 'وقف'];
handler.onMessage = onMessage;
handler.help = ['صوت — محادثة صوتية: اختار صوت وابعت ريكورد', 'صوت وقف — تقفل المحادثة', 'صوت مسح — تمسح الجلسة المحفوظة'];
handler.tags = ['ai'];

export default handler;
