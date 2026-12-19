// web/src/components/home/art.tsx
//
// [19/12/2026] v1 — Illustrations de la page d'accueil publique : scène du haut de page (téléphone et cartes flottantes), tuiles de catégories,
// et trois petites scènes (achat protégé, location de véhicule, livraison). Tout est dessiné en SVG / CSS : aucune image à charger, net sur tous
// les écrans. Les animations (flottement, pointillés de la route, coche qui se dessine) sont définies dans globals.css et se coupent
// automatiquement pour les personnes qui ont demandé moins de mouvement.
import {
  Baby, BadgeCheck, BriefcaseBusiness, Building2, Car, HardHat, LayoutGrid, PartyPopper, Shirt, ShieldCheck, Smartphone, Sofa, Truck, Wrench,
  type LucideIcon,
} from 'lucide-react';
import { Logo } from '@/components/logo';

const NAVY = '#17306B';
const BLUE = '#2A4A9C';
const ORANGE = '#F59A23';
const SKY = '#E8F1FD';
const LINE = '#CFD8EA';

/** Couleur et pictogramme de chaque grande catégorie (mêmes teintes que les tuiles de l'application). */
const CATEGORY_LOOK: Record<string, { Icon: LucideIcon; bg: string; fg: string }> = {
  immobilier: { Icon: Building2, bg: '#D3E6F7', fg: '#3A7BC8' },
  vehicules: { Icon: Car, bg: '#FDEFCB', fg: '#D69A1D' },
  emploi: { Icon: BriefcaseBusiness, bg: '#E3DBF7', fg: '#6F5BC6' },
  electronique: { Icon: Smartphone, bg: '#F8D7D5', fg: '#D9605C' },
  'maison-jardin': { Icon: Sofa, bg: '#D5EEE4', fg: '#2F9E76' },
  mode: { Icon: Shirt, bg: '#FBDDE3', fg: '#D45F7E' },
  famille: { Icon: Baby, bg: '#FDE6D2', fg: '#E0813A' },
  services: { Icon: Wrench, bg: '#D2EEF0', fg: '#2A9CA8' },
  'materiel-professionnel': { Icon: HardHat, bg: '#FCE3C4', fg: '#D9811A' },
  evenements: { Icon: PartyPopper, bg: '#EBDDF6', fg: '#9A5BC6' },
};
const FALLBACKS = [
  { bg: '#D3E6F7', fg: '#3A7BC8' },
  { bg: '#FDEFCB', fg: '#D69A1D' },
  { bg: '#E3DBF7', fg: '#6F5BC6' },
  { bg: '#D5EEE4', fg: '#2F9E76' },
];

export function categoryLook(slug: string, index: number) {
  const known = CATEGORY_LOOK[slug];
  if (known) return known;
  return { Icon: LayoutGrid, ...FALLBACKS[index % FALLBACKS.length] };
}

/** Tuile arrondie colorée portant le pictogramme d'une catégorie. */
export function CategoryTile({ slug, index, size = 48 }: { slug: string; index: number; size?: number }) {
  const { Icon, bg, fg } = categoryLook(slug, index);
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-2xl transition duration-300 group-hover:scale-110 group-hover:-rotate-6" style={{ width: size, height: size, background: bg, color: fg }} aria-hidden="true">
      <Icon size={Math.round(size * 0.5)} strokeWidth={2.2} />
    </span>
  );
}

/** Petite tuile flottante (maison, voiture, mallette…). */
function FloatTile({ Icon, bg, fg, className, delay = '0s', size = 52 }: { Icon: LucideIcon; bg: string; fg: string; className: string; delay?: string; size?: number }) {
  return (
    <span className={`home-float absolute flex items-center justify-center rounded-2xl shadow-lg ring-1 ring-white/40 ${className}`} style={{ width: size, height: size, background: bg, color: fg, animationDelay: delay }}>
      <Icon size={Math.round(size * 0.5)} strokeWidth={2.2} />
    </span>
  );
}

