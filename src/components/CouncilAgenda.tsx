import { useState } from 'react';
import { assessAppliance, answerCouncil } from '../game/ai/council';
import { STRUCTURES } from '../game/constants';
import type { GameState } from '../game/types';

export function CouncilAgenda({ state: s, save }: { state: GameState; save: () => void }) {
  const [error, warn] = useState(false);
  const idea = s.civicIdea;
  if (!idea || idea.stage === 'declined') return null;
  const label = STRUCTURES[idea.goal].name;
  if (idea.stage !== 'supported')
    return (
      <p className="rp-note">
        {label} · {idea.stage === 'built' ? 'Built' : 'Building'}
        {idea.paid ? ' · ' + idea.paid + ' steel paid' : ''}
      </p>
    );
  const q = assessAppliance(s, idea);
  function respond(action: 'review' | 'decline' | 'approve') {
    warn(!answerCouncil(s, idea!.id, action, q.site?.x, q.site?.y));
    save();
  }
  return (
    <section className="rounded-2xl border border-[#ffcb7555] p-3 space-y-2" data-testid="council-agenda">
      <h3>{label} · Idea supported</h3>
      <p className="rp-note">
        {q.leader?.name ?? 'Council'} · {q.steel} steel · Nothing spent
      </p>
      <p>
        Grid {q.grid.generated}/{q.grid.demand} W · Planned load {q.demand} W<br />
        Daylight {q.solar} W · Battery {q.grid.storedWh}/{q.grid.maxWh} Wh
      </p>
      {q.problems.length ? (
        <p className="rp-warn">{q.problems.join(' ')}</p>
      ) : (
        <p>
          {q.worker.name}
          {q.backup ? ' · Backup ' + q.backup.name : ''} · Tile {q.site?.x}, {q.site?.y}
        </p>
      )}
      <div className="rp-actions">
        {!q.problems.length && (
          <button className="rp-primary" onClick={() => respond('approve')}>
            Approve project
          </button>
        )}
        {q.lossCount >= 2 && (
          <button className="rp-secondary" onClick={() => respond('review')}>
            Review staffing
          </button>
        )}
        <button className="rp-subtle" onClick={() => respond('decline')}>
          Drop idea
        </button>
      </div>
      {error && <p role="status">Conditions changed. Check the plan again.</p>}
    </section>
  );
}
