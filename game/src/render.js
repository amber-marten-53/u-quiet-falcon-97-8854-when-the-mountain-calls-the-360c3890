// The screen, as text: a map of spans, a ledger of quest and gear, the threat sheet, the log and
// the two overlays. Nothing here changes the game; it reads state and writes HTML.

import {
  MAP_W, MAP_H, REGIONS, GEAR_BY_ID, QUESTS, HELP, CREDITS,
  WALL, WATER, CHASM, BRAMBLE, SCREE, BRIDGE, CAIRN, ALTAR, RELIC, HOME, HAZARDS,
} from './config.js';
import { sightRadius, visibleToPlayer, threats } from './entities.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function bar(value, max, width = 10) {
  const filled = Math.max(0, Math.min(width, Math.round((value / max) * width)));
  return `[${'#'.repeat(filled)}${'.'.repeat(width - filled)}]`;
}

function wrap(text, width) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line.length + word.length + 1 > width) { lines.push(line); line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

const TILE_CLASS = {
  [WALL]: 'wall', [WATER]: 'water', [CHASM]: 'chasm', [BRAMBLE]: 'bramble',
  [SCREE]: 'scree', [BRIDGE]: 'bridge', [CAIRN]: 'cairn', [ALTAR]: 'altar',
  [RELIC]: 'relic', [HOME]: 'home', '!': 'loot', '<': 'exit', '>': 'exit', '^': 'exit', 'v': 'exit',
  T: 'wall',
};

function mapHtml(state) {
  const region = state.region;
  const radius = sightRadius(state);
  const rows = [];
  for (let y = 0; y < MAP_H; y++) {
    let row = '';
    for (let x = 0; x < MAP_W; x++) {
      const t = region.grid[y][x];
      const seenBefore = region.seen.has(`${x},${y}`);
      const visible = Math.max(Math.abs(x - state.player.x), Math.abs(y - state.player.y)) <= radius;
      if (visible) region.seen.add(`${x},${y}`);
      if (!seenBefore && !visible) { row += ' '; continue; }
      if (state.player.x === x && state.player.y === y) { row += '<span class="pc">@</span>'; continue; }
      const monster = region.monsters?.find((m) => m.hp > 0 && m.x === x && m.y === y);
      if (monster && visible) { row += `<span class="mob ${monster.def.tint}">${esc(monster.type)}</span>`; continue; }
      const cls = TILE_CLASS[t] ?? 'floor';
      const dim = visible ? '' : ' dim';
      row += `<span class="t ${cls}${dim}">${esc(t)}</span>`;
    }
    rows.push(row);
  }
  return rows.join('\n');
}

function passMap(state) {
  const pass = state.pass;
  const has = (a, b) => pass.edges.has(a < b ? `${a}:${b}` : `${b}:${a}`);
  const node = (i) => {
    const here = state.region.idx === i;
    const seen = pass.visited.has(i);
    return `<span class="node${here ? ' here' : seen ? ' seen' : ''}">${i + 1}</span>`;
  };
  const gap = (a, b) => (has(a, b) ? '<span class="link">--</span>' : '  ');
  const vgap = (a, b) => (has(a, b) ? '<span class="link">|</span>' : ' ');
  return [
    `${node(0)}${gap(0, 1)}${node(1)}${gap(1, 2)}${node(2)}`,
    `${vgap(0, 3)}  ${vgap(1, 4)}  ${vgap(2, 5)}`,
    `${node(3)}${gap(3, 4)}${node(4)}${gap(4, 5)}${node(5)}`,
    `${vgap(3, 6)}  ${vgap(4, 7)}  ${vgap(5, 8)}`,
    `${node(6)}${gap(6, 7)}${node(7)}${gap(7, 8)}${node(8)}`,
  ].join('\n');
}

function threatsHtml(state) {
  const list = threats(state);
  const panel = list.length === 0
    ? ['<span class="dimtext">nothing in sight</span>']
    : list.flatMap((t) => [
      `<span class="mob ${t.tint}">${esc(t.glyph)}</span> <span class="tname">${esc(t.name)}</span> <span class="dimtext">${t.hp}</span>`,
      `<span class="intent">${esc(t.line)}</span>`,
    ]);
  return panel.join('\n');
}

function panelHtml(state) {
  const pass = state.pass;
  const quest = pass.quest;
  const status = pass.resolved
    ? 'QUEST ANSWERED — BRING IT HOME'
    : (pass.quest.id === 'beast' ? 'THE BEAST STILL BREATHES' : 'QUEST STILL OPEN');
  const gear = state.gear.length === 0
    ? ['<span class="dimtext">empty hands</span>']
    : state.gear.map((id) => `<span class="gear">${esc(GEAR_BY_ID[id].name)}</span>`);
  const clue = state.clueText
    ? wrap(state.clueText.replace(/"/g, ''), 28).map(esc).join('<br>')
    : '<span class="dimtext">no true cairn read yet</span>';
  const regionName = REGIONS[state.region.idx].name;
  return `
    <div class="brand">WHEN THE<br>MOUNTAIN<br>CALLS</div>
    <div class="sub">a seeded ASCII pass</div>
    <div class="rule"></div>
    <div class="kv"><span>seed</span><span class="val">${pass.seed}</span></div>
    <div class="kv"><span>turn</span><span class="val">${state.turn}</span></div>
    <div class="kv"><span>region</span><span class="val">${state.region.idx + 1}/9</span></div>
    <div class="regionname">${esc(regionName)}</div>
    <div class="rule"></div>
    <div class="kv"><span>health</span><span class="val">${state.hp}/${state.maxHp}</span></div>
    <div class="bar hp">${bar(state.hp, state.maxHp)}</div>
    <div class="kv"><span>breath</span><span class="val">${state.stam}/${state.maxStam}</span></div>
    <div class="bar st">${bar(state.stam, state.maxStam)}</div>
    <div class="rule"></div>
    <div class="label">QUEST</div>
    <div class="quest">${esc(quest.title)}</div>
    <div class="questdo">${wrap(quest.do, 28).map(esc).join('<br>')}</div>
    <div class="status">${esc(status)}</div>
    <div class="rule"></div>
    <div class="label">CLUE</div>
    <div class="clue">${clue}</div>
    <div class="rule"></div>
    <div class="label">GEAR</div>
    <div class="gearlist">${gear.join(' ')}</div>
    <div class="rule"></div>
    <div class="label">PASS</div>
    <pre class="passmap">${passMap(state)}</pre>
  `;
}

function logHtml(state) {
  const lines = state.log.slice(-6);
  return lines.map((l, i) => `<div class="line${i === lines.length - 1 ? ' last' : ''}">${esc(l)}</div>`).join('');
}

function threatSide(state) {
  return `
    <div class="label">THREATS</div>
    <div class="threats">${threatsHtml(state)}</div>
    <div class="rule"></div>
    <div class="label">GROUND</div>
    <div class="legend">
      <div><span class="t chasm">^</span> cleft: rope bridges it</div>
      <div><span class="t bramble">"</span> bramble: axe cuts it</div>
      <div><span class="t scree">%</span> scree: loud, slows none</div>
      <div><span class="t water">~</span> deep water: go around</div>
      <div><span class="t exit">^v&lt;&gt;</span> border gate</div>
    </div>
    <div class="rule"></div>
    <div class="label">KEYS</div>
    <div class="keys">
      ${HELP.map(([k, what]) => `<div><span class="key">${esc(k)}</span> ${esc(what)}</div>`).join('')}
      <div><span class="key">r</span> start the pass again</div>
    </div>
    <div class="rule"></div>
    <div class="label">THE PASS CHANGES</div>
    <div class="dimtext small">Every way you re-enter has moved: water, bramble, a fallen wall, a new beast. Read the log.</div>
    <div class="rule"></div>
    <div class="smallcredits">${esc(CREDITS)}</div>
  `;
}

function overlay(state, screen) {
  if (screen === 'title') {
    return `<div class="overlay">
      <div class="card">
        <div class="big">WHEN THE<br>MOUNTAIN<br>CALLS</div>
        <div class="tag">an ASCII roguelike of one pass, nine regions and one question</div>
        <div class="rule"></div>
        <div class="cardrow"><span>seed</span><b>${state.pass.seed}</b></div>
        <div class="cardrow"><span>quest</span><b>${esc(state.pass.quest.title)}</b></div>
        <div class="cardrow"><span>pass</span><b>nine seeded regions, one @, one way home</b></div>
        <div class="rule"></div>
        <div class="cardtext">Read the cairns for a true clue. Gear opens what muscle cannot: rope over cleft, axe through bramble, torch against the cold shades. The mountain changes behind you when you turn back.</div>
        <div class="smallcredits">${esc(CREDITS)}</div>
        <div class="startline">press ENTER to take the first step</div>
      </div>
    </div>`;
  }
  if (screen === 'dead' || screen === 'won') {
    const won = screen === 'won';
    return `<div class="overlay">
      <div class="card end">
        <div class="big">${won ? 'YOU COME HOME' : 'THE PASS KEEPS YOU'}</div>
        <div class="tag">${won ? 'the mountain lets you go' : esc(state.deathCause)}</div>
        <div class="rule"></div>
        <div class="cardrow"><span>outcome</span><b>${won ? 'the quest is settled' : 'death ends the run'}</b></div>
        <div class="cardrow"><span>quest</span><b>${esc(state.pass.quest.title)}</b></div>
        <div class="cardrow"><span>turns</span><b>${state.turn}</b></div>
        <div class="cardrow"><span>regions crossed</span><b>${state.pass.stats.regions.size}/9</b></div>
        <div class="cardrow"><span>beasts felled</span><b>${state.pass.stats.kills}</b></div>
        <div class="cardrow"><span>gear carried</span><b>${state.gear.length === 0 ? 'none' : state.gear.map((id) => esc(GEAR_BY_ID[id].name)).join(', ')}</b></div>
        <div class="rule"></div>
        <div class="epitaph">${won
          ? 'The hearth takes the weight from your hands. Somewhere above, the pass rearranges itself for the next one.'
          : esc(epitaph(state))}</div>
        <div class="rule"></div>
        <div class="smallcredits">${esc(CREDITS)}</div>
        <div class="startline">press R to walk the pass again</div>
      </div>
    </div>`;
  }
  return '';
}

function epitaph(state) {
  const where = REGIONS[state.region.idx].name;
  return `Found in ${where}, turn ${state.turn}, with ${state.pass.resolved ? 'the quest answered but not carried home' : 'the quest still open'}.`;
}

export function render(state, screen) {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="screen">
      <aside class="panel left">${panelHtml(state)}</aside>
      <main class="board">
        <div class="maphead">
          <span>REGION ${state.region.idx + 1}/9 · ${esc(REGIONS[state.region.idx].name).toUpperCase()}</span>
          <span class="dimtext">${state.pass.resolved ? 'the way back is changed' : 'the pass waits'}</span>
        </div>
        <pre class="map">${mapHtml(state)}</pre>
        <div class="log">${logHtml(state)}</div>
      </main>
      <aside class="panel right">${threatSide(state)}</aside>
    </div>
    ${overlay(state, screen)}
  `;
  document.body.dataset.screen = screen;
}

export function screenClass(screen) {
  return screen;
}
