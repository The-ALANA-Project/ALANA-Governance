import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import {
  createPublicClient,
  http,
  keccak256,
  recoverTypedDataAddress,
  toBytes,
} from "npm:viem@2.52.0";
import { optimism } from "npm:viem@2.52.0/chains";
import * as kv from "./kv_store.tsx";

const app = new Hono();
const governanceClient = createPublicClient({
  chain: optimism,
  transport: http("https://mainnet.optimism.io"),
});

const NFT_CONTRACTS = {
  guardian: "0x1093a86C1dcB9F8346ce7657C766802326598D8d",
  specialist: "0xa6eeABe3f6999C08fEf8f0d44D7AaaB2D28042CD",
  apprentice: "0x89216a198344d198eA26325C400F8417b6dc9D8C",
} as const;

const unlockKeyAbi = [{
  inputs: [{ name: "_user", type: "address" }],
  name: "getHasValidKey",
  outputs: [{ name: "", type: "bool" }],
  stateMutability: "view",
  type: "function",
}] as const;

const GOVERNANCE_DOMAIN = {
  name: "ALANA Governance",
  version: "1",
  chainId: 10,
} as const;

const ACTION_TYPES = {
  GovernanceAction: [
    { name: "action", type: "string" },
    { name: "actor", type: "address" },
    { name: "payloadHash", type: "bytes32" },
    { name: "timestamp", type: "uint256" },
  ],
} as const;

const MAX_SIGNATURE_AGE_MS = 5 * 60 * 1000;
const MAX_BODY_LENGTH = 100_000;

