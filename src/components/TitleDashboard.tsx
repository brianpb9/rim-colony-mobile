import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, Copy, Ellipsis, KeyRound, Layers3, Music, Orbit, Trophy, Volume2 } from 'lucide-react';
import {
  CURATED_CHALLENGE_PRESETS,
  decodeChallengeCode,
  describeChallenge,
  encodeChallengeCode,
  findChallengePreset,
} from '../game/challengeCode';
import {
  buildColonyConfigFromChallenge,
  buildShareableTitleChallengeCode,
} from '../game/platform/uxAndContent18';
import { generateStartingCrew } from '../game/mapGen';
import { SaveConflict } from './SaveConflict';
import { accessSaves, listColonyLibrary, loadSaveSlot, MAX_SAVE_SLOTS, displayedSave, sameSave, type LibrarySlot } from '../game/storage';
import { sound } from '../game/sound';
import type { BiomeType, DifficultyType, GameState, Pawn, ScenarioType } from '../game/types';
import { CrewPortraits, EntrySheet, useEntryBack } from './EntryUI';
import { ColonyLibrary } from './ColonyLibrary';
import { ColonyWizard } from './ColonyWizard';
import './TitleDashboard.css';

export { buildColonyConfigFromChallenge, buildShareableTitleChallengeCode };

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

