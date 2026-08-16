import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateMinutesByDate, heatLevelForMinutes, validateTennisProposal } from './actions';
import { parseTennisMessage } from './parser';
import type { TennisSession } from './types';

const now = new Date(2026, 7, 16, 12);

test('parses today and Chinese hours into a fixed proposal', () => {
  assert.deepEqual(parseTennisMessage('今天打了两小时网球', now), {
    ok: true,
    proposal: { activity: 'tennis', date: '2026-08-16', duration_minutes: 120 },
  });
});

test('parses explicit ISO and Chinese dates', () => {
  assert.equal(parseTennisMessage('2026-08-10 打网球 90分钟', now).ok, true);
  assert.equal(parseTennisMessage('2026年8月9日打了1.5小时网球', now).ok, true);
});

test('does not guess when date or duration is missing', () => {
  const result = parseTennisMessage('今天打网球了', now);
  assert.equal(result.ok, false);
  if (!result.ok) assert.deepEqual(result.missing, ['duration']);
});

test('rejects invalid and future proposals before repository execution', () => {
  assert.match(validateTennisProposal({ activity: 'tennis', date: '2026-02-30', duration_minutes: 60 }, now) ?? '', /日期无效/);
  assert.match(validateTennisProposal({ activity: 'tennis', date: '2026-08-17', duration_minutes: 60 }, now) ?? '', /未来/);
  assert.match(validateTennisProposal({ activity: 'tennis', date: '2026-08-10', duration_minutes: 0 }, now) ?? '', /时长/);
});

test('aggregates same-day sessions before mapping heat intensity', () => {
  const sessions: TennisSession[] = [
    { id: '1', session_date: '2026-08-16', duration_minutes: 120, created_at: '' },
    { id: '2', session_date: '2026-08-16', duration_minutes: 60, created_at: '' },
  ];
  const totals = aggregateMinutesByDate(sessions);
  assert.equal(totals['2026-08-16'], 180);
  assert.equal(heatLevelForMinutes(totals['2026-08-16']), 4);
});

