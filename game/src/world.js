// The pass: a 3x3 graph of nine regions, each laid out as ASCII rooms and corridors from the
// seed. This file owns terrain, loot, cairns, the sanctum and the weather that changes a region
// when you come back through it. It never moves a monster: entities.js does that.

import {
  MAP_W, MAP_H, WALL, FLOOR, WATER, CHASM, BRAMBLE, SCREE, BRIDGE, CAIRN, ALTAR, RELIC,
  HAZARDS, SOLID, REGIONS, GEAR, QUESTS,
} from './config.js';
import { createRandom, streamFor } from './random.js';

export const key = (x, y) => `${x},${y}`;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
export const tileAt = (r, x, y) => (inBounds(x, y) ? r.grid[y][x] : WALL);
export const setTile = (r, x, y, ch) => { if (inBounds(x, y)) r.grid[y][x] = ch; };
export const walkable = (r, x, y) => !SOLID.has(tileAt(r, x, y)) && !HAZARDS.has(tileAt(r, x, y));
export const isExit = (r, x, y) => r.exits.some((e) => e.x === x && e.y === y);
export const DIRS = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };

const NEIGHBOURS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];
const edgeKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
export const hasEdge = (pass, a, b) => pass.edges.has(edgeKey(a, b));
export const regionAt = (pass, idx) => pass.regions.get(idx);

function carveRect(r, x, y, w, h, ch = FLOOR) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) setTile(r, xx, yy, ch);
}

function carveCorridor(r, x0, y0, x1, y1) {
  let x = x0;
  let y = y0;
  const stepX = x1 > x0 ? 1 : -1;
  while (x !== x1) { setTile(r, x, y, FLOOR); x += stepX; }
  const stepY = y1 > y0 ? 1 : -1;
  while (y !== y1) { setTile(r, x, y, FLOOR); y += stepY; }
  setTile(r, x1, y1, FLOOR);
}

function overlaps(a, b) {
  return a.x < b.x + b.w + 1 && b.x < a.x + a.w + 1 && a.y < b.y + b.h + 1 && b.y < a.y + a.h + 1;
}

function roomCenter(room) {
  return { x: room.x + (room.w >> 1), y: room.y + (room.h >> 1) };
}

// The 3x3 region graph, the seed's one quest, and where its gear and cairns were left.
export function createPass(seed) {
  const rng = createRandom(seed);
  const nodes = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const edges = new Set();
  const seen = new Set([0]);
  const stack = [0];
  const neighbours = (i) => {
    const x = i % 3;
    const y = (i / 3) | 0;
    const out = [];
    if (x > 0) out.push(i - 1);
    if (x < 2) out.push(i + 1);
    if (y > 0) out.push(i - 3);
    if (y < 2) out.push(i + 3);
    return out;
  };
  // Randomised depth-first spanning tree: nine regions, always connected.
  while (stack.length > 0) {
    const here = stack[stack.length - 1];
    const open = rng.shuffle(neighbours(here).filter((n) => !seen.has(n)));
    if (open.length === 0) { stack.pop(); continue; }
    const next = open[0];
    seen.add(next);
    edges.add(edgeKey(here, next));
    stack.push(next);
  }
  // Two or three old herders' short cuts: loops make the return journey a choice.
  const extras = rng.shuffle(nodes.flatMap((a) => neighbours(a).filter((b) => a < b).map((b) => [a, b])));
  let added = 0;
  const want = rng.chance(0.5) ? 3 : 2;
  for (const [a, b] of extras) {
    if (added >= want) break;
    if (edges.has(edgeKey(a, b))) continue;
    edges.add(edgeKey(a, b));
    added++;
  }

  const quest = rng.pick(QUESTS);
  const objective = rng.range(4, 8);
  // Rope and axe sit in the two nearest regions so the sanctum is always answerable; the rest
  // of the gear is spread through the pass.
  const gearPlan = new Map([[2, 'rope'], [3, 'axe']]);
  const spare = rng.shuffle(['torch', 'shield', 'lamp', 'boots']);
  [4, 5, 6, 7].forEach((idx, i) => gearPlan.set(idx, spare[i]));

  const cairnSpots = rng.shuffle(nodes.filter((n) => n !== objective)).slice(0, 3);
  const trueCairn = cairnSpots[0];
  const falseTargets = rng.shuffle(nodes.filter((n) => n !== objective && n !== trueCairn));

  return {
    seed,
    rng,
    edges,
    quest,
    objective,
    gearPlan,
    cairns: new Map(cairnSpots.map((idx, i) => [idx, { trueClue: idx === trueCairn, names: i === 0 ? objective : falseTargets[(i - 1) % falseTargets.length] }])),
    regions: new Map(),
    visited: new Set(),
    mutated: new Set(),
    returning: false,
    resolved: false,
    stats: { turns: 0, kills: 0, steps: 0, regions: new Set([0]), clues: 0 },
  };
}

