import Link from 'next/link';
export function SHead({ n, title, children }: { n: string; title: string; children?: React.ReactNode }) {
  return <div className="s-head"><span className="n">{n}</span><h2>{title}</h2>{children && <p>{children}</p>}</div>;
}
export function PageHead({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return <div className="wrap page-h"><p className="tag" style={{ color: 'var(--ruby-ink)' }}>{kicker}</p><h1>{title}</h1>{children && <p>{children}</p>}</div>;
}
export { Link };
