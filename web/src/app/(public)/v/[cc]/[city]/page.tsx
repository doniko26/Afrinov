import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListingGrid, PublicShell } from '@/components/public';
import { cityCopy, countLabel, flatCats, pickLang, pt, publicApi, SITE_URL, type PublicCard, type PublicCatNode, type PublicCombo, type PublicPage } from '@/lib/public-api';

type Props = { params: Promise<{ cc: string; city: string }>; searchParams: Promise<{ lang?: string; page?: string }> };
interface City {
  id: string;
  name: string;
  slug: string;
}

async function load(cc: string, citySlug: string, lang: ReturnType<typeof pickLang>, page: number) {
  const cities = await publicApi<City[]>(`/geo/countries/${encodeURIComponent(cc.toUpperCase())}/cities`, lang, 3600);
  const city = cities?.find((c) => c.slug === citySlug);
  if (!city) return null;
  const list = await publicApi<PublicPage<PublicCard>>(`/listings?cityId=${city.id}&limit=24&page=${page}`, lang, 300);
  return { city, list: list ?? { items: [], meta: { page, limit: 24, total: 0, totalPages: 1 } } };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { cc, city } = await params;
  const lang = pickLang((await searchParams).lang);
  const data = await load(cc, city, lang, 1);
  if (!data) return { title: 'Occa’Z Market', robots: { index: false } };
  const { title, description } = cityCopy(lang, data.city.name, data.list.meta.total);
  const url = SITE_URL ? `${SITE_URL}/v/${cc}/${city}` : undefined;
  return { title, description, robots: { index: true, follow: true }, alternates: url ? { canonical: url } : undefined, openGraph: { title, description, url, siteName: 'Occa’Z Market', type: 'website' } };
}

export default async function CityPage({ params, searchParams }: Props) {
  const { cc, city: citySlug } = await params;
  const sp = await searchParams;
  const lang = pickLang(sp.lang);
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await load(cc, citySlug, lang, page);
  if (!data) notFound();
  const { city, list } = data;
  // maillage interne : catégories qui ont des annonces dans cette ville
  const [combos, tree] = await Promise.all([
    publicApi<PublicCombo[]>('/listings/sitemap/combos', 'fr', 3600),
    publicApi<PublicCatNode[]>('/categories?counts=false', lang, 3600),
  ]);
  const names = new Map(flatCats(tree ?? []).map((c) => [c.slug, c.name]));
  const lq = lang !== 'fr' ? `?lang=${lang}` : '';
  const catLinks = (combos ?? []).filter((c) => c.cc === cc.toLowerCase() && c.city === citySlug && names.has(c.category)).slice(0, 16);
  const q = (p: number) => `?${new URLSearchParams({ ...(lang !== 'fr' ? { lang } : {}), ...(p > 1 ? { page: String(p) } : {}) }).toString()}`.replace(/\?$/, '');
  return (
    <PublicShell lang={lang}>
      <h1 className="mb-1 text-2xl font-extrabold text-ink-strong">{pt(lang, 'allIn')} {pt(lang, 'in')} {city.name}</h1>
      <p className="mb-1 text-sm text-ink-soft">{cityCopy(lang, city.name, list.meta.total).intro}</p>
      <p className="mb-5 text-xs font-bold text-ink-soft">{countLabel(lang, list.meta.total)}</p>
      {catLinks.length ? (
        <ul className="-mt-2 mb-5 flex flex-wrap gap-2">
          {catLinks.map((c) => (
            <li key={c.category}>
              <Link href={`/v/${c.cc}/${c.city}/${c.category}${lq}`} className="inline-block rounded-full bg-white px-3 py-1.5 text-xs font-bold text-navy shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover">
                {names.get(c.category)} <span className="text-ink-soft">· {c.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <ListingGrid items={list.items} lang={lang} />
      {list.meta.totalPages > 1 ? (
        <nav className="mt-6 flex items-center justify-center gap-3 text-sm font-bold">
          {page > 1 ? <Link href={`/v/${cc}/${citySlug}${q(page - 1)}`} className="rounded-full bg-white px-4 py-2 shadow-card">←</Link> : null}
          <span className="text-ink-soft">{pt(lang, 'page')} {page} / {list.meta.totalPages}</span>
          {page < list.meta.totalPages ? <Link href={`/v/${cc}/${citySlug}${q(page + 1)}`} className="rounded-full bg-white px-4 py-2 shadow-card">→</Link> : null}
        </nav>
      ) : null}
    </PublicShell>
  );
}
