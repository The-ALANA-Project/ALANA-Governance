import { useReadContracts } from 'wagmi';
import { optimism } from '@reown/appkit/networks';
import { NFT_CONTRACTS, unlockKeyAbi } from '../config/web3';

export interface VotingPowerBreakdown {
  total: number;
  guardian: { hasKey: boolean; weight: number; contribution: number };
  specialist: { hasKey: boolean; weight: number; contribution: number };
  apprentice: { hasKey: boolean; weight: number; contribution: number };
}

export const DEFAULT_WEIGHTS = {
  guardianWeight: 300,
  specialistWeight: 200,
  apprenticeWeight: 100,
};

export function useVotingPower(
  address: `0x${string}` | undefined,
  weights = DEFAULT_WEIGHTS
) {
  const { data, isLoading } = useReadContracts({
    allowFailure: true,
    contracts: address
      ? [
          {
            address: NFT_CONTRACTS.guardian,
            abi: unlockKeyAbi,
            functionName: 'getHasValidKey',
            args: [address],
            chainId: optimism.id,
          },
          {
            address: NFT_CONTRACTS.specialist,
            abi: unlockKeyAbi,
            functionName: 'getHasValidKey',
            args: [address],
            chainId: optimism.id,
          },
          {
            address: NFT_CONTRACTS.apprentice,
            abi: unlockKeyAbi,
            functionName: 'getHasValidKey',
            args: [address],
            chainId: optimism.id,
          },
        ]
      : [],
    query: {
      enabled: Boolean(address),
      refetchInterval: 60_000,
      refetchOnWindowFocus: true,
      staleTime: 0,
    },
  });

  if (!address || !data) {
    return { breakdown: null as VotingPowerBreakdown | null, isLoading };
  }

  const [g, s, a] = data;
  const hasGuardian = g?.status === 'success' && g.result === true;
  const hasSpecialist = s?.status === 'success' && s.result === true;
  const hasApprentice = a?.status === 'success' && a.result === true;

  const breakdown: VotingPowerBreakdown = {
    total:
      (hasGuardian ? weights.guardianWeight : 0) +
      (hasSpecialist ? weights.specialistWeight : 0) +
      (hasApprentice ? weights.apprenticeWeight : 0),
    guardian: {
      hasKey: hasGuardian,
      weight: weights.guardianWeight,
      contribution: hasGuardian ? weights.guardianWeight : 0,
    },
    specialist: {
      hasKey: hasSpecialist,
      weight: weights.specialistWeight,
      contribution: hasSpecialist ? weights.specialistWeight : 0,
    },
    apprentice: {
      hasKey: hasApprentice,
      weight: weights.apprenticeWeight,
      contribution: hasApprentice ? weights.apprenticeWeight : 0,
    },
  };

  return { breakdown, isLoading };
}
