import { WarningCircle } from '@phosphor-icons/react';

interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** Fill the viewport (full-page failures) instead of sitting inline. */
  fullPage?: boolean;
}

/** Friendly, on-brand failure card. Raw error details are intentionally not shown. */
export function ErrorState({
  title = 'Something Went Wrong',
  description = 'We could not load this right now. Please check your connection and try again in a moment.',
  onRetry,
  secondaryLabel,
  onSecondary,
  fullPage = false,
}: ErrorStateProps) {
  const card = (
    <section
      role="alert"
      className="w-full max-w-lg mx-auto border border-foreground rounded-[4px] p-8 md:p-10 text-center shadow-xl"
    >
      <WarningCircle size={32} className="mx-auto mb-4 text-foreground" aria-hidden />
      <h2 className="max-w-sm mx-auto">{title}</h2>
      <p className="mt-4 text-foreground/70 leading-relaxed">{description}</p>
      {(onRetry || onSecondary) && (
        <div className="mt-7 flex flex-col sm:flex-row gap-3">
          {onRetry && (
            <button
              onClick={onRetry}
              className="flex-1 inline-flex items-center justify-center h-12 px-8 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] bg-accent border border-accent text-accent-foreground font-semibold hover:bg-foreground hover:border-foreground hover:text-background"
            >
              Try Again
            </button>
          )}
          {onSecondary && secondaryLabel && (
            <button
              onClick={onSecondary}
              className="flex-1 inline-flex items-center justify-center h-12 px-8 rounded-tl-[4px] rounded-tr-none rounded-br-[24px] rounded-bl-[4px] border border-foreground font-semibold hover:bg-foreground hover:text-background"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </section>
  );

  if (fullPage) {
    return (
      <main className="min-h-[calc(100vh-160px)] bg-background flex items-center justify-center px-8 md:px-16 py-12">
        {card}
      </main>
    );
  }
  return <div className="py-6">{card}</div>;
}
