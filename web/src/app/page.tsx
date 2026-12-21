// web/src/app/page.tsx
//
// [19/12/2026] v3 — Accueil public refondu : les annonces publiées sont remontées juste sous le haut de page (visibles dès le premier écran), puis
// confiance, catégories en tuiles colorées, « comment ça marche », trois scènes illustrées (achat protégé, location, livraison), villes, Occa’Z GO
// et questions fréquentes — en français, anglais et portugais (« ?lang= »). Cartes et illustrations animées, coupées si la personne a demandé moins
// de mouvement. Ajoute l'image de partage (WhatsApp, Facebook…) et le logo dans les données structurées pour Google.
// [17/12/2026] v2 — Page d'accueil PUBLIQUE d'Occa’Z Market (https://market.occaz.sarl) : catégories, dernières annonces, villes, questions
// fréquentes et liens vers Occa’Z GO — pour que Google la référence et y mène les internautes qui cherchent des petites annonces, un emploi,
// un appartement, une voiture… Avant, « / » redirigeait seulement vers l'administration : c'est conservé pour l'équipe par <AdminRedirect />.
// Les données viennent de l'API publique (mises en cache 5 minutes à 1 heure) : si l'API est indisponible, la page s'affiche quand même.
import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, Check, ChevronDown, Download, MapPin, MessageCircle, PackageCheck, Search, ShieldCheck, Truck } from 'lucide-react';
import { AdminRedirect } from '@/components/admin-redirect';
import { CategoryTile, HeroArt, IconBadge, SceneDelivery, SceneProtect, SceneRent, categoryLook } from '@/components/home/art';
import { RevealRoot } from '@/components/home/reveal';
import { ListingGrid, PublicShell } from '@/components/public';
import { HOME } from '@/content/home';
import { openInApp, pickLang, publicApi, SITE_URL, type PublicCard, type PublicPage } from '@/lib/public-api';

const TITLE = 'Occa’Z Market — Petites annonces en Guinée';
const DESCRIPTION =
  'Petites annonces à consulter sans compte : immobilier, véhicules, emplois, électronique, services et livreurs en Guinée et Afrique de l’Ouest. Achat protégé.';
