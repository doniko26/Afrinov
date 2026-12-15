/**
 * Arborescence initiale des catégories Occa’Z Market (FR / EN / PT) + attributs dynamiques.
 * Tout reste modifiable depuis l'administration (/admin/categories).
 * Catégories volontairement absentes : Loisirs, Animaux, Locations de vacances,
 * Tracteurs, Matériel agricole, Manutention-levage, Équipements industriels.
 */
type T = { fr: string; en: string; pt: string };
type ListingType = 'SALE' | 'RENT' | 'SERVICE' | 'JOB_OFFER' | 'JOB_SEEKING' | 'WANTED';
type AttrType = 'TEXT' | 'NUMBER' | 'SELECT' | 'MULTI_SELECT' | 'BOOLEAN' | 'DATE';

const t = (fr: string, en: string, pt: string): T => ({ fr, en, pt });
const same = (s: string): T => ({ fr: s, en: s, pt: s });

export interface AttrSeed {
  key: string;
  label: T;
  type: AttrType;
  options?: { value: string; label: T }[];
  unit?: string;
  min?: number;
  max?: number;
  isRequired?: boolean;
  isFilterable?: boolean;
  showOnCard?: boolean;
}

export interface CategorySeed {
  slug: string;
  name: T;
  icon?: string;
  color?: string;
  listingTypes?: ListingType[];
  minImages?: number;
  priceRequired?: boolean;
  attributes?: AttrSeed[];
  children?: CategorySeed[];
}

const o = (value: string, fr: string, en: string, pt: string) => ({ value, label: t(fr, en, pt) });
const brand = (value: string, name: string) => ({ value, label: same(name) });
const other = o('other', 'Autre', 'Other', 'Outro');

