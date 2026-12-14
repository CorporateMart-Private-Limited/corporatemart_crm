require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const prisma = require('../src/lib/prisma');

async function main() {
  const akashUsers = await prisma.user.findMany({
    where: { fullName: { contains: 'Akash Chauhan', mode: 'insensitive' } },
  });
  const vishishtaUsers = await prisma.user.findMany({
    where: { fullName: { contains: 'Vishishta', mode: 'insensitive' } },
  });

  const vishishtaUser = vishishtaUsers[0] || null;
  const akashUserIds = akashUsers.map((u) => u.id);

  // Find all leads associated with Akash Chauhan
  const akashLeads = await prisma.lead.findMany({
    where: {
      OR: [
        { bdmName1: { contains: 'Akash Chauhan', mode: 'insensitive' } },
        { bdmName2: { contains: 'Akash Chauhan', mode: 'insensitive' } },
        ...(akashUserIds.length > 0 ? [{ createdById: { in: akashUserIds } }] : []),
      ],
    },
  });

  let transferredLeadsCount = 0;
  let transferredMeetingsCount = 0;
  let transferredFunnelValue = 0;

  const nowIso = new Date().toISOString();

  await prisma.$transaction(async (tx) => {
    for (const lead of akashLeads) {
      const b1IsAkash = (lead.bdmName1 || '').toLowerCase().includes('akash chauhan');
      const b2IsAkash = (lead.bdmName2 || '').toLowerCase().includes('akash chauhan');

      let nextBdm1 = lead.bdmName1;
      let nextBdm2 = lead.bdmName2;

      if (b1IsAkash) {
        nextBdm1 = 'Vishishta Dixit';
      }
      if (b2IsAkash) {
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
        from: 'Akash Chauhan',
        to: 'Vishishta Dixit',
        reason: 'Akash Chauhan removed — all leads, meetings, and funnel transferred to Team Leader Vishishta Dixit',
        at: nowIso,
      });

      const updateData = {
        bdmName1: nextBdm1,
        bdmName2: nextBdm2,
        leaderName: 'Vishishta Dixit',
        reassignmentHistory: history,
      };
      if (vishishtaUser && akashUserIds.includes(lead.createdById)) {
        updateData.createdById = vishishtaUser.id;
      }

      await tx.lead.update({
        where: { id: lead.id },
        data: updateData,
      });

      transferredLeadsCount += 1;
      if (lead.meetingDate || (lead.meetingStatus && lead.meetingStatus !== 'None')) {
        transferredMeetingsCount += 1;
      }
      const cs = (lead.clientStatus || '').toLowerCase();
      if (lead.leadStatus !== 'CLOSED_WON' && lead.leadStatus !== 'CLOSED_LOST' && cs !== 'closed' && cs !== 'lost') {
        transferredFunnelValue += parseFloat(lead.dealValue || 0) || 0;
      }
    }

    // Transfer any deals owned by Akash Chauhan to Vishishta Dixit
    let transferredDealsCount = 0;
    if (akashUserIds.length > 0 && vishishtaUser) {
      const dealRes = await tx.deal.updateMany({
        where: { bdmId: { in: akashUserIds } },
        data: { bdmId: vishishtaUser.id },
      });
      transferredDealsCount = dealRes.count;

      // Deactivate Akash Chauhan user account(s)
      await tx.user.updateMany({
        where: { id: { in: akashUserIds } },
        data: { isActive: false },
      });
    }

    // Create LeadNotification for Vishishta Dixit
    await tx.leadNotification.create({
      data: {
        targetBdmName: 'Vishishta Dixit',
        targetUserId: vishishtaUser?.id || null,
        type: 'LEAD_TRANSFER',
        title: 'All Leads & Funnel Transferred from Akash Chauhan',
        message: `${transferredLeadsCount} leads (${transferredMeetingsCount} meetings, ₹${Math.round(transferredFunnelValue).toLocaleString('en-IN')} active funnel${transferredDealsCount > 0 ? `, ${transferredDealsCount} deals` : ''}) previously assigned to Akash Chauhan have been transferred to you.`,
        reason: 'Akash Chauhan removed from system',
      },
    });

    console.log({
      akashUserIds,
      vishishtaUserId: vishishtaUser?.id || null,
      transferredLeadsCount,
      transferredMeetingsCount,
      transferredFunnelValue: Math.round(transferredFunnelValue),
      transferredDealsCount,
    });
  });

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error('Transfer failed:', err);
  await prisma.$disconnect();
  process.exit(1);
});
