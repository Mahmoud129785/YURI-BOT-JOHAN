import { generateWAMessageFromContent, prepareWAMessageMedia } from '@whiskeysockets/baileys'

const DIV = '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*'
const BOT = '> *⦂ \`𝙼𝙰𝙳𝙴 𝙱𝚈\` ⥃ ╵ȷ᥆һᥲᥒ╷*'
const MADE = '> *⌗╏⭑݂ صنــع بواسطـــة ȷ᥆һᥲᥒ*'
const L = (t) => `*⌗╏${t}*`
const FOOT = '> *⦂ \`𝙼𝙰𝙳𝙴 𝙱𝚈\` ⥃ ╵ȷ᥆һᥲᥒ╷*'
const frame = (...lines) => `${DIV}\n${lines.join('\n')}\n${FOOT}\n${DIV}`

const SESSIONS = new Map()
const TTL = 15 * 60 * 1000
const MAX_ROWS = 8
const MAX_SEND_BYTES = 45 * 1024 * 1024

function setSession(jid, data) { SESSIONS.set(jid, { ...data, exp: Date.now() + TTL }) }
function getSession(jid) {
  const s = SESSIONS.get(jid)
  if (!s || Date.now() > s.exp) { SESSIONS.delete(jid); return null }
  return s
}

const API = 'https://api.vexeldev.bond/api/download'

const UA_API = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

class TikTokBusy extends Error {
  constructor(message = 'tiktok is busy right now, try again later') {
    super(message)
    this.name = 'TikTokBusy'
  }
}

async function apiAll(params) {
  const res = await fetch(`${API}/all?${new URLSearchParams(params)}`, { headers: { 'user-agent': UA_API, accept: 'application/json' }, signal: AbortSignal.timeout(60000) })
  if (res.status === 429) throw new TikTokBusy()
  if (!res.ok) throw new Error(`السيرفر رد بـ ${res.status}`)
  const data = await res.json().catch(() => null)
  if (!data) throw new Error('السيرفر رد برد غير مفهوم')
  return data
}

const UA_LINK = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

async function ttSearch(query) {
  const data = await apiAll({ platform: 'tiktok', q: query }).catch((e) => {
    if (e instanceof TikTokBusy) throw e
    return null
  })
  const list = Array.isArray(data?.results) ? data.results : []
  return list.map((v) => ({
    id: v.id,
    title: v.title || '',
    author: v.uploader || 'tiktok',
    seconds: Math.round(Number(v.duration || 0) / 1000),
    play: v.media || v.url,
    url: v.url
  }))
}

async function tiktokDownload(pageUrl, maxBytes) {
  const res = await fetch(`${API}/tiktok?url=${encodeURIComponent(pageUrl)}`, { headers: { 'user-agent': UA_LINK }, signal: AbortSignal.timeout(45000) })
  if (!res.ok) throw new Error(`السيرفر رد بـ ${res.status}`)
  const data = await res.json().catch(() => null)
  if (!data || data.success === false) throw new Error('مقدرتش أجيب الفيديو من الرابط ده')
  const fileUrl = data?.download?.url
  if (!fileUrl) throw new Error('مفيش رابط تحميل في الرد')
  const file = await fetch(fileUrl, { headers: { 'user-agent': UA_LINK, accept: '*/*' }, signal: AbortSignal.timeout(120000) })
  if (!file.ok) throw new Error(`ملف الفيديو مش راضي ينزل (${file.status})`)
  const declared = Number(file.headers.get('content-length') || 0)
  if (declared > maxBytes) throw new Error('الفيديو أكبر من الحد المسموح.')
  const chunks = []
  let total = 0
  for await (const chunk of file.body) {
    total += chunk.length
    if (total > maxBytes) throw new Error('الفيديو أكبر من الحد المسموح.')
    chunks.push(chunk)
  }
  const buffer = Buffer.concat(chunks)
  if (!buffer.length) throw new Error('الملف نزل فاضي.')
  return { buffer, title: String(data?.post?.title || '') }
}

async function sendVideoFile(conn, m, buffer, caption, name) {
  await conn.sendMessage(m.chat, { video: buffer, mimetype: 'video/mp4', fileName: name, caption }, { quoted: m })
  return buffer.length
}

async function sendList(choices, conn, chatId, quoted, title, sections, btnTitle, prefix, pickCmd) {

  const options = []
  for (const section of sections) for (const row of section.rows || []) options.push({ id: row.id, label: row.title, description: row.description })
  try {
    return await choices({ title: btnTitle, body: `${title.trim()}\n${MADE}\n${DIV}`, footer: FOOT, options })
  } catch {

    let txt = title + '\n\n'
    let n = 0
    sections.forEach(sec => {
      sec.rows.forEach(r => {
        txt += `*${n}.* ${r.title}\n> ${r.description}\n`
        n++
      })
    })
    txt += `\n*⌗╏${prefix}${pickCmd} <الرقـــم>*`
    return conn.sendMessage(chatId, { text: `${DIV}\n${txt}\n${MADE}\n${DIV}` }, { quoted })
  }
}