// Lay out one region. Same seed and index always give the same pass.
export function buildRegion(pass, idx) {
  const rng = streamFor(pass.seed, idx, 41);
  const def = REGIONS[idx];
  const region = {
    idx, def, grid: [], seen: new Set(), rooms: [], exits: [], items: [], cairns: [],
    sanctum: null, entry: null, mutated: false, dark: idx === 4,
  };
  for (let y = 0; y < MAP_H; y++) region.grid.push(Array(MAP_W).fill(def.wall));

  // Rooms: a scatter of clearings, then a corridor spine between their middles.
  const rooms = [];
  for (let tries = 0; tries < 80 && rooms.length < 6; tries++) {
    const w = rng.range(5, 10);
    const h = rng.range(3, 5);
    const x = rng.range(1, MAP_W - w - 2);
    const y = rng.range(1, MAP_H - h - 2);
    const room = { x, y, w, h };
    if (rooms.some((other) => overlaps(room, other))) continue;
    rooms.push(room);
    carveRect(region, x, y, w, h, def.floor);
  }
  region.rooms = rooms;
  for (let i = 1; i < rooms.length; i++) {
    const a = roomCenter(rooms[i - 1]);
    const b = roomCenter(rooms[i]);
    carveCorridor(region, a.x, a.y, b.x, b.y);
  }

  // Exits on the region's borders, one per edge in the pass graph.
  const exits = [];
  const sides = [
    ['north', 0], ['south', 1], ['west', 2], ['east', 3],
  ];
  for (const [dir, bit] of sides) {
    const dx = bit === 2 ? -1 : bit === 3 ? 1 : 0;
    const dy = bit === 0 ? -1 : bit === 1 ? 1 : 0;
    const to = neighbourIndex(idx, dir);
    if (to === null || !hasEdge(pass, idx, to)) continue;
    const ex = bit === 2 ? 0 : bit === 3 ? MAP_W - 1 : MAP_W >> 1;
    const ey = bit === 0 ? 0 : bit === 1 ? MAP_H - 1 : MAP_H >> 1;
    const glyph = bit === 0 ? '^' : bit === 1 ? 'v' : bit === 2 ? '<' : '>';
    setTile(region, ex, ey, glyph);
    const inward = { x: ex + dx * -1, y: ey + dy * -1 };
    const nearest = rooms.reduce((best, room) => {
      const c = roomCenter(room);
      const d = Math.abs(c.x - inward.x) + Math.abs(c.y - inward.y);
      return d < best.d ? { room, c, d } : best;
    }, { d: Infinity });
    carveCorridor(region, inward.x, inward.y, nearest.c.x, nearest.c.y);
    const exit = { x: ex, y: ey, to, dir, glyph, inward };
    exits.push(exit);
  }
  region.exits = exits;

  // Theme hazards, kept inside rooms and checked so they never cut an exit off.
  const hazard = idx === 2 || idx === 7 ? SCREE : idx === 3 ? WATER : idx === 5 || idx === 8 ? CHASM : null;
  if (hazard) decorateHazard(region, hazard, rng);

  // The walkable map is joined before the sanctum walls go up, so the repair never cuts
  // through the sanctum's guarded doors.
  ensureExits(region);
  ensureConnected(region);

  // The sanctum: a walled niche in the quest region, its two doors one cleft and one bramble.
  if (idx === pass.objective) buildSanctum(region, rng, pass.quest);

  // Loot and the three cairns.
  const gearId = pass.gearPlan.get(idx);
  const itemSpots = openSpots(region, rng, idx === pass.objective ? 1 : 2);
  if (gearId && itemSpots.length > 0) {
    const spot = itemSpots.pop();
    region.items.push({ x: spot.x, y: spot.y, kind: 'gear', id: gearId });
    setTile(region, spot.x, spot.y, '!');
  }
  if (rng.chance(0.55) && itemSpots.length > 0) {
    const spot = itemSpots.pop();
    region.items.push({ x: spot.x, y: spot.y, kind: 'draught' });
    setTile(region, spot.x, spot.y, '!');
  }

  const cairnPlan = pass.cairns.get(idx);
  if (cairnPlan) {
    const spot = openSpots(region, rng, 1).pop();
    if (spot) {
      const target = REGIONS[cairnPlan.names];
      const where = `${target.name} (${cairnPlan.names + 1}/9)`;
      const text = `"The pass keeps faith: the ${pass.quest.id === 'relic' ? 'relic' : pass.quest.id === 'curse' ? 'knot' : 'beast'} waits in ${where}, by ${target.landmark}."`;
      const lie = cairnPlan.trueClue ? null : 'Someone has scratched below it: TRUST THE HIGHER CAIRN.';
      region.cairns.push({ x: spot.x, y: spot.y, text, lie, truth: cairnPlan.trueClue });
      setTile(region, spot.x, spot.y, CAIRN);
    }
  }

  settleGrid(region);
  ensureExits(region);
  ensureConnected(region);
  settleGrid(region);
  return region;
}

