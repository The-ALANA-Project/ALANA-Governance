import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";

const app = new Hono();

app.use('*', logger(console.log));
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check
app.get("/make-server-44fc6238/health", (c) => {
  return c.json({ status: "ok" });
});

// ── Templates ─────────────────────────────────────────────────────────────

app.get("/make-server-44fc6238/templates", async (c) => {
  const templates = await kv.get("alana:templates");
  return c.json(templates ?? []);
});

app.post("/make-server-44fc6238/templates/seed", async (c) => {
  const existing = await kv.get("alana:templates");
  if (existing && Array.isArray(existing) && existing.length > 0) {
    return c.json({ seeded: false, count: existing.length });
  }
  const templates = await c.req.json();
  await kv.set("alana:templates", templates);
  return c.json({ seeded: true, count: templates.length });
});

app.put("/make-server-44fc6238/templates/:id", async (c) => {
  const id = c.req.param("id");
  const updates = await c.req.json();
  const templates: any[] = (await kv.get("alana:templates")) ?? [];
  const idx = templates.findIndex((t: any) => t.id === id);
  if (idx === -1) return c.json({ error: "Template not found" }, 404);
  templates[idx] = { ...templates[idx], ...updates };
  await kv.set("alana:templates", templates);
  return c.json(templates[idx]);
});

app.post("/make-server-44fc6238/templates", async (c) => {
  const template = await c.req.json();
  const templates: any[] = (await kv.get("alana:templates")) ?? [];
  if (templates.find((t: any) => t.id === template.id)) {
    return c.json({ error: "Template with this id already exists" }, 409);
  }
  templates.push(template);
  await kv.set("alana:templates", templates);
  return c.json(template, 201);
});

app.delete("/make-server-44fc6238/templates/:id", async (c) => {
  const id = c.req.param("id");
  const templates: any[] = (await kv.get("alana:templates")) ?? [];
  const filtered = templates.filter((t: any) => t.id !== id);
  if (filtered.length === templates.length) {
    return c.json({ error: "Template not found" }, 404);
  }
  await kv.set("alana:templates", filtered);
  return c.json({ deleted: true });
});

// ── Submissions ───────────────────────────────────────────────────────────

app.get("/make-server-44fc6238/submissions", async (c) => {
  const submissions = await kv.getByPrefix("alana:submission:");
  return c.json(submissions ?? []);
});

app.get("/make-server-44fc6238/submissions/user/:address", async (c) => {
  const address = c.req.param("address").toLowerCase();
  const all: any[] = (await kv.getByPrefix("alana:submission:")) ?? [];
  const userSubs = all.filter((s: any) =>
    s.userAddress?.toLowerCase() === address ||
    s.splitAddress?.toLowerCase() === address
  );
  return c.json(userSubs);
});

app.post("/make-server-44fc6238/submissions", async (c) => {
  const submission = await c.req.json();
  if (!submission.id) return c.json({ error: "Submission must have an id" }, 400);
  await kv.set(`alana:submission:${submission.id}`, submission);
  return c.json(submission, 201);
});

app.put("/make-server-44fc6238/submissions/:id", async (c) => {
  const id = c.req.param("id");
  const updates = await c.req.json();
  const existing = await kv.get(`alana:submission:${id}`);
  if (!existing) return c.json({ error: "Submission not found" }, 404);
  const updated = { ...existing, ...updates };
  await kv.set(`alana:submission:${id}`, updated);
  return c.json(updated);
});

app.delete("/make-server-44fc6238/submissions/:id", async (c) => {
  const id = c.req.param("id");
  await kv.del(`alana:submission:${id}`);
  return c.json({ deleted: true });
});

// ── Governance: Settings ──────────────────────────────────────────────────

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

app.get("/make-server-44fc6238/governance/settings", async (c) => {
  const settings = await kv.get("alana:gov:settings");
  return c.json(settings ?? DEFAULT_SETTINGS);
});

app.put("/make-server-44fc6238/governance/settings", async (c) => {
  const updates = await c.req.json();
  const current = (await kv.get("alana:gov:settings")) ?? DEFAULT_SETTINGS;
  const merged = { ...current, ...updates };
  await kv.set("alana:gov:settings", merged);
  return c.json(merged);
});

// ── Governance: Proposals ─────────────────────────────────────────────────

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

function buildProposalResult(proposal: any, votes: any[]): any {
  const now = Date.now();
  let status = "active";
  if (proposal.start > now) status = "pending";
  else if (proposal.end < now) status = "closed";

  const settings: any = DEFAULT_SETTINGS;
  const scores = computeScores(votes, proposal.choices, proposal.voteType);
  const scoresTotal = scores.reduce((s: number, v: number) => s + v, 0);

  return {
    proposal,
    status,
    votes,
    scores,
    scoresTotal,
    quorumReached: scoresTotal >= (proposal.quorum ?? settings.quorum),
  };
}

