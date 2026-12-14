require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const prisma = require('../src/lib/prisma');

async function main() {
  const vishishtaUser = await prisma.user.findFirst({
    where: { fullName: { contains: 'Vishishta', mode: 'insensitive' } },
  });

  const exitingUsers = await prisma.user.findMany({
    where: {
      OR: [
        { fullName: { contains: 'Bhavin Manghani', mode: 'insensitive' } },
        { fullName: { contains: 'Panchal Kunal', mode: 'insensitive' } },
      ],
    },
  });

  const exitingUserIds = exitingUsers.map((u) => u.id);

  const leadsToTransfer = await prisma.lead.findMany({
    where: {
      OR: [
        { bdmName1: { contains: 'Bhavin Manghani', mode: 'insensitive' } },
        { bdmName2: { contains: 'Bhavin Manghani', mode: 'insensitive' } },
        { bdmName1: { contains: 'Panchal Kunal', mode: 'insensitive' } },
        { bdmName2: { contains: 'Panchal Kunal', mode: 'insensitive' } },
        ...(exitingUserIds.length > 0 ? [{ createdById: { in: exitingUserIds } }] : []),
      ],
    },
  });

  let transferredLeadsCount = 0;
  let transferredMeetingsCount = 0;
  let transferredFunnelValue = 0;
  const nowIso = new Date().toISOString();

  await prisma.$transaction(
    async (tx) => {
      const updates = leadsToTransfer.map((lead) => {
        const b1Lower = (lead.bdmName1 || '').toLowerCase();
        const b2Lower = (lead.bdmName2 || '').toLowerCase();
        const b1Exiting = b1Lower.includes('bhavin manghani') || b1Lower.includes('panchal kunal');
        const b2Exiting = b2Lower.includes('bhavin manghani') || b2Lower.includes('panchal kunal');

        const fromName = b1Lower.includes('bhavin') || b2Lower.includes('bhavin')
          ? 'Bhavin Manghani'
          : 'Panchal Kunal';

        let nextBdm1 = lead.bdmName1;
        let nextBdm2 = lead.bdmName2;

        if (b1Exiting) {
          nextBdm1 = 'Vishishta Dixit';
        }
        if (b2Exiting) {
          if ((nextBdm1 || '').toLowerCase() === 'vishishta dixit') {
            nextBdm2 = null;
          } else {
            nextBdm2 = 'Vishishta Dixit';
          }
        }

        let history = [];
        if (Array.isArray(lead.reassignmentHistory)) {
          history = [...lead.reassignmentHistory];
        } else if (typeof lead.reassignmentHistory === 'string') {
          try {
            history = JSON.parse(lead.reassignmentHistory);
          } catch {
            history = [];
          }
        }
        history.push({
          from: fromName,
          to: 'Vishishta Dixit',
          reason: `${fromName} exited company — all leads, meetings, and funnel transferred to Team Leader Vishishta Dixit`,
          at: nowIso,
        });

        const updateData = {
          bdmName1: nextBdm1,
          bdmName2: nextBdm2,
          leaderName: 'Vishishta Dixit',
          reassignmentHistory: history,
        };
        if (vishishtaUser && exitingUserIds.includes(lead.createdById)) {
          updateData.createdById = vishishtaUser.id;
        }

        transferredLeadsCount += 1;
        if (lead.meetingDate || (lead.meetingStatus && lead.meetingStatus !== 'None')) {
          transferredMeetingsCount += 1;
        }
        const cs = (lead.clientStatus || '').toLowerCase();
        if (lead.leadStatus !== 'CLOSED_WON' && lead.leadStatus !== 'CLOSED_LOST' && cs !== 'closed' && cs !== 'lost') {
          transferredFunnelValue += parseFloat(lead.dealValue || 0) || 0;
        }

        return tx.lead.update({
          where: { id: lead.id },
          data: updateData,
        });
      });

      await Promise.all(updates);

      let transferredDealsCount = 0;
      if (exitingUserIds.length > 0 && vishishtaUser) {
        const dealRes = await tx.deal.updateMany({
          where: { bdmId: { in: exitingUserIds } },
          data: { bdmId: vishishtaUser.id },
        });
        transferredDealsCount = dealRes.count;

        await tx.user.updateMany({
          where: { id: { in: exitingUserIds } },
          data: { isActive: false },
        });
      }

      await tx.leadNotification.create({
        data: {
          targetBdmName: 'Vishishta Dixit',
          targetUserId: vishishtaUser?.id || null,
          type: 'LEAD_TRANSFER',
          title: 'Leads & Funnel Transferred (Bhavin Manghani & Panchal Kunal)',
          message: `${transferredLeadsCount} leads (${transferredMeetingsCount} meetings, ₹${Math.round(transferredFunnelValue).toLocaleString('en-IN')} active funnel${transferredDealsCount > 0 ? `, ${transferredDealsCount} deals` : ''}) from Bhavin Manghani and Panchal Kunal have been assigned to you following their exit.`,
          reason: 'Bhavin Manghani & Panchal Kunal exited company',
        },
      });

      console.log({
        exitingUserIds,
        vishishtaUserId: vishishtaUser?.id || null,
        transferredLeadsCount,
        transferredMeetingsCount,
        transferredFunnelValue: Math.round(transferredFunnelValue),
        transferredDealsCount,
      });
    },
    { maxWait: 20000, timeout: 60000 }
  );

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error('Transfer failed:', err);
  await prisma.$disconnect();
  process.exit(1);
});
