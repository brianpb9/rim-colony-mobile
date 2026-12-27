import { useRef, useState } from 'react';
import {
  Check, CookingPot, Dices, LockKeyhole, LockKeyholeOpen, Minus, Pencil,
  Plus, RotateCcw, ShieldCheck, Undo2, UsersRound,
} from 'lucide-react';
import type { Pawn, SkillKey } from '../game/types';
import { HAIR_COLORS, SKIN_TONES, WEAPONS, type ScenarioDef } from '../game/constants';
import { generateCandidates, suggestedMealCrew } from '../game/mapGen';
import {
  adjustSkill, availableLimits, changeLimit, crewGap, keptCrew, limitationOf,
  mealCast, points, professionOf, professions, replaceOne, replaceUnlocked, skillKeys,
  skillNames, strongest, trainCandidate,
} from '../game/crew';
import { CrewPortraits, EntrySheet } from './EntryUI';
import './CrewEditor.css';
import { StyleEditor, CrewStyles, coatColors as coats } from './WardrobePanel';

export type Roster = {
  heroes: Pawn[];
  reroll?: Pawn[];
  locks?: string[];
  lastMeal?: boolean;
};

type Props = {
  scenario: ScenarioDef; roster: Roster;
  onSave: (roster: Roster) => void; onClose: () => void;
};
const countLabel = (n: number) => ['zero','one','two','three','four','five'][n];
// Stable preview seeds for eight distinct silhouettes. The first choice
// always restores the incoming portrait, even after trying other faces.
const portraitSeeds = [15, 5, 38, 3, 17, 105, 28, 3122];
function Candidate({pawn}: {pawn: Pawn}) {
  const key = pawn.origin ? professionOf(pawn).skill : strongest(pawn);
  return <>
    <CrewPortraits crew={[pawn]} size={48} />
    <span className="cw-copy">
      <strong>{pawn.name} <span>{pawn.origin ? professionOf(pawn).name : pawn.backstory}</span></strong>
      <small>{skillNames[key]} {pawn.skills[key]} · {pawn.origin ? limitationOf(pawn).name : pawn.trait}</small>
    </span>
  </>;
}

function SkillPanel({pawn,solo,onChange}: {pawn: Pawn; solo: boolean; onChange: (p: Pawn) => void}) {
  const spent = points(pawn);
  const change = (key: SkillKey, delta: -1 | 1) => {
    const updated = adjustSkill(pawn,key,delta,solo);
    return <button type="button" aria-label={`${delta===1?'Raise':'Lower'} ${skillNames[key]}`}
      disabled={updated === pawn} onClick={() => onChange(updated)}>
      {delta===1 ? <Plus/> : <Minus/>}
    </button>;
  };
  return <details className="entry-surface ce-stats">
    <summary>Skills &amp; passions <b>{pawn.origin ? spent+' / 16' : 'Hero'}</b></summary>
    {pawn.origin && <p>Start at 4. Levels 5–8 cost 1 point each, 9–11 cost 2 each, and 12 costs 4. Your profession reserves 4 points. Trade-offs give no extra points.</p>}
    {pawn.origin && solo && <p>Solo settlers keep at least 6 in Construction, Growing and Medicine.</p>}
    <p>Passion speeds up learning. A strong interest is marked ◆◆.</p>
    {skillKeys.map(key => <div key={key} className="ce-skill">
      <span>{skillNames[key]} <b>{'◆'.repeat(pawn.passions?.[key] ?? 0)}</b></span>
      {pawn.origin && change(key,-1)}
      <strong>{pawn.skills[key]}</strong>
      {pawn.origin && change(key,1)}
    </div>)}
    <div className="ce-skill"><span>Social</span><strong>{pawn.origin?.socialSkill ?? 4}</strong></div>
    {pawn.origin && <p role="status">{16-spent} points left. Lower another skill to free up points.</p>}
  </details>;
}

