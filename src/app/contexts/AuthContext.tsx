import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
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
  // Dev-only override: set non-null to force a role, null to use on-chain result.
  devRoleOverride: UserRole | null;
  setDevRoleOverride: (role: UserRole | null) => void;
  // Dev-only: bypass wallet connection entirely
  devModeEnabled: boolean;
  setDevModeEnabled: (enabled: boolean) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEV_OVERRIDE_KEY = 'alana-dev-role-override';
const DEV_MODE_KEY = 'alana-dev-mode-enabled';
const DEV_MOCK_ADDRESS = '0x1234567890123456789012345678901234567890' as `0x${string}`;

export function AuthProvider({ children }: { children: ReactNode }) {
  const { address: walletAddress, isConnected: walletConnected } = useAccount();

  const [devRoleOverride, setDevRoleOverrideState] = useState<UserRole | null>(null);
  const [devModeEnabled, setDevModeEnabledState] = useState(false);

  // Use dev mode values if enabled in dev environment
  const address = (import.meta.env.DEV && devModeEnabled) ? DEV_MOCK_ADDRESS : walletAddress;
  const isConnected = (import.meta.env.DEV && devModeEnabled) ? true : walletConnected;

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const savedRole = localStorage.getItem(DEV_OVERRIDE_KEY) as UserRole | null;
    if (savedRole && ['visitor', 'apprentice', 'specialist', 'guardian'].includes(savedRole)) {
      setDevRoleOverrideState(savedRole);
    }
    const savedDevMode = localStorage.getItem(DEV_MODE_KEY) === 'true';
    setDevModeEnabledState(savedDevMode);
  }, []);

  const setDevRoleOverride = (newRole: UserRole | null) => {
    if (!import.meta.env.DEV) return;
    setDevRoleOverrideState(newRole);
    if (newRole) localStorage.setItem(DEV_OVERRIDE_KEY, newRole);
    else localStorage.removeItem(DEV_OVERRIDE_KEY);
  };

  const setDevModeEnabled = (enabled: boolean) => {
    if (!import.meta.env.DEV) return;
    setDevModeEnabledState(enabled);
    localStorage.setItem(DEV_MODE_KEY, String(enabled));
    // Auto-enable guardian role when dev mode is enabled
    if (enabled && !devRoleOverride) {
      setDevRoleOverride('guardian');
    }
  };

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

  const usingDevOverride = import.meta.env.DEV && devRoleOverride !== null;
  const role: UserRole = usingDevOverride ? devRoleOverride : onChainRole;
  const isAuthenticated =
    role !== 'visitor' &&
    (usingDevOverride || (isConnected && !isReading && !membershipCheckFailed));
  const isLoading = isConnected && isReading && !usingDevOverride;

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
        devRoleOverride,
        setDevRoleOverride,
        devModeEnabled,
        setDevModeEnabled,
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
  devRoleOverride: null,
  setDevRoleOverride: () => {},
  devModeEnabled: false,
  setDevModeEnabled: () => {},
};

export function useAuth() {
  const context = useContext(AuthContext);
  return context ?? AUTH_FALLBACK;
}
