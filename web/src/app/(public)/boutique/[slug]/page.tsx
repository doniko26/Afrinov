import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListingGrid, PublicShell } from '@/components/public';
import { ShareBar } from '@/components/share-bar';
import { formatDate } from '@/lib/format';
import { countLabel, pickLang, pt, publicApi, SITE_URL, type PublicCard, type PublicPage, type PublicShop } from '@/lib/public-api';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string; page?: string }> };

const snippet = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s).replace(/\s+/g, ' ');

async function load(slug: string, lang: ReturnType<typeof pickLang>, page: number) {
  const shop = await publicApi<PublicShop>(`/shops/${encodeURIComponent(slug)}`, lang, 300);
  if (!shop) return null;
  const list = await publicApi<PublicPage<PublicCard>>(`/listings?shopId=${encodeURIComponent(shop.id)}&limit=24&page=${page}`, lang, 300);
  return { shop, list: list ?? { items: [], meta: { page, limit: 24, total: 0, totalPages: 1 } } };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const lang = pickLang((await searchParams).lang);
  const data = await load(slug, lang, 1);
  if (!data) return { title: pt(lang, 'shopNotFound'), robots: { index: false, follow: false } };
  const { shop, list } = data;
  const where = shop.owner.city?.name ? ` — ${shop.owner.city.name}` : '';
  const title = `${shop.name}${where} | Occa’Z Market`;
  const description = snippet(shop.description?.trim() || `${shop.name} : ${countLabel(lang, list.meta.total)} sur Occa’Z Market.`);
  const url = SITE_URL ? `${SITE_URL}/boutique/${shop.slug}` : undefined;
  const image = shop.logoUrl || shop.bannerUrl || undefined;
  return {
    title,
    description,
    robots: { index: list.meta.total > 0, follow: true },
    alternates: url ? { canonical: url } : undefined,
    openGraph: { type: 'website', siteName: 'Occa’Z Market', title, description, url, images: image ? [{ url: image, alt: shop.name }] : undefined },
    twitter: { card: 'summary', title, description, images: image ? [image] : undefined },
  };
}

export default async function ShopPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const lang = pickLang(sp.lang);
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await load(slug, lang, page);
  if (!data) notFound();
  const { shop, list } = data;
  const q = (p: number) => `?${new URLSearchParams({ ...(lang !== 'fr' ? { lang } : {}), ...(p > 1 ? { page: String(p) } : {}) }).toString()}`.replace(/\?$/, '');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: shop.name,
    description: shop.description ? snippet(shop.description, 300) : undefined,
    image: shop.logoUrl || shop.bannerUrl || undefined,
    url: SITE_URL ? `${SITE_URL}/boutique/${shop.slug}` : undefined,
    address: shop.owner.city?.name ? { '@type': 'PostalAddress', addressLocality: shop.owner.city.name, addressCountry: shop.owner.countryCode ?? undefined } : undefined,
    aggregateRating: shop.owner.rating && shop.owner.rating.count > 0 ? { '@type': 'AggregateRating', ratingValue: shop.owner.rating.average, reviewCount: shop.owner.rating.count } : undefined,
  };

  return (
    <PublicShell lang={lang}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <section className="overflow-hidden rounded-card bg-white shadow-card" style={{ animation: 'rise .5s ease both' }}>
        <div className="relative h-28 bg-gradient-to-r from-navy to-primary-dark sm:h-40">
          {shop.bannerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shop.bannerUrl} alt="" className="h-full w-full object-cover" loading="eager" decoding="async" />
          ) : null}
        </div>
        <div className="flex flex-col gap-3 px-4 pb-5 sm:flex-row sm:items-end sm:gap-5 sm:px-6">
          <div className="relative z-10 -mt-10 grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border-4 border-white bg-primary-soft text-3xl font-extrabold text-primary-dark shadow-card sm:-mt-12 sm:size-24">
            {shop.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shop.logoUrl} alt={shop.name} className="size-full object-cover" decoding="async" />
            ) : (
              shop.name.slice(0, 1).toUpperCase()
            )}
          </div>
          <div className="min-w-0 flex-1 sm:pb-1">
            <h1 className="break-words text-xl font-extrabold leading-tight text-ink-strong sm:text-2xl">{shop.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
              {shop.owner.city?.name ? <span>📍 {shop.owner.city.name}</span> : null}
              {shop.owner.rating && shop.owner.rating.count > 0 ? <span>★ {shop.owner.rating.average.toFixed(1)} ({shop.owner.rating.count})</span> : null}
              {shop.owner.memberSince ? <span>{pt(lang, 'memberSince')} {formatDate(shop.owner.memberSince, lang)}</span> : null}
              <span className="font-bold text-navy">{countLabel(lang, list.meta.total)}</span>
            </div>
            {shop.isVerified ? <span className="mt-2 inline-block rounded-full bg-success-soft px-2.5 py-0.5 text-[11px] font-bold text-success-dark">✔ {pt(lang, 'shopVerified')}</span> : null}
          </div>
        </div>
        {shop.description ? <p className="whitespace-pre-line break-words border-t border-line px-4 py-4 text-sm leading-relaxed text-ink sm:px-6">{shop.description}</p> : null}
      </section>

      <div className="mt-4">
        <ShareBar
          path={`/boutique/${shop.slug}`}
          siteUrl={SITE_URL}
          text={`${shop.name} — Occa’Z Market`}
          labels={{ share: pt(lang, 'share'), whatsapp: pt(lang, 'shareWhatsApp'), copy: pt(lang, 'copyLink'), copied: pt(lang, 'linkCopied'), more: pt(lang, 'shareMore') }}
        />
      </div>

      <h2 className="mb-3 mt-6 text-lg font-extrabold text-ink-strong">{pt(lang, 'shopListings')}</h2>
      <ListingGrid items={list.items} lang={lang} />
      {list.meta.totalPages > 1 ? (
        <nav className="mt-6 flex items-center justify-center gap-3 text-sm font-bold">
          {page > 1 ? <Link href={`/boutique/${shop.slug}${q(page - 1)}`} className="rounded-full bg-white px-4 py-2 shadow-card">←</Link> : null}
          <span className="text-ink-soft">{pt(lang, 'page')} {page} / {list.meta.totalPages}</span>
          {page < list.meta.totalPages ? <Link href={`/boutique/${shop.slug}${q(page + 1)}`} className="rounded-full bg-white px-4 py-2 shadow-card">→</Link> : null}
        </nav>
      ) : null}
    </PublicShell>
  );
}
