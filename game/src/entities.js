// Everything that takes a turn: the adventurer's moves and gear, the monsters' telegraphed
// intentions, damage, death. Terrain comes from world.js; the numbers from config.js.

import {
  MAP_W, MAP_H, PLAYER_HP, MAX_STAMINA, SIGHT, MAX_LOG,
  WALL, FLOOR, WATER, CHASM, BRAMBLE, SCREE, BRIDGE, CAIRN, ALTAR, RELIC, HOME,
  HAZARDS, SOLID, GEAR_BY_ID, MONSTERS, REGIONS,
} from './config.js';
import {
  key, inBounds, tileAt, setTile, walkable, isExit, lineClear, takeItem,
  buildRegion, mutateRegion, startingRegion, regionAt,
} from './world.js';
import { streamFor } from './random.js';

const DIRS = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };

export function createState(pass) {
  const region = startingRegion(pass);
  pass.regions.set(0, region);
  pass.visited.add(0);
  region.monsters = spawnMonsters(pass, region);
  const state = {
    pass,
    region,
    player: { x: region.entry.x, y: region.entry.y },
    hp: PLAYER_HP,
    maxHp: PLAYER_HP,
    stam: MAX_STAMINA,
    maxStam: MAX_STAMINA,
    gear: [],
    armour: 0,
    focus: 0,
    turn: 0,
    lastDir: { x: 1, y: 0 },
    log: [],
    over: false,
    won: false,
    deathCause: '',
    clueText: '',
    noise: 0,
  };
  state.log.push('You reach the Trailhead with the seed of the pass in your pocket.');
  state.log.push(`The mountain asks one thing: ${pass.quest.title.toLowerCase()}.`);
  return state;
}

export function say(state, text) {
  state.log.push(text);
  if (state.log.length > MAX_LOG) state.log.shift();
}

export function gearHas(state, id) {
  return state.gear.includes(id);
}

export function addGear(state, id) {
  if (!gearHas(state, id)) state.gear.push(id);
}

export function sightRadius(state) {
  if (!state.region.dark || gearHas(state, 'lamp')) return gearHas(state, 'torch') ? 9 : SIGHT;
  return gearHas(state, 'torch') ? 7 : 3;
}

export function visibleToPlayer(state, x, y) {
  const radius = sightRadius(state);
  return Math.max(Math.abs(x - state.player.x), Math.abs(y - state.player.y)) <= radius;
}

