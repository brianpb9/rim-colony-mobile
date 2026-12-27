import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight, Check, ChevronLeft, ChevronRight, Dices, Leaf, MapPin, Pencil,
  ShieldCheck, SlidersHorizontal, Snowflake, Sun, Sunrise, TentTree, Trees,
  UserRound, UsersRound, Waves, X, Zap, type LucideIcon,
} from 'lucide-react';
import { DIRECTORS, SCENARIOS, WEAPONS, type ScenarioDef } from '../game/constants';
import { generateStartingCrew, getStartingResources } from '../game/mapGen';
import { getAmbientTemperature } from '../game/engine';
import type {
  BiomeType, DifficultyType, Pawn, ResourceType, ScenarioType, SkillKey,
} from '../game/types';
import type { ColonyConfig } from './TitleDashboard';
import { CrewPortraits, EntrySheet } from './EntryUI';
import { RESOURCE_META, ResourceIcon } from './ResourceIcon';
import './ColonyWizard.css';

type Step = 0 | 1 | 2;
type Roster = { heroes: Pawn[]; reroll?: Pawn[] };
type Draft = Pick<ColonyConfig, 'colonyName' | 'scenario' | 'biome' | 'difficulty'> & {
  rosters: Partial<Record<ScenarioType, Roster>>;
  firstLight: boolean;
  experiments: boolean;
};
type WizardProps = {
  open: boolean;
  busy: boolean;
  error: string;
  onClose: () => void;
  onLibrary?: () => void;
  onStart: (config: ColonyConfig) => void;
};

const names = [
  'New Horizon', 'Iron Mesa', 'Frosthold', 'Dustwatch', 'Emberfall', 'Starhaven',
  'Redrock', 'Dawnspire', 'Aegis Ridge', 'Solstice Reach',
];
const headings = [
  ['Crew', 'Who’s landing?'],
  ['Landing site', 'Where will you land?'],
  ['Story', 'Set the pace'],
];
const scenarios: Record<ScenarioType, [LucideIcon, string]> = {
  crashlanded: [UsersRound, 'Balanced start'],
  lost_tribe: [TentTree, 'Plenty of wood'],
  rich_explorer: [ShieldCheck, 'Elite gear'],
  naked_brutality: [UserRound, 'No supplies'],
};
const biomes: Record<BiomeType, [LucideIcon, string, string, string]> = {
  temperate: [Trees, 'Temperate', 'Mild weather and fertile soil', 'Plant rice near camp.'],
  desert: [Sun, 'Desert', 'Rich ore, scarce wood', 'Save your timber.'],
  tundra: [Snowflake, 'Tundra', 'Find warmth before nightfall', 'Stay close to the fire.'],
};
const paces: Record<DifficultyType, [LucideIcon, string, string]> = {
  chill: [Leaf, 'Steady', 'A gentler start'],
  classic: [Waves, 'Rising pressure', 'Threats grow'],
  merciless: [Zap, 'Unpredictable', 'Sudden twists'],
};
const skills: Record<SkillKey, string> = {
  shooting: 'Shooting', melee: 'Melee', construction: 'Building', mining: 'Mining',
  growing: 'Growing', cooking: 'Cooking', medical: 'Medicine', intellectual: 'Research',
};

function initialDraft(): Draft {
  return {
    colonyName: names[0], scenario: 'crashlanded', biome: 'temperate', difficulty: 'classic',
    firstLight: true, experiments: false,
    rosters: { crashlanded: { heroes: generateStartingCrew('crashlanded', true) } },
  };
}

function crewCount(scenario: ScenarioDef) {
  const count = scenario.pawnsCount === 1 ? 'Solo' : scenario.pawnsCount;
  return scenario.hasPet ? `${count} + Rex` : String(count);
}

