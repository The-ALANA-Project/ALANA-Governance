import { useNavigate } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { useAppKit } from '@reown/appkit/react';
import { formatDistanceToNow, format } from 'date-fns';
import { Footer } from '../components/Footer';
import { ErrorState } from '../components/ErrorState';
import { WalletIdentity } from '../components/WalletIdentity';
import { siteConfig } from '../config/site';
import { useAuth } from '../contexts/AuthContext';
import { getProposals } from '../services/governanceService';
import { resolveEnsNames } from '../services/ensService';
import { Proposal, ProposalStatus, getProposalStatus } from '../types/governance';
import { listDrafts } from '../utils/drafts';

const HERO_IMAGE = 'https://pink-quick-lizard-297.mypinata.cloud/ipfs/bafybeichxhv7ub4pwesnqnokslfuufwob742gmncl3gfdwnnnb73vgsoyq';

type TabFilter = 'active' | 'pending' | 'closed' | 'all';

const VOTE_TYPE_LABELS: Record<string, string> = {
  'single-choice': 'Single Choice',
  'approval': 'Approval',
  'weighted': 'Weighted',
};

function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```([\s\S]*?)```/g, '$1')
    .replace(/~~~([\s\S]*?)~~~/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*(?:[-+*]|\d+[.)])\s+/gm, '')
    .replace(/^\s*\[[ xX]\]\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function StatusBadge({ status }: { status: ProposalStatus }) {
  const styles: Record<ProposalStatus, string> = {
    active: 'bg-accent text-foreground',
    pending: 'bg-muted text-foreground',
    closed: 'bg-foreground text-background',
  };
  return (
    <span className={`text-xs font-mono px-2 py-0.5 rounded-[4px] uppercase tracking-wide ${styles[status]}`}>
      {status}
    </span>
  );
}

function ProposalCard({
  proposal,
  onClick,
  authorEns,
}: {
  proposal: Proposal;
  onClick: () => void;
  authorEns?: string;
}) {
  const status = getProposalStatus(proposal);

  let timeLabel = '';
  if (status === 'active') {
    timeLabel = `Ends ${formatDistanceToNow(new Date(proposal.end), { addSuffix: true })}`;
  } else if (status === 'pending') {
    timeLabel = `Starts ${formatDistanceToNow(new Date(proposal.start), { addSuffix: true })}`;
  } else {
    timeLabel = `Ended ${formatDistanceToNow(new Date(proposal.end), { addSuffix: true })}`;
  }

  const plainBody = markdownToPlainText(proposal.body);
  const bodyPreview = plainBody.length > 140
    ? plainBody.substring(0, 140).trimEnd() + '…'
    : plainBody;

  const dateLabel = format(new Date(proposal.createdAt), 'MMM d, yyyy');

  return (
    <div
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
      role="link"
      tabIndex={0}
      className="alana-card w-full cursor-pointer text-left p-6 block"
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
        <WalletIdentity
          address={proposal.author}
          ensName={authorEns}
          className="max-w-52"
        />
        <span>·</span>
        <span>{dateLabel}</span>
        <span>·</span>
        <span>{VOTE_TYPE_LABELS[proposal.voteType] ?? proposal.voteType}</span>
        <span className="ml-auto">{timeLabel}</span>
      </div>
    </div>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const { open } = useAppKit();
  const { isConnected, isAuthenticated, address } = useAuth();
  const [draftCount, setDraftCount] = useState(0);

  useEffect(() => {
    if (!address) {
      setDraftCount(0);
      return;
    }
    const refresh = () => setDraftCount(listDrafts(address).length);
    refresh();
    window.addEventListener('alana-drafts-changed', refresh);
    return () => window.removeEventListener('alana-drafts-changed', refresh);
  }, [address]);
  const pendingDashboard = useRef(false);
  const { hero } = siteConfig;

  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabFilter>('all');
  const [authorEnsNames, setAuthorEnsNames] = useState<Record<string, string>>({});

  const loadProposals = () => {
    setLoading(true);
    setError(null);
    getProposals()
      .then(setProposals)
      .catch((e) => {
        console.error('Failed to load proposals', e);
        setError(e?.message ?? 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(loadProposals, []);

  useEffect(() => {
    if (proposals.length === 0) return;
    let cancelled = false;
    resolveEnsNames(proposals.map((proposal) => proposal.author)).then((names) => {
      if (!cancelled) setAuthorEnsNames(names);
    });
    return () => {
      cancelled = true;
    };
  }, [proposals]);

  useEffect(() => {
    if (isConnected && pendingDashboard.current) {
      pendingDashboard.current = false;
    }
  }, [isConnected]);

  function handleConnect() {
    if (!isConnected) {
      pendingDashboard.current = true;
      open();
    }
  }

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

  const filtered = proposals.filter((p) => {
    if (tab === 'all') return true;
    return getProposalStatus(p) === tab;
  });

  return (
    <>
      {/* ── Hero ──────────────────────────────────────────────────────────── */}
      <section className="relative w-full min-h-[calc(100vh-160px)] overflow-hidden" aria-label="Hero">
        <div className="absolute inset-0">
          <img
            src={HERO_IMAGE}
            alt="Hero background"
            className="w-full h-full object-cover scale-[1.05]"
            loading="eager"
          />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, #F3F3F3 0%, #F3F3F3 30%, rgba(243,243,243,0.85) 55%, rgba(243,243,243,0.1) 100%)' }} />
          <div className="absolute inset-0 bg-[#DCC2FE]/10" />
        </div>

        <div className="relative min-h-[calc(100vh-160px)] flex items-center px-8 md:px-16 max-w-6xl mx-auto">
          <div className="max-w-3xl text-foreground">
            <h1 className="leading-tight">{hero.heading}</h1>
            <p className="max-w-2xl mt-4">
              Welcome to ALANA Governance — the decentralized decision-making space for The ALANA Project community. Nucleus Guardians, Specialists, and Apprentices shape the direction of the project by voting on proposals.<br /><br />
              All votes are gasless and signed with your wallet. Connect to see open proposals and cast your vote.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 mt-10">
              {!isConnected ? (
                <button
                  onClick={handleConnect}
                  className="inline-flex items-center justify-center bg-[#27EF8C] border border-[#27EF8C] text-[#262424] font-sans font-semibold px-8 h-10 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] transition-colors hover:bg-white/10 hover:backdrop-blur-sm hover:border-black hover:text-foreground"
                >
                  Connect Wallet
                </button>
              ) : (
                <button
                  onClick={() => navigate('/create-proposal')}
                  className="inline-flex items-center justify-center bg-[#27EF8C] border border-[#27EF8C] text-[#262424] font-sans font-semibold px-8 h-10 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] transition-colors hover:bg-foreground hover:text-background hover:border-foreground"
                >
                  New Proposal
                </button>
              )}

              <button
                onClick={() => navigate(hero.secondaryCta.path)}
                className="inline-flex items-center justify-center bg-background/20 backdrop-blur-md border border-foreground hover:bg-background text-foreground font-sans px-8 h-10 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] transition-colors"
              >
                {hero.secondaryCta.label}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Proposals ─────────────────────────────────────────────────────── */}
      <section id="proposals" className="scroll-mt-20 px-8 md:px-16 max-w-6xl mx-auto py-16" aria-label="Proposals">

        <div className="mb-10">
          <h2 className="mb-2">Proposals</h2>
          <p className="text-foreground/70 text-base max-w-lg">
            Shape the future of The ALANA Project. Vote on proposals or submit one yourself.
          </p>
          {isAuthenticated && (
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                onClick={() => navigate('/create-proposal')}
                className="rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-accent bg-accent text-accent-foreground px-6 py-2.5 text-sm font-medium hover:bg-foreground hover:text-accent transition-colors"
              >
                New Proposal
              </button>
              <button
                onClick={() => navigate('/drafts')}
                className="rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-foreground px-6 py-2.5 text-sm font-medium hover:bg-foreground hover:text-accent hover:border-accent transition-colors"
              >
                My Drafts{draftCount > 0 ? ` (${draftCount})` : ''}
              </button>
            </div>
          )}
        </div>

        {/* Gate: not connected */}
        {!isConnected && (
          <div className="mb-8 flex flex-col items-start gap-2">
            <button
              onClick={handleConnect}
              className="inline-flex items-center justify-center h-10 px-8 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-[#27EF8C] border border-[#27EF8C] text-[#262424] font-semibold hover:bg-foreground hover:border-foreground hover:text-background"
            >
              Connect your wallet to vote
            </button>
            <p className="text-xs font-mono text-foreground/60">
              Only wallets with a valid ALANA membership key can participate.
            </p>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 mb-8 border-b border-foreground">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-2.5 text-sm font-mono transition-colors border-b-4 ${
                tab === t.key
                  ? 'border-accent text-foreground'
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

        {/* Loading skeletons */}
        {loading && (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="border border-foreground rounded-[4px] p-6 animate-pulse">
                <div className="h-5 bg-muted rounded w-2/3 mb-3" />
                <div className="h-3 bg-muted rounded w-full mb-2" />
                <div className="h-3 bg-muted rounded w-4/5" />
              </div>
            ))}
          </div>
        )}

        {error && (
          <ErrorState
            title="Proposals Unavailable"
            description="We could not load the proposals right now. Please check your connection and try again."
            onRetry={loadProposals}
          />
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="text-center py-20">
            <p className="font-mono text-foreground/50 text-sm">
              No {tab === 'all' ? '' : tab} proposals yet.
            </p>
            {tab !== 'all' && counts.all > 0 && (
              <button
                onClick={() => setTab('all')}
                className="mt-3 text-xs font-mono underline underline-offset-4"
              >
                View all {counts.all} proposals
              </button>
            )}
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="space-y-4">
            {filtered.map((p) => (
              <ProposalCard
                key={p.id}
                proposal={p}
                authorEns={authorEnsNames[p.author.toLowerCase()]}
                onClick={() => navigate(`/proposal/${encodeURIComponent(p.id)}`)}
              />
            ))}
          </div>
        )}
      </section>

      <Footer />
    </>
  );
}
