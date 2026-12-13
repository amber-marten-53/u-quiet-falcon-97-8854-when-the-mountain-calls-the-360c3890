// Constants and tables. Nothing here decides anything: world.js lays the pass out, entities.js
// gives it teeth, render.js shows it. Tuning lives here so it can be read at a glance.

export const MAP_W = 46;
export const MAP_H = 16;

export const PLAYER_HP = 14;
export const MAX_STAMINA = 5;
export const MAX_LOG = 7;
export const SIGHT = 7;

// Tiles: walls are solid, the rest is either solid or walkable with a cost in turns.
export const WALL = '#';
export const FLOOR = '.';
export const WATER = '~';
export const CHASM = '^';
export const BRAMBLE = '"';
export const SCREE = '%';
export const BRIDGE = '=';
export const CAIRN = '&';
export const ALTAR = '+';
export const RELIC = 'R';
export const HOME = 'H';

export const HAZARDS = new Set([WATER, CHASM]);
export const SOLID = new Set([WALL, WATER, BRAMBLE, CAIRN, ALTAR, RELIC]);
export const EXITS = new Set(['<', '>', '^', 'v']);

// The nine regions of the pass, in reading order on the 3x3 region map. Each has a ground
// glyph, a wall glyph and a landmark its cairn can name.
export const REGIONS = [
  { name: 'The Trailhead', short: 'Trailhead', wall: 'T', floor: '.', landmark: 'the cold hearth of the last fire' },
  { name: 'The Pine Switchbacks', short: 'Pines', wall: 'T', floor: '.', landmark: 'the leaning pine above the third switch' },
  { name: 'The Scree Slope', short: 'Scree', wall: '#', floor: ',', landmark: 'the split boulder that hums' },
  { name: 'The Weeping Spring', short: 'Spring', wall: '#', floor: '.', landmark: 'the spring that weeps into stone' },
  { name: 'The Hollow Works', short: 'Hollow', wall: '#', floor: '.', landmark: 'the rusted winch of the old works' },
  { name: 'The Cleft', short: 'Cleft', wall: '#', floor: '.', landmark: 'the narrow bridge of stone' },
  { name: 'The Ruined Watch', short: 'Watch', wall: '#', floor: '.', landmark: 'the fallen watchtower' },
  { name: 'The Frost Col', short: 'Frost', wall: '#', floor: '.', landmark: 'the wind-carved arch' },
  { name: 'The Summit', short: 'Summit', wall: '#', floor: '.', landmark: 'the horn of the mountain' },
];

// Gear is never spent. Each piece either opens terrain, changes a fight, or both.
export const GEAR = [
  { id: 'rope', name: 'Rope', note: 'step onto a cleft: it holds', use: 'bridges ^ for 2 stamina' },
  { id: 'torch', name: 'Torch', note: 'light reaches 9; shades burn', use: 'f brandish: 3 damage in 2 tiles' },
  { id: 'axe', name: 'Axe', note: '+2 melee; bramble yields', use: 'walk into " to cut it' },
  { id: 'shield', name: 'Shield', note: 'guard turns aside 3 more', use: 'g guard' },
  { id: 'lamp', name: 'Lamp', note: 'the Hollow Works is not dark', use: 'passive: full sight inside' },
  { id: 'boots', name: 'Nailed boots', note: 'scree is crossed in silence', use: 'passive: no noise on ,' },
];

export const GEAR_BY_ID = Object.fromEntries(GEAR.map((g) => [g.id, g]));

// Monsters. speed: how many moves a turn (2 = quick). reach: how far it acts. The intent line is
// what the player reads before it lands, so every heavy blow is telegraphed.
export const MONSTERS = {
  w: {
    id: 'w', name: 'gravel hound', hp: 6, sight: 8, speed: 2, tint: 'hound',
    intent: 'crouches to leap', tell: 'it will spring two tiles for 3',
  },
  O: {
    id: 'O', name: 'stone brute', hp: 10, sight: 7, speed: 1, tint: 'brute',
    intent: 'raises both fists', tell: 'next turn: 5 damage; guard, or step out of reach',
  },
  a: {
    id: 'a', name: 'ridge archer', hp: 5, sight: 8, speed: 1, tint: 'archer',
    intent: 'nocks an arrow', tell: '2 damage down a clear line; break the line',
  },
  l: {
    id: 'l', name: 'mire leech', hp: 5, sight: 5, speed: 1, tint: 'leech',
    intent: 'reaches to drain', tell: '2 damage, heals itself 1; fire ends it fast',
  },
  s: {
    id: 's', name: 'cold shade', hp: 4, sight: 8, speed: 1, tint: 'shade',
    intent: 'drifts closer', tell: 'steel passes through; only torchlight hurts it',
  },
  B: {
    id: 'B', name: 'stone beast', hp: 16, sight: 8, speed: 1, tint: 'beast',
    intent: 'the mountain stirs', tell: 'the quest beast: slam 4, roar 1 stamina',
  },
};

export const QUESTS = [
  {
    id: 'relic', title: 'Recover the Sunken Relic',
    given: 'The relic was carried into the pass and never came back.',
    do: 'Take the relic from its niche, then carry it home to the Trailhead hearth.',
  },
  {
    id: 'curse', title: 'Break the Long Curse',
    given: 'A curse sits on the valley and the mountain keeps its knot.',
    do: 'Stand at the altar and press e to break the knot, then come home to the Trailhead hearth.',
  },
  {
    id: 'beast', title: 'Drive Out the Stone Beast',
    given: 'The beast has taken the high sanctum and the herds will not come down.',
    do: 'Kill the stone beast, then come home to the Trailhead hearth.',
  },
];

export const HELP = [
  ['arrows', 'move, attack by walking into it'],
  ['g', 'guard: +3 armour this turn, +1 stamina'],
  ['x', 'shove: 2 stamina, push a foe into a hazard'],
  ['f', 'brandish the torch: 3 damage, 2 tiles'],
  ['e', 'read a cairn, use an altar, take a relic'],
  ['.', 'wait one turn'],
];

export const CREDITS = 'Glyphs, maps and code: original work for this entry. No external art pack, no network, no fonts fetched.';
