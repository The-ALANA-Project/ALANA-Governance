import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useAppKit } from '@reown/appkit/react';
import { useAuth } from '../contexts/AuthContext';
import { Footer } from '../components/Footer';
import { ProposalDraft, deleteDraft, listDrafts } from '../utils/drafts';

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center h-10 px-6 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-accent bg-accent text-accent-foreground text-sm font-medium hover:bg-foreground hover:text-accent';
const OUTLINE_BUTTON =
  'inline-flex items-center justify-center h-10 px-6 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-foreground text-sm font-medium hover:bg-destructive hover:border-destructive hover:text-destructive-foreground';

function plainPreview(markdown: string) {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/[#>*_`~-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function DraftsPage() {
  const navigate = useNavigate();
  const { open } = useAppKit();
  const { address, isAuthenticated, isConnected, isLoading } = useAuth();
  const [drafts, setDrafts] = useState<ProposalDraft[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    if (!address) {
      setDrafts([]);
      return;
    }
    const refresh = () => setDrafts(listDrafts(address));
    refresh();
    window.addEventListener('alana-drafts-changed', refresh);
    return () => window.removeEventListener('alana-drafts-changed', refresh);
  }, [address]);

  if (!isAuthenticated) {
    const isChecking = isConnected && isLoading;
    return (
      <>
        <main className="min-h-[calc(100vh-160px)] bg-background flex items-center justify-center px-8 md:px-16 py-12">
          <section className="w-full max-w-lg border border-foreground rounded-[4px] p-8 md:p-10 text-center shadow-xl">
            <p className="text-xs font-mono uppercase tracking-wide text-foreground/60 mb-4">
              {isChecking ? 'Verifying membership' : isConnected ? 'Membership required' : 'Proposal drafts'}
            </p>
            <h2 className="max-w-sm mx-auto">{isChecking ? 'Checking Membership' : 'My Drafts'}</h2>
            <p className="mt-4 text-foreground/70 leading-relaxed">
              Connect the wallet you used to save your drafts. Drafts are stored on this device and tied to your wallet address.
            </p>
            <button
              onClick={() => open()}
              disabled={isChecking}
              className="mt-7 w-full inline-flex items-center justify-center h-12 px-8 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-accent border border-accent text-accent-foreground font-semibold hover:bg-foreground hover:border-accent hover:text-accent disabled:opacity-50 disabled:cursor-wait"
            >
              {isChecking ? 'Checking…' : isConnected ? 'Choose Another Wallet' : 'Connect Wallet'}
            </button>
          </section>
        </main>
        <Footer />
      </>
    );
  }

  function handleDelete(id: string) {
    if (!address) return;
    deleteDraft(address, id);
    setConfirmId(null);
    toast.success('Draft deleted.');
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="px-8 md:px-16 max-w-6xl mx-auto py-12">
        <button onClick={() => navigate('/create-proposal')} className={`mb-8 ${PRIMARY_BUTTON}`}>
          New Proposal
        </button>

        <h2 className="mb-2">My Drafts</h2>
        <p className="mb-8 text-sm text-foreground/60">
          Drafts are saved on this device only and are not visible to anyone else.
        </p>

        {drafts.length === 0 ? (
          <div className="border border-foreground rounded-[4px] p-10 text-center">
            <p className="font-mono text-sm text-foreground/60">No saved drafts yet.</p>
            <p className="mt-2 text-xs font-mono text-foreground/50">
              Use Save Draft while writing a proposal and it will appear here.
            </p>
          </div>
        ) : (
          <ul className="space-y-4">
            {drafts.map((draft) => {
              const preview = plainPreview(draft.body);
              return (
                <li key={draft.id} className="border border-foreground rounded-[4px] p-6">
                  <h3 className="mb-1 text-base font-sans font-medium break-words" style={{ fontSize: '18px' }}>
                    {draft.title.trim() || 'Untitled draft'}
                  </h3>
                  <p className="mb-3 text-xs font-mono text-foreground/50">
                    Saved {format(new Date(draft.savedAt), 'MMM d, yyyy, HH:mm')}
                  </p>
                  {preview && (
                    <p className="mb-4 text-sm text-foreground/70 leading-relaxed line-clamp-2">{preview}</p>
                  )}
                  {confirmId === draft.id ? (
                    <div>
                      <p className="mb-3 text-sm">Delete this draft permanently? This cannot be undone.</p>
                      <div className="flex flex-wrap gap-3">
                        <button
                          onClick={() => handleDelete(draft.id)}
                          className="inline-flex w-36 items-center justify-center h-10 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-destructive bg-destructive text-destructive-foreground text-sm font-medium hover:bg-foreground hover:border-foreground"
                        >
                          Yes, Delete
                        </button>
                        <button
                          onClick={() => setConfirmId(null)}
                          className="inline-flex w-36 items-center justify-center h-10 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-foreground text-sm font-medium hover:bg-foreground hover:text-background"
                        >
                          Keep
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      <button
                        onClick={() => navigate(`/create-proposal?draft=${encodeURIComponent(draft.id)}`)}
                        className={`w-36 ${PRIMARY_BUTTON}`}
                      >
                        Continue
                      </button>
                      <button onClick={() => setConfirmId(draft.id)} className={`w-36 ${OUTLINE_BUTTON}`}>
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
      <Footer />
    </div>
  );
}
