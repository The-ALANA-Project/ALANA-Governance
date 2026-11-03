import { useState } from 'react';
import { createPublicClient, http } from 'viem';
import { optimism } from 'viem/chains';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Footer } from '../components/Footer';
import { WalletIdentity } from '../components/WalletIdentity';
import { ArrowSquareOut } from '@phosphor-icons/react';
import { NFT_CONTRACTS } from '../config/web3';
import { useAuth } from '../contexts/AuthContext';
import { resolveEnsNames } from '../services/ensService';

const opClient = createPublicClient({ chain: optimism, transport: http() });
const readOpContract = (parameters: any): Promise<any> =>
  (opClient.readContract as any)(parameters);

const CONTRACTS = [
  {
    key: 'guardian' as const,
    label: 'Nucleus Guardian',
    address: NFT_CONTRACTS.guardian,
    explorer: 'https://optimistic.etherscan.io/address/0x1093a86C1dcB9F8346ce7657C766802326598D8d',
    weight: 300,
  },
  {
    key: 'specialist' as const,
    label: 'Nucleus Specialist',
    address: NFT_CONTRACTS.specialist,
    explorer: 'https://optimistic.etherscan.io/address/0xa6eeABe3f6999C08fEf8f0d44D7AaaB2D28042CD',
    weight: 200,
  },
  {
    key: 'apprentice' as const,
    label: 'Nucleus Apprentice',
    address: NFT_CONTRACTS.apprentice,
    explorer: 'https://optimistic.etherscan.io/address/0x89216a198344d198eA26325C400F8417b6dc9D8C',
    weight: 100,
  },
];

const lockAbi = [
  {
    inputs: [{ name: '_user', type: 'address' }],
    name: 'getHasValidKey',
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: 'owner', type: 'address' }],
    name: 'balanceOf',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '_keyOwner', type: 'address' }, { name: '_index', type: 'uint256' }],
    name: 'tokenOfOwnerByIndex',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '_tokenId', type: 'uint256' }],
    name: 'keyExpirationTimestampFor',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

interface MembershipResult {
  key: 'guardian' | 'specialist' | 'apprentice';
  label: string;
  weight: number;
  explorer: string;
  hasNFT: boolean;
  isActive: boolean;
  expirationDate?: Date;
}

