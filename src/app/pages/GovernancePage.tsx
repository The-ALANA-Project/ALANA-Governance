import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { formatDistanceToNow, format } from 'date-fns';
import { useAuth } from '../contexts/AuthContext';
import { getProposals } from '../services/governanceService';
import { Proposal, ProposalStatus, getProposalStatus } from '../types/governance';
import { Footer } from '../components/Footer';

type TabFilter = 'active' | 'pending' | 'closed' | 'all';

const VOTE_TYPE_LABELS: Record<string, string> = {
  'single-choice': 'Single Choice',
  'approval': 'Approval',
  'weighted': 'Weighted',
};

function StatusBadge({ status }: { status: ProposalStatus }) {
  const styles: Record<ProposalStatus, string> = {
    active: 'bg-accent text-foreground',
    pending: 'bg-muted text-foreground',
    closed: 'bg-foreground text-background',
  };
  return (
    <span className={`text-xs font-mono px-2 py-0.5 rounded-[2px] uppercase tracking-wide ${styles[status]}`}>
      {status}
    </span>
  );
}

function ProposalCard({ proposal, onClick }: { proposal: Proposal; onClick: () => void }) {
  const status = getProposalStatus(proposal);
  const now = Date.now();

  let timeLabel = '';
  if (status === 'active') {
    timeLabel = `Ends ${formatDistanceToNow(new Date(proposal.end), { addSuffix: true })}`;
  } else if (status === 'pending') {
    timeLabel = `Starts ${formatDistanceToNow(new Date(proposal.start), { addSuffix: true })}`;
  } else {
    timeLabel = `Ended ${formatDistanceToNow(new Date(proposal.end), { addSuffix: true })}`;
  }

  const bodyPreview = proposal.body.length > 140
    ? proposal.body.substring(0, 140).trimEnd() + '…'
    : proposal.body;

  const authorShort = `${proposal.author.slice(0, 6)}…${proposal.author.slice(-4)}`;
  const dateLabel = format(new Date(proposal.createdAt), 'MMM d, yyyy');

  return (
    <button
      onClick={onClick}
      className="alana-card w-full text-left p-6 block"
    >
      <div className="flex items-start justify-between gap-4 mb-3">
        <h3 className="text-base font-sans font-medium leading-snug flex-1" style={{ fontSize: '18px' }}>
          {proposal.title}
        </h3>
        <StatusBadge status={status} />
      </div>

      {bodyPreview && (
        <p className="text-sm text-foreground/70 mb-4 leading-relaxed">{bodyPreview}</p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-foreground/60">
        <span>{authorShort}</span>
        <span>·</span>
        <span>{dateLabel}</span>
        <span>·</span>
        <span>{VOTE_TYPE_LABELS[proposal.voteType] ?? proposal.voteType}</span>
        <span className="ml-auto">{timeLabel}</span>
      </div>
    </button>
  );
}

export function GovernancePage() {
  const navigate = useNavigate();
  const { isAuthenticated, isConnected } = useAuth();
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabFilter>('active');

  useEffect(() => {
    setLoading(true);
    getProposals()
      .then(setProposals)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = proposals.filter((p) => {
    if (tab === 'all') return true;
    return getProposalStatus(p) === tab;
  });

  const tabs: { key: TabFilter; label: string }[] = [
    { key: 'active', label: 'Active' },
    { key: 'pending', label: 'Pending' },
    { key: 'closed', label: 'Closed' },
    { key: 'all', label: 'All' },
  ];

  const counts: Record<TabFilter, number> = {
    active: proposals.filter((p) => getProposalStatus(p) === 'active').length,
    pending: proposals.filter((p) => getProposalStatus(p) === 'pending').length,
    closed: proposals.filter((p) => getProposalStatus(p) === 'closed').length,
    all: proposals.length,
  };

  return (
    <div className="min-h-screen bg-background">
      <main className="px-8 md:px-16 max-w-4xl mx-auto py-12">

        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-10">
          <div>
            <h1 className="mb-2" style={{ fontSize: '48px' }}>Governance</h1>
            <p className="text-foreground/70 text-base max-w-lg">
              Shape the future of The ALANA Project. Vote on proposals or submit one yourself.
            </p>
          </div>
          {isAuthenticated && (
            <button
              onClick={() => navigate('/create-proposal')}
              className="shrink-0 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-foreground text-background px-6 py-2.5 text-sm font-medium hover:bg-accent hover:text-foreground transition-colors"
            >
              New Proposal
            </button>
          )}
        </div>

        {/* Gate: not connected */}
        {!isConnected && (
          <div className="border border-foreground rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] p-8 text-center mb-8">
            <p className="font-mono text-sm mb-1">Connect your wallet to vote</p>
            <p className="text-xs text-foreground/60">Only Nucleus NFT holders can participate in governance.</p>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 mb-8 border-b border-foreground/20 pb-0">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-2.5 text-sm font-mono transition-colors border-b-2 -mb-px ${
                tab === t.key
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-foreground/50 hover:text-foreground'
              }`}
            >
              {t.label}
              <span className={`ml-1.5 text-xs ${tab === t.key ? 'text-foreground' : 'text-foreground/40'}`}>
                {counts[t.key]}
              </span>
            </button>
          ))}
        </div>

        {/* Content */}
        {loading && (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="border border-foreground/20 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] p-6 animate-pulse">
                <div className="h-5 bg-muted rounded w-2/3 mb-3" />
                <div className="h-3 bg-muted rounded w-full mb-2" />
                <div className="h-3 bg-muted rounded w-4/5" />
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="border border-destructive rounded-[4px] p-4 text-sm text-destructive">
            Failed to load proposals: {error}
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="text-center py-20">
            <p className="font-mono text-foreground/50 text-sm">
              No {tab === 'all' ? '' : tab} proposals yet.
            </p>
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="space-y-4">
            {filtered.map((p) => (
              <ProposalCard
                key={p.id}
                proposal={p}
                onClick={() => navigate(`/proposal/${encodeURIComponent(p.id)}`)}
              />
            ))}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
