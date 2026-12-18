import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { addHours, addDays, format } from 'date-fns';
import { toast } from 'sonner';
import { ProposalEditor } from '../components/ProposalEditor';
import { useAuth } from '../contexts/AuthContext';
import { useSignTypedData } from 'wagmi';
import { useAppKit } from '@reown/appkit/react';
import { createProposal, getProposalResult, getSettings, pinContent, updateProposal, uploadImage } from '../services/governanceService';
import { fileToBase64 } from '../utils/images';
import { deleteDraft, getDraft, listDrafts, newDraftId, saveDraft as storeDraft } from '../utils/drafts';
import { authorizeGovernanceAction } from '../services/governanceAuthorization';
import { GovernanceSettings, Proposal, VoteType, getProposalStatus } from '../types/governance';
import { Footer } from '../components/Footer';
import { ErrorState } from '../components/ErrorState';

const VOTE_TYPES: { value: VoteType; label: string; description: string }[] = [
  { value: 'single-choice', label: 'Single Choice', description: 'Voters pick exactly one option.' },
  { value: 'approval', label: 'Approval', description: 'Voters can approve multiple options.' },
  { value: 'weighted', label: 'Weighted', description: 'Voters distribute their voting power across options.' },
];

const DEFAULT_CHOICES = ['For', 'Against', 'Abstain'];

const PROPOSAL_TEMPLATE = `## Background

Tell the DAO why you had the idea to put this proposal in motion in a condensed manner.

## Benefits

Explain how and why the DAO would benefit from your proposal.

## Risks

Be transparent about potential risks concerning your proposal.

## Timeline and Implementation

Share your intended timeline and implementation in more detail.

## Resources

Share the resources needed for your proposal.

---

*This just serves as a guide, feel free to give it your own twist but remember other people in The ALANA Project need to be able to understand what your intentions are.*
`;

