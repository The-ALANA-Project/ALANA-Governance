import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import { formatDistanceToNow, format } from 'date-fns';
import { useSignTypedData } from 'wagmi';
import { toast } from 'sonner';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useAuth } from '../contexts/AuthContext';
import { getProposalResult, castVote, getSettings, deleteProposal } from '../services/governanceService';
import { authorizeGovernanceAction } from '../services/governanceAuthorization';
import { useVotingPower } from '../services/votingPowerService';
import { resolveEnsNames } from '../services/ensService';
import { ProposalResult, GovernanceSettings, getProposalStatus } from '../types/governance';
import { Footer } from '../components/Footer';
import { ErrorState } from '../components/ErrorState';
import { WalletIdentity } from '../components/WalletIdentity';

const IPFS_GATEWAY = 'https://pink-quick-lizard-297.mypinata.cloud/ipfs/';

const VOTE_TYPE_LABELS: Record<string, string> = {
  'single-choice': 'Single Choice',
  'approval': 'Approval',
  'weighted': 'Weighted',
};

function VotingPowerDisplay({ total, isLoading }: { total: number; isLoading: boolean }) {
  if (isLoading) return <span className="font-mono text-xs text-foreground/50">loading…</span>;
  return (
    <span className="font-mono text-sm font-medium">
      {total} VP
    </span>
  );
}

