
import * as cheerio from 'cheerio';

const BASE_URL = 'https://receive-smss.com';
const REQUEST_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Linux; Android 14; 22120RN86G Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.7258.160 Mobile Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'accept-language': 'ar;q=0.9,en-GB;q=0.8,en;q=0.7,en-US;q=0.6',
  'X-Requested-With': 'mark.via.gp'
};

const progress = new Map();

async function getVirtualNumbers() {
  try {
    const res = await fetch(BASE_URL, { headers: REQUEST_HEADERS, signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error(`الموقع رد بـ ${res.status}`);
    const $ = cheerio.load(await res.text());
    const numbers = [];
    $('.number-boxes-item').each((i, el) => {
      const number = $(el).find('.number-boxes-itemm-number').text().trim() || $(el).find('.number-boxes-item-number').text().trim();
      const country = $(el).find('.number-boxes-item-country').text().trim() || $(el).find('.country').text().trim() || 'Unknown';
      let href = $(el).find('a').attr('href') || '';
      if (href && !href.startsWith('http')) href = `${BASE_URL}${href}`;
      numbers.push({ index: numbers.length + 1, number, country, link: href });
    });
    return numbers;
  } catch (error) {
    return [];
  }
}

async function getMessagesForNumber(url) {
  try {
    const res = await fetch(url, { headers: { ...REQUEST_HEADERS, referer: BASE_URL }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error(`الموقع رد بـ ${res.status}`);
    const $ = cheerio.load(await res.text());
    const messages = [];
    $('.row.message_details, .message_details').each((i, el) => {
      let code = $(el).find('.btn22cp1').attr('data-clipboard-text')?.trim() || $(el).find('.msgg span b').text().trim() || '';
      let text = $(el).find('.msgg span').text().trim() || $(el).find('.msgg').text().trim() || '';
      if (code && text.includes(code)) text = text.replace(code, '').trim();
      const sender = $(el).find('.senderr a').text().trim() || $(el).find('.sender').text().trim() || 'Unknown';
      const time = $(el).find('.time').text().trim() || $(el).find('.date').text().trim() || '';
      if (text || code || sender) messages.push({ sender, text, code, time });
    });
    return messages;
  } catch (error) {
    return [];
  }
}

function renderMessages(number, msgs) {
  const lines = [`رسايل الرقم ${number}:`];
  msgs.forEach((x, i) => {
    lines.push(`الرسالة ${i + 1}`);
    lines.push(`من: ${x.sender}`);
    if (x.text) lines.push(`النص: ${x.text}`);
    if (x.code) lines.push(`الكود: ${x.code}`);
    if (x.time) lines.push(`الوقت: ${x.time}`);
    lines.push('');
  });
  return lines.join('\n').trim();
}

const handler = async (m, ctx) => {
  const chat = m.chat;
  const name = m.command;
  const args = String(m.text || '').trim().split(/\s+/).filter(Boolean);

  if (name === 'رقم') {
    const numbers = await getVirtualNumbers();
    if (!numbers.length) return ctx.reply('مقدرتش أجيب الأرقام من الموقع دلوقت.');
    progress.set(chat, { numbers });
    const countries = [...new Set(numbers.map((n) => n.country))];
    return ctx.choices({
            title: 'الأرقام المتاحة',
      body: `ليستة الدول المتاحة (${countries.length}). اختار البلد من اللستة.`,
      options: countries.map((country, i) => ({ id: `.رقم-دولة ${i}`, label: country }))
    });
  }

  if (name === 'رقم-دولة') {
    const state = progress.get(chat);
    if (!state || !state.numbers) return ctx.reply('ابدأ بالأمر: .رقم');
    const countries = [...new Set(state.numbers.map((n) => n.country))];
    const country = countries[parseInt(args[0], 10)];
    if (!country) return ctx.reply('البلد مش موجود.');
    const numbers = state.numbers.filter((n) => n.country === country);
    state.country = country;
    return ctx.choices({
            title: `أرقام ${country}`,
      body: `أرقام دولة ${country} (${numbers.length}). اختار الرقم.`,
      options: numbers.map((num) => ({ id: `.رقم-اختيار ${num.index}`, label: num.number }))
    });
  }

  if (name === 'رقم-اختيار' || name === 'رقم-تحديث') {
    const state = progress.get(chat);
    if (!state || !state.numbers) return ctx.reply('ابدأ بالأمر: .رقم');
    const index = parseInt(args[0], 10);
    const numberData = state.numbers.find((n) => n.index === index) || state.selected;
    if (!numberData) return ctx.reply('الرقم مش موجود.');
    state.selected = numberData;
    const msgs = await getMessagesForNumber(numberData.link);
    if (!msgs.length) return ctx.reply(`مفيش رسايل للرقم ${numberData.number}.`);
    return ctx.choices({
            title: numberData.number,
      body: renderMessages(numberData.number, msgs),
      options: [
        { id: `.رقم-تحديث ${numberData.index}`, label: 'تحديث' },
        { id: '.رقم', label: 'رجوع' }
      ]
    });
  }

  return ctx.reply('ابدأ بالأمر: .رقم');
};

handler.command = ['رقم', 'رقم-دولة', 'رقم-اختيار', 'رقم-تحديث'];
handler.help = ['رقم — أرقام مؤقتة ورسايلها'];
handler.tags = ['tools'];

export default handler;
