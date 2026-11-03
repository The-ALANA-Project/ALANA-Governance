import { Copy } from '@phosphor-icons/react';
import { toast } from 'sonner';

interface WalletIdentityProps {
  address: string;
  ensName?: string | null;
  className?: string;
  labelClassName?: string;
  copyClassName?: string;
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function WalletIdentity({
  address,
  ensName,
  className = '',
  labelClassName = '',
  copyClassName = '',
}: WalletIdentityProps) {
  async function copyAddress(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(address);
      toast.success('Wallet address copied.');
    } catch {
      toast.error('Could not copy the wallet address.');
    }
  }

  return (
    <span className={`inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle ${className}`}>
      <span className={`min-w-0 truncate font-mono ${labelClassName}`} title={address}>
        {ensName ?? shortAddress(address)}
      </span>
      <button
        type="button"
        onClick={copyAddress}
        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-current opacity-60 hover:opacity-100 ${
          copyClassName || 'hover:bg-foreground hover:text-background'
        }`}
        aria-label={`Copy wallet address ${address}`}
        title="Copy wallet address"
      >
        <Copy size={14} aria-hidden="true" />
      </button>
    </span>
  );
}