/** Haut de page, à droite du titre (écrans moyens et grands) : un téléphone qui montre des annonces, entouré de cartes qui flottent. */
export function HeroArt({ badge }: { badge: string }) {
  return (
    <div className="relative mx-auto h-[270px] w-full max-w-[380px] select-none" aria-hidden="true">
      <svg viewBox="0 0 380 270" className="absolute inset-0 h-full w-full">
        <circle cx="190" cy="128" r="104" fill={ORANGE} opacity=".16" className="home-pulse" />
        <circle cx="190" cy="128" r="70" fill="#fff" opacity=".08" />
        <path d="M18 232 C112 176 268 176 362 232" fill="none" stroke={ORANGE} strokeWidth="14" strokeLinecap="round" />
      </svg>

      <div className="absolute left-1/2 top-3 h-[232px] w-[140px] -translate-x-1/2 rounded-[28px] bg-white p-2 shadow-2xl ring-1 ring-black/5">
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-[#E1E5EC]" />
        <div className="flex items-center gap-1.5 px-1">
          <Logo size={18} />
          <span className="h-2 w-16 rounded-full bg-[#E1E5EC]" />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {[
            ['#D3E6F7', '#3A7BC8', Building2],
            ['#FDEFCB', '#D69A1D', Car],
            ['#E3DBF7', '#6F5BC6', BriefcaseBusiness],
            ['#F8D7D5', '#D9605C', Smartphone],
          ].map(([bg, fg, Icon], i) => {
            const I = Icon as LucideIcon;
            return (
              <div key={i} className="home-rise rounded-xl p-1.5" style={{ background: SKY, animationDelay: `${0.25 + i * 0.12}s` }}>
                <span className="flex h-11 items-center justify-center rounded-lg" style={{ background: bg as string, color: fg as string }}>
                  <I size={20} strokeWidth={2.2} />
                </span>
                <span className="mt-1.5 block h-1.5 w-full rounded-full bg-[#CFD8EA]" />
                <span className="mt-1 block h-1.5 w-2/3 rounded-full" style={{ background: NAVY, opacity: 0.75 }} />
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-center gap-1 rounded-full bg-[#E4F6E7] py-1 text-[9px] font-extrabold text-[#3E8F4E]">
          <ShieldCheck size={11} /> OK
        </div>
      </div>

      <FloatTile Icon={Building2} bg="#D3E6F7" fg="#3A7BC8" className="left-1 top-10" delay="0s" />
      <FloatTile Icon={Car} bg="#FBDDE3" fg="#D45F7E" className="right-0 top-3" delay="-1.6s" size={56} />
      <FloatTile Icon={BriefcaseBusiness} bg="#E3DBF7" fg="#6F5BC6" className="left-6 top-[150px]" delay="-3s" size={46} />
      <FloatTile Icon={Truck} bg="#FDEFCB" fg="#D69A1D" className="right-2 top-[132px]" delay="-2.2s" size={50} />
      <span className="home-float absolute left-[34%] top-0 flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold shadow-lg" style={{ color: NAVY, animationDelay: '-.8s' }}>
        <BadgeCheck size={13} color="#3E8F4E" /> {badge}
      </span>
    </div>
  );
}

/** Pastille ronde colorée avec un pictogramme (cartes de confiance, étapes). */
export function IconBadge({ Icon, bg, fg, size = 46 }: { Icon: LucideIcon; bg: string; fg: string; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, background: bg, color: fg }} aria-hidden="true">
      <span className="home-ring absolute inset-0 rounded-full" style={{ borderColor: fg }} />
      <Icon size={Math.round(size * 0.48)} strokeWidth={2.2} />
    </span>
  );
}

/* ---------- Trois scènes illustrées (viewBox 320 × 150) ---------- */

/** Achat protégé : le téléphone paie, le bouclier garde l'argent, le colis arrive. */
export function SceneProtect() {
  return (
    <svg viewBox="0 0 320 150" className="h-full w-full" role="img" aria-label="Achat protégé">
      <rect x="0" y="0" width="320" height="150" rx="18" fill={SKY} />
      <circle cx="60" cy="24" r="5" fill={ORANGE} opacity=".7" className="home-pulse" />
      <circle cx="280" cy="30" r="4" fill={BLUE} opacity=".35" className="home-pulse" />
      <g>
        <rect x="22" y="30" width="62" height="96" rx="12" fill="#fff" stroke={LINE} strokeWidth="2" />
        <rect x="31" y="44" width="44" height="30" rx="6" fill={SKY} />
        <circle cx="53" cy="59" r="8" fill={ORANGE} />
        <rect x="31" y="84" width="34" height="6" rx="3" fill={LINE} />
        <rect x="31" y="96" width="22" height="6" rx="3" fill={LINE} />
        <rect x="31" y="108" width="44" height="10" rx="5" fill={NAVY} />
      </g>
      <path d="M88 78 H118" stroke={BLUE} strokeWidth="3" strokeDasharray="6 6" strokeLinecap="round" className="home-dash" />
      <g className="home-float" style={{ transformOrigin: '160px 78px' }}>
        <path d="M160 26 L200 40 V78 C200 104 182 120 160 130 C138 120 120 104 120 78 V40 Z" fill={NAVY} />
        <path d="M160 26 L200 40 V78 C200 104 182 120 160 130 Z" fill={BLUE} opacity=".55" />
        <path d="M141 78 L155 92 L181 62" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" pathLength="1" className="home-check" />
      </g>
      <path d="M204 78 H230" stroke={BLUE} strokeWidth="3" strokeDasharray="6 6" strokeLinecap="round" className="home-dash" />
      <g>
        <path d="M236 62 L258 52 L288 62 L288 98 L258 110 L236 98 Z" fill={ORANGE} />
        <path d="M236 62 L258 72 L288 62" fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" opacity=".85" />
        <path d="M258 72 V110" stroke="#fff" strokeWidth="3" opacity=".85" />
        <path d="M246 56 L272 67" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".5" />
      </g>
    </svg>
  );
}

/** Location : une voiture sur la route avec son calendrier et son prix. */
export function SceneRent({ unit }: { unit: string }) {
  return (
    <svg viewBox="0 0 320 150" className="h-full w-full" role="img" aria-label="Location de véhicule">
      <rect x="0" y="0" width="320" height="150" rx="18" fill="#FFF4DC" />
      <circle cx="40" cy="30" r="22" fill={ORANGE} opacity=".35" className="home-pulse" />
      <rect x="0" y="118" width="320" height="32" fill="#DFE6F3" />
      <path d="M-20 134 H340" stroke="#fff" strokeWidth="4" strokeDasharray="22 16" className="home-road" />
      <g className="home-bump">
        <path d="M58 112 Q58 102 70 100 L86 76 Q90 70 98 70 H168 Q176 70 182 76 L202 96 L226 100 Q240 102 240 114 V118 H58 Z" fill={BLUE} />
        <path d="M92 78 H128 V96 H78 Z" fill={SKY} />
        <path d="M134 78 H166 L186 96 H134 Z" fill={SKY} />
        <rect x="226" y="104" width="14" height="7" rx="3" fill={ORANGE} />
        <rect x="58" y="104" width="10" height="7" rx="3" fill="#F6D6D3" />
        <g>
          <circle cx="100" cy="120" r="17" fill={NAVY} />
          <circle cx="100" cy="120" r="7" fill="#fff" />
          <circle cx="200" cy="120" r="17" fill={NAVY} />
          <circle cx="200" cy="120" r="7" fill="#fff" />
        </g>
      </g>
      <g className="home-float" style={{ transformOrigin: '250px 44px' }}>
        <rect x="214" y="14" width="76" height="62" rx="12" fill="#fff" stroke={LINE} strokeWidth="2" />
        <path d="M214 26 a12 12 0 0 1 12 -12 h52 a12 12 0 0 1 12 12 v10 h-76 z" fill={ORANGE} />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <circle key={i} cx={228 + (i % 4) * 15} cy={50 + Math.floor(i / 4) * 14} r="4" fill={i === 5 ? NAVY : LINE} />
        ))}
      </g>
      <rect x="20" y="66" width="82" height="26" rx="13" fill={NAVY} />
      <text x="61" y="83" textAnchor="middle" fontSize="12" fontWeight="800" fill="#fff" fontFamily="Nunito, system-ui, sans-serif">{unit}</text>
    </svg>
  );
}

/** Livraison : un livreur à moto avec son colis, et le point d'arrivée. */
export function SceneDelivery() {
  return (
    <svg viewBox="0 0 320 150" className="h-full w-full" role="img" aria-label="Livraison par Occa’Z GO">
      <rect x="0" y="0" width="320" height="150" rx="18" fill="#DDF3F1" />
      <rect x="0" y="118" width="320" height="32" fill="#CBE7E4" />
      <path d="M-20 134 H340" stroke="#fff" strokeWidth="4" strokeDasharray="22 16" className="home-road" />
      <path d="M96 40 C140 8 210 8 252 34" fill="none" stroke="#2A9CA8" strokeWidth="3" strokeDasharray="6 7" strokeLinecap="round" className="home-dash" />
      <g className="home-float" style={{ transformOrigin: '262px 36px' }}>
        <path d="M262 14 a16 16 0 0 1 16 16 c0 14 -16 30 -16 30 s-16 -16 -16 -30 a16 16 0 0 1 16 -16 z" fill="#2A9CA8" />
        <circle cx="262" cy="30" r="6" fill="#fff" />
      </g>
      <g className="home-bump">
        <path d="M20 70 H62 M10 84 H52 M26 98 H60" stroke="#2A9CA8" strokeWidth="4" strokeLinecap="round" opacity=".45" />
        <rect x="108" y="58" width="42" height="34" rx="6" fill={ORANGE} />
        <path d="M108 70 H150" stroke="#fff" strokeWidth="3" opacity=".8" />
        <path d="M129 58 V70" stroke="#fff" strokeWidth="3" opacity=".8" />
        <path d="M118 120 L154 90 H190 L216 120" fill="none" stroke={NAVY} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M150 88 H196 Q200 88 200 92 V96 H146 V92 Q146 88 150 88 Z" fill={BLUE} />
        <path d="M190 90 L200 66 H214" fill="none" stroke={NAVY} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="176" cy="60" r="10" fill="#F6C9A4" />
        <path d="M164 74 Q176 64 190 74 L194 92 H160 Z" fill="#2A9CA8" />
        <path d="M167 56 Q176 46 186 56 Z" fill={NAVY} />
        <circle cx="118" cy="122" r="18" fill="#fff" stroke={NAVY} strokeWidth="8" />
        <circle cx="216" cy="122" r="18" fill="#fff" stroke={NAVY} strokeWidth="8" />
      </g>
    </svg>
  );
}