app.use("*", logger(console.log));
app.use(
  "/*",
  cors({
    origin: (origin) => {
      const isAllowed =
        origin === "https://governance.the-alana-project.xyz" ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        /^https:\/\/[a-z0-9-]+\.figma\.site$/.test(origin);
      return isAllowed ? origin : "https://governance.the-alana-project.xyz";
    },
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

app.get("/alana-governance/health", (c) => c.json({ status: "ok" }));

// ── Settings ──────────────────────────────────────────────────────────────────

const DEFAULT_SETTINGS = {
  votingDelayHours: 24,
  votingPeriodDays: 6,
  quorum: 500,
  defaultVoteType: "single-choice",
  guardianWeight: 300,
  specialistWeight: 200,
  apprenticeWeight: 100,
  alanaTokenEnabled: false,
  alanaTokenAddress: "",
  alanaTokenWeight: 1,
};

async function getMembership(address: `0x${string}`, settings: any = DEFAULT_SETTINGS) {
  const [guardian, specialist, apprentice] = await Promise.all([
    governanceClient.readContract({ address: NFT_CONTRACTS.guardian, abi: unlockKeyAbi, functionName: "getHasValidKey", args: [address] }),
    governanceClient.readContract({ address: NFT_CONTRACTS.specialist, abi: unlockKeyAbi, functionName: "getHasValidKey", args: [address] }),
    governanceClient.readContract({ address: NFT_CONTRACTS.apprentice, abi: unlockKeyAbi, functionName: "getHasValidKey", args: [address] }),
  ]);
  return {
    guardian,
    specialist,
    apprentice,
    votingPower:
      (guardian ? settings.guardianWeight : 0) +
      (specialist ? settings.specialistWeight : 0) +
      (apprentice ? settings.apprenticeWeight : 0),
  };
}

async function verifyAction(action: string, payload: object, authorization: any, guardianOnly = false) {
  if (!authorization?.actor || !authorization?.signature || !Number.isFinite(authorization?.timestamp)) {
    throw new Error("A signed authorization is required");
  }
  if (Math.abs(Date.now() - authorization.timestamp) > MAX_SIGNATURE_AGE_MS) {
    throw new Error("Authorization expired");
  }
  const actor = authorization.actor as `0x${string}`;
  const recovered = await recoverTypedDataAddress({
    domain: GOVERNANCE_DOMAIN,
    types: ACTION_TYPES,
    primaryType: "GovernanceAction",
    message: {
      action,
      actor,
      payloadHash: keccak256(toBytes(JSON.stringify(payload))),
      timestamp: BigInt(authorization.timestamp),
    },
    signature: authorization.signature,
  });
  if (recovered.toLowerCase() !== actor.toLowerCase()) throw new Error("Invalid authorization signature");

  const settings = (await kv.get("alana:gov:settings")) ?? DEFAULT_SETTINGS;
  const membership = await getMembership(actor, settings);
  if (guardianOnly ? !membership.guardian : membership.votingPower <= 0) {
    throw new Error(guardianOnly ? "A valid Guardian membership is required" : "A valid Nucleus membership is required");
  }
  return { actor: actor.toLowerCase(), membership };
}

app.get("/alana-governance/settings", async (c) => {
  const settings = await kv.get("alana:gov:settings");
  return c.json(settings ?? DEFAULT_SETTINGS);
});

app.put("/alana-governance/settings", async (c) => {
  const { payload: updates, authorization } = await c.req.json();
  try {
    await verifyAction("update-settings", updates, authorization, true);
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "Unauthorized" }, 401);
  }
  if (!updates || typeof updates !== "object") return c.json({ error: "Invalid settings payload" }, 400);
  const current = (await kv.get("alana:gov:settings")) ?? DEFAULT_SETTINGS;
  const merged = {
    ...current,
    votingDelayHours: Math.min(168, Math.max(0, Number(updates.votingDelayHours))),
    votingPeriodDays: Math.min(30, Math.max(1, Number(updates.votingPeriodDays))),
    quorum: Math.max(1, Number(updates.quorum)),
    defaultVoteType: ["single-choice", "approval", "weighted"].includes(updates.defaultVoteType)
      ? updates.defaultVoteType
      : (current as any).defaultVoteType,
    guardianWeight: Math.max(1, Number(updates.guardianWeight)),
    specialistWeight: Math.max(1, Number(updates.specialistWeight)),
    apprenticeWeight: Math.max(1, Number(updates.apprenticeWeight)),
    alanaTokenEnabled: Boolean(updates.alanaTokenEnabled),
    alanaTokenAddress: typeof updates.alanaTokenAddress === "string" ? updates.alanaTokenAddress.slice(0, 42) : "",
    alanaTokenWeight: Math.max(1, Number(updates.alanaTokenWeight)),
  };
  if (Object.values(merged).some((value) => typeof value === "number" && !Number.isFinite(value))) {
    return c.json({ error: "Settings contain invalid numeric values" }, 400);
  }
  await kv.set("alana:gov:settings", merged);
  return c.json(merged);
});

// ── Proposals ─────────────────────────────────────────────────────────────────

function makeProposalId(): string {
  return `gov_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

function computeScores(votes: any[], choices: string[], voteType: string): number[] {
  const scores = new Array(choices.length).fill(0);
  for (const vote of votes) {
    if (voteType === "single-choice") {
      const idx = vote.choice as number;
      if (idx >= 0 && idx < choices.length) scores[idx] += vote.votingPower;
    } else if (voteType === "approval") {
      const idxs = vote.choice as number[];
      if (Array.isArray(idxs)) {
        for (const idx of idxs) {
          if (idx >= 0 && idx < choices.length) scores[idx] += vote.votingPower;
        }
      }
    } else if (voteType === "weighted") {
      const weights = vote.choice as Record<number, number>;
      const total = Object.values(weights as Record<string, number>).reduce((s: number, v: number) => s + v, 0);
      if (total > 0) {
        for (const [k, w] of Object.entries(weights as Record<string, number>)) {
          const idx = Number(k);
          if (idx >= 0 && idx < choices.length) scores[idx] += vote.votingPower * (w / total);
        }
      }
    }
  }
  return scores;
}

function buildResult(proposal: any, votes: any[]): any {
  const now = Date.now();
  let status = "active";
  if (proposal.start > now) status = "pending";
  else if (proposal.end < now) status = "closed";
  const scores = computeScores(votes, proposal.choices, proposal.voteType);
  const scoresTotal = scores.reduce((s: number, v: number) => s + v, 0);
  return {
    proposal,
    status,
    votes: votes.map(({ signature: _signature, ...vote }) => vote),
    scores,
    scoresTotal,
    quorumReached: scoresTotal >= (proposal.quorum ?? DEFAULT_SETTINGS.quorum),
  };
}

async function getProposalVotes(id: string): Promise<any[]> {
  const legacyVotes: any[] = (await kv.get(`alana:gov:votes:${id}`)) ?? [];
  const individualVotes: any[] = (await kv.getByPrefix(`alana:gov:vote:${id}:`)) ?? [];
  const byVoter = new Map<string, any>();
  for (const vote of [...legacyVotes, ...individualVotes]) {
    if (typeof vote?.voter === "string") byVoter.set(vote.voter.toLowerCase(), vote);
  }
  return Array.from(byVoter.values());
}

app.get("/alana-governance/proposals", async (c) => {
  const proposals: any[] = (await kv.getByPrefix("alana:gov:proposal:")) ?? [];
  proposals.sort((a: any, b: any) => b.createdAt - a.createdAt);
  return c.json(proposals);
});

app.get("/alana-governance/proposals/:id", async (c) => {
  const id = c.req.param("id");
  const proposal = await kv.get(`alana:gov:proposal:${id}`);
  if (!proposal) return c.json({ error: "Proposal not found" }, 404);
  const votes = await getProposalVotes(id);
  return c.json(buildResult(proposal, votes));
});

app.get("/alana-governance/leaderboard", async (c) => {
  const now = Date.now();
  const proposals: any[] = ((await kv.getByPrefix("alana:gov:proposal:")) ?? [])
    .filter((proposal: any) => proposal.start <= now);
  const voterMap = new Map<string, {
    proposalIds: Set<string>;
    votingPowerCast: number;
    firstVote: number;
    lastVote: number;
  }>();
  let totalVotes = 0;

  for (const proposal of proposals) {
    const votes = await getProposalVotes(proposal.id);
    for (const vote of votes) {
      if (typeof vote.voter !== "string" || !Number.isFinite(vote.timestamp)) continue;
      totalVotes++;
      const address = vote.voter.toLowerCase();
      const existing = voterMap.get(address) ?? {
        proposalIds: new Set<string>(),
        votingPowerCast: 0,
        firstVote: vote.timestamp,
        lastVote: vote.timestamp,
      };
      existing.proposalIds.add(proposal.id);
      existing.votingPowerCast += Number(vote.votingPower) || 0;
      existing.firstVote = Math.min(existing.firstVote, vote.timestamp);
      existing.lastVote = Math.max(existing.lastVote, vote.timestamp);
      voterMap.set(address, existing);
    }
  }

  const voters = Array.from(voterMap.entries())
    .map(([address, voter]) => ({
      address,
      proposalsVoted: voter.proposalIds.size,
      participationRate: proposals.length > 0 ? (voter.proposalIds.size / proposals.length) * 100 : 0,
      votingPowerCast: voter.votingPowerCast,
      firstVote: voter.firstVote,
      lastVote: voter.lastVote,
    }))
    .sort((a, b) =>
      b.proposalsVoted - a.proposalsVoted ||
      b.votingPowerCast - a.votingPowerCast ||
      b.lastVote - a.lastVote
    );

  return c.json({ voters, totalProposals: proposals.length, totalVotes, generatedAt: now });
});

function validateProposalContent(body: any): string | null {
  if (!body || typeof body !== "object") return "Proposal content is invalid";
  if (
    typeof body.title !== "string" ||
    !body.title.trim() ||
    body.title.trim().length > 140 ||
    typeof body.body !== "string" ||
    body.body.length > MAX_BODY_LENGTH ||
    !Array.isArray(body.choices) ||
    body.choices.length < 2 ||
    body.choices.length > 8 ||
    body.choices.some((choice: unknown) => typeof choice !== "string" || !choice.trim() || choice.length > 200)
  ) return "Proposal content is invalid";
  return null;
}

app.post("/alana-governance/proposals", async (c) => {
  const { payload: body, authorization } = await c.req.json();
  let actor: string;
  try {
    ({ actor } = await verifyAction("create-proposal", body, authorization));
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "Unauthorized" }, 401);
  }
  if (!body.title || !body.author || !body.choices?.length) {
    return c.json({ error: "title, author and choices are required" }, 400);
  }
  if (actor !== String(body.author).toLowerCase()) return c.json({ error: "Author must match the signing wallet" }, 403);
  const invalid = validateProposalContent(body);
  if (invalid) return c.json({ error: invalid }, 400);
  const settings = (await kv.get("alana:gov:settings")) ?? DEFAULT_SETTINGS;
  const now = Date.now();
  const start = body.start ?? now + (settings as any).votingDelayHours * 3600 * 1000;
  const end = body.end ?? start + (settings as any).votingPeriodDays * 86400 * 1000;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return c.json({ error: "Invalid voting period" }, 400);
  }
  const id = makeProposalId();
  const proposal = {
    id,
    title: body.title.trim(),
    body: body.body ?? "",
    ipfsHash: body.ipfsHash,
    author: actor,
    choices: body.choices.map((choice: string) => choice.trim()),
    voteType: ["single-choice", "approval", "weighted"].includes(body.voteType)
      ? body.voteType
      : (settings as any).defaultVoteType ?? "single-choice",
    start,
    end,
    quorum: body.quorum ?? (settings as any).quorum,
    createdAt: now,
  };
  await kv.set(`alana:gov:proposal:${id}`, proposal);
  await kv.set(`alana:gov:votes:${id}`, []);
  return c.json(proposal, 201);
});

// Authors may edit or delete their own proposal until voting starts.
async function loadEditableProposal(id: string, actor: string) {
  const existing: any = await kv.get(`alana:gov:proposal:${id}`);
  if (!existing) return { error: "Proposal not found", status: 404 as const };
  if (existing.isSnapshot) return { error: "Imported Snapshot proposals cannot be changed", status: 403 as const };
  if (String(existing.author).toLowerCase() !== actor) {
    return { error: "Only the author can change this proposal", status: 403 as const };
  }
  if (existing.start <= Date.now()) {
    return { error: "Voting has started, so this proposal can no longer be changed", status: 409 as const };
  }
  return { existing };
}

app.put("/alana-governance/proposals/:id", async (c) => {
  const id = c.req.param("id");
  const { payload: body, authorization } = await c.req.json();
  let actor: string;
  try {
    ({ actor } = await verifyAction("update-proposal", body, authorization));
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "Unauthorized" }, 401);
  }
  if (!body || body.id !== id) return c.json({ error: "Proposal id mismatch" }, 400);
  const loaded = await loadEditableProposal(id, actor);
  if ("error" in loaded) return c.json({ error: loaded.error }, loaded.status);
  const invalid = validateProposalContent(body);
  if (invalid) return c.json({ error: invalid }, 400);

  const now = Date.now();
  const { start, end } = body;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return c.json({ error: "Invalid voting period" }, 400);
  }
  if (start <= now) return c.json({ error: "Voting must start in the future" }, 400);

  const settings = (await kv.get("alana:gov:settings")) ?? DEFAULT_SETTINGS;
  const updated = {
    ...loaded.existing,
    title: body.title.trim(),
    body: body.body,
    ipfsHash: typeof body.ipfsHash === "string" && body.ipfsHash ? body.ipfsHash : undefined,
    choices: body.choices.map((choice: string) => choice.trim()),
    voteType: ["single-choice", "approval", "weighted"].includes(body.voteType)
      ? body.voteType
      : loaded.existing.voteType ?? (settings as any).defaultVoteType ?? "single-choice",
    start,
    end,
    updatedAt: now,
  };
  await kv.set(`alana:gov:proposal:${id}`, updated);
  return c.json(updated);
});

app.delete("/alana-governance/proposals/:id", async (c) => {
  const id = c.req.param("id");
  const { payload: body, authorization } = await c.req.json();
  let actor: string;
  try {
    ({ actor } = await verifyAction("delete-proposal", body, authorization));
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "Unauthorized" }, 401);
  }
  if (!body || body.id !== id) return c.json({ error: "Proposal id mismatch" }, 400);
  const loaded = await loadEditableProposal(id, actor);
  if ("error" in loaded) return c.json({ error: loaded.error }, loaded.status);
  await kv.del(`alana:gov:proposal:${id}`);
  await kv.del(`alana:gov:votes:${id}`);
  return c.json({ deleted: true });
});

// ── Votes ─────────────────────────────────────────────────────────────────────

app.post("/alana-governance/proposals/:id/votes", async (c) => {
  const id = c.req.param("id");
  const proposal = await kv.get(`alana:gov:proposal:${id}`);
  if (!proposal) return c.json({ error: "Proposal not found" }, 404);

  const now = Date.now();
  if ((proposal as any).start > now) return c.json({ error: "Voting has not started yet" }, 400);
  if ((proposal as any).end < now) return c.json({ error: "Voting has ended" }, 400);

  const body = await c.req.json();
  if (!body.voter || body.choice === undefined || !body.signature || !Number.isFinite(body.timestamp)) {
    return c.json({ error: "voter, choice, timestamp and signature are required" }, 400);
  }
  if (Math.abs(now - body.timestamp) > MAX_SIGNATURE_AGE_MS) return c.json({ error: "Vote signature expired" }, 400);

  const choicesLength = (proposal as any).choices.length;
  const voteType = (proposal as any).voteType;
  const validChoice =
    (voteType === "single-choice" && Number.isInteger(body.choice) && body.choice >= 0 && body.choice < choicesLength) ||
    (voteType === "approval" && Array.isArray(body.choice) && body.choice.length > 0 &&
      body.choice.every((choice: unknown) => Number.isInteger(choice) && Number(choice) >= 0 && Number(choice) < choicesLength)) ||
    (voteType === "weighted" && body.choice && typeof body.choice === "object" && !Array.isArray(body.choice) &&
      Object.entries(body.choice).length > 0 &&
      Object.entries(body.choice).every(([key, value]) =>
        Number.isInteger(Number(key)) && Number(key) >= 0 && Number(key) < choicesLength &&
        Number.isFinite(Number(value)) && Number(value) > 0
      ));
  if (!validChoice) return c.json({ error: "Invalid vote choice" }, 400);

  let recovered: string;
  try {
    recovered = await recoverTypedDataAddress({
      domain: GOVERNANCE_DOMAIN,
      types: {
        Vote: [
          { name: "proposalId", type: "string" },
          { name: "choice", type: "string" },
          { name: "voter", type: "address" },
          { name: "timestamp", type: "uint256" },
        ],
      },
      primaryType: "Vote",
      message: {
        proposalId: id,
        choice: JSON.stringify(body.choice),
        voter: body.voter,
        timestamp: BigInt(body.timestamp),
      },
      signature: body.signature,
    });
  } catch {
    return c.json({ error: "Invalid vote signature" }, 401);
  }
  if (recovered.toLowerCase() !== body.voter.toLowerCase()) return c.json({ error: "Vote signature does not match voter" }, 401);

  let membership;
  try {
    const settings = (await kv.get("alana:gov:settings")) ?? DEFAULT_SETTINGS;
    membership = await getMembership(body.voter, settings);
  } catch {
    return c.json({ error: "Unable to verify membership on OP Mainnet" }, 503);
  }
  if (membership.votingPower <= 0) return c.json({ error: "A valid Nucleus membership is required" }, 403);

  const votes = await getProposalVotes(id);
  const alreadyVoted = votes.find((v: any) => v.voter.toLowerCase() === body.voter.toLowerCase());
  if (alreadyVoted) return c.json({ error: "Already voted" }, 409);

  const vote = {
    proposalId: id,
    voter: body.voter.toLowerCase(),
    choice: body.choice,
    votingPower: membership.votingPower,
    signature: body.signature,
    timestamp: body.timestamp,
  };
  await kv.set(`alana:gov:vote:${id}:${vote.voter}`, vote);
  const { signature: _signature, ...publicVote } = vote;
  return c.json(publicVote, 201);
});

// ── IPFS Pinning ──────────────────────────────────────────────────────────────

app.post("/alana-governance/ipfs/pin", async (c) => {
  const { payload: content, authorization } = await c.req.json();
  try {
    await verifyAction("pin-content", content, authorization);
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "Unauthorized" }, 401);
  }
  if (!content || JSON.stringify(content).length > MAX_BODY_LENGTH) return c.json({ error: "Content is too large" }, 413);
  const jwt = Deno.env.get("PINATA_GOV_JWT");
  if (!jwt) return c.json({ error: "Pinata JWT not configured" }, 500);

  const res = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${jwt}`,
    },
    body: JSON.stringify({
      pinataContent: content,
      pinataMetadata: { name: `alana-governance-${Date.now()}` },
    }),
  });

  if (!res.ok) {
    console.error("Pinata error:", await res.text());
    return c.json({ error: "Failed to pin content" }, 502);
  }

  const data = await res.json();
  return c.json({ ipfsHash: data.IpfsHash });
});

