import assert from 'node:assert/strict';
import { resolveExpression } from '../src/game/character/expressions';
import { getPawnJourney, isAtCamp } from '../src/game/character/journey';
import { TILE_SIZE } from '../src/game/constants';
import { addAlert } from '../src/game/engine';
import { createInitialGameState } from '../src/game/mapGen';
import { getMinimapRect, renderGame } from '../src/game/renderer';
import { chooseFirstLightPath, stepFirstLight } from '../src/game/story/firstLight';
import type { GameState, Pawn } from '../src/game/types';
import { launchExpedition, resolveExpeditionChoice, stepExpeditions } from '../src/game/world/livingWorld';

// Exercise the actual renderer with a selected traveler, without a browser.
function checkCampFrame(state: GameState, pawn: Pawn, visible: boolean) {
  const camera = { x: pawn.x * TILE_SIZE, y: pawn.y * TILE_SIZE, zoom: 1 };
  const { mx, my, mw, mh } = getMinimapRect(860, 640);
  const dotX = mx + pawn.x * (mw / state.width);
  const dotY = my + pawn.y * (mh / state.height);
  const seen = { body: false, name: false, dot: false };
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy({
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    measureText: (name: string) => ({ width: name.length * 6 }),
    translate(x: number, y: number) { if (x === camera.x && y === camera.y) seen.body = true; },
    fillText(text: string) { if (text === pawn.name) seen.name = true; },
    arc(x: number, y: number) { if (x === dotX && y === dotY) seen.dot = true; },
  }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  renderGame(ctx, 860, 640, state, camera, [pawn.id], { category: 'select' }, null);
  assert.deepEqual(seen, { body: visible, name: visible, dot: visible });
  assert.equal(isAtCamp(pawn), visible);
}

export function runJourneyTests() {
  const state = createInitialGameState('Journey', 'temperate', 'classic', 'crashlanded');
  const scout = state.pawns.find((p) => p.faction === 'colony')!;
  scout.x += 0.123;
  scout.y += 0.456;
  scout.skills.intellectual = 10;
  scout.job = { type: 'sleep', label: 'Sleeping' };
  assert.equal(resolveExpression(scout), 'sleeping');
  assert.equal(getPawnJourney(state, scout), null);
  checkCampFrame(state, scout, true);

  assert(launchExpedition(state, 'node_signal_404', [scout.id], addAlert));
  const exp = state.activeExpeditions![0];
  checkCampFrame(state, scout, false);
  assert.equal(getPawnJourney(state, scout)?.summary, 'Signal 404 Crater · Arrives in ~5.6h');
  assert.notEqual(resolveExpression(scout), 'sleeping');
  const stale = { ...scout, job: { type: 'sleep', label: 'Sleeping' } } as Pawn;
  assert.notEqual(resolveExpression(stale), 'sleeping');
  assert.equal(resolveExpression({ ...stale, downed: true }), 'in_pain');
  state.gameTime = exp.arrivesAt;
  stepExpeditions(state, addAlert);
  state.gameTime += 50; // A late decision must not count down the original return deadline.
  assert.equal(getPawnJourney(state, scout)?.label, 'Needs orders');
  resolveExpeditionChoice(state, exp.id, 'decode');
  assert.equal(getPawnJourney(state, scout)?.label, 'Home in ~3.2h');
  checkCampFrame(state, scout, false);
  state.gameTime = exp.returnsAt;
  stepExpeditions(state, addAlert);
  checkCampFrame(state, scout, true);
  assert.equal(getPawnJourney(state, scout), null);

  const story = createInitialGameState('Trail', 'temperate', 'classic', 'crashlanded', undefined, undefined, true);
  story.firstLight!.stage = 'stranger_choice';
  const walker = story.pawns.find((p) => p.faction === 'colony')!;
  walker.x += 0.123;
  walker.y += 0.456;
  chooseFirstLightPath(story, 'send_scout', walker.id);
  checkCampFrame(story, walker, false);
  assert.equal(getPawnJourney(story, walker)?.isScout, true);
  assert.equal(getPawnJourney(story, walker)?.label, 'Home in ~4.8h');
  story.gameTime = story.firstLight!.scoutReturnsAt!;
  stepFirstLight(story, 0.1);
  assert.equal(getPawnJourney(story, walker), null);
  checkCampFrame(story, walker, true);

  const orphan = { ...walker, awayOnExpeditionId: 'missing' };
  assert.equal(getPawnJourney(story, orphan)?.label, 'Away');
  assert.equal(isAtCamp(orphan), false);
  return 'Map, minimap, labels, expressions, Signal 404, First Light and orphaned saves';
}