function ResultBars({ scores, choices, scoresTotal }: { scores: number[]; choices: string[]; scoresTotal: number }) {
  return (
    <div className="space-y-3">
      {choices.map((choice, i) => {
        const pct = scoresTotal > 0 ? (scores[i] / scoresTotal) * 100 : 0;
        return (
          <div key={i}>
            <div className="flex justify-between text-xs font-mono mb-1">
              <span>{choice}</span>
              <span>{pct.toFixed(1)}% · {Math.round(scores[i])} VP</span>
            </div>
            <div className="h-2 bg-muted rounded-[1px] overflow-hidden">
              <div
                className="h-full bg-foreground transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ProposalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { address, isAuthenticated } = useAuth();

  const [result, setResult] = useState<ProposalResult | null>(null);
  const [settings, setSettings] = useState<GovernanceSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [bodyContent, setBodyContent] = useState<string>('');
  const [authorEns, setAuthorEns] = useState<string | null>(null);
  const [voterEnsNames, setVoterEnsNames] = useState<Record<string, string>>({});

  // Vote state
  const [selectedChoice, setSelectedChoice] = useState<number | number[] | Record<number, number> | null>(null);
  const [weightInputs, setWeightInputs] = useState<Record<number, string>>({});
  const [isVoting, setIsVoting] = useState(false);
  const [hasVoted, setHasVoted] = useState(false);
  const [myVote, setMyVote] = useState<any>(null);

  // Author actions (edit / delete before voting starts)
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const { signTypedDataAsync } = useSignTypedData();

  const weights = settings
    ? { guardianWeight: settings.guardianWeight, specialistWeight: settings.specialistWeight, apprenticeWeight: settings.apprenticeWeight }
    : undefined;

  const { breakdown, isLoading: vpLoading } = useVotingPower(address, weights);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    Promise.all([
      getProposalResult(decodeURIComponent(id)),
      getSettings(),
    ])
      .then(([r, s]) => {
        setResult(r);
        setSettings(s);

        // Fetch IPFS body if hash present
        if (r.proposal.ipfsHash) {
          fetch(`${IPFS_GATEWAY}${r.proposal.ipfsHash}`)
            .then((res) => res.json())
            .then((data) => setBodyContent(data.body ?? r.proposal.body))
            .catch(() => setBodyContent(r.proposal.body));
        } else {
          setBodyContent(r.proposal.body);
        }

        // Check if user has already voted
        if (address) {
          const found = r.votes.find((v) => v.voter.toLowerCase() === address.toLowerCase());
          if (found) {
            setHasVoted(true);
            setMyVote(found);
          }
        }
      })
      .catch((e) => {
        console.error('Failed to load proposal', e);
        setError(e?.message ?? 'error');
      })
      .finally(() => setLoading(false));
  }, [id, address, attempt]);

  useEffect(() => {
    const author = result?.proposal.author;
    if (!author) return;
    let cancelled = false;
    setAuthorEns(null);
    resolveEnsNames([author]).then((names) => {
      if (!cancelled) setAuthorEns(names[author.toLowerCase()] ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [result?.proposal.author]);

  useEffect(() => {
    const voters = result?.votes.slice(0, 20).map((vote) => vote.voter) ?? [];
    if (voters.length === 0) {
      setVoterEnsNames({});
      return;
    }
    let cancelled = false;
    resolveEnsNames(voters).then((names) => {
      if (!cancelled) setVoterEnsNames(names);
    });
    return () => {
      cancelled = true;
    };
  }, [result?.votes]);

  async function handleVote() {
    if (!result || !address || selectedChoice === null) return;
    const { proposal } = result;
    setIsVoting(true);
    try {
      const timestamp = Date.now();

      const signature = await signTypedDataAsync({
        account: address,
        domain: { name: 'ALANA Governance', version: '1', chainId: 10 },
        types: {
          Vote: [
            { name: 'proposalId', type: 'string' },
            { name: 'choice', type: 'string' },
            { name: 'voter', type: 'address' },
            { name: 'timestamp', type: 'uint256' },
          ],
        },
        primaryType: 'Vote',
        message: {
          proposalId: proposal.id,
          choice: JSON.stringify(selectedChoice),
          voter: address as `0x${string}`,
          timestamp: BigInt(timestamp),
        },
      });

      const vote = await castVote({
        proposalId: proposal.id,
        voter: address,
        choice: selectedChoice,
        signature,
        timestamp,
      });

      setHasVoted(true);
      setMyVote(vote);
      toast.success('Your vote has been recorded.');

      // Refresh result
      const updated = await getProposalResult(decodeURIComponent(id!));
      setResult(updated);
    } catch (e: any) {
      if (e?.name === 'UserRejectedRequestError') {
        toast.error('Vote cancelled.');
      } else {
        toast.error(e?.message ?? 'Failed to cast vote.');
      }
    } finally {
      setIsVoting(false);
    }
  }

  function handleWeightChange(idx: number, val: string) {
    const updated = { ...weightInputs, [idx]: val };
    setWeightInputs(updated);
    const record: Record<number, number> = {};
    for (const [k, v] of Object.entries(updated)) {
      const n = parseFloat(v);
      if (!isNaN(n) && n > 0) record[Number(k)] = n;
    }
    setSelectedChoice(Object.keys(record).length > 0 ? record : null);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background px-8 md:px-16 max-w-6xl mx-auto py-12">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-muted rounded w-1/3" />
          <div className="h-6 bg-muted rounded w-3/4" />
          <div className="h-4 bg-muted rounded w-full" />
          <div className="h-4 bg-muted rounded w-5/6" />
        </div>
      </div>
    );
  }

  if (error || !result) {
    return (
      <div className="min-h-screen bg-background px-8 md:px-16 max-w-6xl mx-auto py-12">
        <ErrorState
          title={error ? 'Proposal Unavailable' : 'Proposal Not Found'}
          description={
            error
              ? 'We could not load this proposal right now. Please check your connection and try again.'
              : 'This proposal does not exist or has been removed.'
          }
          onRetry={error ? () => setAttempt((n) => n + 1) : undefined}
          secondaryLabel="All Proposals"
          onSecondary={() => navigate('/#proposals')}
        />
      </div>
    );
  }

  const { proposal, votes, scores, scoresTotal, quorumReached } = result;
  const status = getProposalStatus(proposal);
  const canManage =
    !!address &&
    proposal.author.toLowerCase() === address.toLowerCase() &&
    status === 'pending' &&
    !proposal.isSnapshot;

  async function handleDelete() {
    if (!address) return;
    setIsDeleting(true);
    try {
      const authorization = await authorizeGovernanceAction(
        signTypedDataAsync,
        'delete-proposal',
        address,
        { id: proposal.id },
      );
      await deleteProposal(proposal.id, authorization);
      toast.success('Proposal deleted.');
      navigate('/#proposals');
    } catch (e: any) {
      if (e?.name === 'UserRejectedRequestError') {
        toast.error('Deletion cancelled.');
      } else {
        toast.error(e?.message ?? 'Failed to delete proposal.');
      }
      setIsDeleting(false);
    }
  }
  const quorum = proposal.quorum ?? settings?.quorum ?? 500;
  const quorumPct = Math.min((scoresTotal / quorum) * 100, 100);

  const canVote = isAuthenticated && status === 'active' && !hasVoted && (breakdown?.total ?? 0) > 0;
  const noVotingPower = isAuthenticated && status === 'active' && !hasVoted && breakdown?.total === 0 && !vpLoading;

  return (
    <div className="min-h-screen bg-background">
      <main className="px-8 md:px-16 max-w-6xl mx-auto py-12">

        {/* Back */}
        <button
          onClick={() => navigate('/#proposals')}
          className="mb-8 inline-flex items-center justify-center h-10 px-6 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-foreground text-background text-sm font-medium hover:bg-accent hover:text-foreground"
        >
          All Proposals
        </button>

        {/* Title + meta */}
        <div className="mb-8">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className={`text-xs font-mono px-2 py-0.5 rounded-[4px] uppercase tracking-wide ${
              status === 'active' ? 'bg-accent text-foreground' :
              status === 'pending' ? 'bg-muted text-foreground' :
              'bg-foreground text-background'
            }`}>{status}</span>
            <span className="text-xs font-mono text-foreground/50">
              {VOTE_TYPE_LABELS[proposal.voteType]}
            </span>
            {proposal.isSnapshot && (
              <span className="text-xs font-mono text-foreground/40 border border-foreground px-1.5 py-0.5 rounded-[4px]">
                Snapshot
              </span>
            )}
          </div>
          <h2 className="mb-4" style={{ fontFamily: 'var(--font-sans)', fontSize: '28px' }}>
            {proposal.title}
          </h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-foreground/50">
            <span className="inline-flex min-w-0 items-center gap-1">
              <span>By</span>
              <WalletIdentity
                address={proposal.author}
                ensName={authorEns}
                className="max-w-52"
              />
            </span>
            <span>·</span>
            <span>Created {format(new Date(proposal.createdAt), 'MMM d, yyyy')}</span>
            <span>·</span>
            {status === 'active' && (
              <span>Ends {formatDistanceToNow(new Date(proposal.end), { addSuffix: true })}</span>
            )}
            {status === 'pending' && (
              <span>Starts {formatDistanceToNow(new Date(proposal.start), { addSuffix: true })}</span>
            )}
            {status === 'closed' && (
              <span>Ended {format(new Date(proposal.end), 'MMM d, yyyy')}</span>
            )}
          </div>
          {canManage && (
            <div className="mt-6 border border-foreground rounded-[4px] p-4">
              {!confirmingDelete ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs font-mono text-foreground/60">
                    You can edit or delete this proposal until voting starts.
                  </p>
                  <div className="flex gap-3">
                    <button
                      onClick={() => navigate(`/proposal/${encodeURIComponent(proposal.id)}/edit`)}
                      className="inline-flex items-center justify-center h-10 px-6 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-foreground text-background text-sm font-medium hover:bg-accent hover:text-foreground"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => setConfirmingDelete(true)}
                      className="inline-flex items-center justify-center h-10 px-6 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-foreground text-sm font-medium hover:bg-destructive hover:border-destructive hover:text-destructive-foreground"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm">
                    Delete this proposal permanently? This cannot be undone.
                  </p>
                  <div className="flex gap-3">
                    <button
                      onClick={handleDelete}
                      disabled={isDeleting}
                      className="inline-flex items-center justify-center h-10 px-6 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-destructive text-destructive-foreground text-sm font-medium hover:bg-foreground disabled:opacity-50 disabled:cursor-wait"
                    >
                      {isDeleting ? 'Deleting…' : 'Yes, Delete'}
                    </button>
                    <button
                      onClick={() => setConfirmingDelete(false)}
                      disabled={isDeleting}
                      className="inline-flex items-center justify-center h-10 px-6 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-foreground text-sm font-medium hover:bg-foreground hover:text-background disabled:opacity-50"
                    >
                      Keep
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">

          {/* Left: Proposal body */}
          <div className="lg:col-span-2 space-y-6">
            {/* Body */}
            {bodyContent && (
              <div className="border border-foreground rounded-[4px] p-6 text-[15px] leading-[1.75] text-foreground/90">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({ children }) => <h2 className="font-mono font-medium text-[22px] mt-6 mb-2 first:mt-0 text-foreground">{children}</h2>,
                    h2: ({ children }) => <h3 className="font-mono font-medium text-[19px] mt-5 mb-2 first:mt-0 text-foreground">{children}</h3>,
                    h3: ({ children }) => <p className="font-mono font-medium text-[16px] mt-4 mb-1 first:mt-0 text-foreground">{children}</p>,
                    h4: ({ children }) => <p className="font-sans font-medium text-[15px] mt-3 mb-1 text-foreground">{children}</p>,
                    p: ({ children }) => <p className="mb-3 last:mb-0 leading-[1.75]">{children}</p>,
                    a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-accent-foreground transition-colors">{children}</a>,
                    strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
                    em: ({ children }) => <em className="italic">{children}</em>,
                    ul: ({ children }) => <ul className="list-disc pl-5 mb-3 space-y-1">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal pl-5 mb-3 space-y-1">{children}</ol>,
                    li: ({ children, className }) => {
                      const isTask = className?.includes('task-list-item');
                      return <li className={`leading-[1.7] ${isTask ? 'list-none -ml-1 flex items-start gap-2' : ''}`}>{children}</li>;
                    },
                    input: ({ checked, disabled }) => (
                      <span className={`inline-flex items-center justify-center w-4 h-4 rounded-[4px] border border-foreground/40 shrink-0 mt-0.5 ${checked ? 'bg-foreground' : 'bg-transparent'}`}>
                        {checked && <span className="text-background text-[10px] leading-none">✓</span>}
                      </span>
                    ),
                    blockquote: ({ children }) => <blockquote className="border-l-[3px] border-accent pl-4 my-3 italic text-foreground/70">{children}</blockquote>,
                    code: ({ inline, children }: any) =>
                      inline
                        ? <code className="font-mono text-[13px] bg-muted px-1.5 py-0.5 rounded-[4px]">{children}</code>
                        : <pre className="font-mono text-[13px] bg-muted rounded-[4px] p-4 overflow-x-auto mb-3"><code>{children}</code></pre>,
                    pre: ({ children }) => <>{children}</>,
                    hr: () => <hr className="border-none border-t border-foreground my-5" />,
                    table: ({ children }) => <div className="overflow-x-auto mb-3"><table className="w-full text-[14px] border-collapse">{children}</table></div>,
                    thead: ({ children }) => <thead>{children}</thead>,
                    tbody: ({ children }) => <tbody>{children}</tbody>,
                    tr: ({ children }) => <tr className="border-b border-foreground">{children}</tr>,
                    th: ({ children }) => <th className="font-mono font-medium text-left px-3 py-2 bg-muted border border-foreground">{children}</th>,
                    td: ({ children }) => <td className="px-3 py-2 border border-foreground">{children}</td>,
                    img: ({ src, alt }) => <img src={src} alt={alt} className="max-w-full rounded-[4px] my-2" />,
                  }}
                >
                  {bodyContent}
                </ReactMarkdown>
              </div>
            )}

            {/* Results */}
            <div className="border border-foreground rounded-[4px] p-6">
              <div className="flex items-center justify-between mb-4">
                <h4 style={{ fontSize: '16px' }}>Results</h4>
                <span className="text-xs font-mono text-foreground/60">{votes.length} vote{votes.length !== 1 ? 's' : ''} · {Math.round(scoresTotal)} VP total</span>
              </div>

              <ResultBars scores={scores} choices={proposal.choices} scoresTotal={scoresTotal} />

              {/* Quorum */}
              <div className="mt-5 pt-4 border-t border-foreground">
                <div className="flex justify-between text-xs font-mono mb-1.5">
                  <span>Quorum</span>
                  <span className={quorumReached ? 'text-foreground' : 'text-foreground/50'}>
                    {Math.round(scoresTotal)} / {quorum} VP {quorumReached ? '✓' : ''}
                  </span>
                </div>
                <div className="h-1.5 bg-muted rounded-[1px] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${quorumReached ? 'bg-accent' : 'bg-foreground/40'}`}
                    style={{ width: `${quorumPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Vote list */}
            {votes.length > 0 && (
              <div>
                <h4 className="text-sm font-mono mb-3" style={{ fontSize: '14px' }}>Votes Cast</h4>
                <div className="space-y-2">
                  {votes.slice(0, 20).map((v, i) => {
                    const choiceLabel = proposal.voteType === 'single-choice'
                      ? proposal.choices[v.choice as number] ?? String(v.choice)
                      : JSON.stringify(v.choice);
                    const isMe = address && v.voter.toLowerCase() === address.toLowerCase();
                    const voterEns = voterEnsNames[v.voter.toLowerCase()];
                    return (
                      <div
                        key={i}
                        className={`grid grid-cols-[minmax(0,1fr)_minmax(5rem,0.65fr)_auto] items-center gap-4 text-xs font-mono py-2 border-b border-foreground ${isMe ? 'text-foreground' : 'text-foreground/60'}`}
                      >
                        <span className="flex min-w-0 items-center gap-1">
                          <WalletIdentity
                            address={v.voter}
                            ensName={voterEns}
                            className="min-w-0 flex-1"
                          />
                          {isMe && <span className="shrink-0">(you)</span>}
                        </span>
                        <span className="truncate text-center">{choiceLabel}</span>
                        <span className="whitespace-nowrap text-right">{v.votingPower} VP</span>
                      </div>
                    );
                  })}
                  {votes.length > 20 && (
                    <p className="text-xs font-mono text-foreground/40 pt-1">+{votes.length - 20} more</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right: Vote panel */}
          <div className="space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
            {/* Timeline */}
            <div className="border border-foreground rounded-[4px] bg-background p-4 text-xs font-mono space-y-2">
              <div className="flex justify-between text-foreground/60">
                <span>Start</span>
                <span>{format(new Date(proposal.start), 'MMM d, HH:mm')}</span>
              </div>
              <div className="flex justify-between text-foreground/60">
                <span>End</span>
                <span>{format(new Date(proposal.end), 'MMM d, HH:mm')}</span>
              </div>
            </div>

            <div className="border border-foreground rounded-[4px] bg-background p-5">
              <h4 className="text-sm font-mono mb-1" style={{ fontSize: '14px' }}>Cast Your Vote</h4>

              {isAuthenticated && (
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-foreground">
                  <span className="text-xs text-foreground/60 font-mono">Your voting power</span>
                  <VotingPowerDisplay total={breakdown?.total ?? 0} isLoading={vpLoading} />
                </div>
              )}

              {/* Already voted */}
              {hasVoted && myVote && (
                <div className="bg-accent/20 rounded-[4px] p-3 text-xs font-mono">
                  <p className="font-medium mb-1">You voted</p>
                  <p className="text-foreground/70">
                    {proposal.voteType === 'single-choice'
                      ? proposal.choices[myVote.choice as number] ?? String(myVote.choice)
                      : JSON.stringify(myVote.choice)}
                  </p>
                  <p className="text-foreground/50 mt-1">{myVote.votingPower} VP</p>
                </div>
              )}

              {/* Not connected */}
              {!isAuthenticated && (
                <p className="text-xs font-mono text-foreground/50">Connect your wallet to vote.</p>
              )}

              {/* No voting power */}
              {noVotingPower && (
                <p className="text-xs font-mono text-foreground/50">
                  You need a Nucleus NFT to vote.
                </p>
              )}

              {/* Pending */}
              {status === 'pending' && (
                <p className="text-xs font-mono text-foreground/50">
                  Voting starts {formatDistanceToNow(new Date(proposal.start), { addSuffix: true })}.
                </p>
              )}

              {/* Closed */}
              {status === 'closed' && !hasVoted && (
                <p className="text-xs font-mono text-foreground/50">This vote has ended.</p>
              )}

              {/* Vote form */}
              {canVote && (
                <div className="space-y-2 mt-2">
                  {/* Single choice */}
                  {proposal.voteType === 'single-choice' && proposal.choices.map((choice, i) => (
                    <label key={i} className="flex items-center gap-3 cursor-pointer group">
                      <span className={`w-4 h-4 rounded-full border border-foreground flex-shrink-0 flex items-center justify-center transition-colors ${
                        selectedChoice === i ? 'bg-foreground' : 'bg-transparent group-hover:bg-foreground/10'
                      }`}>
                        {selectedChoice === i && <span className="w-1.5 h-1.5 rounded-full bg-background" />}
                      </span>
                      <input
                        type="radio"
                        className="sr-only"
                        checked={selectedChoice === i}
                        onChange={() => setSelectedChoice(i)}
                      />
                      <span className="text-sm">{choice}</span>
                    </label>
                  ))}

                  {/* Approval */}
                  {proposal.voteType === 'approval' && proposal.choices.map((choice, i) => {
                    const arr = (selectedChoice as number[]) ?? [];
                    const checked = arr.includes(i);
                    return (
                      <label key={i} className="flex items-center gap-3 cursor-pointer">
                        <span className={`w-4 h-4 rounded-[4px] border border-foreground flex-shrink-0 flex items-center justify-center transition-colors ${
                          checked ? 'bg-foreground' : 'bg-transparent'
                        }`}>
                          {checked && <span className="text-background text-xs leading-none">✓</span>}
                        </span>
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={checked}
                          onChange={() => {
                            const next = checked ? arr.filter((x) => x !== i) : [...arr, i];
                            setSelectedChoice(next.length > 0 ? next : null);
                          }}
                        />
                        <span className="text-sm">{choice}</span>
                      </label>
                    );
                  })}

                  {/* Weighted */}
                  {proposal.voteType === 'weighted' && proposal.choices.map((choice, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        placeholder="0"
                        value={weightInputs[i] ?? ''}
                        onChange={(e) => handleWeightChange(i, e.target.value)}
                        className="w-16 text-xs font-mono bg-muted border border-foreground rounded-[4px] px-2 py-1 text-center"
                      />
                      <span className="text-xs text-foreground/60 font-mono">%</span>
                      <span className="text-sm flex-1">{choice}</span>
                    </div>
                  ))}

                  <button
                    onClick={handleVote}
                    disabled={selectedChoice === null || isVoting}
                    className="w-full mt-3 rounded-[4px] bg-foreground text-background py-2.5 text-sm font-medium hover:bg-accent hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isVoting ? 'Signing…' : 'Vote'}
                  </button>
                  <p className="text-xs text-foreground/40 font-mono text-center">
                    Signing with your wallet. No gas required.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
