import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Archive, BookOpen, Coins, Crown, CupSoda, ChevronRight, Download, Ellipsis, FileWarning, Pencil, Pin, PinOff,
  Rocket, TentTree, Trash2, Upload, UserRound, Warehouse, Share2,
} from 'lucide-react';
import { DIRECTORS, SCENARIOS, TECH_TREE } from '../game/constants';
import {
  accessSaves, deleteSaveSlot, exportDamagedSlot, exportSaveJson, generateColonyId, importColonyFile, listColonyLibrary,
  loadPlayerLegacy, MAX_SAVE_SLOTS, togglePinSaveSlot, updatePlayerProfile,
  type ColonyLegacyArchive, type LibrarySlot,
} from '../game/storage';
import { EntrySheet } from './EntryUI';
import './ColonyLibrary.css';

import lastPay from '../game/story/starts/Last-Pay.json?raw';
import supper from '../game/story/starts/Cost-of-Supper.json?raw';
import dividedHouse from '../game/story/starts/A-Divided-House.json?raw';

// These are ordinary, paused saves. No story script runs after loading.
const starts = [
  {name:'Last Pay', icon:Coins, file:lastPay, summary:'Elena left three silver. Will the gravedigger deliver it?', path:'Society → Households'},
  {name:'A Divided House', icon:Crown, file:dividedHouse, summary:'Bram lost his place as heir. Whose account will Dax trust?', path:'Society → Households'},
  {name:'Cost of Supper', icon:CupSoda, file:supper, summary:'Two workers cannot afford a drink. The stall opens at 18:00.', path:'Society → Economy → Craft'},
];

interface LibraryProps {
  view: 'colonies' | 'legacy';
  slots: LibrarySlot[];
  onClose: () => void;
  onRefresh: () => void;
  onContinue: (slot: LibrarySlot) => void;
  error: string;
}

type Page =
  | { kind: 'colonies' | 'legacy' | 'profile' }
  | { kind: 'actions' | 'delete'; slot: LibrarySlot }
  | { kind: 'duplicate'; name: string; file: string }
  | { kind: 'archive'; record: ColonyLegacyArchive };

const endings = { escaped: 'Escaped orbit', fallen: 'Fallen', abandoned: 'Archived', active: 'Settled' };
const biomes = { temperate: 'Temperate', desert: 'Desert', tundra: 'Tundra' };

function describe(slot: LibrarySlot) {
  if (slot.status === 'unreadable') return 'Cannot read save';
  const details = slot.status === 'fallen' ? 'Inspect ruins' : slot.status === 'escaped' ? 'View ending' : biomes[slot.biome];
  return [`Day ${slot.day}`, details, slot.fromBackup && 'From backup'].filter(Boolean).join(' · ');
}