// Show a consistent spring reference, not a prediction of the random arrival weather.
function climate(biome: BiomeType) {
  const temp = (hour: number) => getAmbientTemperature({
    biome, season: 'spring', hour, weather: { type: 'clear', endsAt: 0 },
  });
  return `${temp(2)} to ${temp(14)}°C in clear spring weather`;
}

function Choice({icon: Icon, title, hint, selected, onSelect, testId}: {
  icon: LucideIcon; title: string; hint: string; selected: boolean;
  onSelect: () => void; testId?: string;
}) {
  return (
    <button type="button" data-testid={testId} className="cw-choice" aria-pressed={selected} onClick={onSelect}>
      <Icon className="cw-icon" aria-hidden />
      <span className="cw-copy"><strong>{title}</strong><small>{hint}</small></span>
      <span className="cw-tick" aria-hidden>{selected && <Check />}</span>
    </button>
  );
}

function CrewSheet({scenario, roster: initial, onSave, onClose}: {
  scenario: ScenarioDef; roster: Roster; onSave: (roster: Roster) => void; onClose: () => void;
}) {
  const [roster, setRoster] = useState(initial);
  const crew = roster.reroll ?? roster.heroes;
  return (
    <EntrySheet title={scenario.name} onClose={onClose}>
      <div className="cw-detail">
        <div className="cw-crew-actions">
          <button type="button" aria-pressed={!roster.reroll} onClick={() => setRoster({heroes: roster.heroes})}>
            {!roster.reroll && <Check size={18} aria-hidden />} Hero Crew
          </button>
          <button type="button" onClick={() => setRoster({...roster, reroll: generateStartingCrew(scenario.id, false)})}>
            <Dices size={18} aria-hidden /> Reroll Crew
          </button>
        </div>
        <ul className="entry-surface cw-people" aria-live="polite">
          {crew.map(pawn => {
            const strongest = (Object.keys(pawn.skills) as SkillKey[])
              .sort((a, b) => pawn.skills[b] - pawn.skills[a]).slice(0, 2);
            return (
              <li key={pawn.id}>
                <CrewPortraits crew={[pawn]} size={48} />
                <div className="cw-copy">
                  <strong>{pawn.name}{pawn.age != null && `, ${pawn.age}`} · <b>{pawn.trait}</b></strong>
                  <small>{pawn.backstory} · {WEAPONS[pawn.weapon].name}{pawn.hasArmor && ' · Composite Vest'}</small>
                  <small>{pawn.traitDesc}</small>
                  <small>{strongest.map(key => `${skills[key]} ${pawn.skills[key]}`).join(' · ')}</small>
                </div>
              </li>
            );
          })}
        </ul>
        {scenario.hasPet && <p>Rex, the colony dog, comes along.</p>}
        <button type="button" className="entry-primary" onClick={() => onSave(roster)}>Done</button>
      </div>
    </EntrySheet>
  );
}

function EditSheet({draft, scenario, onSave, onClose}: {
  draft: Draft; scenario: ScenarioDef; onSave: (name: string, step: Step) => void; onClose: () => void;
}) {
  const [name, setName] = useState(draft.colonyName);
  const save = (step: Step) => onSave(name.trim() || names[0], step);
  const shuffle = () => {
    const options = names.filter(option => name.trim() !== option);
    setName(options[Math.floor(Math.random() * options.length)]);
  };
  return (
    <EntrySheet title="Your colony" onClose={onClose}>
      <form className="cw-detail" onSubmit={event => { event.preventDefault(); save(2); }}>
        <label htmlFor="rf-colony-name">Colony name</label>
        <div className="cw-name">
          <input id="rf-colony-name" value={name} maxLength={32} placeholder={names[0]}
            onChange={event => setName(event.target.value)} autoComplete="off" enterKeyHint="done" />
          <button type="button" className="entry-icon" aria-label="Randomize colony name" onClick={shuffle}>
            <Dices aria-hidden />
          </button>
        </div>
        <div className="entry-surface">
          <button type="button" className="cw-choice" onClick={() => save(0)}>
            <UsersRound className="cw-icon" aria-hidden />
            <span className="cw-copy"><strong>Change crew</strong><small>{scenario.name}</small></span>
            <ChevronRight aria-hidden />
          </button>
          <button type="button" className="cw-choice" onClick={() => save(1)}>
            <MapPin className="cw-icon" aria-hidden />
            <span className="cw-copy"><strong>Change landing site</strong><small>{biomes[draft.biome][1]}</small></span>
            <ChevronRight aria-hidden />
          </button>
        </div>
        <button type="submit" className="entry-primary">Done</button>
      </form>
    </EntrySheet>
  );
}

