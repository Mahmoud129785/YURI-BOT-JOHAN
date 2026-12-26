const paint = (code, text) => `\x1b[${code}m${text}\x1b[0m`;

export async function banner(name = 'YURI BOT', by = 'by Johan') {
  console.log('');
  console.log(paint('1;35', '『 𝐉𝐎𝐇𝐀𝐍 𝐕𝐄𝐗𝐄𝐋 』'));
  try {
    const cfonts = (await import('cfonts')).default;
    cfonts.say(name, { font: 'block', align: 'center', gradient: ['green', 'cyan'] });
    cfonts.say(by, { font: 'console', align: 'center', colors: ['cyan', 'magenta', 'yellow'] });
  } catch {
    console.log(paint('1;36', `  ${name}`));
    console.log(paint('90', `  ${by}`));
  }
  console.log('');
}

export function logIn({ group, chat, from, time, id, text }) {
  const body = String(text || '').trim() || '-';
  const kind = group ? 'GROUP' : 'DM';
  console.log(`${paint('90', String(time || '--:--:--'))}  ${paint('1;36', kind.padEnd(5))} ${paint('37', String(chat || '-'))}`);
  console.log(`          ${paint('90', 'from'.padEnd(5))} ${paint('37', String(from || '-'))}`);
  console.log(`          ${paint('90', 'id'.padEnd(5))} ${paint('90', String(id || '-'))}`);
  console.log(`          ${paint('90', 'text'.padEnd(5))} ${paint('32', body)}`);
  console.log('');
}
