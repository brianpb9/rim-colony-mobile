import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Ellipsis, Layers3, Music, Orbit, Trophy, Volume2 } from 'lucide-react';
import { generateStartingCrew } from '../game/mapGen';
import { SaveConflict } from './SaveConflict';
import { accessSaves, listColonyLibrary, loadSaveSlot, MAX_SAVE_SLOTS, displayedSave, sameSave, type LibrarySlot } from '../game/storage';
import { sound } from '../game/sound';
import type { BiomeType, DifficultyType, GameState, Pawn, ScenarioType } from '../game/types';
import { CrewPortraits, EntrySheet, useEntryBack } from './EntryUI';
import { ColonyLibrary } from './ColonyLibrary';
import { ColonyWizard } from './ColonyWizard';
import './TitleDashboard.css';

export type ColonyConfig = {
  colonyName: string;
  biome: BiomeType;
  difficulty: DifficultyType;
  scenario: ScenarioType;
  crew: Pawn[];
  landingSeed?: number;
  firstRoof?: boolean;
  lastMeal?: boolean;
  firstLightPrototype?: boolean;
  earlyStoryPrototypes?: boolean;
};

interface TitleDashboardProps {
  onContinueSlot: (state: GameState) => void;
  onStartNewColony: (config: ColonyConfig) => Promise<string | void>;
  muted: boolean;
  musicMuted: boolean;
  onToggleMute: () => void;
  onToggleMusic: () => void;
}

function Settings({onClose, onLegacy, controls}: {
  onClose: () => void; onLegacy: () => void; controls: TitleDashboardProps;
}) {
  const [help, setHelp] = useState(false);
  const [effects, setEffects] = useState(sound.levels.effects);
  const lastEffects = useRef(effects || .85);
  const { muted, musicMuted, onToggleMute, onToggleMusic } = controls;
  const musicOn = !muted && !musicMuted && sound.levels.music > 0;
  function toggleMusic() {
    if (muted) {
      lastEffects.current = effects || lastEffects.current;
      sound.volume('effects', 0);
      setEffects(0);
      onToggleMute();
    }
    if (musicOn || musicMuted) onToggleMusic();
    if (!sound.levels.music) sound.volume('music', .65);
  }
  function toggleEffects() {
    if (muted) {
      if (!musicMuted) onToggleMusic();
      onToggleMute();
    }
    if (effects) lastEffects.current = effects;
    const level = !muted && effects ? 0 : lastEffects.current;
    sound.unlock();
    sound.volume('effects', level);
    setEffects(level);
  }
  return <EntrySheet title={help ? 'Help' : 'Settings'} onClose={onClose} onBack={help ? () => setHelp(false) : undefined}>
    {help ? <div className="entry-help">
      <h3>Give the crew a home</h3>
      <p>Start with The First Roof. Read the crew’s proposal and tap Approve &amp; Build. They’ll cut the timber and build their dorm.</p>
      <h3>Choose how to play</h3>
      <p>Open Plans to set permissions. Use Watch to follow the crew. For hands-on play, select a settler or choose Orders and Build.</p>
      <h3>Keep your colony safe</h3>
      <p>Saves stay in this browser on this site. Use All colonies to export a copy before switching devices or clearing your browser.</p>
    </div> : <div className="entry-surface entry-menu">
      <button role="switch" aria-checked={musicOn} onClick={toggleMusic}>
        <Music/>Music<i/>
      </button>
      <button role="switch" aria-checked={!muted && effects > 0} onClick={toggleEffects}>
        <Volume2/>Sound effects<i/>
      </button>
      <button onClick={onLegacy}><Trophy/>Legacy<ChevronRight/></button>
      <button onClick={() => setHelp(true)}><BookOpen/>Help<ChevronRight/></button>
    </div>}
  </EntrySheet>;
}

