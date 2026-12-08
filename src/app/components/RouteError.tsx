import { useEffect } from 'react';
import { useNavigate, useRouteError } from 'react-router';
import { ErrorState } from './ErrorState';
import { Footer } from './Footer';

/** Catches unexpected render and route-loading crashes so users never see a blank page. */
export function RouteError() {
  const error = useRouteError();
  const navigate = useNavigate();

  useEffect(() => {
    console.error('Route error', error);
  }, [error]);

  return (
    <>
      <ErrorState
        fullPage
        title="This Page Hit a Snag"
        description="Something unexpected happened while loading this page. Reload to try again, or head back home."
        onRetry={() => window.location.reload()}
        secondaryLabel="Back to Home"
        onSecondary={() => navigate('/')}
      />
      <Footer />
    </>
  );
}
