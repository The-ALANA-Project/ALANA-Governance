import { createBrowserRouter, Navigate } from 'react-router';
import { AppLayout } from './components/AppLayout';
import { PageLoader } from './components/PageLoader';
import { RouteError } from './components/RouteError';
import { HomePage } from './pages/HomePage';
import {
  AboutPage,
  CreateProposalPage,
  DraftsPage,
  GovernanceSettingsPage,
  NotFoundPage,
  ProposalDetailPage,
  VotingLeaderboardPage,
} from './pages/lazyPages';

export const router = createBrowserRouter([
  {
    path: '/',
    Component: AppLayout,
    HydrateFallback: PageLoader,
    ErrorBoundary: RouteError,
    children: [
      { index: true, Component: HomePage },
      { path: 'about', Component: AboutPage },
      { path: 'leaderboard', Component: VotingLeaderboardPage },

      // ── Governance ────────────────────────────────────────────────────
      { path: 'proposals', element: <Navigate to="/#proposals" replace /> },
      { path: 'proposal/:id', Component: ProposalDetailPage },
      { path: 'create-proposal', Component: CreateProposalPage },
      { path: 'proposal/:id/edit', Component: CreateProposalPage },
      { path: 'drafts', Component: DraftsPage },
      { path: 'gov-settings', Component: GovernanceSettingsPage },

      // ── Fallback ──────────────────────────────────────────────────────
      { path: '*', Component: NotFoundPage },
    ],
  },
]);