function neighbourIndex(idx, dir) {
  const x = idx % 3;
  const y = (idx / 3) | 0;
  if (dir === 'north') return y > 0 ? idx - 3 : null;
  if (dir === 'south') return y < 2 ? idx + 3 : null;
  if (dir === 'west') return x > 0 ? idx - 1 : null;
  if (dir === 'east') return x < 2 ? idx + 1 : null;
  return null;
}

// A handful of themed tiles in one room, kept only when every exit still answers a walk.
function decorateHazard(region, hazard, rng) {
  const rooms = rng.shuffle(region.rooms).slice(0, 3);
  for (const room of rooms) {
    const changes = [];
    const count = rng.range(2, 5);
    for (let i = 0; i < count; i++) {
      const x = rng.range(room.x, room.x + room.w - 1);
      const y = rng.range(room.y, room.y + room.h - 1);
      if (tileAt(region, x, y) !== region.def.floor) continue;
      changes.push({ x, y, was: region.def.floor });
      setTile(region, x, y, hazard);
    }
    if (changes.length > 0 && !exitReachable(region)) {
      for (const c of changes) setTile(region, c.x, c.y, c.was);
    }
  }
}

// The sanctum room and its two guarded doors. The relic, altar or beast sits at its middle.
function buildSanctum(region, rng, quest) {
  const w = 9;
  const h = 5;
  const free = (x, y) => {
    const box = { x: x - 1, y: y - 1, w: w + 2, h: h + 2 };
    if (box.x < 1 || box.y < 1 || box.x + box.w > MAP_W - 1 || box.y + box.h > MAP_H - 1) return false;
    // Neither the border glyph nor the first step inside may fall under the walls.
    return !region.exits.some((e) => [e, e.inward].some((p) =>
      p.x >= box.x && p.x < box.x + box.w && p.y >= box.y && p.y < box.y + box.h));
  };
  let spot = null;
  for (let tries = 0; tries < 400 && !spot; tries++) {
    const x = rng.range(3, MAP_W - w - 3);
    const y = rng.range(2, MAP_H - h - 2);
    if (free(x, y)) spot = { x, y };
  }
  if (!spot) spot = { x: 3, y: 2 };
  const { x, y } = spot;
  carveRect(region, x - 1, y - 1, w + 2, h + 2, region.def.wall);
  carveRect(region, x, y, w, h, region.def.floor);
  region.sanctum = { x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1), fallback: !spot };

  // One door is a cleft, the other a wall of bramble: the two pieces of gear that answer them
  // are the rope and the axe.
  const doors = [
    { x, y: y + (h >> 1), hazard: CHASM, dir: -1 },
    { x: x + w - 1, y: y + (h >> 1), hazard: BRAMBLE, dir: 1 },
  ];
  region.sanctum.doors = doors;
  for (const door of doors) {
    setTile(region, door.x, door.y, door.hazard);
    const out = { x: door.x + door.dir, y: door.y };
    connectOutward(region, out, door.dir);
  }

  const cx = region.sanctum.cx;
  const cy = region.sanctum.cy;
  if (quest.id === 'relic') setTile(region, cx, cy, RELIC);
  if (quest.id === 'curse') setTile(region, cx, cy, ALTAR);
}

