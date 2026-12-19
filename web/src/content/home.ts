// web/src/content/home.ts
//
// [19/12/2026] v1 — Textes de la page d'accueil publique d'Occa’Z Market (https://market.occaz.sarl) en français, anglais et portugais.
// La langue vient de « ?lang= » (comme les autres pages publiques). Le français reste la langue par défaut et celle du référencement.
import type { Lang } from '@/lib/types';

export interface HomeCopy {
  h1: string;
  lead: string;
  /** Raccourcis de l'en-tête de page : le slug mène à /c/<slug>. */
  quick: { slug: string; label: string }[];
  perks: string[];
  latestTitle: string;
  /** « 128 annonces en ligne » */
  live: (count: number) => string;
  seeCategory: string;
  trust: { title: string; text: string }[];
  catsTitle: string;
  catsSub: string;
  howTitle: string;
  howSub: string;
  steps: { title: string; text: string }[];
  whyTitle: string;
  features: { title: string; text: string; cta: string }[];
  citiesTitle: string;
  go: { title: string; text: string; links: { label: string; path: string }[] };
  cta: { title: string; text: string; button: string };
  faqTitle: string;
  faq: { q: string; a: string }[];
  language: string;
}

const fr: HomeCopy = {
  h1: 'Petites annonces : achetez, vendez, trouvez un emploi ou un logement',
  lead: 'Immobilier, véhicules, emplois, électronique, services et livreurs en Guinée et en Afrique de l’Ouest. Consultez les annonces sans compte.',
  quick: [
    { slug: 'immobilier', label: 'Appartements et maisons' },
    { slug: 'vehicules', label: 'Véhicules' },
    { slug: 'emploi', label: 'Emplois' },
    { slug: 'services', label: 'Services' },
  ],
  perks: ['Sans compte', 'Achat protégé', 'Livraison suivie'],
  latestTitle: 'Dernières annonces publiées',
  live: (n) => `${n.toLocaleString('fr-FR')} annonce${n > 1 ? 's' : ''} en ligne`,
  seeCategory: 'Voir tout',
  trust: [
    { title: 'Sans compte', text: 'Parcourez toutes les annonces librement, sans vous inscrire.' },
    { title: 'Achat protégé', text: 'Occa’Z garde votre argent jusqu’à la réception de l’article.' },
    { title: 'Livraison suivie', text: 'Un livreur vérifié, un suivi en direct et un code de remise.' },
    { title: 'Vendeurs vérifiés', text: 'Badges et notes pour choisir en toute confiance.' },
  ],
  catsTitle: 'Parcourir par catégorie',
  catsSub: 'Immobilier, véhicules, emploi, électronique… trouvez en quelques touches.',
  howTitle: 'Comment ça marche',
  howSub: 'De la recherche à la remise de l’article, tout est simple et sécurisé.',
  steps: [
    { title: 'Trouvez', text: 'Parcourez par catégorie ou par ville, sans compte.' },
    { title: 'Discutez', text: 'Écrivez au vendeur dans l’application et négociez le prix.' },
    { title: 'Payez en sécurité', text: 'Le paiement est gardé par Occa’Z jusqu’à la remise.' },
    { title: 'Recevez', text: 'Retrouvez-vous ou faites-vous livrer, puis donnez votre code de remise.' },
  ],
  whyTitle: 'Plus qu’une simple annonce',
  features: [
    { title: 'Achat protégé', text: 'L’acheteur paie en ligne, Occa’Z garde les fonds et ne les verse au vendeur qu’après la remise de l’article. Fini les paiements à l’avance risqués.', cta: 'Acheter en sécurité' },
    { title: 'Louez un véhicule', text: 'Tarifs par jour, semaine ou mois, calendrier de disponibilité et réservation en quelques touches. Le prix le plus avantageux est calculé pour vous.', cta: 'Voir les locations' },
    { title: 'Livraison par Occa’Z GO', text: 'Un livreur vérifié apporte votre article jusqu’à chez vous, avec suivi et code de remise pour que tout se passe bien.', cta: 'Découvrir Occa’Z GO' },
  ],
  citiesTitle: 'Annonces par ville en Guinée',
  go: {
    title: 'Voyagez et envoyez vos colis avec Occa’Z GO',
    text: 'Occa’Z GO est l’application de covoiturage et d’envoi de colis d’Occa’Z : réservez une place chez un conducteur vérifié ou confiez un colis avec suivi.',
    links: [
      { label: 'Covoiturage', path: '/covoiturage' },
      { label: 'Envoyer un colis', path: '/envoi-colis' },
      { label: 'Devenir conducteur', path: '/devenir-conducteur' },
      { label: 'Devenir livreur', path: '/devenir-livreur' },
    ],
  },
  cta: { title: 'Prêt à vendre ou à dénicher la bonne affaire ?', text: 'Publiez gratuitement votre annonce avec photos en 2 minutes, depuis l’application.', button: 'Ouvrir dans l’application' },
  faqTitle: 'Questions fréquentes',
  faq: [
    { q: 'Faut-il un compte pour consulter les annonces ?', a: 'Non, vous pouvez parcourir les annonces sans compte. Un compte vérifié est nécessaire pour publier une annonce ou acheter.' },
    { q: 'Publier une annonce est-il payant ?', a: 'Non, publier une annonce est gratuit. Des options de mise en avant sont proposées pour être vu par plus d’acheteurs.' },
    { q: 'Comment fonctionne l’achat protégé ?', a: 'L’acheteur paie en ligne ; Occa’Z garde les fonds jusqu’à la réception de l’article, puis les reverse au vendeur. Le destinataire donne un code de remise au moment de recevoir.' },
    { q: 'Peut-on se faire livrer ?', a: 'Oui, selon l’annonce : un livreur peut livrer l’article, avec suivi et code de remise.' },
    { q: 'Comment trouver un emploi ou un logement ?', a: 'Ouvrez les catégories « Emploi » ou « Immobilier », choisissez votre ville et contactez l’annonceur par la messagerie de l’application.' },
    { q: 'Dans quels pays Occa’Z Market est-il utilisable ?', a: 'Occa’Z Market couvre la Guinée et l’Afrique de l’Ouest, avec des annonces classées par pays et par ville.' },
  ],
  language: 'Langue',
};

