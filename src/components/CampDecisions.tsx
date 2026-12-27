import { STRUCTURES } from '../game/constants';
import { getColonyIndex } from '../game/colonyIndex';
import { answerReunion } from '../game/story/firstLight';
import { answerPromise, brokenWall, chooseServing, type Serving } from '../game/story/campLife';
import type { GameState, Pawn } from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import './CampDecisions.css';

function recentFavor(s: GameState) {
  const favorites = s.campLife?.favors;
  const arc = s.campLife?.arc;
  if (!favorites || (arc && !['complete', 'released'].includes(arc.stage))) return;
  const event = favorites.return ?? favorites.table ?? favorites.hearth;
  if (!event || s.gameTime - event.when > 14) return;
  const helper = s.pawns.find((p) => p.id === event.actor);
  const guest = s.pawns.find((p) => p.id === event.recipients[0]);
  if (helper && guest)
    return { helper, guest, rest: event.restTransfer, returned: event === favorites.return };
}

export function hasCampCard(s: GameState) {
  const a = s.campLife?.arc;
  return (
    s.firstLight?.riverWatch?.reunion === 'met' ||
    !!recentFavor(s) ||
    (!!a &&
      a.stage !== 'released' &&
      (!a.hidden || a.stage === 'decide') &&
      (a.stage !== 'complete' || s.gameTime - (a.completed ?? 0) < 12))
  );
}

function Speaker({ p, title, quote }: { p: Pawn; title: string; quote: string }) {
  return (
    <header className="rp-speaker">
      <span className="rp-medallion">
        <CharacterPortraitSVG pawn={p} size={48} />
      </span>
      <div>
        <p>
          {p.name} · {title}{' '}
        </p>
        <h3>{quote}</h3>
      </div>
    </header>
  );
}

