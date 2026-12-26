
import moment from 'moment-timezone';

const ZONES = [
  ['بيرو', 'America/Lima'],
  ['مكسيكو سيتي', 'America/Mexico_City'],
  ['بوليڤيا', 'America/La_Paz'],
  ['تشيلي', 'America/Santiago'],
  ['الأرجنتين', 'America/Argentina/Buenos_Aires'],
  ['كولومبيا', 'America/Bogota'],
  ['الإكوادور', 'America/Guayaquil'],
  ['كوستاريكا', 'America/Costa_Rica'],
  ['كوبا', 'America/Havana'],
  ['جواتيمالا', 'America/Guatemala'],
  ['هندوراس', 'America/Tegucigalpa'],
  ['نيكاراجوا', 'America/Managua'],
  ['باناما', 'America/Panama'],
  ['أوروجواي', 'America/Montevideo'],
  ['ڤنزويلا', 'America/Caracas'],
  ['باراجواي', 'America/Asuncion'],
  ['نيويورك', 'America/New_York'],
  ['آسيا', 'Asia/Jakarta'],
  ['البرازيل', 'America/Sao_Paulo'],
  ['أفريقيا', 'Africa/Malabo']
];

const handler = async (m, ctx) => {
  const lines = ['التوقيت:'];
  for (const [label, zone] of ZONES) {
    lines.push(`${label}: ${moment().tz(zone).format('DD/MM HH:mm')}`);
  }
  const serverZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  lines.push('');
  lines.push('توقيت السيرفر الحالي:');
  lines.push(`${serverZone} — ${moment().tz(serverZone).format('DD/MM/YY HH:mm:ss')}`);
  return ctx.reply(lines.join('\n'));
};

handler.command = ['توقيت', 'التوقيت'];
handler.help = ['توقيت — الساعة في التوقيتات'];
handler.tags = ['tools'];

export default handler;
