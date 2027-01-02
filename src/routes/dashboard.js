const express = require('express');
const router = express.Router();
const prisma = require('../lib/prisma');
const { authenticateToken, requireRoles } = require('../middleware/auth');
const { listDeletedRecords } = require('../lib/deletedRecords');
const { calculateBdmIncentives } = require('../lib/incentiveCalculator');

// Lightweight TTL cache for dashboard stats & overviews (15 second debounce)
const statsCache = new Map();
const STATS_CACHE_TTL_MS = 15000;
const adminOverviewCache = new Map();
const sectorMetricsCache = new Map();

/**
 * GET /api/dashboard/stats
 * Aggregate department-wise active queues, total deal values, and counts
 */
router.get('/stats', authenticateToken, async (req, res) => {
  try {
    const isBdmUser = req.user.role === 'BDM';
    const cacheKey = `stats:${req.user.id}:${req.user.role}`;
    const cached = statsCache.get(cacheKey);
    if (!req.query.refresh && cached && (Date.now() - cached.timestamp < STATS_CACHE_TTL_MS)) {
      return res.json(cached.data);
    }

    let statsRow;
    if (isBdmUser) {
      const rows = await prisma.$queryRawUnsafe(`
        WITH bdm_deals AS (
          SELECT 
            d.id, 
            d.stage, 
            ((d."totalAmount" / (CASE WHEN LOWER(TRIM(COALESCE(d."receivingAccount", ''))) IN ('tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited') THEN 1.0 ELSE 1.18 END)) / ((SELECT COUNT(*) FROM "_DealCoBdms" WHERE "A" = d.id) + 1.0)) as "totalAmount", 
            ((d."amountReceived" / (CASE WHEN LOWER(TRIM(COALESCE(d."receivingAccount", ''))) IN ('tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited') THEN 1.0 ELSE 1.18 END)) / ((SELECT COUNT(*) FROM "_DealCoBdms" WHERE "A" = d.id) + 1.0)) as "amountReceived", 
            ((d."pendingAmount" / (CASE WHEN LOWER(TRIM(COALESCE(d."receivingAccount", ''))) IN ('tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited') THEN 1.0 ELSE 1.18 END)) / ((SELECT COUNT(*) FROM "_DealCoBdms" WHERE "A" = d.id) + 1.0)) as "pendingAmount"
          FROM "deals" d
          WHERE d."bdmId" = $1
            OR d.id IN (SELECT "A" FROM "_DealCoBdms" WHERE "B" = $1)
            OR d.id IN (SELECT "dealId" FROM "payments" WHERE "coBdmId" = $1)
        ),
        deal_stats AS (
          SELECT
            COUNT(*)::int as total_deals,
            COUNT(*) FILTER (WHERE stage = 'STAGE_04_ACCOUNTS_VERIFICATION')::int as pending_accounts,
            COUNT(*) FILTER (WHERE stage = 'STAGE_04_ACCOUNTS_REJECTED')::int as accounts_rejected,
            COUNT(*) FILTER (WHERE stage = 'STAGE_05_LEGAL_VERIFICATION')::int as pending_legal,
            COUNT(*) FILTER (WHERE stage = 'STAGE_05_LEGAL_REJECTED')::int as legal_rejected,
            COUNT(*) FILTER (WHERE stage = 'STAGE_06_OPERATIONS_PROCESSING')::int as in_operations,
            COUNT(*) FILTER (WHERE stage = 'STAGE_07_SERVICE_COMPLETED')::int as completed_services,
            COUNT(*) FILTER (WHERE stage = 'STAGE_08_FINAL_DOCS_DELIVERED')::int as pending_rm_handover,
            COUNT(*) FILTER (WHERE stage = 'CLOSED')::int as closed_deals,
            COALESCE(SUM("totalAmount"), 0)::float as total_deal_value,
            COALESCE(SUM("amountReceived"), 0)::float as amount_received,
            COALESCE(SUM("pendingAmount"), 0)::float as pending_amount
          FROM bdm_deals
        ),
        payment_stats AS (
          SELECT
            COUNT(*) FILTER (WHERE p.status = 'PENDING_VERIFICATION' AND p."trancheNumber" > 1)::int as pending_balance_verifications,
            COALESCE(SUM(
              (p.amount / (CASE WHEN LOWER(TRIM(COALESCE(p."accountName", d."receivingAccount", ''))) IN ('tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited') THEN 1.0 ELSE 1.18 END))
              * (
                CASE
                  WHEN p."splitWithCoBdm" = false THEN (CASE WHEN d."bdmId" = $1 THEN 1.0 ELSE 0.0 END)
                  WHEN p."coBdmId" IS NOT NULL THEN (
                    CASE
                      WHEN d."bdmId" = $1 OR p."coBdmId" = $1 THEN (CASE WHEN p."coBdmId" = d."bdmId" THEN 1.0 ELSE 0.5 END)
                      ELSE 0.0
                    END
                  )
                  ELSE (
                    CASE
                      WHEN d."bdmId" = $1 OR EXISTS (SELECT 1 FROM "_DealCoBdms" WHERE "A" = p."dealId" AND "B" = $1)
                        THEN 1.0 / ((SELECT COUNT(*) FROM "_DealCoBdms" WHERE "A" = p."dealId") + 1.0)
                      ELSE 0.0
                    END
                  )
                END
              )
            ) FILTER (WHERE p.status = 'VERIFIED' AND p."trancheNumber" > 0), 0)::float as total_collected
          FROM "payments" p
          INNER JOIN "deals" d ON d.id = p."dealId"
          WHERE p."dealId" IN (SELECT id FROM bdm_deals)
        )
        SELECT 
          d.*,
          p.pending_balance_verifications,
          p.total_collected,
          u."salesTarget",
          u."fullName"
        FROM deal_stats d
        CROSS JOIN payment_stats p
        LEFT JOIN "users" u ON u.id = $1;
      `, req.user.id);
      statsRow = rows[0] || {};
    } else {
      const rows = await prisma.$queryRawUnsafe(`
        WITH all_deals AS (
          SELECT d.id, d.stage, d."totalAmount", d."amountReceived", d."pendingAmount"
          FROM "deals" d
        ),
        deal_stats AS (
          SELECT
            COUNT(*)::int as total_deals,
            COUNT(*) FILTER (WHERE stage = 'STAGE_04_ACCOUNTS_VERIFICATION')::int as pending_accounts,
            COUNT(*) FILTER (WHERE stage = 'STAGE_04_ACCOUNTS_REJECTED')::int as accounts_rejected,
            COUNT(*) FILTER (WHERE stage = 'STAGE_05_LEGAL_VERIFICATION')::int as pending_legal,
            COUNT(*) FILTER (WHERE stage = 'STAGE_05_LEGAL_REJECTED')::int as legal_rejected,
            COUNT(*) FILTER (WHERE stage = 'STAGE_06_OPERATIONS_PROCESSING')::int as in_operations,
            COUNT(*) FILTER (WHERE stage = 'STAGE_07_SERVICE_COMPLETED')::int as completed_services,
            COUNT(*) FILTER (WHERE stage = 'STAGE_08_FINAL_DOCS_DELIVERED')::int as pending_rm_handover,
            COUNT(*) FILTER (WHERE stage = 'CLOSED')::int as closed_deals,
            COALESCE(SUM("totalAmount"), 0)::float as total_deal_value,
            COALESCE(SUM("amountReceived"), 0)::float as amount_received,
            COALESCE(SUM("pendingAmount"), 0)::float as pending_amount
          FROM all_deals
        ),
        payment_stats AS (
          SELECT
            COUNT(*) FILTER (WHERE p.status = 'PENDING_VERIFICATION' AND p."trancheNumber" > 1)::int as pending_balance_verifications,
            COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'VERIFIED'), 0)::float as total_collected
          FROM "payments" p
        ),
        my_ops_stats AS (
          SELECT
            COUNT(*)::int as my_ops_tasks
          FROM "deal_services" ds
          INNER JOIN "deals" d ON d.id = ds."dealId"
          WHERE ds."assignedOpsUserId" = $1
            AND ds.status != 'COMPLETED'
            AND d.stage = 'STAGE_06_OPERATIONS_PROCESSING'
        )
        SELECT 
          d.*,
          p.pending_balance_verifications,
          p.total_collected,
          m.my_ops_tasks
        FROM deal_stats d
        CROSS JOIN payment_stats p
        CROSS JOIN my_ops_stats m;
      `, req.user.id);
      statsRow = rows[0] || {};
    }

    const totalDeals = statsRow.total_deals || 0;
    const pendingAccounts = statsRow.pending_accounts || 0;
    const accountsRejected = statsRow.accounts_rejected || 0;
    const pendingLegal = statsRow.pending_legal || 0;
    const legalRejected = statsRow.legal_rejected || 0;
    const inOperations = statsRow.in_operations || 0;
    const completedServices = statsRow.completed_services || 0;
    const pendingRmHandover = statsRow.pending_rm_handover || 0;
    const closedDeals = statsRow.closed_deals || 0;
    const pendingBalanceVerifications = statsRow.pending_balance_verifications || 0;
    const myOpsTasks = statsRow.my_ops_tasks || 0;

    const totalCollected = Math.round(Number(statsRow.total_collected || 0));
    const totalDealValue = Math.round(Number(statsRow.total_deal_value || 0));
    const totalPending = Math.round(Math.max(0, totalDealValue - totalCollected));

    let bdmMetrics = null;
    if (isBdmUser) {
      const target = Math.round(parseFloat(statsRow.salesTarget) || 500000);
      const achievement = Math.round(totalCollected);
      const pending = Math.round(Math.max(0, target - achievement));
      const progressPercent = target > 0 ? Math.min(100, Math.round((achievement / target) * 100)) : 0;
      bdmMetrics = {
        target,
        achievement,
        pending,
        received: achievement,
        progressPercent,
        totalDeals,
      };
    }

    const payload = {
      counts: {
        totalDeals,
        pendingBdmHandover: 0,
        pendingAccounts,
        accountsRejected,
        pendingLegal,
        legalRejected,
        inOperations,
        myOpsTasks,
        completedServices,
        pendingRmHandover,
        closedDeals,
        pendingBalanceVerifications,
      },
      financials: {
        totalDealValue,
        totalCollected,
        totalPending,
      },
      bdmMetrics,
    };

    statsCache.set(cacheKey, { timestamp: Date.now(), data: payload });
    return res.json(payload);
  } catch (error) {
    console.error('Dashboard stats error:', error);
    return res.status(500).json({ error: error.message || 'Failed to aggregate dashboard metrics.' });
  }
});

