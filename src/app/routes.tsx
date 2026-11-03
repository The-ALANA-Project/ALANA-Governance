import { createBrowserRouter } from 'react-router';
import { AppLayout } from './components/AppLayout';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { ProposalDetailPage } from './pages/ProposalDetailPage';
import { CreateProposalPage } from './pages/CreateProposalPage';
import { GovernanceSettingsPage } from './pages/GovernanceSettingsPage';
import { VotingLeaderboardPage } from './pages/VotingLeaderboardPage';

export const router = createBrowserRouter([
  {
    path: '/',
    Component: AppLayout,
    children: [
      { index: true, Component: HomePage },
      { path: 'about', Component: AboutPage },
      { path: 'leaderboard', Component: VotingLeaderboardPage },

      // ── Governance ────────────────────────────────────────────────────
      { path: 'proposal/:id', Component: ProposalDetailPage },
      { path: 'create-proposal', Component: CreateProposalPage },
      { path: 'gov-settings', Component: GovernanceSettingsPage },

      // ── Fallback ──────────────────────────────────────────────────────
      { path: '*', Component: HomePage },
    ],
  },
]);
