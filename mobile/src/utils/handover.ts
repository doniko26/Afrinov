/** Contenu du QR de remise : lisible uniquement par l'application (aucune adresse web, rien dans des journaux). */
export function handoverPayload(orderId: string, code: string): string {
  return `occaz:handover:${orderId}:${code}`;
}

/** Code contenu dans le QR, ou `null` s'il ne concerne pas cette commande. */
export function readHandover(data: string, orderId: string): string | null {
  const [app, kind, id, code] = data.split(':');
  return app === 'occaz' && kind === 'handover' && id === orderId && /^\d{6}$/.test(code ?? '') ? code : null;
}

/** Heures restantes avant une échéance (0 = dépassée). */
export function hoursLeft(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 3_600_000));
}
