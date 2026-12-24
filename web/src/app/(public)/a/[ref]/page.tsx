import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListingGallery } from '@/components/listing-gallery';
import { RentalPlanner } from '@/components/rental-planner';
import { PublicShell, wrapCurrency } from '@/components/public';
import { ShareBar } from '@/components/share-bar';
import { formatDate, formatMoney } from '@/lib/format';
import { openInApp, pickLang, pt, publicApi, replyText, SITE_URL, unitSuffix, type PublicDetail, type PublicRental } from '@/lib/public-api';

type Props = { params: Promise<{ ref: string }>; searchParams: Promise<{ lang?: string }> };

const snippet = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s).replace(/\s+/g, ' ');

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { ref } = await params;
  const lang = pickLang((await searchParams).lang);
  const l = await publicApi<PublicDetail>(`/listings/${encodeURIComponent(ref)}?preview=1`, lang);
  if (!l) return { title: pt(lang, 'notFound'), robots: { index: false, follow: false } };
  const amount = l.price ? formatMoney(l.price.amount, l.price.currency, lang) : '';
  const price = l.type === 'WANTED' && amount ? `${pt(lang, 'budget')} : ${amount}` : amount ? `${amount}${unitSuffix(lang, l.priceUnit)}` : amount;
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
  const price = wanted ? (amount ? `${pt(lang, 'budget')} : ${amount}` : pt(lang, 'budgetOpen')) : amount ? `${amount}${unitSuffix(lang, l.priceUnit)}` : amount;
  // location de véhicule : tarifs jour / semaine / mois et calendrier (une requête de plus seulement pour cette catégorie)
  const rental = l.breadcrumb.some((b) => b.slug === 'location-vehicules') ? await publicApi<PublicRental>(`/listings/${encodeURIComponent(l.reference)}/rental`, lang, 60) : null;
  const sold = l.status === 'SOLD';
  const reserved = l.availability === 'RESERVED';
  const saleLabel = reserved ? pt(lang, 'reserved') : sold ? pt(lang, l.type === 'RENT' ? 'rented' : 'sold') : null;
  const category = l.breadcrumb[l.breadcrumb.length - 1];
  const professional = l.seller.accountType === 'PROFESSIONAL';
  const jsonLd = {
    '@context': 'https://schema.org',
    // une demande n'est pas un produit en vente : pas d'offre annoncée aux moteurs de recherche
    '@type': wanted ? 'Demand' : 'Product',
    name: l.title,
    description: snippet(l.description, 300),
    image: l.images.map((i) => i.url),
    sku: l.reference,
    category: l.category.name,
    offers: l.price && !wanted ? { '@type': 'Offer', price: l.price.amount, priceCurrency: l.price.currency, priceSpecification: l.priceUnit === 'PER_DAY' ? { '@type': 'UnitPriceSpecification', price: l.price.amount, priceCurrency: l.price.currency, unitCode: 'DAY' } : undefined, availability: sold ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock', url: SITE_URL ? `${SITE_URL}/a/${l.reference}` : undefined } : undefined,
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
          <ListingGallery
            images={l.images}
            title={l.title}
            soldLabel={saleLabel}
            labels={{ zoom: pt(lang, 'zoom'), close: pt(lang, 'close'), prev: pt(lang, 'prev'), next: pt(lang, 'next') }}
          />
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

            {saleLabel ? (
              // vendu ou réservé : plus de « Contacter le vendeur », on propose d'autres annonces
              <div className="mt-5 space-y-3" style={{ animation: 'rise .5s ease .15s both' }}>
                <div className={`rounded-2xl px-4 py-3 text-center ${reserved ? 'bg-warning-soft text-[#8a5a08]' : 'bg-primary-soft text-primary-dark'}`}>
                  <div className="text-base font-extrabold">{reserved ? '⏳' : '✔'} {saleLabel}</div>
                  <div className="mt-0.5 text-xs font-semibold">{pt(lang, reserved ? 'reservedText' : 'goneText')}</div>
                </div>
                {category ? (
                  <Link href={`/c/${category.slug}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="block rounded-2xl bg-navy px-5 py-3.5 text-center text-base font-extrabold text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover active:scale-[.98]">
                    {pt(lang, 'seeSimilar')}
                  </Link>
                ) : null}
              </div>
            ) : (
              <a href={openInApp(`listing/${l.id}`)} className="mt-5 block rounded-2xl bg-navy px-5 py-3.5 text-center text-base font-extrabold text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover active:scale-[.98]">
                {pt(lang, wanted ? 'haveIt' : 'download')}
              </a>
            )}
            <p className="mt-3 rounded-xl bg-success-soft px-3 py-2 text-xs font-semibold text-success-dark">🛡️ {pt(lang, 'protect')}</p>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">{pt(lang, 'safety')}</p>
          </div>

          <ShareBar
            path={`/a/${l.reference}`}
            siteUrl={SITE_URL}
            text={[l.title, price].filter(Boolean).join(' — ')}
            labels={{ share: pt(lang, 'share'), whatsapp: pt(lang, 'shareWhatsApp'), copy: pt(lang, 'copyLink'), copied: pt(lang, 'linkCopied'), more: pt(lang, 'shareMore') }}
          />

          {/* vie privée : le nom d'un particulier n'est jamais affiché sur la page publique, seulement celui d'un professionnel */}
          <div className="flex items-center gap-3 rounded-card bg-white p-4 shadow-card">
            <div className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-base font-extrabold text-primary-dark">
              {professional ? l.seller.displayName.slice(0, 1).toUpperCase() : '👤'}
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted">{pt(lang, 'seller')}</div>
              <div className="line-clamp-2 break-words font-bold text-ink-strong">{professional ? l.seller.displayName : pt(lang, 'privateSeller')}</div>
              {l.sellerReplyHours ? (
                <div className={`text-xs font-bold ${l.sellerReplyHours < 24 ? 'text-success-dark' : 'text-[#8a5a08]'}`}>
                  ⏱ {replyText(lang, l.sellerReplyHours)}
                </div>
              ) : null}
              <div className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
                {l.seller.badges?.identityVerified || l.seller.identityStatus === 'VERIFIED' ? <span className="rounded-full bg-success-soft px-2 py-0.5 text-success-dark">✔ {pt(lang, 'verified')}</span> : null}
                {professional ? <span className="rounded-full bg-info-soft px-2 py-0.5 text-navy">{pt(lang, 'pro')}</span> : null}
                {l.seller.trust?.level === 'EXCELLENT' || l.seller.trust?.level === 'TRUSTED' ? <span className="rounded-full bg-orange/15 px-2 py-0.5 text-primary-dark">🛡 {pt(lang, l.seller.trust.level === 'EXCELLENT' ? 'trustExcellent' : 'trustTrusted')}</span> : null}
              </div>
              {professional && l.seller.shop?.slug ? (
                <Link href={`/boutique/${l.seller.shop.slug}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="mt-1.5 inline-block text-xs font-bold text-primary-dark hover:underline">
                  🏪 {pt(lang, 'viewShop')} →
                </Link>
              ) : null}
            </div>
          </div>

          {/* note aux acheteurs : le vendeur a-t-il été vérifié par Occa'Z ? */}
          {l.seller.badges?.identityVerified || l.seller.identityStatus === 'VERIFIED' ? (
            <p className="flex items-start gap-2 rounded-2xl bg-success-soft px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-success-dark">
              <span aria-hidden>✔</span>
              <span>{pt(lang, 'sellerVerifiedNote')}</span>
            </p>
          ) : (
            <p className="flex items-start gap-2 rounded-2xl bg-warning-soft px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-[#8a5a08]">
              <span aria-hidden>⚠</span>
              <span>{pt(lang, 'sellerUnverifiedNote')}</span>
            </p>
          )}
        </aside>
      </div>

      {rental?.offer ? (
        <div className="mt-6 max-w-2xl">
          <RentalPlanner
            listingRef={l.reference}
            lang={lang}
            offer={rental.offer}
            busy={rental.busy}
            appHref={openInApp(`listing/${l.id}`)}
            labels={{
              title: pt(lang, 'rentTitle'), hint: pt(lang, 'rentHint'), day: pt(lang, 'rentDay'), week: pt(lang, 'rentWeek'), month: pt(lang, 'rentMonth'),
              deposit: pt(lang, 'deposit'), minDuration: pt(lang, 'minDuration'), maxDuration: pt(lang, 'maxDuration'), nDays: pt(lang, 'nDays'),
              mileage: pt(lang, 'mileage'), unlimited: pt(lang, 'mileageUnlimited'), mileageLimit: pt(lang, 'mileageLimit'), withDriver: pt(lang, 'withDriver'),
              instant: pt(lang, 'instantBooking'), pickDates: pt(lang, 'pickDates'), start: pt(lang, 'dateStart'), end: pt(lang, 'dateEnd'),
              total: pt(lang, 'quoteTotal'), checking: pt(lang, 'quoteChecking'), free: pt(lang, 'quoteFree'), taken: pt(lang, 'quoteTaken'),
              saving: pt(lang, 'quoteSaving'), error: pt(lang, 'quoteError'), book: pt(lang, 'bookInApp'),
              unitMonth: pt(lang, 'unitMonth'), unitMonths: pt(lang, 'unitMonths'), unitWeek: pt(lang, 'unitWeek'), unitWeeks: pt(lang, 'unitWeeks'),
              unitDay: pt(lang, 'unitDay'), unitDays: pt(lang, 'unitDays'), busyTitle: pt(lang, 'busyTitle'), busyNone: pt(lang, 'busyNone'), pickup: pt(lang, 'pickupNote'),
            }}
          />
        </div>
      ) : null}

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