// Cut from the door outward until the region's own floor is met, so the sanctum never leaks
// into itself.
function connectOutward(region, out, dir) {
  let x = out.x;
  let y = out.y;
  for (let i = 0; i < 14; i++) {
    if (walkable(region, x, y)) return;
    setTile(region, x, y, region.def.floor);
    x += dir;
    if (x < 1 || x > MAP_W - 2) break;
  }
  // Nothing to meet: go straight out of the door for a while, then reach a room from that far
  // column. Both legs stay clear of the niche, so the guarded doors remain the only way in.
  const farX = dir < 0 ? Math.max(1, out.x - 6) : Math.min(MAP_W - 2, out.x + 6);
  carveCorridor(region, out.x, out.y, farX, out.y);
  let best = null;
  for (const room of region.rooms) {
    const c = roomCenter(room);
    const side = dir < 0 ? c.x < out.x : c.x > out.x;
    if (!side) continue;
    const d = Math.abs(c.x - farX) + Math.abs(c.y - out.y);
    if (!best || d < best.d) best = { c, d };
  }
  if (best) carveCorridor(region, farX, out.y, best.c.x, best.c.y);
}

// Somewhere a thing can stand: floor, not an exit, not a door, not the sanctum's middle.
function openSpots(region, rng, count) {
  const spots = [];
  const rooms = rng.shuffle(region.rooms);
  for (const room of rooms) {
    for (let tries = 0; tries < 8; tries++) {
      const x = rng.range(room.x, room.x + room.w - 1);
      const y = rng.range(room.y, room.y + room.h - 1);
      if (tileAt(region, x, y) !== region.def.floor) continue;
      if (isExit(region, x, y)) continue;
      if (region.sanctum) {
        const q = region.sanctum;
        if (x > q.x - 2 && x < q.x + q.w + 1 && y > q.y - 2 && y < q.y + q.h + 1) continue;
      }
      if (spots.some((s) => Math.abs(s.x - x) + Math.abs(s.y - y) < 4)) continue;
      spots.push({ x, y });
      break;
    }
    if (spots.length >= count) break;
  }
  return spots.slice(0, Math.max(1, count));
}

// The map's static glyphs must not leave a room sealed by a decoration: reachability from one
// exit's inward tile to every other exit's.
export function exitReachable(region) {
  if (region.exits.length === 0) return true;
  const start = region.exits[0].inward;
  if (!walkable(region, start.x, start.y)) return false;
  const seen = new Set([key(start.x, start.y)]);
  const queue = [start];
  while (queue.length > 0) {
    const p = queue.shift();
    for (const [dx, dy] of NEIGHBOURS) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (!inBounds(x, y) || seen.has(key(x, y))) continue;
      if (!walkable(region, x, y)) continue;
      seen.add(key(x, y));
      queue.push({ x, y });
    }
  }
  return region.exits.every((e) => seen.has(key(e.inward.x, e.inward.y)) || seen.has(key(e.x, e.y)));
}