function AdvancedSheet({draft, crew, onSave, onClose}: {
  draft: Draft; crew: Pawn[]; onSave: (settings: Pick<Draft, 'firstLight' | 'experiments'>) => void;
  onClose: () => void;
}) {
  const [firstLight, setFirstLight] = useState(draft.firstLight);
  const [experiments, setExperiments] = useState(draft.experiments);
  const cargo = getStartingResources(draft.scenario, draft.biome, draft.difficulty);
  const resources = Object.keys(cargo) as ResourceType[];
  const director = DIRECTORS.find(item => item.difficulty === draft.difficulty)!;
  const gear = new Map<string, number>();
  for (const pawn of crew) {
    const weapon = WEAPONS[pawn.weapon].name;
    gear.set(weapon, (gear.get(weapon) ?? 0) + 1);
    if (pawn.hasArmor) gear.set('Composite Vest', (gear.get('Composite Vest') ?? 0) + 1);
  }
  return (
    <EntrySheet title="Advanced" onClose={onClose}>
      <div className="cw-detail">
        {draft.scenario === 'crashlanded' && (
          <div className="entry-surface" role="group" aria-label="Opening" data-testid="opening-style-ab-toggle">
            <Choice title="First Light" icon={Sunrise} hint="Follow Rex and a mysterious light across the river."
              selected={firstLight} onSelect={() => setFirstLight(true)} testId="opening-style-first-light" />
            <Choice title="Classic Opening" icon={TentTree} hint="Build freely without the lantern story."
              selected={!firstLight} onSelect={() => setFirstLight(false)} testId="opening-style-classic" />
          </div>
        )}
        <p><strong>{director.name}</strong> · {director.summary}</p>
        <h3>Starting cargo</h3>
        {resources.some(key => cargo[key] > 0) ? (
          <ul className="cw-cargo entry-surface">
            {resources.map(key => (
              <li key={key}><ResourceIcon type={key} />{RESOURCE_META[key].label}<b>{cargo[key]}</b></li>
            ))}
          </ul>
        ) : <p>No supplies on arrival.</p>}
        <p><strong>Gear</strong> · {[...gear].map(([item, n]) => n > 1 ? `${n}× ${item}` : item).join(', ')}</p>
        <details className="entry-surface cw-experiments" data-testid="early-story-prototypes-section">
          <summary>Experiments{experiments && ' · On'}</summary>
          <button type="button" role="switch" aria-checked={experiments} aria-label="Early Story Prototypes"
            onClick={() => setExperiments(!experiments)} data-testid="early-story-prototypes-toggle">
            Early Story Prototypes <b>{experiments ? 'On' : 'Off'}</b>
          </button>
          <p>Try Jacket on Empty Bed. Off-Beat River Reply also needs the First Light lantern.</p>
        </details>
        <button type="button" className="entry-primary" onClick={() => onSave({firstLight, experiments})}>Done</button>
      </div>
    </EntrySheet>
  );
}

