import { createBrowserRouter, Navigate } from 'react-router';
import { AppLayout } from './components/AppLayout';
import { PageLoader } from './components/PageLoader';
import { RouteError } from './components/RouteError';
import { HomePage } from './pages/HomePage';

// Every page except the landing page is split into its own chunk and loaded on demand.
const lazyPage = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  async () => ({ Component: (await load())[name] });

export const router = createBrowserRouter(
  [
    {
      path: '/',
      Component: AppLayout,
      HydrateFallback: PageLoader,
      children: [
        {
          errorElement: <RouteError />,
          children: [
            { index: true, Component: HomePage },
            { path: 'about', lazy: lazyPage(() => import('./pages/AboutPage'), 'AboutPage') },
            { path: 'leaderboard', lazy: lazyPage(() => import('./pages/VotingLeaderboardPage'), 'VotingLeaderboardPage') },

            // ── Governance ──────────────────────────────────────────────
            { path: 'proposals', element: <Navigate to="/#proposals" replace /> },
            { path: 'proposal/:id', lazy: lazyPage(() => import('./pages/ProposalDetailPage'), 'ProposalDetailPage') },
            { path: 'create-proposal', lazy: lazyPage(() => import('./pages/CreateProposalPage'), 'CreateProposalPage') },
            { path: 'gov-settings', lazy: lazyPage(() => import('./pages/GovernanceSettingsPage'), 'GovernanceSettingsPage') },

            // ── Fallback ────────────────────────────────────────────────
            { path: '*', lazy: lazyPage(() => import('./pages/NotFoundPage'), 'NotFoundPage') },
          ],
        },
      ],
    },
  ],
  {},
);