function ChallengeCodeSheet({
  shareCode,
  shareLabel,
  busy,
  full,
  onOpenLibrary,
  onApply,
  onClose,
}: {
  shareCode: string;
  shareLabel: string;
  busy: boolean;
  full: boolean;
  onOpenLibrary: () => void;
  onApply: (config: ColonyConfig) => void;
  onClose: () => void;
}) {
  const [inputCode, setInputCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyNotice, setCopyNotice] = useState('');

  const trimmed = inputCode.trim();
  const decoded = useMemo(() => (trimmed ? decodeChallengeCode(trimmed) : null), [trimmed]);
  const matchedPreset = useMemo(
    () => (decoded?.ok && decoded.code ? findChallengePreset(decoded.code) : undefined),
    [decoded]
  );

  async function handleCopy() {
    setCopyNotice('');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareCode);
        setCopied(true);
        setCopyNotice('Challenge code copied to clipboard.');
        return;
      }
      setCopyNotice('Copy unavailable here. Select the code above manually.');
    } catch {
      setCopyNotice('Could not access clipboard. Select the code above manually.');
    }
  }

  function handleLaunchChallenge() {
    if (!decoded?.ok || !decoded.config || busy || full) return;
    onApply(buildColonyConfigFromChallenge(decoded.config, matchedPreset?.name));
  }

  return (
    <EntrySheet title="Challenge code" onClose={onClose}>
      <div
        data-testid="challenge-code-sheet"
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <section
          className="entry-surface"
          style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 600 }}>
            {shareLabel}
          </div>
          <code
            data-testid="challenge-share-code"
            style={{
              display: 'block',
              padding: '10px 12px',
              borderRadius: 12,
              background: '#121c22',
              color: 'var(--tint)',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '0.92rem',
              letterSpacing: '0.03em',
              overflowWrap: 'anywhere',
              userSelect: 'all',
            }}
          >
            {shareCode}
          </code>
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--muted)' }}>
            Shares only seed, biome, difficulty, scenario, and mode flags. Never includes colony names, settlers, or private notes.
          </p>
          <button
            type="button"
            className="entry-secondary min-h-[44px]"
            data-testid="challenge-copy-btn"
            style={{ minHeight: 44, marginTop: 2, background: '#2a3942' }}
            onClick={handleCopy}
          >
            {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
            {copied ? 'Copied' : 'Copy shareable code'}
          </button>
          {copyNotice && (
            <div role="status" style={{ fontSize: '0.82rem', color: 'var(--tint)' }}>
              {copyNotice}
            </div>
          )}
        </section>

        <section
          className="entry-surface"
          style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <label
            htmlFor="rf-challenge-code-input"
            style={{ fontSize: '0.9rem', fontWeight: 650, color: 'var(--ink)' }}
          >
            Paste or enter a challenge code
          </label>
          <input
            id="rf-challenge-code-input"
            data-testid="challenge-code-input"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value)}
            placeholder={CURATED_CHALLENGE_PRESETS[0].code}
            autoComplete="off"
            spellCheck={false}
            style={{
              width: '100%',
              minHeight: 44,
              padding: '10px 12px',
              borderRadius: 12,
              border: '1px solid var(--line)',
              background: '#121c22',
              color: 'var(--ink)',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '0.9rem',
            }}
          />
          {decoded && !decoded.ok && (
            <div role="alert" data-testid="challenge-code-error" style={{ margin: 0, fontSize: '0.88rem' }}>
              {decoded.error || 'Invalid challenge code.'}
            </div>
          )}
          {decoded?.ok && decoded.config && (
            <div
              data-testid="challenge-code-preview"
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: '#162922',
                border: '1px solid #356953',
                fontSize: '0.88rem',
                color: '#d9f5e6',
              }}
            >
              <strong>{matchedPreset ? matchedPreset.name : 'Valid challenge'}</strong>
              <div>{describeChallenge(decoded.config)}</div>
            </div>
          )}
          {full ? (
            <>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--muted)' }}>
                All save slots are full. Export and free a slot to launch a challenge run.
              </p>
              <button
                type="button"
                className="entry-primary min-h-[44px]"
                style={{ minHeight: 48 }}
                onClick={onOpenLibrary}
              >
                All colonies
              </button>
            </>
          ) : (
            <button
              type="button"
              className="entry-primary min-h-[44px]"
              data-testid="challenge-launch-btn"
              style={{ minHeight: 48 }}
              disabled={busy || !decoded?.ok}
              onClick={handleLaunchChallenge}
            >
              Launch challenge
            </button>
          )}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 650 }}>
            Curated challenge presets
          </div>
          <div className="entry-surface entry-menu" data-testid="challenge-presets-list">
            {CURATED_CHALLENGE_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="min-h-[44px]"
                data-testid={`challenge-preset-${item.id}`}
                style={{ minHeight: 56, alignItems: 'flex-start', flexDirection: 'column', gap: 2 }}
                onClick={() => setInputCode(encodeChallengeCode(item.config))}
              >
                <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{item.name}</span>
                <span style={{ fontSize: '0.82rem', color: 'var(--muted)', fontWeight: 400 }}>
                  {item.summary}
                </span>
                <span
                  style={{
                    fontSize: '0.76rem',
                    color: 'var(--tint)',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                >
                  {item.code}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </EntrySheet>
  );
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
  const [challengeOpen, setChallengeOpen] = useState(false);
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
  const shareableCode = useMemo(() => buildShareableTitleChallengeCode(preview), [preview]);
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
    if (e.key === 'Escape' && chooseNew && !custom && !settings && !library && !challengeOpen) back();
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
          <button
            type="button"
            className="entry-secondary min-h-[44px]"
            data-testid="open-challenge-code"
            disabled={busy}
            onClick={() => {
              setError('');
              setChallengeOpen(true);
            }}
          >
            <KeyRound size={18} aria-hidden />Challenge code<ChevronRight size={18}/>
          </button>
        </section>
      </div>
    </main>}
    <ColonyWizard open={custom} onLibrary={openLibrary} onClose={() => {
      setCustom(false); setError('');
      requestAnimationFrame(() => retryFocus.current?.focus({preventScroll:true}));
    }} onStart={start} busy={busy} error={error}/>
    {challengeOpen && (
      <ChallengeCodeSheet
        shareCode={shareableCode}
        shareLabel={returning ? 'Share active colony seed & rules' : 'Share starter challenge code'}
        busy={busy}
        full={full}
        onOpenLibrary={() => {
          setChallengeOpen(false);
          openLibrary();
        }}
        onApply={(config) => {
          setChallengeOpen(false);
          start(config);
        }}
        onClose={() => setChallengeOpen(false)}
      />
    )}
    {settings && <Settings controls={props} onClose={() => setSettings(false)} onLegacy={() => setLibrary('legacy')}/>}
    {changed && <SaveConflict id={changed.colonyId} name={changed.colonyName}
      snapshot={displayedSave(changed)}
      onOpen={props.onContinueSlot} onBack={()=>{setChanged(undefined);refresh();}}/>}
    {library && <ColonyLibrary view={library} slots={slots} onRefresh={refresh} error={error}
      onContinue={resume} onClose={() => {setError(''); setLibrary(null); if (library === 'colonies' && !custom) back();}}/>}
  </div>;
}