/**
 * GET /api/dashboard/admin-overview
 * Comprehensive executive analytics for Admin:
 * - Summary Financials & Conversion rates
 * - BDM Performance matrix & targets
 * - Accounts Verification queue & workloads
 * - Legal Scrutiny workload & approvals
 * - Operations Services delivery & completion rates
 * - RM relationships & renewals
 * - Stage-wise distribution & recent pipeline deals
 */
router.get('/admin-overview', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    const istNowMs = Date.now() + 5.5 * 60 * 60 * 1000;
    const curMonthIst = new Date(istNowMs).toISOString().slice(0, 7);
    const rawMonthParam = String(req.query.month || '').trim();
    const isAllTime = rawMonthParam.toUpperCase() === 'ALL';
    const selectedMonth = isAllTime
      ? 'ALL'
      : /^\d{4}-\d{2}$/.test(rawMonthParam)
      ? rawMonthParam
      : curMonthIst;

    const cacheKey = `admin-overview:${selectedMonth}`;
    const cached = adminOverviewCache.get(cacheKey);
    if (!req.query.refresh && cached && Date.now() - cached.timestamp < STATS_CACHE_TTL_MS) {
      return res.json(cached.data);
    }
    const [
      totalDeals,
      totalClients,
      dealAggregates,
      stageCounts,
      bdms,
      accountsUsers,
      legalUsers,
      opsUsers,
      rmUsers,
      allDealsForStage,
      recentDeals,
      verifiedPaymentsAgg,
    ] = await Promise.all([
      prisma.deal.count(),
      prisma.client.count(),
      prisma.deal.aggregate({
        _sum: {
          totalAmount: true,
          amountReceived: true,
          pendingAmount: true,
        },
        _avg: {
          totalAmount: true,
        },
      }),
      prisma.deal.groupBy({
        by: ['stage'],
        _count: { id: true },
        _sum: {
          totalAmount: true,
          amountReceived: true,
          pendingAmount: true,
        },
      }),
      prisma.user.findMany({
        where: { role: 'BDM', isActive: true },
        include: {
          dealsCreated: {
            select: {
              id: true,
              dealCode: true,
              stage: true,
              receivingAccount: true,
              totalAmount: true,
              amountReceived: true,
              pendingAmount: true,
              isAccountsVerified: true,
              bdmId: true,
              coBdms: {
                select: { id: true, fullName: true },
              },
              payments: {
                select: { id: true, amount: true, status: true, trancheNumber: true, accountName: true, coBdmId: true, splitWithCoBdm: true, paymentDate: true, verifiedAt: true, createdAt: true },
              },
              createdAt: true,
            },
          },
          coBdmDeals: {
            select: {
              id: true,
              dealCode: true,
              stage: true,
              receivingAccount: true,
              totalAmount: true,
              amountReceived: true,
              pendingAmount: true,
              isAccountsVerified: true,
              bdmId: true,
              coBdms: {
                select: { id: true, fullName: true },
              },
              payments: {
                select: { id: true, amount: true, status: true, trancheNumber: true, accountName: true, coBdmId: true, splitWithCoBdm: true, paymentDate: true, verifiedAt: true, createdAt: true },
              },
              createdAt: true,
            },
          },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.user.findMany({
        where: { role: 'ACCOUNTS' },
        include: {
          assignedAccountsDeals: { select: { id: true, stage: true } },
          dealsAccounts: { select: { id: true } },
          paymentsVerified: { select: { id: true, amount: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.user.findMany({
        where: { role: 'LEGAL' },
        include: {
          assignedLegalDeals: { select: { id: true, stage: true } },
          dealsLegal: { select: { id: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.user.findMany({
        where: {
          OR: [
            { role: 'OPERATIONS' },
            { email: 'm.mahalakshmi@corporatemart.com' },
          ],
          NOT: { email: { startsWith: 'removed_' } },
        },
        include: {
          assignedServices: {
            select: {
              id: true,
              status: true,
              serviceFee: true,
              serviceName: true,
              govApplicationNumber: true,
              notes: true,
            },
          },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.user.findMany({
        where: { role: 'RM' },
        include: {
          renewalsAssigned: { select: { id: true, status: true, serviceName: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.deal.findMany({
        select: {
          id: true,
          dealCode: true,
          stage: true,
          totalAmount: true,
          amountReceived: true,
          pendingAmount: true,
          paymentType: true,
          receivingAccount: true,
          currentDiscrepancy: true,
          isAccountsVerified: true,
          isLegalVerified: true,
          legalAgreementUrl: true,
          createdAt: true,
          client: {
            select: {
              id: true,
              companyName: true,
              clientName: true,
              phone: true,
              email: true,
              city: true,
              state: true,
              gstin: true,
              panNumber: true,
            },
          },
          bdm: {
            select: { id: true, fullName: true, email: true },
          },
          coBdms: {
            select: { id: true, fullName: true },
          },
          payments: {
            select: { id: true, amount: true, status: true, trancheNumber: true, accountName: true, coBdmId: true, splitWithCoBdm: true, paymentDate: true, createdAt: true },
          },
          documents: {
            select: { id: true, documentType: true, title: true },
          },
          services: {
            select: {
              id: true,
              serviceName: true,
              serviceFee: true,
              govtFee: true,
              status: true,
              assignedOpsUserId: true,
              assignedOpsUser: {
                select: { id: true, fullName: true, email: true },
              },
              targetCompletionDate: true,
              govApplicationNumber: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.deal.findMany({
        take: 8,
        orderBy: { createdAt: 'desc' },
        include: {
          client: { select: { companyName: true, clientName: true, phone: true } },
          bdm: { select: { fullName: true } },
        },
      }),
      prisma.payment.aggregate({
        where: { status: 'VERIFIED' },
        _sum: { amount: true },
      }),
    ]);

    const branchRows = await prisma.$queryRawUnsafe(
      `SELECT "id", COALESCE("branch", 'Ahmedabad') AS "branch", "salary" FROM "users"`
    ).catch(() => []);
    const branchById = new Map((branchRows || []).map((r) => [r.id, r.branch]));
    const salaryById = new Map(
      (branchRows || []).map((r) => [r.id, r.salary !== null && r.salary !== undefined ? Number(r.salary) : null])
    );

    // Calendar weeks in selected IST month (or current IST month when ALL) for weekly & monthly incentive calculation
    const targetMonthForWeeks = isAllTime ? curMonthIst : selectedMonth;
    const [curY, curM] = targetMonthForWeeks.split('-').map(Number);
    const curFirstDow = new Date(Date.UTC(curY, curM - 1, 1)).getUTCDay();
    const curDaysInMonth = new Date(Date.UTC(curY, curM, 0)).getUTCDate();
    const adminWeekCount = Math.ceil((curFirstDow + curDaysInMonth) / 7);
    const toIstDateAdmin = (dVal) => {
      if (!dVal) return '';
      const dt = new Date(dVal);
      if (Number.isNaN(dt.getTime())) return '';
      return new Date(dt.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    };
    const getWeekIdxAdmin = (dVal) => {
      const ds = toIstDateAdmin(dVal);
      if (!ds || ds.slice(0, 7) !== targetMonthForWeeks) return -1;
      const dayNum = Number(ds.slice(8, 10));
      return Math.min(adminWeekCount - 1, Math.floor((curFirstDow + dayNum - 1) / 7));
    };

    // 1. Format BDM Performance (deals divided equally among lead BDM and co-BDMs)
    const bdmPerformance = bdms.map((b) => {
      const primaryDeals = b.dealsCreated || [];
      const coDeals = b.coBdmDeals || [];

      // Combine all deals where user is primary or co-BDM
      const seenDealIds = new Set();
      const allMyDeals = [];
      primaryDeals.forEach((d) => {
        seenDealIds.add(d.id);
        allMyDeals.push(d);
      });
      coDeals.forEach((d) => {
        if (!seenDealIds.has(d.id)) {
          seenDealIds.add(d.id);
          allMyDeals.push(d);
        }
      });
      allDealsForStage.forEach((d) => {
        if (!seenDealIds.has(d.id) && (d.payments || []).some((p) => p.coBdmId === b.id)) {
          seenDealIds.add(d.id);
          allMyDeals.push(d);
        }
      });

      let totalRevenue = 0;
      let totalCollected = 0;
      let totalPending = 0;
      let monthCollectedForIncentive = 0;
      const weeklyCollectedForIncentive = Array.from({ length: adminWeekCount }, (_, i) => ({
        label: `Week ${i + 1}`,
        achievement: 0,
      }));
      let closedDealsCount = 0;
      let activeDealsCount = 0;

      const getTrancheParticipants = (p, d) => {
        const primaryId = d.bdm?.id || d.bdmId;
        if (p.splitWithCoBdm === false) {
          return primaryId ? [primaryId] : [];
        }
        if (p.coBdmId) {
          return Array.from(new Set([primaryId, p.coBdmId].filter(Boolean)));
        }
        const dealCoIds = (d.coBdms || []).map((c) => (typeof c === 'string' ? c : c.id)).filter(Boolean);
        return Array.from(new Set([primaryId, ...dealCoIds].filter(Boolean)));
      };

      let myMonthDealsCount = 0;
      allMyDeals.forEach((d) => {
        const coCount = d.coBdms ? d.coBdms.length : 0;
        const splitCount = 1 + coCount;
        const splitFactor = 1 / splitCount;
        const dealInSelectedMonth = isAllTime || toIstDateAdmin(d.createdAt).slice(0, 7) === selectedMonth;

        // Received amounts only counted after Accounts verification
        const getAccountGstDivisor = (acc) =>
          ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(String(acc || '').trim().toLowerCase()) ? 1 : 1.18;
        const gstDivisor = getAccountGstDivisor(d.receivingAccount);

        let baseVerifiedCollected = 0;
        let myCollectedAll = 0;
        let myCollectedSelected = 0;
        if (d.payments && d.payments.length > 0) {
          d.payments
            .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
            .forEach((p) => {
              const exGst = Number(p.amount || 0) / getAccountGstDivisor(p.accountName || d.receivingAccount);
              baseVerifiedCollected += exGst;
              const participants = getTrancheParticipants(p, d);
              if (participants.includes(b.id)) {
                const share = exGst / (participants.length || 1);
                myCollectedAll += share;
                const pDate = p.paymentDate || p.verifiedAt || p.createdAt || d.createdAt;
                const pMonth = toIstDateAdmin(pDate).slice(0, 7);
                if (isAllTime || pMonth === selectedMonth) {
                  myCollectedSelected += share;
                }
                if (pMonth === targetMonthForWeeks) {
                  monthCollectedForIncentive += share;
                  const wIdx = getWeekIdxAdmin(pDate);
                  if (wIdx >= 0) weeklyCollectedForIncentive[wIdx].achievement += share;
                }
              }
            });
        } else if (d.isAccountsVerified || !['STAGE_01_PAYMENT_RECEIVED', 'STAGE_02_DOCUMENTS_COLLECTED', 'STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage)) {
          baseVerifiedCollected = Number(d.amountReceived || 0) / gstDivisor;
          myCollectedAll = baseVerifiedCollected * splitFactor;
          if (dealInSelectedMonth) {
            myCollectedSelected = myCollectedAll;
          }
        }

        if (dealInSelectedMonth) {
          myMonthDealsCount += 1;
          const baseTotalRevenue = Number(d.totalAmount || 0) / gstDivisor;
          const basePending = Math.max(0, baseTotalRevenue - baseVerifiedCollected);
          const myRevenue = baseTotalRevenue * splitFactor;
          const myPending = basePending * splitFactor;

          totalRevenue += myRevenue;
          totalPending += myPending;

          if (d.stage === 'CLOSED') closedDealsCount += 1;
          else activeDealsCount += 1;
        }
        totalCollected += isAllTime ? myCollectedAll : myCollectedSelected;
      });

      const target = Number(b.salesTarget || 500000);
      const achievementPercent = target > 0 ? Math.round((totalCollected / target) * 100) : 0;
      const bdmBranch = branchById.get(b.id) || 'Ahmedabad';
      const bdmSalary = salaryById.get(b.id);
      const incentives = calculateBdmIncentives({
        branch: bdmBranch,
        salary: bdmSalary,
        salesTarget: target,
        weeklyAchievements: weeklyCollectedForIncentive,
        monthlyAchievement: monthCollectedForIncentive,
      });

      return {
        id: b.id,
        fullName: b.fullName,
        email: b.email,
        workEmail: b.workEmail,
        phone: b.phone,
        branch: bdmBranch,
        salary: bdmSalary,
        leaderName: b.leaderName,
        salesTarget: target,
        incentives,
        dealsCount: myMonthDealsCount,
        totalRevenue: Math.round(totalRevenue),
        totalCollected: Math.round(totalCollected),
        totalPending: Math.round(isAllTime ? totalPending : Math.max(0, totalRevenue - totalCollected)),
        achievementPercent,
        closedDealsCount,
        activeDealsCount,
        avgDealSize: myMonthDealsCount > 0 ? Math.round(totalRevenue / myMonthDealsCount) : 0,
        isActive: b.isActive,
      };
    });

    // 2. Format Accounts Performance & Workload
    const accountsPerformance = accountsUsers.map((acc) => {
      const totalVerifiedAmount = acc.paymentsVerified.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      return {
        id: acc.id,
        fullName: acc.fullName,
        email: acc.email,
        workEmail: acc.workEmail,
        phone: acc.phone,
        branch: branchById.get(acc.id) || 'Ahmedabad',
        assignedDealsCount: acc.assignedAccountsDeals.length,
        dealsVerifiedCount: acc.dealsAccounts.length,
        paymentsVerifiedCount: acc.paymentsVerified.length,
        totalVerifiedAmount,
      };
    });

    // 3. Format Legal Performance & Workload
    const legalPerformance = legalUsers.map((leg) => ({
      id: leg.id,
      fullName: leg.fullName,
      email: leg.email,
      workEmail: leg.workEmail,
      phone: leg.phone,
      branch: branchById.get(leg.id) || 'Ahmedabad',
      assignedDealsCount: leg.assignedLegalDeals.length,
      dealsVerifiedCount: leg.dealsLegal.length,
    }));

    // 4. Format Operations Performance & Services Delivery
    const kinjalHandoverServices = await prisma.dealService.findMany({
      where: {
        notes: { contains: 'pitch deck is sent to client', mode: 'insensitive' },
      },
      select: { id: true, assignedOpsUserId: true, serviceFee: true },
    });

    const opsPerformance = opsUsers.map((op) => {
      const services = op.assignedServices || [];
      const isKinjal =
        (op.email || '').toLowerCase().trim() === 'kinjal.pandya@corporatemart.com' ||
        (op.fullName || '').toLowerCase().includes('kinjal');
      const extraKinjalHandovers = isKinjal
        ? kinjalHandoverServices.filter((ks) => ks.assignedOpsUserId !== op.id)
        : [];

      const completed = services.filter((s) => s.status === 'COMPLETED').length + extraKinjalHandovers.length;
      const holdCount = services.filter((s) => s.status === 'HOLD').length;
      const inProgress = services.filter((s) =>
        ['IN_PROGRESS', 'DRAFT_SHARED', 'GOVT_SUBMITTED', 'QUERY_RAISED', 'APPROVED'].includes(s.status)
      ).length;
      const pending = services.filter((s) =>
        ['PENDING', 'ASSIGNED'].includes(s.status)
      ).length;
      const totalAssigned = services.length + extraKinjalHandovers.length;
      const countableTotal = Math.max(0, totalAssigned - holdCount);
      const totalFee =
        services.reduce((sum, s) => sum + Number(s.serviceFee || 0), 0) +
        extraKinjalHandovers.reduce((sum, s) => sum + Number(s.serviceFee || 0), 0);

      return {
        id: op.id,
        fullName: op.fullName,
        email: op.email,
        workEmail: op.workEmail,
        phone: op.phone,
        branch: branchById.get(op.id) || 'Ahmedabad',
        totalServices: totalAssigned,
        completedServices: completed,
        inProgressServices: inProgress,
        pendingServices: pending,
        holdServices: holdCount,
        totalFee,
        completionRate: countableTotal > 0 ? Math.round((completed / countableTotal) * 100) : 0,
      };
    });

    // 5. Format RM Performance
    const rmPerformance = rmUsers.map((rm) => {
      const renewals = rm.renewalsAssigned || [];
      return {
        id: rm.id,
        fullName: rm.fullName,
        email: rm.email,
        workEmail: rm.workEmail,
        phone: rm.phone,
        branch: branchById.get(rm.id) || 'Ahmedabad',
        renewalsCount: renewals.length,
      };
    });

    // 6. Stage Map
    const stageMap = {};
    stageCounts.forEach((s) => {
      stageMap[s.stage] = {
        count: s._count.id,
        totalAmount: Number(s._sum.totalAmount || 0),
        amountReceived: Number(s._sum.amountReceived || 0),
        pendingAmount: Number(s._sum.pendingAmount || 0),
      };
    });

    const dashboardDeals = isAllTime
      ? allDealsForStage
      : allDealsForStage.filter((d) => toIstDateAdmin(d.createdAt).slice(0, 7) === selectedMonth);

    const totalRevenue = isAllTime
      ? Math.round(Number(dealAggregates._sum.totalAmount || 0))
      : Math.round(dashboardDeals.reduce((sum, d) => sum + Number(d.totalAmount || 0), 0));

    let totalCollected;
    if (isAllTime) {
      totalCollected = Math.round(Number(verifiedPaymentsAgg._sum.amount || 0));
    } else {
      let monthCollectedSum = 0;
      allDealsForStage.forEach((d) => {
        if (Array.isArray(d.payments) && d.payments.length > 0) {
          d.payments
            .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
            .forEach((p) => {
              const pMonth = toIstDateAdmin(p.paymentDate || p.verifiedAt || p.createdAt || d.createdAt).slice(0, 7);
              if (pMonth === selectedMonth) {
                monthCollectedSum += Number(p.amount || 0);
              }
            });
        } else if (
          d.isAccountsVerified &&
          toIstDateAdmin(d.createdAt).slice(0, 7) === selectedMonth
        ) {
          monthCollectedSum += Number(d.amountReceived || 0);
        }
      });
      totalCollected = Math.round(monthCollectedSum);
    }
    const totalPending = Math.round(Math.max(0, totalRevenue - totalCollected));
    const dashboardTotalDeals = dashboardDeals.length;

    const overviewPayload = {
      selectedMonth,
      summary: {
        totalDeals: dashboardTotalDeals,
        totalClients,
        totalRevenue,
        totalCollected,
        totalPending,
        avgDealSize: dashboardTotalDeals > 0 ? Math.round(totalRevenue / dashboardTotalDeals) : 0,
        collectionRate: totalRevenue > 0 ? Math.round((totalCollected / totalRevenue) * 100) : 0,
      },
      stageMap,
      bdmPerformance,
      accountsPerformance,
      legalPerformance,
      opsPerformance,
      rmPerformance,
      allDeals: allDealsForStage,
      dashboardDeals,
      recentDeals,
    };
    adminOverviewCache.set(cacheKey, { timestamp: Date.now(), data: overviewPayload });
    return res.json(overviewPayload);
  } catch (error) {
    console.error('Admin overview error:', error);
    return res.status(500).json({ error: error.message || 'Failed to fetch admin overview.' });
  }
});

/**
 * GET /api/dashboard/clients
 * Master client directory with aggregated deals, billing and contact info
 */
router.get('/clients', authenticateToken, requireRoles('ADMIN', 'BDM', 'RM'), async (req, res) => {
  try {
    const { search } = req.query;
    const where = {};
    if (req.user.role === 'BDM') {
      where.deals = {
        some: {
          OR: [
            { bdmId: req.user.id },
            { coBdms: { some: { id: req.user.id } } },
          ],
        },
      };
    }

    if (search) {
      where.AND = [
        ...(where.deals ? [{ deals: where.deals }] : []),
        {
          OR: [
            { companyName: { contains: search, mode: 'insensitive' } },
            { clientName: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
            { gstin: { contains: search, mode: 'insensitive' } },
            { panNumber: { contains: search, mode: 'insensitive' } },
          ],
        },
      ];
      delete where.deals;
    }

    const clients = await prisma.client.findMany({
      where,
      take: 200,
      include: {
        directors: true,
        deals: {
          select: {
            id: true,
            dealCode: true,
            stage: true,
            totalAmount: true,
            amountReceived: true,
            pendingAmount: true,
            createdAt: true,
            bdm: { select: { fullName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const clientsFormatted = clients.map((c) => {
      const deals = c.deals || [];
      const totalAmount = deals.reduce((sum, d) => sum + Number(d.totalAmount || 0), 0);
      const amountReceived = deals.reduce((sum, d) => sum + Number(d.amountReceived || 0), 0);
      const pendingAmount = deals.reduce((sum, d) => sum + Number(d.pendingAmount || 0), 0);

      return {
        id: c.id,
        companyName: c.companyName,
        clientName: c.clientName,
        email: c.email,
        phone: c.phone,
        gstStatus: c.gstStatus,
        gstin: c.gstin,
        panNumber: c.panNumber,
        city: c.city,
        state: c.state,
        consultantName: c.consultantName,
        industry: c.industry,
        sector: c.sector,
        createdAt: c.createdAt,
        directorsCount: (c.directors || []).length,
        directors: c.directors,
        dealsCount: deals.length,
        totalAmount,
        amountReceived,
        pendingAmount,
        deals,
      };
    });

    return res.json({ clients: clientsFormatted });
  } catch (error) {
    console.error('Fetch clients error:', error);
    return res.status(500).json({ error: error.message || 'Failed to fetch clients.' });
  }
});

/**
 * DELETE /api/dashboard/clients/:id
 * Remove a client from the database (Admin only, requires 0 active deals)
 */
router.delete('/clients/:id', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    const client = await prisma.client.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { deals: true } } },
    });

    if (!client) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    if (client._count.deals > 0) {
      return res.status(400).json({
        error: `Cannot delete "${client.companyName}" because it still has ${client._count.deals} deal(s). Delete associated deals first.`,
      });
    }

    await prisma.client.delete({
      where: { id: req.params.id },
    });

    return res.json({ message: `Client "${client.companyName}" removed from database.` });
  } catch (error) {
    console.error('Delete client error:', error);
    return res.status(500).json({ error: error.message || 'Failed to delete client.' });
  }
});

/**
 * GET /api/dashboard/sector-metrics
 * Role-specific performance metrics for each portal's Dashboard tab
 */
router.get('/sector-metrics', authenticateToken, async (req, res) => {
  try {
    const role = req.user.role;
    const userId = req.user.id;
    const now = new Date();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + istOffsetMs);
    const todayIst = istNow.toISOString().slice(0, 10);
    const monthIst = istNow.toISOString().slice(0, 7);
    const toIstDate = (d) => (d ? new Date(new Date(d).getTime() + istOffsetMs).toISOString().slice(0, 10) : '');
    const toIstMonth = (d) => (d ? new Date(new Date(d).getTime() + istOffsetMs).toISOString().slice(0, 7) : '');

    if (role === 'BDM') {
      const rawMonthParam = String(req.query.month || '').trim().toUpperCase();
      const selectedMonth =
        rawMonthParam === 'ALL'
          ? 'ALL'
          : /^\d{4}-\d{2}$/.test(rawMonthParam)
            ? rawMonthParam
            : monthIst;
      const isAllTime = selectedMonth === 'ALL';
      const activeCalendarMonth = isAllTime ? monthIst : selectedMonth;

      const [userRecord, allBdmUsers, myDeals] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { salesTarget: true, fullName: true, leaderName: true } }),
        prisma.user.findMany({
          where: { role: 'BDM', isActive: true },
          select: { id: true, fullName: true, email: true, leaderName: true, salesTarget: true },
        }),
        prisma.deal.findMany({
          where: {
            OR: [
              { bdmId: userId },
              { coBdms: { some: { id: userId } } },
              { payments: { some: { coBdmId: userId } } },
            ],
          },
          include: {
            payments: {
              select: {
                amount: true,
                status: true,
                accountName: true,
                trancheNumber: true,
                coBdmId: true,
                splitWithCoBdm: true,
                paymentDate: true,
                verifiedAt: true,
                createdAt: true,
              },
            },
            services: { select: { serviceName: true, serviceFee: true } },
            coBdms: { select: { id: true } },
            client: { select: { companyName: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      const cleanBdmName = (n) => (n || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
      const myCleanName = cleanBdmName(userRecord?.fullName || req.user.fullName);

      // Identify team members who report to this BDM (making them a Team Leader)
      const teamMembers = (allBdmUsers || []).filter((u) => {
        if (u.id === userId) return false;
        const ldr = cleanBdmName(u.leaderName);
        return Boolean(myCleanName && ldr && ldr !== 'management' && (ldr === myCleanName || ldr.includes(myCleanName) || myCleanName.includes(ldr)));
      });
      const isLeader = teamMembers.length > 0;

      const [curY, curM] = activeCalendarMonth.split('-').map(Number);
      const curFirstDow = new Date(Date.UTC(curY, curM - 1, 1)).getUTCDay();
      const curDaysInMonth = new Date(Date.UTC(curY, curM, 0)).getUTCDate();
      const curTotalWeeks = Math.ceil((curFirstDow + curDaysInMonth) / 7);

      const calcWeekIndex = (dateVal) => {
        if (!dateVal || toIstMonth(dateVal) !== activeCalendarMonth) return -1;
        const day = Number(toIstDate(dateVal).slice(8, 10)) || 1;
        return Math.min(curTotalWeeks - 1, Math.floor((curFirstDow + day - 1) / 7));
      };
      const weeklyTrend = Array.from({ length: curTotalWeeks }, (_, i) => ({
        label: `Week ${i + 1}`,
        achievement: 0,
        deals: 0,
        leads: 0,
      }));
      const serviceTotals = new Map();

      const target = Math.round(Number(userRecord?.salesTarget || 500000));
      let totalRevenue = 0;
      let achievement = 0;
      let monthAchievement = 0;
      let closedWonDeals = 0;

      const stages = {
        pendingAccounts: 0,
        accountsRejected: 0,
        pendingLegal: 0,
        legalRejected: 0,
        inOperations: 0,
        completedServices: 0,
        pendingRmHandover: 0,
        closedDeals: 0,
      };

      const computeMemberDealShare = (d, memberId, filterMonth = 'ALL') => {
        const primaryId = d.bdmId;
        const dealCoIds = (d.coBdms || []).map((c) => c.id);
        const dealParticipants = Array.from(new Set([primaryId, ...dealCoIds].filter(Boolean)));
        const split = dealParticipants.length || 1;
        const gstDiv =
          ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(String(d.receivingAccount || '').trim().toLowerCase()) ? 1 : 1.18;
        const dealNetTotal = dealParticipants.includes(memberId)
          ? (Number(d.totalAmount || 0) / gstDiv) / split
          : 0;
        let verified = 0;
        if (d.payments?.length > 0) {
          d.payments
            .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
            .forEach((p) => {
              if (filterMonth !== 'ALL') {
                const pMonth = toIstMonth(p.paymentDate || p.verifiedAt || p.createdAt || d.createdAt);
                if (pMonth !== filterMonth) return;
              }
              const pDiv =
                ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(String(p.accountName || d.receivingAccount || '').trim().toLowerCase())
                  ? 1
                  : 1.18;
              const exGst = Number(p.amount || 0) / pDiv;
              let participants;
              if (p.splitWithCoBdm === false) {
                participants = primaryId ? [primaryId] : [];
              } else if (p.coBdmId) {
                participants = Array.from(new Set([primaryId, p.coBdmId].filter(Boolean)));
              } else {
                participants = dealParticipants;
              }
              if (participants.includes(memberId)) {
                verified += exGst / (participants.length || 1);
              }
            });
        } else if (d.isAccountsVerified && dealParticipants.includes(memberId)) {
          if (filterMonth === 'ALL' || toIstMonth(d.createdAt) === filterMonth) {
            verified = (Number(d.amountReceived || 0) / gstDiv) / split;
          }
        }
        return { dealNetTotal, verified, participated: dealParticipants.includes(memberId) || verified > 0 };
      };

      const monthDeals = isAllTime
        ? myDeals
        : myDeals.filter((d) => toIstMonth(d.createdAt) === selectedMonth);

      const recentDealsList = [];
      myDeals.forEach((d) => {
        const primaryId = d.bdmId;
        const dealCoIds = (d.coBdms || []).map((c) => c.id);
        const dealParticipants = Array.from(new Set([primaryId, ...dealCoIds].filter(Boolean)));
        const split = dealParticipants.length || 1;
        const gstDiv =
          ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(String(d.receivingAccount || '').trim().toLowerCase()) ? 1 : 1.18;
        const inSelectedDealMonth = isAllTime || toIstMonth(d.createdAt) === selectedMonth;

        if (inSelectedDealMonth) {
          const dealNetTotal = dealParticipants.includes(userId)
            ? (Number(d.totalAmount || 0) / gstDiv) / split
            : 0;
          totalRevenue += dealNetTotal;

          const wDealIdx = calcWeekIndex(d.createdAt);
          if (wDealIdx >= 0) weeklyTrend[wDealIdx].deals += 1;

          if (Array.isArray(d.services)) {
            d.services.forEach((s) => {
              const name = (s.serviceName || 'Other Service').trim();
              const fee = (Number(s.serviceFee || 0) / gstDiv) / split;
              const prev = serviceTotals.get(name) || { name, revenue: 0, count: 0 };
              prev.revenue += fee;
              prev.count += 1;
              serviceTotals.set(name, prev);
            });
          }

          if (d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION') stages.pendingAccounts++;
          else if (d.stage === 'STAGE_04_ACCOUNTS_REJECTED') stages.accountsRejected++;
          else if (d.stage === 'STAGE_05_LEGAL_VERIFICATION') stages.pendingLegal++;
          else if (d.stage === 'STAGE_05_LEGAL_REJECTED') stages.legalRejected++;
          else if (d.stage === 'STAGE_06_OPERATIONS_PROCESSING') stages.inOperations++;
          else if (d.stage === 'STAGE_07_SERVICE_COMPLETED') stages.completedServices++;
          else if (d.stage === 'STAGE_08_FINAL_DOCS_DELIVERED' || d.stage === 'STAGE_09_RM_HANDOVER') stages.pendingRmHandover++;
          else if (d.stage === 'CLOSED') {
            stages.closedDeals++;
            closedWonDeals++;
          }
        }

        let verifiedGross = 0;
        let collectedInMonthGross = 0;
        let latestPayTs = 0;
        if (d.payments?.length > 0) {
          d.payments
            .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
            .forEach((p) => {
              const pDate = p.paymentDate || p.verifiedAt || d.createdAt;
              if (!isAllTime && toIstMonth(pDate) !== selectedMonth) return;
              const pDiv =
                ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(String(p.accountName || d.receivingAccount || '').trim().toLowerCase())
                  ? 1
                  : 1.18;
              const exGst = Number(p.amount || 0) / pDiv;
              let participants;
              if (p.splitWithCoBdm === false) {
                participants = primaryId ? [primaryId] : [];
              } else if (p.coBdmId) {
                participants = Array.from(new Set([primaryId, p.coBdmId].filter(Boolean)));
              } else {
                participants = dealParticipants;
              }
              if (participants.includes(userId)) {
                const share = exGst / (participants.length || 1);
                verifiedGross += share;
                collectedInMonthGross += Number(p.amount || 0) / (participants.length || 1);
                const ts = pDate ? new Date(pDate).getTime() : 0;
                if (ts > latestPayTs) latestPayTs = ts;
                const wPayIdx = calcWeekIndex(pDate);
                if (wPayIdx >= 0) weeklyTrend[wPayIdx].achievement += share;
              }
            });
        } else if (d.isAccountsVerified && dealParticipants.includes(userId) && inSelectedDealMonth) {
          verifiedGross = (Number(d.amountReceived || 0) / gstDiv) / split;
          collectedInMonthGross = Number(d.amountReceived || 0) / split;
          const wPayIdx = calcWeekIndex(d.createdAt);
          if (wPayIdx >= 0) weeklyTrend[wPayIdx].achievement += verifiedGross;
        }
        achievement += verifiedGross;
        monthAchievement += verifiedGross;

        if (inSelectedDealMonth || (!isAllTime && collectedInMonthGross > 0)) {
          const isBalanceCollection = !inSelectedDealMonth && collectedInMonthGross > 0;
          recentDealsList.push({
            id: d.id,
            dealCode: d.dealCode,
            companyName: d.client?.companyName || 'N/A',
            stage: d.stage,
            totalAmount: Number(d.totalAmount || 0),
            collectedInMonth: Math.round(collectedInMonthGross),
            isBalanceCollection,
            createdAt: d.createdAt,
            _sortTs: isBalanceCollection ? latestPayTs : new Date(d.createdAt).getTime(),
          });
        }
      });

      const roundedAchievement = Math.round(achievement);
      const pending = Math.round(Math.max(0, target - roundedAchievement));
      const progressPercent = target > 0 ? Math.min(100, Math.round((roundedAchievement / target) * 100)) : 0;

      const totalSvcRevenue = Array.from(serviceTotals.values()).reduce((sum, s) => sum + s.revenue, 0);
      const topServices = Array.from(serviceTotals.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5)
        .map((s) => ({
          name: s.name,
          revenue: Math.round(s.revenue),
          count: s.count,
          share: totalSvcRevenue > 0 ? Math.round((s.revenue / totalSvcRevenue) * 100) : 0,
        }));

      let rawLeads = [];
      let lms = {
        totalLeads: 0,
        activeLeads: 0,
        hotCount: 0,
        warmCount: 0,
        lostCount: 0,
        totalFunnelValue: 0,
        hotFunnelValue: 0,
        warmFunnelValue: 0,
        pendingFollowupsFunnelValue: 0,
        lostFunnelValue: 0,
        convertedFunnelValue: 0,
        meetingsScheduled: 0,
        pendingFollowups: 0,
        convertedLeads: 0,
        conversionRate: 0,
      };

      const isLeadOverdue = (lead) => {
        const stage = (lead.closerStatus || lead.leadStatus || 'OPEN').toUpperCase();
        const cs = (lead.clientStatus || '').toLowerCase().trim();
        if (stage === 'CLOSED_WON' || stage === 'CLOSED_LOST' || cs === 'lost' || cs === 'closed') {
          return false;
        }
        const candidateDates = [];
        let fus = [];
        if (Array.isArray(lead.followUps)) fus = lead.followUps;
        else if (typeof lead.followUps === 'string') {
          try { fus = JSON.parse(lead.followUps); } catch (_) {}
        }
        if (Array.isArray(fus) && fus.length > 0) {
          const sorted = [...fus].sort((a, b) => {
            const da = a.date ? new Date(a.date).getTime() : (a.addedAt ? new Date(a.addedAt).getTime() : 0);
            const db = b.date ? new Date(b.date).getTime() : (b.addedAt ? new Date(b.addedAt).getTime() : 0);
            return db - da;
          });
          const latestFu = sorted[0];
          if (latestFu && latestFu.date && (latestFu.status || '').toLowerCase() !== 'closed' && (latestFu.status || '').toLowerCase() !== 'lost') {
            const dStr = toIstDate(latestFu.date);
            if (dStr) candidateDates.push(dStr);
          }
        }
        if (lead.nextFollowUpDate) {
          const nfuStr = toIstDate(lead.nextFollowUpDate);
          if (nfuStr) candidateDates.push(nfuStr);
        }
        if (lead.meetingDate) {
          const mdStr = toIstDate(lead.meetingDate);
          if (mdStr) candidateDates.push(mdStr);
        }
        if (candidateDates.length === 0) return false;
        const targetDateStr = [...candidateDates].sort().pop();
        return Boolean(targetDateStr && targetDateStr < todayIst);
      };

      try {
        const cleanName = myCleanName;
        rawLeads = await prisma.$queryRawUnsafe(`
          SELECT "id", "bdmName1", "bdmName2", "createdById", "clientStatus", "leadStatus", "closerStatus", "dealValue", "meetingStatus", "meetingProofUrl", "documentReceived", "receivedDocUrl", "followUps", "nextFollowUpDate", "meetingDate", "createdAt"
          FROM "leads"
        `);
        const allOwnLeads = rawLeads.filter((l) => {
          const b1 = (l.bdmName1 || '').toLowerCase().trim();
          const b2 = (l.bdmName2 || '').toLowerCase().trim();
          return (
            l.createdById === userId ||
            (cleanName && b1 && (b1.includes(cleanName) || cleanName.includes(b1))) ||
            (cleanName && b2 && (b2.includes(cleanName) || cleanName.includes(b2)))
          );
        });
        const ownLeads = isAllTime
          ? allOwnLeads
          : allOwnLeads.filter((l) => toIstMonth(l.createdAt) === selectedMonth);
        lms.totalLeads = ownLeads.length;
        allOwnLeads.forEach((l) => {
          if (isLeadOverdue(l)) {
            lms.pendingFollowups++;
            lms.pendingFollowupsFunnelValue += Number(l.dealValue || 0) || 0;
          }
        });
        ownLeads.forEach((l) => {
          const wLeadIdx = calcWeekIndex(l.createdAt);
          if (wLeadIdx >= 0) weeklyTrend[wLeadIdx].leads += 1;

          const val = Number(l.dealValue || 0) || 0;
          const ls = (l.leadStatus || 'OPEN').toUpperCase();
          const cs = (l.clientStatus || 'warm').toLowerCase().trim();
          const isClosed = ls === 'CLOSED_WON' || ls === 'CLOSED_LOST' || cs === 'lost' || cs === 'closed';
          if (ls === 'CLOSED_WON') {
            lms.convertedLeads++;
            lms.convertedFunnelValue += val;
          }
          if (!isClosed) {
            lms.activeLeads++;
            lms.totalFunnelValue += val;
            if (cs === 'hot') {
              lms.hotCount++;
              lms.hotFunnelValue += val;
            } else {
              lms.warmCount++;
              lms.warmFunnelValue += val;
            }
          } else if (cs === 'lost' || ls === 'CLOSED_LOST') {
            lms.lostCount++;
            lms.lostFunnelValue += val;
          }
          if (['Google/Team Meet', 'Conference Call', 'Physical Meeting'].includes(l.meetingStatus)) {
            lms.meetingsScheduled++;
          }
        });
        lms.conversionRate = lms.totalLeads > 0 ? Math.round((lms.convertedLeads / lms.totalLeads) * 100) : 0;
      } catch (err) {
        console.error('[SectorDashboard] Failed to compute LMS metrics:', err.message);
      }

      // Build Team Leader performance table (Self + Team Members)
      let teamPerformance = [];
      let teamSummary = null;
      if (isLeader) {
        const teamIds = [userId, ...teamMembers.map((m) => m.id)];
        const teamDeals = await prisma.deal.findMany({
          where: {
            OR: [
              { bdmId: { in: teamIds } },
              { coBdms: { some: { id: { in: teamIds } } } },
              { payments: { some: { coBdmId: { in: teamIds } } } },
            ],
          },
          include: {
            payments: {
              select: {
                amount: true,
                status: true,
                accountName: true,
                trancheNumber: true,
                coBdmId: true,
                splitWithCoBdm: true,
                paymentDate: true,
                verifiedAt: true,
                createdAt: true,
              },
            },
            coBdms: { select: { id: true } },
          },
        });

        const membersList = [
          {
            id: userId,
            fullName: userRecord?.fullName || req.user.fullName,
            salesTarget: target,
            isSelf: true,
          },
          ...teamMembers.map((m) => ({
            id: m.id,
            fullName: m.fullName,
            salesTarget: Number(m.salesTarget || 500000),
            isSelf: false,
          })),
        ];

        teamPerformance = membersList.map((m) => {
          const mTarget = Math.round(Number(m.salesTarget || 500000));
          let mAchieved = 0;
          let mTotalDeals = 0;
          let mClosedDeals = 0;
          let mRemainingDealsCount = 0;
          let mRemainingDealsAmount = 0;
          let mTotalDealsAmount = 0;
          teamDeals.forEach((d) => {
            const share = computeMemberDealShare(d, m.id, selectedMonth);
            const dealInMonth = isAllTime || toIstMonth(d.createdAt) === selectedMonth;
            if (dealInMonth && share.participated) {
              const dealParticipants = Array.from(
                new Set([
                  d.bdm?.id || d.bdmId,
                  ...(d.coBdms || []).map((c) => (typeof c === 'string' ? c : c.id)),
                ].filter(Boolean))
              );
              const splitDivisor = dealParticipants.length || 1;
              mTotalDeals += 1;
              if (d.stage === 'CLOSED') mClosedDeals += 1;
              const pend = Number(d.pendingAmount || 0);
              if (pend > 0) {
                mRemainingDealsCount += 1;
                mRemainingDealsAmount += pend / splitDivisor;
              }
              mTotalDealsAmount += Number(d.totalAmount || 0) / splitDivisor;
            }
            mAchieved += share.verified;
          });
          mAchieved = Math.round(mAchieved);
          mRemainingDealsAmount = Math.round(mRemainingDealsAmount);
          mTotalDealsAmount = Math.round(mTotalDealsAmount);
          const mPercent = mTarget > 0 ? Math.round((mAchieved / mTarget) * 100) : 0;
          const mStatus = mPercent >= 100 ? 'Target Hit' : mPercent >= 70 ? 'On Track' : 'Need Focus';

          const mClean = cleanBdmName(m.fullName);
          const mAllLeads = rawLeads.filter((l) => {
            const b1 = (l.bdmName1 || '').toLowerCase().trim();
            const b2 = (l.bdmName2 || '').toLowerCase().trim();
            return (
              l.createdById === m.id ||
              (mClean && b1 && (b1.includes(mClean) || mClean.includes(b1))) ||
              (mClean && b2 && (b2.includes(mClean) || mClean.includes(b2)))
            );
          });
          const mLeads = isAllTime
            ? mAllLeads
            : mAllLeads.filter((l) => toIstMonth(l.createdAt) === selectedMonth);
          let mHot = 0;
          let mConverted = 0;
          let mPendingFollowups = 0;
          let mTotalFunnelValue = 0;
          mAllLeads.forEach((l) => {
            if (isLeadOverdue(l)) mPendingFollowups++;
          });
          mLeads.forEach((l) => {
            const ls = (l.leadStatus || 'OPEN').toUpperCase();
            const cs = (l.clientStatus || 'warm').toLowerCase().trim();
            const isClosed = ls === 'CLOSED_WON' || ls === 'CLOSED_LOST' || cs === 'lost' || cs === 'closed';
            if (ls === 'CLOSED_WON') mConverted++;
            if (!isClosed) {
              mTotalFunnelValue += Number(l.dealValue || 0) || 0;
              if (cs === 'hot') mHot++;
            }
          });

          return {
            id: m.id,
            fullName: m.fullName,
            isSelf: m.isSelf,
            target: mTarget,
            achieved: mAchieved,
            percent: mPercent,
            status: mStatus,
            totalDeals: mTotalDeals,
            closedDeals: mClosedDeals,
            activeDeals: mTotalDeals - mClosedDeals,
            remainingDealsCount: mRemainingDealsCount,
            remainingDealsAmount: mRemainingDealsAmount,
            totalDealsAmount: mTotalDealsAmount,
            totalLeads: mLeads.length,
            hotLeads: mHot,
            convertedLeads: mConverted,
            pendingFollowups: mPendingFollowups,
            totalFunnelValue: Math.round(mTotalFunnelValue),
          };
        });

        const teamTarget = teamPerformance.reduce((s, m) => s + m.target, 0);
        const teamAchieved = teamPerformance.reduce((s, m) => s + m.achieved, 0);
        teamSummary = {
          teamTarget,
          teamAchieved,
          teamPercent: teamTarget > 0 ? Math.round((teamAchieved / teamTarget) * 100) : 0,
          memberCount: teamPerformance.length,
        };
      }

      const userBranchRow = await prisma.$queryRawUnsafe(
        `SELECT COALESCE("branch", 'Ahmedabad') AS "branch", "salary" FROM "users" WHERE "id" = $1`,
        userId
      ).catch(() => []);
      const bdmIncentives = calculateBdmIncentives({
        branch: userBranchRow?.[0]?.branch || 'Ahmedabad',
        salary: userBranchRow?.[0]?.salary !== null && userBranchRow?.[0]?.salary !== undefined ? Number(userBranchRow[0].salary) : null,
        salesTarget: target,
        weeklyAchievements: weeklyTrend.map((w) => ({ label: w.label, achievement: w.achievement })),
        monthlyAchievement: monthAchievement,
      });

      // Compute Monthly Prospects Target (40 for regular BDM) or Monthly Meetings Target (150 for Team Leader)
      let prospectTarget = null;
      try {
        const cleanSelf = myCleanName;
        const poolRows = await prisma.$queryRawUnsafe(`
          SELECT "id", "sourceBdmId", "sourceBdmName", "sourceBdmName2", "meetingStatus",
                 "meetingProofUrl", "documentReceived", "receivedDocUrl", "isQualifiedProspect",
                 "originalCreatedAt"
          FROM "overdue_leads_pool"
        `).catch(() => []);

        const matchesSelfLead = (b1Raw, b2Raw, createdByIdVal) => {
          const b1 = String(b1Raw || '').toLowerCase().trim();
          const b2 = String(b2Raw || '').toLowerCase().trim();
          return (
            createdByIdVal === userId ||
            Boolean(cleanSelf && b1 && (b1.includes(cleanSelf) || cleanSelf.includes(b1))) ||
            Boolean(cleanSelf && b2 && (b2.includes(cleanSelf) || cleanSelf.includes(b2)))
          );
        };

        const activeMonthOwnLeads = rawLeads.filter(
          (l) =>
            matchesSelfLead(l.bdmName1, l.bdmName2, l.createdById) &&
            toIstMonth(l.createdAt) === activeCalendarMonth
        );
        const poolMonthOwnLeads = (poolRows || []).filter(
          (pr) =>
            matchesSelfLead(pr.sourceBdmName, pr.sourceBdmName2, pr.sourceBdmId) &&
            toIstMonth(pr.originalCreatedAt) === activeCalendarMonth
        );
        const combinedForTarget = [...activeMonthOwnLeads, ...poolMonthOwnLeads];

        if (isLeader) {
          let meetingsOnly = 0;
          let conferenceCalls = 0;
          combinedForTarget.forEach((l) => {
            const ms = String(l.meetingStatus || '').trim().toLowerCase();
            if (ms === 'meeting' || ms === 'physical meeting' || ms === 'google/team meet') {
              meetingsOnly += 1;
            } else if (ms === 'conference call') {
              conferenceCalls += 1;
            }
          });
          const achieved = meetingsOnly + conferenceCalls;
          const targetVal = 150;
          prospectTarget = {
            type: 'MEETINGS',
            label: 'Monthly Meetings Target',
            target: targetVal,
            achieved,
            remaining: Math.max(0, targetVal - achieved),
            percent: Math.min(100, Math.round((achieved / targetVal) * 100)),
            month: activeCalendarMonth,
            breakdown: {
              meetings: meetingsOnly,
              conferenceCalls,
            },
          };
        } else {
          let docsCount = 0;
          let meetingsCount = 0;
          let achieved = 0;
          combinedForTarget.forEach((l) => {
            const ms = String(l.meetingStatus || '').trim().toLowerCase();
            const hasDoc =
              String(l.documentReceived || '').toUpperCase() === 'YES' &&
              Boolean(l.receivedDocUrl);
            const hasMeeting = ms === 'meeting' && Boolean(l.meetingProofUrl);
            const qualified = hasDoc || hasMeeting || Boolean(l.isQualifiedProspect);
            if (hasDoc) docsCount += 1;
            if (hasMeeting) meetingsCount += 1;
            if (qualified) achieved += 1;
          });
          const targetVal = 40;
          prospectTarget = {
            type: 'PROSPECTS',
            label: 'Monthly Prospects Target',
            target: targetVal,
            achieved,
            remaining: Math.max(0, targetVal - achieved),
            percent: Math.min(100, Math.round((achieved / targetVal) * 100)),
            month: activeCalendarMonth,
            breakdown: {
              docs: docsCount,
              meetings: meetingsCount,
            },
          };
        }
      } catch (e) {
        console.error('[SectorDashboard] Failed to compute prospectTarget:', e.message);
      }

      return res.json({
        role,
        selectedMonth,
        isLeader,
        prospectTarget,
        incentives: bdmIncentives,
        teamSummary,
        teamPerformance,
        weeklyTrend: weeklyTrend.map((w) => ({
          ...w,
          achievement: Math.round(w.achievement),
        })),
        topServices,
        sales: {
          target,
          achievement: roundedAchievement,
          monthAchievement: Math.round(monthAchievement),
          pending,
          progressPercent,
          totalDeals: monthDeals.length,
          activeDeals: monthDeals.length - closedWonDeals,
          closedWonDeals,
          avgDealSize: monthDeals.length > 0 ? Math.round(totalRevenue / monthDeals.length) : 0,
        },
        lms,
        stages,
        recentDeals: recentDealsList
          .sort((a, b) => (b._sortTs || 0) - (a._sortTs || 0))
          .slice(0, 5)
          .map(({ _sortTs, ...rest }) => rest),
      });
    }

    if (role === 'ACCOUNTS') {
      const [allDeals, verifiedPayments, myOpsServices] = await Promise.all([
        prisma.deal.findMany({
          select: { id: true, stage: true, isAccountsVerified: true, accountsVerifiedAt: true, accountsVerifiedById: true },
        }),
        prisma.payment.findMany({
          where: { status: 'VERIFIED', trancheNumber: { not: 0 } },
          select: { id: true, amount: true, verifiedAt: true, verifiedById: true },
        }),
        prisma.dealService.findMany({
          where: { assignedOpsUserId: userId },
          select: { id: true, status: true },
        }),
      ]);

      const pendingInitialCount = allDeals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION').length;
      const discrepanciesReturnedCount = allDeals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_REJECTED').length;
      const pendingBalanceCount = await prisma.payment.count({
        where: { status: 'PENDING_VERIFICATION', trancheNumber: { gt: 1 } },
      });

      const verifiedDealsCount = allDeals.filter((d) => d.isAccountsVerified).length;
      const totalVerifiedAmount = verifiedPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const todayVerified = verifiedPayments.filter((p) => toIstDate(p.verifiedAt) === todayIst);
      const monthVerified = verifiedPayments.filter((p) => toIstMonth(p.verifiedAt) === monthIst);

      return res.json({
        role,
        summary: {
          verifiedDealsCount,
          verifiedPaymentsCount: verifiedPayments.length,
          totalVerifiedAmount: Math.round(totalVerifiedAmount),
          pendingInitialCount,
          pendingBalanceCount,
          discrepanciesReturnedCount,
          todayVerifiedCount: todayVerified.length,
          todayVerifiedAmount: Math.round(todayVerified.reduce((s, p) => s + Number(p.amount || 0), 0)),
          monthVerifiedCount: monthVerified.length,
          monthVerifiedAmount: Math.round(monthVerified.reduce((s, p) => s + Number(p.amount || 0), 0)),
        },
        myOps: {
          totalAssigned: myOpsServices.length,
          pending: myOpsServices.filter((s) => s.status === 'PENDING' || s.status === 'ASSIGNED').length,
          inProgress: myOpsServices.filter((s) => !['PENDING', 'ASSIGNED', 'COMPLETED'].includes(s.status)).length,
          completed: myOpsServices.filter((s) => s.status === 'COMPLETED').length,
        },
      });
    }

    if (role === 'LEGAL') {
      const [allDeals, signedDocsCount, opsReturnsCount] = await Promise.all([
        prisma.deal.findMany({
          select: { id: true, stage: true, isLegalVerified: true, legalVerifiedAt: true, legalAgreementUrl: true },
        }),
        prisma.document.count({
          where: {
            OR: [
              { title: { contains: 'signed document', mode: 'insensitive' } },
              { title: { contains: 'signed agreement', mode: 'insensitive' } },
            ],
          },
        }),
        prisma.auditLog.count({ where: { action: 'OPS_RETURNED_TO_LEGAL' } }),
      ]);

      const clearedDeals = allDeals.filter((d) => d.isLegalVerified);
      const pendingScrutinyCount = allDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_VERIFICATION').length;
      const deficienciesReturnedCount = allDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_REJECTED').length;
      const awaitingAgreementCount = clearedDeals.filter((d) => !d.legalAgreementUrl).length;
      const todayClearedCount = clearedDeals.filter((d) => toIstDate(d.legalVerifiedAt) === todayIst).length;
      const monthClearedCount = clearedDeals.filter((d) => toIstMonth(d.legalVerifiedAt) === monthIst).length;

      return res.json({
        role,
        summary: {
          totalScrutinizedCount: clearedDeals.length,
          pendingScrutinyCount,
          awaitingAgreementCount,
          signedAgreementsCount: signedDocsCount,
          deficienciesReturnedCount,
          returnedFromOpsCount: opsReturnsCount,
          todayClearedCount,
          monthClearedCount,
        },
      });
    }

    if (role === 'OPERATIONS' || (role === 'ADMIN' && req.query.view === 'ops')) {
      const isOpsManager =
        role === 'ADMIN' ||
        req.user.email === 'ops@corporatemart.com' ||
        (req.user.fullName || '').toLowerCase().includes('manager');

      if (isOpsManager) {
        const [allServices, returnedToLegalCount] = await Promise.all([
          prisma.dealService.findMany({
            include: {
              assignedOpsUser: { select: { id: true, fullName: true } },
              deal: {
                select: {
                  id: true,
                  dealCode: true,
                  stage: true,
                  client: { select: { companyName: true } },
                },
              },
            },
          }),
          prisma.auditLog.count({ where: { action: 'OPS_RETURNED_TO_LEGAL' } }),
        ]);

        const opsActiveServices = allServices.filter((s) =>
          ['STAGE_06_OPERATIONS_PROCESSING', 'STAGE_07_SERVICE_COMPLETED', 'STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER', 'CLOSED'].includes(s.deal?.stage)
        );

        const unassignedCount = opsActiveServices.filter((s) => !s.assignedOpsUserId && s.status !== 'COMPLETED' && s.status !== 'HOLD').length;
        const completed = opsActiveServices.filter((s) => s.status === 'COMPLETED');
        const hold = opsActiveServices.filter((s) => s.status === 'HOLD');
        const pending = opsActiveServices.filter((s) => s.status === 'PENDING' || s.status === 'ASSIGNED');
        const inProgress = opsActiveServices.filter((s) => !['PENDING', 'ASSIGNED', 'COMPLETED', 'HOLD'].includes(s.status));
        const overdue = opsActiveServices.filter(
          (s) => s.status !== 'COMPLETED' && s.status !== 'HOLD' && s.targetCompletionDate && toIstDate(s.targetCompletionDate) < todayIst
        );
        const dueToday = opsActiveServices.filter(
          (s) => s.status !== 'COMPLETED' && s.status !== 'HOLD' && s.targetCompletionDate && toIstDate(s.targetCompletionDate) === todayIst
        );

        const countableTotal = Math.max(0, opsActiveServices.length - hold.length);
        const completionRate = countableTotal > 0 ? Math.round((completed.length / countableTotal) * 100) : 0;
        const uniqueDealsCount = new Set(opsActiveServices.map((s) => s.deal?.id || s.dealId).filter(Boolean)).size;

        // Real calendar weeks (Sun-Sat) of current IST month throughput
        const [opsY, opsM] = monthIst.split('-').map(Number);
        const opsFirstDow = new Date(Date.UTC(opsY, opsM - 1, 1)).getUTCDay();
        const opsDaysInMonth = new Date(Date.UTC(opsY, opsM, 0)).getUTCDate();
        const opsTotalWeeks = Math.ceil((opsFirstDow + opsDaysInMonth) / 7);
        const toWeekIdx = (d) => {
          const s = toIstDate(d);
          if (!s || s.slice(0, 7) !== monthIst) return -1;
          const day = Number(s.slice(8, 10)) || 1;
          return Math.min(opsTotalWeeks - 1, Math.floor((opsFirstDow + day - 1) / 7));
        };
        const weeklyTrend = Array.from({ length: opsTotalWeeks }, (_, i) => ({
          label: `Week ${i + 1}`,
          assigned: 0,
          completed: 0,
        }));
        opsActiveServices.forEach((s) => {
          const aIdx = toWeekIdx(s.createdAt);
          if (aIdx >= 0) weeklyTrend[aIdx].assigned += 1;
          if (s.status === 'COMPLETED') {
            const cIdx = toWeekIdx(s.completedAt || s.updatedAt);
            if (cIdx >= 0) weeklyTrend[cIdx].completed += 1;
          }
        });

        const specialistMap = {};
        const topServiceMap = {};
        opsActiveServices.forEach((s) => {
          const name = s.assignedOpsUser?.fullName || 'Unassigned';
          if (!specialistMap[name]) {
            specialistMap[name] = { name, total: 0, pending: 0, inProgress: 0, completed: 0, hold: 0, overdue: 0 };
          }
          specialistMap[name].total++;
          if (s.status === 'COMPLETED') specialistMap[name].completed++;
          else if (s.status === 'HOLD') specialistMap[name].hold++;
          else if (s.status === 'PENDING' || s.status === 'ASSIGNED') specialistMap[name].pending++;
          else specialistMap[name].inProgress++;
          if (s.status !== 'COMPLETED' && s.status !== 'HOLD' && s.targetCompletionDate && toIstDate(s.targetCompletionDate) < todayIst) {
            specialistMap[name].overdue++;
          }

          const svcName = (s.serviceName || 'Other Service').trim();
          if (!topServiceMap[svcName]) {
            topServiceMap[svcName] = { name: svcName, total: 0, completed: 0, pending: 0, inProgress: 0, hold: 0 };
          }
          topServiceMap[svcName].total++;
          if (s.status === 'COMPLETED') topServiceMap[svcName].completed++;
          else if (s.status === 'HOLD') topServiceMap[svcName].hold++;
          else if (s.status === 'PENDING' || s.status === 'ASSIGNED') topServiceMap[svcName].pending++;
          else topServiceMap[svcName].inProgress++;
        });

        const specialistBreakdown = Object.values(specialistMap)
          .map((sp) => {
            const countable = Math.max(0, sp.total - sp.hold);
            return {
              ...sp,
              completionRate: countable > 0 ? Math.round((sp.completed / countable) * 100) : 0,
            };
          })
          .sort((a, b) => b.total - a.total);

        const topServices = Object.values(topServiceMap)
          .sort((a, b) => b.total - a.total)
          .slice(0, 6);

        const urgentServices = [
          ...overdue.map((s) => ({ ...s, _priority: 1, _isOverdue: true, _isDueToday: false })),
          ...dueToday.map((s) => ({ ...s, _priority: 2, _isOverdue: false, _isDueToday: true })),
          ...opsActiveServices
            .filter((s) => !s.assignedOpsUserId && s.status !== 'COMPLETED' && s.status !== 'HOLD')
            .map((s) => ({ ...s, _priority: 3, _isOverdue: false, _isDueToday: false })),
        ]
          .filter((s, idx, arr) => arr.findIndex((x) => x.id === s.id) === idx)
          .sort((a, b) => a._priority - b._priority)
          .slice(0, 8)
          .map((s) => ({
            id: s.id,
            dealId: s.deal?.id || s.dealId,
            dealCode: s.deal?.dealCode || '—',
            companyName: s.deal?.client?.companyName || 'Unknown Client',
            serviceName: s.serviceName || 'Service',
            assignedTo: s.assignedOpsUser?.fullName || 'Unassigned',
            status: s.status,
            targetDate: s.targetCompletionDate || null,
            isOverdue: s._isOverdue,
            isDueToday: s._isDueToday,
          }));

        return res.json({
          role,
          isOpsManager: true,
          summary: {
            totalServices: opsActiveServices.length,
            uniqueDealsCount,
            unassignedCount,
            pendingCount: pending.length,
            inProgressCount: inProgress.length,
            completedCount: completed.length,
            holdCount: hold.length,
            countableTotal,
            completionRate,
            overdueCount: overdue.length,
            dueTodayCount: dueToday.length,
            returnedToLegalCount,
            todayCompletedCount: completed.filter((s) => toIstDate(s.completedAt) === todayIst).length,
            monthCompletedCount: completed.filter((s) => toIstMonth(s.completedAt) === monthIst).length,
          },
          weeklyTrend,
          statusBreakdown: {
            completed: completed.length,
            inProgress: inProgress.length,
            pending: pending.length,
            hold: hold.length,
            overdue: overdue.length,
            unassigned: unassignedCount,
          },
          specialistBreakdown,
          topServices,
          urgentServices,
        });
      }

      const isKinjalUser =
        (req.user.email || '').toLowerCase().trim() === 'kinjal.pandya@corporatemart.com' ||
        (req.user.fullName || '').toLowerCase().includes('kinjal');

      const [myServices, kinjalHandovers] = await Promise.all([
        prisma.dealService.findMany({
          where: { assignedOpsUserId: userId },
          include: {
            deal: { select: { dealCode: true, stage: true, client: { select: { companyName: true } } } },
          },
          orderBy: { updatedAt: 'desc' },
        }),
        isKinjalUser
          ? prisma.dealService.findMany({
              where: {
                notes: { contains: 'pitch deck is sent to client', mode: 'insensitive' },
                NOT: { assignedOpsUserId: userId },
              },
              include: {
                deal: { select: { dealCode: true, stage: true, client: { select: { companyName: true } } } },
              },
              orderBy: { updatedAt: 'desc' },
            })
          : Promise.resolve([]),
      ]);

      const completed = [...myServices.filter((s) => s.status === 'COMPLETED'), ...kinjalHandovers];
      const hold = myServices.filter((s) => s.status === 'HOLD');
      const pending = myServices.filter((s) => s.status === 'PENDING' || s.status === 'ASSIGNED');
      const inProgress = myServices.filter((s) => !['PENDING', 'ASSIGNED', 'HOLD', 'COMPLETED'].includes(s.status));
      const overdue = myServices.filter(
        (s) => s.status !== 'COMPLETED' && s.status !== 'HOLD' && s.targetCompletionDate && toIstDate(s.targetCompletionDate) < todayIst
      );
      const dueToday = myServices.filter(
        (s) => s.status !== 'COMPLETED' && s.status !== 'HOLD' && s.targetCompletionDate && toIstDate(s.targetCompletionDate) === todayIst
      );
      const totalAssignedCount = myServices.length + kinjalHandovers.length;
      const countableTotalCount = Math.max(0, totalAssignedCount - hold.length);

      return res.json({
        role,
        isOpsManager: false,
        summary: {
          totalAssigned: totalAssignedCount,
          pendingCount: pending.length,
          inProgressCount: inProgress.length,
          holdCount: hold.length,
          completedCount: completed.length,
          completionRate: countableTotalCount > 0 ? Math.round((completed.length / countableTotalCount) * 100) : 0,
          overdueCount: overdue.length,
          dueTodayCount: dueToday.length,
          todayCompletedCount: completed.filter((s) => toIstDate(s.completedAt) === todayIst).length,
          monthCompletedCount: completed.filter((s) => toIstMonth(s.completedAt) === monthIst).length,
        },
        recentCompleted: completed.slice(0, 5).map((s) => ({
          id: s.id,
          serviceName: s.serviceName,
          dealCode: s.deal?.dealCode || 'N/A',
          companyName: s.deal?.client?.companyName || 'N/A',
          completedAt: s.completedAt,
        })),
      });
    }

    if (role === 'RM') {
      const [rmDeals, legalForwardedDeals, legalPendingDeals] = await Promise.all([
        prisma.deal.findMany({
          where: { stage: { in: ['STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER', 'CLOSED'] } },
          select: {
            id: true,
            dealCode: true,
            stage: true,
            totalAmount: true,
            serviceCompletedAt: true,
            updatedAt: true,
            client: { select: { companyName: true } },
            bdm: { select: { fullName: true } },
            services: { select: { serviceName: true, status: true } },
          },
          orderBy: { updatedAt: 'desc' },
        }),
        prisma.deal.findMany({
          where: { isLegalVerified: true },
          select: { id: true, legalAgreementUrl: true },
        }),
        prisma.deal.findMany({
          where: { stage: 'STAGE_05_LEGAL_VERIFICATION' },
          select: {
            id: true,
            dealCode: true,
            totalAmount: true,
            client: { select: { companyName: true } },
            bdm: { select: { fullName: true } },
            assignedLegalUser: { select: { fullName: true } },
            payments: {
              where: { trancheNumber: 0 },
              select: { id: true, amount: true, trancheNumber: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      const pendingHandover = rmDeals.filter((d) => d.stage !== 'CLOSED');
      const closedDeals = rmDeals.filter((d) => d.stage === 'CLOSED');
      const totalClosedValue = closedDeals.reduce((s, d) => s + Number(d.totalAmount || 0), 0);

      const legalWithAgreement = legalForwardedDeals.filter((d) => Boolean(d.legalAgreementUrl)).length;
      const legalWithoutAgreement = legalForwardedDeals.length - legalWithAgreement;
      const legalAgreePct =
        legalForwardedDeals.length > 0
          ? Math.round((legalWithAgreement / legalForwardedDeals.length) * 100)
          : 0;

      return res.json({
        role,
        summary: {
          pendingHandoverCount: pendingHandover.length,
          closedDealsCount: closedDeals.length,
          handoverRate: rmDeals.length > 0 ? Math.round((closedDeals.length / rmDeals.length) * 100) : 0,
          totalClosedValue: Math.round(totalClosedValue),
          todayClosedCount: closedDeals.filter((d) => toIstDate(d.serviceCompletedAt || d.updatedAt) === todayIst).length,
          monthClosedCount: closedDeals.filter((d) => toIstMonth(d.serviceCompletedAt || d.updatedAt) === monthIst).length,
        },
        pendingDeals: pendingHandover.slice(0, 25),
        completedDeals: closedDeals.slice(0, 25),
        legalScrutiny: {
          pendingCount: legalPendingDeals.length,
          forwardedCount: legalForwardedDeals.length,
          withAgreementCount: legalWithAgreement,
          withoutAgreementCount: legalWithoutAgreement,
          agreementPct: legalAgreePct,
          pendingDeals: legalPendingDeals,
        },
      });
    }

    return res.json({ role });
  } catch (error) {
    console.error('Sector metrics error:', error);
    return res.status(500).json({ error: error.message || 'Failed to load sector metrics.' });
  }
});

/**
 * GET /api/dashboard/deleted-records
 * Admin-only: List archived deleted deals and leads with full snapshot metadata
 */
router.get('/deleted-records', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    const { type = 'ALL', search = '' } = req.query;
    const result = await listDeletedRecords({ type, search });
    return res.json(result);
  } catch (error) {
    console.error('Deleted records fetch error:', error);
    return res.status(500).json({ error: error.message || 'Failed to load deleted records.' });
  }
});

// -----------------------------------------------------------------------------
// Receiving Accounts Active / Inactive Management
// -----------------------------------------------------------------------------
const DEFAULT_RECEIVING_ACCOUNTS = [
  { name: 'Corporatemart private limited', isGst: true, isActive: true, sortOrder: 1 },
  { name: 'CM Services', isGst: false, isActive: true, sortOrder: 2 },
  { name: 'Tendermart private limited', isGst: false, isActive: true, sortOrder: 3 },
  { name: 'Corporatemart Advisory Private Limited', isGst: false, isActive: true, sortOrder: 4 },
];

let receivingAccountsReady = false;
async function ensureReceivingAccountsTable() {
  if (receivingAccountsReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "receiving_accounts" (
      "name" TEXT PRIMARY KEY,
      "isGst" BOOLEAN NOT NULL DEFAULT true,
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  for (const acc of DEFAULT_RECEIVING_ACCOUNTS) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "receiving_accounts" ("name", "isGst", "isActive", "sortOrder")
       VALUES ($1, $2, $3, $4)
       ON CONFLICT ("name") DO NOTHING`,
      acc.name,
      acc.isGst,
      acc.isActive,
      acc.sortOrder
    );
  }
  receivingAccountsReady = true;
}

/**
 * GET /api/dashboard/receiving-accounts
 * Authenticated: list all 3 receiving accounts with active/inactive flags
 */
router.get('/receiving-accounts', authenticateToken, async (req, res) => {
  try {
    await ensureReceivingAccountsTable();
    const accounts = await prisma.$queryRawUnsafe(
      `SELECT "name", "isGst", "isActive", "sortOrder" FROM "receiving_accounts" ORDER BY "sortOrder" ASC, "name" ASC`
    );
    return res.json({ accounts });
  } catch (error) {
    console.error('Receiving accounts fetch error:', error);
    return res.status(500).json({ error: 'Failed to load receiving accounts.' });
  }
});

/**
 * PATCH /api/dashboard/receiving-accounts
 * Admin-only: toggle active/inactive status of a receiving account
 */
router.patch('/receiving-accounts', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    await ensureReceivingAccountsTable();
    const name = String(req.body?.name || '').trim();
    const isActive = Boolean(req.body?.isActive);
    if (!name) {
      return res.status(400).json({ error: 'Account name is required.' });
    }

    const current = await prisma.$queryRawUnsafe(
      `SELECT "name", "isGst", "isActive", "sortOrder" FROM "receiving_accounts" ORDER BY "sortOrder" ASC`
    );
    const target = current.find((a) => a.name.toLowerCase() === name.toLowerCase());
    if (!target) {
      return res.status(404).json({ error: 'Receiving account not found.' });
    }

    if (!isActive) {
      const otherActiveCount = current.filter(
        (a) => a.name !== target.name && a.isActive
      ).length;
      if (otherActiveCount === 0) {
        return res.status(400).json({
          error: 'At least one receiving account must remain active.',
        });
      }
    }

    await prisma.$executeRawUnsafe(
      `UPDATE "receiving_accounts" SET "isActive" = $1, "updatedAt" = NOW() WHERE "name" = $2`,
      isActive,
      target.name
    );

    const updated = await prisma.$queryRawUnsafe(
      `SELECT "name", "isGst", "isActive", "sortOrder" FROM "receiving_accounts" ORDER BY "sortOrder" ASC, "name" ASC`
    );
    return res.json({
      message: `${target.name} marked as ${isActive ? 'Active' : 'Inactive'}.`,
      accounts: updated,
    });
  } catch (error) {
    console.error('Receiving accounts toggle error:', error);
    return res.status(500).json({ error: 'Failed to update receiving account status.' });
  }
});

module.exports = router;
