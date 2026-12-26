<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=220&text=YURI%20BOT%20-%20JOHAN&fontAlign=50&fontAlignY=38&desc=WhatsApp%20Automation%20Platform&descAlign=50&descAlignY=60&color=0:111827,45:312e81,100:7c3aed&fontColor=ffffff&animation=fadeIn" alt="YURI BOT - JOHAN banner" width="100%" />

# YURI BOT - JOHAN

**منصة بوت واتساب متعددة الوظائف بتجربة عربية، بنية قابلة للتوسع، ونظام Plugins مرن.**

<a href="https://t.me/Johhan_Nv"><kbd>قناة Telegram</kbd></a>
&nbsp;
<a href="https://whatsapp.com/channel/0029VbEBX75LSmbRtZ6jbo1U"><kbd>قناة WhatsApp</kbd></a>
&nbsp;
<a href="https://t.me/Mahmoud_VA"><kbd>تواصل مع المطور</kbd></a>

</div>

---

## نبذة عن المشروع

`YURI BOT - JOHAN` هو بوت واتساب مبني على Node.js وBaileys. يعتمد المشروع على نظام Plugins منفصل، لذلك يمكن إضافة أمر جديد أو تعطيله دون إعادة بناء النظام كاملًا.

تم تنظيم المشروع ليجمع بين أدوات الإدارة، الترفيه، الذكاء الاصطناعي، تحميل الوسائط، الألعاب، الأدوات اليومية، وإدارة الصلاحيات داخل قاعدة واحدة.

## المزايا

| المجال | ما يوفره البوت |
|---|---|
| إدارة المجموعات | أدوات الإدارة والإشراف والتعامل مع الأعضاء |
| نظام الإضافات | كل أمر موجود في Plugin مستقل |
| الذكاء الاصطناعي | Plugins متعددة لخدمات ونماذج مختلفة |
| الوسائط | أدوات للصور والفيديو والصوت والتحويل |
| الترفيه | ألعاب، زخرفة، تفاعل، ومحتوى اجتماعي |
| البيانات | ملفات JSON محلية لحفظ بعض الإعدادات والبيانات |
| التخصيص | أوامر مخصصة، تصميم رسائل، وأدوات للمطور |
| التوسع | إضافة Plugin جديد دون تعديل النواة الأساسية |

## كيف يعمل البوت؟

```text
WhatsApp Message
       │
       ▼
    index.js
       │
       ▼
   handler.js  ──► قراءة الأمر والصلاحيات والسياق
       │
       ▼
    plugins/   ──► تنفيذ الوظيفة المطلوبة
       │
       ├──────► lib/ أدوات مشتركة
       ├──────► data/ بيانات محلية
       └──────► WhatsApp Response
```

### دورة تنفيذ الأمر

1. يستقبل البوت الرسالة من WhatsApp.
2. يحدد الأمر والوسائط والرسالة المقتبس منها.
3. يحمّل الـPlugin المطابق للأمر.
4. يتحقق الـPlugin من الصلاحيات عند الحاجة.
5. يستخدم الأدوات المشتركة داخل `lib/`.
6. يرسل النتيجة إلى المحادثة.

## بنية المشروع

```text
.
├── index.js       # نقطة تشغيل البوت
├── handler.js     # معالجة الرسائل والأوامر
├── package.json   # الاعتمادات وأوامر التشغيل
├── lib/           # الأدوات والمكونات المشتركة
├── plugins/       # أوامر البوت ووظائفه
└── data/          # ملفات البيانات المحلية
```

## التشغيل محليًا

يتطلب المشروع:

- Node.js 20 أو أحدث.
- حساب WhatsApp لتسجيل جلسة البوت.
- اتصالًا بالإنترنت.

```bash
npm install
npm start
```

لتشغيل فحص المشروع عند توفر سكربت الاختبار:

```bash
npm test
```

ولفحص الصياغة:

```bash
npm run syntax
```

## إعداد Telegram بأمان

لا تضع توكن Telegram داخل ملفات JavaScript أو داخل `README.md`. ضعه في إعدادات بيئة التشغيل أو في GitHub Secrets.

### GitHub Actions

من المستودع افتح:

```text
Settings → Secrets and variables → Actions → New repository secret
```

ثم أضف:

| الاسم | القيمة |
|---|---|
| `TELEGRAM_BOT_TOKEN` | توكن البوت من BotFather |

وفي بيئة التشغيل استخدم:

```js
const telegramToken = process.env.TELEGRAM_BOT_TOKEN
```

أو في Linux:

```bash
export TELEGRAM_BOT_TOKEN="ضع_التوكن_هنا"
```

إذا تم كشف التوكن في أي مكان، ألغِه فورًا من BotFather وأنشئ توكنًا جديدًا.

## إضافة Plugin جديد

أنشئ ملفًا داخل مجلد `plugins/` بالصيغة المستخدمة في المشروع:

```js
let handler = async (m, { conn, text }) => {
  await m.reply(`أهلًا ${text || 'بك'}`)
}

handler.help = ['hello']
handler.tags = ['tools']
handler.command = ['hello', 'مرحبا']

export default handler
```

بعد ذلك أعد تشغيل البوت ليتم تحميل الإضافة.

## إعدادات مهمة

قبل التشغيل راجع إعدادات المشروع داخل الملفات الموجودة أصلًا، خصوصًا:

- بيانات المطور والصلاحيات.
- إعدادات الجلسة.
- إعدادات الخدمات الخارجية.
- القيم المطلوبة لبعض Plugins.

لا ترفع ملفات الجلسة أو أي مفاتيح API أو كلمات مرور إلى مستودع عام.

## التواصل والقنوات

| الوجهة | الرابط |
|---|---|
| قناة Telegram | [Johhan_Nv](https://t.me/Johhan_Nv) |
| قناة WhatsApp | [YURI BOT Channel](https://whatsapp.com/channel/0029VbEBX75LSmbRtZ6jbo1U) |
| التواصل مع المطور | [Mahmoud_VA](https://t.me/Mahmoud_VA) |

## ملاحظات الاستخدام

هذا المشروع مخصص للتطوير والتجارب الشخصية. تأكد من الالتزام بسياسات WhatsApp وشروط الخدمات الخارجية المستخدمة داخل أي Plugin.

<div align="center">

**YURI BOT - JOHAN**  
Built for automation, customization, and community.

</div>
