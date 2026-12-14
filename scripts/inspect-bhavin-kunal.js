require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const prisma = require('../src/lib/prisma');

async function main() {
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { fullName: { contains: 'Bhavin', mode: 'insensitive' } },
        { fullName: { contains: 'Kunal', mode: 'insensitive' } },
        { fullName: { contains: 'Vishishta', mode: 'insensitive' } },
      ],
    },
    select: { id: true, fullName: true, email: true, role: true, leaderName: true, isActive: true },
  });

  const bhavinLeads = await prisma.lead.findMany({
    where: {
      OR: [
        { bdmName1: { contains: 'Bhavin', mode: 'insensitive' } },
        { bdmName2: { contains: 'Bhavin', mode: 'insensitive' } },
      ],
    },
    select: { id: true, bdmName1: true, bdmName2: true, leaderName: true, closerStatus: true, dealValue: true, leadStatus: true, clientStatus: true },
  });

  const kunalLeads = await prisma.lead.findMany({
    where: {
      OR: [
        { bdmName1: { contains: 'Kunal', mode: 'insensitive' } },
        { bdmName2: { contains: 'Kunal', mode: 'insensitive' } },
      ],
    },
    select: { id: true, bdmName1: true, bdmName2: true, leaderName: true, closerStatus: true, dealValue: true, leadStatus: true, clientStatus: true },
  });

  console.log('Users:', users);
  console.log('Bhavin leads count:', bhavinLeads.length, 'leaders:', [...new Set(bhavinLeads.map((l) => l.leaderName))]);
  console.log('Kunal leads count:', kunalLeads.length, 'leaders:', [...new Set(kunalLeads.map((l) => l.leaderName))]);

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
