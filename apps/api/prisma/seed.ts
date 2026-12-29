import * as bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const username = process.env.SEED_ADMIN_USERNAME?.trim().toLowerCase() || 'tk_admin';
  const password = process.env.SEED_ADMIN_PASSWORD || 'password123';
  const fullName = process.env.SEED_ADMIN_NAME?.trim() || 'Theophilus Ayebeng';

  const roleNames = ['SUPER_ADMIN', 'COMMITTEE_ADMIN', 'RESULT_RECORDER', 'LIVE_REPORTER'];
  const roles = await Promise.all(roleNames.map((name) => prisma.role.upsert({
    where: { name },
    update: {},
    create: { name }
  })));
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.upsert({
    where: { username },
    update: { fullName, passwordHash, isActive: true },
    create: { fullName, username, passwordHash }
  });

  await prisma.userRole.deleteMany({ where: { userId: user.id } });
  await prisma.userRole.create({
    data: {
      userId: user.id,
      roleId: roles.find(({ name }) => name === 'SUPER_ADMIN')!.id
    }
  });

  console.log(`Seeded administrator ${username}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