const en: HomeCopy = {
  h1: 'Classifieds: buy, sell, find a job or a home',
  lead: 'Real estate, vehicles, jobs, electronics, services and couriers in Guinea and West Africa. Browse listings without an account.',
  quick: [
    { slug: 'immobilier', label: 'Apartments and houses' },
    { slug: 'vehicules', label: 'Vehicles' },
    { slug: 'emploi', label: 'Jobs' },
    { slug: 'services', label: 'Services' },
  ],
  perks: ['No account needed', 'Protected purchase', 'Tracked delivery'],
  latestTitle: 'Latest listings',
  live: (n) => `${n.toLocaleString('en-GB')} listing${n > 1 ? 's' : ''} online`,
  seeCategory: 'See all',
  trust: [
    { title: 'No account needed', text: 'Browse every listing freely, without signing up.' },
    { title: 'Protected purchase', text: 'Occa’Z holds your money until the item is received.' },
    { title: 'Tracked delivery', text: 'A verified courier, live tracking and a hand-over code.' },
    { title: 'Verified sellers', text: 'Badges and ratings to choose with confidence.' },
  ],
  catsTitle: 'Browse by category',
  catsSub: 'Real estate, vehicles, jobs, electronics… find what you need in a few taps.',
  howTitle: 'How it works',
  howSub: 'From search to hand-over, everything is simple and secure.',
  steps: [
    { title: 'Find', text: 'Browse by category or by city, no account needed.' },
    { title: 'Chat', text: 'Message the seller in the app and negotiate the price.' },
    { title: 'Pay safely', text: 'Occa’Z holds the payment until the item is handed over.' },
    { title: 'Receive', text: 'Meet up or get it delivered, then give your hand-over code.' },
  ],
  whyTitle: 'More than a simple listing',
  features: [
    { title: 'Protected purchase', text: 'The buyer pays online, Occa’Z holds the funds and only releases them to the seller after hand-over. No more risky advance payments.', cta: 'Buy safely' },
    { title: 'Rent a vehicle', text: 'Daily, weekly or monthly rates, an availability calendar and booking in a few taps. The best price is calculated for you.', cta: 'See rentals' },
    { title: 'Delivery by Occa’Z GO', text: 'A verified courier brings your item to your door, with tracking and a hand-over code so everything goes smoothly.', cta: 'Discover Occa’Z GO' },
  ],
  citiesTitle: 'Listings by city in Guinea',
  go: {
    title: 'Travel and send parcels with Occa’Z GO',
    text: 'Occa’Z GO is Occa’Z’s carpooling and parcel app: book a seat with a verified driver or send a parcel with tracking.',
    links: [
      { label: 'Carpooling', path: '/covoiturage' },
      { label: 'Send a parcel', path: '/envoi-colis' },
      { label: 'Become a driver', path: '/devenir-conducteur' },
      { label: 'Become a courier', path: '/devenir-livreur' },
    ],
  },
  cta: { title: 'Ready to sell or find a great deal?', text: 'Post your listing with photos for free in 2 minutes, from the app.', button: 'Open in the app' },
  faqTitle: 'Frequently asked questions',
  faq: [
    { q: 'Do I need an account to browse listings?', a: 'No, you can browse listings without an account. A verified account is needed to post a listing or to buy.' },
    { q: 'Is posting a listing paid?', a: 'No, posting a listing is free. Promotion options are available to reach more buyers.' },
    { q: 'How does protected purchase work?', a: 'The buyer pays online; Occa’Z holds the funds until the item is received, then pays the seller. The recipient gives a hand-over code on delivery.' },
    { q: 'Can I get it delivered?', a: 'Yes, depending on the listing: a courier can deliver the item, with tracking and a hand-over code.' },
    { q: 'How do I find a job or a home?', a: 'Open the “Jobs” or “Real estate” categories, choose your city and contact the advertiser through the app messaging.' },
    { q: 'Which countries can use Occa’Z Market?', a: 'Occa’Z Market covers Guinea and West Africa, with listings sorted by country and city.' },
  ],
  language: 'Language',
};

