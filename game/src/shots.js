// Staged scenes for the four screenshots. Each one builds real world state with world.js and
// then lets the real turn code speak, so the pixels are the game's own. Only the positions and
// the moment in the run are chosen here; a shot never paints anything itself.

import { MAP_W, MAP_H, FLOOR, MONSTERS, REGIONS } from './config.js';
import { buildRegion, tileAt, walkable, mutateRegion } from './world.js';
import { say, addGear, beginTurn, actGuard, actMonsters, finishTurn, spawnMonsters } from './entities.js';

function markSeen(region) {
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) region.seen.add(`${x},${y}`);
}

function monster(type, x, y) {
  const def = MONSTERS[type];
  return { type, def, x, y, hp: def.hp, maxHp: def.hp, intent: 'unaware', awake: true, cooldown: 0, flee: 0, stun: 0 };
}

// The true cairn's line, built the same way buildRegion writes it, so the panel shows what a
// player who read the right cairn would carry.
function trueClue(state) {
  for (const [, plan] of state.pass.cairns) {
    if (!plan.trueClue) continue;
    const target = REGIONS[plan.names];
    const thing = state.pass.quest.id === 'relic' ? 'relic' : state.pass.quest.id === 'curse' ? 'knot' : 'beast';
    return `"The pass keeps faith: the ${thing} waits in ${target.name} (${plan.names + 1}/9), by ${target.landmark}."`;
  }
  return '';
}

function clearLine(region, ax, ay, bx, by) {
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  for (let i = 1; i < steps; i++) {
    const x = Math.round(ax + ((bx - ax) * i) / steps);
    const y = Math.round(ay + ((by - ay) * i) / steps);
    if (!walkable(region, x, y)) return false;
  }
  return true;
}

function takeRegion(state, idx) {
  const region = buildRegion(state.pass, idx);
  state.pass.regions.set(idx, region);
  state.pass.visited.add(idx);
  state.pass.stats.regions.add(idx);
  state.region = region;
  if (!region.monsters) region.monsters = spawnMonsters(state.pass, region);
  markSeen(region);
  return region;
}

export function stage(state, name) {
  if (name === 'start') return 'title';
  if (name === 'encounter') { stageEncounter(state); return 'play'; }
  if (name === 'return') { stageReturn(state); return 'play'; }
  if (name === 'end') { stageEnd(state); return 'dead'; }
  return 'title';
}

// An ordinary encounter on the Cleft: a hound closing, an archer with a clear line, and a
// player who guards. Every line in the log is written by the real turn code.
function stageEncounter(state) {
  const region = takeRegion(state, 5);
  let spot = null;
  for (let y = 2; y < MAP_H - 2 && !spot; y++) {
    for (let x = 2; x < MAP_W - 6 && !spot; x++) {
      if (tileAt(region, x, y) !== FLOOR) continue;
      if (![1, 2, 3, 4].every((d) => tileAt(region, x + d, y) === FLOOR)) continue;
      if (!clearLine(region, x, y, x + 4, y)) continue;
      spot = { x, y };
    }
  }
  if (!spot) spot = { x: region.rooms[0].x + 1, y: region.rooms[0].y + 1 };
  state.player = { x: spot.x, y: spot.y };
  region.monsters = [monster('w', spot.x + 2, spot.y), monster('a', spot.x + 4, spot.y)];
  state.hp = 11;
  state.stam = 4;
  state.turn = 47;
  addGear(state, 'rope');
  addGear(state, 'axe');
  addGear(state, 'shield');
  state.clueText = trueClue(state);
  say(state, 'You cross into The Cleft (6/9). The narrow bridge of stone is watched.');
  say(state, "Two threats, one guard: cut the archer's line, or shove the hound into the cleft.");
  beginTurn(state);
  actGuard(state);
  actMonsters(state);
  finishTurn(state);
}

// The way back through a region already crossed: the same mutation the game runs, asked for
// the weather rather than a fallen wall, so the screenshot shows the pass rearranged.
function stageReturn(state) {
  const region = takeRegion(state, 3);
  state.pass.resolved = true;
  state.pass.returning = true;
  state.player = { x: region.rooms[0].x + 1, y: region.rooms[0].y + 1 };
  const message = mutateRegion(state.pass, region, true, state.player);
  state.hp = 8;
  state.stam = 3;
  state.turn = 132;
  addGear(state, 'rope');
  addGear(state, 'axe');
  addGear(state, 'torch');
  state.clueText = trueClue(state);
  say(state, 'You cross into The Weeping Spring (4/9). The way home is not the way you came.');
  if (message) say(state, message);
  say(state, 'The quest is answered. Carry it down to the Trailhead hearth.');
}

// A death worth showing: the brute's telegraphed slam lands on a player with no guard left.
function stageEnd(state) {
  const region = takeRegion(state, 6);
  state.player = { x: region.rooms[0].x + 2, y: region.rooms[0].y + 1 };
  region.monsters = [monster('O', state.player.x + 1, state.player.y)];
  state.hp = 3;
  state.turn = 96;
  state.pass.stats.kills = 3;
  state.pass.stats.regions.add(0);
  state.pass.stats.regions.add(2);
  state.pass.stats.regions.add(4);
  addGear(state, 'axe');
  addGear(state, 'shield');
  say(state, 'You cross into The Ruined Watch (7/9). The brute fills the doorway.');
  beginTurn(state);
  actMonsters(state);
  beginTurn(state);
  actMonsters(state);
  state.over = true;
}
