import type { FinanceObligation, MonthlyFinanceState } from './types';

export type StoredFinanceMonth = Omit<MonthlyFinanceState, 'obligations'>;
export type FinanceStoreV2 = { version: 2; obligations: FinanceObligation[]; months: StoredFinanceMonth[] };

export function normalizeStoredFinanceMonth(value: MonthlyFinanceState): StoredFinanceMonth {
  const { obligations: _ignored, ...month } = value;
  return { ...month, obligation_executions: Array.isArray(value.obligation_executions) ? value.obligation_executions : [] };
}

export function migrateFinanceV1(value: unknown): FinanceStoreV2 {
  if (!Array.isArray(value)) return { version: 2, obligations: [], months: [] };
  return { version: 2, obligations: [], months: value.map((month) => normalizeStoredFinanceMonth(month as MonthlyFinanceState)) };
}
