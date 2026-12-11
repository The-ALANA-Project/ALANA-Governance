import { siteConfig } from '../config/site';

export function Footer() {
  const { legalEntityName, copyrightYear } = siteConfig;

  return (
    <footer className="border-t border-foreground">
      {/* Same container as the header and page content so the text aligns with their right edge */}
      <div className="px-8 md:px-16 max-w-6xl mx-auto h-20 flex items-center justify-end">
        <span className="text-[13px] text-muted-foreground font-mono leading-none">
          ©{' '}
          {copyrightYear}{' '}
          <a
            href="https://the-alana-project.xyz/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 hover:text-accent-foreground transition-colors"
          >
            {legalEntityName}
          </a>
        </span>
      </div>
    </footer>
  );
}
