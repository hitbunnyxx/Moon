import type { AssetSnapshot, AssetSnapshotInput } from './types';

// Asset balances are separate from monthly income, reservations and fund plans.
export const ASSET_STORAGE_KEY = 'moon.finance.asset-snapshots.v1';

export function parseAssetSnapshotLink(url: string | null): AssetSnapshotInput | null {
  if (!url?.startsWith('exp+moon://finance-assets?')) return null;
  if (url.length > 16000) throw new Error('快照内容过长。');
  const match = /^exp\+moon:\/\/finance-assets\?payload=([^&]+)$/.exec(url);
  if (!match) throw new Error('快照链接无效。');
  return validateAssetSnapshot(JSON.parse(decodeURIComponent(match[1])));
}

export function validateAssetSnapshot(value: unknown): AssetSnapshotInput {
  if (!value || typeof value !== 'object') throw new Error('资产快照格式无效。');
  const input = value as AssetSnapshotInput;
  const date = typeof input.snapshot_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.snapshot_date)
    ? new Date(`${input.snapshot_date}T00:00:00Z`) : new Date(NaN);
  if (typeof input.id !== 'string' || !input.id.trim() || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.snapshot_date || input.currency !== 'CNY') {
    throw new Error('资产快照标识、日期或币种无效。');
  }
  if (!Array.isArray(input.funds) || input.funds.some((fund) => !fund || typeof fund.code !== 'string' || !/^\d{6}$/.test(fund.code)) || new Set(input.funds.map((fund) => fund.code)).size !== input.funds.length) {
    throw new Error('基金代码无效或重复。');
  }
  const amounts = [...input.funds.map((fund) => fund.amount_cents), input.bank_gold_cents, input.bank_card_balance_cents, input.other_balances_cents, input.fixed_term_deposit_cents];
  if (amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0) || !Number.isSafeInteger(amounts.reduce((sum, amount) => sum + amount, 0))) {
    throw new Error('资产金额必须是有效的非负整数分。');
  }
  if (input.bank_card_allocation_status !== 'mixed' || input.earmarked_amount_cents !== null) {
    throw new Error('银行卡专项资金尚未拆分，金额必须保持未知。');
  }
  return {
    id: input.id, snapshot_date: input.snapshot_date, currency: 'CNY',
    funds: input.funds.map(({ code, amount_cents }) => ({ code, amount_cents })).sort((a, b) => a.code.localeCompare(b.code)),
    bank_gold_cents: input.bank_gold_cents, bank_card_balance_cents: input.bank_card_balance_cents,
    other_balances_cents: input.other_balances_cents, fixed_term_deposit_cents: input.fixed_term_deposit_cents,
    bank_card_allocation_status: 'mixed', earmarked_amount_cents: null,
  };
}

function fingerprint(input: AssetSnapshotInput): string {
  const { id: _id, ...balances } = validateAssetSnapshot(input);
  return JSON.stringify(balances);
}

type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };

export function createAssetRepository(storage: Storage) {
  let pending: Promise<unknown> = Promise.resolve();
  async function loadAssetSnapshots(): Promise<AssetSnapshot[]> {
    const saved = await storage.getItem(ASSET_STORAGE_KEY);
    if (!saved) return [];
    const values: unknown = JSON.parse(saved);
    if (!Array.isArray(values)) throw new Error('已有资产记录无法读取，未覆盖原数据。');
    return values.map((value) => {
      const input = validateAssetSnapshot(value);
      if (typeof value.recorded_at !== 'string' || !Number.isFinite(Date.parse(value.recorded_at))) throw new Error('已有资产记录时间无效。');
      return { ...input, recorded_at: value.recorded_at };
    });
  }
  function importAssetSnapshot(value: unknown, now = new Date()): Promise<AssetSnapshot[]> {
    // Serialize read/check/write so concurrent imports cannot erase history.
    const operation = pending.then(async () => {
      const input = validateAssetSnapshot(value);
      const saved = await loadAssetSnapshots();
      const sameId = saved.find((snapshot) => snapshot.id === input.id);
      if (sameId && fingerprint(sameId) !== fingerprint(input)) throw new Error('快照标识已存在；更正请使用新的标识，以保留历史。');
      if (saved.some((snapshot) => fingerprint(snapshot) === fingerprint(input))) return saved;
      const next = [...saved, { ...input, recorded_at: now.toISOString() }];
      await storage.setItem(ASSET_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
    pending = operation.catch(() => undefined);
    return operation;
  }
  return { loadAssetSnapshots, importAssetSnapshot };
}