const MAIN_SITE = 'https://occaz.sarl';
const INSTALL_CTA = { fr: 'Installer l’application', en: 'Install the app', pt: 'Instalar a aplicação' } as const;
const SHARE_IMAGE = `${SITE_URL || 'https://market.occaz.sarl'}/brand/og-market.png`;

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
  openGraph: {
    type: 'website',
    siteName: 'Occa’Z Market',
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL || undefined,
    locale: 'fr_FR',
    images: [{ url: SHARE_IMAGE, width: 1200, height: 630, alt: 'Occa’Z Market — petites annonces en Guinée et en Afrique de l’Ouest' }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [SHARE_IMAGE] },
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

type Props = { searchParams: Promise<{ lang?: string }> };

/** Délai d'apparition échelonné des cartes d'une même rangée. */
const delay = (i: number): CSSProperties => ({ ['--d' as string]: `${Math.min(i, 8) * 70}ms` });

export default async function HomePage({ searchParams }: Props) {
  const lang = pickLang((await searchParams).lang);
  const c = HOME[lang];
  const [cats, latest, cities] = await Promise.all([
    publicApi<CatNode[]>('/categories?counts=false', lang, 3600),
    publicApi<PublicPage<PublicCard>>('/listings?limit=16', lang, 300),
    publicApi<City[]>('/geo/countries/GN/cities', lang, 3600),
  ]);
  const base = SITE_URL || 'https://market.occaz.sarl';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${base}/#organization`,
        name: 'Occa’Z Market',
        url: base,
        logo: { '@type': 'ImageObject', url: `${base}/icons/icon-512.png`, width: 512, height: 512 },
        image: SHARE_IMAGE,
        parentOrganization: { '@type': 'Organization', name: 'Occa’Z', url: MAIN_SITE },
      },
      {
        '@type': 'WebSite',
        '@id': `${base}/#website`,
        url: base,
        name: 'Occa’Z Market',
        description: DESCRIPTION,
        inLanguage: ['fr', 'en', 'pt'],
        publisher: { '@id': `${base}/#organization` },
      },
      {
        '@type': 'ItemList',
        name: 'Catégories d’annonces',
        itemListElement: (cats ?? []).map((cat, i) => ({ '@type': 'ListItem', position: i + 1, name: cat.name, url: `${base}/c/${cat.slug}` })),
      },
      { '@type': 'FAQPage', mainEntity: c.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ],
  };

  const trustIcons = [
    { Icon: Search, bg: '#D3E6F7', fg: '#3A7BC8' },
    { Icon: ShieldCheck, bg: '#D5EEE4', fg: '#2F9E76' },
    { Icon: Truck, bg: '#FDEFCB', fg: '#D69A1D' },
    { Icon: BadgeCheck, bg: '#E3DBF7', fg: '#6F5BC6' },
  ];
  const stepIcons = [
    { Icon: Search, bg: '#D3E6F7', fg: '#3A7BC8' },
    { Icon: MessageCircle, bg: '#E3DBF7', fg: '#6F5BC6' },
    { Icon: ShieldCheck, bg: '#D5EEE4', fg: '#2F9E76' },
    { Icon: PackageCheck, bg: '#FDEFCB', fg: '#D69A1D' },
  ];
  const featureLinks = [openInApp('search'), `${base}/c/location-vehicules${lang === 'fr' ? '' : `?lang=${lang}`}`, MAIN_SITE];
  const scenes = [<SceneProtect key="p" />, <SceneRent key="r" unit={lang === 'fr' ? '/ jour' : lang === 'en' ? '/ day' : '/ dia'} />, <SceneDelivery key="d" />];
  const badge = lang === 'fr' ? 'Vérifié' : lang === 'en' ? 'Verified' : 'Verificado';

  return (
    <PublicShell lang={lang}>
      <AdminRedirect />
      <RevealRoot />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      {/* Haut de page compact : les annonces doivent rester visibles dès le premier écran, même sur téléphone. */}
      <section className="home-hero-bg relative overflow-hidden rounded-card bg-gradient-to-br from-navy via-[#22408a] to-[#2a4a9c] p-5 text-white shadow-card sm:p-8 md:p-10">
        <span className="pointer-events-none absolute -right-14 -top-16 h-56 w-56 rounded-full bg-orange/25 blur-3xl" aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-white/10 blur-3xl" aria-hidden="true" />
        <div className="relative grid grid-cols-[minmax(0,1fr)] items-center gap-6 md:grid-cols-[1.3fr_1fr]">
          <div className="min-w-0">
            <h1 className="max-w-3xl text-2xl font-extrabold leading-tight sm:text-4xl">{c.h1}</h1>
            <p className="mt-2.5 max-w-xl text-sm text-white/85 sm:text-lg">{c.lead}</p>
            <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1 text-[13px] font-bold sm:flex-wrap sm:overflow-visible sm:text-sm">
              {c.quick.map((q, i) => {
                const { Icon } = categoryLook(q.slug, i);
                return (
                  <Link key={q.slug} href={`/c/${q.slug}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-navy shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:scale-95">
                    <Icon size={15} strokeWidth={2.4} /> {q.label}
                  </Link>
                );
              })}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-white/80">
              {c.perks.map((p) => (
                <li key={p} className="inline-flex items-center gap-1"><Check size={13} strokeWidth={3} className="text-[#7BE08A]" /> {p}</li>
              ))}
            </ul>
          </div>
          <div className="hidden md:block"><HeroArt badge={badge} /></div>
        </div>
      </section>

      {latest?.items.length ? (
        <section className="mt-6" aria-labelledby="latest">
          <div className="mb-3">
            <h2 id="latest" className="text-lg font-extrabold text-ink-strong sm:text-2xl">{c.latestTitle}</h2>
            <p className="mt-0.5 flex items-center gap-2 text-xs font-bold text-success-dark">
              <span className="home-live inline-block h-2 w-2 rounded-full bg-success" aria-hidden="true" /> {c.live(latest.meta.total)}
            </p>
          </div>
          <ListingGrid items={latest.items} lang={lang} />
        </section>
      ) : null}

      <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={c.whyTitle}>
        {c.trust.map((t, i) => (
          <div key={t.title} className="reveal rounded-card bg-white p-3.5 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-card-hover sm:p-4" style={delay(i)}>
            <IconBadge {...trustIcons[i]} />
            <div className="mt-2.5 text-sm font-extrabold text-ink-strong sm:text-[15px]">{t.title}</div>
            <p className="mt-0.5 text-xs leading-snug text-ink-soft sm:text-[13px]">{t.text}</p>
          </div>
        ))}
      </section>

      {cats?.length ? (
        <section className="mt-10" aria-labelledby="cats">
          <h2 id="cats" className="text-lg font-extrabold text-ink-strong sm:text-2xl">{c.catsTitle}</h2>
          <p className="mb-3 mt-0.5 text-sm text-ink-soft">{c.catsSub}</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {cats.map((cat, i) => (
              <li key={cat.slug} className="reveal group relative rounded-card bg-white p-3.5 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-card-hover" style={delay(i)}>
                <CategoryTile slug={cat.slug} index={i} />
                <Link href={`/c/${cat.slug}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="mt-2.5 flex items-center justify-between gap-1 text-[15px] font-extrabold text-navy after:absolute after:inset-0 after:rounded-card">
                  {cat.name}
                  <ArrowRight size={15} className="shrink-0 -translate-x-1 opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden="true" />
                </Link>
                {cat.children?.length ? (
                  <ul className="mt-1.5 flex flex-col gap-0.5 text-xs text-ink-soft">
                    {cat.children.slice(0, 4).map((s) => (
                      <li key={s.slug}><Link href={`/c/${s.slug}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="relative z-10 hover:text-primary-dark">{s.name}</Link></li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="reveal mt-10 rounded-card bg-white p-5 shadow-card sm:p-8" aria-labelledby="how">
        <h2 id="how" className="text-lg font-extrabold text-ink-strong sm:text-2xl">{c.howTitle}</h2>
        <p className="mt-0.5 text-sm text-ink-soft">{c.howSub}</p>
        <ol className="relative mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <span className="pointer-events-none absolute left-[12%] right-[12%] top-[23px] hidden border-t-2 border-dashed border-line-strong lg:block" aria-hidden="true" />
          {c.steps.map((s, i) => (
            <li key={s.title} className="reveal relative flex gap-3 lg:flex-col lg:items-center lg:text-center" style={delay(i)}>
              <span className="relative z-10 shrink-0">
                <IconBadge {...stepIcons[i]} size={46} />
                <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-orange text-[11px] font-extrabold text-white ring-2 ring-white">{i + 1}</span>
              </span>
              <div>
                <div className="text-[15px] font-extrabold text-ink-strong">{s.title}</div>
                <p className="mt-0.5 text-[13px] leading-snug text-ink-soft">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10" aria-labelledby="why">
        <h2 id="why" className="mb-3 text-lg font-extrabold text-ink-strong sm:text-2xl">{c.whyTitle}</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {c.features.map((f, i) => (
            <article key={f.title} className="reveal group overflow-hidden rounded-card bg-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-card-hover" style={delay(i)}>
              <div className="h-[150px] p-3 sm:h-[170px]">{scenes[i]}</div>
              <div className="px-4 pb-4">
                <h3 className="text-base font-extrabold text-ink-strong">{f.title}</h3>
                <p className="mt-1 text-[13px] leading-snug text-ink-soft sm:text-sm">{f.text}</p>
                <a href={featureLinks[i]} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3.5 py-1.5 text-sm font-bold text-navy transition hover:bg-primary-tint active:scale-95">
                  {f.cta} <ArrowRight size={14} className="transition group-hover:translate-x-1" aria-hidden="true" />
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>

      {cities?.length ? (
        <section className="mt-10" aria-labelledby="cities">
          <h2 id="cities" className="mb-3 text-lg font-extrabold text-ink-strong sm:text-2xl">{c.citiesTitle}</h2>
          <ul className="flex flex-wrap gap-2">
            {cities.map((city, i) => (
              <li key={city.slug} className="reveal" style={delay(i)}>
                <Link href={`/v/gn/${city.slug}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-sm font-bold text-navy shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover active:scale-95">
                  <MapPin size={14} className="text-orange" aria-hidden="true" /> {city.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="reveal relative mt-10 overflow-hidden rounded-card bg-gradient-to-br from-[#0E7490] to-[#22B8CF] p-5 text-white shadow-card sm:p-8" aria-labelledby="go">
        <span className="pointer-events-none absolute -right-8 -top-8 h-36 w-36 rounded-full bg-white/10" aria-hidden="true" />
        <span className="home-float pointer-events-none absolute right-5 top-5 hidden h-14 w-14 items-center justify-center rounded-2xl bg-white/20 sm:flex" aria-hidden="true">
          <MapPin size={28} />
        </span>
        <h2 id="go" className="relative max-w-2xl text-lg font-extrabold sm:text-2xl">{c.go.title}</h2>
        <p className="relative mt-2 max-w-2xl text-sm text-white/90">{c.go.text}</p>
        <p className="relative mt-4 flex flex-wrap gap-2 text-sm font-bold">
          {c.go.links.map((l) => (
            <a key={l.path} href={`${MAIN_SITE}${l.path}`} className="rounded-full bg-white px-3.5 py-1.5 text-[#0E7490] transition hover:-translate-y-0.5 active:scale-95">{l.label}</a>
          ))}
        </p>
      </section>

      <section className="reveal relative mt-8 overflow-hidden rounded-card bg-navy p-5 text-center text-white shadow-card sm:p-8" aria-label={c.cta.title}>
        <span className="pointer-events-none absolute inset-x-0 -bottom-10 mx-auto h-24 w-[120%] -translate-x-[8%] rounded-[100%] border-[10px] border-orange/80" aria-hidden="true" />
        <h2 className="relative text-lg font-extrabold sm:text-2xl">{c.cta.title}</h2>
        <p className="relative mx-auto mt-1.5 max-w-xl text-sm text-white/85">{c.cta.text}</p>
        <div className="relative mt-4 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
          <Link href={lang === 'fr' ? '/installer' : `/installer?lang=${lang}`} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-orange px-5 py-2.5 text-sm font-extrabold text-white shadow-card transition hover:-translate-y-0.5 active:scale-95 sm:w-auto">
            <Download size={16} aria-hidden="true" /> {INSTALL_CTA[lang]}
          </Link>
          <a href={openInApp('search')} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-navy shadow-card transition hover:-translate-y-0.5 active:scale-95 sm:w-auto">
            {c.cta.button} <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      </section>

      <section className="mt-10" aria-labelledby="faq">
        <h2 id="faq" className="mb-3 text-lg font-extrabold text-ink-strong sm:text-2xl">{c.faqTitle}</h2>
        <div className="flex flex-col gap-2.5">
          {c.faq.map((f, i) => (
            <details key={f.q} className="reveal group rounded-card bg-white px-4 py-3 shadow-card transition hover:shadow-card-hover" style={delay(i)}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-bold text-ink-strong [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown size={18} className="shrink-0 text-ink-soft transition duration-300 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mt-2 text-sm text-ink-soft">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
