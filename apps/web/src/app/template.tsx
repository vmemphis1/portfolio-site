import type { ReactNode } from 'react';

/** Re-mounts on every navigation, so each page settles in with the same soft entrance. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
