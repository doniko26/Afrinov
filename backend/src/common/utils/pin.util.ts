/** Code secret à 6 chiffres (connexion par téléphone) et adresse de remplacement des comptes sans e-mail. */

export const PIN_REGEX = /^\d{6}$/;

/** Domaine réservé (RFC 2606) : aucune boîte réelle, jamais d'envoi. */
const PLACEHOLDER_DOMAIN = 'phone.occaz.invalid';

/**
 * Codes trop faciles à deviner : un seul chiffre (000000), suites (123456, 654321), motifs répétés (121212, 123123,
 * 112233) et les dates/chiffres les plus courants. Six chiffres = un million de possibilités : le verrouillage du
 * compte fait le reste, mais autant écarter d'emblée les premiers essais de tout le monde.
 */
export function isWeakPin(pin: string): boolean {
  if (!PIN_REGEX.test(pin)) return true;
  const d = [...pin].map(Number);
  if (d.every((x) => x === d[0])) return true;
  const steps = d.slice(1).map((x, i) => x - d[i]);
  if (steps.every((s) => s === 1) || steps.every((s) => s === -1)) return true;
  if (pin.slice(0, 3) === pin.slice(3)) return true; // 123123
  if (pin.slice(0, 2) === pin.slice(2, 4) && pin.slice(2, 4) === pin.slice(4)) return true; // 121212
  if (pin[0] === pin[1] && pin[2] === pin[3] && pin[4] === pin[5]) return true; // 112233
  return ['696969', '147258', '258369', '159753', '010203', '102030'].includes(pin);
}

/** Les comptes créés avec le seul numéro n'ont pas d'e-mail : la base en exige un, on y met une adresse sans boîte. */
export function placeholderEmail(phone: string): string {
  return `p${phone.replace(/\D/g, '')}@${PLACEHOLDER_DOMAIN}`;
}

export function isPlaceholderEmail(email?: string | null): boolean {
  return Boolean(email) && String(email).toLowerCase().endsWith(`@${PLACEHOLDER_DOMAIN}`);
}

/** Adresse à montrer / utiliser : jamais celle de remplacement. */
export function realEmail(email?: string | null): string | null {
  return email && !isPlaceholderEmail(email) ? email : null;
}