function distance(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function occupied(region, x, y) {
  return region.monsters.some((m) => m.hp > 0 && m.x === x && m.y === y);
}

// A region's monsters: a handful by theme, scaled a little by how high the pass has climbed,
// with the quest beast waiting in the sanctum.
export function spawnMonsters(pass, region) {
  const rng = streamFor(pass.seed, region.idx, 211);
  const idx = region.idx;
  const theme = [null, ['w'], ['a'], ['l'], ['s'], ['w', 'O'], ['O'], ['w'], ['s']][idx] ?? ['w'];
  const out = [];
  const spots = monsterSpots(region, rng);
  const count = idx === 0 ? 0 : rng.range(1, 2) + (idx >= 6 ? 1 : 0);
  for (let i = 0; i < count && i < spots.length; i++) {
    const type = rng.pick(theme);
    out.push(makeMonster(type, spots[i].x, spots[i].y, idx >= 6 ? 1 : 0));
  }
  if (pass.quest.id === 'beast' && idx === pass.objective && region.sanctum) {
    out.push(makeMonster('B', region.sanctum.cx, region.sanctum.cy, 0));
  }
  return out;
}

function makeMonster(type, x, y, bonus) {
  const def = MONSTERS[type];
  const hp = def.hp + bonus;
  return { type, def, x, y, hp, maxHp: hp, intent: 'unaware', awake: false, cooldown: 0, flee: 0, stun: 0 };
}

function monsterSpots(region, rng) {
  const spots = [];
  const rooms = rng.shuffle(region.rooms);
  for (const room of rooms) {
    for (let tries = 0; tries < 12; tries++) {
      const x = rng.range(room.x, room.x + room.w - 1);
      const y = rng.range(room.y, room.y + room.h - 1);
      if (tileAt(region, x, y) !== region.def.floor) continue;
      if (isExit(region, x, y)) continue;
      if (region.sanctum && Math.abs(x - region.sanctum.cx) <= 2 && Math.abs(y - region.sanctum.cy) <= 1) continue;
      if (spots.some((s) => Math.abs(s.x - x) + Math.abs(s.y - y) < 3)) continue;
      spots.push({ x, y });
      break;
    }
  }
  return spots;
}

// ---- the player's actions ----

export function beginTurn(state) {
  state.armour = 0;
}

export function actMove(state, dx, dy) {
  state.lastDir = { x: dx, y: dy };
  return tryMove(state, dx, dy);
}

export function actWait(state) {
  say(state, 'You hold still and listen.');
}

export function actGuard(state) {
  const bonus = 3 + (gearHas(state, 'shield') ? 3 : 0);
  state.armour = bonus;
  state.focus = 1;
  state.stam = Math.min(state.maxStam, state.stam + 1);
  say(state, `You set your shoulder${gearHas(state, 'shield') ? ' behind the shield' : ''}: ${bonus} damage turned aside this turn.`);
}

export function actShove(state) {
  if (state.stam < 2) { say(state, 'Not enough breath to shove.'); return false; }
  const m = state.region.monsters.find((m) => m.hp > 0 && distance(m, state.player) <= 1);
  if (!m) { say(state, 'Nothing within arm\'s reach to shove.'); return false; }
  state.stam -= 2;
  const dx = Math.sign(m.x - state.player.x);
  const dy = Math.sign(m.y - state.player.y);
  const nx = m.x + dx;
  const ny = m.y + dy;
  const ground = tileAt(state.region, nx, ny);
  if (HAZARDS.has(ground)) {
    m.hp = 0;
    state.pass.stats.kills++;
    say(state, `You shove the ${m.def.name} into the ${ground === CHASM ? 'cleft' : 'water'}. It does not come back.`);
    return true;
  }
  if (ground === WALL || ground === BRAMBLE || occupied(state.region, nx, ny)) {
    m.hp -= 1;
    m.stun = 1;
    say(state, `The ${m.def.name} takes the shove against stone: 1 damage, and it staggers.`);
    return true;
  }
  m.x = nx;
  m.y = ny;
  m.stun = 1;
  say(state, `You shove the ${m.def.name} back a step.`);
  return true;
}

export function actBrandish(state) {
  if (!gearHas(state, 'torch')) { say(state, 'You have no torch to brandish.'); return false; }
  if (state.stam < 1) { say(state, 'The torch arm is too tired.'); return false; }
  state.stam -= 1;
  let hits = 0;
  for (const m of state.region.monsters) {
    if (m.hp <= 0) continue;
    if (distance(m, state.player) > 2) continue;
    hits++;
    if (m.type === 's') {
      m.hp -= 3;
      say(state, `The torchlight takes the cold shade: 3 damage.`);
    } else if (m.type === 'w') {
      m.flee = 2;
      say(state, `The ${m.def.name} flinches from the flame and breaks away.`);
    } else {
      m.hp -= 1;
      say(state, `The flame singes the ${m.def.name}: 1 damage.`);
    }
    if (m.hp <= 0) { state.pass.stats.kills++; say(state, `The ${m.def.name} falls.`); }
  }
  if (hits === 0) say(state, 'You wave the torch at the dark. Nothing answers.');
  wakeNear(state, 6);
  return true;
}

export function actInteract(state) {
  const p = state.player;
  const region = state.region;
  for (const [dx, dy] of [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const x = p.x + dx;
    const y = p.y + dy;
    const t = tileAt(region, x, y);
    if (t === CAIRN) {
      const cairn = region.cairns.find((c) => c.x === x && c.y === y);
      if (!cairn) continue;
      say(state, 'You kneel at the cairn and read the cut letters:');
      say(state, `  ${cairn.text}`);
      if (cairn.lie) say(state, `  ${cairn.lie}`);
      if (cairn.truth) {
        state.clueText = cairn.text;
        state.pass.stats.clues++;
        say(state, 'The stone is warm. This one is true.');
      }
      return true;
    }
    if (t === ALTAR && state.pass.quest.id === 'curse') {
      if (state.pass.resolved) { say(state, 'The altar is cold now. The knot is already broken.'); return true; }
      setTile(region, x, y, FLOOR);
      state.pass.resolved = true;
      say(state, 'You lay both hands on the altar and pull the curse apart.');
      say(state, 'The mountain exhales. Now carry the quiet home to the Trailhead hearth.');
      return true;
    }
    if (t === RELIC && state.pass.quest.id === 'relic') {
      setTile(region, x, y, FLOOR);
      state.pass.resolved = true;
      say(state, 'You lift the Sunken Relic from its niche. It is heavier than it looks.');
      say(state, 'The way home is open. The pass will not be the same on the way back.');
      return true;
    }
  }
  say(state, 'There is nothing here to touch.');
  return false;
}

function tryMove(state, dx, dy) {
  const region = state.region;
  const p = state.player;
  const x = p.x + dx;
  const y = p.y + dy;
  if (!inBounds(x, y)) return false;
  const monster = region.monsters.find((m) => m.hp > 0 && m.x === x && m.y === y);
  if (monster) return attack(state, monster);
  const t = tileAt(region, x, y);

  if (isExit(region, x, y)) {
    const exit = region.exits.find((e) => e.x === x && e.y === y);
    if (exit) { enterRegion(state, exit); return true; }
  }
  if (t === WALL) { say(state, 'Stone. The pass does not open there.'); return false; }
  if (t === WATER) { say(state, 'The water is deep and cold. You need another way.'); return false; }
  if (t === BRAMBLE) {
    if (gearHas(state, 'axe')) {
      setTile(region, x, y, region.def.floor);
      say(state, 'You cut the bramble down with the axe. A way opens.');
      return true;
    }
    say(state, 'Thorn bramble, shoulder high. An axe would settle it.');
    return false;
  }
  if (t === CHASM) {
    if (!gearHas(state, 'rope')) { say(state, 'The cleft is too wide without a rope.'); return false; }
    if (state.stam < 2) { say(state, 'You have no breath left to set the rope.'); return false; }
    state.stam -= 2;
    setTile(region, x, y, BRIDGE);
    say(state, 'You set the rope across the cleft and cross.');
    p.x = x; p.y = y;
    state.pass.stats.steps++;
    return true;
  }
  if (t === CAIRN || t === ALTAR || t === RELIC) {
    if (t === RELIC && state.pass.quest.id === 'relic') { say(state, 'The relic waits in its niche. Press e to take it.'); return false; }
    say(state, t === CAIRN ? 'A cairn of stacked stones. Press e to read it.' : 'A cold altar. Press e to use it.');
    return false;
  }
  if (t === SCREE && !gearHas(state, 'boots')) {
    say(state, 'Loose scree shifts underfoot, loud enough to wake the pass.');
    wakeNear(state, 9);
  }
  if (t === '!') {
    const item = takeItem(region, x, y);
    if (item && item.kind === 'gear') {
      addGear(state, item.id);
      say(state, `You take the ${GEAR_BY_ID[item.id].name}. ${GEAR_BY_ID[item.id].note}.`);
    } else if (item) {
      if (state.hp >= state.maxHp) {
        region.items.push(item);
        setTile(region, x, y, '!');
        say(state, 'A spring draught, but you are whole. You leave it for the way back.');
        return false;
      }
      state.hp = Math.min(state.maxHp, state.hp + 4);
      say(state, 'You drink the spring draught: 4 health returns.');
    }
  }
  if (t === HOME && state.pass.resolved) {
    state.won = true;
    say(state, 'You set the quest down at the Trailhead hearth. The mountain lets you go.');
    return true;
  }
  p.x = x;
  p.y = y;
  state.pass.stats.steps++;
  if (t === HOME) say(state, 'The hearth is cold. The pass is not finished with you yet.');
  return true;
}

function attack(state, monster) {
  const weapon = gearHas(state, 'axe') ? 3 : 1;
  const bonus = state.focus;
  if (monster.type === 's') {
    say(state, `Your ${gearHas(state, 'axe') ? 'axe' : 'blade'} passes through the cold shade. Steel is no use; torchlight is.`);
    return true;
  }
  const dmg = weapon + bonus;
  state.focus = 0;
  monster.hp -= dmg;
  monster.awake = true;
  if (monster.hp <= 0) {
    state.pass.stats.kills++;
    say(state, `You strike the ${monster.def.name} for ${dmg}. It falls.`);
    if (monster.type === 'B') {
      state.pass.resolved = true;
      say(state, 'The beast comes apart into ordinary stone. The sanctum is quiet.');
      say(state, 'Carry the quiet home to the Trailhead hearth.');
    }
  } else {
    say(state, `You strike the ${monster.def.name} for ${dmg}. It has ${monster.hp} left.`);
  }
  return true;
}

// Border gate: cross to the region on the other side. The first visit is a fresh layout; every
// later one finds the pass changed.
function enterRegion(state, exit) {
  const pass = state.pass;
  const here = state.region;
  const target = exit.to;
  let region = pass.regions.get(target);
  const visited = pass.visited.has(target);
  if (!region) {
    region = buildRegion(pass, target);
    pass.regions.set(target, region);
  }
  if (!region.monsters) region.monsters = spawnMonsters(pass, region);
  const paired = region.exits.find((e) => e.to === here.idx);
  const arrive = paired ? paired.inward : region.exits[0] ? region.exits[0].inward : region.entry;
  state.region = region;
  state.player = { x: arrive.x, y: arrive.y };
  region.entry = arrive;
  // A monster already standing in the gate is nudged aside; the adventurer never shares a tile.
  for (const m of region.monsters) {
    if (m.hp <= 0 || m.x !== arrive.x || m.y !== arrive.y) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
      const x = arrive.x + dx;
      const y = arrive.y + dy;
      if (!walkable(region, x, y) || occupied(region, x, y)) continue;
      m.x = x;
      m.y = y;
      break;
    }
  }
  pass.visited.add(target);
  pass.stats.regions.add(target);
  say(state, `You cross into ${REGIONS[target].name} (${target + 1}/9).`);
  if (visited && !region.mutated) {
    const message = mutateRegion(pass, region, false, arrive);
    say(state, message);
    if (pass.resolved) pass.returning = true;
  }
  if (pass.resolved) pass.returning = true;
}

// ---- the monsters' answer ----

export function actMonsters(state) {
  const region = state.region;
  const p = state.player;
  if (!region.monsters) return;
  for (const m of region.monsters) {
    if (m.hp <= 0) continue;
    if (m.stun > 0) { m.stun--; continue; }
    if (m.flee > 0) { m.flee--; stepAway(region, m, p); continue; }
    const dist = distance(m, p);
    if (!m.awake) {
      if (dist <= m.def.sight && lineClear(region, m, p)) m.awake = true;
      else continue;
    }
    planAndAct(state, m, dist);
  }
}

function planAndAct(state, m, dist) {
  const region = state.region;
  const p = state.player;
  if (m.cooldown > 0) { m.cooldown--; }
  switch (m.type) {
    case 'w': {
      if (dist <= 1) { m.intent = 'bites'; hitPlayer(state, 2, m.def.name); return; }
      if (m.intent === 'crouch' && dist <= 4) {
        m.intent = 'leaps';
        leapToward(region, m, p);
        if (distance(m, p) <= 1) hitPlayer(state, 3, m.def.name);
        m.intent = 'pacing';
        return;
      }
      if (dist <= 5 && lineClear(region, m, p)) {
        m.intent = 'crouches to leap';
        say(state, `The ${m.def.name} crouches, gathering itself to spring.`);
        return;
      }
      m.intent = 'paces closer';
      stepToward(region, m, p, 2);
      return;
    }
    case 'O': {
      if (dist <= 1) {
        if (m.intent === 'fists raised') { m.intent = 'slams'; hitPlayer(state, 5, m.def.name); return; }
        m.intent = 'fists raised';
        say(state, `The ${m.def.name} raises both fists. Next turn it will bring them down.`);
        return;
      }
      m.intent = 'lumbers closer';
      if (m.cooldown === 0) { stepToward(region, m, p, 1); m.cooldown = 2; }
      return;
    }
    case 'a': {
      if (dist <= 1) {
        m.intent = 'draws a knife';
        hitPlayer(state, 1, m.def.name);
        stepAway(region, m, p);
        return;
      }
      if (dist <= 7 && lineClear(region, m, p)) {
        if (m.intent === 'arrow drawn') { m.intent = 'shoots'; hitPlayer(state, 2, m.def.name); return; }
        m.intent = 'arrow drawn';
        say(state, `The ${m.def.name} draws a bead on you. A wall would break the line.`);
        return;
      }
      m.intent = 'repositions';
      stepToward(region, m, p, 1);
      return;
    }
    case 'l': {
      if (dist <= 1) { m.intent = 'drains'; hitPlayer(state, 2, m.def.name); m.hp = Math.min(m.maxHp, m.hp + 1); say(state, `The ${m.def.name} drinks and knits itself: 1 healed.`); return; }
      m.intent = 'slides closer';
      stepToward(region, m, p, 1);
      return;
    }
    case 's': {
      if (dist <= 1) {
        m.intent = 'touches you';
        hitPlayer(state, 1, m.def.name);
        state.stam = Math.max(0, state.stam - 1);
        say(state, 'The cold takes a breath from you.');
        return;
      }
      m.intent = 'drifts closer';
      stepToward(region, m, p, 1);
      return;
    }
    case 'B': {
      if (dist <= 1) {
        if (m.intent === 'slam') { m.intent = 'slam'; hitPlayer(state, 4, m.def.name); return; }
        m.intent = 'slam';
        say(state, 'The beast plants its feet. The mountain stirs under the blow to come.');
        return;
      }
      m.intent = 'the mountain stirs';
      stepToward(region, m, p, 1);
      return;
    }
    default:
      stepToward(region, m, p, 1);
  }
}

function hitPlayer(state, dmg, source) {
  const taken = Math.max(0, dmg - state.armour);
  state.hp -= taken;
  if (taken === 0) say(state, `You turn the ${source}'s blow aside.`);
  else say(state, `The ${source} hits you for ${taken}.`);
  if (state.hp <= 0) {
    state.over = true;
    state.deathCause = `A ${source}'s blow`;
  }
}

function stepToward(region, m, target, steps) {
  for (let i = 0; i < steps; i++) {
    const options = [];
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = m.x + dx;
      const y = m.y + dy;
      const d = Math.max(Math.abs(x - target.x), Math.abs(y - target.y));
      if (!walkable(region, x, y)) continue;
      if (HAZARDS.has(tileAt(region, x, y))) continue;
      if (occupied(region, x, y)) continue;
      options.push({ x, y, d });
    }
    options.sort((a, b) => a.d - b.d);
    if (options.length === 0) return;
    const before = Math.max(Math.abs(m.x - target.x), Math.abs(m.y - target.y));
    const best = options[0];
    if (best.d >= before) return;
    m.x = best.x;
    m.y = best.y;
  }
}