export function ColonyWizard({open, busy, error, onClose, onStart, onLibrary}: WizardProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState<Step>(0);
  const [backward, setBackward] = useState(false);
  const [sheet, setSheet] = useState<'crew' | 'edit' | 'advanced' | null>(null);
  const [openingNote, setOpeningNote] = useState(false);
  const [failed, setFailed] = useState(false);
  const starting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const go = (to: Step) => {
    setBackward(to < step);
    setOpeningNote(false);
    setStep(to);
  };
  const back = () => {
    if (step === 0) onClose();
    else go(step === 2 ? 1 : 0);
  };
  const navigation = useRef({step, busy, back});
  navigation.current = {step, busy, back};

  // Keep the draft in memory while the player browses the home screen. The
  // quick preset and saves never supply or receive editable pawn references.
  useLayoutEffect(() => {
    if (open && !draft) setDraft(initialDraft());
    if (!open) {
      setSheet(null);
      setStep(0);
      setBackward(false);
      setOpeningNote(false);
      setFailed(false);
    }
  }, [open, draft]);
  useLayoutEffect(() => {
    if (open) heading.current?.focus({preventScroll: true});
  }, [open, step, Boolean(draft)]);
  // One transient history entry handles the whole editor. The sheet above it
  // owns a separate entry. Closing either must not also move to the prior step.
  useEffect(() => {
    if (!open) return;
    const mark = () => {
      try { history.pushState({rfWizard: true}, ''); }
      catch { /* Embedded views may only support the visible Back control. */ }
    };
    mark();
    const pop = () => {
      if (document.querySelector('dialog[open]') || history.state?.rfWizard) return;
      const current = navigation.current;
      if (current.step > 0 || current.busy) mark();
      if (!current.busy) current.back();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat ||
          document.querySelector('dialog[open]') || navigation.current.busy) return;
      event.preventDefault();
      navigation.current.back();
    };
    window.addEventListener('popstate', pop);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('popstate', pop);
      window.removeEventListener('keydown', key);
      if (history.state?.rfWizard) history.back();
    };
  }, [open]);

  if (!open || !draft) return null;
  const roster = draft.rosters[draft.scenario]!;
  const crew = roster.reroll ?? roster.heroes;
  const scenario = SCENARIOS.find(item => item.id === draft.scenario)!;
  const [section, title] = headings[step];
  const choose = (id: ScenarioType) => {
    if (draft.scenario === id) return;
    const next = draft.rosters[id] ?? {heroes: generateStartingCrew(id, true)};
    // Keep the player's preferred opening if they return to the compatible scenario.
    setOpeningNote(draft.scenario === 'crashlanded' && draft.firstLight);
    setDraft({...draft, scenario: id, rosters: {...draft.rosters, [id]: next}});
  };
  const closeSheet = () => setSheet(null);
  const submit = () => {
    if (busy || starting.current) return;
    if (step !== 2) {
      go(step === 0 ? 1 : 2);
      return;
    }
    starting.current = true;
    setFailed(false);
    try {
      onStart({
        colonyName: draft.colonyName, biome: draft.biome, difficulty: draft.difficulty,
        scenario: draft.scenario, crew: structuredClone(crew),
        firstLightPrototype: draft.scenario === 'crashlanded' && draft.firstLight,
        earlyStoryPrototypes: draft.experiments,
      });
    } catch {
      setFailed(true);
    } finally {
      // Guard the submit event itself. The launcher owns longer busy periods
      // and can return the same storage error on consecutive attempts.
      queueMicrotask(() => { starting.current = false; });
    }
  };

  return (
    <main className="cw" aria-label="Customize colony" aria-busy={busy}>
      <nav className="cw-nav" aria-label="Customization steps">
        <button type="button" className="entry-icon" aria-label="Back" onClick={back} disabled={busy}>
          <ChevronLeft aria-hidden />
        </button>
        <b aria-live="polite">Step {step + 1} of 3</b>
        <button type="button" className="entry-icon" aria-label="Close customization" onClick={onClose} disabled={busy}>
          <X aria-hidden />
        </button>
      </nav>
      <div className="cw-track" aria-hidden>
        {headings.map(([label], i) => <span key={label} className={i <= step ? 'filled' : ''} />)}
      </div>
      <div className="cw-scroll" key={step} inert={busy}>
        <div className={backward ? 'cw-page cw-back' : 'cw-page'}>
          <p className="cw-kicker">{section}</p>
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
          <div role="group" className="entry-surface" aria-label={section}>
            {step === 0 && SCENARIOS.map(item => (
              <Choice key={item.id} title={item.name} icon={scenarios[item.id][0]}
                hint={`${crewCount(item)} · ${scenarios[item.id][1]}`}
                selected={draft.scenario === item.id} onSelect={() => choose(item.id)} />
            ))}
            {step === 1 && (Object.keys(biomes) as BiomeType[]).map(id => (
              <Choice key={id} title={biomes[id][1]} icon={biomes[id][0]} hint={biomes[id][2]}
                selected={draft.biome === id} onSelect={() => setDraft({...draft, biome: id})} />
            ))}
            {step === 2 && DIRECTORS.map(item => (
              <Choice key={item.id} title={paces[item.difficulty][1]} icon={paces[item.difficulty][0]}
                hint={`${item.name} · ${paces[item.difficulty][2]}`}
                selected={draft.difficulty === item.difficulty}
                onSelect={() => setDraft({...draft, difficulty: item.difficulty})} />
            ))}
          </div>
          {step === 0 && (
            <div className="cw-under">
              <CrewPortraits crew={crew} size={52} />
              <button type="button" className="cw-meet" onClick={() => setSheet('crew')}>
                Meet the crew <ChevronRight size={19} aria-hidden />
              </button>
              {openingNote && <p role="status">This crew skips First Light.</p>}
            </div>
          )}
          {step === 1 && (
            <div className="cw-under">
              <CrewPortraits crew={crew} size={52} />
              <p aria-live="polite">{climate(draft.biome)}<br />{biomes[draft.biome][3]}</p>
            </div>
          )}
          {step === 2 && (
            <>
              <button type="button" className="cw-review" onClick={() => setSheet('edit')}>
                <CrewPortraits crew={crew} size={crew.length > 3 ? 34 : 38} />
                <span className="cw-copy">
                  <strong>{draft.colonyName}</strong>
                  <small>{crewCount(scenario)} · {biomes[draft.biome][1]}</small>
                </span>
                <Pencil size={18} aria-label="Edit colony" />
              </button>
              <button type="button" className="cw-advanced" onClick={() => setSheet('advanced')}>
                <SlidersHorizontal size={19} aria-hidden /> Advanced <ChevronRight size={20} aria-hidden />
              </button>
            </>
          )}
        </div>
      </div>
      <footer className="cw-actions">
        {(failed || error) && <div className="cw-error">
          <p role="alert">{error || 'Could not start. Check your saves and try again.'}</p>
          {onLibrary && <button type="button" onClick={() => {setFailed(false); onLibrary();}}>All colonies</button>}
        </div>}
        <button type="button" className="entry-primary" disabled={busy} onClick={submit}>
          {step === 2 ? busy ? 'Starting…' : 'Start colony' : <>Next <ArrowRight size={22} aria-hidden /></>}
        </button>
      </footer>
      {sheet === 'crew' && <CrewSheet scenario={scenario} roster={roster} onClose={closeSheet}
        onSave={change => {
          setDraft({...draft, rosters: {...draft.rosters, [scenario.id]: change}});
          closeSheet();
        }} />}
      {sheet === 'edit' && <EditSheet scenario={scenario} draft={draft} onClose={closeSheet}
        onSave={(colonyName, to) => {
          setDraft({...draft, colonyName});
          closeSheet();
          if (to !== step) go(to);
        }} />}
      {sheet === 'advanced' && <AdvancedSheet draft={draft} crew={crew} onClose={closeSheet}
        onSave={change => {
          setDraft({...draft, ...change});
          closeSheet();
        }} />}
    </main>
  );
}