type Props = {
  state: GameState;
  change: () => void;
  message: (msg: string, success: boolean) => void;
  onMap: () => void;
  onStory?: (id: string) => void;
};
export function CampDecisions({ state: s, change, message, onMap, onStory }: Props) {
  const byId = (id?: string) => s.pawns.find((p) => p.id === id);
  const w = s.firstLight?.riverWatch;
  const seeker = byId(w?.seekerId),
    medic = byId(w?.friendId);
  if (w?.reunion === 'met' && seeker && medic) {
    const answer = (rounds: boolean) => {
      if (!answerReunion(s, rounds)) message('Wait until both are safe, awake and at camp.', false);
      change();
    };
    return (
      <section className="rp-card camp-story" data-testid="river-reunion">
        <Speaker
          p={seeker}
          title="Reunited"
          quote={'“I finally found ' + medic.name + '. Could we work together?”'}
        />
        <p className="camp-note">
          Both would prioritize care. {medic.name} can coach {seeker.name} nearby.
        </p>
        <div className="rp-actions">
          <button className="rp-primary" onClick={() => answer(true)}>
            Pair on medical rounds
          </button>
          <button className="rp-secondary" onClick={() => answer(false)}>
            Give them space
          </button>
        </div>
      </section>
    );
  }
  const favor = recentFavor(s);
  if (favor) {
    const { helper, guest, rest, returned } = favor;
    return (
      <section className="rp-card camp-story" aria-label="A favor at supper">
        <div className="camp-line">
          <div className="rp-speaker">
            <span className="rp-medallion">
              <CharacterPortraitSVG pawn={helper} size={48} />
            </span>
            <div>
              <strong>
                {helper.name} {returned ? 'returned the favor' : 'washed up for ' + guest.name}.
              </strong>
              <p>
                {guest.name} gained {rest} rest · {helper.name} spent {rest}
              </p>
            </div>
          </div>
          <button className="rp-secondary" onClick={() => onStory?.(guest.id)}>
            Life Story
          </button>
        </div>
      </section>
    );
  }
  const life = s.campLife,
    a = life?.arc;
  if (!a || !life) return null;
  const cook = byId(a.cook),
    patient = byId(a.patient),
    guard = byId(a.guard);
  if (!cook || !patient || !guard) return null;
  const owner = byId(a.owner) ?? patient;
  const serve = (option: Serving) => {
    if (!chooseServing(s, option)) message('Check the crew and food supply first.', false);
    change();
  };
  const respond = (option: Parameters<typeof answerPromise>[1]) => {
    const error = answerPromise(s, option);
    if (error) message(error, false);
    else if (option === 'later') message('Promise saved. Reopen it in Plans.', true);
    change();
  };
  function toggle() {
    if (!a || !life) return;
    a.hidden = !a.hidden;
    life.serial++;
    change();
  }
  const wall = brokenWall(s, a);
  const table = a.choice === 'give' && !getColonyIndex(s).structureCounts.table;
  const watch = a.choice === 'watch';
  const quote = a.successor
    ? '“I heard the promise. Let me finish it.”'
    : table
      ? '“I’d like to build a kitchen table for ' + cook.name + '.”'
      : watch
        ? '“That meal kept me going on watch. Let me scout ahead.”'
        : a.choice === 'split'
          ? '“We can cover the kitchen so ' + cook.name + ' can rest.”'
          : '“We have a table. I can take a shift for ' + cook.name + '.”';
  const done = a.stage === 'complete';
  const status =
    a.stage === 'cooking'
      ? cook.name + ' is cooking · 2 raw food'
      : a.stage === 'deliver'
        ? cook.name + ' is bringing the meal'
        : a.stage === 'recover'
          ? watch
            ? guard.name + ' is on watch'
            : patient.name + ' is recovering · ' + Math.ceil(patient.hp) + ' HP'
          : a.work === 'wall'
            ? done
              ? 'The wall is secure'
              : 'Repairing the wall'
            : a.work === 'table'
              ? done
                ? 'The kitchen table is ready'
                : 'Building the kitchen table'
              : a.work === 'scout'
                ? done
                  ? 'The expedition is underway'
                  : 'Send ' + guard.name + ' on the next trip'
                : done
                  ? cook.name + ' got a break'
                  : 'Kitchen relief · ' + (a.relieved?.length ?? 0) + ' of ' + (a.work === 'shift' ? 2 : 1);
  return (
    <section className="rp-card camp-story" aria-label="The Last Meal" data-testid={'camp-' + a.stage}>
      {a.hidden ? (
        <div className="camp-line">
          <span>
            {a.stage === 'decide'
              ? 'One meal left · ' + Math.max(0, Math.ceil(32 - s.gameTime + a.started)) + 's'
              : owner.name + ' · A promise'}
          </span>
          <button className="rp-secondary" onClick={toggle}>
            Review
          </button>
        </div>
      ) : a.stage === 'decide' ? (
        <>
          <Speaker
            p={cook}
            title="The Last Meal"
            quote={'“' + patient.name + ' is hurt and ' + guard.name + ' has first watch. Who eats?”'}
          />
          <p className="camp-note">1 meal left · Shared portions give half the nutrition.</p>
          <div className="camp-choices">
            <button onClick={() => serve('give')}>Feed {patient.name}</button>
            <button onClick={() => serve('split')}>Share it</button>
            <button onClick={() => serve('watch')}>Feed {guard.name}</button>
          </div>
          <button className="rp-subtle" onClick={toggle}>
            Decide later · hold for {Math.max(0, Math.ceil(32 - s.gameTime + a.started))}s
          </button>
        </>
      ) : a.stage === 'promise' ? (
        <>
          <Speaker p={owner} title="A promise" quote={quote} />
          <p className="camp-note">
            {table
              ? STRUCTURES.table.cost.wood +
                ' wood · ' +
                (a.site ? 'Tile ' + a.site.x + ', ' + a.site.y : 'Needs a clear site') +
                (wall
                  ? ' · Wall at ' + Math.round((wall.structure!.hp / wall.structure!.maxHp) * 100) + '%'
                  : '')
              : watch
                ? 'Next expedition with ' + guard.name + ' · 20% shorter outbound trip. No guaranteed finds.'
                : '8 rest per helper · ' +
                  cook.name +
                  ' gets up to ' +
                  (a.choice === 'split' ? 16 : 8) +
                  ' rest.'}
          </p>
          <div className="rp-actions">
            <button className="rp-primary" onClick={() => respond('approve')}>
              {table ? 'Approve table' : watch ? 'Accept offer' : 'Approve cover'}
            </button>
            {table && wall && (
              <button className="rp-secondary" onClick={() => respond('defend')}>
                Repair wall first
              </button>
            )}
            <button className="rp-link" onClick={() => respond('later')}>
              Later
            </button>
            <button className="rp-subtle" onClick={() => respond('release')}>
              Decline
            </button>
          </div>
        </>
      ) : (
        <div className="camp-line">
          <div>
            <strong>{done ? 'A promise kept' : 'The Last Meal'}</strong>
            <p>{status}</p>
          </div>
          {done ? (
            <button
              className="rp-secondary"
              onClick={() => {
                a.completed = s.gameTime - 12;
                change();
              }}
            >
              Done
            </button>
          ) : (
            a.work === 'scout' && (
              <>
                <button className="rp-secondary" onClick={onMap}>
                  Open map
                </button>
                <button
                  className="rp-subtle"
                  onClick={() => {
                    toggle();
                    message('Reopen the expedition offer in Plans.', true);
                  }}
                >
                  Later
                </button>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}
