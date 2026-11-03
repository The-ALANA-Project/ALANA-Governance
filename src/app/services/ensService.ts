const ensCache = new Map<string, string | null>();
const ENS_RESOLVER = 'https://api.ensideas.com/ens/resolve';

async function resolveVerifiedEnsName(address: `0x${string}`): Promise<string | null> {
  const normalizedAddress = address.toLowerCase();
  if (ensCache.has(normalizedAddress)) return ensCache.get(normalizedAddress) ?? null;

  try {
    const reverseResponse = await fetch(`${ENS_RESOLVER}/${encodeURIComponent(address)}`);
    if (!reverseResponse.ok) {
      ensCache.set(normalizedAddress, null);
      return null;
    }
    const reverse = await reverseResponse.json();
    if (
      typeof reverse?.name !== 'string' ||
      typeof reverse?.address !== 'string' ||
      reverse.address.toLowerCase() !== normalizedAddress
    ) {
      ensCache.set(normalizedAddress, null);
      return null;
    }

    const forwardResponse = await fetch(`${ENS_RESOLVER}/${encodeURIComponent(reverse.name)}`);
    const forward = forwardResponse.ok ? await forwardResponse.json() : null;
    const verifiedName =
      typeof forward?.address === 'string' &&
      forward.address.toLowerCase() === normalizedAddress
        ? reverse.name
        : null;
    ensCache.set(normalizedAddress, verifiedName);
    return verifiedName;
  } catch {
    return null;
  }
}

export async function resolveEnsNames(addresses: string[]): Promise<Record<string, string>> {
  const uniqueAddresses = Array.from(new Set(addresses.map((address) => address.toLowerCase())))
    .filter((address): address is `0x${string}` => /^0x[a-f0-9]{40}$/.test(address));
  const resolved: Record<string, string> = {};

  for (let index = 0; index < uniqueAddresses.length; index += 4) {
    const batch = uniqueAddresses.slice(index, index + 4);
    const names = await Promise.all(batch.map((address) => resolveVerifiedEnsName(address)));
    batch.forEach((address, batchIndex) => {
      const name = names[batchIndex];
      if (name) resolved[address] = name;
    });
  }

  return resolved;
}
