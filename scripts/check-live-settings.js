import fs from 'node:fs';
import assert from 'node:assert/strict';

const printer = fs.readFileSync('games/printer-studio/legacy.html', 'utf8');
const race = fs.readFileSync('games/marble-race/index.html', 'utf8');
const horse = fs.readFileSync('games/tikplay-racing/index.html', 'utf8');

function has(source, fragment, label) {
  assert.ok(source.includes(fragment), label + ' is missing');
}
function parseInlineScripts(source, label) {
  const blocks = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(code => code.trim());
  assert.ok(blocks.length, label + ' has no inline scripts');
  blocks.forEach((code, index) => {
    try { new Function(code); }
    catch (error) { throw new Error(label + ' inline script ' + index + ': ' + error.message); }
  });
}

[
  "function applyRoomSettings(s)",
  "eventType==='game-settings'",
  "x.gameSettings",
  "cfg.snd=s.sound===false?0:1",
  "cfg.lbOn=s.showLeaderboard===false?0:1",
  "cfg.sp=s.animationSpeed==='fast'?2.5:s.animationSpeed==='slow'?.75:1.5",
  "$('ch').style.display=supporters?'':'none'",
  "$('tops').style.display=supporters?'':'none'"
].forEach(fragment => has(printer, fragment, 'Printer Studio LIVE settings: ' + fragment));

[
  "settings: applyLiveSettings",
  "const simDt=dt*animationScale",
  "s.showLeaderboard===false?'none':''",
  "s.showSupporters===false",
  "liveSettings.sound===false",
  "raceTone(720,.09)",
  "raceTone(1040,.28)"
].forEach(fragment => has(race, fragment, 'Marble Race LIVE settings: ' + fragment));

[
  "settings:applyLiveSettings",
  "gift:onLiveGift",
  "function onLiveGift(e)",
  "tickMs=s.animationSpeed==='fast'?95:s.animationSpeed==='slow'?310:180",
  "liveSettings.sound===false",
  "$('leaders').style.display=s.showLeaderboard===false?'none':''",
  "$('feed').style.display=s.showSupporters===false?'none':''"
].forEach(fragment => has(horse, fragment, 'TikPlay Racing LIVE settings: ' + fragment));

parseInlineScripts(printer, 'Printer Studio');
parseInlineScripts(race, 'Marble Race');
parseInlineScripts(horse, 'TikPlay Racing');
console.log('LIVE game settings checks passed: printer, marble race and horse racing.');
