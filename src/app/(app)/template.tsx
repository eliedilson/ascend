/** Remounted on every move between pages, so each page fades in as it arrives. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
