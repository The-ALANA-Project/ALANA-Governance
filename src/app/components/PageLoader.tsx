/** Lightweight skeleton shown while a lazily loaded page downloads. */
export function PageLoader() {
  return (
    <div className="min-h-screen bg-background px-8 md:px-16 max-w-6xl mx-auto py-12" role="status" aria-label="Loading">
      <div className="animate-pulse space-y-4">
        <div className="h-8 bg-muted rounded w-1/3" />
        <div className="h-4 bg-muted rounded w-2/3" />
        <div className="h-4 bg-muted rounded w-1/2" />
      </div>
    </div>
  );
}