const pt: HomeCopy = {
  h1: 'Pequenos anúncios: compre, venda, encontre emprego ou casa',
  lead: 'Imobiliário, veículos, empregos, eletrónica, serviços e estafetas na Guiné e na África Ocidental. Consulte os anúncios sem conta.',
  quick: [
    { slug: 'immobilier', label: 'Apartamentos e casas' },
    { slug: 'vehicules', label: 'Veículos' },
    { slug: 'emploi', label: 'Empregos' },
    { slug: 'services', label: 'Serviços' },
  ],
  perks: ['Sem conta', 'Compra protegida', 'Entrega acompanhada'],
  latestTitle: 'Últimos anúncios publicados',
  live: (n) => `${n.toLocaleString('pt-PT')} anúncio${n > 1 ? 's' : ''} online`,
  seeCategory: 'Ver tudo',
  trust: [
    { title: 'Sem conta', text: 'Consulte todos os anúncios livremente, sem se registar.' },
    { title: 'Compra protegida', text: 'A Occa’Z guarda o seu dinheiro até à receção do artigo.' },
    { title: 'Entrega acompanhada', text: 'Um estafeta verificado, seguimento em direto e código de entrega.' },
    { title: 'Vendedores verificados', text: 'Selos e avaliações para escolher com confiança.' },
  ],
  catsTitle: 'Explorar por categoria',
  catsSub: 'Imobiliário, veículos, emprego, eletrónica… encontre em poucos toques.',
  howTitle: 'Como funciona',
  howSub: 'Da pesquisa à entrega do artigo, tudo é simples e seguro.',
  steps: [
    { title: 'Encontre', text: 'Explore por categoria ou por cidade, sem conta.' },
    { title: 'Converse', text: 'Escreva ao vendedor na aplicação e negoceie o preço.' },
    { title: 'Pague em segurança', text: 'O pagamento fica guardado pela Occa’Z até à entrega.' },
    { title: 'Receba', text: 'Encontrem-se ou peça a entrega e depois dê o seu código de entrega.' },
  ],
  whyTitle: 'Mais do que um simples anúncio',
  features: [
    { title: 'Compra protegida', text: 'O comprador paga online, a Occa’Z guarda os fundos e só os entrega ao vendedor após a entrega do artigo. Chega de pagamentos adiantados arriscados.', cta: 'Comprar em segurança' },
    { title: 'Alugue um veículo', text: 'Preços por dia, semana ou mês, calendário de disponibilidade e reserva em poucos toques. O melhor preço é calculado por si.', cta: 'Ver aluguer' },
    { title: 'Entrega pela Occa’Z GO', text: 'Um estafeta verificado leva o artigo até si, com seguimento e código de entrega para que tudo corra bem.', cta: 'Descobrir a Occa’Z GO' },
  ],
  citiesTitle: 'Anúncios por cidade na Guiné',
  go: {
    title: 'Viaje e envie encomendas com a Occa’Z GO',
    text: 'A Occa’Z GO é a aplicação de boleias partilhadas e envio de encomendas da Occa’Z: reserve um lugar com um condutor verificado ou envie uma encomenda com seguimento.',
    links: [
      { label: 'Boleias', path: '/covoiturage' },
      { label: 'Enviar uma encomenda', path: '/envoi-colis' },
      { label: 'Ser condutor', path: '/devenir-conducteur' },
      { label: 'Ser estafeta', path: '/devenir-livreur' },
    ],
  },
  cta: { title: 'Pronto para vender ou encontrar um bom negócio?', text: 'Publique o seu anúncio com fotos gratuitamente em 2 minutos, na aplicação.', button: 'Abrir na aplicação' },
  faqTitle: 'Perguntas frequentes',
  faq: [
    { q: 'É preciso ter conta para consultar os anúncios?', a: 'Não, pode consultar os anúncios sem conta. É necessária uma conta verificada para publicar um anúncio ou comprar.' },
    { q: 'Publicar um anúncio é pago?', a: 'Não, publicar um anúncio é gratuito. Existem opções de destaque para chegar a mais compradores.' },
    { q: 'Como funciona a compra protegida?', a: 'O comprador paga online; a Occa’Z guarda os fundos até à receção do artigo e depois paga ao vendedor. O destinatário dá um código de entrega ao receber.' },
    { q: 'Posso receber em casa?', a: 'Sim, conforme o anúncio: um estafeta pode entregar o artigo, com seguimento e código de entrega.' },
    { q: 'Como encontrar emprego ou casa?', a: 'Abra as categorias «Emprego» ou «Imobiliário», escolha a sua cidade e contacte o anunciante pela mensagem da aplicação.' },
    { q: 'Em que países se pode usar o Occa’Z Market?', a: 'O Occa’Z Market cobre a Guiné e a África Ocidental, com anúncios organizados por país e cidade.' },
  ],
  language: 'Idioma',
};

export const HOME: Record<Lang, HomeCopy> = { fr, en, pt };
