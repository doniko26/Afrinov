import type { Lang } from '@/lib/types';
import { LEGAL } from './legal-config';

export type LegalSection = { h: string; p?: string[]; ul?: string[] };
export type LegalDoc = { title: string; intro: string; sections: LegalSection[] };
export type LegalKind = 'privacy' | 'terms' | 'delete';

const { app, publisher, address, email } = LEGAL;

const privacy: Record<Lang, LegalDoc> = {
  fr: {
    title: 'Politique de confidentialité',
    intro: `${app} est une plateforme de petites annonces pour l'Afrique de l'Ouest (immobilier, véhicules, emploi, services…). Cette politique explique quelles données nous collectons, pourquoi, et comment vous gardez le contrôle.`,
    sections: [
      { h: '1. Responsable du traitement', p: [`${publisher}, ${address}. Contact : ${email}.`] },
      { h: '2. Données collectées', ul: [
        'Compte : nom, prénom, e-mail, téléphone, mot de passe (stocké sous forme hachée, jamais en clair), photo de profil.',
        'Connexion avec Google : nom, e-mail et photo fournis par Google. Nous n’accédons à aucune autre donnée de votre compte Google.',
        'Annonces : textes, photos, prix, localisation que vous publiez volontairement.',
        'Messagerie : messages échangés avec d’autres utilisateurs.',
        'Vérification d’identité (facultative) : pièce d’identité, conservée dans un espace privé et visible uniquement des modérateurs habilités.',
        'Données techniques : type d’appareil, adresse IP, journaux de sécurité, jeton de notifications push.',
      ] },
      { h: '3. Finalités', ul: [
        'Créer et sécuriser votre compte, publier et afficher vos annonces.',
        'Permettre la mise en relation entre acheteurs et vendeurs.',
        'Envoyer des notifications utiles (messages, état de vos annonces).',
        'Prévenir la fraude et les abus, modérer les contenus.',
        'Respecter nos obligations légales.',
      ] },
      { h: '4. Base légale', p: ['Exécution du service que vous demandez, votre consentement (notifications, vérification d’identité), notre intérêt légitime de sécurité, et nos obligations légales.'] },
      { h: '5. Partage des données', p: ['Nous ne vendons jamais vos données. Elles sont partagées uniquement avec :'], ul: [
        'les autres utilisateurs, pour les informations que vous rendez publiques (annonce, nom affiché) ;',
        'nos prestataires techniques : hébergement de l’API (Render), base de données (Neon), stockage d’images (Cloudinary), notifications (Expo / Google Firebase), authentification (Google) ;',
        'les autorités, lorsque la loi l’exige.',
      ] },
      { h: '6. Transferts hors de votre pays', p: ['Nos prestataires peuvent être situés hors de votre pays de résidence (Union européenne, États-Unis). Nous choisissons des prestataires offrant des garanties appropriées.'] },
      { h: '7. Durée de conservation', p: ['Vos données sont conservées tant que votre compte est actif. À la suppression du compte, vos informations personnelles sont anonymisées et vos annonces archivées ; certaines données de sécurité peuvent être gardées le temps légal nécessaire.'] },
      { h: '8. Vos droits', p: [`Vous pouvez accéder à vos données, les corriger, les exporter, vous opposer à un traitement ou les supprimer. Vous pouvez supprimer votre compte à tout moment depuis l’application (Réglages › Supprimer mon compte) ou via la page de suppression. Pour toute demande : ${email}.`] },
      { h: '9. Sécurité', p: ['Mots de passe hachés (Argon2id), connexions chiffrées (HTTPS), verrouillage après tentatives échouées, accès restreint aux pièces d’identité.'] },
      { h: '10. Mineurs', p: ['Le service est destiné aux personnes de 18 ans et plus. Nous ne collectons pas sciemment de données d’enfants.'] },
      { h: '11. Modifications', p: ['Nous pouvons mettre à jour cette politique ; la date de dernière mise à jour figure en haut de page. En cas de changement important, nous vous en informerons dans l’application.'] },
    ],
  },
  en: {
    title: 'Privacy Policy',
    intro: `${app} is a classifieds platform for West Africa (real estate, vehicles, jobs, services…). This policy explains what data we collect, why, and how you stay in control.`,
    sections: [
      { h: '1. Data controller', p: [`${publisher}, ${address}. Contact: ${email}.`] },
      { h: '2. Data we collect', ul: [
        'Account: first and last name, email, phone number, password (stored hashed, never in clear text), profile picture.',
        'Sign-in with Google: name, email and picture provided by Google. We do not access any other data from your Google account.',
        'Listings: text, photos, price and location you choose to publish.',
        'Messaging: messages exchanged with other users.',
        'Identity verification (optional): ID document, stored in a private space visible only to authorised moderators.',
        'Technical data: device type, IP address, security logs, push notification token.',
      ] },
      { h: '3. Purposes', ul: [
        'Create and secure your account, publish and display your listings.',
        'Connect buyers and sellers.',
        'Send useful notifications (messages, listing status).',
        'Prevent fraud and abuse, moderate content.',
        'Comply with legal obligations.',
      ] },
      { h: '4. Legal basis', p: ['Performance of the service you request, your consent (notifications, identity verification), our legitimate security interests, and legal obligations.'] },
      { h: '5. Sharing', p: ['We never sell your data. It is shared only with:'], ul: [
        'other users, for the information you make public (listing, display name);',
        'our technical providers: API hosting (Render), database (Neon), image storage (Cloudinary), notifications (Expo / Google Firebase), authentication (Google);',
        'authorities, where required by law.',
      ] },
      { h: '6. International transfers', p: ['Our providers may be located outside your country of residence (European Union, United States). We choose providers offering appropriate safeguards.'] },
      { h: '7. Retention', p: ['Your data is kept while your account is active. When you delete your account, your personal information is anonymised and your listings are archived; some security data may be kept for the legally required period.'] },
      { h: '8. Your rights', p: [`You may access, correct, export, object to the processing of, or delete your data. You can delete your account at any time from the app (Settings › Delete my account) or via the deletion page. For any request: ${email}.`] },
      { h: '9. Security', p: ['Hashed passwords (Argon2id), encrypted connections (HTTPS), lockout after failed attempts, restricted access to ID documents.'] },
      { h: '10. Minors', p: ['The service is intended for people aged 18 and over. We do not knowingly collect children’s data.'] },
      { h: '11. Changes', p: ['We may update this policy; the last update date appears at the top of the page. For significant changes we will notify you in the app.'] },
    ],
  },
  pt: {
    title: 'Política de Privacidade',
    intro: `${app} é uma plataforma de anúncios classificados para a África Ocidental (imóveis, veículos, emprego, serviços…). Esta política explica quais dados recolhemos, porquê e como mantém o controlo.`,
    sections: [
      { h: '1. Responsável pelo tratamento', p: [`${publisher}, ${address}. Contacto: ${email}.`] },
      { h: '2. Dados recolhidos', ul: [
        'Conta: nome, apelido, e-mail, telefone, palavra-passe (armazenada com hash, nunca em texto simples), foto de perfil.',
        'Início de sessão com Google: nome, e-mail e foto fornecidos pela Google. Não acedemos a nenhum outro dado da sua conta Google.',
        'Anúncios: textos, fotos, preço e localização que decide publicar.',
        'Mensagens: mensagens trocadas com outros utilizadores.',
        'Verificação de identidade (opcional): documento de identificação, guardado num espaço privado visível apenas por moderadores autorizados.',
        'Dados técnicos: tipo de dispositivo, endereço IP, registos de segurança, token de notificações push.',
      ] },
      { h: '3. Finalidades', ul: [
        'Criar e proteger a sua conta, publicar e apresentar os seus anúncios.',
        'Pôr em contacto compradores e vendedores.',
        'Enviar notificações úteis (mensagens, estado dos anúncios).',
        'Prevenir fraude e abusos, moderar conteúdos.',
        'Cumprir obrigações legais.',
      ] },
      { h: '4. Base legal', p: ['Execução do serviço solicitado, o seu consentimento (notificações, verificação de identidade), o nosso interesse legítimo de segurança e obrigações legais.'] },
      { h: '5. Partilha', p: ['Nunca vendemos os seus dados. São partilhados apenas com:'], ul: [
        'outros utilizadores, para as informações que torna públicas (anúncio, nome apresentado);',
        'os nossos prestadores técnicos: alojamento da API (Render), base de dados (Neon), armazenamento de imagens (Cloudinary), notificações (Expo / Google Firebase), autenticação (Google);',
        'as autoridades, quando a lei o exigir.',
      ] },
      { h: '6. Transferências internacionais', p: ['Os nossos prestadores podem estar fora do seu país de residência (União Europeia, Estados Unidos). Escolhemos prestadores com garantias adequadas.'] },
      { h: '7. Conservação', p: ['Os seus dados são conservados enquanto a conta estiver ativa. Ao eliminar a conta, as suas informações pessoais são anonimizadas e os anúncios arquivados; alguns dados de segurança podem ser mantidos pelo prazo legal.'] },
      { h: '8. Os seus direitos', p: [`Pode aceder, corrigir, exportar, opor-se ao tratamento ou eliminar os seus dados. Pode eliminar a conta a qualquer momento na aplicação (Definições › Eliminar a minha conta) ou na página de eliminação. Para qualquer pedido: ${email}.`] },
      { h: '9. Segurança', p: ['Palavras-passe com hash (Argon2id), ligações cifradas (HTTPS), bloqueio após tentativas falhadas, acesso restrito aos documentos de identificação.'] },
      { h: '10. Menores', p: ['O serviço destina-se a pessoas com 18 anos ou mais. Não recolhemos intencionalmente dados de crianças.'] },
      { h: '11. Alterações', p: ['Podemos atualizar esta política; a data da última atualização figura no topo da página. Em caso de alterações importantes, informaremos na aplicação.'] },
    ],
  },
};

