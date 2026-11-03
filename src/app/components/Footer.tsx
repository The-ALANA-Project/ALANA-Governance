import { siteConfig } from '../config/site';

export function Footer() {
  const { legalEntityName, copyrightYear } = siteConfig;

  return (
    <footer className="border-t border-foreground h-20 flex items-center justify-center">
      <span className="text-[13px] text-muted-foreground font-mono leading-none">
        © {copyrightYear} {legalEntityName}
      </span>
    </footer>
  );
}
