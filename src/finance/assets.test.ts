import assert from 'node:assert/strict';
import test from 'node:test';
import { ASSET_STORAGE_KEY, createAssetRepository, parseAssetSnapshotLink } from './assets';
import { deriveAssetView, deriveFinanceView } from './derive';
import { createEmptyFinanceMonth } from './actions';
import type { AssetSnapshotInput } from './types';

// Synthetic amounts only. Personal handoffs must not enter public source history.
const sample: AssetSnapshotInput = {
  id: 'test-snapshot', snapshot_date: '2026-09-01', currency: 'CNY',
  funds: [{ code: '000002', amount_cents: 200 }, { code: '000001', amount_cents: 100 }],
  bank_gold_cents: 300, bank_card_balance_cents: 400, other_balances_cents: 500, fixed_term_deposit_cents: 600,
  bank_card_allocation_status: 'mixed', earmarked_amount_cents: null,
};

function fixture(initial: string | null = null) {
  const data = new Map<string, string>();
  if (initial !== null) data.set(ASSET_STORAGE_KEY, initial);
  let writes = 0;
  const storage = {
    async getItem(key: string) { return data.get(key) ?? null; },
    async setItem(key: string, value: string) { data.set(key, value); writes++; },
  };
  return { storage, repo: createAssetRepository(storage), data, writes: () => writes };
}

test('private handoff links validate content and ignore unrelated app links', () => {
  const link = `exp+moon://finance-assets?payload=${encodeURIComponent(JSON.stringify(sample))}`;
  assert.equal(parseAssetSnapshotLink(link)?.bank_card_balance_cents, 400);
  assert.equal(parseAssetSnapshotLink(null), null);
  assert.equal(parseAssetSnapshotLink('exp+moon://expo-development-client/?url=http://localhost:8081'), null);
  assert.throws(() => parseAssetSnapshotLink('exp+moon://finance-assets?payload=%invalid'));
  assert.throws(() => parseAssetSnapshotLink(`${link}&extra=value`));
});

test('reloading and concurrent/reordered imports do not duplicate a same-day snapshot', async () => {
  const f = fixture();
  await Promise.all([f.repo.importAssetSnapshot(sample), f.repo.importAssetSnapshot({ ...sample, id: 'retry', funds: [...sample.funds].reverse() })]);
  const restarted = createAssetRepository(f.storage);
  assert.equal((await restarted.importAssetSnapshot(sample)).length, 1);
  assert.equal(f.writes(), 1);
});

test('corrections preserve history and stale imports cannot replace latest date', async () => {
  const f = fixture();
  await f.repo.importAssetSnapshot(sample, new Date('2026-09-01T01:00:00Z'));
  await f.repo.importAssetSnapshot({ ...sample, id: 'correction', bank_gold_cents: 900 }, new Date('2026-09-01T02:00:00Z'));
  await f.repo.importAssetSnapshot({ ...sample, id: 'older', snapshot_date: '2026-08-31' });
  const saved = await f.repo.loadAssetSnapshots();
  assert.equal(saved.length, 3);
  assert.equal(saved[0].bank_gold_cents, 300);
  assert.equal(deriveAssetView(saved)?.total_assets_cents, 2700);
  await assert.rejects(f.repo.importAssetSnapshot({ ...sample, bank_gold_cents: 999 }));
  assert.equal((await f.repo.loadAssetSnapshots()).length, 3);
});

test('mixed funds stay unknown and asset holdings never become monthly income or plans', async () => {
  const f = fixture();
  const monthly = createEmptyFinanceMonth('2026-09');
  const before = deriveFinanceView(monthly);
  const assets = deriveAssetView(await f.repo.importAssetSnapshot(sample));
  assert.equal(assets?.total_assets_cents, 2100);
  assert.equal(assets?.funds_total_cents, 300);
  assert.equal(assets?.earmarked_amount_cents, null);
  assert.equal(assets?.spendable_cash_cents, null);
  assert.equal(assets?.bank_card_allocation_status, 'mixed');
  assert.deepEqual(deriveFinanceView(monthly), before);
  assert.deepEqual([...f.data.keys()], [ASSET_STORAGE_KEY]);
  assert.equal(deriveAssetView([]), null);
});

test('invalid handoffs and corrupted storage fail without overwriting records', async () => {
  const f = fixture();
  for (const invalid of [null, { ...sample, bank_gold_cents: -1 }, { ...sample, earmarked_amount_cents: 0 }, { ...sample, snapshot_date: '2026-02-30' }, { ...sample, funds: [sample.funds[0], sample.funds[0]] }]) {
    await assert.rejects(f.repo.importAssetSnapshot(invalid));
  }
  assert.equal(f.writes(), 0);
  const corrupted = fixture('{broken');
  await assert.rejects(corrupted.repo.importAssetSnapshot(sample));
  assert.equal(corrupted.data.get(ASSET_STORAGE_KEY), '{broken');
  assert.equal(corrupted.writes(), 0);
});
