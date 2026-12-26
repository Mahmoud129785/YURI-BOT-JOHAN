

const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const isLink = (value) => /^https?:\/\//i.test(clean(value));
const handler = async (m, ctx) => {
  const text = String(m.text || '').trim();
  if (!text) return ctx.reply('اكتب اسم الأغنية أو لينك سبوتيفاي: .سبوتيفاي <اسم أو لينك>');
  try {
    const tracks = isLink(text) ? await spotFromUrl(text) : await spotSearch(text, 8);
    if (!tracks.length) return ctx.reply('مفيش نتايج للبحث ده.');
    setSession(sessionId(m), { kind: 'spotify', items: tracks });
    return ctx.choices({
            title: `نتايج: ${short(text, 40)}`,
      body: 'اختار الأغنية:',
      options: tracks.map((track, index) => ({
        id: `.سبوتيفاي-اختيار ${index + 1}`,
        label: short(`${track.title} — ${track.artist}`, 55)
      }))
    });
  } catch (error) {
    return ctx.reply(`فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['سبوتيفاي'];
handler.help = ['سبوتيفاي <اسم أو لينك> — تحميل أغنية mp3'];
handler.tags = ['download'];

export default handler;


const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

const SPOT = 'https://spotsaver.net';

async function json(url, options = {}, ms = 45000) {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), ms);
  try {
    const request = {
      ...options,
      signal: control.signal,
      headers: { 'user-agent': UA, accept: 'application/json', ...(options.headers || {}) }
    };
    let res = await fetch(url, request);
    if (res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      res = await fetch(url, request);
    }
    const data = await res.json().catch(() => null);
    if (!data) throw new Error(`الرد جه غريب (${res.status})`);
    if (data.success === false) throw new Error(clean(data.error) || 'الطلب فشل');
    return data;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('المصدر اتأخر، جرب تاني');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function tracksOf(data) {
  const out = [];
  const seen = new Set();
  const walk = (node, depth) => {
    if (!node || depth > 5) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    const title = node.title || node.name || node.trackName;
    const id = node.id || node.videoId || node.youtubeId;
    if (title && id && !seen.has(String(id))) {
      seen.add(String(id));
      out.push({
        id: String(id),
        title: clean(title),
        artist: clean(node.artist || node.artistName || ''),
        duration: Number(node.duration || 0) || 0,
        cover: node.thumbnail || node.cover || node.image || null,
        videoId: node.videoId || null,
        candidates: Array.isArray(node.candidateIds) ? node.candidateIds : []
      });
    }
    for (const key of Object.keys(node)) {
      if (['tracks', 'items', 'data', 'results', 'songs', 'list', 'response'].includes(key)) walk(node[key], depth + 1);
    }
  };
  walk(data, 0);
  return out;
}

const spotHeaders = { referer: `${SPOT}/results/` };

async function spotSearch(query, limit = 8) {
  const data = await json(`${SPOT}/api/spotify/?q=${encodeURIComponent(query)}`, { headers: spotHeaders }, 30000);
  return tracksOf(data).slice(0, limit);
}

async function spotFromUrl(url) {
  const data = await json(`${SPOT}/api/spotify/?url=${encodeURIComponent(url)}`, { headers: spotHeaders }, 30000);
  return tracksOf(data);
}

const SESSIONS = (globalThis.__newwaSessions ||= new Map());

const sessionId = (m) => `${m.chat?.jid || ''}:${m.sender?.lid || m.sender || ''}`;

const setSession = (id, data) => SESSIONS.set(id, { ...data, at: Date.now() });
