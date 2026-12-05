import Link from 'next/link';
export default function NotFound() { return <main className="wrap" style={{ padding: '80px 24px' }}><h1 style={{ fontSize: 72, textTransform: 'uppercase' }}>404</h1><p className="mono">That page is not in the workshop.</p><p><Link className="btn" href="/">Back to the landing page</Link> <Link className="btn ghost" href="/search/">Search</Link></p></main>; }
