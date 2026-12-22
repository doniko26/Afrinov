/** Mêmes règles que le serveur : écarter dès la saisie les codes que tout le monde essaie en premier. */
export function isWeakPin(pin: string): boolean {
  if (!/^\d{6}$/.test(pin)) return true;
  const d = [...pin].map(Number);
  if (d.every((x) => x === d[0])) return true; // 000000
  const steps = d.slice(1).map((x, i) => x - d[i]);
  if (steps.every((s) => s === 1) || steps.every((s) => s === -1)) return true; // 123456, 654321
  if (pin.slice(0, 3) === pin.slice(3)) return true; // 123123
  if (pin.slice(0, 2) === pin.slice(2, 4) && pin.slice(2, 4) === pin.slice(4)) return true; // 121212
  if (pin[0] === pin[1] && pin[2] === pin[3] && pin[4] === pin[5]) return true; // 112233
  return ['696969', '147258', '258369', '159753', '010203', '102030'].includes(pin);
}
