// الاستخدام: npm run new-game -- my-game "اسم اللعبة" "Game name"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games');
const [id, ar, en] = process.argv.slice(2);
if (!id || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)) { console.error('الاستخدام: npm run new-game -- <id-بحروف-صغيرة-وشرطات> ["الاسم بالعربية"] ["English name"]'); process.exit(1); }
const dest = path.join(root, id);
if (fs.existsSync(dest)) { console.error('المجلد موجود مسبقاً: games/' + id); process.exit(1); }
fs.cpSync(path.join(root, '_template'), dest, { recursive: true });
const f = path.join(dest, 'game.json'), m = JSON.parse(fs.readFileSync(f, 'utf8'));
m.id = id; m.addedAt = new Date().toISOString().slice(0, 10);
if (ar || en) m.title = { ar: ar || en, en: en || ar };
fs.writeFileSync(f, JSON.stringify(m, null, 2) + '\n');
const h = path.join(dest, 'index.html'); fs.writeFileSync(h, fs.readFileSync(h, 'utf8').replace('<title>My Game</title>', `<title>${(en || ar || id).replace(/[<&]/g, '')}</title>`));
console.log(`تم إنشاء games/${id}\n  • عدّل games/${id}/index.html\n  • جرّبها: http://localhost:3000/games/${id}/?demo=1\n  • تظهر في الكتالوج تلقائياً`);
