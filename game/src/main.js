// Boot, the turn cycle and the four screens: title, play, death, homecoming. A turn is the
// adventurer's action, then the monsters' answer, then the clock.

import { createPass } from './world.js';
import {
  createState, beginTurn, actMove, actWait, actGuard, actShove, actBrandish, actInteract,
  actMonsters, finishTurn,
} from './entities.js';
import { createInput } from './input.js';
import { render } from './render.js';
import { stage } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const shot = params.get('shot');

let pass = createPass(seed);
let state = createState(pass);
let screen = 'title';
let dispose = null;

function bootInput() {
  if (dispose) dispose();
  dispose = createInput({
    move: (dx, dy) => act(() => actMove(state, dx, dy)),
    wait: () => act(() => actWait(state)),
    guard: () => act(() => actGuard(state)),
    shove: () => act(() => actShove(state)),
    brandish: () => act(() => actBrandish(state)),
    interact: () => act(() => actInteract(state)),
    enter: () => start(),
    restart: () => reset(),
  });
}

function start() {
  if (screen !== 'title') return;
  screen = 'play';
  paint();
}

function reset() {
  pass = createPass(seed);
  state = createState(pass);
  screen = 'title';
  paint();
}

function act(run) {
  if (screen !== 'play' || state.over || state.won) return;
  beginTurn(state);
  const happens = run();
  if (state.over) { screen = 'dead'; paint(); return; }
  if (state.won) { screen = 'won'; paint(); return; }
  if (happens === false) { paint(); return; }
  actMonsters(state);
  if (state.over) { screen = 'dead'; paint(); return; }
  finishTurn(state);
  paint();
}

function paint() {
  render(state, screen);
}

// A staged scene draws through the same renderer the game uses; the shot only decides which
// moment of a run is on screen.
if (shot) {
  screen = stage(state, shot);
  if (shot === 'end') screen = 'dead';
  window.__shotReady = false;
  paint();
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
} else {
  paint();
  bootInput();
  // After a restart, the listener is rebound to the new state.
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && screen === 'title') start();
  });
}