// ------------------------------------------------------------------ attributs réutilisables
const surface = (required = false): AttrSeed => ({ key: 'surface', label: t('Surface', 'Area', 'Área'), type: 'NUMBER', unit: 'm²', min: 1, max: 10_000_000, isRequired: required, showOnCard: true });
const rooms: AttrSeed = { key: 'rooms', label: t('Pièces', 'Rooms', 'Divisões'), type: 'NUMBER', min: 1, max: 100, showOnCard: true };
const bedrooms: AttrSeed = { key: 'bedrooms', label: t('Chambres', 'Bedrooms', 'Quartos'), type: 'NUMBER', min: 0, max: 50 };
const bathrooms: AttrSeed = { key: 'bathrooms', label: t('Salles de bain', 'Bathrooms', 'Casas de banho'), type: 'NUMBER', min: 0, max: 30 };
const furnished: AttrSeed = { key: 'furnished', label: t('Meublé', 'Furnished', 'Mobilado'), type: 'BOOLEAN' };
const floor: AttrSeed = { key: 'floor', label: t('Étage', 'Floor', 'Andar'), type: 'NUMBER', min: 0, max: 100, isFilterable: false };
const propertyType: AttrSeed = {
  key: 'property_type', label: t('Type de bien', 'Property type', 'Tipo de imóvel'), type: 'SELECT', isRequired: true, showOnCard: true,
  options: [
    o('house', 'Maison', 'House', 'Moradia'), o('villa', 'Villa', 'Villa', 'Vivenda'), o('apartment', 'Appartement', 'Apartment', 'Apartamento'),
    o('studio', 'Studio', 'Studio', 'Estúdio'), o('room', 'Chambre', 'Room', 'Quarto'), o('duplex', 'Duplex', 'Duplex', 'Duplex'),
    o('building', 'Immeuble', 'Building', 'Prédio'),
  ],
};
const amenities: AttrSeed = {
  key: 'amenities', label: t('Équipements', 'Amenities', 'Comodidades'), type: 'MULTI_SELECT',
  options: [
    o('running_water', 'Eau courante', 'Running water', 'Água canalizada'), o('electricity', 'Électricité', 'Electricity', 'Eletricidade'),
    o('generator', 'Groupe électrogène', 'Generator', 'Gerador'), o('borehole', 'Forage', 'Borehole', 'Furo de água'),
    o('solar', 'Panneaux solaires', 'Solar panels', 'Painéis solares'), o('air_conditioning', 'Climatisation', 'Air conditioning', 'Ar condicionado'),
    o('parking', 'Parking', 'Parking', 'Estacionamento'), o('security_guard', 'Gardien', 'Security guard', 'Guarda'),
    o('fenced', 'Clôturé', 'Fenced', 'Vedado'), o('courtyard', 'Cour', 'Courtyard', 'Pátio'), o('internet', 'Internet', 'Internet', 'Internet'),
    o('tiled', 'Carrelé', 'Tiled', 'Azulejado'), o('balcony', 'Balcon', 'Balcony', 'Varanda'),
  ],
};
const depositMonths: AttrSeed = { key: 'deposit_months', label: t('Caution (mois)', 'Deposit (months)', 'Caução (meses)'), type: 'NUMBER', min: 0, max: 24 };
const advanceMonths: AttrSeed = { key: 'advance_months', label: t('Avance (mois)', 'Advance rent (months)', 'Adiantamento (meses)'), type: 'NUMBER', min: 0, max: 36 };
const landDocument: AttrSeed = {
  key: 'document_type', label: t('Document foncier', 'Land document', 'Documento do terreno'), type: 'SELECT', showOnCard: true,
  options: [
    o('land_title', 'Titre foncier', 'Land title', 'Título de propriedade'), o('lease', 'Bail', 'Lease', 'Arrendamento'),
    o('acd', 'ACD (concession définitive)', 'Final concession (ACD)', 'Concessão definitiva (ACD)'),
    o('deliberation', 'Délibération', 'Deliberation', 'Deliberação'), o('occupancy_permit', "Permis d'occuper", 'Occupancy permit', 'Licença de ocupação'),
    o('allocation_letter', "Lettre d'attribution", 'Allocation letter', 'Carta de atribuição'), o('sale_certificate', 'Attestation de vente', 'Sale certificate', 'Certificado de venda'),
    o('customary', 'Droit coutumier', 'Customary right', 'Direito consuetudinário'), o('none', 'Aucun', 'None', 'Nenhum'),
  ],
};
const year: AttrSeed = { key: 'year', label: t('Année', 'Year', 'Ano'), type: 'NUMBER', min: 1960, max: 2035, showOnCard: true };
const mileage: AttrSeed = { key: 'mileage', label: t('Kilométrage', 'Mileage', 'Quilometragem'), type: 'NUMBER', unit: 'km', min: 0, max: 2_000_000, showOnCard: true };
const engineCc: AttrSeed = { key: 'engine_cc', label: t('Cylindrée', 'Engine size', 'Cilindrada'), type: 'NUMBER', unit: 'cc', min: 25, max: 3000, showOnCard: true };
const fuel: AttrSeed = {
  key: 'fuel', label: t('Carburant', 'Fuel', 'Combustível'), type: 'SELECT', showOnCard: true,
  options: [o('petrol', 'Essence', 'Petrol', 'Gasolina'), o('diesel', 'Diesel', 'Diesel', 'Gasóleo'), o('hybrid', 'Hybride', 'Hybrid', 'Híbrido'), o('electric', 'Électrique', 'Electric', 'Elétrico'), o('lpg', 'GPL', 'LPG', 'GPL')],
};
const gearbox: AttrSeed = {
  key: 'gearbox', label: t('Boîte de vitesses', 'Gearbox', 'Caixa de velocidades'), type: 'SELECT',
  options: [o('manual', 'Manuelle', 'Manual', 'Manual'), o('automatic', 'Automatique', 'Automatic', 'Automática')],
};
const customs: AttrSeed = { key: 'cleared_customs', label: t('Dédouané', 'Customs cleared', 'Desalfandegado'), type: 'BOOLEAN' };
const papers: AttrSeed = { key: 'papers_ok', label: t('Papiers à jour', 'Papers up to date', 'Documentos em dia'), type: 'BOOLEAN' };
const vehicleOrigin: AttrSeed = {
  key: 'origin', label: t('Provenance', 'Origin', 'Proveniência'), type: 'SELECT',
  options: [
    o('local', 'Occasion locale', 'Locally used', 'Usado local'), o('europe', "Venant d'Europe", 'From Europe', 'Da Europa'),
    o('usa', 'Venant des USA', 'From the USA', 'Dos EUA'), o('asia', "Venant d'Asie", 'From Asia', 'Da Ásia'), o('new', 'Neuf concession', 'New from dealer', 'Novo de concessionário'),
  ],
};
const textAttr = (key: string, label: T, showOnCard = false): AttrSeed => ({ key, label, type: 'TEXT', isFilterable: false, showOnCard });
const gender: AttrSeed = {
  key: 'gender', label: t('Pour', 'For', 'Para'), type: 'SELECT',
  options: [o('women', 'Femme', 'Women', 'Mulher'), o('men', 'Homme', 'Men', 'Homem'), o('kids', 'Enfant', 'Kids', 'Criança'), o('unisex', 'Mixte', 'Unisex', 'Unissexo')],
};
const educationLevel: AttrSeed = {
  key: 'education_level', label: t("Niveau d'études", 'Education level', 'Nível de escolaridade'), type: 'SELECT',
  options: [
    o('none', 'Sans diplôme', 'No diploma', 'Sem diploma'), o('vocational', 'CAP / BEP / formation pro', 'Vocational training', 'Formação profissional'),
    o('secondary', 'Niveau collège / lycée', 'Secondary school', 'Ensino secundário'), o('bac', 'Bac', 'High-school diploma', 'Ensino secundário completo'),
    o('bac_2', 'Bac +2', '2-year degree', 'Bacharelato (2 anos)'), o('bac_3', 'Licence (Bac +3)', "Bachelor's degree", 'Licenciatura'),
    o('bac_5', 'Master (Bac +5)', "Master's degree", 'Mestrado'), o('doctorate', 'Doctorat', 'Doctorate', 'Doutoramento'),
  ],
};
const sector: AttrSeed = {
  key: 'sector', label: t("Secteur d'activité", 'Industry', 'Setor de atividade'), type: 'SELECT', showOnCard: true,
  options: [
    o('construction', 'BTP / Construction', 'Construction', 'Construção'), o('commerce', 'Commerce / Vente', 'Retail / Sales', 'Comércio / Vendas'),
    o('transport', 'Transport / Logistique', 'Transport / Logistics', 'Transporte / Logística'), o('it', 'Informatique / Télécoms', 'IT / Telecom', 'Informática / Telecom'),
    o('health', 'Santé', 'Health', 'Saúde'), o('education', 'Enseignement', 'Education', 'Ensino'), o('hospitality', 'Hôtellerie / Restauration', 'Hospitality', 'Hotelaria / Restauração'),
    o('industry', 'Industrie', 'Industry', 'Indústria'), o('mining', 'Mines / Énergie', 'Mining / Energy', 'Minas / Energia'), o('security', 'Sécurité', 'Security', 'Segurança'),
    o('domestic', 'Services à domicile', 'Domestic services', 'Serviços domésticos'), o('admin', 'Administration / Secrétariat', 'Admin / Office', 'Administração'),
    o('finance', 'Banque / Finance / Comptabilité', 'Banking / Finance', 'Banca / Finanças'), o('ngo', 'ONG / Humanitaire', 'NGO / Humanitarian', 'ONG / Humanitário'), other,
  ],
};
const contractType: AttrSeed = {
  key: 'contract_type', label: t('Type de contrat', 'Contract type', 'Tipo de contrato'), type: 'SELECT', isRequired: true, showOnCard: true,
  options: [
    o('permanent', 'CDI', 'Permanent', 'Sem termo'), o('fixed_term', 'CDD', 'Fixed-term', 'A termo'), o('internship', 'Stage', 'Internship', 'Estágio'),
    o('apprenticeship', 'Apprentissage', 'Apprenticeship', 'Aprendizagem'), o('freelance', 'Freelance / Mission', 'Freelance', 'Freelance'),
    o('part_time', 'Temps partiel', 'Part-time', 'Tempo parcial'), o('daily', 'Journalier', 'Daily work', 'Trabalho diário'),
  ],
};
const experienceYears: AttrSeed = { key: 'experience_years', label: t("Années d'expérience", 'Years of experience', 'Anos de experiência'), type: 'NUMBER', min: 0, max: 50 };

