import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { useSignTypedData } from 'wagmi';
import { useAppKit } from '@reown/appkit/react';
import { getSettings, updateSettings, importFromSnapshot } from '../services/governanceService';
import { authorizeGovernanceAction } from '../services/governanceAuthorization';
import { GovernanceSettings, VoteType } from '../types/governance';
import { Footer } from '../components/Footer';
import { ErrorState } from '../components/ErrorState';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';

const VOTE_TYPES: { value: VoteType; label: string }[] = [
  { value: 'single-choice', label: 'Single Choice' },
  { value: 'approval', label: 'Approval' },
  { value: 'weighted', label: 'Weighted' },
];

function SettingRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs font-mono text-foreground/50 mt-0.5">{hint}</p>}
      </div>
      <div className="sm:shrink-0">{children}</div>
    </div>
  );
}

function NumberInput({
  value,
  onChange,
  min,
  max,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  suffix?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        value={value}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (!isNaN(v)) onChange(v);
        }}
        min={min}
        max={max}
        className="w-24 bg-muted border border-foreground rounded-[4px] px-3 py-1.5 text-sm font-mono text-right focus:outline-none focus:border-foreground transition-colors"
      />
      {suffix && <span className="text-xs font-mono text-foreground/50">{suffix}</span>}
    </div>
  );
}

