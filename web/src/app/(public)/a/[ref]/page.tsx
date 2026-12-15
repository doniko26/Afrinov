import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PublicShell, wrapCurrency } from '@/components/public';
import { formatDate, formatMoney } from '@/lib/format';
import { openInApp, pickLang, pt, publicApi, SITE_URL, type PublicDetail } from '@/lib/public-api';

type Props = { params: Promise<{ ref: string }>; searchParams: Promise<{ lang?: string }> };

const snippet = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s).replace(/\s+/g, ' ');

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { ref } = await params;
  const lang = pickLang((await searchParams).lang);
  const l = await publicApi<PublicDetail>(`/listings/${encodeURIComponent(ref)}?preview=1`, lang);
  if (!l) return { title: pt(lang, 'notFound'), robots: { index: false, follow: false } };
  const amount = l.price ? formatMoney(l.price.amount, l.price.currency, lang) : '';
  const price = l.type === 'WANTED' && amount ? `${pt(lang, 'budget')} : ${amount}` : amount;
  const title = [l.title, price].filter(Boolean).join(' — ');
  const description = snippet(`${l.location.city.name}. ${l.description}`);
  const image = l.images[0]?.url;
  const url = SITE_URL ? `${SITE_URL}/a/${l.reference}` : undefined;
  return {
    title: `${title} | Occa’Z Market`,
    description,
    robots: { index: l.status === 'ACTIVE', follow: true },
    alternates: url ? { canonical: url } : undefined,
    // aperçu riche quand le lien est partagé sur WhatsApp, Facebook, Telegram, X…
    openGraph: { type: 'website', siteName: 'Occa’Z Market', title, description, url, images: image ? [{ url: image, width: l.images[0]?.width ?? 1200, height: l.images[0]?.height ?? 900, alt: l.title }] : undefined },
    twitter: { card: 'summary_large_image', title, description, images: image ? [image] : undefined },
  };
}