function toDatetimeLocal(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CreateProposalPage() {
  const navigate = useNavigate();
  const { id: editId } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const requestedDraftId = searchParams.get('draft');
  const isEdit = Boolean(editId);
  const { isAuthenticated, isConnected, isLoading: membershipLoading, address } = useAuth();
  const { open } = useAppKit();
  const { signTypedDataAsync } = useSignTypedData();

  const [settings, setSettings] = useState<GovernanceSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState(PROPOSAL_TEMPLATE);
  const [choices, setChoices] = useState<string[]>(DEFAULT_CHOICES);
  const [voteType, setVoteType] = useState<VoteType>('single-choice');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [useDefaultTiming, setUseDefaultTiming] = useState(true);
  const [pinToIPFS, setPinToIPFS] = useState(true);
  // Images added in the editor, uploaded to IPFS when the proposal is submitted.
  const pendingImages = useRef(new Map<string, File>());

  // Edit mode: the proposal being changed, and whether it can still be edited.
  const [existing, setExisting] = useState<Proposal | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(isEdit);
  const [existingError, setExistingError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Draft state (create mode only).
  const draftChecked = useRef(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [draftCount, setDraftCount] = useState(0);

  useEffect(() => {
    getSettings()
      .then((s) => {
        setSettings(s);
        if (isEdit) return;
        setVoteType(s.defaultVoteType);
        const start = addHours(new Date(), s.votingDelayHours).getTime();
        const end = addDays(new Date(start), s.votingPeriodDays).getTime();
        setStartTime(toDatetimeLocal(start));
        setEndTime(toDatetimeLocal(end));
      })
      .catch(() => {
        if (isEdit) return;
        const start = addHours(new Date(), 24).getTime();
        const end = addDays(new Date(start), 6).getTime();
        setStartTime(toDatetimeLocal(start));
        setEndTime(toDatetimeLocal(end));
      })
      .finally(() => setFetching(false));
  }, []);

  useEffect(() => {
    if (!isEdit || !editId) return;
    setLoadingExisting(true);
    setExistingError(false);
    getProposalResult(editId)
      .then(({ proposal }) => {
        setExisting(proposal);
        setTitle(proposal.title);
        setBody(proposal.body);
        setChoices(proposal.choices);
        setVoteType(proposal.voteType);
        setUseDefaultTiming(false);
        setStartTime(toDatetimeLocal(proposal.start));
        setEndTime(toDatetimeLocal(proposal.end));
        setPinToIPFS(Boolean(proposal.ipfsHash));
      })
      .catch((e) => {
        console.error('Failed to load proposal for editing', e);
        setExistingError(true);
      })
      .finally(() => setLoadingExisting(false));
  }, [isEdit, editId, attempt]);

  useEffect(() => {
    if (isEdit || !address) return;
    const refresh = () => setDraftCount(listDrafts(address).length);
    refresh();
    window.addEventListener('alana-drafts-changed', refresh);
    return () => window.removeEventListener('alana-drafts-changed', refresh);
  }, [isEdit, address]);

  // Open a saved draft when arriving from the My Drafts page (?draft=<id>).
  useEffect(() => {
    if (isEdit || !address || fetching || draftChecked.current || !requestedDraftId) return;
    draftChecked.current = true;
    const draft = getDraft(address, requestedDraftId);
    if (!draft) {
      toast.error('That draft could not be found on this device.');
      return;
    }
    setDraftId(draft.id);
    setTitle(draft.title);
    setBody(draft.body);
    setChoices(draft.choices);
    setVoteType(draft.voteType);
    setPinToIPFS(draft.pinToIPFS);
    // Only restore a custom schedule if it has not already passed.
    if (!draft.useDefaultTiming && new Date(draft.startTime).getTime() > Date.now()) {
      setUseDefaultTiming(false);
      setStartTime(draft.startTime);
      setEndTime(draft.endTime);
    }
    setDraftSavedAt(draft.savedAt);
  }, [isEdit, address, fetching, requestedDraftId]);

  function saveDraft() {
    if (!address) return;
    // Images are only uploaded on submit, so their local previews cannot be kept in a draft.
    const localImage = /!\[[^\]]*\]\(blob:[^)\s]+\)\n*/g;
    const hadImages = localImage.test(body);
    const draftBody = hadImages ? body.replace(localImage, '') : body;
    if (hadImages) toast.warning('Images are not kept in drafts. Please add them again before submitting.');
    const id = draftId ?? newDraftId();
    const savedAt = Date.now();
    try {
      storeDraft(address, {
        id, title, body: draftBody, choices, voteType, useDefaultTiming, startTime, endTime, pinToIPFS, savedAt,
      });
      setDraftId(id);
      setDraftSavedAt(savedAt);
      toast.success('Draft saved on this device.');
    } catch {
      toast.error('Could not save the draft. Browser storage may be full or disabled.');
    }
  }

  function discardDraft() {
    if (address && draftId) deleteDraft(address, draftId);
    toast.success('Draft deleted.');
    navigate('/drafts');
  }

  function addChoice() {
    setChoices((prev) => [...prev, '']);
  }

  function removeChoice(i: number) {
    if (choices.length <= 2) return;
    setChoices((prev) => prev.filter((_, idx) => idx !== i));
  }

  function updateChoice(i: number, val: string) {
    setChoices((prev) => prev.map((c, idx) => (idx === i ? val : c)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) return;

    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    const validChoices = choices.map((c) => c.trim()).filter(Boolean);

    if (!trimmedTitle) { toast.error('Title is required.'); return; }
    if (validChoices.length < 2) { toast.error('At least 2 choices are required.'); return; }

    const startMs = useDefaultTiming ? undefined : new Date(startTime).getTime();
    const endMs = useDefaultTiming ? undefined : new Date(endTime).getTime();

    if (!useDefaultTiming && startMs && endMs && endMs <= startMs) {
      toast.error('End time must be after start time.');
      return;
    }
    if (isEdit && (!startMs || !endMs || startMs <= Date.now())) {
      toast.error('Voting must start in the future.');
      return;
    }

    setLoading(true);
    try {
      // Images added while writing are uploaded now, using one wallet signature that also covers pinning.
      let finalBody = trimmedBody;
      const localImages = Array.from(new Set(Array.from(finalBody.matchAll(/!\[[^\]]*\]\((blob:[^)\s]+)\)/g), (m) => m[1])));
      let contentAuthorization: Awaited<ReturnType<typeof authorizeGovernanceAction>> | undefined;
      if (localImages.length > 0 || (pinToIPFS && finalBody)) {
        try {
          contentAuthorization = await authorizeGovernanceAction(signTypedDataAsync, 'content-session', address, {});
        } catch (err: any) {
          if (localImages.length > 0) {
            toast.error(err?.name === 'UserRejectedRequestError' ? 'Signature cancelled. Images were not uploaded.' : 'Could not authorize the image upload.');
            return;
          }
        }
      }
      if (localImages.length > 0 && contentAuthorization) {
        toast.loading('Uploading images…', { id: 'image-upload' });
        try {
          for (const localUrl of localImages) {
            const file = pendingImages.current.get(localUrl);
            if (!file) throw new Error('An image is no longer available. Please add it again.');
            const remoteUrl = await uploadImage(
              { filename: file.name, mimeType: file.type, data: await fileToBase64(file) },
              contentAuthorization,
            );
            finalBody = finalBody.split(localUrl).join(remoteUrl);
          }
          toast.dismiss('image-upload');
        } catch (err: any) {
          toast.error(err?.message ?? 'Image upload failed.', { id: 'image-upload' });
          return;
        }
      }

      let ipfsHash: string | undefined;
      if (pinToIPFS && finalBody && contentAuthorization) {
        try {
          ipfsHash = await pinContent({ title: trimmedTitle, body: finalBody }, contentAuthorization);
        } catch {
          toast.error('IPFS pinning failed — continuing without IPFS.');
        }
      }

      if (isEdit && editId) {
        const updatePayload = {
          id: editId,
          title: trimmedTitle,
          body: finalBody,
          ipfsHash,
          choices: validChoices,
          voteType,
          start: startMs,
          end: endMs,
        };
        const updateAuthorization = await authorizeGovernanceAction(
          signTypedDataAsync,
          'update-proposal',
          address,
          updatePayload,
        );
        await updateProposal(editId, updatePayload, updateAuthorization);
        toast.success('Proposal updated.');
        navigate(`/proposal/${encodeURIComponent(editId)}`);
        return;
      }

      const proposalPayload = {
        title: trimmedTitle,
        body: finalBody,
        ipfsHash,
        author: address,
        choices: validChoices,
        voteType,
        start: startMs,
        end: endMs,
        quorum: settings?.quorum ?? 500,
      } as any;
      const authorization = await authorizeGovernanceAction(
        signTypedDataAsync,
        'create-proposal',
        address,
        proposalPayload,
      );
      const proposal = await createProposal(proposalPayload, authorization);

      if (draftId) deleteDraft(address, draftId);
      toast.success('Proposal created.');
      navigate(`/proposal/${encodeURIComponent(proposal.id)}`);
    } catch (err: any) {
      toast.error(err?.message ?? 'Failed to create proposal.');
    } finally {
      setLoading(false);
    }
  }

  if (!isAuthenticated) {
    const isChecking = isConnected && membershipLoading;
    const eyebrow = isChecking
      ? 'Verifying membership'
      : isConnected
        ? 'Membership required'
        : 'Proposal authoring';
    const heading = isChecking
      ? 'Checking Membership'
      : isConnected
        ? 'Active Nucleus Key Required'
        : 'Create a Proposal';
    const description = isChecking
      ? 'We are checking all three Nucleus membership contracts on Optimism for a valid, non-expired key.'
      : isConnected
        ? 'This wallet does not hold a valid Nucleus Guardian, Specialist, or Apprentice membership key. Connect another wallet to continue.'
        : 'Connect your wallet. We will confirm that your Nucleus membership is active on Optimism before granting access.';

    return (
      <>
        <main className="min-h-[calc(100vh-160px)] bg-background flex items-center justify-center px-8 md:px-16 py-12">
          <section className="w-full max-w-lg border border-foreground rounded-[4px] p-8 md:p-10 text-center shadow-xl">
            <p className="text-xs font-mono uppercase tracking-wide text-foreground/60 mb-4">
              {eyebrow}
            </p>
            <h2 className="max-w-sm mx-auto">{heading}</h2>
            <p className="mt-4 text-foreground/70 leading-relaxed">
              {description}
            </p>
            <button
              onClick={() => open()}
              disabled={isChecking}
              className="mt-7 w-full inline-flex items-center justify-center h-12 px-8 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-accent border border-accent text-accent-foreground font-semibold hover:bg-foreground hover:border-foreground hover:text-background disabled:opacity-50 disabled:cursor-wait"
            >
              {isChecking ? 'Checking…' : isConnected ? 'Choose Another Wallet' : 'Connect Wallet'}
            </button>
            <p className="mt-6 text-[11px] font-mono uppercase tracking-[0.14em] text-foreground/60">
              {isConnected
                ? 'Membership is verified live on Optimism.'
                : 'Connecting is free and does not create a transaction.'}
            </p>
          </section>
        </main>
        <Footer />
      </>
    );
  }

  if (isEdit) {
    if (loadingExisting) {
      return (
        <div className="min-h-screen bg-background px-8 md:px-16 max-w-6xl mx-auto py-12">
          <div className="animate-pulse space-y-4">
            <div className="h-8 bg-muted rounded w-1/3" />
            <div className="h-12 bg-muted rounded w-full" />
            <div className="h-64 bg-muted rounded w-full" />
          </div>
        </div>
      );
    }
    const backToProposal = () => navigate(`/proposal/${encodeURIComponent(editId!)}`);
    if (existingError || !existing) {
      return (
        <>
          <div className="min-h-[calc(100vh-160px)] bg-background flex items-center justify-center px-8 md:px-16 py-12">
            <ErrorState
              title="Proposal Unavailable"
              description="We could not load this proposal right now. Please check your connection and try again."
              onRetry={() => setAttempt((n) => n + 1)}
              secondaryLabel="All Proposals"
              onSecondary={() => navigate('/#proposals')}
            />
          </div>
          <Footer />
        </>
      );
    }
    const isAuthor = existing.author.toLowerCase() === address?.toLowerCase();
    if (!isAuthor || existing.isSnapshot || getProposalStatus(existing) !== 'pending') {
      const reason = existing.isSnapshot
        ? 'Imported Snapshot proposals cannot be changed.'
        : !isAuthor
          ? 'Only the wallet that created this proposal can edit it. Connect that wallet to continue.'
          : 'Voting has already started, so this proposal can no longer be changed.';
      return (
        <>
          <div className="min-h-[calc(100vh-160px)] bg-background flex items-center justify-center px-8 md:px-16 py-12">
            <ErrorState
              title="Editing Not Available"
              description={reason}
              secondaryLabel="Back to Proposal"
              onSecondary={backToProposal}
            />
          </div>
          <Footer />
        </>
      );
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="px-8 md:px-16 max-w-6xl mx-auto py-12">

        <div className="mb-8 flex flex-wrap gap-3">
          <button
            onClick={() => (isEdit ? navigate(`/proposal/${encodeURIComponent(editId!)}`) : navigate('/'))}
            className="inline-flex items-center justify-center rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-accent bg-accent px-6 py-2.5 text-sm font-medium text-accent-foreground transition-colors hover:bg-foreground hover:text-accent"
          >
            Back
          </button>
          {!isEdit && (
            <button
              onClick={() => navigate('/drafts')}
              className="inline-flex items-center justify-center rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-foreground px-6 py-2.5 text-sm font-medium transition-colors hover:bg-foreground hover:text-accent hover:border-accent"
            >
              My Drafts{draftCount > 0 ? ` (${draftCount})` : ''}
            </button>
          )}
        </div>

        <h2 className="mb-2">{isEdit ? 'Edit Proposal' : 'New Proposal'}</h2>
        {isEdit && existing && (
          <p className="mb-8 text-sm text-foreground/60">
            You can edit or delete this proposal until voting starts on {format(new Date(existing.start), 'MMM d, yyyy, HH:mm')}.
          </p>
        )}
        {!isEdit && draftId && draftSavedAt && (
          <div className="mt-6 mb-8 flex flex-col gap-3 border border-foreground rounded-[4px] bg-accent/20 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="font-mono text-xs">
              Editing a draft last saved {format(new Date(draftSavedAt), 'MMM d, HH:mm')}. Stored on this device only.
            </p>
            <button
              type="button"
              onClick={discardDraft}
              className="self-start font-mono text-xs underline underline-offset-4 hover:text-foreground/70 sm:self-auto"
            >
              Delete draft
            </button>
          </div>
        )}
        {!isEdit && !(draftId && draftSavedAt) && <div className="mb-6" />}

        <form onSubmit={handleSubmit} className="w-full space-y-8">

          {/* Title */}
          <div className="space-y-2">
            <label className="block text-sm font-mono">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Proposal title"
              className="w-full bg-muted border border-foreground rounded-[4px] px-4 py-3 text-sm focus:outline-none focus:border-foreground transition-colors"
              maxLength={140}
            />
            <p className="text-xs font-mono text-foreground/40 text-right">{title.length}/140</p>
          </div>

          {/* Body — full markdown editor */}
          <div className="space-y-2">
            <label className="block text-sm font-mono">Description</label>
            <div data-color-mode="light" className="rounded-[4px] overflow-hidden border border-foreground focus-within:border-foreground transition-colors">
              <ProposalEditor value={body} onChange={setBody} pendingImages={pendingImages} />
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-xs font-mono text-foreground/60">
              <span
                className={`w-4 h-4 rounded-[4px] border border-foreground/40 flex-shrink-0 flex items-center justify-center ${pinToIPFS ? 'bg-foreground' : ''}`}
                onClick={() => setPinToIPFS((v) => !v)}
              >
                {pinToIPFS && <span className="text-background text-xs leading-none">✓</span>}
              </span>
              <input type="checkbox" className="sr-only" checked={pinToIPFS} onChange={(e) => setPinToIPFS(e.target.checked)} />
              Pin description to IPFS for permanent storage
            </label>
          </div>

          {/* Vote type */}
          <div className="space-y-2">
            <label className="block text-sm font-mono">Vote Type</label>
            <div className="space-y-2">
              {VOTE_TYPES.map((vt) => (
                <label key={vt.value} className="flex items-start gap-3 cursor-pointer group">
                  <span className={`mt-0.5 w-4 h-4 rounded-full border border-foreground flex-shrink-0 flex items-center justify-center transition-colors ${
                    voteType === vt.value ? 'bg-foreground' : 'bg-transparent'
                  }`}>
                    {voteType === vt.value && <span className="w-1.5 h-1.5 rounded-full bg-background" />}
                  </span>
                  <input type="radio" className="sr-only" checked={voteType === vt.value} onChange={() => setVoteType(vt.value)} />
                  <div>
                    <p className="text-sm font-medium">{vt.label}</p>
                    <p className="text-xs text-foreground/50">{vt.description}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Choices */}
          <div className="space-y-2">
            <label className="block text-sm font-mono">Choices</label>
            <div className="space-y-2">
              {choices.map((choice, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <span className="text-xs font-mono text-foreground/40 w-5 text-right shrink-0">{i + 1}</span>
                  <input
                    type="text"
                    value={choice}
                    onChange={(e) => updateChoice(i, e.target.value)}
                    placeholder={`Choice ${i + 1}`}
                    className="flex-1 bg-muted border border-foreground rounded-[4px] px-3 py-2 text-sm focus:outline-none focus:border-foreground transition-colors"
                  />
                  {choices.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeChoice(i)}
                      className="text-xs font-mono text-foreground/40 hover:text-destructive transition-colors w-6 shrink-0"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
            {choices.length < 8 && (
              <button
                type="button"
                onClick={addChoice}
                className="text-xs font-mono text-foreground/60 hover:text-foreground transition-colors"
              >
                + Add choice
              </button>
            )}
          </div>

          {/* Timing */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-mono">Voting Period</label>
              {!isEdit && <label className="flex items-center gap-2 cursor-pointer text-xs font-mono text-foreground/60">
                <span className={`w-4 h-4 rounded-[4px] border border-foreground/40 flex-shrink-0 flex items-center justify-center ${useDefaultTiming ? 'bg-foreground' : ''}`}>
                  {useDefaultTiming && <span className="text-background text-xs leading-none">✓</span>}
                </span>
                <input type="checkbox" className="sr-only" checked={useDefaultTiming} onChange={(e) => setUseDefaultTiming(e.target.checked)} />
                Use defaults
                {settings && ` (${settings.votingDelayHours}h delay · ${settings.votingPeriodDays}d voting)`}
              </label>}
            </div>
            {!useDefaultTiming && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-mono text-foreground/60 mb-1">Start</p>
                  <input
                    type="datetime-local"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full bg-muted border border-foreground rounded-[4px] px-3 py-2 text-sm focus:outline-none focus:border-foreground"
                  />
                </div>
                <div>
                  <p className="text-xs font-mono text-foreground/60 mb-1">End</p>
                  <input
                    type="datetime-local"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full bg-muted border border-foreground rounded-[4px] px-3 py-2 text-sm focus:outline-none focus:border-foreground"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Submit */}
          <div className="flex flex-wrap gap-4 pt-2">
            <button
              type="submit"
              disabled={loading || fetching}
              className="rounded-[4px] border border-accent bg-accent text-accent-foreground px-8 py-3 text-sm font-medium hover:bg-foreground hover:text-accent transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? (isEdit ? 'Saving…' : 'Creating…') : isEdit ? 'Save Changes' : 'Create Proposal'}
            </button>
            {!isEdit && (
              <button
                type="button"
                onClick={saveDraft}
                disabled={loading}
                className="rounded-[4px] border border-foreground px-8 py-3 text-sm font-medium hover:bg-accent hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Save Draft
              </button>
            )}
            <button
              type="button"
              onClick={() => (isEdit ? navigate(`/proposal/${encodeURIComponent(editId!)}`) : navigate('/'))}
              className="rounded-[4px] border border-foreground px-8 py-3 text-sm font-medium hover:bg-foreground hover:text-background transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      </main>

      <Footer />
    </div>
  );
}