const terms: Record<Lang, LegalDoc> = {
  fr: {
    title: 'Conditions d’utilisation',
    intro: `Ces conditions encadrent l’utilisation de ${app} (application mobile et site). En créant un compte ou en utilisant le service, vous les acceptez.`,
    sections: [
      { h: '1. Le service', p: [`${app} est une plateforme de mise en relation : nous hébergeons des annonces publiées par des utilisateurs mais ne sommes partie à aucune transaction entre acheteurs et vendeurs.`] },
      { h: '2. Compte', ul: [
        'Vous devez avoir 18 ans ou plus et fournir des informations exactes.',
        'Vous êtes responsable de la confidentialité de votre mot de passe et de l’activité de votre compte.',
        'Un compte par personne ; tout usage frauduleux peut entraîner une suspension.',
      ] },
      { h: '3. Contenus et annonces', ul: [
        'Vous restez propriétaire de vos contenus et nous accordez une licence limitée pour les afficher dans le service.',
        'Vos annonces doivent être exactes, légales et vous appartenir (photos comprises).',
        'Sont interdits : produits illicites, contrefaçons, armes, drogues, contenus sexuels, haineux ou violents, arnaques, annonces trompeuses, spam.',
        'Nous pouvons modérer, refuser ou retirer toute annonce non conforme.',
      ] },
      { h: '4. Transactions entre utilisateurs', p: ['Les échanges, paiements et livraisons se font sous votre seule responsabilité. Nous vous conseillons de rencontrer le vendeur dans un lieu public, de vérifier le bien avant tout paiement et de ne jamais envoyer d’argent à l’avance à un inconnu.'] },
      { h: '5. Comportement', p: ['Respectez les autres utilisateurs. Il est interdit de harceler, d’usurper une identité, de collecter des données d’autrui, de perturber le service ou de contourner ses protections.'] },
      { h: '6. Suspension et suppression', p: ['Nous pouvons suspendre ou fermer un compte en cas de violation de ces conditions. Vous pouvez supprimer votre compte à tout moment depuis l’application.'] },
      { h: '7. Disponibilité', p: ['Le service est fourni « en l’état » ; nous mettons tout en œuvre pour le maintenir disponible mais ne garantissons pas l’absence d’interruption ou d’erreur.'] },
      { h: '8. Responsabilité', p: ['Dans les limites permises par la loi, nous ne sommes pas responsables des contenus publiés par les utilisateurs, des transactions conclues entre eux, ni des dommages indirects liés à l’usage du service.'] },
      { h: '9. Données personnelles', p: ['Le traitement de vos données est décrit dans notre Politique de confidentialité.'] },
      { h: '10. Modifications', p: ['Nous pouvons modifier ces conditions ; la poursuite de l’usage vaut acceptation. La date de mise à jour figure en haut de page.'] },
      { h: '11. Droit applicable et contact', p: [`Ces conditions sont régies par le droit français, sous réserve des règles impératives de protection des consommateurs de votre pays. Contact : ${email}.`] },
    ],
  },
  en: {
    title: 'Terms of Use',
    intro: `These terms govern your use of ${app} (mobile app and website). By creating an account or using the service you accept them.`,
    sections: [
      { h: '1. The service', p: [`${app} is a matching platform: we host listings published by users but are not a party to any transaction between buyers and sellers.`] },
      { h: '2. Account', ul: [
        'You must be 18 or older and provide accurate information.',
        'You are responsible for keeping your password confidential and for activity on your account.',
        'One account per person; fraudulent use may lead to suspension.',
      ] },
      { h: '3. Content and listings', ul: [
        'You keep ownership of your content and grant us a limited licence to display it within the service.',
        'Your listings must be accurate, lawful and yours to publish (photos included).',
        'Prohibited: illegal goods, counterfeits, weapons, drugs, sexual, hateful or violent content, scams, misleading listings, spam.',
        'We may moderate, refuse or remove any non-compliant listing.',
      ] },
      { h: '4. Transactions between users', p: ['Exchanges, payments and deliveries are at your sole risk. We advise meeting sellers in a public place, inspecting the item before paying, and never sending money in advance to a stranger.'] },
      { h: '5. Conduct', p: ['Respect other users. Harassment, impersonation, collecting others’ data, disrupting the service or bypassing its protections is forbidden.'] },
      { h: '6. Suspension and deletion', p: ['We may suspend or close an account for breach of these terms. You can delete your account at any time from the app.'] },
      { h: '7. Availability', p: ['The service is provided “as is”; we do our best to keep it available but do not guarantee it will be uninterrupted or error-free.'] },
      { h: '8. Liability', p: ['To the extent permitted by law, we are not liable for content posted by users, transactions between them, or indirect damages arising from use of the service.'] },
      { h: '9. Personal data', p: ['How we process your data is described in our Privacy Policy.'] },
      { h: '10. Changes', p: ['We may amend these terms; continued use means acceptance. The update date appears at the top of the page.'] },
      { h: '11. Governing law and contact', p: [`These terms are governed by French law, subject to mandatory consumer-protection rules in your country. Contact: ${email}.`] },
    ],
  },
  pt: {
    title: 'Termos de Utilização',
    intro: `Estes termos regem a utilização do ${app} (aplicação móvel e site). Ao criar uma conta ou usar o serviço, aceita-os.`,
    sections: [
      { h: '1. O serviço', p: [`O ${app} é uma plataforma de ligação: alojamos anúncios publicados por utilizadores mas não somos parte em nenhuma transação entre compradores e vendedores.`] },
      { h: '2. Conta', ul: [
        'Deve ter 18 anos ou mais e fornecer informações exatas.',
        'É responsável pela confidencialidade da palavra-passe e pela atividade da sua conta.',
        'Uma conta por pessoa; o uso fraudulento pode levar à suspensão.',
      ] },
      { h: '3. Conteúdos e anúncios', ul: [
        'Mantém a propriedade dos seus conteúdos e concede-nos uma licença limitada para os apresentar no serviço.',
        'Os anúncios devem ser exatos, legais e da sua titularidade (fotos incluídas).',
        'Proibido: produtos ilícitos, contrafações, armas, drogas, conteúdos sexuais, de ódio ou violentos, burlas, anúncios enganosos, spam.',
        'Podemos moderar, recusar ou remover qualquer anúncio não conforme.',
      ] },
      { h: '4. Transações entre utilizadores', p: ['Trocas, pagamentos e entregas são da sua exclusiva responsabilidade. Aconselhamos encontrar o vendedor num local público, verificar o bem antes de pagar e nunca enviar dinheiro adiantado a um desconhecido.'] },
      { h: '5. Conduta', p: ['Respeite os outros utilizadores. É proibido assediar, usurpar identidade, recolher dados de terceiros, perturbar o serviço ou contornar as suas proteções.'] },
      { h: '6. Suspensão e eliminação', p: ['Podemos suspender ou encerrar uma conta em caso de violação destes termos. Pode eliminar a sua conta a qualquer momento na aplicação.'] },
      { h: '7. Disponibilidade', p: ['O serviço é prestado “tal como está”; esforçamo-nos por mantê-lo disponível mas não garantimos ausência de interrupções ou erros.'] },
      { h: '8. Responsabilidade', p: ['Na medida permitida por lei, não somos responsáveis pelos conteúdos dos utilizadores, pelas transações entre eles, nem por danos indiretos decorrentes do uso do serviço.'] },
      { h: '9. Dados pessoais', p: ['O tratamento dos seus dados está descrito na nossa Política de Privacidade.'] },
      { h: '10. Alterações', p: ['Podemos alterar estes termos; a continuação do uso implica aceitação. A data de atualização figura no topo da página.'] },
      { h: '11. Lei aplicável e contacto', p: [`Estes termos regem-se pela lei francesa, sem prejuízo das normas imperativas de proteção do consumidor do seu país. Contacto: ${email}.`] },
    ],
  },
};

