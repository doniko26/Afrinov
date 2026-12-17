// web/src/app/page.tsx
//
// [17/12/2026] v2 — Page d'accueil PUBLIQUE d'Occa’Z Market (https://market.occaz.sarl) : catégories, dernières annonces, villes, questions
// fréquentes et liens vers Occa’Z GO — pour que Google la référence et y mène les internautes qui cherchent des petites annonces, un emploi,
// un appartement, une voiture… Avant, « / » redirigeait seulement vers l'administration : c'est conservé pour l'équipe par <AdminRedirect />.
// Les données viennent de l'API publique (mises en cache 5 minutes à 1 heure) : si l'API est indisponible, la page s'affiche quand même.
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminRedirect } from '@/components/admin-redirect';
import { ListingGrid, PublicShell } from '@/components/public';
import { pickLang, publicApi, SITE_URL, type PublicCard, type PublicPage } from '@/lib/public-api';

const TITLE = 'Occa’Z Market — Petites annonces en Guinée et Afrique de l’Ouest';
const DESCRIPTION =
  'Petites annonces à consulter sans compte : immobilier, véhicules, emplois, électronique, services et livreurs en Guinée et Afrique de l’Ouest. Achat protégé.';
const MAIN_SITE = 'https://occaz.sarl';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: [
    'petites annonces Guinée', 'annonces Conakry', 'acheter vendre Guinée', 'offres d’emploi Guinée', 'appartement à louer Conakry', 'maison à vendre',
    'terrain à vendre', 'voiture à vendre', 'moto à vendre', 'livreur', 'artisans', 'marketplace Afrique de l’Ouest', 'Occa’Z Market',
  ],
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
  alternates: SITE_URL ? { canonical: SITE_URL } : undefined,
  // Preuve de propriété pour Google Search Console et Bing Webmaster Tools (voir .env.example)
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() || undefined,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim() ? { 'msvalidate.01': process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION.trim() } : undefined,
  },
  openGraph: { type: 'website', siteName: 'Occa’Z Market', title: TITLE, description: DESCRIPTION, url: SITE_URL || undefined, locale: 'fr_FR' },
  twitter: { card: 'summary', title: TITLE, description: DESCRIPTION },
};

interface CatNode {
  slug: string;
  name: string;
  children?: CatNode[];
}
interface City {
  slug: string;
  name: string;
}

const FAQ = [
  { q: 'Faut-il un compte pour consulter les annonces ?', a: 'Non, vous pouvez parcourir les annonces sans compte. Un compte vérifié est nécessaire pour publier une annonce ou acheter.' },
  { q: 'Comment fonctionne l’achat protégé ?', a: 'L’acheteur paie en ligne ; Occa’Z garde les fonds jusqu’à la réception de l’article, puis les reverse au vendeur. Le destinataire donne un code de remise au moment de recevoir.' },
  { q: 'Peut-on se faire livrer ?', a: 'Oui, selon l’annonce : un livreur peut livrer l’article, avec suivi et code de remise.' },
  { q: 'Comment trouver un emploi ou un logement ?', a: 'Ouvrez les catégories « Emploi » ou « Immobilier », choisissez votre ville et contactez l’annonceur par la messagerie de l’application.' },
  { q: 'Dans quels pays Occa’Z Market est-il utilisable ?', a: 'Occa’Z Market couvre la Guinée et l’Afrique de l’Ouest, avec des annonces classées par pays et par ville.' },
];

type Props = { searchParams: Promise<{ lang?: string }> };

