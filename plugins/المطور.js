/**
 * Api By Johan Dev
 * Code By Johan Dev
 * قناة المطور: https://whatsapp.com/channel/0029VbE4YdH60eBYHzzl4h2C
 * معلومات المطور (Owner Contact)
 */

const H = `*⌗╏*
اسمي ديابلو
أنا خادم Johan
حط نقطة قبل كل أمر
*⌗╏*
بيانــات المطــور
*⌗╏*`

const F = `*⌗╏*
> *⌗╏. 𝐷𝐼𝐴𝐵𝐿𝑂᯽𝐵𝑂𝑇 .*`

let handler = async (m, { conn }) => {
  const name = '𝐉𝐎𝐇𝐀𝐍'
  const phone = '201064519768'

  const vcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${name}`,
    `N:${name};;;;`,
    `ORG:${name}`,
    'TITLE:Metatron Executioner of Michael',
    'EMAIL;type=INTERNET:isagijp200@gmail.com',
    `TEL;type=CELL;waid=${phone}:+${phone}`,
    'ADR;type=WORK:;;2-chōme-7-5 Fuchūchō;Izumi;Osaka;594-0071;Japan',
    'URL;type=WORK:https://www.instagram.com',
    `X-WA-BIZ-NAME:${name}`,
    'X-WA-BIZ-DESCRIPTION:𝚃𝚑𝚎 𝚏𝚒𝚛𝚜𝚝 𝚊𝚗𝚍 𝚘𝚗𝚕𝚢 𝚍𝚎𝚟𝚎𝚕𝚘𝚙𝚎𝚛 𝚘𝚏 𝚝𝚑𝚎 ƙᥲᥒᥱƙ𝗂 ᑲ᥆𝗍',
    'X-WA-BIZ-HOURS:Mo-Su 00:00-23:59',
    'END:VCARD'
  ].join('\n')

  try {
    await m.react('')

    //  الحل: استخدام sendMessage بدل relayMessage
    // + استخدام contacts بشكل مبسط بدون contextInfo
    await conn.sendMessage(m.chat, {
      contacts: {
        displayName: name,
        contacts: [{ vcard }]
      }
    }, { quoted: m })

    await m.react('')
  } catch (error) {
    console.error('Error sending contact:', error)
    await m.react('')
    await conn.reply(m.chat, `${H}
حصلــت مشكلــة وإحنا بنبعــت كــارت المطــور

${F}`, m)
  }
}

handler.help = ['owner', 'المطور']
handler.command = ['owner', 'creator', 'المطورين', 'المطور', 'مطور', 'مطورك', 'مطوري', 'creador']
handler.tags = ['info', 'main']
handler.limit = 1

export default handler