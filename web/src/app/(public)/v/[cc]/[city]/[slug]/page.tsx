import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListingGrid, PublicShell } from '@/components/public';
import {
  cityCategoryCopy,
  countLabel,
  flatCats,
  pickLang,
  pt,
  publicApi,
  SITE_URL,
  type PublicCard,
  type PublicCatNode,
  type PublicCombo,
  type PublicPage,
} from '@/lib/public-api';

type Props = { params: Promise<{ cc: string; city: string; slug: string }>; searchParams: Promise<{ lang?: string; page?: string }> };
interface City {
  id: string;
  name: string;
  slug: string;
}
interface Cat {
  slug: string;
  name: string;
  breadcrumb?: { slug: string; name: string }[];
}

async function load(cc: string, citySlug: string, slug: string, lang: ReturnType<typeof pickLang>, page: number) {
  const [cities, cat] = await Promise.all([
    publicApi<City[]>(`/geo/countries/${encodeURIComponent(cc.toUpperCase())}/cities`, lang, 3600),
    publicApi<Cat>(`/categories/${encodeURIComponent(slug)}`, lang, 3600),
  ]);
  const city = cities?.find((c) => c.slug === citySlug);
  if (!city || !cat) return null;
  const list = await publicApi<PublicPage<PublicCard>>(
    `/listings?cityId=${encodeURIComponent(city.id)}&category=${encodeURIComponent(slug)}&limit=24&page=${page}`,
    lang,
    300,
  );
  return { city, cat, list: list ?? { items: [], meta: { page, limit: 24, total: 0, totalPages: 1 } } };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { cc, city, slug } = await params;
  const lang = pickLang((await searchParams).lang);
  const data = await load(cc, city, slug, lang, 1);
  if (!data) return { title: 'Occa’Z Market', robots: { index: false } };
  const total = data.list.meta.total;
  const { title, description } = cityCategoryCopy(lang, data.cat.name, data.city.name, total);
  const url = SITE_URL ? `${SITE_URL}/v/${cc}/${city}/${slug}` : undefined;
  return {
    title,
    description,
    // une page sans annonce ne doit pas encombrer l'index de Google
    robots: { index: total > 0, follow: true },
    alternates: url ? { canonical: url } : undefined,
    openGraph: { title, description, url, siteName: 'Occa’Z Market', type: 'website' },
  };
}

export default async function CityCategoryPage({ params, searchParams }: Props) {
  const { cc, city: citySlug, slug } = await params;
  const sp = await searchParams;
  const lang = pickLang(sp.lang);
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await load(cc, citySlug, slug, lang, page);
  if (!data) notFound();
  const { city, cat, list } = data;
  const lq = lang !== 'fr' ? `?lang=${lang}` : '';
  const q = (p: number) => `?${new URLSearchParams({ ...(lang !== 'fr' ? { lang } : {}), ...(p > 1 ? { page: String(p) } : {}) }).toString()}`.replace(/\?$/, '');

  // maillage interne : mêmes catégories dans la ville, même catégorie dans les autres villes (seulement celles qui ont des annonces)
  const [combos, tree] = await Promise.all([
    publicApi<PublicCombo[]>('/listings/sitemap/combos', 'fr', 3600),
    publicApi<PublicCatNode[]>('/categories?counts=false', lang, 3600),
  ]);
  const names = new Map(flatCats(tree ?? []).map((c) => [c.slug, c.name]));
  const here = cc.toLowerCase();
  const otherCats = (combos ?? []).filter((c) => c.cc === here && c.city === citySlug && c.category !== slug && names.has(c.category)).slice(0, 12);
  const otherCities = (combos ?? []).filter((c) => c.category === slug && !(c.cc === here && c.city === citySlug)).slice(0, 12);
  const copy = cityCategoryCopy(lang, cat.name, city.name, list.meta.total);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Occa’Z Market', item: SITE_URL || undefined },
      { '@type': 'ListItem', position: 2, name: city.name, item: SITE_URL ? `${SITE_URL}/v/${cc}/${citySlug}` : undefined },
      { '@type': 'ListItem', position: 3, name: cat.name, item: SITE_URL ? `${SITE_URL}/v/${cc}/${citySlug}/${slug}` : undefined },
    ],
  };

  return (
    <PublicShell lang={lang}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <nav className="mb-3 flex flex-wrap items-center gap-1 text-xs text-ink-soft">
        <Link href={`/v/${cc}/${citySlug}${lq}`} className="hover:text-primary-dark">{city.name}</Link>
        <span>›</span>
        <Link href={`/c/${slug}${lq}`} className="hover:text-primary-dark">{cat.name}</Link>
      </nav>
      <h1 className="mb-1 break-words text-2xl font-extrabold text-ink-strong">{cat.name} {pt(lang, 'in')} {city.name}</h1>
      <p className="mb-1 text-sm text-ink-soft">{copy.intro}</p>
      <p className="mb-5 text-xs font-bold text-ink-soft">{countLabel(lang, list.meta.total)}</p>
      <ListingGrid items={list.items} lang={lang} />
      {list.meta.totalPages > 1 ? (
        <nav className="mt-6 flex items-center justify-center gap-3 text-sm font-bold">
          {page > 1 ? <Link href={`/v/${cc}/${citySlug}/${slug}${q(page - 1)}`} className="rounded-full bg-white px-4 py-2 shadow-card">←</Link> : null}
          <span className="text-ink-soft">{pt(lang, 'page')} {page} / {list.meta.totalPages}</span>
          {page < list.meta.totalPages ? <Link href={`/v/${cc}/${citySlug}/${slug}${q(page + 1)}`} className="rounded-full bg-white px-4 py-2 shadow-card">→</Link> : null}
        </nav>
      ) : null}

      {otherCats.length ? (
        <section className="mt-8">
          <h2 className="mb-2 text-sm font-extrabold text-ink-strong">{pt(lang, 'otherCategories')}</h2>
          <ul className="flex flex-wrap gap-2">
            {otherCats.map((c) => (
              <li key={c.category}>
                <Link href={`/v/${c.cc}/${c.city}/${c.category}${lq}`} className="inline-block rounded-full bg-white px-3 py-1.5 text-xs font-bold text-navy shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover">
                  {names.get(c.category)} <span className="text-ink-soft">· {c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {otherCities.length ? (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-extrabold text-ink-strong">{pt(lang, 'otherCities')}</h2>
          <ul className="flex flex-wrap gap-2">
            {otherCities.map((c) => (
              <li key={`${c.cc}-${c.city}`}>
                <Link href={`/v/${c.cc}/${c.city}/${c.category}${lq}`} className="inline-block rounded-full bg-white px-3 py-1.5 text-xs font-bold text-navy shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover">
                  {c.cityName} <span className="text-ink-soft">· {c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PublicShell>
  );
}
