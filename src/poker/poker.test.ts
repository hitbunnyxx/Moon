import assert from 'node:assert/strict';
import test from 'node:test';
import { importPokerEntriesOnce, type PokerImportRepository } from './actions';
import type { PokerEntry, PokerEntryProposal } from './types';

// Synthetic fixtures only; never import personal session data into tests.
const proposals: PokerEntryProposal[] = [
  { entry_type: 'session', session_date: '2000-01-01', venue: 'Example venue', amount_cents: 100, migration_key: 'test-session' },
  { entry_type: 'legacy_adjustment', session_date: null, venue: null, amount_cents: -50, migration_key: 'test-adjustment' },
];

test('poker import skips exact migration keys and does not overwrite conflicts', async () => {
  const existing: PokerEntry = { id: '1', ...proposals[0], created_at: '' };
  let creates = 0;
  const repository: PokerImportRepository = {
    async loadCurrentUserStrict() { return [existing]; },
    async create(proposal) { creates += 1; return { id: String(creates + 1), ...proposal, created_at: '' }; },
  };
  const summary = await importPokerEntriesOnce([
    ...proposals,
    { ...proposals[0], amount_cents: 200 },
  ], repository);
  assert.equal(summary.added.length, 1);
  assert.equal(summary.skipped.length, 1);
  assert.equal(summary.conflicts.length, 1);
  assert.equal(summary.totalImportedCents, -50);
  assert.equal(creates, 1);
  assert.equal(existing.amount_cents, 100);
});