export function GovernanceSettingsPage() {
  const { role, address, isConnected, isLoading: membershipLoading } = useAuth();
  const { open } = useAppKit();
  const { signTypedDataAsync } = useSignTypedData();
  const [settings, setSettings] = useState<GovernanceSettings | null>(null);
  const [draft, setDraft] = useState<GovernanceSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const loadSettings = () => {
    setLoading(true);
    setLoadFailed(false);
    getSettings()
      .then((s) => { setSettings(s); setDraft(s); })
      .catch((e) => {
        console.error('Failed to load settings', e);
        setLoadFailed(true);
      })
      .finally(() => setLoading(false));
  };

  useEffect(loadSettings, []);

  function update<K extends keyof GovernanceSettings>(key: K, value: GovernanceSettings[K]) {
    setDraft((prev) => prev ? { ...prev, [key]: value } : prev);
    setDirty(true);
  }

  async function handleSave() {
    if (!draft || !address) return;
    setSaving(true);
    try {
      const authorization = await authorizeGovernanceAction(
        signTypedDataAsync,
        'update-settings',
        address,
        draft,
      );
      const saved = await updateSettings(draft, authorization);
      setSettings(saved);
      setDraft(saved);
      setDirty(false);
      toast.success('Settings saved.');
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    if (settings) { setDraft(settings); setDirty(false); }
  }

  async function handleImport() {
    if (!address) return;
    if (!confirm('Import all proposals and votes from Snapshot? Already-imported proposals will be skipped.')) return;
    setImporting(true);
    try {
      const authorization = await authorizeGovernanceAction(
        signTypedDataAsync,
        'import-snapshot',
        address,
        {},
      );
      const { imported, skipped } = await importFromSnapshot(authorization);
      toast.success(`Import complete: ${imported} new, ${skipped} already existed.`);
    } catch (e: any) {
      toast.error(e.message ?? 'Import failed.');
    } finally {
      setImporting(false);
    }
  }

  if (role !== 'guardian') {
    const isChecking = isConnected && membershipLoading;
    const eyebrow = isChecking
      ? 'Verifying Guardian access'
      : isConnected
        ? 'Guardian access required'
        : 'Governance administration';
    const heading = isChecking
      ? 'Checking Guardian Membership'
      : isConnected
        ? 'Nucleus Guardian Required'
        : 'Governance Settings';
    const description = isChecking
      ? 'We are checking your Nucleus membership on Optimism to confirm Guardian access.'
      : isConnected
        ? 'This wallet does not hold a valid Nucleus Guardian membership key. Connect another wallet to continue.'
        : 'Connect your wallet. We will confirm that you hold an active Nucleus Guardian membership key before granting access.';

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
                ? 'Guardian membership is verified live on Optimism.'
                : 'Connecting is free and does not create a transaction.'}
            </p>
          </section>
        </main>
        <Footer />
      </>
    );
  }

  if (loadFailed) {
    return (
      <>
        <div className="min-h-[calc(100vh-160px)] bg-background flex items-center justify-center px-8 md:px-16 py-12">
          <ErrorState
            title="Settings Unavailable"
            description="We could not load the governance settings right now. Please check your connection and try again."
            onRetry={loadSettings}
          />
        </div>
        <Footer />
      </>
    );
  }

  if (loading || !draft) {
    return (
      <div className="min-h-screen bg-background px-8 md:px-16 max-w-6xl mx-auto py-12">
        <div className="w-full animate-pulse space-y-4">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-14 bg-muted rounded" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="px-8 md:px-16 max-w-6xl mx-auto py-12">

        <div className="flex items-center justify-between mb-10">
          <div>
            <h2 className="mb-1">Governance Settings</h2>
            <p className="text-sm text-foreground/60">Guardian-only. Changes apply to new proposals.</p>
          </div>
          <div className="flex items-center gap-3">
            {dirty && (
              <button
                onClick={handleReset}
                className="text-xs font-mono text-foreground/50 hover:text-foreground transition-colors"
              >
                Reset
              </button>
            )}
            <button
              onClick={handleSave}
              disabled={!dirty || saving}
              className="rounded-[4px] border border-accent bg-accent text-accent-foreground px-6 py-2.5 text-sm font-medium hover:bg-foreground hover:text-accent transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>

        <div className="w-full space-y-10">

          {/* Voting Parameters */}
          <section>
            <h3 className="mb-4" style={{ fontSize: '18px', fontFamily: 'var(--font-mono)' }}>Voting Parameters</h3>
            <div className="border border-foreground rounded-[4px] px-6 divide-y divide-foreground/10">

              <SettingRow label="Voting Delay" hint="Time before voting opens after proposal creation">
                <NumberInput value={draft.votingDelayHours} onChange={(v) => update('votingDelayHours', v)} min={0} max={168} suffix="hours" />
              </SettingRow>

              <SettingRow label="Voting Period" hint="Duration of the voting window">
                <NumberInput value={draft.votingPeriodDays} onChange={(v) => update('votingPeriodDays', v)} min={1} max={30} suffix="days" />
              </SettingRow>

              <SettingRow label="Quorum" hint="Minimum total voting power required for a valid result">
                <NumberInput value={draft.quorum} onChange={(v) => update('quorum', v)} min={1} suffix="VP" />
              </SettingRow>

              <SettingRow label="Default Vote Type" hint="Pre-selected when creating a new proposal">
                <Select
                  value={draft.defaultVoteType}
                  onValueChange={(value) => update('defaultVoteType', value as VoteType)}
                >
                  <SelectTrigger className="h-10 w-52 rounded-tl-[4px] rounded-tr-none rounded-br-[16px] rounded-bl-[4px] border-foreground bg-muted px-3 font-mono text-sm text-foreground shadow-none focus-visible:border-foreground focus-visible:ring-2 focus-visible:ring-accent">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent
                    side="bottom"
                    align="end"
                    sideOffset={4}
                    className="rounded-tl-[4px] rounded-tr-none rounded-br-[16px] rounded-bl-[4px] border-foreground bg-background text-foreground shadow-[4px_4px_0_0_#262424]"
                  >
                    {VOTE_TYPES.map((vt) => (
                      <SelectItem
                        key={vt.value}
                        value={vt.value}
                        className="cursor-pointer rounded-[2px] px-3 py-2.5 pr-9 font-mono text-sm focus:bg-accent focus:text-foreground data-[state=checked]:bg-accent"
                      >
                        {vt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </SettingRow>
            </div>
          </section>

          {/* Strategy Weights */}
          <section>
            <h3 className="mb-1" style={{ fontSize: '18px', fontFamily: 'var(--font-mono)' }}>NFT Voting Weights</h3>
            <p className="text-xs font-mono text-foreground/50 mb-4">
              Voting power granted per valid membership key. Cumulative if a wallet holds multiple tiers.
            </p>
            <div className="border border-foreground rounded-[4px] px-6 divide-y divide-foreground/10">
              <SettingRow label="Nucleus Guardian" hint="0x1093…8D8d">
                <NumberInput value={draft.guardianWeight} onChange={(v) => update('guardianWeight', v)} min={1} suffix="VP per key" />
              </SettingRow>
              <SettingRow label="Nucleus Specialist" hint="0xa6ee…42CD">
                <NumberInput value={draft.specialistWeight} onChange={(v) => update('specialistWeight', v)} min={1} suffix="VP per key" />
              </SettingRow>
              <SettingRow label="Nucleus Apprentice" hint="0x8921…c9D8C">
                <NumberInput value={draft.apprenticeWeight} onChange={(v) => update('apprenticeWeight', v)} min={1} suffix="VP per key" />
              </SettingRow>
            </div>
          </section>

          {/* $ALANA Token — Future */}
          <section>
            <h3 className="mb-1" style={{ fontSize: '18px', fontFamily: 'var(--font-mono)' }}>$ALANA Token Strategy</h3>
            <p className="text-xs font-mono text-foreground/50 mb-4">
              Enable once the $ALANA token is deployed on OP Mainnet.
            </p>
            <div className="border border-foreground rounded-[4px] px-6 divide-y divide-foreground/10">

              <SettingRow label="Enable Token Voting" hint="Adds $ALANA balance to voting power calculation">
                <label className="flex items-center gap-2 cursor-pointer">
                  <div
                    onClick={() => update('alanaTokenEnabled', !draft.alanaTokenEnabled)}
                    className={`w-10 h-5 rounded-full transition-colors cursor-pointer relative ${draft.alanaTokenEnabled ? 'bg-foreground' : 'bg-muted border border-foreground'}`}
                  >
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full transition-transform ${draft.alanaTokenEnabled ? 'translate-x-5 bg-background' : 'translate-x-0.5 bg-foreground/40'}`} />
                  </div>
                  <span className="text-xs font-mono text-foreground/60">{draft.alanaTokenEnabled ? 'On' : 'Off'}</span>
                </label>
              </SettingRow>

              <SettingRow
                label="Token Contract Address"
                hint="OP Mainnet ERC-20 address"
              >
                <input
                  type="text"
                  value={draft.alanaTokenAddress}
                  onChange={(e) => update('alanaTokenAddress', e.target.value)}
                  disabled={!draft.alanaTokenEnabled}
                  placeholder="0x…"
                  className="w-48 bg-muted border border-foreground rounded-[4px] px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-foreground transition-colors disabled:opacity-40"
                />
              </SettingRow>

              <SettingRow label="Token Weight" hint="VP per token held">
                <NumberInput
                  value={draft.alanaTokenWeight}
                  onChange={(v) => update('alanaTokenWeight', v)}
                  min={1}
                  suffix="VP per token"
                />
              </SettingRow>
            </div>
          </section>

          {/* Snapshot Import */}
          <section>
            <h3 className="mb-1" style={{ fontSize: '18px', fontFamily: 'var(--font-mono)' }}>Historical Import</h3>
            <p className="text-xs font-mono text-foreground/50 mb-4">
              One-time import of all proposals and votes from the ALANA Snapshot space. Already-imported proposals are skipped automatically.
            </p>
            <button
              onClick={handleImport}
              disabled={importing}
              className="rounded-[4px] border border-foreground px-6 py-2.5 text-sm font-medium hover:bg-foreground hover:text-background transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {importing ? 'Importing…' : 'Import from Snapshot'}
            </button>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