const GOODS: ListingType[] = ['SALE', 'WANTED'];
const SERVICES: ListingType[] = ['SERVICE', 'WANTED'];

export const CATEGORIES: CategorySeed[] = [
  {
    slug: 'immobilier', name: t('Immobilier', 'Real estate', 'Imobiliário'), icon: 'home', color: '#CFE7F7', minImages: 1,
    children: [
      { slug: 'ventes-immobilieres', name: t('Ventes immobilières', 'Property for sale', 'Imóveis à venda'), listingTypes: ['SALE', 'WANTED'], minImages: 1,
        attributes: [propertyType, surface(), rooms, bedrooms, bathrooms, landDocument, amenities] },
      { slug: 'locations', name: t('Locations (logements)', 'Rentals (housing)', 'Arrendamentos (habitação)'), listingTypes: ['RENT', 'WANTED'], minImages: 1,
        attributes: [propertyType, surface(), rooms, bedrooms, bathrooms, furnished, floor, depositMonths, advanceMonths, amenities] },
      { slug: 'terrains', name: t('Terrains & parcelles', 'Land & plots', 'Terrenos & lotes'), listingTypes: ['SALE', 'RENT', 'WANTED'], minImages: 1,
        attributes: [
          surface(true), landDocument,
          { key: 'serviced', label: t('Viabilisé', 'Serviced (water/power)', 'Infraestruturado'), type: 'BOOLEAN' },
          { key: 'land_use', label: t('Usage', 'Use', 'Uso'), type: 'SELECT', options: [o('residential', 'Habitation', 'Residential', 'Habitação'), o('commercial', 'Commercial', 'Commercial', 'Comercial'), o('agricultural', 'Agricole', 'Agricultural', 'Agrícola'), o('industrial', 'Industriel', 'Industrial', 'Industrial'), o('mixed', 'Mixte', 'Mixed', 'Misto')] },
          { key: 'fenced', label: t('Clôturé', 'Fenced', 'Vedado'), type: 'BOOLEAN' },
        ] },
      { slug: 'bureaux-commerces', name: t('Bureaux & commerces', 'Offices & shops', 'Escritórios & lojas'), listingTypes: ['SALE', 'RENT', 'WANTED'], minImages: 1,
        attributes: [
          { key: 'property_type', label: t('Type de local', 'Premises type', 'Tipo de espaço'), type: 'SELECT', isRequired: true, showOnCard: true,
            options: [o('office', 'Bureau', 'Office', 'Escritório'), o('shop', 'Boutique', 'Shop', 'Loja'), o('warehouse', 'Magasin / entrepôt', 'Warehouse', 'Armazém'), o('restaurant', 'Restaurant / maquis', 'Restaurant', 'Restaurante'), o('hotel', 'Hôtel / auberge', 'Hotel', 'Hotel'), o('market_stall', 'Étal / place de marché', 'Market stall', 'Banca de mercado')] },
          surface(), depositMonths, advanceMonths, amenities,
        ] },
    ],
  },
  {
    slug: 'vehicules', name: t('Véhicules', 'Vehicles', 'Veículos'), icon: 'car', color: '#F7D4D4', minImages: 1,
    children: [
      { slug: 'voitures', name: t('Voitures', 'Cars', 'Carros'), listingTypes: GOODS, minImages: 1,
        attributes: [
          { key: 'brand', label: t('Marque', 'Make', 'Marca'), type: 'SELECT', isRequired: true, showOnCard: false,
            options: [
              brand('toyota', 'Toyota'), brand('nissan', 'Nissan'), brand('hyundai', 'Hyundai'), brand('kia', 'Kia'), brand('mercedes', 'Mercedes-Benz'),
              brand('peugeot', 'Peugeot'), brand('renault', 'Renault'), brand('honda', 'Honda'), brand('mitsubishi', 'Mitsubishi'), brand('ford', 'Ford'),
              brand('volkswagen', 'Volkswagen'), brand('suzuki', 'Suzuki'), brand('mazda', 'Mazda'), brand('bmw', 'BMW'), brand('lexus', 'Lexus'),
              brand('land_rover', 'Land Rover'), brand('isuzu', 'Isuzu'), brand('chevrolet', 'Chevrolet'), brand('citroen', 'Citroën'), other,
            ] },
          textAttr('model', t('Modèle', 'Model', 'Modelo'), true), year, mileage, fuel, gearbox, customs, papers, vehicleOrigin,
        ] },
      { slug: 'motos-scooters', name: t('Motos & scooters', 'Motorbikes & scooters', 'Motos & scooters'), listingTypes: GOODS, minImages: 1,
        attributes: [
          { key: 'brand', label: t('Marque', 'Make', 'Marca'), type: 'SELECT',
            options: [brand('honda', 'Honda'), brand('yamaha', 'Yamaha'), brand('suzuki', 'Suzuki'), brand('bajaj', 'Bajaj'), brand('tvs', 'TVS'), brand('haojue', 'Haojue'), brand('jakarta', 'Jakarta'), brand('sanili', 'Sanili'), brand('kymco', 'Kymco'), brand('apsonic', 'Apsonic'), brand('lifan', 'Lifan'), other] },
          { key: 'moto_type', label: t('Type', 'Type', 'Tipo'), type: 'SELECT',
            options: [o('street', 'Moto de route', 'Street bike', 'Moto de estrada'), o('scooter', 'Scooter', 'Scooter', 'Scooter'), o('offroad', 'Tout-terrain', 'Off-road', 'Todo-o-terreno'), o('taxi', 'Moto-taxi', 'Moto-taxi', 'Moto-táxi')] },
          textAttr('model', t('Modèle', 'Model', 'Modelo')), engineCc, year, mileage, customs, papers,
        ] },
      { slug: 'tricycles', name: t('Tricycles', 'Tricycles', 'Triciclos'), listingTypes: GOODS, minImages: 1,
        attributes: [
          { key: 'usage', label: t('Usage', 'Use', 'Uso'), type: 'SELECT', isRequired: true, showOnCard: true,
            options: [o('passengers', 'Passagers (taxi)', 'Passengers (taxi)', 'Passageiros (táxi)'), o('cargo', 'Marchandises', 'Cargo', 'Carga')] },
          textAttr('brand', t('Marque', 'Make', 'Marca')), engineCc, year, customs, papers,
        ] },
      { slug: 'velos', name: t('Vélos', 'Bicycles', 'Bicicletas'), listingTypes: GOODS, minImages: 1,
        attributes: [
          { key: 'bike_type', label: t('Type', 'Type', 'Tipo'), type: 'SELECT', showOnCard: true,
            options: [o('city', 'Ville', 'City', 'Cidade'), o('mountain', 'VTT', 'Mountain bike', 'BTT'), o('road', 'Route', 'Road', 'Estrada'), o('kids', 'Enfant', 'Kids', 'Criança'), o('electric', 'Électrique', 'Electric', 'Elétrica'), o('cargo', 'Cargo', 'Cargo', 'Carga')] },
          { key: 'wheel_size', label: t('Taille des roues', 'Wheel size', 'Tamanho das rodas'), type: 'NUMBER', unit: '"', min: 10, max: 32 },
        ] },
      { slug: 'bus-minibus', name: t('Bus & minibus', 'Buses & minibuses', 'Autocarros & mini-autocarros'), listingTypes: GOODS, minImages: 1,
        attributes: [
          { key: 'seats', label: t('Places', 'Seats', 'Lugares'), type: 'NUMBER', min: 6, max: 90, showOnCard: true },
          textAttr('brand', t('Marque', 'Make', 'Marca')), year, mileage, fuel, customs, papers,
        ] },
      { slug: 'pieces-detachees', name: t('Pièces détachées', 'Spare parts', 'Peças sobressalentes'), listingTypes: GOODS, minImages: 1,
        attributes: [
          { key: 'part_for', label: t('Pour', 'For', 'Para'), type: 'SELECT', isRequired: true, showOnCard: true,
            options: [o('car', 'Voiture', 'Car', 'Carro'), o('moto', 'Moto', 'Motorbike', 'Moto'), o('tricycle', 'Tricycle', 'Tricycle', 'Triciclo'), o('truck', 'Camion', 'Truck', 'Camião'), o('bicycle', 'Vélo', 'Bicycle', 'Bicicleta')] },
          textAttr('compatible_with', t('Compatible avec', 'Compatible with', 'Compatível com'), true),
          textAttr('part_number', t('Référence pièce', 'Part number', 'Referência da peça')),
        ] },
      { slug: 'location-vehicules', name: t('Location de véhicules', 'Vehicle rental', 'Aluguer de veículos'), listingTypes: ['RENT'], minImages: 1,
        attributes: [
          { key: 'vehicle_kind', label: t('Véhicule', 'Vehicle', 'Veículo'), type: 'SELECT', isRequired: true, showOnCard: true,
            options: [o('car', 'Voiture', 'Car', 'Carro'), o('suv', '4x4 / SUV', '4x4 / SUV', '4x4 / SUV'), o('moto', 'Moto', 'Motorbike', 'Moto'), o('tricycle', 'Tricycle', 'Tricycle', 'Triciclo'), o('bus', 'Bus / minibus', 'Bus / minibus', 'Autocarro'), o('truck', 'Camion', 'Truck', 'Camião')] },
          { key: 'with_driver', label: t('Avec chauffeur', 'With driver', 'Com motorista'), type: 'BOOLEAN', showOnCard: true },
          { key: 'seats', label: t('Places', 'Seats', 'Lugares'), type: 'NUMBER', min: 1, max: 90 },
        ] },
    ],
  },
  {
    slug: 'materiel-professionnel', name: t('Matériel professionnel', 'Professional equipment', 'Equipamento profissional'), icon: 'forklift', color: '#E2DBF7', minImages: 1,
    children: [
      { slug: 'btp-chantier', name: t('BTP - chantier gros-œuvre', 'Construction equipment', 'Construção civil'), listingTypes: ['SALE', 'RENT', 'WANTED'], minImages: 1,
        attributes: [textAttr('brand', t('Marque', 'Make', 'Marca')), year, { key: 'hours', label: t("Heures d'utilisation", 'Operating hours', 'Horas de utilização'), type: 'NUMBER', unit: 'h', min: 0, max: 200000 }] },
      { slug: 'poids-lourds', name: t('Poids lourds', 'Trucks', 'Pesados'), listingTypes: ['SALE', 'RENT', 'WANTED'], minImages: 1,
        attributes: [textAttr('brand', t('Marque', 'Make', 'Marca')), year, mileage, { key: 'payload_tons', label: t('Charge utile', 'Payload', 'Carga útil'), type: 'NUMBER', unit: 't', min: 1, max: 100, showOnCard: true }, customs, papers] },
      { slug: 'equipements-restaurants-hotels', name: t('Équipements pour restaurants & hôtels', 'Restaurant & hotel equipment', 'Equipamento para restaurantes & hotéis'), listingTypes: GOODS, minImages: 1 },
      { slug: 'equipements-bureau', name: t('Équipements & fournitures de bureau', 'Office equipment & supplies', 'Equipamento & material de escritório'), listingTypes: GOODS, minImages: 1 },
      { slug: 'equipements-commerces-marches', name: t('Équipements pour commerces & marchés', 'Shop & market equipment', 'Equipamento para comércio & mercados'), listingTypes: GOODS, minImages: 1 },
      { slug: 'materiel-medical', name: t('Matériel médical', 'Medical equipment', 'Material médico'), listingTypes: GOODS, minImages: 1 },
    ],
  },
  {
    slug: 'electronique', name: t('Électronique', 'Electronics', 'Eletrónica'), icon: 'smartphone', color: '#D4F0E6', minImages: 1,
    children: [
      { slug: 'telephones-tablettes', name: t('Téléphones & tablettes', 'Phones & tablets', 'Telemóveis & tablets'), listingTypes: GOODS, minImages: 1,
        attributes: [
          { key: 'brand', label: t('Marque', 'Brand', 'Marca'), type: 'SELECT', isRequired: true,
            options: [brand('samsung', 'Samsung'), brand('apple', 'Apple'), brand('tecno', 'Tecno'), brand('infinix', 'Infinix'), brand('itel', 'itel'), brand('xiaomi', 'Xiaomi'), brand('huawei', 'Huawei'), brand('oppo', 'Oppo'), brand('nokia', 'Nokia'), brand('google', 'Google'), other] },
          textAttr('model', t('Modèle', 'Model', 'Modelo'), true),
          { key: 'storage_gb', label: t('Stockage', 'Storage', 'Armazenamento'), type: 'NUMBER', unit: 'Go', min: 1, max: 4096, showOnCard: true },
          { key: 'ram_gb', label: t('Mémoire RAM', 'RAM', 'Memória RAM'), type: 'NUMBER', unit: 'Go', min: 1, max: 64 },
          { key: 'dual_sim', label: t('Double SIM', 'Dual SIM', 'Dual SIM'), type: 'BOOLEAN' },
        ] },
      { slug: 'ordinateurs', name: t('Ordinateurs', 'Computers', 'Computadores'), listingTypes: GOODS, minImages: 1,
        attributes: [
          textAttr('brand', t('Marque', 'Brand', 'Marca')), textAttr('processor', t('Processeur', 'Processor', 'Processador'), true),
          { key: 'ram_gb', label: t('Mémoire RAM', 'RAM', 'Memória RAM'), type: 'NUMBER', unit: 'Go', min: 1, max: 256, showOnCard: true },
          { key: 'storage_gb', label: t('Stockage', 'Storage', 'Armazenamento'), type: 'NUMBER', unit: 'Go', min: 16, max: 32768 },
        ] },
      { slug: 'energie-solaire-groupes', name: t('Énergie : solaire, batteries & groupes', 'Energy: solar, batteries & generators', 'Energia: solar, baterias & geradores'), listingTypes: ['SALE', 'RENT', 'WANTED'], minImages: 1,
        attributes: [
          { key: 'energy_type', label: t('Type', 'Type', 'Tipo'), type: 'SELECT', isRequired: true, showOnCard: true,
            options: [o('solar_panel', 'Panneau solaire', 'Solar panel', 'Painel solar'), o('solar_kit', 'Kit solaire complet', 'Solar kit', 'Kit solar'), o('battery', 'Batterie', 'Battery', 'Bateria'), o('inverter', 'Onduleur / convertisseur', 'Inverter', 'Inversor'), o('generator', 'Groupe électrogène', 'Generator', 'Gerador'), o('stabilizer', 'Stabilisateur', 'Voltage stabilizer', 'Estabilizador')] },
          { key: 'power_w', label: t('Puissance', 'Power', 'Potência'), type: 'NUMBER', unit: 'W', min: 1, max: 1_000_000, showOnCard: true },
        ] },
      { slug: 'tv-audio', name: t('TV, son & vidéo', 'TV, audio & video', 'TV, som & vídeo'), listingTypes: GOODS, minImages: 1,
        attributes: [{ key: 'screen_inches', label: t("Taille d'écran", 'Screen size', 'Tamanho do ecrã'), type: 'NUMBER', unit: '"', min: 10, max: 120, showOnCard: true }] },
      { slug: 'photo-video', name: t('Photo & caméras', 'Cameras', 'Fotografia & câmaras'), listingTypes: GOODS, minImages: 1 },
      { slug: 'consoles-jeux-video', name: t('Consoles & jeux vidéo', 'Consoles & video games', 'Consolas & videojogos'), listingTypes: GOODS, minImages: 1 },
      { slug: 'accessoires-electroniques', name: t('Accessoires', 'Accessories', 'Acessórios'), listingTypes: GOODS, minImages: 1 },
    ],
  },
  {
    slug: 'maison-jardin', name: t('Maison & jardin', 'Home & garden', 'Casa & jardim'), icon: 'sofa', color: '#FFF1CC', minImages: 1,
    children: [
      { slug: 'ameublement', name: t('Ameublement', 'Furniture', 'Mobiliário'), listingTypes: GOODS, minImages: 1 },
      { slug: 'electromenager', name: t('Électroménager', 'Home appliances', 'Eletrodomésticos'), listingTypes: GOODS, minImages: 1,
        attributes: [{ key: 'appliance', label: t('Appareil', 'Appliance', 'Aparelho'), type: 'SELECT', showOnCard: true,
          options: [o('fridge', 'Réfrigérateur / congélateur', 'Fridge / freezer', 'Frigorífico / congelador'), o('ac', 'Climatiseur', 'Air conditioner', 'Ar condicionado'), o('fan', 'Ventilateur', 'Fan', 'Ventoinha'), o('washing_machine', 'Machine à laver', 'Washing machine', 'Máquina de lavar'), o('cooker', 'Cuisinière / four', 'Cooker / oven', 'Fogão / forno'), o('water_dispenser', 'Fontaine à eau', 'Water dispenser', 'Dispensador de água'), other] }] },
      { slug: 'decoration', name: t('Décoration', 'Decoration', 'Decoração'), listingTypes: GOODS, minImages: 1 },
      { slug: 'cuisine-vaisselle', name: t('Cuisine & vaisselle', 'Kitchen & tableware', 'Cozinha & loiça'), listingTypes: GOODS, minImages: 1 },
      { slug: 'linge-maison', name: t('Linge de maison', 'Household linen', 'Têxteis lar'), listingTypes: GOODS, minImages: 1 },
      { slug: 'bricolage', name: t('Bricolage & outillage', 'DIY & tools', 'Bricolage & ferramentas'), listingTypes: GOODS, minImages: 1 },
      { slug: 'jardinage', name: t('Jardinage', 'Gardening', 'Jardinagem'), listingTypes: GOODS, minImages: 1 },
    ],
  },
  {
    slug: 'famille', name: t('Famille', 'Family', 'Família'), icon: 'baby', color: '#FDE0E3', minImages: 1,
    children: [
      { slug: 'equipement-bebe', name: t('Équipement bébé', 'Baby equipment', 'Equipamento bebé'), listingTypes: GOODS, minImages: 1 },
      { slug: 'vetements-enfants', name: t('Vêtements bébé & enfant', 'Baby & kids clothing', 'Roupa bebé & criança'), listingTypes: GOODS, minImages: 1,
        attributes: [textAttr('size', t('Taille / âge', 'Size / age', 'Tamanho / idade'), true)] },
      { slug: 'mobilier-enfant', name: t('Mobilier enfant', 'Kids furniture', 'Mobiliário infantil'), listingTypes: GOODS, minImages: 1 },
      { slug: 'jouets', name: t('Jouets & jeux', 'Toys & games', 'Brinquedos & jogos'), listingTypes: GOODS, minImages: 1 },
      { slug: 'fournitures-scolaires', name: t('Fournitures & livres scolaires', 'School supplies & books', 'Material & livros escolares'), listingTypes: GOODS, minImages: 1 },
    ],
  },
  {
    slug: 'mode', name: t('Mode', 'Fashion', 'Moda'), icon: 'shirt', color: '#F8DFF0', minImages: 1,
    children: [
      { slug: 'vetements', name: t('Vêtements', 'Clothing', 'Vestuário'), listingTypes: GOODS, minImages: 1,
        attributes: [gender, textAttr('size', t('Taille', 'Size', 'Tamanho'), true)] },
      { slug: 'tissus-pagnes', name: t('Tissus & pagnes', 'Fabrics & wax prints', 'Tecidos & panos'), listingTypes: GOODS, minImages: 1,
        attributes: [
          { key: 'fabric', label: t('Tissu', 'Fabric', 'Tecido'), type: 'SELECT', showOnCard: true,
            options: [o('wax', 'Wax', 'Wax print', 'Wax'), o('bazin', 'Bazin', 'Bazin', 'Bazin'), o('kente', 'Kente', 'Kente', 'Kente'), o('bogolan', 'Bogolan', 'Mudcloth (bogolan)', 'Bogolan'), o('lace', 'Dentelle', 'Lace', 'Renda'), o('indigo', 'Indigo / teinture', 'Indigo / dyed', 'Índigo / tingido'), other] },
          { key: 'length_m', label: t('Longueur', 'Length', 'Comprimento'), type: 'NUMBER', unit: 'm', min: 0.5, max: 1000 },
        ] },
      { slug: 'chaussures', name: t('Chaussures', 'Shoes', 'Calçado'), listingTypes: GOODS, minImages: 1,
        attributes: [gender, { key: 'shoe_size', label: t('Pointure', 'Shoe size', 'Número'), type: 'NUMBER', min: 15, max: 50, showOnCard: true }] },
      { slug: 'montres-bijoux', name: t('Montres & bijoux', 'Watches & jewellery', 'Relógios & joias'), listingTypes: GOODS, minImages: 1 },
      { slug: 'sacs-accessoires', name: t('Sacs & accessoires', 'Bags & accessories', 'Malas & acessórios'), listingTypes: GOODS, minImages: 1 },
      { slug: 'beaute-cosmetiques', name: t('Beauté & cosmétiques', 'Beauty & cosmetics', 'Beleza & cosméticos'), listingTypes: GOODS, minImages: 1 },
    ],
  },
  {
    slug: 'emploi', name: t('Emploi', 'Jobs', 'Emprego'), icon: 'briefcase', color: '#DDF2D6', minImages: 0, priceRequired: false,
    children: [
      { slug: 'offres-emploi', name: t("Offres d'emploi", 'Job offers', 'Ofertas de emprego'), listingTypes: ['JOB_OFFER'], minImages: 0, priceRequired: false,
        attributes: [contractType, sector, experienceYears, educationLevel, { key: 'remote', label: t('Télétravail possible', 'Remote possible', 'Teletrabalho possível'), type: 'BOOLEAN' }] },
      { slug: 'stages-premier-emploi', name: t('Stages & premier emploi (jeunes)', 'Internships & first jobs (youth)', 'Estágios & primeiro emprego (jovens)'), listingTypes: ['JOB_OFFER'], minImages: 0, priceRequired: false,
        attributes: [contractType, sector, educationLevel] },
      { slug: 'demandes-emploi-cv', name: t("Demandes d'emploi & CV", 'Job seekers & CVs', 'Procura de emprego & CV'), listingTypes: ['JOB_SEEKING'], minImages: 0, priceRequired: false,
        attributes: [sector, experienceYears, educationLevel,
          { key: 'availability', label: t('Disponibilité', 'Availability', 'Disponibilidade'), type: 'SELECT', options: [o('immediate', 'Immédiate', 'Immediate', 'Imediata'), o('one_week', 'Sous une semaine', 'Within a week', 'Numa semana'), o('one_month', 'Sous un mois', 'Within a month', 'Num mês')] }] },
    ],
  },
  {
    slug: 'services', name: t('Services', 'Services', 'Serviços'), icon: 'wrench', color: '#FFE5C7', minImages: 0, priceRequired: false,
    children: [
      { slug: 'artisans-techniciens', name: t('Artisans & techniciens', 'Craftsmen & technicians', 'Artesãos & técnicos'), listingTypes: SERVICES, minImages: 0, priceRequired: false,
        attributes: [
          { key: 'trade', label: t('Métier', 'Trade', 'Profissão'), type: 'SELECT', isRequired: true, showOnCard: true,
            options: [
              o('plumber', 'Plombier', 'Plumber', 'Canalizador'), o('electrician', 'Électricien', 'Electrician', 'Eletricista'), o('mason', 'Maçon', 'Mason', 'Pedreiro'),
              o('carpenter', 'Menuisier', 'Carpenter', 'Carpinteiro'), o('welder', 'Soudeur / ferronnier', 'Welder', 'Soldador'), o('painter', 'Peintre', 'Painter', 'Pintor'),
              o('tiler', 'Carreleur', 'Tiler', 'Ladrilhador'), o('mechanic', 'Mécanicien', 'Mechanic', 'Mecânico'), o('refrigeration', 'Frigoriste / climatisation', 'Refrigeration / AC technician', 'Técnico de frio / AC'),
              o('solar_installer', 'Installateur solaire', 'Solar installer', 'Instalador solar'), o('tailor', 'Couturier / tailleur', 'Tailor', 'Alfaiate / costureiro'), o('locksmith', 'Serrurier', 'Locksmith', 'Serralheiro'), other,
            ] },
          experienceYears,
          { key: 'travels', label: t('Se déplace à domicile', 'Travels to clients', 'Desloca-se ao domicílio'), type: 'BOOLEAN', showOnCard: true },
        ] },
      { slug: 'ingenieurs-consultants', name: t('Ingénieurs & consultants', 'Engineers & consultants', 'Engenheiros & consultores'), listingTypes: SERVICES, minImages: 0, priceRequired: false,
        attributes: [
          { key: 'field', label: t('Domaine', 'Field', 'Área'), type: 'SELECT', isRequired: true, showOnCard: true,
            options: [o('civil', 'Génie civil / BTP', 'Civil engineering', 'Engenharia civil'), o('electrical', 'Électricité / énergie', 'Electrical / energy', 'Eletrotecnia / energia'), o('mechanical', 'Mécanique', 'Mechanical', 'Mecânica'), o('it', 'Informatique / réseaux', 'IT / networks', 'Informática / redes'), o('agronomy', 'Agronomie / élevage', 'Agronomy / livestock', 'Agronomia / pecuária'), o('mining', 'Mines / géologie', 'Mining / geology', 'Minas / geologia'), o('environment', 'Environnement / eau', 'Environment / water', 'Ambiente / água'), o('architecture', 'Architecture', 'Architecture', 'Arquitetura'), o('topography', 'Topographie', 'Surveying', 'Topografia'), o('accounting', 'Comptabilité / fiscalité', 'Accounting / tax', 'Contabilidade / fiscalidade'), o('legal', 'Juridique', 'Legal', 'Jurídico'), other] },
          experienceYears, educationLevel,
        ] },
      { slug: 'informatique-web', name: t('Informatique, web & digital', 'IT, web & digital', 'Informática, web & digital'), listingTypes: SERVICES, minImages: 0, priceRequired: false },
      { slug: 'reparation-telephones-electronique', name: t('Réparation téléphones & électronique', 'Phone & electronics repair', 'Reparação de telemóveis & eletrónica'), listingTypes: SERVICES, minImages: 0, priceRequired: false },
      { slug: 'cours-soutien-scolaire', name: t('Cours & soutien scolaire', 'Tutoring & lessons', 'Explicações & aulas'), listingTypes: SERVICES, minImages: 0, priceRequired: false,
        attributes: [
          textAttr('subject', t('Matière', 'Subject', 'Disciplina'), true),
          { key: 'level', label: t('Niveau', 'Level', 'Nível'), type: 'SELECT', options: [o('primary', 'Primaire', 'Primary', 'Primário'), o('secondary', 'Collège / lycée', 'Secondary', 'Secundário'), o('university', 'Université', 'University', 'Universidade'), o('adult', 'Adultes / langues', 'Adults / languages', 'Adultos / línguas')] },
          { key: 'mode', label: t('Format', 'Format', 'Formato'), type: 'SELECT', options: [o('home', 'À domicile', 'At home', 'Ao domicílio'), o('online', 'En ligne', 'Online', 'Online'), o('center', 'En centre', 'In a centre', 'Em centro')] },
        ] },
      { slug: 'evenements', name: t('Événements & cérémonies', 'Events & ceremonies', 'Eventos & cerimónias'), listingTypes: SERVICES, minImages: 0, priceRequired: false,
        attributes: [{ key: 'event_service', label: t('Prestation', 'Service', 'Serviço'), type: 'SELECT', showOnCard: true,
          options: [o('catering', 'Traiteur', 'Catering', 'Catering'), o('venue', 'Salle / chapiteau', 'Venue / tent', 'Sala / tenda'), o('sound', 'Sonorisation / DJ', 'Sound / DJ', 'Som / DJ'), o('decoration', 'Décoration', 'Decoration', 'Decoração'), o('photo_video', 'Photo / vidéo', 'Photo / video', 'Foto / vídeo'), o('chairs_rental', 'Location chaises & bâches', 'Chairs & canopies rental', 'Aluguer de cadeiras & toldos'), o('entertainment', 'Animation / griots', 'Entertainment', 'Animação'), other] }] },
      { slug: 'transport-demenagement', name: t('Transport & déménagement', 'Transport & moving', 'Transporte & mudanças'), listingTypes: SERVICES, minImages: 0, priceRequired: false },
      { slug: 'menage-aide-domicile', name: t('Ménage & aide à domicile', 'Cleaning & home help', 'Limpeza & apoio domiciliário'), listingTypes: SERVICES, minImages: 0, priceRequired: false },
      { slug: 'beaute-coiffure', name: t('Beauté & coiffure', 'Beauty & hairdressing', 'Beleza & cabeleireiro'), listingTypes: SERVICES, minImages: 0, priceRequired: false },
    ],
  },
  {
    slug: 'alimentation', name: t('Alimentation & produits locaux', 'Food & local products', 'Alimentação & produtos locais'), icon: 'apple', color: '#E6F4CF', minImages: 1,
    children: [
      { slug: 'cereales-vivriers', name: t('Céréales & vivriers', 'Grains & staples', 'Cereais & víveres'), listingTypes: GOODS, minImages: 1,
        attributes: [{ key: 'unit_weight_kg', label: t('Conditionnement', 'Packaging', 'Embalagem'), type: 'NUMBER', unit: 'kg', min: 0.1, max: 100000, showOnCard: true }] },
      { slug: 'produits-frais', name: t('Produits frais', 'Fresh produce', 'Produtos frescos'), listingTypes: GOODS, minImages: 1 },
      { slug: 'epices-produits-locaux', name: t('Épices & produits du terroir', 'Spices & local specialties', 'Especiarias & produtos regionais'), listingTypes: GOODS, minImages: 1 },
      { slug: 'boissons', name: t('Boissons', 'Beverages', 'Bebidas'), listingTypes: GOODS, minImages: 1 },
    ],
  },
  {
    slug: 'autres', name: t('Autres', 'Others', 'Outros'), icon: 'more-horizontal', color: '#ECEFF3', minImages: 0,
    children: [{ slug: 'divers', name: t('Divers', 'Miscellaneous', 'Diversos'), listingTypes: ['SALE', 'RENT', 'SERVICE', 'WANTED'], minImages: 0 }],
  },
];
