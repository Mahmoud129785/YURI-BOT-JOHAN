
const handler = async (m, ctx) => {
  const quoted = m.quoted;
  if (!quoted || !quoted.message) {
    return ctx.reply('اعمل ريبلاي على ميديا (صورة، فيديو، صوت، ستيكر، ملف) وبعدها اكتب الأمر، والبوت هيعيد إرسالها مرة واحدة ويمسح الأصلية.');
  }
  const type = quoted.mediaType || '';
  const settings = {
    audioMessage: { viewOnce: true },
    videoMessage: { viewOnce: true },
    imageMessage: { viewOnce: true },
    stickerMessage: { isAvatar: true },
    documentMessage: { viewOnce: true }
  };
  if (!settings[type]) {

    const text = String(quoted.text || quoted.caption || '').trim();
    if (!text) return ctx.reply('نوع الميديا ده مش مدعوم للأمر ده.');
    try {
      await ctx.conn.relayMessage(m.chat, {
        extendedTextMessage: {
          text,
          previewType: 0,
          contextInfo: {
            expiration: 0,
            ephemeralSettingTimestamp: Date.now(),
            disappearingMode: { initiator: 0, trigger: 1 },
            afterReadDuration: 5,
          },
          inviteLinkGroupTypeV2: 0,
        },
      }, {});
      const target = { remoteJid: m.chat, fromMe: false, id: quoted.id, participant: quoted.senderJid };
      await ctx.conn.sendMessage(m.chat, { delete: target });
      return undefined;
    } catch (error) {
      return ctx.reply('حصلت مشكلة وإحنا بنشغل الأمر.');
    }
  }
  try {
    const content = quoted.message;
    Object.assign(content[type], settings[type]);
    await ctx.conn.relayMessage(m.chat, content, { quoted: m.raw });
    const target = { remoteJid: m.chat, fromMe: false, id: quoted.id, participant: quoted.senderJid };
    await ctx.conn.sendMessage(m.chat, { delete: target });
  } catch (error) {
    return ctx.reply('حصلت مشكلة وإحنا بنشغل الأمر.');
  }
};

handler.command = ['تخفي'];
handler.help = ['تخفي — يخلي الميديا مرة واحدة ويمسح الأصل'];
handler.tags = ['tools'];

export default handler;
