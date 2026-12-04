import { useEffect, useState } from 'react';

/** Hash-based routing keeps deep links working on GitHub Pages without server rewrites. */
export type Route = { name: 'overview' } | { name: 'editor'; workflowId: string };

export function parseHash(hash: string): Route {
  const m = /^#\/workflows\/([\w-]+)/.exec(hash);
  if (m) return { name: 'editor', workflowId: m[1] };
  return { name: 'overview' };
}

export function navigate(route: Route) {
  window.location.hash = route.name === 'editor' ? `/workflows/${route.workflowId}` : '/';
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
