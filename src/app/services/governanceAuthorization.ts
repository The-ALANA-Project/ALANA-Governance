import { keccak256, toBytes } from 'viem';
import { GovernanceAuthorization } from '../types/governance';

export const GOVERNANCE_DOMAIN = {
  name: 'ALANA Governance',
  version: '1',
  chainId: 10,
} as const;

export const ACTION_TYPES = {
  GovernanceAction: [
    { name: 'action', type: 'string' },
    { name: 'actor', type: 'address' },
    { name: 'payloadHash', type: 'bytes32' },
    { name: 'timestamp', type: 'uint256' },
  ],
} as const;

export function hashGovernancePayload(payload: object) {
  return keccak256(toBytes(JSON.stringify(payload)));
}

export async function authorizeGovernanceAction(
  signTypedDataAsync: (parameters: any) => Promise<`0x${string}`>,
  action: string,
  actor: `0x${string}`,
  payload: object,
): Promise<GovernanceAuthorization> {
  const timestamp = Date.now();
  const signature = await signTypedDataAsync({
    domain: GOVERNANCE_DOMAIN,
    types: ACTION_TYPES,
    primaryType: 'GovernanceAction',
    message: {
      action,
      actor,
      payloadHash: hashGovernancePayload(payload),
      timestamp: BigInt(timestamp),
    },
  });

  return { actor, timestamp, signature };
}
