// plugins/دخول-جروب.js

const getInviteCode = (input) => {
  const value = String(input || "").trim();

  if (!value) {
    throw new Error("أرسل رابط دعوة المجموعة");
  }

  // إذا أُرسل الرابط كاملًا
  if (value.includes("chat.whatsapp.com/")) {
    const url = new URL(
      value.startsWith("http") ? value : `https://${value}`
    );

    if (url.hostname !== "chat.whatsapp.com") {
      throw new Error("رابط دعوة غير صالح");
    }

    const code = url.pathname
      .split("/")
      .filter(Boolean)
      .pop();

    if (!code) {
      throw new Error("تعذر استخراج كود الدعوة");
    }

    return code;
  }

  // إذا أُرسل كود الدعوة مباشرة
  return value.replace(/[?#].*$/, "").replace(/\s/g, "");
};

let handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text?.trim()) {
    return conn.sendMessage(
      m.chat,
      {
        text: `╭─〔 طريقة الاستخدام 〕
│
│ ${usedPrefix + command} رابط الدعوة
│
│ مثال:
│ ${usedPrefix + command} https://chat.whatsapp.com/xxxxxxxx
│
╰────────────`
      },
      {
        quoted: m
      }
    );
  }

  const react = async (emoji) => {
    try {
      await conn.sendMessage(m.chat, {
        react: {
          text: emoji,
          key: m.key
        }
      });
    } catch {}
  };

  try {
    const inviteCode = getInviteCode(text);

    await react("⏳");

    // يجب تمرير الكود فقط، وليس الرابط كاملًا
    const groupId = await conn.groupAcceptInvite(inviteCode);

    let groupName = "غير معروف";

    try {
      const metadata = await conn.groupMetadata(groupId);
      groupName = metadata.subject || groupName;
    } catch {}

    await react("✅");

    await conn.sendMessage(
      m.chat,
      {
        text: `╭─〔 تم الدخول بنجاح 〕
│
│ ✅ دخل البوت إلى المجموعة
│
│ 📛 الاسم:
│ ${groupName}
│
│ 🆔 المعرّف:
│ ${groupId}
│
╰────────────`
      },
      {
        quoted: m
      }
    );
  } catch (error) {
    console.error("Join group error:", error);

    await react("❌");

    const errorText = String(
      error?.message || error || ""
    ).toLowerCase();

    let message = "تعذر دخول المجموعة.";

    if (
      errorText.includes("already") ||
      errorText.includes("409") ||
      errorText.includes("participant")
    ) {
      message = "البوت موجود بالفعل في هذه المجموعة.";
    } else if (
      errorText.includes("invalid") ||
      errorText.includes("not-authorized") ||
      errorText.includes("401") ||
      errorText.includes("invite")
    ) {
      message = "رابط الدعوة غير صالح أو منتهي الصلاحية.";
    } else if (
      errorText.includes("429") ||
      errorText.includes("rate")
    ) {
      message = "تم تجاوز عدد المحاولات. حاول لاحقًا.";
    } else if (
      errorText.includes("forbidden") ||
      errorText.includes("access")
    ) {
      message = "لا يمكن استخدام رابط الدعوة أو تم تقييد الحساب.";
    }

    await conn.sendMessage(
      m.chat,
      {
        text: `╭─〔 فشل الدخول 〕
│
│ ❌ ${message}
│
│ 💡 تأكد من أن الرابط ما زال صالحًا.
│
╰────────────`
      },
      {
        quoted: m
      }
    );
  }
};

handler.help = ["انضم <رابط الدعوة>"];
handler.tags = ["group"];
handler.command = ["انضم", "دخول", "ادخل", "join"];
handler.owner = true;

export default handler;