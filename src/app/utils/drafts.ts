import type { VoteType } from '../types/governance';

export interface ProposalDraft {
  id: string;
  title: string;
  body: string;
  choices: string[];
  voteType: VoteType;
  useDefaultTiming: boolean;
  startTime: string;
  endTime: string;
  pinToIPFS: boolean;
  savedAt: number;
}

// Drafts live in this browser only, keyed by wallet address.
const key = (address: string) => `alana-gov-drafts:${address.toLowerCase()}`;
const legacyKey = (address: string) => `alana-gov-draft:${address.toLowerCase()}`;

function write(address: string, drafts: ProposalDraft[]) {
  localStorage.setItem(key(address), JSON.stringify(drafts));
  window.dispatchEvent(new Event('alana-drafts-changed'));
}

export function newDraftId(): string {
  return `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Lists saved drafts, newest first. Also migrates the earlier single-draft format. */
export function listDrafts(address: string): ProposalDraft[] {
  try {
    const legacy = localStorage.getItem(legacyKey(address));
    if (legacy) {
      const old = JSON.parse(legacy) as Omit<ProposalDraft, 'id'>;
      const migrated = [{ ...old, id: newDraftId() }];
      const existing = JSON.parse(localStorage.getItem(key(address)) ?? '[]') as ProposalDraft[];
      write(address, [...migrated, ...existing]);
      localStorage.removeItem(legacyKey(address));
    }
    const raw = localStorage.getItem(key(address));
    const drafts = raw ? (JSON.parse(raw) as ProposalDraft[]) : [];
    return drafts.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function getDraft(address: string, id: string): ProposalDraft | null {
  return listDrafts(address).find((d) => d.id === id) ?? null;
}

/** Inserts or updates a draft. Throws if browser storage is unavailable or full. */
export function saveDraft(address: string, draft: ProposalDraft) {
  const others = listDrafts(address).filter((d) => d.id !== draft.id);
  write(address, [draft, ...others]);
}

/** Removes a draft. Never throws: cleaning up a draft must not break whatever the user was doing. */
export function deleteDraft(address: string, id: string) {
  try {
    write(address, listDrafts(address).filter((d) => d.id !== id));
  } catch {
    // Storage unavailable or full; the draft simply stays until it can be removed.
  }
}
