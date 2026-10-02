import type { PokerEntry, PokerEntryProposal } from './types';

export type PokerImportRepository = {
  loadCurrentUserStrict(): Promise<PokerEntry[]>;
  create(proposal: PokerEntryProposal): Promise<PokerEntry>;
};

export type PokerImportSummary = {
  added: PokerEntry[];
  skipped: PokerEntryProposal[];
  conflicts: PokerEntryProposal[];
  totalImportedCents: number;
};

export async function importPokerEntriesOnce(
  proposals: PokerEntryProposal[],
  repository: PokerImportRepository,
): Promise<PokerImportSummary> {
  const existing = await repository.loadCurrentUserStrict();
  const byKey = new Map(existing.filter((entry) => entry.migration_key).map((entry) => [entry.migration_key!, entry]));
  const summary: PokerImportSummary = { added: [], skipped: [], conflicts: [], totalImportedCents: 0 };

  for (const proposal of proposals) {
    if (!proposal.migration_key || !Number.isInteger(proposal.amount_cents)) throw new Error('德扑迁移数据无效。');
    const match = byKey.get(proposal.migration_key);
    if (match) {
      const isExact = match.entry_type === proposal.entry_type
        && match.session_date === proposal.session_date
        && match.venue === proposal.venue
        && match.amount_cents === proposal.amount_cents;
      (isExact ? summary.skipped : summary.conflicts).push(proposal);
      continue;
    }
    const entry = await repository.create(proposal);
    summary.added.push(entry);
    summary.totalImportedCents += entry.amount_cents;
    byKey.set(proposal.migration_key, entry);
  }
  return summary;
}
