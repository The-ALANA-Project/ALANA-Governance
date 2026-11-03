export type VoteType = 'single-choice' | 'approval' | 'weighted';
export type ProposalStatus = 'pending' | 'active' | 'closed';

export interface Proposal {
  id: string;
  title: string;
  body: string;
  ipfsHash?: string;
  author: string;
  choices: string[];
  voteType: VoteType;
  start: number; // Unix ms
  end: number;   // Unix ms
  quorum: number;
  createdAt: number;
  isSnapshot?: boolean;
  snapshotId?: string;
}

export interface Vote {
  proposalId: string;
  voter: string;
  choice: number | number[] | Record<number, number>;
  votingPower: number;
  signature?: string;
  timestamp: number;
}

export interface GovernanceAuthorization {
  actor: string;
  timestamp: number;
  signature: string;
}

export interface LeaderboardEntry {
  address: string;
  proposalsVoted: number;
  participationRate: number;
  votingPowerCast: number;
  firstVote: number;
  lastVote: number;
}

export interface GovernanceLeaderboard {
  voters: LeaderboardEntry[];
  totalProposals: number;
  totalVotes: number;
  generatedAt: number;
}

export interface GovernanceSettings {
  votingDelayHours: number;
  votingPeriodDays: number;
  quorum: number;
  defaultVoteType: VoteType;
  guardianWeight: number;
  specialistWeight: number;
  apprenticeWeight: number;
  alanaTokenEnabled: boolean;
  alanaTokenAddress: string;
  alanaTokenWeight: number;
}

export interface ProposalResult {
  proposal: Proposal;
  status: ProposalStatus;
  votes: Vote[];
  scores: number[];
  scoresTotal: number;
  quorumReached: boolean;
}

export function getProposalStatus(proposal: Proposal): ProposalStatus {
  const now = Date.now();
  if (proposal.start > now) return 'pending';
  if (proposal.end < now) return 'closed';
  return 'active';
}

export function computeScores(votes: Vote[], choices: string[], voteType: VoteType): number[] {
  const scores = new Array(choices.length).fill(0);
  for (const vote of votes) {
    if (voteType === 'single-choice') {
      const idx = vote.choice as number;
      if (idx >= 0 && idx < choices.length) scores[idx] += vote.votingPower;
    } else if (voteType === 'approval') {
      const idxs = vote.choice as number[];
      for (const idx of idxs) {
        if (idx >= 0 && idx < choices.length) scores[idx] += vote.votingPower;
      }
    } else if (voteType === 'weighted') {
      const weights = vote.choice as Record<number, number>;
      const total = Object.values(weights).reduce((s, v) => s + v, 0);
      if (total > 0) {
        for (const [k, w] of Object.entries(weights)) {
          const idx = Number(k);
          if (idx >= 0 && idx < choices.length) scores[idx] += vote.votingPower * (w / total);
        }
      }
    }
  }
  return scores;
}
