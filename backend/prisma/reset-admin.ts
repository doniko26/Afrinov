/**
 * Réinitialise le compte super-administrateur : nouveau mot de passe, déverrouillage, rôle SUPER_ADMIN.
 * (Le seed ne modifie jamais un compte existant : à utiliser si le mot de passe est oublié ou le compte verrouillé.)
 *
 *   ADMIN_EMAIL=moi@exemple.com ADMIN_PASSWORD='NouveauMotDePasse!' npm run admin:reset
 */
import { PrismaClient, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email) throw new Error('ADMIN_EMAIL est obligatoire');
  if (password.length < 10) throw new Error('ADMIN_PASSWORD doit contenir au moins 10 caractères');

  const role = await prisma.role.findUniqueOrThrow({ where: { key: 'SUPER_ADMIN' } });
  // mêmes paramètres Argon2id que le service d'authentification
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, failedLoginCount: 0, lockedUntil: null, status: UserStatus.ACTIVE, suspendedUntil: null },
    create: {
      email,
      passwordHash,
      displayName: process.env.ADMIN_DISPLAY_NAME ?? 'Admin Occa’Z Market',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
      countryCode: 'GN',
      preferredCurrencyCode: 'GNF',
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });
  console.log(`✓ compte réinitialisé et déverrouillé : ${email}`);
}

main()
  .catch((e) => {
    console.error(`✗ ${(e as Error).message}`);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
