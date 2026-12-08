import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Footer } from '../components/Footer';

export function NotFoundPage() {
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'Page Not Found | ALANA Governance';
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.appendChild(robots);
    return () => {
      document.head.removeChild(robots);
    };
  }, []);

  return (
    <>
      <main className="min-h-[calc(100vh-160px)] bg-background flex items-center justify-center px-8 md:px-16 py-12">
        <section className="w-full max-w-lg border border-foreground rounded-[4px] p-8 md:p-10 text-center shadow-xl">
          <p className="text-xs font-mono uppercase tracking-wide text-foreground/60 mb-4">Error 404</p>
          <h2 className="max-w-sm mx-auto">Page Not Found</h2>
          <p className="mt-4 text-foreground/70 leading-relaxed">
            The page you are looking for does not exist or has moved.
          </p>
          <button
            onClick={() => navigate('/')}
            className="mt-7 w-full inline-flex items-center justify-center h-12 px-8 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-accent border border-accent text-accent-foreground font-semibold hover:bg-foreground hover:border-foreground hover:text-background"
          >
            Back to Home
          </button>
        </section>
      </main>
      <Footer />
    </>
  );
}
