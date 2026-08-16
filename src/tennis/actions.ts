import { isValidDateString, toLocalDateString } from './date';
import type { TennisRecordProposal, TennisSession } from './types';

export type TennisRepository = {
  create(proposal: TennisRecordProposal): Promise<TennisSession>;
};

export function validateTennisProposal(proposal: TennisRecordProposal, now = new Date()): string | null {
  if (proposal.activity !== 'tennis') return '活动类型不是网球。';
  if (!isValidDateString(proposal.date)) return '日期无效。';
  if (proposal.date > toLocalDateString(now)) return '不能记录未来的网球活动。';
  if (!Number.isInteger(proposal.duration_minutes) || proposal.duration_minutes <= 0 || proposal.duration_minutes > 1440) {
    return '时长必须是 1 到 1440 分钟。';
  }
  return null;
}

export async function recordTennisSession(
  proposal: TennisRecordProposal,
  repository: TennisRepository,
  now = new Date(),
): Promise<{ ok: true; session: TennisSession } | { ok: false; message: string }> {
  const error = validateTennisProposal(proposal, now);
  if (error) return { ok: false, message: `${error}暂时没有写入。` };
  return { ok: true, session: await repository.create(proposal) };
}

export function aggregateMinutesByDate(sessions: TennisSession[]): Record<string, number> {
  return sessions.reduce<Record<string, number>>((totals, session) => {
    totals[session.session_date] = (totals[session.session_date] ?? 0) + session.duration_minutes;
    return totals;
  }, {});
}

export function heatLevelForMinutes(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0;
  if (minutes <= 60) return 1;
  if (minutes <= 120) return 2;
  if (minutes < 180) return 3;
  return 4;
}