export default async function ListingPage({ params, searchParams }: Props) {
  const { ref } = await params;
  const lang = pickLang((await searchParams).lang);
  const l = await publicApi<PublicDetail>(`/listings/${encodeURIComponent(ref)}?preview=1`, lang);
  if (!l) notFound();
  const wanted = l.type === 'WANTED';
  const amount = l.price ? formatMoney(l.price.amount, l.price.currency, lang) : null;
  const price = wanted ? (amount ? `${pt(lang, 'budget')} : ${amount}` : pt(lang, 'budgetOpen')) : amount;
  const sold = l.status === 'SOLD';
  const jsonLd = {
    '@context': 'https://schema.org',
    // une demande n'est pas un produit en vente : pas d'offre annoncée aux moteurs de recherche
    '@type': wanted ? 'Demand' : 'Product',
    name: l.title,
    description: snippet(l.description, 300),
    image: l.images.map((i) => i.url),
    sku: l.reference,
    category: l.category.name,
    offers: l.price && !wanted ? { '@type': 'Offer', price: l.price.amount, priceCurrency: l.price.currency, availability: sold ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock', url: SITE_URL ? `${SITE_URL}/a/${l.reference}` : undefined } : undefined,
  };

  return (
    <PublicShell lang={lang}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <nav className="mb-4 flex flex-wrap items-center gap-1 text-xs text-ink-soft">
        {l.breadcrumb.map((b, i) => (
          <span key={b.id} className="flex items-center gap-1">
            {i > 0 ? <span>›</span> : null}
            <Link href={`/c/${b.slug}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="hover:text-primary-dark">{b.name}</Link>
          </span>
        ))}
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="min-w-0 space-y-3" style={{ animation: 'rise .5s ease both' }}>
          <div className="relative overflow-hidden rounded-card bg-blob shadow-card">
            {l.images[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={l.images[0].url} alt={l.title} className="aspect-[4/3] w-full object-cover" />
            ) : (
              <div className="aspect-[4/3]" />
            )}
            {sold ? <div className="absolute inset-0 grid place-items-center bg-black/45 text-lg font-extrabold text-white">{pt(lang, 'sold')}</div> : null}
          </div>
          {l.images.length > 1 ? (
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {l.images.slice(1, 11).map((im) => (
                <li key={im.id} className="overflow-hidden rounded-xl bg-blob shadow-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.thumbUrl || im.url} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <aside className="min-w-0 space-y-4" style={{ animation: 'rise .5s ease .08s both' }}>
          <div className="rounded-card bg-white p-5 shadow-card">
            <div className="flex flex-wrap gap-1.5">
              {wanted ? <span className="rounded-full bg-navy px-2.5 py-0.5 text-xs font-extrabold uppercase text-white">{pt(lang, 'wanted')}</span> : null}
              {l.badges.featured ? <span className="rounded-full bg-orange px-2.5 py-0.5 text-xs font-extrabold text-white">★</span> : null}
              {l.badges.urgent ? <span className="rounded-full bg-danger px-2.5 py-0.5 text-xs font-extrabold text-white">URGENT</span> : null}
            </div>
            <h1 className="mt-2 break-words text-xl font-extrabold leading-tight text-ink-strong sm:text-2xl">{l.title}</h1>
            {price ? <div className="mt-2 text-2xl font-extrabold text-navy sm:text-3xl">{wrapCurrency(price)}</div> : null}
            <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-soft">
              {l.isNegotiable && !wanted ? <span>🤝 {pt(lang, 'negotiable')}</span> : null}
              {l.deliveryAvailable && !wanted ? <span>🚚 {pt(lang, 'delivery')}</span> : null}
            </div>
            <div className="mt-3 text-sm text-ink">
              📍 {[l.location.neighborhood, l.location.city.name, l.location.country.name].filter(Boolean).join(', ')}
            </div>
            <div className="mt-1 text-xs text-muted">{l.reference} · {formatDate(l.publishedAt ?? l.updatedAt, lang)}</div>

            <a href={openInApp(`listing/${l.id}`)} className="mt-5 block rounded-2xl bg-navy px-5 py-3.5 text-center text-base font-extrabold text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover active:scale-[.98]">
              {pt(lang, wanted ? 'haveIt' : 'download')}
            </a>
            <p className="mt-3 rounded-xl bg-success-soft px-3 py-2 text-xs font-semibold text-success-dark">🛡️ {pt(lang, 'protect')}</p>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">{pt(lang, 'safety')}</p>
          </div>

          <div className="flex items-center gap-3 rounded-card bg-white p-4 shadow-card">
            <div className="grid size-11 place-items-center rounded-full bg-primary-soft text-base font-extrabold text-primary-dark">{l.seller.displayName.slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0">
              <div className="text-xs text-muted">{pt(lang, 'seller')}</div>
              <div className="line-clamp-2 break-words font-bold text-ink-strong">{l.seller.displayName}</div>
              <div className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
                {l.seller.identityStatus === 'VERIFIED' ? <span className="rounded-full bg-success-soft px-2 py-0.5 text-success-dark">✔ {pt(lang, 'verified')}</span> : null}
                {l.seller.accountType === 'PROFESSIONAL' ? <span className="rounded-full bg-info-soft px-2 py-0.5 text-navy">{pt(lang, 'pro')}</span> : null}
              </div>
            </div>
          </div>
        </aside>
      </div>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="rounded-card bg-white p-5 shadow-card">
          <h2 className="text-base font-extrabold text-ink-strong">{pt(lang, 'description')}</h2>
          <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-ink">{l.description}</p>
        </div>
        {l.attributes.length ? (
          <div className="rounded-card bg-white p-5 shadow-card">
            <h2 className="text-base font-extrabold text-ink-strong">{pt(lang, 'details')}</h2>
            <dl className="mt-2 divide-y divide-line text-sm">
              {l.attributes.map((a) => (
                <div key={a.key} className="flex justify-between gap-3 py-2">
                  <dt className="text-ink-soft">{a.label}</dt>
                  <dd className="text-right font-semibold text-ink-strong">{a.display}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </section>
    </PublicShell>
  );
}
