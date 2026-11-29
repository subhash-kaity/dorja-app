import Link from 'next/link';

export default function BottomNav({ active }) {
  return (
    <nav className="nav" aria-label="Main">
      <Link href="/" className={active === 'home' ? 'active' : ''}>Home</Link>
      <Link href="/food" className={'food ' + (active === 'food' ? 'active' : '')}>Food</Link>
    </nav>
  );
}
