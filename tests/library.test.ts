import { createInitialGameState } from '../src/game/mapGen';
import { getActiveObjective } from '../src/game/activeObjective';
import {
  COLONY_KEY_PREFIX, LEGACY_SAVE_KEY, MAX_SAVE_SLOTS, PLAYER_LEGACY_KEY, SLOTS_INDEX_KEY,
  deleteSaveSlot, exportDamagedSlot, exportSaveJson, importColonyFile,
  listColonyLibrary, loadPlayerLegacy, loadSaveSlot, peekSaveSlot,
  saveGame, saveNewColony, togglePinSaveSlot, updatePlayerProfile,
} from '../src/game/storage';

export function runLibraryTests() {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw new Error(message);
    assertions++;
  }
  const storage = globalThis.localStorage;
  const fresh = (name: string) => createInitialGameState(name, 'temperate', 'chill', 'crashlanded',
    undefined, [], false, false, true);
  storage.clear();
  try {
    const first = fresh('Ember');
    first.weather.type = 'rain';
    first.speed = 0;
    first.pauseReason = 'manual';
    first.day = 4;
    const id = first.colonyId!, key = COLONY_KEY_PREFIX + id;
    check(saveNewColony(first).ok, 'Fresh colony saves once');
    check(!saveNewColony(first).ok, 'New-start retry must not overwrite');
    check(listColonyLibrary()[0].nextChallenge === getActiveObjective(first), 'Storm must not mask shelter goal');
    check(togglePinSaveSlot(id), 'Pin saved');
    const original = exportSaveJson(id)!;
    first.day = 7;
    check(saveGame(first).ok && storage.getItem(key + '_bak') === original, 'Autosaves keep backup');
    const updated = storage.getItem(key);
    const duplicate = importColonyFile(original);
    check(!duplicate.ok && duplicate.duplicate === first.colonyName, 'Same ID requires a separate copy');
    check(storage.getItem(key) === updated && storage.getItem(key + '_bak') === original, 'Duplicate import preserves both records');
    const copy = importColonyFile(original, true);
    check(copy.ok && copy.colonyId !== id && loadSaveSlot(copy.colonyId)?.day === 4, 'Import copy uses another ID');
    check(listColonyLibrary()[0].pinned && listColonyLibrary()[0].colonyId === id, 'Pinned colony wins over newer imports');
    check(!togglePinSaveSlot(id) && listColonyLibrary()[0].colonyId === copy.colonyId, 'Unpin restores recency');
    for (const bad of ['', 'not json', '{}', JSON.stringify({ ...first, pawns: [null] }),
      JSON.stringify({ ...first, tiles: [[null]] }), JSON.stringify({ ...first, research: false }),
      JSON.stringify({ ...first, alerts: [null] }), JSON.stringify({ ...first, biome: {} })]) {
      check(!importColonyFile(bad).ok, 'Unreadable file must not create a slot');
    }
    check(listColonyLibrary().length === 2, 'Invalid import leaves existing slots intact');

    storage.setItem(key, 'damaged');
    const recovered = listColonyLibrary().find(s => s.colonyId === id)!;
    check(recovered.fromBackup && recovered.day === 4 && peekSaveSlot(id)?.speed === 0, 'Backup preview shows saved day and pause');
    check(storage.getItem(key) === 'damaged', 'Preview must not write to the damaged slot');
    check(loadSaveSlot(id)?.recoveredFromBackup && storage.getItem(key) === original, 'Continue repairs the primary on demand');
    storage.setItem(key, 'bad');
    storage.setItem(key + '_bak', 'broken');
    check(listColonyLibrary().find(s => s.colonyId === id)?.status === 'unreadable', 'Unreadable save is visible without Continue');
    check(JSON.parse(exportDamagedSlot(id)!).backup === 'broken', 'Allow raw recovery download');
    storage.removeItem(SLOTS_INDEX_KEY);
    check(listColonyLibrary().length === 2, 'Unreadable orphans still occupy a slot');
    check(deleteSaveSlot(id) && peekSaveSlot(copy.colonyId)?.day === 4, 'Named delete is isolated');

    const fallen = fresh('Silent Hill');
    fallen.gameOver = true;
    check(saveNewColony(fallen).ok && listColonyLibrary()[0].status === 'fallen', 'Keep inspectable ruins off Continue');
    const escaped = fresh('Drift');
    escaped.victory = true;
    check(saveNewColony(escaped).ok && listColonyLibrary()[0].status === 'escaped', 'Completed journeys are distinct from active saves');
    check(deleteSaveSlot(fallen.colonyId!, { verifyArchive: true }) &&
      loadPlayerLegacy().archives.some(a => a.ending === 'fallen' && a.colonyName === 'Silent Hill'), 'Preserve archive');
    updatePlayerProfile({ playerName: '  Vera  ' });
    check(loadPlayerLegacy().playerName === 'Vera' && loadPlayerLegacy().totalColonies === 1, 'Editing the name preserves career records');
    const legacy = loadPlayerLegacy();
    const malformed = JSON.stringify({ ...legacy, archives: [...legacy.archives, null] });
    storage.setItem(PLAYER_LEGACY_KEY, malformed);
    check(loadPlayerLegacy().damaged && loadPlayerLegacy().archives.length === 1, 'Expose only readable records');
    updatePlayerProfile({ playerName: 'Nova' });
    check(storage.getItem(PLAYER_LEGACY_KEY + '_bak') === malformed && loadPlayerLegacy().playerName === 'Nova',
      'Retain original Legacy data before writing after recovery');
    for (let i = 2; i < MAX_SAVE_SLOTS; i++) check(saveNewColony(fresh('Base ' + i)).ok, 'Fill slots');
    const ids = listColonyLibrary().map(s => s.colonyId);
    check(!saveNewColony(fresh('Overflow')).ok && !importColonyFile(original, true).ok, 'No eviction for new starts or imports');
    check(!importColonyFile(original).ok, 'Same-ID import at capacity is blocked');
    storage.setItem(LEGACY_SAVE_KEY, original);
    check(listColonyLibrary().length === MAX_SAVE_SLOTS && storage.getItem(LEGACY_SAVE_KEY) === original,
      'Full slots defer legacy migration');
    check(ids.every(savedId => !!peekSaveSlot(savedId)) && loadPlayerLegacy().totalColonies === 1, 'No silent archive at capacity');
    storage.setItem(COLONY_KEY_PREFIX + 'extra', original);
    check(listColonyLibrary().length === MAX_SAVE_SLOTS + 1, 'Retain over-capacity recovered slots');
    check(saveGame(escaped).ok && ids.every(savedId => !!peekSaveSlot(savedId)) && !!peekSaveSlot('extra'),
      'Autosave cannot evict a recovered colony');
    storage.clear();
    const set = storage.setItem;
    storage.setItem = (k, value) => {
      if (k === SLOTS_INDEX_KEY) throw new Error('Quota exceeded');
      set.call(storage, k, value);
    };
    try {
      const freshState = fresh('Retry');
      check(!saveNewColony(freshState).ok && !peekSaveSlot(freshState.colonyId!), 'Failed index write rolls back only the new key');
    } finally {
      storage.setItem = set;
    }
    return { assertions, detail: 'Library · pin, backup, duplicates, damaged data, endings, full slots and retry' };
  } finally {
    storage.clear();
  }
}
