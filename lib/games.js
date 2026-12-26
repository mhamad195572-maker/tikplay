// كتالوج الألعاب: كل مجلد games/<id>/game.json (المجلدات التي تبدأ بـ _ تُتجاهل)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const GAMES_DIR = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'games');
let cache = { at: 0, list: [] };
const str = (v, n) => String(v ?? '').slice(0, n);
const loc = v => ({ ar: str(v?.ar ?? v?.en, 200), en: str(v?.en ?? v?.ar, 200) });
const color = v => /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;

function read(id) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(GAMES_DIR, id, 'game.json'), 'utf8'));
    const live = m.status !== 'soon' && fs.existsSync(path.join(GAMES_DIR, id, 'index.html'));
    const added = Date.parse(m.addedAt) || 0;
    return {
      id, status: live ? 'live' : 'soon', category: str(m.category || 'general', 30), emoji: str(m.emoji || '🎮', 8),
      colors: [color(m.colors?.[0]) || '#ff7a1a', color(m.colors?.[1]) || '#6a1b9a'],
      title: loc(m.title), desc: loc(m.desc), tags: (Array.isArray(m.tags) ? m.tags : []).slice(0, 6).map(t => str(t, 24)),
      order: Number.isFinite(Number(m.order)) ? Number(m.order) : 999, free: m.free === true, addedAt: m.addedAt || '', isNew: live && (m.new === true || Date.now() - added < 21 * 86400000),
      url: live ? `/games/${id}/` : null, demoUrl: live ? `/games/${id}/?demo=1` : null
    };
  } catch { return null; }
}
export function listGames() {
  if (Date.now() - cache.at < 10000) return cache.list;
  let ids = []; try { ids = fs.readdirSync(GAMES_DIR, { withFileTypes: true }).filter(d => d.isDirectory() && /^[a-z0-9][a-z0-9-]{1,40}$/.test(d.name)).map(d => d.name); } catch {}
  const list = ids.map(read).filter(Boolean).sort((a, b) => (a.status === b.status ? 0 : a.status === 'live' ? -1 : 1) || a.order - b.order || String(b.addedAt).localeCompare(String(a.addedAt)));
  cache = { at: Date.now(), list }; return list;
}
