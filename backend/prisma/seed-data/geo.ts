/**
 * Données géographiques et monétaires initiales — Afrique de l'Ouest (CEDEAO + Mauritanie).
 * ⚠ Les taux de change sont INDICATIFS (fin 2025) : l'admin doit les tenir à jour
 *   (PUT /admin/currencies/:code/rate). XOF et CVE ont une parité fixe avec l'euro.
 */
type T = { fr: string; en: string; pt: string };
const t = (fr: string, en: string, pt: string): T => ({ fr, en, pt });

export const PIVOT = 'EUR';

export const CURRENCIES: { code: string; name: T; symbol: string; decimals: number; rate: number }[] = [
  { code: 'EUR', name: t('Euro', 'Euro', 'Euro'), symbol: '€', decimals: 2, rate: 1 },
  { code: 'USD', name: t('Dollar américain', 'US dollar', 'Dólar americano'), symbol: '$', decimals: 2, rate: 1.16 },
  { code: 'XOF', name: t('Franc CFA (UEMOA)', 'West African CFA franc', 'Franco CFA (UEMOA)'), symbol: 'FCFA', decimals: 0, rate: 655.957 },
  { code: 'GNF', name: t('Franc guinéen', 'Guinean franc', 'Franco guineense'), symbol: 'GNF', decimals: 0, rate: 10050 },
  { code: 'NGN', name: t('Naira nigérian', 'Nigerian naira', 'Naira nigeriana'), symbol: '₦', decimals: 0, rate: 1680 },
  { code: 'GHS', name: t('Cedi ghanéen', 'Ghanaian cedi', 'Cedi ganês'), symbol: 'GH₵', decimals: 2, rate: 12.6 },
  { code: 'CVE', name: t('Escudo cap-verdien', 'Cape Verdean escudo', 'Escudo cabo-verdiano'), symbol: 'Esc', decimals: 0, rate: 110.265 },
  { code: 'GMD', name: t('Dalasi gambien', 'Gambian dalasi', 'Dalasi gambiano'), symbol: 'D', decimals: 2, rate: 84 },
  { code: 'LRD', name: t('Dollar libérien', 'Liberian dollar', 'Dólar liberiano'), symbol: 'L$', decimals: 2, rate: 210 },
  { code: 'SLE', name: t('Leone sierra-léonais', 'Sierra Leonean leone', 'Leone serra-leonês'), symbol: 'Le', decimals: 2, rate: 26.5 },
  { code: 'MRU', name: t('Ouguiya mauritanien', 'Mauritanian ouguiya', 'Ouguiya mauritana'), symbol: 'UM', decimals: 2, rate: 46 },
];

type CityRow = [region: string, city: string, lat: number, lng: number];