function ArchiveDetails({ record }: { record: ColonyLegacyArchive }) {
  const scenario = SCENARIOS.find(s => s.id === record.scenario)?.name;
  const director = DIRECTORS.find(d => d.id === record.directorId)?.name;
  const tech = TECH_TREE.filter(t => record.techsUnlocked.includes(t.id)).map(t => t.name);
  return (
    <>
      <p>{[endings[record.ending], biomes[record.biome], scenario, director].filter(Boolean).join(' · ')}</p>
      {record.epitaph && <p>{record.epitaph}</p>}
      <dl className="entry-surface library-stats">
        <div><dt>Days survived</dt><dd>{record.daysSurvived}</dd></div>
        <div><dt>Survivors</dt><dd>{record.survivorsCount}</dd></div>
        <div><dt>Peak population</dt><dd>{record.peakPopulation}</dd></div>
        <div><dt>Allies rescued</dt><dd>{record.rescuedCount}</dd></div>
        <div><dt>Raids repelled</dt><dd>{record.raidsDefeated}</dd></div>
      </dl>
      {!!tech.length && <p>Research · {tech.join(', ')}</p>}
      {!!record.memorials?.length && (
        <>
          <h3>In memory</h3>
          <ul className="entry-surface library-list">
            {record.memorials.map(m => (
              <li key={m.id} className="library-memorial">
                <b>{m.name} · Day {m.diedDay}</b>
                <small>{m.epitaph || m.causeOfDeath}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function ColonyLibrary({ view, slots, onClose, onRefresh, onContinue, error }: LibraryProps) {
  const [page, setPage] = useState<Page>({ kind: view });
  const [legacy, setLegacy] = useState(loadPlayerLegacy);
  const [name, setName] = useState(legacy.playerName);
  const [notice, setNotice] = useState('');
  const [reading, setReading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(0);
  const full = slots.length >= MAX_SAVE_SLOTS;
  const activeCount = slots.filter(slot => slot.status === 'active').length;

  // Closing while File.text() is pending cancels the import.
  useEffect(() => () => { pending.current++; }, []);

  function show(next: Page, message = '') {
    setNotice(message);
    setPage(next);
  }

  function back() {
    if (page.kind === 'delete') show({ kind: 'actions', slot: page.slot });
    else if (page.kind === 'profile' || page.kind === 'archive') show({ kind: 'legacy' });
    else show({ kind: view });
  }

  async function importData(file: string, copy = false, play = false) {
    const token=pending.current;
    setReading(true);
    const result = await accessSaves(()=>token===pending.current ? importColonyFile(file,copy) : null)
      .catch(()=>null);
    if (pending.current !== token) return;
    setReading(false);
    if (!result) return setNotice('Could not access the save library. Check browser storage.');
    if (result.duplicate) {
      show({ kind: 'duplicate', name: result.duplicate, file });
      return;
    }
    onRefresh();
    if (play && result.ok) {
      const slot = listColonyLibrary().find(c=>c.colonyId===result.colonyId);
      if (slot && slot.status==='active') {
        onContinue(slot);
        return;
      }
    }
    show({ kind: 'colonies' }, result.ok
      ? copy ? 'Imported a separate copy.' : 'Colony imported.'
      : result.error || 'Import failed. Choose a different save.');
  }

  function startStory(file:string) {
    if (reading || full) return;
    pending.current++;
    const story=JSON.parse(file);
    story.colonyId=generateColonyId();
    void importData(JSON.stringify(story),false,true);
  }

  async function readFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file || reading) return;
    const token = ++pending.current;
    setReading(true);
    try {
      const raw = await file.text();
      if (pending.current === token) await importData(raw);
    } catch {
      setNotice('Cannot read this file. Try another JSON backup.');
    } finally {
      if (pending.current === token) setReading(false);
    }
  }

  async function shareCopy(slot: LibrarySlot) {
    const data=exportSaveJson(slot.colonyId);
    if(!data)return setNotice('Save unavailable. Check your browser storage.');
    try {
      const file=new File([data], 'rimfront-day-'+slot.day+'.json', {type:'application/json'});
      if(!navigator.canShare?.({files:[file]}))return setNotice('Use Export save to move this colony as a file.');
      await navigator.share({files:[file]});
      setNotice('Open All colonies on the other device and choose Import save. This file is a snapshot.');
    } catch(error) {
      if(!(error instanceof Error&&error.name==='AbortError'))setNotice('Share unavailable. Choose Export save instead.');
    }
  }

  async function download(slot: LibrarySlot) {
    const damaged = slot.status === 'unreadable';
    const data = damaged ? exportDamagedSlot(slot.colonyId) : exportSaveJson(slot.colonyId);
    if (!data) return setNotice('Save data is unavailable. Check your browser storage.');
    try {
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      const link = document.createElement('a');
      const slug = slot.colonyName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'colony';
      link.href = url;
      link.download = `rimfront-${slug}-${damaged ? 'recovery' : 'day' + slot.day}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      setNotice('Download requested. Check your downloads before deleting this save.');
    } catch {
      try {
        await navigator.clipboard.writeText(data);
        setNotice('Download unavailable. Save data copied to your clipboard.');
      } catch {
        setNotice('Download unavailable. Open RimFront in a browser that supports downloads.');
      }
    }
  }

  function modify(operation:()=>void) {
    const token = pending.current;
    if (reading) return;
    setReading(true);
    accessSaves(()=>{ if (pending.current === token) operation(); })
      .catch(()=>setNotice('Could not update the library. Check browser storage.'))
      .finally(()=>setReading(false));
  }

  function remove(slot: LibrarySlot) {
    // Never apply a stale confirmation to a colony modified in another tab.
    const current = listColonyLibrary().find(s => s.colonyId === slot.colonyId);
    if (!current || current.savedAt !== slot.savedAt || current.saveRevision !== slot.saveRevision || current.saveToken !== slot.saveToken ||
        current.status !== slot.status || current.colonyName !== slot.colonyName) {
      onRefresh();
      return show({ kind: 'colonies' }, 'The save changed. Review the list before deleting.');
    }
    const removed = deleteSaveSlot(slot.colonyId, { verifyArchive: true });
    onRefresh();
    setLegacy(loadPlayerLegacy());
    show({ kind: 'colonies' }, removed ? `Deleted “${slot.colonyName}”.`
      : 'Could not finish deleting. Check local storage and try again.');
  }

  function pin(slot: LibrarySlot) {
    const nowPinned = togglePinSaveSlot(slot.colonyId);
    onRefresh();
    show({ kind: 'colonies' }, nowPinned === slot.pinned ? 'Could not update the pin.'
      : `${slot.colonyName} ${nowPinned ? 'pinned' : 'unpinned'}.`);
  }

  const title = page.kind === 'actions' ? page.slot.colonyName :
    page.kind === 'delete' ? 'Delete colony?' :
    page.kind === 'duplicate' ? 'Save already exists' :
    page.kind === 'archive' ? page.record.colonyName :
    page.kind === 'profile' ? 'Edit profile' :
    page.kind === 'legacy' ? 'Legacy' : 'All colonies';

  return (
    <EntrySheet title={title} onClose={onClose} onBack={page.kind === view ? undefined : back}>
      <div className="colony-library">
        {(notice || error) && <p className="library-notice" role="status">{notice || error}</p>}
        {page.kind === 'colonies' && <>
          <p className="text-xs text-[#b9cccf]">Saved on this device. To move a colony, export its file from the ••• menu and import it on your other device.</p>
          <div className="library-head">
            <span>{slots.length} / {MAX_SAVE_SLOTS} slots</span>
            <input type="file" ref={input} hidden accept=".json,application/json" aria-label="Colony JSON file" onChange={readFile} />
            <button type="button" className="library-link" disabled={reading || full} onClick={() => input.current?.click()}>
              <Upload aria-hidden />{reading ? 'Reading…' : 'Import save'}
            </button>
          </div>
          {full && !error && <p>All slots are full. Export a colony and delete its slot before starting or importing another.</p>}
          {!full && <details className="entry-surface library-stories">
            <summary><BookOpen aria-hidden/>Try a story<ChevronRight aria-hidden/></summary>
            <p>Each story starts paused in a new slot. Press play or change a decision first. Find the outcome under More.</p>
            {starts.map(({name,file,summary,icon:Icon,path})=>
              <button type="button" key={name} aria-label={'Start '+name} disabled={reading} onClick={()=>startStory(file)}>
                <Icon aria-hidden/><span><strong>{name}</strong><small>{summary}</small><small>{path}</small></span>
              </button>)}
          </details>}
          {!slots.length ? <p>Your colonies will appear here.</p> :
            <ul className="entry-surface library-list">
              {slots.map(slot => {
                const Icon = slot.status === 'unreadable' ? FileWarning : slot.pinned ? Pin :
                  slot.status === 'escaped' ? Rocket : slot.status === 'fallen' ? Warehouse : TentTree;
                return (
                  <li key={slot.colonyId}>
                    <button type="button" className="library-row" disabled={reading} onClick={() => {
                      if (slot.status === 'unreadable') return show({ kind: 'actions', slot });
                      setNotice('');
                      onContinue(slot);
                    }}>
                      <Icon aria-hidden className={slot.pinned ? 'library-tint' : ''} />
                      <span><b>{slot.colonyName}</b>
                        <small>{slot.pinned && <span className="sr-only">Pinned · </span>}{describe(slot)}</small>
                      </span>
                    </button>
                    <button type="button" disabled={reading} className="library-menu" aria-label={`Actions for ${slot.colonyName}`}
                      onClick={() => show({ kind: 'actions', slot })}><Ellipsis aria-hidden /></button>
                  </li>
                );
              })}
            </ul>}
          <button type="button" disabled={reading} className="library-link" onClick={() => show({ kind: 'legacy' })}>
            <Archive aria-hidden />Legacy<ChevronRight aria-hidden />
          </button>
        </>}
        {page.kind === 'actions' && <>
          {page.slot.status === 'unreadable' ?
            <p>This save cannot be opened. Download its raw data for recovery before deleting it.</p> :
            <p>{describe(page.slot)}{page.slot.status === 'active' && ` · ${page.slot.survivorsCount} living`}
              {page.slot.status === 'active' && <><br />{page.slot.nextChallenge}</>}
              {page.slot.hasBackup && !page.slot.fromBackup && <><br />Local backup available</>}
            </p>}
          <div className="entry-surface library-options">
            {page.slot.status !== 'unreadable' &&
              <button type="button" disabled={reading} onClick={() => modify(()=>pin(page.slot))}>
                {page.slot.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                {page.slot.pinned ? 'Unpin' : 'Pin'} colony
              </button>}
            <button type="button" onClick={() => download(page.slot)}><Download aria-hidden />
              {page.slot.status === 'unreadable' ? 'Download raw data' : 'Export save'}
            </button>
            {page.slot.status!=='unreadable' && typeof navigator.share==='function' && typeof navigator.canShare==='function' &&
              <button type="button" onClick={()=>shareCopy(page.slot)}><Share2 aria-hidden/>Share save file…</button>}
          </div>
          <button type="button" className="library-delete" onClick={() => show({ kind: 'delete', slot: page.slot })}>
            <Trash2 aria-hidden />Delete colony
          </button>
        </>}
        {page.kind === 'delete' && <>
          <p>Delete <strong>“{page.slot.colonyName}”</strong> and its local backup? This cannot be undone.</p>
          <button type="button" className="entry-secondary" onClick={back}>Cancel</button>
          <button type="button" className="library-delete" disabled={reading} onClick={() => modify(()=>remove(page.slot))}>
            <Trash2 aria-hidden />Delete permanently
          </button>
        </>}
        {page.kind === 'duplicate' && <>
          <p>“{page.name}” already uses this save ID. Importing a copy keeps the original and its backup intact.</p>
          <button type="button" className="entry-primary" disabled={reading} onClick={() => importData(page.file, true)}>Import as copy</button>
          <button type="button" className="entry-secondary" onClick={back}>Cancel</button>
        </>}
        {page.kind === 'legacy' && <>
          {legacy.damaged && <p role="status">Some Legacy records cannot be displayed. The original data will be kept when you save.</p>}
          <button type="button" className="entry-surface library-row" aria-label="Edit commander profile"
            onClick={() => { setName(legacy.playerName); show({ kind: 'profile' }); }}>
            <UserRound aria-hidden /><span><b>{legacy.playerName}</b><small>{activeCount} active {activeCount === 1 ? 'colony' : 'colonies'}</small></span>
            <Pencil aria-hidden />
          </button>
          {legacy.totalColonies > 0 && <>
            <h3>Career records</h3>
            <dl className="entry-surface library-stats">
              <div><dt>Colonies in Legacy</dt><dd>{legacy.totalColonies}</dd></div>
              <div><dt>Longest run</dt><dd>Day {legacy.longestRunDays}</dd></div>
              <div><dt>Total days</dt><dd>{legacy.totalDaysSurvived}</dd></div>
              <div><dt>Peak population</dt><dd>{legacy.peakPopulation}</dd></div>
              <div><dt>Allies rescued</dt><dd>{legacy.totalRescued}</dd></div>
              <div><dt>Raids repelled</dt><dd>{legacy.totalRaidsDefeated}</dd></div>
              <div><dt>Biomes explored</dt><dd>{legacy.biomesPlayed.length} / {Object.keys(biomes).length}</dd></div>
              <div><dt>Technologies</dt><dd>{legacy.techsDiscovered.length} / {TECH_TREE.length}</dd></div>
            </dl>
            {!!legacy.endingsAchieved.length && <p>Endings · {legacy.endingsAchieved.map(ending =>
              endings[ending as ColonyLegacyArchive['ending']] ?? ending).join(', ')}</p>}
          </>}
          <h3>Colony archive</h3>
          {!legacy.archives.length ? <p>When a colony’s journey ends, its story will be kept here.</p> :
            <ul className="entry-surface library-list">
              {legacy.archives.map(record => (
                <li key={record.colonyId}>
                  <button type="button" className="library-row" onClick={() => show({ kind: 'archive', record })}>
                    <Archive aria-hidden />
                    <span><b>{record.colonyName}</b><small>{endings[record.ending]} · Day {record.daysSurvived}</small></span>
                    <ChevronRight aria-hidden />
                  </button>
                </li>
              ))}
            </ul>}
        </>}
        {page.kind === 'profile' && (
          <form onSubmit={e => {
            e.preventDefault();
            if (!name.trim()) return;
            modify(()=>{
              updatePlayerProfile({ playerName: name });
              const current = loadPlayerLegacy();
              if (current.playerName !== name.trim()) return setNotice('Cannot save the name. Check browser storage.');
              setLegacy(current);
              show({ kind: 'legacy' });
            });
          }}>
            <label htmlFor="commander-name">Commander name</label>
            <input id="commander-name" type="text" maxLength={32} autoComplete="off" enterKeyHint="done"
              value={name} onChange={e => setName(e.target.value)} />
            <button className="entry-primary" type="submit" disabled={reading || !name.trim()}>Save name</button>
          </form>
        )}
        {page.kind === 'archive' && <ArchiveDetails record={page.record} />}
      </div>
    </EntrySheet>
  );
}
