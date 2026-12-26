import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let displayFileContent = async (filename) => {
    let filePath = path.join(__dirname, filename);

    try {
        await fs.promises.access(filePath, fs.constants.F_OK);
    } catch (err) {
        throw new Error(`الملـــف ${filename} غيــر موجـــود.`);
    }

    try {
        let fileContent = await fs.promises.readFile(filePath, 'utf8');
        return fileContent;
    } catch (err) {
        throw new Error(`فشــل فــي قـــراءة الملـــف ${filename}: ${err.message}`);
    }
};

let handler = async (m, { isROwner, usedPrefix, command, text }) => {
    if (!isROwner) return;
    if (m.isGroup) return m.reply('الأمر ده في الخاص بس.');

    if (!text) {
        return m.reply(`يرجـــى تحديـــد اســم الملـــف\n مثـــال: ${usedPrefix + command} sticker.js`);
    }

    let filename = text.trim();
    if (!filename.endsWith('.js')) filename += '.js';

    try {
        let fileContent = await displayFileContent(filename);

        await m.reply(fileContent);

    } catch (e) {
        console.error(e);
        m.reply(` ${e.message}`);
    }
};

handler.help = ['viewplugin'];
handler.tags = ['owner','section10'];
handler.command = ['اعرض', 'جيب'];
handler.rowner = true;

export default handler;