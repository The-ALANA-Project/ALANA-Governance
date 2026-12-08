import { createContext, useContext, ReactNode } from 'react';
import { useAccount, useReadContracts } from 'wagmi';
import { optimism } from '@reown/appkit/networks';
import { NFT_CONTRACTS, unlockKeyAbi } from '../config/web3';

export type UserRole = 'visitor' | 'apprentice' | 'specialist' | 'guardian';

interface AuthContextType {
  role: UserRole;
  address: `0x${string}` | undefined;
  isAuthenticated: boolean;
  isConnected: boolean;
  isLoading: boolean;
  hasRole: (requiredRole: UserRole | UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { address: walletAddress, isConnected: walletConnected } = useAccount();

  const address = walletAddress;
  const isConnected = walletConnected;

  const { data, isLoading: isReading, isError: membershipCheckFailed } = useReadContracts({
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

  let onChainRole: UserRole = 'visitor';
  if (address && data) {
    const [guardian, specialist, apprentice] = data;
    if (guardian?.status === 'success' && guardian.result === true) onChainRole = 'guardian';
    else if (specialist?.status === 'success' && specialist.result === true) onChainRole = 'specialist';
    else if (apprentice?.status === 'success' && apprentice.result === true) onChainRole = 'apprentice';
  }

  const role: UserRole = onChainRole;
  const isAuthenticated =
    role !== 'visitor' && isConnected && !isReading && !membershipCheckFailed;
  const isLoading = isConnected && isReading;

  const hasRole = (requiredRole: UserRole | UserRole[]) => {
    if (Array.isArray(requiredRole)) return requiredRole.includes(role);
    const hierarchy: Record<UserRole, number> = {
      visitor: 0,
      apprentice: 1,
      specialist: 2,
      guardian: 3,
    };
    return hierarchy[role] >= hierarchy[requiredRole];
  };

  return (
    <AuthContext.Provider
      value={{
        role,
        address,
        isAuthenticated,
        isConnected,
        isLoading,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

const AUTH_FALLBACK: AuthContextType = {
  role: 'visitor',
  address: undefined,
  isAuthenticated: false,
  isConnected: false,
  isLoading: false,
  hasRole: () => false,
};

export function useAuth() {
  const context = useContext(AuthContext);
  return context ?? AUTH_FALLBACK;
}
