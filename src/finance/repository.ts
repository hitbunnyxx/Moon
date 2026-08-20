import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyFinanceAction, applyFinanceActions } from './actions';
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
  async executeMany(actions: FinanceAction[]): Promise<MonthlyFinanceState> {
    if (actions.length === 0) throw new Error('没有可执行的财务更新。');
    const month = actions[0].month;
    const states = await readAll();
    const next = applyFinanceActions(states.find((state) => state.month === month), actions);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([...states.filter((state) => state.month !== month), next]));
    return next;
  },
};