// ── Image upload (proposal descriptions) ──────────────────────────────────────

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

function matchesImageSignature(bytes: Uint8Array, mimeType: string): boolean {
  const startsWith = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (mimeType === "image/png") return startsWith(0x89, 0x50, 0x4e, 0x47);
  if (mimeType === "image/jpeg") return startsWith(0xff, 0xd8, 0xff);
  if (mimeType === "image/gif") return startsWith(0x47, 0x49, 0x46, 0x38);
  if (mimeType === "image/webp") {
    return startsWith(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  }
  return false;
}

app.post("/alana-governance/ipfs/upload", async (c) => {
  const { payload, data, authorization } = await c.req.json();
  try {
    await verifyAction("upload-image", payload, authorization);
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "Unauthorized" }, 401);
  }
  if (
    !payload ||
    typeof payload.filename !== "string" ||
    !IMAGE_TYPES.includes(payload.mimeType) ||
    typeof payload.sha256 !== "string" ||
    !Number.isFinite(payload.size) ||
    typeof data !== "string"
  ) return c.json({ error: "Invalid image upload" }, 400);
  if (payload.size > MAX_IMAGE_BYTES) return c.json({ error: "Image is too large (2 MB maximum)" }, 413);

  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
  } catch {
    return c.json({ error: "Invalid image data" }, 400);
  }
  if (bytes.length !== payload.size || bytes.length > MAX_IMAGE_BYTES) {
    return c.json({ error: "Image size mismatch" }, 400);
  }
  if (!matchesImageSignature(bytes, payload.mimeType)) {
    return c.json({ error: "File content does not match its image type" }, 400);
  }
  // The signed payload commits to the exact file bytes.
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (sha256 !== payload.sha256.toLowerCase()) return c.json({ error: "Image checksum mismatch" }, 400);

  const jwt = Deno.env.get("PINATA_GOV_JWT");
  if (!jwt) return c.json({ error: "Pinata JWT not configured" }, 500);

  const form = new FormData();
  form.append("file", new Blob([bytes], { type: payload.mimeType }), payload.filename.slice(0, 100));
  form.append("pinataMetadata", JSON.stringify({ name: `alana-governance-image-${Date.now()}` }));
  const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: form,
  });
  if (!res.ok) {
    console.error("Pinata image error:", await res.text());
    return c.json({ error: "Failed to upload image" }, 502);
  }
  const result = await res.json();
  return c.json({ ipfsHash: result.IpfsHash });
});