export const COUNTRIES: {
  code: string;
  name: T;
  dialCode: string;
  flag: string;
  currencyCode: string;
  defaultLocale: 'fr' | 'en' | 'pt';
  phoneRegex?: string;
  cities: CityRow[];
}[] = [
  {
    code: 'GN', name: t('Guinée', 'Guinea', 'Guiné'), dialCode: '+224', flag: '🇬🇳', currencyCode: 'GNF', defaultLocale: 'fr', phoneRegex: '^\\+2246\\d{8}$',
    cities: [
      ['Conakry', 'Conakry', 9.6412, -13.5784], ['Kindia', 'Coyah', 9.7086, -13.3875], ['Kindia', 'Dubréka', 9.7911, -13.5233],
      ['Kindia', 'Kindia', 10.057, -12.865], ['Boké', 'Boké', 10.9409, -14.2967], ['Boké', 'Kamsar', 10.6667, -14.6],
      ['Labé', 'Labé', 11.3183, -12.2833], ['Mamou', 'Mamou', 10.3755, -12.0915], ['Kankan', 'Kankan', 10.3854, -9.3057],
      ['Kankan', 'Siguiri', 11.4167, -9.1667], ['Faranah', 'Faranah', 10.0404, -10.7434], ['Nzérékoré', "N'Zérékoré", 7.7562, -8.8179],
    ],
  },
  {
    code: 'SN', name: t('Sénégal', 'Senegal', 'Senegal'), dialCode: '+221', flag: '🇸🇳', currencyCode: 'XOF', defaultLocale: 'fr', phoneRegex: '^\\+2217\\d{8}$',
    cities: [
      ['Dakar', 'Dakar', 14.6928, -17.4467], ['Dakar', 'Pikine', 14.7549, -17.3986], ['Dakar', 'Rufisque', 14.7167, -17.2667],
      ['Thiès', 'Thiès', 14.791, -16.9256], ['Thiès', 'Mbour', 14.4167, -16.9667], ['Saint-Louis', 'Saint-Louis', 16.0326, -16.4818],
      ['Diourbel', 'Touba', 14.85, -15.8833], ['Kaolack', 'Kaolack', 14.1652, -16.0726], ['Ziguinchor', 'Ziguinchor', 12.5833, -16.2719],
      ['Tambacounda', 'Tambacounda', 13.7707, -13.6673],
    ],
  },
  {
    code: 'CI', name: t("Côte d'Ivoire", "Côte d'Ivoire", 'Costa do Marfim'), dialCode: '+225', flag: '🇨🇮', currencyCode: 'XOF', defaultLocale: 'fr', phoneRegex: '^\\+225\\d{10}$',
    cities: [
      ['Abidjan', 'Abidjan', 5.36, -4.0083], ['Vallée du Bandama', 'Bouaké', 7.6906, -5.0391], ['Yamoussoukro', 'Yamoussoukro', 6.8276, -5.2893],
      ['Bas-Sassandra', 'San-Pédro', 4.7485, -6.6363], ['Haut-Sassandra', 'Daloa', 6.8774, -6.4502], ['Savanes', 'Korhogo', 9.458, -5.6296],
      ['Montagnes', 'Man', 7.4125, -7.5538],
    ],
  },
  {
    code: 'ML', name: t('Mali', 'Mali', 'Mali'), dialCode: '+223', flag: '🇲🇱', currencyCode: 'XOF', defaultLocale: 'fr',
    cities: [
      ['Bamako', 'Bamako', 12.6392, -8.0029], ['Sikasso', 'Sikasso', 11.3176, -5.6665], ['Sikasso', 'Koutiala', 12.3917, -5.4642],
      ['Ségou', 'Ségou', 13.4317, -6.2157], ['Mopti', 'Mopti', 14.4843, -4.183], ['Kayes', 'Kayes', 14.4469, -11.4445],
    ],
  },
  {
    code: 'BF', name: t('Burkina Faso', 'Burkina Faso', 'Burkina Faso'), dialCode: '+226', flag: '🇧🇫', currencyCode: 'XOF', defaultLocale: 'fr',
    cities: [['Centre', 'Ouagadougou', 12.3714, -1.5197], ['Hauts-Bassins', 'Bobo-Dioulasso', 11.1771, -4.2979], ['Centre-Ouest', 'Koudougou', 12.2526, -2.3627]],
  },
  {
    code: 'NE', name: t('Niger', 'Niger', 'Níger'), dialCode: '+227', flag: '🇳🇪', currencyCode: 'XOF', defaultLocale: 'fr',
    cities: [['Niamey', 'Niamey', 13.5116, 2.1254], ['Zinder', 'Zinder', 13.8072, 8.9881], ['Maradi', 'Maradi', 13.5, 7.1017]],
  },
  {
    code: 'TG', name: t('Togo', 'Togo', 'Togo'), dialCode: '+228', flag: '🇹🇬', currencyCode: 'XOF', defaultLocale: 'fr',
    cities: [['Maritime', 'Lomé', 6.1375, 1.2123], ['Kara', 'Kara', 9.5511, 1.1861], ['Centrale', 'Sokodé', 8.9833, 1.1333]],
  },
  {
    code: 'BJ', name: t('Bénin', 'Benin', 'Benim'), dialCode: '+229', flag: '🇧🇯', currencyCode: 'XOF', defaultLocale: 'fr',
    cities: [
      ['Littoral', 'Cotonou', 6.3703, 2.3912], ['Atlantique', 'Abomey-Calavi', 6.4485, 2.3557], ['Ouémé', 'Porto-Novo', 6.4969, 2.6283],
      ['Borgou', 'Parakou', 9.3372, 2.6303],
    ],
  },
  {
    code: 'MR', name: t('Mauritanie', 'Mauritania', 'Mauritânia'), dialCode: '+222', flag: '🇲🇷', currencyCode: 'MRU', defaultLocale: 'fr',
    cities: [['Nouakchott', 'Nouakchott', 18.0735, -15.9582], ['Dakhlet Nouadhibou', 'Nouadhibou', 20.931, -17.0347]],
  },
  {
    code: 'GW', name: t('Guinée-Bissau', 'Guinea-Bissau', 'Guiné-Bissau'), dialCode: '+245', flag: '🇬🇼', currencyCode: 'XOF', defaultLocale: 'pt',
    cities: [['Bissau', 'Bissau', 11.8636, -15.5977], ['Bafatá', 'Bafatá', 12.1667, -14.6667], ['Gabú', 'Gabú', 12.2833, -14.2167]],
  },
  {
    code: 'CV', name: t('Cap-Vert', 'Cape Verde', 'Cabo Verde'), dialCode: '+238', flag: '🇨🇻', currencyCode: 'CVE', defaultLocale: 'pt',
    cities: [['Santiago', 'Praia', 14.933, -23.5133], ['São Vicente', 'Mindelo', 16.8901, -24.9804]],
  },
  {
    code: 'GM', name: t('Gambie', 'The Gambia', 'Gâmbia'), dialCode: '+220', flag: '🇬🇲', currencyCode: 'GMD', defaultLocale: 'en',
    cities: [['Banjul', 'Banjul', 13.4549, -16.579], ['Kanifing', 'Serekunda', 13.4382, -16.6781], ['West Coast', 'Brikama', 13.2715, -16.6489]],
  },
  {
    code: 'GH', name: t('Ghana', 'Ghana', 'Gana'), dialCode: '+233', flag: '🇬🇭', currencyCode: 'GHS', defaultLocale: 'en',
    cities: [
      ['Greater Accra', 'Accra', 5.6037, -0.187], ['Ashanti', 'Kumasi', 6.6885, -1.6244], ['Northern', 'Tamale', 9.4008, -0.8393],
      ['Western', 'Takoradi', 4.8975, -1.7603],
    ],
  },
  {
    code: 'NG', name: t('Nigeria', 'Nigeria', 'Nigéria'), dialCode: '+234', flag: '🇳🇬', currencyCode: 'NGN', defaultLocale: 'en',
    cities: [
      ['Lagos', 'Lagos', 6.5244, 3.3792], ['FCT', 'Abuja', 9.0765, 7.3986], ['Kano', 'Kano', 12.0022, 8.592],
      ['Oyo', 'Ibadan', 7.3775, 3.947], ['Rivers', 'Port Harcourt', 4.8156, 7.0498], ['Kaduna', 'Kaduna', 10.5105, 7.4165],
    ],
  },
  {
    code: 'LR', name: t('Liberia', 'Liberia', 'Libéria'), dialCode: '+231', flag: '🇱🇷', currencyCode: 'LRD', defaultLocale: 'en',
    cities: [['Montserrado', 'Monrovia', 6.3005, -10.7969], ['Bong', 'Gbarnga', 6.9956, -9.4722]],
  },
  {
    code: 'SL', name: t('Sierra Leone', 'Sierra Leone', 'Serra Leoa'), dialCode: '+232', flag: '🇸🇱', currencyCode: 'SLE', defaultLocale: 'en',
    cities: [['Western Area', 'Freetown', 8.4657, -13.2317], ['Southern', 'Bo', 7.9647, -11.7383], ['Eastern', 'Kenema', 7.8767, -11.1875]],
  },
];