async function sendLinkMenu(choices, conn, m, usedPrefix, url) {
  const media = await global.prepLocalImage(conn, 1)
  const image = media?.imageMessage ? { imageMessage: media.imageMessage } : null
  const message = `${DIV}
*⌗╏ التحــميل*
*⌗╏⭑݂ اختــار نــوع التحــميل*
${DIV}
${MADE}
${FOOT}
${DIV}`
  const rows = [
    { id: `${usedPrefix}تيك1 ${url}`, label: 'تحميل فيديو', description: 'تحميل الفيديو بأعلى جودة' },
    { id: `${usedPrefix}تيك_صوت ${url}`, label: 'تحميل صوت', description: 'تحميل الصوت MP3 بس' }
  ]

  let picture = null
  try { picture = media?.imageMessage?.jpegThumbnail || null } catch { picture = null }
  return choices({ title: '⌗╏قائمــة التحــميل', body: message.trim(), footer: FOOT, image: picture || undefined, options: rows })
}

const isLink = (s) => /^https?:\/\//i.test(s || '')
const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim()

let handler = async (m, { conn, text, args, usedPrefix, command, choices }) => {

  if (command === 'edit_view' || command === 'tt_pick') {
    const idx = parseInt(text?.trim())
    const sess = getSession(m.sender)
    if (isNaN(idx) || !sess?.results?.[idx]) {
      return m.reply(frame(L('انتهت الجلسة، ابحث مرة ثانية')))
    }
    const v = sess.results[idx]
    const caption = `${DIV}\n*⌗╏${clean(v.title).slice(0, 80)}*\n*⌗╏@${v.author}*\n*⌗╏${v.seconds} ثــانية*\n${DIV}\n${BOT}\n${DIV}`
    await m.react('⏳')
    try {
      const { buffer } = await tiktokDownload(v.url || v.play, MAX_SEND_BYTES)
      await sendVideoFile(conn, m, buffer, caption, `tiktok-${v.id || idx}.mp4`)
      return m.react('')
    } catch (e) {
      await m.react('')
      const why = e instanceof TikTokBusy
        ? 'tiktok is busy right now, try again later'
        : String(e.message || e).replace(/[^\x00-\x7F\u0600-\u06FF ]/g, '').slice(0, 90)
      return m.reply(frame(L('فشــل التحــميل'), L(why)))
    }
  }

  if (command === 'تيك1') {
    const link = String(text || '').trim()
    if (!isLink(link)) {
      return m.reply(frame(L('التحــميل'), L('ابعت رابط تيك توك بعد الأمــر'), '', L('مثــال'), `> *⌗╏${usedPrefix}تيك1 https://vt.tiktok.com/xxx*`))
    }
    await m.react('⏳')
    try {
      const { buffer, title } = await tiktokDownload(link, MAX_SEND_BYTES)
      await sendVideoFile(conn, m, buffer, `${DIV}\n*⌗╏${clean(title).slice(0, 80) || 'تيك توك'}*\n${DIV}\n${BOT}\n${DIV}`, `tiktok-${Date.now()}.mp4`)
      return m.react('')
    } catch (e) {
      await m.react('')
      return m.reply(frame(L('فشــل التحــميل'), L(String(e.message || e).replace(/[^\x00-\x7F\u0600-\u06FF ]/g, '').slice(0, 90))))
    }
  }

  const input = (text || '').trim()

  if (isLink(args?.[0])) {
    await m.react('⏳')
    try {
      await sendLinkMenu(choices, conn, m, usedPrefix, args[0])
      return m.react('')
    } catch (e) {
      console.error(e)
      await m.react('')
      return m.reply(frame(L('التحــميل'), L('حصــل خطــأ غيــر متوقــع'), L(String(e.message).slice(0, 120))))
    }
  }

  if (!input) {
    await m.react('')
    return m.reply(frame(
      L('تيك توك : بحث وتحــميل'),
      L('اكتب كلــمة للبحــث أو ابعــت رابــط تيك توك للتحــميل'),
      '', L('مثــال'),
      `> *⌗╏${usedPrefix}${command} messi*`,
      `> *⌗╏${usedPrefix}${command} https://vt.tiktok.com/xxx*`))
  }

  const isEdit = ['ايديت', 'edit'].includes(command)
  const query = isEdit ? `${input} edit` : input
  await m.react('⏳')
  try {
    const found = await ttSearch(query)
    if (!found.length) throw new Error('no results')
    const results = found.slice(0, MAX_ROWS)
    setSession(m.sender, { results, query })
    await m.react('')
    const rows = results.map((v, i) => ({
      id: `${usedPrefix}edit_view ${i}`,
      title: clean(v.title).slice(0, 40) || `${v.author}`,
      description: `${v.author} • ${v.seconds} ثــانية`
    }))
    await sendList(choices, conn, m.chat, m, `${DIV}\n*⌗╏ نتــايج البحــث : ${query}*\n${DIV}`, [{ title: '⌗╏النتــايج', rows }], 'اختار نتيجة', usedPrefix, 'edit_view')
  } catch (e) {
    await m.react('')
    const msg = e instanceof TikTokBusy
      ? 'تيك توك مشغول حاليا، جرب لاحقا'
      : e.message === 'no results' ? 'لا توجد نتائج لهذا البحث'
        : String(e.message).replace(/[^\x00-\x7F\u0600-\u06FF ]/g, '').slice(0, 100)
    m.reply(frame(L('البحــث : فشــل'), L(msg)))
  }
}

handler.help = ['تيك <رابط أو كلمة>', 'ايديت <كلمة>']
handler.tags = ['downloader', 'search']
handler.command = ['تيك', 'tiktok', 'tt', 'ايديت', 'edit_view', 'tt_pick', 'تيك1']
handler.limit = 1

export default handler
