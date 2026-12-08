import { useEffect, useMemo, useState } from 'react';
import { Medal } from '@phosphor-icons/react';
import { format } from 'date-fns';
import { Footer } from '../components/Footer';
import { ErrorState } from '../components/ErrorState';
import { WalletIdentity } from '../components/WalletIdentity';
import { getLeaderboard } from '../services/governanceService';
import { resolveEnsNames } from '../services/ensService';
import { GovernanceLeaderboard } from '../types/governance';

function escapeCsv(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function VotingLeaderboardPage() {
  const [data, setData] = useState<GovernanceLeaderboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [ensNames, setEnsNames] = useState<Record<string, string>>({});

  const load = () => {
    setLoading(true);
    setError(null);
    getLeaderboard()
      .then(setData)
      .catch((cause) => {
        console.error('Failed to load leaderboard', cause);
        setError(cause instanceof Error ? cause.message : 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  useEffect(() => {
    if (!data?.voters.length) return;
    let cancelled = false;
    resolveEnsNames(data.voters.map((voter) => voter.address)).then((names) => {
      if (!cancelled) setEnsNames(names);
    });
    return () => {
      cancelled = true;
    };
  }, [data]);

  const voters = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return data?.voters ?? [];
    return (data?.voters ?? []).filter((voter) =>
      voter.address.toLowerCase().includes(normalizedQuery) ||
      ensNames[voter.address.toLowerCase()]?.toLowerCase().includes(normalizedQuery)
    );
  }, [data, ensNames, query]);

  function exportCsv() {
    if (!data?.voters.length) return;
    const rows = [
      ['rank', 'address', 'ens_name', 'proposals_voted', 'participation_rate', 'voting_power_cast', 'first_vote', 'last_vote'],
      ...data.voters.map((voter, index) => [
        index + 1,
        voter.address,
        ensNames[voter.address.toLowerCase()] ?? '',
        voter.proposalsVoted,
        voter.participationRate.toFixed(2),
        voter.votingPowerCast,
        new Date(voter.firstVote).toISOString(),
        new Date(voter.lastVote).toISOString(),
      ]),
    ];
    const csv = rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'alana-governance-voting-leaderboard.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const overallParticipation = data && data.voters.length > 0 && data.totalProposals > 0
    ? (data.totalVotes / (data.voters.length * data.totalProposals)) * 100
    : null;

  return (
    <>
      <div className="min-h-[calc(100vh-80px)] bg-background">
        <main className="px-8 md:px-16 max-w-6xl mx-auto py-12 md:py-16">
          <div className="mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-mono uppercase tracking-wide text-foreground/60 mb-3">Community participation</p>
              <h2>Voting Leaderboard</h2>
              <p className="mt-4 text-foreground/70">
                Participation across the ALANA Snapshot proposal history and current governance, ranked by the number of proposals voted on.
              </p>
              <button
                onClick={exportCsv}
                disabled={!data?.voters.length}
                className="mt-6 inline-flex items-center justify-center h-10 px-8 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-[#27EF8C] border border-[#27EF8C] text-[#262424] font-semibold hover:bg-foreground hover:border-foreground hover:text-background disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Download as CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-foreground rounded-[4px] mb-8">
            <div className="p-5 sm:border-r border-foreground">
              <p className="text-xs font-mono text-foreground/60">Participating wallets</p>
              <p className="text-2xl font-mono mt-2">{data?.voters.length ?? '—'}</p>
            </div>
            <div className="p-5 border-t sm:border-t-0 lg:border-r border-foreground">
              <p className="text-xs font-mono text-foreground/60">Eligible proposals</p>
              <p className="text-2xl font-mono mt-2">{data?.totalProposals ?? '—'}</p>
            </div>
            <div className="p-5 border-t sm:border-r lg:border-t-0 border-foreground">
              <p className="text-xs font-mono text-foreground/60">Votes recorded</p>
              <p className="text-2xl font-mono mt-2">{data?.totalVotes ?? '—'}</p>
            </div>
            <div className="p-5 border-t lg:border-t-0 border-foreground">
              <p className="text-xs font-mono text-foreground/60">Overall participation</p>
              <p className="text-2xl font-mono mt-2">
                {overallParticipation === null ? '—' : `${overallParticipation.toFixed(1)}%`}
              </p>
            </div>
          </div>

          <label className="block mb-5">
            <span className="sr-only">Search by wallet address</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search wallet address"
              className="w-full h-11 px-4 bg-background border border-foreground rounded-[4px] focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </label>

          {loading && (
            <div className="space-y-3" aria-label="Loading voting leaderboard">
              {[1, 2, 3, 4, 5].map((row) => (
                <div key={row} className="h-16 rounded-[4px] bg-muted animate-pulse" />
              ))}
            </div>
          )}

          {!loading && error && (
            <ErrorState
              title="Leaderboard Unavailable"
              description="We could not load voter participation right now. Please check your connection and try again."
              onRetry={load}
            />
          )}

          {!loading && !error && data?.voters.length === 0 && (
            <div className="border border-foreground rounded-[4px] p-10 text-center">
              <p className="font-mono text-sm">No votes have been recorded yet.</p>
              <p className="text-sm text-foreground/60 mt-2">The leaderboard will update after the first governance vote.</p>
            </div>
          )}

          {!loading && !error && data && data.voters.length > 0 && (
            <>
              <div className="border border-foreground rounded-[4px] overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-foreground text-left font-mono text-xs">
                      <th className="px-4 py-3 font-medium">Rank</th>
                      <th className="px-4 py-3 font-medium">Wallet</th>
                      <th className="px-4 py-3 font-medium text-right">Proposals</th>
                      <th className="px-4 py-3 font-medium min-w-44">Participation</th>
                      <th className="px-4 py-3 font-medium text-right">VP cast</th>
                      <th className="px-4 py-3 font-medium">First vote</th>
                      <th className="px-4 py-3 font-medium">Last vote</th>
                    </tr>
                  </thead>
                  <tbody>
                    {voters.map((voter) => {
                      const rank = data.voters.findIndex((entry) => entry.address === voter.address) + 1;
                      const ensName = ensNames[voter.address.toLowerCase()];
                      return (
                        <tr key={voter.address} className="border-b border-foreground last:border-b-0 hover:bg-accent/20">
                          <td className="px-4 py-4 font-mono">
                            <span className="inline-flex items-center gap-2">
                              {rank <= 3 && <Medal className="text-foreground" aria-hidden="true" />}
                              {rank}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <WalletIdentity
                              address={voter.address}
                              ensName={ensName}
                              className="max-w-52"
                            />
                          </td>
                          <td className="px-4 py-4 text-right font-mono">{voter.proposalsVoted}</td>
                          <td className="px-4 py-4">
                            <div className="flex items-center gap-3">
                              <div className="h-2 flex-1 bg-muted rounded-[4px] overflow-hidden">
                                <div className="h-full bg-accent" style={{ width: `${voter.participationRate}%` }} />
                              </div>
                              <span className="w-14 text-right font-mono text-xs">{voter.participationRate.toFixed(1)}%</span>
                            </div>
                          </td>
                          <td className="px-4 py-4 text-right font-mono">{Math.round(voter.votingPowerCast).toLocaleString()}</td>
                          <td className="px-4 py-4 whitespace-nowrap">{format(new Date(voter.firstVote), 'MMM d, yyyy')}</td>
                          <td className="px-4 py-4 whitespace-nowrap">{format(new Date(voter.lastVote), 'MMM d, yyyy')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {query && voters.length === 0 && (
                <p className="text-sm font-mono text-foreground/60 text-center py-8">No matching wallet address.</p>
              )}
              <p className="text-xs font-mono text-foreground/50 mt-4">
                Overall participation is recorded votes divided by all possible votes among participating wallets
                across proposals whose voting period has started. Last updated{' '}
                {format(new Date(data.generatedAt), 'MMM d, yyyy, HH:mm')}.
              </p>
            </>
          )}
        </main>
      </div>
      <Footer />
    </>
  );
}