function stepAway(region, m, target) {
  const options = [];
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = m.x + dx;
    const y = m.y + dy;
    if (!walkable(region, x, y) || HAZARDS.has(tileAt(region, x, y))) continue;
    if (occupied(region, x, y)) continue;
    const d = Math.max(Math.abs(x - target.x), Math.abs(y - target.y));
    if (d > 1) options.push({ x, y, d });
  }
  options.sort((a, b) => b.d - a.d);
  if (options.length > 0) { m.x = options[0].x; m.y = options[0].y; }
}

function leapToward(region, m, target) {
  for (let i = 0; i < 2; i++) {
    const options = [];
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = m.x + dx;
      const y = m.y + dy;
      if (!walkable(region, x, y) || HAZARDS.has(tileAt(region, x, y))) continue;
      if (occupied(region, x, y)) continue;
      const d = Math.max(Math.abs(x - target.x), Math.abs(y - target.y));
      options.push({ x, y, d });
    }
    options.sort((a, b) => a.d - b.d);
    if (options.length === 0 || options[0].d >= Math.max(Math.abs(m.x - target.x), Math.abs(m.y - target.y))) return;
    m.x = options[0].x;
    m.y = options[0].y;
  }
}

export function wakeNear(state, radius) {
  for (const m of state.region.monsters) {
    if (m.hp <= 0) continue;
    const d = Math.max(Math.abs(m.x - state.player.x), Math.abs(m.y - state.player.y));
    if (d <= radius) m.awake = true;
  }
}

export function finishTurn(state) {
  state.turn++;
  state.pass.stats.turns = state.turn;
  if (state.turn % 4 === 0) state.stam = Math.min(state.maxStam, state.stam + 1);
  if (state.hp > state.maxHp) state.hp = state.maxHp;
}

// The threat sheet: what the panel shows before the next turn lands.
export function threats(state) {
  const out = [];
  for (const m of state.region.monsters) {
    if (m.hp <= 0) continue;
    if (!visibleToPlayer(state, m.x, m.y)) continue;
    out.push({
      glyph: m.type,
      name: m.def.name,
      hp: m.hp,
      line: m.awake ? m.intent : 'unaware of you',
      tell: m.def.tell,
      tint: m.def.tint,
    });
    if (out.length >= 4) break;
  }
  return out;
}
