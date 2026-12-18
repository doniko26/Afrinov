import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListingGrid, PublicShell } from '@/components/public';
import { categoryCopy, countLabel, pickLang, pt, publicApi, SITE_URL, type PublicCard, type PublicCombo, type PublicPage } from '@/lib/public-api';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string; page?: string }> };
interface Cat {
  slug: string;
  name: string;
}

async function load(slug: string, lang: ReturnType<typeof pickLang>, page: number) {
  const cat = await publicApi<Cat>(`/categories/${encodeURIComponent(slug)}`, lang, 3600);
  if (!cat) return null;
  const list = await publicApi<PublicPage<PublicCard>>(`/listings?category=${encodeURIComponent(slug)}&limit=24&page=${page}`, lang, 300);
  return { cat, list: list ?? { items: [], meta: { page, limit: 24, total: 0, totalPages: 1 } } };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const lang = pickLang((await searchParams).lang);
  const data = await load(slug, lang, 1);
  if (!data) return { title: 'Occa’Z Market', robots: { index: false } };
  const { title, description } = categoryCopy(lang, data.cat.name, data.list.meta.total);
  const url = SITE_URL ? `${SITE_URL}/c/${slug}` : undefined;
  return { title, description, robots: { index: true, follow: true }, alternates: url ? { canonical: url } : undefined, openGraph: { title, description, url, siteName: 'Occa’Z Market', type: 'website' } };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const lang = pickLang(sp.lang);
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await load(slug, lang, page);
  if (!data) notFound();
  const { cat, list } = data;
  // maillage interne : villes où cette catégorie a des annonces
  const combos = await publicApi<PublicCombo[]>('/listings/sitemap/combos', 'fr', 3600);
  const lq = lang !== 'fr' ? `?lang=${lang}` : '';
  const cityLinks = (combos ?? []).filter((c) => c.category === slug).slice(0, 16);
  const q = (p: number) => `?${new URLSearchParams({ ...(lang !== 'fr' ? { lang } : {}), ...(p > 1 ? { page: String(p) } : {}) }).toString()}`.replace(/\?$/, '');
  return (
    <PublicShell lang={lang}>
      <h1 className="mb-1 text-2xl font-extrabold text-ink-strong">{cat.name}</h1>
      <p className="mb-1 text-sm text-ink-soft">{categoryCopy(lang, cat.name, list.meta.total).intro}</p>
      <p className="mb-5 text-xs font-bold text-ink-soft">{countLabel(lang, list.meta.total)}</p>
      {cityLinks.length ? (
        <ul className="-mt-2 mb-5 flex flex-wrap gap-2">
          {cityLinks.map((c) => (
            <li key={`${c.cc}-${c.city}`}>
              <Link href={`/v/${c.cc}/${c.city}/${c.category}${lq}`} className="inline-block rounded-full bg-white px-3 py-1.5 text-xs font-bold text-navy shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover">
                {c.cityName} <span className="text-ink-soft">· {c.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <ListingGrid items={list.items} lang={lang} />
      {list.meta.totalPages > 1 ? (
        <nav className="mt-6 flex items-center justify-center gap-3 text-sm font-bold">
          {page > 1 ? <Link href={`/c/${slug}${q(page - 1)}`} className="rounded-full bg-white px-4 py-2 shadow-card">←</Link> : null}
          <span className="text-ink-soft">{pt(lang, 'page')} {page} / {list.meta.totalPages}</span>
          {page < list.meta.totalPages ? <Link href={`/c/${slug}${q(page + 1)}`} className="rounded-full bg-white px-4 py-2 shadow-card">→</Link> : null}
        </nav>
      ) : null}
    </PublicShell>
  );
}
