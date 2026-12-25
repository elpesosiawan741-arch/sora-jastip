import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/** A newly opened page starts at the top. Back/forward keeps the browser's own scroll position, and hash links scroll to their section. */
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const type = useNavigationType();
  useLayoutEffect(() => {
    if (type !== 'POP' && !hash) window.scrollTo({ top: 0, behavior: 'instant' });
    // only when the page itself changes, not when a filter or hash does
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  return null;
}
