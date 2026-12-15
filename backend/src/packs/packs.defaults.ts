import type { PayoutMethod } from '@prisma/client';
import type { PayChannel } from './pack.logic';

/** Texte multilingue stocké dans `legal.addendum`. */
export type Tri = { fr: string; en: string; pt: string };

export interface PackSeed {
  countryCode: string;
  status: 'DRAFT' | 'ACTIVE';
  listingEnabled: boolean;
  residenceEnabled: boolean;
  payFromEnabled: boolean;
  payToEnabled: boolean;
  chargeCurrency?: string;
  payChannels: PayChannel[];
  provider?: 'stripe' | 'cinetpay';
  payoutMethods: PayoutMethod[];
  minPaymentPivot?: number;
  maxPaymentPivot?: number;
  kycThresholdPivot?: number;
  legal: { entity?: string; authority?: string; mediator?: string; addendum?: Tri };
  /** Points de conformité à valider avant l'ouverture (clés fixes, libellés dans l'interface). */
  complianceKeys: string[];
  notes?: string;
}

const BASE_KEYS = ['terms', 'privacy', 'paymentProvider', 'identity'];

/** Zone UEMOA : encaisser pour le compte de tiers suppose un agrément BCEAO ou un prestataire agréé. */
const UEMOA = ['SN', 'CI', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GW'];

const PAYOUT_BY_COUNTRY: Record<string, PayoutMethod[]> = {
  GN: ['ORANGE_MONEY', 'MTN_MOMO', 'BANK'],
  SN: ['ORANGE_MONEY', 'WAVE', 'BANK'],
  CI: ['ORANGE_MONEY', 'MTN_MOMO', 'WAVE', 'MOOV_MONEY', 'BANK'],
  ML: ['ORANGE_MONEY', 'MOOV_MONEY', 'BANK'],
  BF: ['ORANGE_MONEY', 'MOOV_MONEY', 'WAVE', 'BANK'],
  NE: ['ORANGE_MONEY', 'MOOV_MONEY', 'BANK'],
  TG: ['MOOV_MONEY', 'OTHER', 'BANK'],
  BJ: ['MTN_MOMO', 'MOOV_MONEY', 'BANK'],
  GW: ['ORANGE_MONEY', 'BANK'],
  SL: ['ORANGE_MONEY', 'BANK'],
  LR: ['ORANGE_MONEY', 'MTN_MOMO', 'BANK'],
  GH: ['MTN_MOMO', 'OTHER', 'BANK'],
  NG: ['OTHER', 'BANK'],
  GM: ['OTHER', 'BANK'],
  CV: ['BANK', 'OTHER'],
  MR: ['OTHER', 'BANK'],
};

export const WEST_AFRICA_CODES = Object.keys(PAYOUT_BY_COUNTRY);

/** Pack d'un pays d'Afrique de l'Ouest : ouvert, on y publie, on y encaisse, la diaspora peut payer vers lui. */
export function westAfricaPack(code: string): PackSeed {
  return {
    countryCode: code,
    status: 'ACTIVE',
    listingEnabled: true,
    residenceEnabled: true,
    payFromEnabled: false,
    payToEnabled: true,
    payChannels: [],
    payoutMethods: PAYOUT_BY_COUNTRY[code] ?? ['BANK', 'OTHER'],
    legal: {},
    complianceKeys: UEMOA.includes(code) ? [...BASE_KEYS, 'bceao'] : BASE_KEYS,
  };
}

const FR_ADDENDUM: Tri = {
  fr: "Occa’Z Market est un intermédiaire de mise en relation : le contrat est conclu directement entre l'acheteur et le vendeur. Pour un paiement à distance, les fonds sont conservés en séquestre par un prestataire de paiement jusqu'à la remise du bien, puis versés au vendeur. Vous pouvez contacter le médiateur de la consommation indiqué ci-dessous en cas de litige.",
  en: 'Occa’Z Market is a matchmaking intermediary: the contract is concluded directly between buyer and seller. For remote payments, funds are held in escrow by a payment provider until the item is handed over, then paid to the seller. You may contact the consumer mediator below in case of dispute.',
  pt: 'O Occa’Z Market é um intermediário: o contrato é celebrado diretamente entre comprador e vendedor. Nos pagamentos à distância, os fundos ficam em depósito por um prestador de pagamento até à entrega do bem e só depois são pagos ao vendedor. Em caso de litígio, pode contactar o mediador de consumo indicado abaixo.',
};

const US_ADDENDUM: Tri = {
  fr: "Occa’Z Market est un intermédiaire de mise en relation, pas une banque. Les paiements par carte ou virement sont traités par un prestataire agréé ; les fonds sont conservés jusqu'à la remise du bien. Les montants sont facturés en dollars américains au taux affiché avant paiement.",
  en: 'Occa’Z Market is a marketplace intermediary, not a bank. Card and bank payments are processed by a licensed provider; funds are held until the item is handed over. Amounts are charged in US dollars at the rate shown before you pay.',
  pt: 'O Occa’Z Market é um intermediário de mercado, não um banco. Os pagamentos por cartão ou transferência são tratados por um prestador autorizado; os fundos ficam retidos até à entrega do bem. Os valores são cobrados em dólares americanos à taxa mostrada antes do pagamento.',
};

/**
 * Pays de résidence de la diaspora. On n'y publie pas d'annonces (listingEnabled = false) : on y
 * habite et on paie DEPUIS ces pays. Le pack reste en brouillon tant que l'admin ne l'a pas ouvert.
 */
export const DIASPORA_PACKS: PackSeed[] = [
  {
    countryCode: 'FR',
    status: 'DRAFT',
    listingEnabled: false,
    residenceEnabled: true,
    payFromEnabled: true,
    payToEnabled: false,
    chargeCurrency: 'EUR',
    payChannels: ['CARD', 'MOBILE_MONEY', 'BANK_TRANSFER'],
    provider: 'stripe',
    payoutMethods: [],
    minPaymentPivot: 10,
    maxPaymentPivot: 5000,
    kycThresholdPivot: 150,
    legal: { authority: 'CNIL', mediator: '', addendum: FR_ADDENDUM },
    complianceKeys: [...BASE_KEYS, 'mediator', 'dac7', 'dsa'],
    notes: "À valider avec un juriste avant ouverture : séquestre via prestataire agréé, déclaration DAC7, point de contact DSA, médiateur de la consommation.",
  },
  {
    countryCode: 'US',
    status: 'DRAFT',
    listingEnabled: false,
    residenceEnabled: true,
    payFromEnabled: true,
    payToEnabled: false,
    chargeCurrency: 'USD',
    payChannels: ['CARD', 'MOBILE_MONEY', 'BANK_TRANSFER'],
    provider: 'stripe',
    payoutMethods: [],
    minPaymentPivot: 10,
    maxPaymentPivot: 5000,
    kycThresholdPivot: 150,
    legal: { authority: 'FTC', addendum: US_ADDENDUM },
    complianceKeys: [...BASE_KEYS, 'moneyTransmitter', 'privacyStates'],
    notes: "À valider avec un juriste avant ouverture : ne pas détenir soi-même les fonds (prestataire titulaire des licences money transmitter), règles de confidentialité des États (CCPA).",
  },
];

/** Pays de résidence à créer en base (le pack n'existe que si le pays existe). */
export const DIASPORA_COUNTRIES = [
  { code: 'FR', name: { fr: 'France', en: 'France', pt: 'França' }, dialCode: '+33', flag: '🇫🇷', currencyCode: 'EUR', defaultLocale: 'fr' as const, phoneRegex: '^\\+33[67]\\d{8}$', sortOrder: 100 },
  { code: 'US', name: { fr: 'États-Unis', en: 'United States', pt: 'Estados Unidos' }, dialCode: '+1', flag: '🇺🇸', currencyCode: 'USD', defaultLocale: 'en' as const, phoneRegex: '^\\+1[2-9]\\d{9}$', sortOrder: 101 },
];

export const COMPLIANCE_LABELS: Record<string, Tri> = {
  terms: { fr: "Conditions d'utilisation adaptées au pays", en: 'Terms of use adapted to the country', pt: 'Termos de utilização adaptados ao país' },
  privacy: { fr: 'Politique de confidentialité conforme', en: 'Compliant privacy policy', pt: 'Política de privacidade conforme' },
  paymentProvider: { fr: 'Prestataire de paiement configuré et testé', en: 'Payment provider configured and tested', pt: 'Prestador de pagamento configurado e testado' },
  identity: { fr: "Règles de vérification d'identité définies", en: 'Identity verification rules defined', pt: 'Regras de verificação de identidade definidas' },
  bceao: { fr: 'Agrément BCEAO ou prestataire agréé pour encaisser pour des tiers', en: 'BCEAO licence or licensed provider to collect for third parties', pt: 'Licença BCEAO ou prestador autorizado para cobrar por terceiros' },
  mediator: { fr: 'Médiateur de la consommation désigné', en: 'Consumer mediator appointed', pt: 'Mediador de consumo designado' },
  dac7: { fr: 'Déclaration DAC7 prévue (revenus des vendeurs)', en: 'DAC7 reporting planned (seller income)', pt: 'Declaração DAC7 prevista (rendimentos dos vendedores)' },
  dsa: { fr: 'Point de contact et signalement DSA en place', en: 'DSA contact point and reporting in place', pt: 'Ponto de contacto e denúncia DSA em vigor' },
  moneyTransmitter: { fr: 'Fonds détenus par un prestataire titulaire des licences (money transmitter)', en: 'Funds held by a licensed provider (money transmitter)', pt: 'Fundos detidos por um prestador licenciado (money transmitter)' },
  privacyStates: { fr: 'Confidentialité des États (CCPA…) vérifiée', en: 'State privacy rules (CCPA…) checked', pt: 'Privacidade estadual (CCPA…) verificada' },
};
