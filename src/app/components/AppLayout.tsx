import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { SideShelfMenu } from './SideShelfMenu';
import { Toaster } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { SidebarSimple, X } from '@phosphor-icons/react';
import { siteConfig } from '../config/site';

const PAGE_META: Record<string, { title: string; description: string }> = {
  '/': { title: 'ALANA Governance', description: siteConfig.description },
  '/about': { title: 'About | ALANA Governance', description: 'Learn how community-owned, gasless governance works for The ALANA Project.' },
  '/leaderboard': { title: 'Voting Leaderboard | ALANA Governance', description: 'Explore public voter participation across The ALANA Project governance proposals.' },
  '/create-proposal': { title: 'New Proposal | ALANA Governance', description: 'Create a new governance proposal for The ALANA Project community.' },
  '/gov-settings': { title: 'Governance Settings | ALANA Governance', description: 'Manage ALANA governance voting parameters.' },
};

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { devModeEnabled, setDevModeEnabled } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
    if (location.hash) {
      const frame = window.requestAnimationFrame(() => {
        document.querySelector(location.hash)?.scrollIntoView({ behavior: 'instant' });
      });
      return () => window.cancelAnimationFrame(frame);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname, location.hash]);

  useEffect(() => {
    const meta = location.pathname.startsWith('/proposal/')
      ? { title: 'Proposal | ALANA Governance', description: 'Review proposal details, results, and voting activity.' }
      : PAGE_META[location.pathname] ?? PAGE_META['/'];
    document.title = meta.title;
    const description = document.querySelector('meta[name="description"]');
    description?.setAttribute('content', meta.description);
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    canonical?.setAttribute('href', `${window.location.origin}${location.pathname}`);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-background">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-[60] w-full border-b border-foreground bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="px-8 md:px-16 max-w-6xl mx-auto">
          <div className="flex h-20 items-center justify-between gap-4">

            {/* Logo */}
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-3 hover:opacity-80 transition-opacity"
              aria-label="Return to home"
            >
              <img
                src="https://pink-quick-lizard-297.mypinata.cloud/ipfs/bafkreib5p7w7q5mfqywn7svro4nja2pnimd5ojpsyo7yv2hhvdk5xq65lq"
                alt="ALANA Logo"
                className="h-[28px] w-auto"
              />
            </button>

            {/* Right side */}
            <div className="flex items-center gap-3">
              {/* Dev Mode Toggle */}
              {import.meta.env.DEV && (
                <button
                  onClick={() => setDevModeEnabled(!devModeEnabled)}
                  className={`text-xs font-mono px-3 py-1.5 rounded-[4px] border transition-colors ${
                    devModeEnabled
                      ? 'bg-accent/20 text-accent border-accent'
                      : 'bg-background text-muted-foreground border-border hover:border-accent'
                  }`}
                  title="Toggle dev mode"
                >
                  DEV {devModeEnabled ? 'ON' : 'OFF'}
                </button>
              )}

              {/* Hamburger — all screen sizes */}
              <button
                className="flex items-center justify-center w-10 h-10 text-foreground hover:text-accent transition-colors"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              >
                {menuOpen ? <X size={22} /> : <SidebarSimple size={22} mirrored />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ── Side Shelf Menu ──────────────────────────────────────────────── */}
      <SideShelfMenu
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        currentPath={location.pathname}
      />

      {/* ── Page Content ────────────────────────────────────────────────── */}
      <main role="main">
        <Outlet />
      </main>

{/* ── Toast Notifications ─────────────────────────────────────────── */}
      <Toaster />
    </div>
  );
}
