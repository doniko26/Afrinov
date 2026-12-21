// web/src/content/install.ts
//
// [21/12/2026] v1 — Textes de la page « Installer l'application » (/installer) en français, anglais et portugais.
import type { Lang } from '@/lib/types';

export interface InstallCopy {
  metaTitle: string;
  metaDescription: string;
  h1: string;
  lead: string;
  android: string;
  androidApk: string;
  androidPlay: string;
  ios: string;
  iosSoon: string;
  soon: string;
  soonNote: string;
  detectedAndroid: string;
  detectedIos: string;
  detectedDesktop: string;
  desktopHint: string;
  sendWhatsApp: string;
  whatsappText: string;
  copyLink: string;
  copied: string;
  alreadyInstalled: string;
  openApp: string;
  stepsTitle: string;
  steps: { title: string; text: string }[];
  perksTitle: string;
  perks: { title: string; text: string }[];
  safeTitle: string;
  safeText: string;
  webTitle: string;
  webText: string;
  webButton: string;
}

export const INSTALL: Record<Lang, InstallCopy> = {
  fr: {
    metaTitle: 'Installer l’application Occa’Z Market — Android',
    metaDescription: 'Installez l’application Occa’Z Market sur votre téléphone : petites annonces, achat protégé et livraison, en quelques touches.',
    h1: 'Installez Occa’Z Market sur votre téléphone',
    lead: 'Publiez, discutez avec les vendeurs, payez en sécurité et suivez vos livraisons : tout est plus rapide dans l’application.',
    android: 'Android',
    androidApk: 'Télécharger l’application (Android)',
    androidPlay: 'Disponible sur Google Play',
    ios: 'iPhone',
    iosSoon: 'L’application iPhone arrive bientôt. En attendant, consultez les annonces directement sur le site.',
    soon: 'Bientôt disponible',
    soonNote: 'Le lien de téléchargement arrive très vite. Vous pouvez déjà parcourir les annonces sur le site.',
    detectedAndroid: 'Votre téléphone Android est reconnu',
    detectedIos: 'iPhone détecté',
    detectedDesktop: 'Vous êtes sur ordinateur',
    desktopHint: 'Ouvrez cette page depuis votre téléphone Android, ou envoyez-vous le lien.',
    sendWhatsApp: 'M’envoyer le lien sur WhatsApp',
    whatsappText: 'Installez Occa’Z Market, les petites annonces d’Afrique de l’Ouest :',
    copyLink: 'Copier le lien',
    copied: 'Lien copié ✔',
    alreadyInstalled: 'Déjà installée ?',
    openApp: 'Ouvrir l’application',
    stepsTitle: 'Comment l’installer ?',
    steps: [
      { title: 'Touchez « Télécharger »', text: 'Le fichier de l’application se télécharge sur votre téléphone, il est léger.' },
      { title: 'Ouvrez le fichier', text: 'Touchez la notification de fin de téléchargement, ou ouvrez-le depuis « Téléchargements ».' },
      { title: 'Autorisez l’installation', text: 'Si Android le demande, autorisez votre navigateur à installer des applications, une seule fois.' },
      { title: 'Touchez « Installer »', text: 'L’icône Occa’Z Market apparaît avec vos applications. Ouvrez-la et c’est prêt.' },
    ],
    perksTitle: 'Pourquoi passer par l’application ?',
    perks: [
      { title: 'Notifications', text: 'Soyez prévenu dès qu’un vendeur vous répond ou qu’une annonce correspond à votre recherche.' },
      { title: 'Achat protégé', text: 'Payez en ligne : l’argent n’est versé au vendeur qu’après la remise de l’article.' },
      { title: 'Livraison suivie', text: 'Un livreur vérifié, un suivi en direct et un code de remise.' },
      { title: 'Publier en 2 minutes', text: 'Photos, prix, ville : votre annonce est en ligne gratuitement.' },
    ],
    safeTitle: 'Un fichier sûr',
    safeText: 'Téléchargez l’application uniquement depuis cette page ou depuis Google Play. Occa’Z ne vous demandera jamais votre mot de passe par message.',
    webTitle: 'Pas envie d’installer ?',
    webText: 'Parcourez toutes les annonces directement sur le site, sans compte.',
    webButton: 'Voir les annonces',
  },
  en: {
    metaTitle: 'Install the Occa’Z Market app — Android',
    metaDescription: 'Install the Occa’Z Market app on your phone: classifieds, protected purchase and delivery in a few taps.',
    h1: 'Install Occa’Z Market on your phone',
    lead: 'Post, chat with sellers, pay safely and track your deliveries: everything is faster in the app.',
    android: 'Android',
    androidApk: 'Download the app (Android)',
    androidPlay: 'Available on Google Play',
    ios: 'iPhone',
    iosSoon: 'The iPhone app is coming soon. Meanwhile, browse listings directly on the website.',
    soon: 'Coming soon',
    soonNote: 'The download link is coming very soon. You can already browse listings on the website.',
    detectedAndroid: 'Your Android phone is recognised',
    detectedIos: 'iPhone detected',
    detectedDesktop: 'You are on a computer',
    desktopHint: 'Open this page from your Android phone, or send yourself the link.',
    sendWhatsApp: 'Send me the link on WhatsApp',
    whatsappText: 'Install Occa’Z Market, West Africa’s classifieds:',
    copyLink: 'Copy link',
    copied: 'Link copied ✔',
    alreadyInstalled: 'Already installed?',
    openApp: 'Open the app',
    stepsTitle: 'How to install it',
    steps: [
      { title: 'Tap “Download”', text: 'The app file downloads to your phone. It is light.' },
      { title: 'Open the file', text: 'Tap the download-complete notification, or open it from “Downloads”.' },
      { title: 'Allow the installation', text: 'If Android asks, allow your browser to install apps, just once.' },
      { title: 'Tap “Install”', text: 'The Occa’Z Market icon appears with your apps. Open it and you are ready.' },
    ],
    perksTitle: 'Why use the app?',
    perks: [
      { title: 'Notifications', text: 'Get told as soon as a seller replies or a listing matches your search.' },
      { title: 'Protected purchase', text: 'Pay online: the seller is paid only after the item is handed over.' },
      { title: 'Tracked delivery', text: 'A verified courier, live tracking and a handover code.' },
      { title: 'Post in 2 minutes', text: 'Photos, price, city: your listing is online for free.' },
    ],
    safeTitle: 'A safe file',
    safeText: 'Download the app only from this page or from Google Play. Occa’Z will never ask for your password in a message.',
    webTitle: 'Rather not install?',
    webText: 'Browse all listings directly on the website, no account needed.',
    webButton: 'See listings',
  },
  pt: {
    metaTitle: 'Instalar a aplicação Occa’Z Market — Android',
    metaDescription: 'Instale a aplicação Occa’Z Market no telemóvel: anúncios, compra protegida e entrega em poucos toques.',
    h1: 'Instale o Occa’Z Market no telemóvel',
    lead: 'Publique, converse com vendedores, pague em segurança e acompanhe as entregas: tudo é mais rápido na aplicação.',
    android: 'Android',
    androidApk: 'Transferir a aplicação (Android)',
    androidPlay: 'Disponível no Google Play',
    ios: 'iPhone',
    iosSoon: 'A aplicação para iPhone chega em breve. Entretanto, veja os anúncios diretamente no site.',
    soon: 'Brevemente',
    soonNote: 'A ligação de transferência chega muito em breve. Já pode ver os anúncios no site.',
    detectedAndroid: 'O seu telemóvel Android foi reconhecido',
    detectedIos: 'iPhone detetado',
    detectedDesktop: 'Está num computador',
    desktopHint: 'Abra esta página no seu telemóvel Android, ou envie a ligação a si próprio.',
    sendWhatsApp: 'Enviar-me a ligação por WhatsApp',
    whatsappText: 'Instale o Occa’Z Market, os anúncios da África Ocidental:',
    copyLink: 'Copiar ligação',
    copied: 'Ligação copiada ✔',
    alreadyInstalled: 'Já instalada?',
    openApp: 'Abrir a aplicação',
    stepsTitle: 'Como instalar',
    steps: [
      { title: 'Toque em «Transferir»', text: 'O ficheiro da aplicação é transferido para o telemóvel. É leve.' },
      { title: 'Abra o ficheiro', text: 'Toque na notificação de transferência concluída, ou abra-o em «Transferências».' },
      { title: 'Autorize a instalação', text: 'Se o Android pedir, autorize o navegador a instalar aplicações, uma só vez.' },
      { title: 'Toque em «Instalar»', text: 'O ícone Occa’Z Market aparece com as suas aplicações. Abra e está pronto.' },
    ],
    perksTitle: 'Porquê usar a aplicação?',
    perks: [
      { title: 'Notificações', text: 'Seja avisado assim que um vendedor responde ou um anúncio corresponde à sua pesquisa.' },
      { title: 'Compra protegida', text: 'Pague online: o vendedor só recebe depois da entrega do artigo.' },
      { title: 'Entrega acompanhada', text: 'Um estafeta verificado, acompanhamento em direto e um código de entrega.' },
      { title: 'Publicar em 2 minutos', text: 'Fotos, preço, cidade: o seu anúncio fica online gratuitamente.' },
    ],
    safeTitle: 'Um ficheiro seguro',
    safeText: 'Transfira a aplicação apenas desta página ou do Google Play. O Occa’Z nunca lhe pedirá a palavra-passe por mensagem.',
    webTitle: 'Prefere não instalar?',
    webText: 'Veja todos os anúncios diretamente no site, sem conta.',
    webButton: 'Ver anúncios',
  },
};
