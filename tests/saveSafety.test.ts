import { createInitialGameState } from '../src/game/mapGen';
import {
  COLONY_KEY_PREFIX, SLOTS_INDEX_KEY, checkpointOnExit, deleteSaveSlot, exportSaveJson,
  importColonyFile, importSaveJson, listColonyLibrary, loadSaveSlot, peekSaveSlot,
  sameSave, saveCopy, saveGame, saveNewColony,
} from '../src/game/storage';

export function runSaveSafetyTests() {
  let assertions=0;
  function check(ok: unknown,message:string): asserts ok {
    if (!ok) throw Error(message);
    assertions++;
  }
  const storage=globalThis.localStorage;
  const set=storage.setItem;
  storage.clear();
  try {
    const start=createInitialGameState('QC Sari');
    const id=start.colonyId!;
    const primary=COLONY_KEY_PREFIX+id;
    const backup=primary+'_bak';
    const records=()=>JSON.stringify([primary,backup,SLOTS_INDEX_KEY].map(k=>storage.getItem(k)));
    check(saveNewColony(start).ok,'Could not create test colony');
    const original=exportSaveJson(id)!;
    for (let i=0;i<100;i++) {
      const a=loadSaveSlot(id)!;
      const b=loadSaveSlot(id)!;
      const [current,stale]=i%2 ? [a,b] : [b,a];
      const before=storage.getItem(primary);
      current.gameTime+=2.83;
      check(saveGame(current).ok,'First writer did not commit');
      check(storage.getItem(backup)===before,'Backup did not contain the last good primary');
      const committed=records();
      const revision=stale.saveRevision;
      const timestamp=stale.lastSavedAt;
      // A much later wall clock or more simulated time must not grant authority.
      if (i%3===1) stale.gameTime+=5000;
      const result=saveGame(stale);
      check(!result.ok && result.conflict,'Stale writer succeeded');
      check(stale.saveRevision===revision && stale.lastSavedAt===timestamp,'Rejected write changed its own version');
      check(!checkpointOnExit(stale) && records()===committed,'Stale pagehide or write rotated valid data');
      check(peekSaveSlot(id)?.gameTime===current.gameTime,'Simulation rolled back');
    }
    const committed=records();
    check(!importSaveJson(original).ok && importColonyFile(original).duplicate==='QC Sari' &&
      committed===records(),'Import replaced an existing colony');
    const saved=saveCopy(JSON.parse(JSON.stringify(loadSaveSlot(id))));
    check(saved.result.ok && saved.copy.colonyId!==id && peekSaveSlot(saved.copy.colonyId!)?.gameTime===peekSaveSlot(id)!.gameTime,
      'Save a copy did not preserve progress in a new slot');
    const live=loadSaveSlot(id)!;
    const revision=live.saveRevision;
    storage.setItem=(key,data)=>{
      if (key===primary) throw Error('Quota exceeded');
      set.call(storage,key,data);
    };
    check(!saveGame(live).ok && live.saveRevision===revision,'Failed commit advanced revision');
    storage.setItem=set;
    check(saveGame(live).ok && live.saveRevision===revision!+1,'Retry reported a false conflict');
    const old=loadSaveSlot(id)!;
    check(deleteSaveSlot(id) && saveGame(old).conflict && !peekSaveSlot(id),'Deleted save resurrected');
    check(importSaveJson(original).ok && saveGame(old).conflict,'Old tab replaced a reimported save');
    // The previous build could put 2.83 seconds in _bak and 0 in primary
    // with an identical revision. Resolve the tie before any backup rotation.
    const legacy=JSON.parse(original);
    delete legacy.saveToken;
    delete legacy.savedColonyId;
    delete legacy.lastSavedAt;
    storage.setItem(primary,JSON.stringify(legacy));
    legacy.gameTime=2.83;
    const best=JSON.stringify(legacy);
    storage.setItem(backup,best);
    const card=listColonyLibrary().find(slot=>slot.colonyId===id)!;
    check(card.fromBackup && storage.getItem(backup)===best,'Preview damaged the furthest backup');
    const restored=loadSaveSlot(id)!;
    check(restored.gameTime===2.83 && sameSave(restored,card),'Legacy recovery or card version mismatch');
    check(saveGame(restored).ok && storage.getItem(backup)===best,'Valid legacy backup lost');
    return {assertions,detail:'100 stale attempts, pagehide, unchanged backups, quota retry, reimport and legacy same-revision repair'};
  } finally { storage.setItem=set; storage.clear(); }
}
