import { createAssetRepository } from './assets';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyFinanceAction, applyFinanceActions, createEmptyFinanceMonth } from './actions';
import { migrateFinanceV1, normalizeStoredFinanceMonth, type FinanceStoreV2 } from './migration';
import type { FinanceAction, MonthlyFinanceState } from './types';

const LEGACY_STORAGE_KEY = 'moon.finance.months.v1';
const STORAGE_KEY = 'moon.finance.v2';

function attachObligations(store: FinanceStoreV2): MonthlyFinanceState[] {
  return store.months.map((month) => ({ ...month, obligations: store.obligations }));
}

async function readStore(): Promise<FinanceStoreV2> {
  const current = await AsyncStorage.getItem(STORAGE_KEY);
  if (current) {
    const parsed = JSON.parse(current) as Partial<FinanceStoreV2>;
    if (parsed.version === 2 && Array.isArray(parsed.months) && Array.isArray(parsed.obligations)) {
      return { version: 2, obligations: parsed.obligations, months: parsed.months.map((month) => normalizeStoredFinanceMonth(month as MonthlyFinanceState)) };
    }
  }
  const legacy = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
  return migrateFinanceV1(legacy ? JSON.parse(legacy) : []);
}

async function writeResult(store: FinanceStoreV2, next: MonthlyFinanceState): Promise<void> {
  const { obligations, ...storedMonth } = next;
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
    version: 2,
    obligations,
    months: [...store.months.filter((state) => state.month !== next.month), storedMonth],
  } satisfies FinanceStoreV2));
}

function currentFor(store: FinanceStoreV2, month: string): MonthlyFinanceState {
  return attachObligations(store).find((state) => state.month === month)
    ?? { ...createEmptyFinanceMonth(month), obligations: store.obligations };
}

export const financeRepository = {
  ...createAssetRepository(AsyncStorage),
  async loadAll(): Promise<MonthlyFinanceState[]> {
    return attachObligations(await readStore());
  },
  async execute(action: FinanceAction): Promise<MonthlyFinanceState> {
    const store = await readStore();
    const next = applyFinanceAction(currentFor(store, action.month), action);
    await writeResult(store, next);
    return next;
  },
  async executeMany(actions: FinanceAction[]): Promise<MonthlyFinanceState> {
    if (actions.length === 0) throw new Error('没有可执行的财务更新。');
    const store = await readStore();
    const next = applyFinanceActions(currentFor(store, actions[0].month), actions);
    await writeResult(store, next);
    return next;
  },
};