export function TitleDashboard(props: TitleDashboardProps) {
  const [slots, setSlots] = useState<LibrarySlot[]>([]);
  const [ready,setReady] = useState(false);
  const [changed,setChanged] = useState<LibrarySlot>();
  const [preset] = useState(() => generateStartingCrew('crashlanded', true));
  const [custom, setCustom] = useState(false);
  const [chooseNew, setChooseNew] = useState(false);
  const [settings, setSettings] = useState(false);
  const [library, setLibrary] = useState<'colonies' | 'legacy' | null>(null);
  const [busy, setBusy] = useState(false);
  const starting = useRef(false);
  const [error, setError] = useState('');
  const active = slots.find(s => s.status === 'active');
  const returning = chooseNew ? undefined : active;
  // Keep the entire displayed card pinned to a single snapshot until the
  // player explicitly refreshes the library. Another tab can reorder slots
  // between pointerdown and click, or while the user reads the objective.
  const preview = useMemo(() => returning ? displayedSave(returning) : null,[returning]);
  const crew = preview ? preview.pawns.filter(p => !p.dead && p.faction === 'colony') : preset;
  const names = preset.map(p => p.name).reduce((list, name, i) =>
    list + (i === preset.length - 1 ? ' and ' : ', ') + name);
  const full = slots.length >= MAX_SAVE_SLOTS;
  const refresh = () => setSlots(listColonyLibrary());
  useEffect(() => {
    let active = true;
    accessSaves(listColonyLibrary).then(items=>{
      if (active) setSlots(items);
    }).catch(()=>{
      if (active) { refresh(); setError('Cannot coordinate saves. Allow browser storage to play.'); }
    }).finally(()=>{ if (active) setReady(true); });
    return () => { active=false; };
  }, []);
  function back() {
    setChooseNew(false);
    setError('');
  }
  useEntryBack(chooseNew, back);
  async function launch(start: () => Promise<string | void>) {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    setError('');
    try {
      const message = await start();
      if (!message) return;
      setError(message);
    } catch {
      setError('Could not open this colony. Check browser storage and try again.');
    }
    starting.current = false;
    setBusy(false);
  }
  const resume = (slot: LibrarySlot) => launch(async () => {
    sound.unlock();
    const current = await accessSaves(()=>loadSaveSlot(slot.colonyId));
    if (!current || !sameSave(current,slot)) {
      setChanged(slot);
      starting.current = false;
      setBusy(false);
      return;
    }
    props.onContinueSlot(current);
  });
  const start = (config: ColonyConfig) => launch(() => props.onStartNewColony(config));
  const openLibrary = () => { setError(''); refresh(); setLibrary('colonies'); };
  const retryFocus = useRef<HTMLButtonElement>(null);
  if (!ready) return <div className="rf-entry" aria-busy="true"/>;
  return <div className="rf-entry" onKeyDown={e => {
    if (e.key === 'Escape' && chooseNew && !custom && !settings && !library) back();
  }}>
    {!custom && <main className="entry-home">
      <nav aria-label="Home">
        {chooseNew ?
          <button className="entry-icon" aria-label="Back" onClick={back}><ChevronLeft/></button> :
          <button className="entry-icon" aria-label="All colonies" onClick={openLibrary}><Layers3/></button>}
        <div className="entry-logo"><Orbit aria-hidden="true"/>RIMFRONT</div>
        <button className="entry-icon" aria-label="Settings and help" onClick={() => setSettings(true)}><Ellipsis/></button>
      </nav>
      <div className="entry-home-scroll">
        <section key={returning?.colonyId ?? 'preset'} className="entry-intro">
          <CrewPortraits crew={crew} size={crew.length > 3 ? 51 : 62} featured/>
          {returning && <div className="entry-day">Day {returning.day} · {returning.biome}{returning.fromBackup && ' · Backup'}</div>}
          <h1>{returning?.colonyName ?? 'The First Roof'}</h1>
          <p>{returning ? returning.nextChallenge : names + ' need shelter before dark.'}</p>
          {error && !library && <div role="alert">{error}</div>}
          {!returning && full ? <>
            <p>All slots are full. Export a colony and free a slot to start a new one.</p>
            <button className="entry-primary" onClick={openLibrary}>All colonies</button>
          </> : <button className="entry-primary" disabled={busy} onClick={() => returning ? resume(returning) :
            start({colonyName:'First Roof', biome:'temperate', difficulty:'chill', scenario:'crashlanded', crew:preset, firstRoof:true})}>
            {returning ? 'Continue' : 'Play now'}
          </button>}
          <button className="entry-secondary" ref={retryFocus} disabled={busy} onClick={() => {
            setError('');
            if (returning) setChooseNew(true);
            else setCustom(true);
          }}>
            {returning ? 'New colony' : 'Customize colony'}<ChevronRight size={18}/>
          </button>
        </section>
      </div>
    </main>}
    <ColonyWizard open={custom} onLibrary={openLibrary} onClose={() => {
      setCustom(false); setError('');
      requestAnimationFrame(() => retryFocus.current?.focus({preventScroll:true}));
    }} onStart={start} busy={busy} error={error}/>
    {settings && <Settings controls={props} onClose={() => setSettings(false)} onLegacy={() => setLibrary('legacy')}/>}
    {changed && <SaveConflict id={changed.colonyId} name={changed.colonyName}
      snapshot={displayedSave(changed)}
      onOpen={props.onContinueSlot} onBack={()=>{setChanged(undefined);refresh();}}/>}
    {library && <ColonyLibrary view={library} slots={slots} onRefresh={refresh} error={error}
      onContinue={resume} onClose={() => {setError(''); setLibrary(null); if (library === 'colonies' && !custom) back();}}/>}
  </div>;
}
