import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSupabaseConfigured, requireUserId, supabase } from '../lib/supabase';
import type { PokerEntry, PokerEntryProposal } from './types';

const CACHE_KEY = 'moon.poker.entries.v1';

async function writeCache(entries: PokerEntry[]): Promise<void> {
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(entries));
}

async function readCache(): Promise<PokerEntry[]> {
  const value = await AsyncStorage.getItem(CACHE_KEY);
  return value ? JSON.parse(value) : [];
}

export const pokerRepository = {
  async load(): Promise<PokerEntry[]> {
    if (!isSupabaseConfigured || !supabase) return readCache();
    try {
      return await this.loadCurrentUserStrict();
    } catch {
      return readCache();
    }
  },

  async loadCurrentUserStrict(): Promise<PokerEntry[]> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase 未配置，德扑迁移已停止。');
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from('poker_entries')
      .select('id, entry_type, session_date, venue, amount_cents, migration_key, created_at')
      .eq('user_id', userId)
      .order('session_date', { ascending: false, nullsFirst: false });
    if (error) throw error;
    const entries = (data ?? []) as PokerEntry[];
    await writeCache(entries);
    return entries;
  },

  async create(proposal: PokerEntryProposal): Promise<PokerEntry> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase 未配置，德扑迁移已停止。');
    const userId = await requireUserId();
    const { data, error } = await supabase
      .from('poker_entries')
      .insert({ user_id: userId, ...proposal })
      .select('id, entry_type, session_date, venue, amount_cents, migration_key, created_at')
      .single();
    if (error) throw error;
    const entry = data as PokerEntry;
    const cached = await readCache();
    await writeCache([...cached.filter((item) => item.id !== entry.id), entry]);
    return entry;
  },
};
