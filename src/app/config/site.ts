export const siteConfig = {
  // ── Product Identity ──────────────────────────────────────────────────────
  productName: 'ALANA Governance',
  productLabel: 'Governance',
  tagline: 'Decentralized governance for The ALANA Project community.',
  description:
    'Shape the future of The ALANA Project. Nucleus NFT holders vote on proposals using gasless off-chain signatures. Voting power is determined by your membership tier — Guardian, Specialist, or Apprentice.',

  // ── Contact & Legal ───────────────────────────────────────────────────────
  contactEmail: 'contact@the-alana-project.xyz',
  legalEntityName: 'The ALANA Project',
  copyrightYear: '2026',

  // ── Navigation ────────────────────────────────────────────────────────────
  navItems: [
    { id: 'home', label: 'Home', path: '/' },
    { id: 'about', label: 'About', path: '/about' },
    { id: 'voting-leaderboard', label: 'Leaderboard', path: '/leaderboard' },
    { id: 'create-proposal', label: 'Create Proposal', path: '/create-proposal' },
    { id: 'drafts', label: 'My Drafts', path: '/drafts' },
    { id: 'gov-settings', label: 'Settings', path: '/gov-settings' },
  ],

  // ── Social Links ──────────────────────────────────────────────────────────
  socialLinks: {
    tiktok: 'https://www.tiktok.com/@the_alana_project',
    linkedin: 'https://www.linkedin.com/company/the-alana-project/',
    youtube: 'https://www.youtube.com/channel/UCD15TuEOTarAN9JATOQOd1A',
    twitter: 'https://twitter.com/alana_xyz',
    instagram: 'https://www.instagram.com/the_alana_project/',
    github: 'https://github.com/the-alana-project',
    telegram: 'https://t.me/+Z0cAQeeZvfdmNjQy',
  },

  // ── Hero Section ──────────────────────────────────────────────────────────
  hero: {
    heading: 'Governance',
    subheading:
      'Your voice shapes The ALANA Project. Connect your wallet, browse open proposals, and cast your vote — no gas required. Only Nucleus NFT holders can participate.',
    secondaryCta: { label: 'Learn More', path: '/about' },
  },
};