// ── Snapshot Import ───────────────────────────────────────────────────────────

const SNAPSHOT_SPACE = "the-alana-project.eth";
const SNAPSHOT_HUB = "https://hub.snapshot.org/graphql";

const VOTE_TYPE_MAP: Record<string, string> = {
  "single-choice": "single-choice",
  "approval": "approval",
  "weighted": "weighted",
  "quadratic": "weighted",
  "ranked-choice": "single-choice",
  "basic": "single-choice",
};

async function runSnapshotImport(): Promise<{ imported: number; skipped: number; error?: string }> {
  let proposalsData: any;
  try {
    const res = await fetch(SNAPSHOT_HUB, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query {
          proposals(
            first: 100,
            where: { space: "${SNAPSHOT_SPACE}" },
            orderBy: "created",
            orderDirection: desc
          ) {
            id title body choices type start end author scores scores_total state
          }
        }`,
      }),
    });
    if (!res.ok) return { imported: 0, skipped: 0, error: "Failed to reach Snapshot hub" };
    proposalsData = await res.json();
  } catch {
    return { imported: 0, skipped: 0, error: "Network error reaching Snapshot hub" };
  }

  const snapshotProposals: any[] = proposalsData?.data?.proposals ?? [];
  let imported = 0;
  let skipped = 0;

  for (const sp of snapshotProposals) {
    const key = `alana:gov:proposal:snapshot-${sp.id}`;
    const exists = await kv.get(key);
    if (exists) { skipped++; continue; }

    const proposal = {
      id: `snapshot-${sp.id}`,
      title: sp.title,
      body: sp.body ?? "",
      author: sp.author,
      choices: sp.choices ?? ["For", "Against", "Abstain"],
      voteType: VOTE_TYPE_MAP[sp.type] ?? "single-choice",
      start: sp.start * 1000,
      end: sp.end * 1000,
      quorum: DEFAULT_SETTINGS.quorum,
      createdAt: sp.start * 1000,
      isSnapshot: true,
      snapshotId: sp.id,
    };

    await kv.set(key, proposal);

    try {
      const votesRes = await fetch(SNAPSHOT_HUB, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `query {
            votes(first: 1000, where: { proposal: "${sp.id}" }) {
              voter choice vp created
            }
          }`,
        }),
      });
      if (votesRes.ok) {
        const votesData = await votesRes.json();
        const svotes: any[] = votesData?.data?.votes ?? [];
        const votes = svotes.map((v: any) => ({
          proposalId: `snapshot-${sp.id}`,
          voter: v.voter.toLowerCase(),
          choice: typeof v.choice === "number" ? v.choice - 1 : v.choice,
          votingPower: v.vp ?? 0,
          signature: "snapshot-import",
          timestamp: v.created * 1000,
        }));
        await kv.set(`alana:gov:votes:snapshot-${sp.id}`, votes);
      }
    } catch { /* votes are optional */ }

    imported++;
  }

  return { imported, skipped };
}

app.post("/alana-governance/import-snapshot", async (c) => {
  const { payload, authorization } = await c.req.json();
  try {
    await verifyAction("import-snapshot", payload ?? {}, authorization, true);
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "Unauthorized" }, 401);
  }
  const result = await runSnapshotImport();
  if (result.error) return c.json({ error: result.error }, 502);
  return c.json(result);
});

Deno.serve(app.fetch);
