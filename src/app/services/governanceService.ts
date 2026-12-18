import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import {
  Proposal,
  Vote,
  GovernanceSettings,
  ProposalResult,
  GovernanceAuthorization,
  GovernanceLeaderboard,
} from '../types/governance';

const BASE = `https://${projectId}.supabase.co/functions/v1/alana-governance`;

const headers = () => ({
  Authorization: `Bearer ${publicAnonKey}`,
  'Content-Type': 'application/json',
});

export async function getProposals(): Promise<Proposal[]> {
  const res = await fetch(`${BASE}/proposals`, { headers: headers() });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Failed to fetch proposals');
  if (!Array.isArray(data)) throw new Error('Governance API returned an invalid proposal list');
  return data;
}

export async function getProposalResult(id: string): Promise<ProposalResult> {
  const res = await fetch(`${BASE}/proposals/${encodeURIComponent(id)}`, { headers: headers() });
  if (!res.ok) throw new Error('Failed to fetch proposal');
  return res.json();
}

export async function createProposal(
  proposal: Omit<Proposal, 'id' | 'createdAt'>,
  authorization: GovernanceAuthorization,
): Promise<Proposal> {
  const res = await fetch(`${BASE}/proposals`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ payload: proposal, authorization }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to create proposal');
  return data;
}

export async function updateProposal(
  id: string,
  payload: Record<string, unknown>,
  authorization: GovernanceAuthorization,
): Promise<Proposal> {
  const res = await fetch(`${BASE}/proposals/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ payload, authorization }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update proposal');
  return data;
}

export async function deleteProposal(id: string, authorization: GovernanceAuthorization): Promise<void> {
  const res = await fetch(`${BASE}/proposals/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(),
    body: JSON.stringify({ payload: { id }, authorization }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to delete proposal');
}

export const IPFS_GATEWAY = 'https://pink-quick-lizard-297.mypinata.cloud/ipfs/';

export async function uploadImage(
  payload: { filename: string; mimeType: string; size: number; sha256: string },
  data: string,
  authorization: GovernanceAuthorization,
): Promise<string> {
  const res = await fetch(`${BASE}/ipfs/upload`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ payload, data, authorization }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Failed to upload image');
  return `${IPFS_GATEWAY}${body.ipfsHash}`;
}

export async function castVote(vote: Omit<Vote, 'votingPower'>): Promise<Vote> {
  const res = await fetch(`${BASE}/proposals/${encodeURIComponent(vote.proposalId)}/votes`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(vote),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any).error || 'Failed to cast vote');
  return data;
}

export async function getSettings(): Promise<GovernanceSettings> {
  const res = await fetch(`${BASE}/settings`, { headers: headers() });
  if (!res.ok) throw new Error('Failed to fetch settings');
  return res.json();
}

export async function updateSettings(
  settings: GovernanceSettings,
  authorization: GovernanceAuthorization,
): Promise<GovernanceSettings> {
  const res = await fetch(`${BASE}/settings`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ payload: settings, authorization }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update settings');
  return data;
}

export async function pinContent(content: object, authorization: GovernanceAuthorization): Promise<string> {
  const res = await fetch(`${BASE}/ipfs/pin`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ payload: content, authorization }),
  });
  if (!res.ok) throw new Error('Failed to pin to IPFS');
  const data = await res.json();
  return data.ipfsHash as string;
}

export async function importFromSnapshot(
  authorization: GovernanceAuthorization,
): Promise<{ imported: number; skipped: number }> {
  const res = await fetch(`${BASE}/import-snapshot`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ payload: {}, authorization }),
  });
  if (!res.ok) throw new Error('Failed to import from Snapshot');
  return res.json();
}

export async function getLeaderboard(): Promise<GovernanceLeaderboard> {
  const res = await fetch(`${BASE}/leaderboard`, { headers: headers() });
  if (res.status === 404) return getLeaderboardFromProposals();
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Failed to fetch voting leaderboard');
  if (!data || !Array.isArray(data.voters)) throw new Error('Governance API returned an invalid leaderboard');
  return data;
}

async function getLeaderboardFromProposals(): Promise<GovernanceLeaderboard> {
  const now = Date.now();
  const proposals = (await getProposals()).filter((proposal) => proposal.start <= now);
  const results = await Promise.all(proposals.map((proposal) => getProposalResult(proposal.id)));
  const voterMap = new Map<string, {
    proposalIds: Set<string>;
    votingPowerCast: number;
    firstVote: number;
    lastVote: number;
  }>();
  let totalVotes = 0;

  for (const result of results) {
    for (const vote of result.votes) {
      if (!vote.voter || !Number.isFinite(vote.timestamp)) continue;
      totalVotes++;
      const address = vote.voter.toLowerCase();
      const voter = voterMap.get(address) ?? {
        proposalIds: new Set<string>(),
        votingPowerCast: 0,
        firstVote: vote.timestamp,
        lastVote: vote.timestamp,
      };
      voter.proposalIds.add(result.proposal.id);
      voter.votingPowerCast += Number(vote.votingPower) || 0;
      voter.firstVote = Math.min(voter.firstVote, vote.timestamp);
      voter.lastVote = Math.max(voter.lastVote, vote.timestamp);
      voterMap.set(address, voter);
    }
  }

  const voters = Array.from(voterMap.entries())
    .map(([address, voter]) => ({
      address,
      proposalsVoted: voter.proposalIds.size,
      participationRate: proposals.length > 0 ? (voter.proposalIds.size / proposals.length) * 100 : 0,
      votingPowerCast: voter.votingPowerCast,
      firstVote: voter.firstVote,
      lastVote: voter.lastVote,
    }))
    .sort((a, b) =>
      b.proposalsVoted - a.proposalsVoted ||
      b.votingPowerCast - a.votingPowerCast ||
      b.lastVote - a.lastVote
    );

  return {
    voters,
    totalProposals: proposals.length,
    totalVotes,
    generatedAt: now,
  };
}
