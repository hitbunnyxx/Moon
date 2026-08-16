import { toLocalDateString } from './date';
import type { TennisRecordProposal } from './types';

export type TennisParseResult =
  | { ok: true; proposal: TennisRecordProposal }
  | { ok: false; missing: ('activity' | 'date' | 'duration')[]; message: string };

const CHINESE_NUMBERS: Record<string, number> = {
  半: 0.5,
  一: 1,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

function parseNumber(value: string): number | null {
  if (value in CHINESE_NUMBERS) return CHINESE_NUMBERS[value];
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseDuration(text: string): number | null {
  const hours = /([0-9]+(?:\.[0-9]+)?|半|一|两|二|三|四|五|六|七|八|九|十)\s*(?:个)?小时/.exec(text);
  const minutes = /([0-9]+|一|两|二|三|四|五|六|七|八|九|十)\s*分钟/.exec(text);
  if (!hours && !minutes) return null;
  const hourValue = hours ? parseNumber(hours[1]) : 0;
  const minuteValue = minutes ? parseNumber(minutes[1]) : 0;
  if (hourValue === null || minuteValue === null) return null;
  return Math.round(hourValue * 60 + minuteValue);
}

function parseDate(text: string, now: Date): string | null {
  if (/(今天|今日|today)/i.test(text)) return toLocalDateString(now);

  const iso = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  const chinese = /(20\d{2})年(\d{1,2})月(\d{1,2})日?/.exec(text);
  const match = iso ?? chinese;
  if (!match) return null;
  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
}

export function parseTennisMessage(text: string, now = new Date()): TennisParseResult {
  const normalized = text.trim();
  const hasActivity = /(网球|tennis)/i.test(normalized);
  const date = parseDate(normalized, now);
  const duration = parseDuration(normalized);
  const missing: ('activity' | 'date' | 'duration')[] = [];
  if (!hasActivity) missing.push('activity');
  if (!date) missing.push('date');
  if (duration === null) missing.push('duration');

  if (missing.length) {
    const details = [
      missing.includes('activity') ? '是不是网球' : null,
      missing.includes('date') ? '哪一天' : null,
      missing.includes('duration') ? '打了多久' : null,
    ].filter(Boolean).join('、');
    return { ok: false, missing, message: `我还需要确认${details}，暂时没有写入。` };
  }

  return { ok: true, proposal: { activity: 'tennis', date: date!, duration_minutes: duration! } };
}

