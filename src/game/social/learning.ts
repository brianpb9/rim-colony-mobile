import { simulationRandom } from '../simulation';
import { SECONDS_PER_DAY } from '../constants';
import { isAtCamp } from '../character/journey';
import type { GameState, Pawn, SkillKey } from '../types';

// Repeating a routine teaches the basics. Above level 12, only distinct
// completed challenges qualify. A lesson budget is shared by all skills.
export function learnFromWork(s: GameState, pawn: Pawn, skill: SkillKey, chance: number, challenge?: string, instructor?: Pawn) {
  const level = pawn.skills[skill];
  if (pawn.faction !== 'colony' || pawn.dead || pawn.downed || !isAtCamp(pawn) || level >= 18) return;
  const practice = pawn.practice ??= {skills:{}, mentorUntil:{}};
  const record = practice.skills[skill] ??= {day:s.day, attempts:0};
  if (record.day !== s.day) {
    record.day = s.day;
    record.attempts = 0;
  }
  if (record.lastGain != null && s.gameTime - record.lastGain < SECONDS_PER_DAY) return;
  if (level >= 12 && (!challenge || record.milestones?.includes(challenge))) return;
  const repetitions = record.attempts++;
  const passion = pawn.passions?.[skill] ?? 0;
  const river = s.firstLight?.riverWatch;
  const tutor = skill==='medical' && river?.seekerId===pawn.id && river.reunion==='paired' ? river.friendId : undefined;
  const preferred = tutor ?? pawn.origin?.mentorId ?? pawn.mentorId;
  const mentors = s.pawns.filter(other => (!instructor || instructor===other) && other.id !== pawn.id && other.faction === 'colony' &&
    !other.dead && !other.downed && !other.drafted && isAtCamp(other) && other.job.type !== 'sleep' &&
    !other.mentalBreakType && other.skills[skill] >= (tutor === other.id ? 9 : 10) && other.skills[skill] > level &&
    (practice.mentorUntil[other.id] ?? 0) <= s.gameTime &&
    Math.hypot(other.x - pawn.x, other.y - pawn.y) <= 4.5);
  const mentor = mentors.find(p => p.id === preferred) ??
    mentors.sort((a,b) => b.skills[skill] - a.skills[skill] || a.id.localeCompare(b.id))[0];
  const ease = (passion === 2 ? 2.1 : passion === 1 ? 1.45 : .75) * (mentor ? 1.6 : 1);
  const odds = chance * ease / ((1 + repetitions * .32) * (1 + Math.max(0, level - 7) * .16));
  if (simulationRandom() >= Math.min(.85, odds)) return;

  pawn.skills[skill]++;
  record.lastGain = s.gameTime;
  if (challenge && level >= 12) (record.milestones ??= []).push(challenge);
  if (mentor) {
    for (const [id, until] of Object.entries(practice.mentorUntil)) {
      if (until <= s.gameTime) delete practice.mentorUntil[id];
    }
    practice.mentorUntil[mentor.id] = s.gameTime + SECONDS_PER_DAY;
  }
  return {mentor};
}