function CharacterEditor({crew, slot, initial, locked, reroll, onSave}: {
  crew: Pawn[]; slot: number; initial: Pawn; locked: boolean;
  reroll: (p: Pawn) => Pawn; onSave: (p: Pawn) => void;
}) {
  const [pawn, change] = useState(initial);
  const [previous, setPrevious] = useState<Pawn>();
  const [error, setError] = useState('');
  const [faces, showFaces] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const solo = crew.length === 1;
  const job = professionOf(pawn);
  const limit = limitationOf(pawn);
  const origin = pawn.origin;
  const mentor = crew.find(p => p.id === origin?.mentorId);
  const save = () => {
    const name = pawn.name.trim().replace(/\s+/g, ' ');
    if (!name || crew.some((p,i) => i !== slot && p.name.toLowerCase() === name.toLowerCase())) {
      setError(!name ? 'Enter a name first.' : 'Choose a different name for this crew.');
      nameInput.current?.focus();
      return;
    }
    onSave({...pawn,name});
  };
  const updateOrigin = (patch: Partial<NonNullable<Pawn['origin']>>) => {
    const trained = origin ? pawn : trainCandidate(pawn,solo,job);
    change({...trained, origin:{...trained.origin!, ...patch}});
  };
  const replace = (next: Pawn) => {
    setPrevious(pawn);
    change(next);
    setError('');
    showFaces(false);
    nameInput.current?.closest('.entry-sheet-content')?.scrollTo(0,0);
  };
  return <div className="ce">
    <div className="ce-name">
      <label>Name
        <input ref={nameInput} aria-label="Character name" autoComplete="off" maxLength={22}
          value={pawn.name} onChange={e=>{setError('');change({...pawn,name:e.target.value});}}/>
      </label>
      <button type="button" aria-expanded={faces} onClick={()=>showFaces(!faces)} aria-label="Change portrait">
        <CrewPortraits crew={[pawn]} size={72} /><Pencil size={16}/>
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {faces && <div className="ce-portraits entry-surface">
      {[initial.appearanceSeed,...portraitSeeds.filter(n=>n!==initial.appearanceSeed)].slice(0,8).map((seed,i) => {
        const face = i === 0 ? initial : {
          heroKey: undefined, appearanceSeed: seed,
          skinColor: SKIN_TONES[i%SKIN_TONES.length], hairColor: HAIR_COLORS[i%HAIR_COLORS.length],
        };
        const variant = {...pawn,heroKey:face.heroKey,appearanceSeed:face.appearanceSeed,
          skinColor:face.skinColor,hairColor:face.hairColor};
        return <button key={i} type="button" aria-label={i ? 'Face '+i : 'Original face'}
          aria-pressed={pawn.appearanceSeed === face.appearanceSeed}
          onClick={()=>{change(variant);showFaces(false);}}>
          <CrewPortraits crew={[variant]} size={54}/>
        </button>;
      })}
    </div>}
    {pawn.id !== crew[slot].id && <p>Saving replaces {crew[slot].name}.
      {crew.some(p=>p.origin?.mentorId===crew[slot].id) && ' This removes their mentor link.'}</p>}
    {!origin && <p>Keep hero training when changing a name or face. Choose a profession to retrain with 16 points.</p>}
    <h3>Work &amp; limits</h3>
    <div className="entry-surface ce-fields">
      <label>Profession
        <select aria-label="Profession" value={origin?.profession ?? ''} onChange={e=>change(trainCandidate(pawn,solo,
          professions.find(j=>j.id===e.target.value)))}>
          {!origin && <option value="">Hero preset</option>}
          {professions.map(j=><option key={j.id} value={j.id}>{j.name}</option>)}
        </select>
      </label>
      <div>Strength <b>{skillNames[job.skill]} {pawn.skills[job.skill]}</b></div>
      {origin ? <label>Trade-off
        <select aria-label="Trade-off" value={origin.limitation} onChange={e=>change(changeLimit(pawn,availableLimits(job,solo)
          .find(l=>l.id===e.target.value)!))}>
          {availableLimits(job,solo).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label> : <div>Trait <b>{pawn.trait}</b></div>}
    </div>
    <p>{origin ? limit.hint : pawn.traitDesc}</p>
    {origin && <>
      <h3>What matters</h3>
      <div className="entry-surface ce-fields">
        <label>Goal
          <select aria-label="Goal" value={origin.ambition} onChange={e=>updateOrigin({ambition:e.target.value})}>
            {[job.ambition,'Teach an apprentice','Prepare for winter','Find a purpose here'].map(a=><option key={a}>{a}</option>)}
          </select>
        </label>
        {!solo && <label>Mentor
          <select aria-label="Mentor" value={origin.mentorId ?? ''} onChange={e=>updateOrigin({mentorId:e.target.value || undefined})}>
            <option value="">None</option>
            {crew.map((p,i)=>i !== slot && !keptCrew(crew,[p.id]).some(other=>other.id===pawn.id) && <option value={p.id} key={p.id}>{p.name}</option>)}
          </select>
        </label>}
      </div>
      {mentor && <p>“{mentor.name} taught me to {job.taught}.” Your mentor stays when you randomize.</p>}
    </>}
    <SkillPanel pawn={pawn} solo={solo} onChange={change}/>
    <details className="entry-surface ce-bio">
      <summary>Life &amp; gear</summary>
      <div className="ce-fields">
        <label>Age
          <select aria-label="Age" value={pawn.age} onChange={e=>change({...pawn,age:Number(e.target.value)})}>
            {Array.from({length:63},(_,i)=><option key={i}>{i+18}</option>)}
          </select>
        </label>
        <label>Coat
          <select aria-label="Coat" value={pawn.coatTint ?? ''} onChange={e=>change({...pawn,coatTint:e.target.value || undefined})}>
            <option value="">Original</option>
            {coats.map(([hex,name])=><option value={hex} key={hex}>{name}</option>)}
          </select>
        </label>
      </div>
      <StyleEditor pawn={pawn} change={change}/>
      {origin && <label>Why I came
        <textarea rows={2} maxLength={120} value={origin.reason} placeholder="Discover in play"
          onChange={e=>updateOrigin({reason:e.target.value})}/>
      </label>}
      <p>{pawn.backstory} · {WEAPONS[pawn.weapon].name}{pawn.hasArmor && ' · Composite Vest'}</p>
      <p>{pawn.trait} · {pawn.traitDesc}</p>
    </details>
    <div className="ce-actions">
      <button type="button" disabled={locked} onClick={()=>replace(reroll(pawn))}><Dices/> Reroll one</button>
      {previous && <button type="button" onClick={()=>replace(previous)}><Undo2/> Undo</button>}
    </div>
    <p>{locked ? 'Unlock this person in the crew list to reroll.' : 'Saved characters are locked until you unlock them.'}</p>
    <footer><button type="button" className="entry-primary" onClick={save}>Save character</button></footer>
  </div>;
}

export function CrewEditor({scenario,roster:initial,onSave,onClose}: Props) {
  const [roster, setRoster] = useState(initial);
  const [undo, setUndo] = useState<Roster>();
  const [edit, setEdit] = useState<{slot:number; pawn:Pawn}>();
  const [pool, setPool] = useState<Pawn[]>();
  const [selected, setSelected] = useState<Pawn[]>([]);
  const [confirm, setConfirm] = useState<'story'|'heroes'>();
  const crew = roster.reroll ?? roster.heroes;
  const locks = roster.locks ?? [];
  const kept = keptCrew(crew,locks);
  const slots = crew.length - kept.length;
  const story = mealCast(crew);
  const gap = crewGap(crew);
  const hasMentor = kept.some(p=>p.origin?.mentorId);
  const lockNote = kept.length ? kept.length+' locked. '+(hasMentor ? 'Unlock students before their mentors.' : 'Randomize keeps them.') :
    'Lock anyone you want to keep.';
  const close = () => {setEdit(undefined);setPool(undefined);setConfirm(undefined);};
  const apply = (next: Roster) => {
    setUndo(roster);
    if (next.lastMeal && !mealCast(next.reroll ?? next.heroes)) next = {...next,lastMeal:false};
    setRoster(next);
    close();
  };
  const pick = (pawns: Pawn[]) => apply({...roster,reroll:replaceUnlocked(crew,locks,pawns)});
  const shuffle = () => {
    setSelected([]);
    setPool(generateCandidates(scenario.id,6,crew));
  };
  const reroll = (slot: number, previous: Pawn) => ({
    ...generateCandidates(scenario.id,1,[...crew,previous])[0],
    weapon:crew[slot].weapon, hasArmor:crew[slot].hasArmor,
  });
  const startStory = () => {
    const team = suggestedMealCrew();
    apply({heroes:roster.heroes,reroll:team,locks:[team[0].id],lastMeal:true});
  };
  const useHeroes = () => apply({heroes:roster.heroes});
  const title = edit ? 'Crew '+(edit.slot+1)+' of '+crew.length : pool ? 'Pick '+selected.length+' of '+slots :
    confirm ? 'Replace this crew?' : scenario.name;
  const subview = !!(edit || pool || confirm);
  return <EntrySheet title={title} onBack={subview ? close : undefined} onClose={subview ? close : onClose}>
    {edit ? <CharacterEditor initial={edit.pawn} slot={edit.slot} crew={crew} locked={kept.includes(crew[edit.slot])}
      reroll={pawn=>reroll(edit.slot,pawn)}
      onSave={pawn=>apply({...roster,reroll:replaceOne(crew,edit.slot,pawn),
        locks:[...new Set([...locks.filter(id=>id !== crew[edit.slot].id),pawn.id])]})}/> :
    pool ? <div className="ce">
      <p>Pick {countLabel(slots)} from six. {kept.length ? 'Locked crew stay with you.' : 'Confirm to replace the current crew.'}</p>
      <div className="entry-surface">
        {pool.map(p=>{
          const chosen = selected.includes(p);
          return <button key={p.id} type="button" className="ce-person" aria-pressed={chosen}
            disabled={!chosen && selected.length === slots}
            onClick={()=>setSelected(chosen ? selected.filter(a=>a!==p):[...selected,p])}>
            <Candidate pawn={p}/><span className="cw-tick">{chosen && <Check/>}</span>
          </button>;
        })}
      </div>
      <button type="button" className="entry-secondary" onClick={shuffle}><RotateCcw/> See other candidates</button>
      <footer><button type="button" className="entry-primary" disabled={selected.length !== slots}
        onClick={()=>pick(selected)}>Use {slots===1?'this one':'these '+countLabel(slots)}</button></footer>
    </div> :
    confirm ? <div className="ce">
      <p>Your edits and locks will be replaced by {confirm==='story'?'Nara, Bram and Dax for The Last Meal':'the original heroes'}. You can undo this before tapping Done.</p>
      <button type="button" className="entry-primary" onClick={confirm==='story'?startStory:useHeroes}>Replace crew</button>
      <button type="button" className="entry-secondary" onClick={close}>Keep my crew</button>
    </div> :
    <div className="ce">
      <p>Tap to edit. {lockNote}</p>
      <ul className="entry-surface ce-team">
        {crew.map((p,i)=>{
          const pinned = kept.includes(p);
          const linked = crew.some(student=>kept.includes(student) && student.origin?.mentorId===p.id);
          return <li key={p.id}>
            <button type="button" className="ce-person" aria-label={'Edit '+p.name} onClick={()=>setEdit({slot:i,pawn:p})}>
              <Candidate pawn={p}/>
            </button>
            <button type="button" disabled={linked}
              className="ce-lock" aria-label={linked?p.name+' stays with their student':(pinned?'Unlock ':'Lock ')+p.name} aria-pressed={pinned}
              onClick={()=>apply({...roster,locks:pinned ? locks.filter(id=>id!==p.id):[...locks,p.id]})}>
              {pinned ? <LockKeyhole/>:<LockKeyholeOpen/>}
            </button>
          </li>;
        })}
      </ul>
      <div className="ce-actions">
        <button type="button" disabled={!slots} onClick={()=>pick(generateCandidates(scenario.id,slots,crew))}>
          <Dices/> Randomize</button>
        <button type="button" disabled={!slots} onClick={shuffle}>
          <UsersRound/> Pick {countLabel(slots || crew.length)}</button>
      </div>
      <CrewStyles crew={crew.filter(c=>!kept.includes(c))} onStyle={styled=>apply({...roster,
        reroll:crew.map(c=>styled.find(x=>x.id===c.id)??c)})}/>
      <button type="button" className="ce-create"  disabled={!slots} onClick={()=>{
        const slot = crew.findIndex(p=>!kept.includes(p));
        setEdit({slot,pawn:reroll(slot,crew[slot])});
      }}><Pencil/> Create your own</button>
      <div className="ce-line">
        <button type="button" aria-pressed={!roster.reroll} onClick={()=>roster.reroll && setConfirm('heroes')}>
          <ShieldCheck/> Hero Crew</button>
        {undo && <button type="button" onClick={()=>apply(undo)}><Undo2/> Undo</button>}
      </div>
      {undo?.lastMeal && !roster.lastMeal && !story && <p role="status">The Last Meal needs a chef with a mentor. Undo to restore this opening.</p>}
      {!!roster.reroll && gap && <p role="status">{gap}</p>}
      {scenario.id==='crashlanded' &&
        <section className="ce-story">
          <button type="button" aria-pressed={!!roster.lastMeal} onClick={()=>{
            if (story) apply({...roster,lastMeal:!roster.lastMeal});
            else if (roster.reroll || kept.length) setConfirm('story');
            else startStory();
          }}>
            <CookingPot/> The Last Meal
            <span className="cw-tick">{roster.lastMeal && <Check/>}</span>
          </button>
          <p>{story ? `${story.mentor.name} is hurt. ${story.chef.name} cooks while ${story.guard.name} stands watch.` :
            'Choose a chef and mentor, or tap to try Nara, Bram and Dax.'}</p>
          <p>{story ? 'Start with 2 raw food, no meals and a breached wall.' : 'Start with 2 raw food, no meals, an injured mentor and a breached wall.'} Replaces First Light and experiments.</p>
        </section>}
      {scenario.hasPet && <p>Rex, the colony dog, comes along.</p>}
      <footer><button type="button" className="entry-primary" onClick={()=>onSave(roster)}>Done</button></footer>
    </div>}
  </EntrySheet>;
}
