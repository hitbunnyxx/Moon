export type PokerEntryType = 'session' | 'legacy_adjustment';

export type PokerEntry = {
  id: string;
  entry_type: PokerEntryType;
  session_date: string | null;
  venue: string | null;
  amount_cents: number;
  migration_key: string | null;
  created_at: string;
};

export type PokerEntryProposal = Omit<PokerEntry, 'id' | 'created_at'>;