// Every piece of floor answers a walk from the gates, except the sanctum's guarded inside. A
// pocket cut off by a slide is joined by the shortest cut through its wall.
export function ensureConnected(region) {
  if (region.exits.length === 0) return;
  const insideSanctum = (x, y) => region.sanctum
    && x >= region.sanctum.x && x < region.sanctum.x + region.sanctum.w
    && y >= region.sanctum.y && y < region.sanctum.y + region.sanctum.h;
  for (let round = 0; round < 40; round++) {
    const from = region.exits[0].inward;
    const seen = flood(region, from);
    let next = null;
    for (let y = 1; y < MAP_H - 1 && !next; y++) {
      for (let x = 1; x < MAP_W - 1 && !next; x++) {
        if (walkable(region, x, y) && !seen.has(key(x, y)) && !insideSanctum(x, y)) next = { x, y };
      }
    }
    if (!next) return;
    if (!connectAvoiding(region, next, from)) return;
    settleGrid(region);
  }
}

function flood(region, from) {
  const seen = new Set();
  if (!walkable(region, from.x, from.y)) return seen;
  seen.add(key(from.x, from.y));
  const queue = [from];
  while (queue.length > 0) {
    const p = queue.shift();
    for (const [dx, dy] of NEIGHBOURS) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (!inBounds(x, y) || seen.has(key(x, y)) || !walkable(region, x, y)) continue;
      seen.add(key(x, y));
      queue.push({ x, y });
    }
  }
  return seen;
}

// Shortest cut between two tiles that never touches the niche's walls or guarded doors.
function connectAvoiding(region, from, to) {
  const blocked = (x, y) => {
    const s = region.sanctum;
    return s && x >= s.x - 1 && x <= s.x + s.w && y >= s.y - 1 && y <= s.y + s.h;
  };
  const prev = new Map([[key(from.x, from.y), null]]);
  const queue = [from];
  while (queue.length > 0) {
    const p = queue.shift();
    if (p.x === to.x && p.y === to.y) break;
    for (const [dx, dy] of NEIGHBOURS) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (!inBounds(x, y) || blocked(x, y) || prev.has(key(x, y))) continue;
      prev.set(key(x, y), p);
      queue.push({ x, y });
    }
  }
  if (!prev.has(key(to.x, to.y))) return false;
  let node = to;
  while (node) {
    setTile(region, node.x, node.y, region.def.floor);
    node = prev.get(key(node.x, node.y));
  }
  return true;
}

// A last guarantee: every border gate answers a walk from the first one. The pass is the
// player's whole world, so a region with a sealed gate is never handed over.
export function ensureExits(region) {
  if (region.exits.length < 2) return;
  const from = region.exits[0].inward;
  for (const exit of region.exits.slice(1)) {
    if (!reachable(region, from, exit.inward)) connectAvoiding(region, exit.inward, from);
  }
}

function exitsReachableFrom(region, from) {
  return region.exits.every((exit) => reachable(region, from, exit.inward));
}

function reachable(region, from, to) {
  if (!walkable(region, from.x, from.y) || !walkable(region, to.x, to.y)) return false;
  const seen = new Set([key(from.x, from.y)]);
  const queue = [from];
  while (queue.length > 0) {
    const p = queue.shift();
    if (p.x === to.x && p.y === to.y) return true;
    for (const [dx, dy] of NEIGHBOURS) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (!inBounds(x, y) || seen.has(key(x, y)) || !walkable(region, x, y)) continue;
      seen.add(key(x, y));
      queue.push({ x, y });
    }
  }
  return false;
}

export function exitAt(region, x, y, dir) {
  return region.exits.find((e) => {
    const [dx, dy] = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[dir];
    return e.x + dx === x && e.y + dy === y;
  });
}

export function takeItem(region, x, y) {
  const at = region.items.findIndex((it) => it.x === x && it.y === y);
  if (at < 0) return null;
  const item = region.items[at];
  region.items.splice(at, 1);
  setTile(region, x, y, region.def.floor);
  return item;
}

