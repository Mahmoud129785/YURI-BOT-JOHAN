import pkg from '@whiskeysockets/baileys'
import axios from 'axios'

const { prepareWAMessageMedia, generateWAMessageFromContent } = pkg

const API = 'https://api.vexeldev.bond/api/download'
const TIKTOK_LINK = /(?:tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/i
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

async function tiktokInfo(url) {
  const { data } = await axios.get(`${API}/tiktok`, {
    params: { url },
    timeout: 45000,
    headers: { 'User-Agent': UA }
  })
  if (!data || data.success === false) throw new Error(data?.error || 'tiktok api failed')
  return data
}

async function searchTikTok(q) {
  const { data } = await axios.get(`${API}/all`, {
    params: { platform: 'tiktok', q },
    timeout: 45000,
    headers: { 'User-Agent': UA }
  })
  if (!data || data.success === false || !Array.isArray(data.results) || !data.results.length) return null
  return data.results[0]
}

async function fetchAudio(url) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 90000,
    maxRedirects: 5,
    headers: { 'User-Agent': UA, Referer: 'https://www.tiktok.com/', Accept: '*/*' }
  })
  return Buffer.from(res.data)
}

let handler = async (m, { conn, args, text, usedPrefix, command }) => {
  const chatId = m.chat
  const query = (text || '').trim()

  if (!query) {
    return m.reply(
      `🎧 *تحميل صوت من تيك توك*\n\n` +
      `*${usedPrefix}${command} <لينك أو بحث>*\n\n` +
      `*أمثلة:*\n` +
      `${usedPrefix}${command} https://www.tiktok.com/@user/video/123\n` +
      `${usedPrefix}${command} قرآن`
    )
  }

  await m.react('⏳')

  try {
    let info
    let found = null

    if (TIKTOK_LINK.test(query)) {
      info = await tiktokInfo(query.split(/\s+/).find((part) => TIKTOK_LINK.test(part)) || query)
    } else {
      found = await searchTikTok(query)
      if (!found) {
        await m.react('❌')
        return m.reply(`❌ لم يتم العثور على نتائج لـ "${query}".`)
      }
      info = await tiktokInfo(found.url)
    }

    const post = info.post || {}
    const audioUrl = post.music?.url || info.music?.url || info.audio?.url

    if (!audioUrl) {
      await m.react('❌')
      return m.reply('❌ لا يوجد صوت متاح لهذا المقطع.')
    }

    const buffer = await fetchAudio(audioUrl)
    if (!buffer || buffer.length < 1024) {
      await m.react('❌')
      return m.reply('❌ الصوت رجع فاضي من السيرفر. جرّب مقطع تاني.')
    }

    const title = (post.title || post.music?.title || found?.title || 'صوت تيك توك').slice(0, 60)
    const fileName = `${String(title).replace(/[\\/:*?"<>|\n\r]/g, ' ').trim() || 'tiktok'}.mp3`

    await conn.sendMessage(
      chatId,
      {
        audio: buffer,
        mimetype: 'audio/mpeg',
        fileName,
        ptt: false
      },
      { quoted: m }
    )

    await m.react('✅')
  } catch (err) {
    await m.react('❌')

    let msgError = '❌ فشل تحميل الصوت'
    if (err.code === 'ECONNABORTED') msgError = '⏰ انتهت المهلة'
    if (err.response?.status >= 500) msgError = '🚫 الخدمة غير متاحة'

    return m.reply(`${msgError}\nحاول لاحقًا.`)
  }
}

handler.help = ['تيك_صوت <لينك أو بحث>']
handler.tags = ['تحميل']
handler.command = ['تيك_صوت', 'tiktok_audio', 'tts']
handler.limit = 2

export default handler