const del: Record<Lang, LegalDoc> = {
  fr: {
    title: 'Supprimer mon compte et mes données',
    intro: `Vous pouvez supprimer votre compte ${app} et vos données personnelles à tout moment.`,
    sections: [
      { h: 'Depuis l’application (recommandé)', ul: ['Ouvrez l’application Occa’Z Market.', 'Allez dans Réglages.', 'Touchez « Supprimer mon compte » puis confirmez.'] },
      { h: 'Par e-mail', p: [`Envoyez une demande depuis l’adresse de votre compte à ${email} avec l’objet « Suppression de compte ». Nous traitons la demande sous 30 jours.`] },
      { h: 'Ce qui est supprimé', ul: [
        'Vos informations personnelles (nom, e-mail, téléphone, photo) sont anonymisées.',
        'Vos annonces sont archivées et ne sont plus visibles.',
        'Vos appareils de notifications et vos sessions sont révoqués.',
      ] },
      { h: 'Ce qui peut être conservé', p: ['Certaines données de sécurité et de facturation peuvent être conservées le temps exigé par la loi, puis supprimées.'] },
    ],
  },
  en: {
    title: 'Delete my account and data',
    intro: `You can delete your ${app} account and personal data at any time.`,
    sections: [
      { h: 'From the app (recommended)', ul: ['Open the Occa’Z Market app.', 'Go to Settings.', 'Tap “Delete my account” and confirm.'] },
      { h: 'By email', p: [`Send a request from your account email to ${email} with the subject “Account deletion”. We process requests within 30 days.`] },
      { h: 'What is deleted', ul: [
        'Your personal information (name, email, phone, picture) is anonymised.',
        'Your listings are archived and no longer visible.',
        'Your notification devices and sessions are revoked.',
      ] },
      { h: 'What may be retained', p: ['Some security and billing data may be kept for the period required by law, then deleted.'] },
    ],
  },
  pt: {
    title: 'Eliminar a minha conta e dados',
    intro: `Pode eliminar a sua conta ${app} e os seus dados pessoais a qualquer momento.`,
    sections: [
      { h: 'Na aplicação (recomendado)', ul: ['Abra a aplicação Occa’Z Market.', 'Vá a Definições.', 'Toque em «Eliminar a minha conta» e confirme.'] },
      { h: 'Por e-mail', p: [`Envie um pedido a partir do e-mail da sua conta para ${email} com o assunto «Eliminação de conta». Tratamos os pedidos em 30 dias.`] },
      { h: 'O que é eliminado', ul: [
        'As suas informações pessoais (nome, e-mail, telefone, foto) são anonimizadas.',
        'Os seus anúncios são arquivados e deixam de estar visíveis.',
        'Os dispositivos de notificações e as sessões são revogados.',
      ] },
      { h: 'O que pode ser conservado', p: ['Alguns dados de segurança e faturação podem ser mantidos pelo prazo exigido por lei e depois eliminados.'] },
    ],
  },
};

export const LEGAL_DOCS: Record<LegalKind, Record<Lang, LegalDoc>> = { privacy, terms, delete: del };

export const LEGAL_LABELS: Record<Lang, { updated: string; privacy: string; terms: string; delete: string; back: string }> = {
  fr: { updated: 'Dernière mise à jour', privacy: 'Confidentialité', terms: 'Conditions', delete: 'Suppression du compte', back: 'Retour' },
  en: { updated: 'Last updated', privacy: 'Privacy', terms: 'Terms', delete: 'Account deletion', back: 'Back' },
  pt: { updated: 'Última atualização', privacy: 'Privacidade', terms: 'Termos', delete: 'Eliminar conta', back: 'Voltar' },
};