export function startingRegion(pass) {
  let region = regionAt(pass, 0);
  if (!region) {
    region = buildRegion(pass, 0);
    pass.regions.set(0, region);
  }
  // The hearth goes on clear floor near the middle of the Trailhead.
  const centre = region.rooms.reduce((best, r) => {
    const c = roomCenter(r);
    const d = Math.abs(c.x - (MAP_W >> 1)) + Math.abs(c.y - (MAP_H >> 1));
    return !best || d < best.d ? { c, d } : best;
  }, null).c;
  let hearth = null;
  for (let radius = 0; radius < 8 && !hearth; radius++) {
    for (let dy = -radius; dy <= radius && !hearth; dy++) {
      for (let dx = -radius; dx <= radius && !hearth; dx++) {
        const x = centre.x + dx;
        const y = centre.y + dy;
        if (tileAt(region, x, y) !== region.def.floor) continue;
        if (isExit(region, x, y)) continue;
        hearth = { x, y };
      }
    }
  }
  if (!hearth) hearth = { x: centre.x, y: centre.y };
  region.entry = hearth;
  setTile(region, hearth.x, hearth.y, 'H');
  return region;
}

// The pass is changed behind you. Terrain moves, a wall opens, a hound comes down; the exits
// stay reachable or the change is not made.
export function mutateRegion(pass, region, preferHazard = false, from = null) {
  const rng = streamFor(pass.seed, region.idx, 97, pass.stats.regions.size);
  const options = [];
  const rooms = rng.shuffle(region.rooms);
  const room = rooms[0];
  const hazardKind = region.idx === 3 ? WATER : region.idx === 7 ? SCREE : rng.chance(0.5) ? BRAMBLE : WATER;
  options.push({
    message: hazardKind === BRAMBLE
      ? 'The pass has changed behind you: bramble has grown across the low room.'
      : hazardKind === WATER
        ? 'The pass has changed behind you: meltwater has flooded the low room.'
        : 'The pass has changed behind you: scree has slid across the old floor.',
    apply() {
      const changes = [];
      for (let i = 0; i < 6; i++) {
        const x = rng.range(room.x, room.x + room.w - 1);
        const y = rng.range(room.y, room.y + room.h - 1);
        if (tileAt(region, x, y) !== region.def.floor) continue;
        if (isExit(region, x, y)) continue;
        if (from && x === from.x && y === from.y) continue;
        changes.push({ x, y, was: region.def.floor });
        setTile(region, x, y, hazardKind);
      }
      // A change that seals a gate, or the walker's own room, is not made.
      const sealed = changes.length > 0 && (!exitReachable(region) || (from && !exitsReachableFrom(region, from)));
      if (sealed) for (const c of changes) setTile(region, c.x, c.y, c.was);
    },
  });
  options.push({
    message: 'The pass has changed behind you: a wall has come down and a new way is open.',
    apply() {
      // Knock a hole in an interior wall that has floor on two sides.
      for (let tries = 0; tries < 120; tries++) {
        const x = rng.range(2, MAP_W - 3);
        const y = rng.range(2, MAP_H - 3);
        if (tileAt(region, x, y) !== region.def.wall) continue;
        if (!walkable(region, x - 1, y) || !walkable(region, x + 1, y)) continue;
        setTile(region, x, y, region.def.floor);
        return;
      }
      setTile(region, room.x, room.y, region.def.floor);
    },
  });

  const choice = preferHazard ? options[0] : rng.pick(options);
  choice.apply();
  region.mutated = true;
  return choice.message;
}

// A line of sight for arrows and for waking: a wall, bramble or a shut door stops it.
export function lineClear(region, a, b) {
  const steps = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  if (steps === 0) return true;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / steps);
    const y = Math.round(a.y + ((b.y - a.y) * i) / steps);
    const t = tileAt(region, x, y);
    if (t === WALL || t === BRAMBLE) return false;
  }
  return true;
}

// Cleanup: a floor glyph under a standing thing is still floor.
function settleGrid(region) {
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const t = region.grid[y][x];
      if (t === 'H') region.grid[y][x] = region.def.floor;
    }
  }
  for (const exit of region.exits) setTile(region, exit.x, exit.y, exit.glyph);
  // Later repairs may have crossed a guarded door; the door is always the last word.
  for (const door of region.sanctum ? region.sanctum.doors ?? [] : []) setTile(region, door.x, door.y, door.hazard);
}
