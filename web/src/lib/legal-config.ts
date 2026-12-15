/** Informations de l'éditeur, modifiables via variables d'environnement (Vercel). */
export const LEGAL = {
  app: 'Occa’Z Market',
  publisher: process.env.NEXT_PUBLIC_LEGAL_PUBLISHER ?? 'Thierno DIALLO',
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS ?? 'Trappes (Yvelines), France',
  email: process.env.NEXT_PUBLIC_LEGAL_EMAIL ?? 'thiernodoniko@gmail.com',
  updated: '2026-12-02',
};
