import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSupabaseConfigured, requireUserId, supabase } from '../lib/supabase';
import type { TennisRecordProposal, TennisSession } from './types';

const CACHE_KEY = 'moon.tennis.sessions.v1';

async function readCache(): Promise<TennisSession[]> {
  const value = await AsyncStorage.getItem(CACHE_KEY);
  return value ? JSON.parse(value) : [];
}

async function writeCache(sessions: TennisSession[]): Promise<void> {
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(sessions));
}

export const tennisRepository = {
  async load(): Promise<TennisSession[]> {
    if (!isSupabaseConfigured || !supabase) return readCache();
    try {
      const userId = await requireUserId();
      const { data, error } = await supabase
        .from('tennis_sessions')
        .select('id, session_date, duration_minutes, created_at')
        .eq('user_id', userId)
        .order('session_date', { ascending: true });
      if (error) throw error;
      const sessions = (data ?? []) as TennisSession[];
      await writeCache(sessions);
      return sessions;
    } catch {
      return readCache();
    }
  },

  async create(proposal: TennisRecordProposal): Promise<TennisSession> {
    let session: TennisSession;
    if (isSupabaseConfigured && supabase) {
      const userId = await requireUserId();
      const { data, error } = await supabase
        .from('tennis_sessions')
        .insert({ user_id: userId, session_date: proposal.date, duration_minutes: proposal.duration_minutes })
        .select('id, session_date, duration_minutes, created_at')
        .single();
      if (error) throw error;
      session = data as TennisSession;
    } else {
      session = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        session_date: proposal.date,
        duration_minutes: proposal.duration_minutes,
        created_at: new Date().toISOString(),
      };
    }
    const cached = await readCache();
    await writeCache([...cached.filter((item) => item.id !== session.id), session]);
    return session;
  },
};