function MembershipChecker() {
  const { address: connectedAddress } = useAuth();
  const [input, setInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [results, setResults] = useState<MembershipResult[] | null>(null);
  const [checkedAddress, setCheckedAddress] = useState('');
  const [checkedEns, setCheckedEns] = useState<string | null>(null);

  async function check(rawAddr: string) {
    const addr = rawAddr.trim();
    if (!addr) { toast.error('Please enter a wallet address.'); return; }
    if (!addr.match(/^0x[0-9a-fA-F]{40}$/)) { toast.error('Please enter a valid Ethereum address (0x…).'); return; }

    setChecking(true);
    setResults(null);
    setCheckedEns(null);
    try {
      const out: MembershipResult[] = [];
      for (const c of CONTRACTS) {
        const [balance, hasValidKey] = await Promise.all([
          readOpContract({
            address: c.address,
            abi: lockAbi,
            functionName: 'balanceOf',
            args: [addr as `0x${string}`],
          }),
          readOpContract({
            address: c.address,
            abi: lockAbi,
            functionName: 'getHasValidKey',
            args: [addr as `0x${string}`],
          }),
        ]);

        const hasNFT = (balance as bigint) > 0n;
        if (!hasNFT) {
          out.push({ ...c, hasNFT: false, isActive: false });
          continue;
        }

        const isActive = hasValidKey as boolean;
        let expirationDate: Date | undefined;
        try {
          const tokenId = await readOpContract({
            address: c.address,
            abi: lockAbi,
            functionName: 'tokenOfOwnerByIndex',
            args: [addr as `0x${string}`, 0n],
          });
          const expiration = await readOpContract({
            address: c.address,
            abi: lockAbi,
            functionName: 'keyExpirationTimestampFor',
            args: [tokenId as bigint],
          });
          const expirationMs = Number(expiration as bigint) * 1000;
          expirationDate = new Date(expirationMs);
        } catch {
          // Validity still comes from Unlock's getHasValidKey result.
        }

        out.push({ ...c, hasNFT: true, isActive, expirationDate });
      }
      setResults(out);
      setCheckedAddress(addr);
      resolveEnsNames([addr]).then((names) => {
        setCheckedEns(names[addr.toLowerCase()] ?? null);
      });
    } catch {
      toast.error('Could not reach OP Mainnet. Please try again.');
    } finally {
      setChecking(false);
    }
  }

  function useMyWallet() {
    if (connectedAddress) {
      setInput(connectedAddress);
      check(connectedAddress);
    }
  }

  const totalVP = results
    ? results.reduce((sum, r) => sum + (r.isActive ? r.weight : 0), 0)
    : 0;
  const noneFound = results && results.every((r) => !r.hasNFT);

  return (
    <div id="membership-checker" className="scroll-mt-24 bg-foreground text-background rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] p-6">
      <h4 className="mb-1 text-background" style={{ fontFamily: 'var(--font-mono)', fontSize: '18px' }}>
        Check Membership Status
      </h4>
      <p className="text-sm text-background/60 mb-5">
        Verify if a wallet holds a valid Nucleus membership NFT and check its expiration date.
      </p>

      {/* Input row */}
      <div className="flex flex-col sm:flex-row gap-0 mb-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && check(input)}
          placeholder="Enter wallet address (0x…)"
          className="flex-1 bg-background/10 border border-background/30 rounded-tl-[4px] rounded-tr-none rounded-br-none rounded-bl-[4px] px-4 py-2.5 text-sm font-mono text-background placeholder:text-background/40 focus:outline-none focus:border-background/60 transition-colors"
        />
        <button
          onClick={() => check(input)}
          disabled={checking}
          className="shrink-0 bg-accent text-foreground border border-accent rounded-tl-none rounded-tr-none rounded-br-[24px] rounded-bl-none px-6 py-2.5 text-sm font-medium hover:bg-background hover:text-foreground hover:border-background transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {checking ? 'Checking…' : 'Check'}
        </button>
      </div>

      {connectedAddress && (
        <button
          onClick={useMyWallet}
          className="text-xs font-mono text-background/40 hover:text-background transition-colors mb-5 block"
        >
          Use my connected wallet
        </button>
      )}

      {/* Results */}
      {results && (
        <div className="mt-4 space-y-3">
          <p className="flex min-w-0 items-center gap-1 text-xs font-mono text-background/40 mb-4">
            <span className="shrink-0">Results for</span>
            <WalletIdentity
              address={checkedAddress}
              ensName={checkedEns}
              className="min-w-0"
              copyClassName="hover:bg-background hover:text-foreground"
            />
          </p>

          {results.map((r) => {
            const statusLabel = !r.hasNFT ? 'Not Owned' : r.isActive ? 'Active' : 'Expired';
            const borderColor = r.isActive ? 'border-[#27EF8C]/60' : 'border-background/20';
            return (
              <div key={r.key} className={`border ${borderColor} rounded-tl-[4px] rounded-tr-none rounded-br-[10px] rounded-bl-[4px] p-4`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className={`text-sm font-mono font-medium ${r.isActive ? 'text-[#27EF8C]' : 'text-background/50'}`}>
                      {r.label}
                    </p>
                    {r.hasNFT && r.expirationDate && (
                      <p className="text-xs font-mono text-background/40 mt-0.5">
                        {r.isActive ? 'Expires' : 'Expired'} {format(r.expirationDate, 'MMM d, yyyy')}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs font-mono px-2 py-0.5 rounded-[2px] ${
                      r.isActive
                        ? 'bg-[#27EF8C]/20 text-[#27EF8C]'
                        : 'bg-background/10 text-background/40'
                    }`}>
                      {statusLabel}{r.isActive ? ` · ${r.weight} VP` : ''}
                    </span>
                    <a
                      href={r.explorer}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-background/30 hover:text-background transition-colors"
                      aria-label={`View ${r.label} contract on Etherscan`}
                    >
                      <ArrowSquareOut weight="fill" className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}

          {noneFound ? (
            <p className="text-xs font-mono text-background/40 text-center pt-2">
              No ALANA Membership NFTs found for this address.
            </p>
          ) : (
            <div className="flex justify-between items-center pt-3 border-t border-background/10">
              <span className="text-xs font-mono text-background/50">Total Voting Power</span>
              <span className={`text-sm font-mono font-medium ${totalVP > 0 ? 'text-[#27EF8C]' : 'text-background/30'}`}>
                {totalVP} VP
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const author = {
  name: 'Stella Achenbach',
  role: 'Nucleus Guardian · Builder',
  bio: 'Stella is a creative strategist and community builder who brings structure and vision to The ALANA Project. As a Nucleus Guardian she initiated and led the build of the governance platform — from architecture and design to deployment — to give the community a sovereign, self-hosted space for collective decision-making.',
  linkedin: 'https://www.linkedin.com/in/stella-achenbach/',
  image: 'https://pink-quick-lizard-297.mypinata.cloud/ipfs/bafybeidm2g3gnn5zezkpajalnmkbc2mshoqdonyz3g2q2tqglzaqkpdx4i',
};

export function AboutPage() {
  return (
    <>
      <div className="min-h-screen bg-background">
        <main className="px-8 md:px-16 py-12 md:py-16 max-w-6xl mx-auto">

          {/* ── All sections ── */}
          <div className="space-y-16">

            <div className="max-w-2xl">
              <p className="text-xs font-mono uppercase tracking-wide text-foreground/60 mb-3">
                Platform overview
              </p>
              <h2>About ALANA Governance</h2>
              <p className="mt-4 text-muted-foreground text-[16px] md:text-[18px]">
                A sovereign, NFT-gated governance platform built for The ALANA Project community. Nucleus members vote on proposals using gasless off-chain signatures — no subscription, no third-party dependency, fully owned by the community.
              </p>
              <a
                href="#membership-checker"
                className="mt-6 inline-flex items-center justify-center h-10 px-8 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-[#27EF8C] border border-[#27EF8C] text-[#262424] font-semibold hover:bg-foreground hover:border-foreground hover:text-background"
              >
                Check Membership
              </a>
            </div>

            <div>
              <h3 className="mb-4">Why We Built This</h3>
              <p className="leading-relaxed text-[16px] md:text-[18px]">
                <a href="https://the-alana-project.xyz/" target="_blank" rel="noopener noreferrer" className="text-foreground underline hover:text-accent transition-colors">The ALANA Project</a> was previously using Snapshot.org for governance. It is a great tool, but premium features come at a subscription cost that is difficult to justify for a small, early-stage community. Rather than pay for access to our own governance, we chose to own it — using Snapshot Labs' open-source infrastructure as a foundation and building a platform that fits the ALANA community's exact needs.
              </p>
            </div>

            <div>
              <h3 className="mb-4">How It Works</h3>
              <p className="leading-relaxed text-[16px] md:text-[18px]">
                Voting is off-chain and gasless. When you cast a vote, your wallet signs a typed message (EIP-712) — no transaction is broadcast to the network. Signatures and proposals are stored in our own database and pinned to IPFS for permanence. Voting power is determined by your Nucleus membership tier, calculated live from OP Mainnet:
              </p>
              <ul className="mt-4 space-y-2 text-[16px] md:text-[18px]">
                <li className="flex gap-3 items-start">
                  <span className="inline-flex items-center justify-between w-28 font-mono text-sm shrink-0 mt-0.5 px-1.5 py-0.5 rounded-[2px]" style={{ background: '#FFDDB2', color: '#262424' }}>
                    Guardian
                    <a href="https://optimistic.etherscan.io/address/0x1093a86C1dcB9F8346ce7657C766802326598D8d" target="_blank" rel="noopener noreferrer" className="opacity-60 hover:opacity-100 transition-opacity" aria-label="View Guardian contract on OP Mainnet">
                      <ArrowSquareOut weight="fill" className="w-3 h-3" />
                    </a>
                  </span>
                  <span className="flex-1">300 voting power per valid membership key</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="inline-flex items-center justify-between w-28 font-mono text-sm shrink-0 mt-0.5 px-1.5 py-0.5 rounded-[2px]" style={{ background: '#DCC2FE', color: '#262424' }}>
                    Specialist
                    <a href="https://optimistic.etherscan.io/address/0xa6eeABe3f6999C08fEf8f0d44D7AaaB2D28042CD" target="_blank" rel="noopener noreferrer" className="opacity-60 hover:opacity-100 transition-opacity" aria-label="View Specialist contract on OP Mainnet">
                      <ArrowSquareOut weight="fill" className="w-3 h-3" />
                    </a>
                  </span>
                  <span className="flex-1">200 voting power per valid membership key</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="inline-flex items-center justify-between w-28 font-mono text-sm shrink-0 mt-0.5 px-1.5 py-0.5 rounded-[2px]" style={{ background: '#27EF8C', color: '#262424' }}>
                    Apprentice
                    <a href="https://optimistic.etherscan.io/address/0x89216a198344d198eA26325C400F8417b6dc9D8C" target="_blank" rel="noopener noreferrer" className="opacity-60 hover:opacity-100 transition-opacity" aria-label="View Apprentice contract on OP Mainnet">
                      <ArrowSquareOut weight="fill" className="w-3 h-3" />
                    </a>
                  </span>
                  <span className="flex-1">100 voting power per valid membership key</span>
                </li>
              </ul>
              <p className="mt-4 leading-relaxed text-[16px] md:text-[18px]">
                The $ALANA token will be added as an additional voting weight layer once deployed on OP Mainnet.
              </p>
            </div>

            <MembershipChecker />

            <div>
              <h3 className="mb-4">Inspired by Snapshot Labs</h3>
              <p className="leading-relaxed text-[16px] md:text-[18px] mb-4">
                This governance platform is built upon the infrastructure and protocol standards pioneered by{' '}
                <a
                  href="https://snapshot.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground underline hover:text-accent transition-colors"
                >
                  Snapshot Labs
                </a>
                , including the EIP-712 off-chain voting format and IPFS-backed proposal storage. Their work is released under the{' '}
                <span className="font-mono text-sm bg-muted px-1.5 py-0.5 rounded-[2px]">MIT License</span>
                , which permits use, modification, and distribution with attribution.
              </p>
              <a
                href="https://github.com/snapshot-labs"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center text-sm font-mono border border-foreground rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] px-4 py-2 hover:bg-foreground hover:text-background transition-colors"
              >
                Snapshot Labs on GitHub
              </a>
            </div>

            {/* ── Author ── */}
            <div>
              <h3 className="mb-6">Built by</h3>
              <div className="border border-foreground rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] p-6 flex flex-col sm:flex-row gap-5 items-start">
                <img
                  src={author.image}
                  alt={author.name}
                  className="w-16 h-16 rounded-full object-cover shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h4>{author.name}</h4>
                    <a
                      href={author.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted-foreground hover:text-accent transition-colors"
                      aria-label={`${author.name} on LinkedIn`}
                    >
                      <ArrowSquareOut weight="fill" className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <p className="text-sm font-mono text-accent mb-3">{author.role}</p>
                  <p className="text-sm text-muted-foreground leading-relaxed">{author.bio}</p>
                </div>
              </div>
            </div>

          </div>
        </main>
      </div>

      <Footer />
    </>
  );
}