export default async function HomePage({ searchParams }: Props) {
  const lang = pickLang((await searchParams).lang);
  const [cats, latest, cities] = await Promise.all([
    publicApi<CatNode[]>('/categories?counts=false', lang, 3600),
    publicApi<PublicPage<PublicCard>>('/listings?limit=12', lang, 300),
    publicApi<City[]>('/geo/countries/GN/cities', lang, 3600),
  ]);
  const base = SITE_URL || 'https://market.occaz.sarl';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${base}/#website`,
        url: base,
        name: 'Occa’Z Market',
        description: DESCRIPTION,
        inLanguage: ['fr', 'en', 'pt'],
        publisher: { '@type': 'Organization', name: 'Occa’Z', url: MAIN_SITE },
      },
      {
        '@type': 'ItemList',
        name: 'Catégories d’annonces',
        itemListElement: (cats ?? []).map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, url: `${base}/c/${c.slug}` })),
      },
      { '@type': 'FAQPage', mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ],
  };

  return (
    <PublicShell lang={lang}>
      <AdminRedirect />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <section className="rounded-card bg-gradient-to-br from-navy to-[#2a4a9c] p-6 text-white shadow-card sm:p-10">
        <h1 className="max-w-3xl text-3xl font-extrabold leading-tight sm:text-4xl">Petites annonces : achetez, vendez, trouvez un emploi ou un logement</h1>
        <p className="mt-3 max-w-2xl text-base text-white/85 sm:text-lg">
          Immobilier, véhicules, emplois, électronique, services et livreurs en Guinée et en Afrique de l’Ouest. Consultez les annonces sans compte.
        </p>
        <div className="mt-5 flex flex-wrap gap-3 text-sm font-bold">
          <Link href="/c/immobilier" className="rounded-full bg-white px-4 py-2 text-navy transition hover:-translate-y-0.5 active:scale-95">Appartements et maisons</Link>
          <Link href="/c/vehicules" className="rounded-full bg-white px-4 py-2 text-navy transition hover:-translate-y-0.5 active:scale-95">Véhicules</Link>
          <Link href="/c/emploi" className="rounded-full bg-white px-4 py-2 text-navy transition hover:-translate-y-0.5 active:scale-95">Emplois</Link>
          <Link href="/c/services" className="rounded-full bg-white px-4 py-2 text-navy transition hover:-translate-y-0.5 active:scale-95">Services</Link>
        </div>
      </section>

      {cats?.length ? (
        <section className="mt-8" aria-labelledby="cats">
          <h2 id="cats" className="mb-3 text-xl font-extrabold text-ink-strong">Parcourir par catégorie</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {cats.map((c) => (
              <li key={c.slug} className="rounded-card bg-white p-3.5 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-card-hover">
                <Link href={`/c/${c.slug}`} className="block text-[15px] font-extrabold text-navy">{c.name}</Link>
                {c.children?.length ? (
                  <ul className="mt-1.5 flex flex-col gap-0.5 text-xs text-ink-soft">
                    {c.children.slice(0, 4).map((s) => (
                      <li key={s.slug}><Link href={`/c/${s.slug}`} className="hover:text-primary-dark">{s.name}</Link></li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {latest?.items.length ? (
        <section className="mt-8" aria-labelledby="latest">
          <h2 id="latest" className="mb-3 text-xl font-extrabold text-ink-strong">Dernières annonces</h2>
          <ListingGrid items={latest.items} lang={lang} />
        </section>
      ) : null}

      {cities?.length ? (
        <section className="mt-8" aria-labelledby="cities">
          <h2 id="cities" className="mb-3 text-xl font-extrabold text-ink-strong">Annonces par ville en Guinée</h2>
          <ul className="flex flex-wrap gap-2">
            {cities.map((c) => (
              <li key={c.slug}>
                <Link href={`/v/gn/${c.slug}`} className="inline-flex rounded-full bg-white px-3.5 py-1.5 text-sm font-bold text-navy shadow-card transition hover:-translate-y-0.5 active:scale-95">{c.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-8 rounded-card bg-white p-5 shadow-card" aria-labelledby="go">
        <h2 id="go" className="text-xl font-extrabold text-ink-strong">Voyagez et envoyez vos colis avec Occa’Z GO</h2>
        <p className="mt-2 text-sm text-ink-soft">
          Occa’Z GO est l’application de covoiturage et d’envoi de colis d’Occa’Z : réservez une place chez un conducteur vérifié ou confiez un colis avec suivi.
        </p>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold text-navy">
          <a href={`${MAIN_SITE}/covoiturage`}>Covoiturage</a>
          <a href={`${MAIN_SITE}/envoi-colis`}>Envoyer un colis</a>
          <a href={`${MAIN_SITE}/devenir-conducteur`}>Devenir conducteur</a>
          <a href={`${MAIN_SITE}/devenir-livreur`}>Devenir livreur</a>
        </p>
      </section>

      <section className="mt-8" aria-labelledby="faq">
        <h2 id="faq" className="mb-3 text-xl font-extrabold text-ink-strong">Questions fréquentes</h2>
        <div className="flex flex-col gap-2.5">
          {FAQ.map((f) => (
            <details key={f.q} className="rounded-card bg-white px-4 py-3 shadow-card">
              <summary className="cursor-pointer text-[15px] font-bold text-ink-strong">{f.q}</summary>
              <p className="mt-2 text-sm text-ink-soft">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
