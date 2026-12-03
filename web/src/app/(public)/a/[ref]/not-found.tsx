import Link from 'next/link';
import { PublicShell } from '@/components/public';

export default function NotFound() {
  return (
    <PublicShell lang="fr">
      <div className="mx-auto max-w-md rounded-card bg-white p-8 text-center shadow-card">
        <div className="text-5xl">🔎</div>
        <h1 className="mt-3 text-xl font-extrabold text-ink-strong">Annonce introuvable</h1>
        <p className="mt-2 text-sm text-ink-soft">Cette annonce n’existe plus ou a été retirée.</p>
        <Link href="/" className="mt-5 inline-block rounded-full bg-navy px-5 py-2.5 text-sm font-bold text-white">AFRINOV</Link>
      </div>
    </PublicShell>
  );
}
