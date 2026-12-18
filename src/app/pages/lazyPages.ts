import { lazy } from 'react';

// Code-split pages. Declared as named components so each route stays statically
// analyzable (publishing tooling reads `Component: <Name>` from the router).
export const AboutPage = lazy(() => import('./AboutPage').then((m) => ({ default: m.AboutPage })));
export const VotingLeaderboardPage = lazy(() =>
  import('./VotingLeaderboardPage').then((m) => ({ default: m.VotingLeaderboardPage })),
);
export const ProposalDetailPage = lazy(() =>
  import('./ProposalDetailPage').then((m) => ({ default: m.ProposalDetailPage })),
);
export const CreateProposalPage = lazy(() =>
  import('./CreateProposalPage').then((m) => ({ default: m.CreateProposalPage })),
);
export const GovernanceSettingsPage = lazy(() =>
  import('./GovernanceSettingsPage').then((m) => ({ default: m.GovernanceSettingsPage })),
);
export const NotFoundPage = lazy(() => import('./NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
export const DraftsPage = lazy(() => import('./DraftsPage').then((m) => ({ default: m.DraftsPage })));
