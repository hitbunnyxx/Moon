import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyFinanceAction } from './actions';
import type { FinanceAction, MonthlyFinanceState } from './types';

const STORAGE_KEY = 'moon.finance.months.v1';

async function readAll(): Promise<MonthlyFinanceState[]> {
  const value = await AsyncStorage.getItem(STORAGE_KEY);
  return value ? JSON.parse(value) as MonthlyFinanceState[] : [];
}

export const financeRepository = {
  loadAll: readAll,
  async execute(action: FinanceAction): Promise<MonthlyFinanceState> {
    const states = await readAll();
    const current = states.find((state) => state.month === action.month);
    const next = applyFinanceAction(current, action);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([...states.filter((state) => state.month !== action.month), next]));
    return next;
  },
};