app.get("/make-server-44fc6238/governance/proposals", async (c) => {
  let proposals: any[] = (await kv.getByPrefix("alana:gov:proposal:")) ?? [];

  // One-time bootstrap: auto-import from Snapshot if the store is empty
  if (proposals.length === 0) {
    console.log("No proposals found — bootstrapping from Snapshot hub…");
    await runSnapshotImport();
    proposals = (await kv.getByPrefix("alana:gov:proposal:")) ?? [];
  }

  proposals.sort((a: any, b: any) => b.createdAt - a.createdAt);
  return c.json(proposals);
});

app.get("/make-server-44fc6238/governance/proposals/:id", async (c) => {
  const id = c.req.param("id");
  const proposal = await kv.get(`alana:gov:proposal:${id}`);
  if (!proposal) return c.json({ error: "Proposal not found" }, 404);
  const votes: any[] = (await kv.get(`alana:gov:votes:${id}`)) ?? [];
  return c.json(buildProposalResult(proposal, votes));
});

app.post("/make-server-44fc6238/governance/proposals", async (c) => {
  const body = await c.req.json();
  if (!body.title || !body.author || !body.choices?.length) {
    return c.json({ error: "title, author and choices are required" }, 400);
  }
  const settings = (await kv.get("alana:gov:settings")) ?? DEFAULT_SETTINGS;
  const now = Date.now();
  const id = makeProposalId();
  const proposal = {
    id,
    title: body.title,
    body: body.body ?? "",
    ipfsHash: body.ipfsHash,
    author: body.author,
    choices: body.choices,
    voteType: body.voteType ?? (settings as any).defaultVoteType ?? "single-choice",
    start: body.start ?? now + (settings as any).votingDelayHours * 3600 * 1000,
    end: body.end ?? now + (settings as any).votingDelayHours * 3600 * 1000 + (settings as any).votingPeriodDays * 86400 * 1000,
    quorum: body.quorum ?? (settings as any).quorum,
    createdAt: now,
  };
  await kv.set(`alana:gov:proposal:${id}`, proposal);
  await kv.set(`alana:gov:votes:${id}`, []);
  return c.json(proposal, 201);
});

app.post("/make-server-44fc6238/governance/proposals/:id/votes", async (c) => {
  const id = c.req.param("id");
  const proposal = await kv.get(`alana:gov:proposal:${id}`);
  if (!proposal) return c.json({ error: "Proposal not found" }, 404);

  const now = Date.now();
  if ((proposal as any).start > now) return c.json({ error: "Voting has not started yet" }, 400);
  if ((proposal as any).end < now) return c.json({ error: "Voting has ended" }, 400);

  const body = await c.req.json();
  if (!body.voter || body.choice === undefined || !body.signature) {
    return c.json({ error: "voter, choice and signature are required" }, 400);
  }

  const votes: any[] = (await kv.get(`alana:gov:votes:${id}`)) ?? [];
  const alreadyVoted = votes.find((v: any) => v.voter.toLowerCase() === body.voter.toLowerCase());
  if (alreadyVoted) return c.json({ error: "Already voted" }, 409);

  const vote = {
    proposalId: id,
    voter: body.voter.toLowerCase(),
    choice: body.choice,
    votingPower: body.votingPower ?? 0,
    signature: body.signature,
    timestamp: now,
  };
  votes.push(vote);
  await kv.set(`alana:gov:votes:${id}`, votes);
  return c.json(vote, 201);
});

// ── Governance: IPFS Pinning ──────────────────────────────────────────────

app.post("/make-server-44fc6238/governance/ipfs/pin", async (c) => {
  const content = await c.req.json();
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
    const err = await res.text();
    console.error("Pinata error:", err);
    return c.json({ error: "Failed to pin content" }, 502);
  }

  const data = await res.json();
  return c.json({ ipfsHash: data.IpfsHash });
});

// ── Governance: Snapshot Import ───────────────────────────────────────────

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
    const proposalsRes = await fetch(SNAPSHOT_HUB, {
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
    if (!proposalsRes.ok) return { imported: 0, skipped: 0, error: "Failed to reach Snapshot hub" };
    proposalsData = await proposalsRes.json();
  } catch (e) {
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

    // Fetch votes for this proposal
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
    } catch (_) { /* votes are optional — don't block the import */ }

    imported++;
  }

  return { imported, skipped };
}

app.post("/make-server-44fc6238/governance/import-snapshot", async (c) => {
  const result = await runSnapshotImport();
  if (result.error) return c.json({ error: result.error }, 502);
  return c.json(result);
});

Deno.serve(app.fetch);
