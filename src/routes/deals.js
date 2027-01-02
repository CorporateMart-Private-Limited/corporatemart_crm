const express = require('express');
const router = express.Router();
const multer = require('multer');
const prisma = require('../lib/prisma');
const { uploadFile, deleteFile, downloadFile } = require('../lib/storage');
const { parseCoiPdf } = require('../lib/coiParser');
const { archiveDeletedRecord } = require('../lib/deletedRecords');
const { authenticateToken, requireRoles } = require('../middleware/auth');
const { notifyCustomerStageChange, buildStageEmailHtml } = require('../lib/emailService');
const { sendEmail } = require('../lib/mailer');
const { generateAndSendInvoiceForPayment, previewInvoiceForPayment } = require('../lib/invoiceGenerator');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

/**
 * Generate human-friendly Deal Code: CM-2026-0001 (Collision-safe)
 */
async function generateDealCode() {
  const currentYear = new Date().getFullYear();
  const prefix = `CM-${currentYear}-`;

  // Find the highest existing deal sequence for the current year
  const latestDeal = await prisma.deal.findFirst({
    where: { dealCode: { startsWith: prefix } },
    orderBy: { dealCode: 'desc' },
    select: { dealCode: true },
  });

  let nextSeq = 1;
  if (latestDeal && latestDeal.dealCode) {
    const parts = latestDeal.dealCode.split('-');
    const lastNum = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(lastNum)) {
      nextSeq = lastNum + 1;
    }
  }

  // Ensure collision safety in case of concurrent creations or deleted records
  while (true) {
    const candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;
    const exists = await prisma.deal.findUnique({
      where: { dealCode: candidate },
      select: { id: true },
    });
    if (!exists) {
      return candidate;
    }
    nextSeq++;
  }
}

/**
 * Helper to record audit log entry
 */

function resolveDisbursementPercentage(hasDisbursement, disbursementPercentage) {
  if (hasDisbursement === false || hasDisbursement === 'NO') {
    return null;
  }
  if (disbursementPercentage === undefined || disbursementPercentage === null) {
    return null;
  }
  const str = String(disbursementPercentage).trim();
  return str ? str : null;
}

/**
 * Helper to resolve operations user ID (supports UUID, email, or mock ID with auto-provisioning)
 */
async function resolveOpsUserId(input) {
  if (!input || input === '' || input === 'null' || input === 'UNASSIGNED') {
    return null;
  }

  const mockMap = {
    'mock-ronak-donga': { email: 'ronak.donga@corporatemart.com', name: 'RONAK DONGA', phone: '7041728693', passwordHash: 'Ronak@8693' },
    'mock-pruthvi-thakor': { email: 'pruthvi.thakor@corporatemart.com', name: 'PRUTHVI THAKOR', phone: '7041867095', passwordHash: 'Pruthvi@7095' },
    'mock-kinjal-pandya': { email: 'kinjal.pandya@corporatemart.com', name: 'Kinjal Pandya', phone: '7041583548', passwordHash: 'Kinjal@3548' },
    'mock-shugufi-khan': { email: 'shugufi.khan@corporatemart.com', name: 'Shugufi Khan', phone: '9315511684', passwordHash: 'Shugufi@1684' },
    'mock-mohammad-adil': { email: 'mohammad.adil@corporatemart.com', name: 'Mohammad Adil', phone: '8595944362', passwordHash: 'Adil@4362' },
    'mock-yash-dubey': { email: 'yash.dubey@corporatemart.com', name: 'Yash Dubey', phone: '9516449229', passwordHash: 'Yash@9229' },
    'mock-karmrajsinh-vaghela': { email: 'karmrajsinh.vaghela@corporatemart.com', name: 'Karmrajsinh Vaghela', phone: '9662659793', passwordHash: 'Karmraj@9793' },
    'mock-kuldeep': { email: 'kuldeep@internal.corporatemart.com', name: 'Kuldeep', phone: null, passwordHash: 'DISABLED_NO_LOGIN', isActive: false },
    'mock-rahul': { email: 'rahul@internal.corporatemart.com', name: 'Rahul', phone: null, passwordHash: 'DISABLED_NO_LOGIN', isActive: false },
    'mock-nirav': { email: 'nirav@internal.corporatemart.com', name: 'Nirav', phone: null, passwordHash: 'DISABLED_NO_LOGIN', isActive: false },
    'mock-sourav': { email: 'sourav@internal.corporatemart.com', name: 'Sourav', phone: null, passwordHash: 'DISABLED_NO_LOGIN', isActive: false },
    'mock-shivram': { email: 'shivram@internal.corporatemart.com', name: 'Shivram', phone: null, passwordHash: 'DISABLED_NO_LOGIN', isActive: false },
  };

  if (mockMap[input]) {
    const spec = mockMap[input];
    let user = await prisma.user.findUnique({ where: { email: spec.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: spec.email,
          fullName: spec.name,
          role: 'OPERATIONS',
          passwordHash: spec.passwordHash,
          phone: spec.phone || null,
          isActive: spec.isActive !== undefined ? spec.isActive : true,
        },
      });
    }
    return user.id;
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input);
  if (isUuid) {
    const user = await prisma.user.findUnique({
      where: { id: input },
      select: { id: true },
    });
    return user ? user.id : null;
  }

  if (typeof input === 'string' && input.includes('@')) {
    const user = await prisma.user.findUnique({
      where: { email: input },
      select: { id: true },
    });
    return user ? user.id : null;
  }

  if (typeof input === 'string' && input.length >= 3) {
    const userByName = await prisma.user.findFirst({
      where: {
        fullName: { contains: input, mode: 'insensitive' },
        role: 'OPERATIONS',
      },
      select: { id: true },
    });
    if (userByName) return userByName.id;
  }

  return null;
}

async function recordAuditLog({ dealId, userId, action, fromStage, toStage, remarks, skipNotification = false }) {
  try {
    await prisma.auditLog.create({
      data: {
        dealId,
        userId,
        action,
        fromStage,
        toStage,
        remarks,
      },
    });

    // Automated Customer Email Notifications for each stage start & completion
    // Note: 'LEGAL_APPROVED' and Operations deliverable completion emails are dispatched explicitly with official document attachments
    const NOTIFIABLE_ACTIONS = [
      'DEAL_CREATED',
      'ACCOUNTS_APPROVED',
      'ACCOUNTS_REJECTED',
      'RESUBMIT_TO_ACCOUNTS',
      'LEGAL_REJECTED',
      'FINAL_DOCS_DELIVERED',
      'WORKFLOW_CLOSED',
      'BALANCE_PAYMENT_VERIFIED',
    ];

    if (!skipNotification && dealId && NOTIFIABLE_ACTIONS.includes(action)) {
      notifyCustomerStageChange({
        dealId,
        event: action,
        notes: remarks,
      }).catch((e) => console.error('[EmailService] Stage notification error:', e));
    }
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

// -----------------------------------------------------------------------------
// Helpers: Deliverable check & automatic stage sync on service completion
// -----------------------------------------------------------------------------
function isDscOnlyService(serviceName) {
  const normalized = String(serviceName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return (
    normalized === 'dsc' ||
    normalized === 'dsc registration' ||
    normalized === 'digital signature certificate' ||
    normalized === 'digital signature certificate (dsc)'
  );
}

function hasDeliverableDocument(documents = []) {
  return (documents || []).some(
    (d) =>
      d.documentType === 'FINAL_DELIVERABLE_CERTIFICATE' ||
      d.documentType === 'DELIVERABLE_CERTIFICATE' ||
      (d.title && d.title.toLowerCase().includes('deliverable')) ||
      (d.title && d.title.toLowerCase().includes('certificate'))
  );
}

async function syncCompletedDealStage(deal, userId = null) {
  if (!deal || deal.stage !== 'STAGE_06_OPERATIONS_PROCESSING') return deal;
  if (!deal.services || deal.services.length === 0) return deal;

  const allServicesCompleted = deal.services.every((s) => s.status === 'COMPLETED');
  const allDscOnly = deal.services.every((s) => isDscOnlyService(s.serviceName));
  if (!allServicesCompleted || (!allDscOnly && !hasDeliverableDocument(deal.documents))) return deal;

  const hasPendingBalance = parseFloat(deal.pendingAmount || 0) > 0;
  const targetStage = hasPendingBalance ? 'STAGE_07_SERVICE_COMPLETED' : 'STAGE_08_FINAL_DOCS_DELIVERED';
  const updateFields = {
    stage: targetStage,
    serviceCompletedAt: deal.serviceCompletedAt || new Date(),
  };
  if (!hasPendingBalance) {
    updateFields.finalDocsDeliveredAt = deal.finalDocsDeliveredAt || new Date();
    updateFields.finalDeliveryProof =
      deal.finalDeliveryProof || 'Deliverables submitted and dispatched upon service completion.';
  }

  const updated = await prisma.deal.update({
    where: { id: deal.id },
    data: updateFields,
  });

  deal.stage = updated.stage;
  deal.serviceCompletedAt = updated.serviceCompletedAt;
  deal.finalDocsDeliveredAt = updated.finalDocsDeliveredAt;
  deal.finalDeliveryProof = updated.finalDeliveryProof;

  if (userId) {
    await recordAuditLog({
      dealId: deal.id,
      userId,
      action: targetStage === 'STAGE_08_FINAL_DOCS_DELIVERED' ? 'FINAL_DOCS_DELIVERED' : 'SERVICE_COMPLETED',
      fromStage: 'STAGE_06_OPERATIONS_PROCESSING',
      toStage: targetStage,
      remarks:
        targetStage === 'STAGE_08_FINAL_DOCS_DELIVERED'
          ? 'All services completed and deliverable certificate submitted. Deal automatically marked Completed & Delivered.'
          : 'All services completed and deliverable certificate submitted. Pending balance clearance before final delivery.',
      skipNotification: true,
    });
  }

  return deal;
}

// -----------------------------------------------------------------------------
// GET /api/deals - List deals with filtering by role and stage
// -----------------------------------------------------------------------------

function formatDealDocuments(deal) {
  if (!deal || !deal.documents) return;
  const verifiedPayments = (deal.payments || []).filter((p) => p.status === 'VERIFIED');
  const allPaymentsVerified = (deal.payments || []).length > 0 && (deal.payments || []).every((p) => p.status === 'VERIFIED');
  const paymentProofDocs = deal.documents.filter((d) => d.documentType === 'PAYMENT_PROOF');

  deal.documents = deal.documents.map((doc) => {
    if (doc.documentType === 'PAYMENT_PROOF' && !doc.isVerified) {
      const docIndex = paymentProofDocs.findIndex((d) => d.id === doc.id);
      const isMatched =
        allPaymentsVerified ||
        (docIndex !== -1 && docIndex < verifiedPayments.length) ||
        verifiedPayments.some((p) => {
          if (p.paymentProofUrl && p.paymentProofUrl === doc.fileUrl) return true;
          if (p.transactionReference && doc.title && doc.title.toLowerCase().includes(p.transactionReference.toLowerCase())) return true;
          if (!doc.title) return false;
          const tLower = doc.title.toLowerCase();
          const trNum = String(p.trancheNumber || '');
          if (trNum && (
            tLower.includes('tranche #' + trNum) ||
            tLower.includes('tranche ' + trNum) ||
            tLower.includes('tranche-' + trNum) ||
            tLower.includes('tranche_' + trNum) ||
            tLower.includes('tranche' + trNum) ||
            tLower.includes('#' + trNum) ||
            (p.trancheNumber === 1 && !tLower.includes('tranche'))
          )) {
            return true;
          }
          return false;
        });

      if (isMatched) {
        // Asynchronously persist verification flag in database
        prisma.document.update({
          where: { id: doc.id },
          data: { isVerified: true, verifiedByRole: 'ACCOUNTS' },
        }).catch(() => {});
        return { ...doc, isVerified: true, verifiedByRole: 'ACCOUNTS' };
      }
    }
    return doc;
  });
}

// -----------------------------------------------------------------------------
// GET /api/deals/services-catalog - Live funding schemes from external Schemes API
// -----------------------------------------------------------------------------
const SCHEMES_API_URL =
  process.env.SCHEMES_API_URL ||
  'https://corporate-mart.com/api/v1/schemes/names?api_key=cm_schemes_9bd05b406066e2c6d2c3413bea781cefb2fa4e67';
const SCHEMES_CACHE_TTL_MS = 2 * 60 * 1000;
let schemesCache = { data: null, expiresAt: 0 };

const EXTRA_FUNDING_SCHEMES = ['ATOM FUND', 'VIKSIT GUJRAT'];

function extractSchemeNames(payload) {
  let rawList = [];
  if (Array.isArray(payload)) rawList = payload;
  else if (payload && Array.isArray(payload.data)) rawList = payload.data;
  else if (payload && Array.isArray(payload.schemes)) rawList = payload.schemes;
  else if (payload && Array.isArray(payload.names)) rawList = payload.names;
  else if (payload && Array.isArray(payload.results)) rawList = payload.results;

  const seen = new Set();
  const names = [];
  for (const item of [...rawList, ...EXTRA_FUNDING_SCHEMES]) {
    const rawName =
      typeof item === 'string'
        ? item
        : item?.name || item?.title || item?.schemeName || item?.scheme_name || '';
    const trimmed = String(rawName || '').trim();
    if (trimmed && !seen.has(trimmed.toLowerCase())) {
      seen.add(trimmed.toLowerCase());
      names.push(trimmed);
    }
  }
  return names;
}

router.get('/services-catalog', authenticateToken, async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const now = Date.now();
    if (!forceRefresh && schemesCache.data && schemesCache.expiresAt > now) {
      return res.json({ schemes: schemesCache.data, source: 'cache' });
    }

    const response = await fetch(SCHEMES_API_URL, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Schemes API returned HTTP ${response.status}`);
    }
    const json = await response.json();
    const schemes = extractSchemeNames(json);
    schemesCache = { data: schemes, expiresAt: now + SCHEMES_CACHE_TTL_MS };
    return res.json({ schemes, source: 'live' });
  } catch (err) {
    console.warn('[Deals] Schemes catalog fetch fallback:', err.message);
    return res.json({
      schemes: schemesCache.data || [],
      source: 'fallback',
      warning: err.message,
    });
  }
});

const isDualOpsBdmUser = (user) => {
  const email = (user?.email || '').toLowerCase().trim();
  const name = (user?.fullName || '').toLowerCase().trim();
  return email === 'm.mahalakshmi@corporatemart.com' || name === 'm mahalakshmi';
};

/**
 * Lightweight polling endpoint for role push notifications (returns minimal alert items only).
 */
const queueAlertsCache = new Map();
const QUEUE_ALERTS_CACHE_TTL_MS = 15000;
const dealsCache = new Map();
const DEALS_CACHE_TTL_MS = 15000;

router.use((req, res, next) => {
  if (req.method !== 'GET') {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        dealsCache.clear();
        queueAlertsCache.clear();
      }
    });
  }
  next();
});

router.get('/queue-alerts', authenticateToken, async (req, res) => {
  try {
    const role = req.user.role;
    const cacheKey = `${req.user.id}:${role}`;
    const cached = queueAlertsCache.get(cacheKey);
    if (!req.query.refresh && cached && Date.now() - cached.timestamp < QUEUE_ALERTS_CACHE_TTL_MS) {
      return res.json(cached.data);
    }
    const items = [];

    if (role === 'ACCOUNTS') {
      const [accDeals, opsDeals] = await Promise.all([
        prisma.deal.findMany({
          where: {
            OR: [
              { stage: 'STAGE_04_ACCOUNTS_VERIFICATION' },
              { payments: { some: { status: 'PENDING_VERIFICATION', trancheNumber: { gt: 1 } } } },
            ],
          },
          select: {
            id: true,
            dealCode: true,
            stage: true,
            amountReceived: true,
            client: { select: { companyName: true } },
            payments: {
              where: { status: 'PENDING_VERIFICATION', trancheNumber: { gt: 1 } },
              select: { id: true, trancheNumber: true, amount: true },
            },
          },
        }),
        prisma.deal.findMany({
          where: {
            stage: { in: ['STAGE_06_OPERATIONS_PROCESSING', 'STAGE_07_SERVICE_COMPLETED'] },
            services: { some: { assignedOpsUserId: req.user.id, status: { not: 'COMPLETED' } } },
          },
          select: {
            id: true,
            dealCode: true,
            client: { select: { companyName: true } },
            services: {
              where: { assignedOpsUserId: req.user.id, status: { not: 'COMPLETED' } },
              select: { id: true, serviceName: true },
            },
          },
        }),
      ]);

      accDeals.forEach((d) => {
        if (d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION') {
          items.push({
            key: `acc-deal:${d.id}`,
            title: 'New Deal for Accounts Verification',
            body: `${d.dealCode} — ${d.client?.companyName || 'Client'} (₹${Number(d.amountReceived || 0).toLocaleString('en-IN')})`,
          });
        }
        (d.payments || []).forEach((p) => {
          items.push({
            key: `acc-pay:${p.id}`,
            title: 'Balance Payment Awaiting Verification',
            body: `${d.dealCode} — Tranche #${p.trancheNumber} (₹${Number(p.amount || 0).toLocaleString('en-IN')})`,
          });
        });
      });

      opsDeals.forEach((d) => {
        (d.services || []).forEach((s) => {
          items.push({
            key: `ops-svc:${s.id}`,
            title: 'New Service Assigned to You',
            body: `${d.dealCode} — ${s.serviceName} (${d.client?.companyName || 'Client'})`,
          });
        });
      });
    } else if (role === 'LEGAL') {
      const legalDeals = await prisma.deal.findMany({
        where: { stage: 'STAGE_05_LEGAL_VERIFICATION' },
        select: {
          id: true,
          dealCode: true,
          client: { select: { companyName: true } },
        },
      });
      legalDeals.forEach((d) => {
        items.push({
          key: `legal-deal:${d.id}`,
          title: 'New Deal for Legal Scrutiny',
          body: `${d.dealCode} — ${d.client?.companyName || 'Client'}`,
        });
      });
    } else if (role === 'OPERATIONS') {
      const isManager =
        (req.user.email || '').toLowerCase().trim() === 'ops@corporatemart.com' ||
        (req.user.fullName || '').toLowerCase().trim() === 'operation manager';

      const opsDeals = await prisma.deal.findMany({
        where: isManager
          ? { stage: 'STAGE_06_OPERATIONS_PROCESSING' }
          : {
              stage: { in: ['STAGE_06_OPERATIONS_PROCESSING', 'STAGE_07_SERVICE_COMPLETED', 'STAGE_08_FINAL_DOCS_DELIVERED'] },
              services: { some: { assignedOpsUserId: req.user.id, status: { not: 'COMPLETED' } } },
            },
        select: {
          id: true,
          dealCode: true,
          stage: true,
          client: { select: { companyName: true } },
          services: {
            select: { id: true, serviceName: true, assignedOpsUserId: true, status: true },
          },
        },
      });

      opsDeals.forEach((d) => {
        if (isManager && d.stage === 'STAGE_06_OPERATIONS_PROCESSING') {
          const hasUnassigned = (d.services || []).some((s) => !s.assignedOpsUserId && s.status !== 'COMPLETED');
          if (hasUnassigned) {
            items.push({
              key: `ops-deal:${d.id}`,
              title: 'New Deal in Operations Allocation',
              body: `${d.dealCode} — ${d.client?.companyName || 'Client'}`,
            });
          }
        }
        (d.services || []).forEach((s) => {
          if (s.assignedOpsUserId === req.user.id && s.status !== 'COMPLETED') {
            items.push({
              key: `ops-svc:${s.id}`,
              title: 'New Service Assigned to You',
              body: `${d.dealCode} — ${s.serviceName} (${d.client?.companyName || 'Client'})`,
            });
          }
        });
      });
    }

    const payload = { items };
    queueAlertsCache.set(cacheKey, { timestamp: Date.now(), data: payload });
    return res.json(payload);
  } catch (error) {
    console.error('Queue alerts error:', error);
    return res.status(500).json({ error: 'Failed to load queue alerts.' });
  }
});

/**
 * GET /api/deals/clients/search?q=...
 * Search existing clients by company name, contact name, email, phone, or PAN
 * and return their profile + directors + reusable KYC documents.
 */
router.get('/clients/search', authenticateToken, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.json({ clients: [] });
    }

    const clients = await prisma.client.findMany({
      where: {
        OR: [
          { companyName: { contains: q, mode: 'insensitive' } },
          { clientName: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q, mode: 'insensitive' } },
          { panNumber: { contains: q, mode: 'insensitive' } },
          { gstin: { contains: q, mode: 'insensitive' } },
        ],
      },
      include: {
        directors: true,
        deals: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            dealCode: true,
            stage: true,
            isLegalVerified: true,
            createdAt: true,
            documents: {
              where: {
                documentType: {
                  notIn: ['PAYMENT_PROOF', 'LEGAL_AGREEMENT', 'FINAL_DELIVERABLE_CERTIFICATE'],
                },
              },
              select: {
                id: true,
                title: true,
                documentType: true,
                fileName: true,
                fileUrl: true,
                fileSize: true,
                mimeType: true,
                isVerified: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 25,
    });

    const seenKeys = new Set();
    const results = [];

    for (const c of clients) {
      const dedupeKey = (c.email || '').trim().toLowerCase() || (c.panNumber || '').trim().toUpperCase() || c.id;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const seenDocUrls = new Set();
      const kycDocuments = [];
      let hasVerifiedKyc = false;

      for (const d of c.deals || []) {
        if (d.isLegalVerified) hasVerifiedKyc = true;
        for (const doc of d.documents || []) {
          if (doc.isVerified) hasVerifiedKyc = true;
          const docKey = doc.fileUrl || `${doc.documentType}:${doc.title}`;
          if (seenDocUrls.has(docKey)) continue;
          seenDocUrls.add(docKey);
          kycDocuments.push({
            id: doc.id,
            title: doc.title,
            documentType: doc.documentType,
            fileName: doc.fileName,
            fileSize: doc.fileSize,
            isVerified: Boolean(doc.isVerified || d.isLegalVerified),
            sourceDealCode: d.dealCode,
            createdAt: doc.createdAt,
          });
        }
      }

      results.push({
        id: c.id,
        companyName: c.companyName,
        clientName: c.clientName,
        email: c.email,
        phone: c.phone,
        gstStatus: c.gstStatus,
        gstin: c.gstin,
        panNumber: c.panNumber,
        billingAddress: c.billingAddress,
        city: c.city,
        state: c.state,
        pincode: c.pincode,
        consultantName: c.consultantName,
        industry: c.industry,
        sector: c.sector,
        directors: (c.directors || []).map((dir) => ({
          name: dir.name || '',
          din: dir.din || '',
          pan: dir.pan || '',
          email: dir.email || '',
          phone: dir.phone || '',
        })),
        previousDealsCount: (c.deals || []).length,
        hasVerifiedKyc,
        kycDocuments,
      });

      if (results.length >= 12) break;
    }

    return res.json({ clients: results });
  } catch (error) {
    console.error('[Deals] Client search error:', error);
    return res.status(500).json({ error: 'Failed to search existing clients.' });
  }
});

router.get('/', authenticateToken, async (req, res) => {
  try {
    const { stage, roleFilter, search, queueTab, createdDate, minAgeDays } = req.query;
    const cacheKey = `${req.user.id}:${req.user.role}:${req.originalUrl}`;
    const cached = dealsCache.get(cacheKey);
    if (!req.query.refresh && cached && Date.now() - cached.timestamp < DEALS_CACHE_TTL_MS) {
      return res.json(cached.data);
    }
    const conditions = [];

    if (stage) {
      conditions.push({ stage });
    }

    // Role-specific queues & RBAC
    if ((req.user.role === 'BDM' && !(roleFilter === 'OPERATIONS' && isDualOpsBdmUser(req.user))) || roleFilter === 'BDM') {
      conditions.push({
        OR: [
          { bdmId: req.user.id },
          { coBdms: { some: { id: req.user.id } } },
          { payments: { some: { coBdmId: req.user.id } } },
        ],
      });
    } else if (roleFilter === 'ACCOUNTS') {
      if (queueTab === 'pending') {
        conditions.push({
          OR: [
            { stage: { in: ['STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'] } },
            { payments: { some: { status: 'PENDING_VERIFICATION' } } },
            {
              AND: [
                { isAccountsVerified: false },
                {
                  stage: {
                    in: [
                      'STAGE_05_LEGAL_VERIFICATION',
                      'STAGE_05_LEGAL_REJECTED',
                      'STAGE_06_OPERATIONS_PROCESSING',
                      'STAGE_07_SERVICE_COMPLETED',
                      'STAGE_08_FINAL_DOCS_DELIVERED',
                      'STAGE_09_RM_HANDOVER',
                      'CLOSED',
                    ],
                  },
                },
              ],
            },
          ],
        });
      } else if (queueTab === 'forwarded') {
        conditions.push({
          isAccountsVerified: true,
          stage: { notIn: ['STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'] },
          payments: { none: { status: 'PENDING_VERIFICATION' } },
        });
      } else {
        conditions.push({
          OR: [
            { stage: { in: ['STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'] } },
            { payments: { some: { status: 'PENDING_VERIFICATION' } } },
            { isAccountsVerified: true },
            {
              stage: {
                in: [
                  'STAGE_05_LEGAL_VERIFICATION',
                  'STAGE_05_LEGAL_REJECTED',
                  'STAGE_06_OPERATIONS_PROCESSING',
                  'STAGE_07_SERVICE_COMPLETED',
                  'STAGE_08_FINAL_DOCS_DELIVERED',
                  'STAGE_09_RM_HANDOVER',
                  'CLOSED',
                ],
              },
            },
          ],
        });
      }
    } else if (roleFilter === 'LEGAL') {
      if (queueTab === 'pending') {
        conditions.push({
          stage: { in: ['STAGE_05_LEGAL_VERIFICATION', 'STAGE_05_LEGAL_REJECTED'] },
        });
      } else if (queueTab === 'forwarded') {
        conditions.push({
          stage: {
            in: [
              'STAGE_06_OPERATIONS_PROCESSING',
              'STAGE_07_SERVICE_COMPLETED',
              'STAGE_08_FINAL_DOCS_DELIVERED',
              'STAGE_09_RM_HANDOVER',
              'CLOSED',
            ],
          },
        });
      } else if (queueTab === 'signed') {
        conditions.push({
          stage: {
            in: [
              'STAGE_05_LEGAL_VERIFICATION',
              'STAGE_05_LEGAL_REJECTED',
              'STAGE_06_OPERATIONS_PROCESSING',
              'STAGE_07_SERVICE_COMPLETED',
              'STAGE_08_FINAL_DOCS_DELIVERED',
              'STAGE_09_RM_HANDOVER',
              'CLOSED',
            ],
          },
          documents: {
            some: {
              OR: [
                { title: { contains: 'signed document', mode: 'insensitive' } },
                { title: { contains: 'signed agreement', mode: 'insensitive' } },
              ],
            },
          },
        });
      } else {
        conditions.push({
          stage: {
            in: [
              'STAGE_05_LEGAL_VERIFICATION',
              'STAGE_05_LEGAL_REJECTED',
              'STAGE_06_OPERATIONS_PROCESSING',
              'STAGE_07_SERVICE_COMPLETED',
              'STAGE_08_FINAL_DOCS_DELIVERED',
              'STAGE_09_RM_HANDOVER',
              'CLOSED',
            ],
          },
        });
      }
    } else if (roleFilter === 'OPERATIONS') {
      conditions.push({
        stage: {
          in: [
            'STAGE_06_OPERATIONS_PROCESSING',
            'STAGE_07_SERVICE_COMPLETED',
            'STAGE_08_FINAL_DOCS_DELIVERED',
            'STAGE_09_RM_HANDOVER',
            'CLOSED',
          ],
        },
      });
    } else if (roleFilter === 'RM') {
      // RM has full visibility across all deals from BDM form creation through operations to closure
      if (stage) {
        conditions.push({ stage });
      }
    }

    // Search by client company name, contact, dealCode, BDM names
    if (search && search.trim()) {
      conditions.push({
        OR: [
          { dealCode: { contains: search.trim(), mode: 'insensitive' } },
          { client: { companyName: { contains: search.trim(), mode: 'insensitive' } } },
          { client: { clientName: { contains: search.trim(), mode: 'insensitive' } } },
          { client: { email: { contains: search.trim(), mode: 'insensitive' } } },
          { bdm: { fullName: { contains: search.trim(), mode: 'insensitive' } } },
          { coBdms: { some: { fullName: { contains: search.trim(), mode: 'insensitive' } } } },
        ],
      });
    }

    // Filter by exact creation date (YYYY-MM-DD in IST +05:30)
    if (createdDate && /^\d{4}-\d{2}-\d{2}$/.test(String(createdDate).trim())) {
      const cleanDate = String(createdDate).trim();
      const startOfDay = new Date(`${cleanDate}T00:00:00.000+05:30`);
      const endOfDay = new Date(`${cleanDate}T23:59:59.999+05:30`);
      conditions.push({
        createdAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      });
    }

    // Filter by minimum age in days since creation (e.g. 25, 50)
    const parsedMinAgeDays = Number(minAgeDays);
    if (Number.isFinite(parsedMinAgeDays) && parsedMinAgeDays > 0) {
      const cutoffDate = new Date(Date.now() - parsedMinAgeDays * 24 * 60 * 60 * 1000);
      conditions.push({
        createdAt: {
          lte: cutoffDate,
        },
      });
    }

    const where = conditions.length > 0 ? { AND: conditions } : {};

    const isAll = req.query.limit === 'all' || req.query.all === 'true';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const defaultLimit = 10;
    const limit = isAll ? undefined : Math.max(1, parseInt(req.query.limit, 10) || defaultLimit);
    const skip = isAll ? undefined : (page - 1) * limit;

    const [total, deals] = await Promise.all([
      prisma.deal.count({ where }),
      prisma.deal.findMany({
        where,
        take: limit,
        skip,
        include: {
          client: {
            include: { directors: true },
          },
          bdm: {
            select: { id: true, fullName: true, email: true },
          },
          coBdms: {
            select: { id: true, fullName: true, email: true },
          },
          assignedAccountsUser: {
            select: { id: true, fullName: true, email: true },
          },
          assignedLegalUser: {
            select: { id: true, fullName: true, email: true },
          },
          assignedOpsUser: {
            select: { id: true, fullName: true, email: true },
          },
          services: {
            include: {
              assignedOpsUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          payments: true,
          documents: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const totalPages = isAll ? 1 : Math.max(1, Math.ceil(total / (limit || 20)));

    await Promise.all(
      deals
        .filter((d) => d.stage === 'STAGE_06_OPERATIONS_PROCESSING')
        .map((d) => syncCompletedDealStage(d, req.user?.id))
    );

    deals.forEach(formatDealDocuments);

    const payload = {
      deals,
      pagination: {
        page: isAll ? 1 : page,
        limit: isAll ? total : limit,
        total,
        totalPages,
      },
    };
    dealsCache.set(cacheKey, { timestamp: Date.now(), data: payload });
    return res.json(payload);
  } catch (error) {
    console.error('Fetch deals error:', error);
    return res.status(500).json({ error: error.message || 'Failed to retrieve deals.' });
  }
});

// -----------------------------------------------------------------------------
// GET /api/deals/:id - Fetch full deal dossier
// -----------------------------------------------------------------------------
// -----------------------------------------------------------------------------
// GET /api/deals/:id/coi-extract - Extract Company Name, PAN, CIN, Address from COI PDF
// Cached in Postgres (`coi_extractions`) so each PDF is downloaded/parsed only once across all users.
// Pass ?refresh=true to force a re-scan.
// -----------------------------------------------------------------------------
let coiCacheTablePromise = null;
async function ensureCoiCacheTable() {
  if (!coiCacheTablePromise) {
    coiCacheTablePromise = prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "coi_extractions" (
        "documentId" TEXT PRIMARY KEY,
        "dealId" TEXT NOT NULL,
        "fileName" TEXT,
        "extracted" JSONB NOT NULL,
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `).catch((err) => {
      coiCacheTablePromise = null;
      throw err;
    });
  }
  return coiCacheTablePromise;
}

router.get(
  '/:id/coi-extract',
  authenticateToken,
  requireRoles('ACCOUNTS', 'LEGAL', 'ADMIN', 'OPERATIONS'),
  async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      const deal = await prisma.deal.findUnique({
        where: { id: req.params.id },
        include: { documents: true },
      });

      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }

      const coiDoc = (deal.documents || []).find((d) => {
        const title = String(d.title || '').toLowerCase();
        const fileName = String(d.fileName || '').toLowerCase();
        return (
          d.documentType === 'INCORPORATION_FORM' ||
          title.includes('coi') ||
          title.includes('certificate of incorporation') ||
          fileName.includes('coi')
        );
      });

      if (!coiDoc) {
        return res.json({ found: false, isImage: false, extracted: null });
      }

      const mime = String(coiDoc.mimeType || '').toLowerCase();
      const lowerName = String(coiDoc.fileName || '').toLowerCase();
      const isPdf = mime.includes('pdf') || lowerName.endsWith('.pdf');
      if (!isPdf) {
        return res.json({
          found: true,
          isImage: true,
          fileName: coiDoc.fileName,
          extracted: null,
        });
      }

      // Check persistent DB cache first to avoid re-downloading PDF from Supabase Storage
      if (!forceRefresh) {
        try {
          await ensureCoiCacheTable();
          const cachedRows = await prisma.$queryRawUnsafe(
            `SELECT "extracted", "fileName" FROM "coi_extractions" WHERE "documentId" = $1 LIMIT 1`,
            coiDoc.id
          );
          if (cachedRows && cachedRows.length > 0 && cachedRows[0].extracted) {
            return res.json({
              found: true,
              isImage: false,
              cached: true,
              fileName: cachedRows[0].fileName || coiDoc.fileName,
              extracted: cachedRows[0].extracted,
            });
          }
        } catch (cacheErr) {
          console.warn('[COI Cache] Read skipped:', cacheErr.message);
        }
      }

      const buffer = await downloadFile(coiDoc.fileUrl);
      const extracted = await parseCoiPdf(buffer);

      // Save result to DB cache so future views never re-download this PDF
      try {
        await ensureCoiCacheTable();
        await prisma.$executeRawUnsafe(
          `
            INSERT INTO "coi_extractions" ("documentId", "dealId", "fileName", "extracted", "updatedAt")
            VALUES ($1, $2, $3, $4::jsonb, NOW())
            ON CONFLICT ("documentId")
            DO UPDATE SET "fileName" = EXCLUDED."fileName", "extracted" = EXCLUDED."extracted", "updatedAt" = NOW()
          `,
          coiDoc.id,
          deal.id,
          coiDoc.fileName || null,
          JSON.stringify(extracted)
        );
      } catch (cacheErr) {
        console.warn('[COI Cache] Write skipped:', cacheErr.message);
      }

      return res.json({
        found: true,
        isImage: false,
        cached: false,
        fileName: coiDoc.fileName,
        extracted,
      });
    } catch (error) {
      console.error('COI extract error:', error);
      return res.status(500).json({ error: `Failed to read COI PDF: ${error.message}` });
    }
  }
);

router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: {
        client: {
          include: { directors: true },
        },
        bdm: {
          select: { id: true, fullName: true, email: true, phone: true },
        },
        coBdms: {
          select: { id: true, fullName: true, email: true, phone: true },
        },
        assignedAccountsUser: {
          select: { id: true, fullName: true, email: true },
        },
        assignedLegalUser: {
          select: { id: true, fullName: true, email: true },
        },
        assignedOpsUser: {
          select: { id: true, fullName: true, email: true },
        },
        accountsVerifiedBy: {
          select: { id: true, fullName: true, email: true },
        },
        legalVerifiedBy: {
          select: { id: true, fullName: true, email: true },
        },
        services: {
          include: {
            assignedOpsUser: {
              select: { id: true, fullName: true, email: true },
            },
          },
        },
        payments: {
          include: {
            verifiedBy: {
              select: { id: true, fullName: true },
            },
          },
          orderBy: { trancheNumber: 'asc' },
        },
        documents: {
          include: {
            uploadedByUser: {
              select: { id: true, fullName: true, role: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        renewals: true,
        auditLogs: {
          include: {
            user: { select: { id: true, fullName: true, role: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    // In CRM: if logged in as BDM (leader or team member), can only view personal deal details
    if (req.user.role === 'BDM') {
      const isPersonal =
        deal.bdmId === req.user.id ||
        (deal.coBdms && deal.coBdms.some((b) => b.id === req.user.id)) ||
        (deal.payments && deal.payments.some((p) => p.coBdmId === req.user.id));
      if (!isPersonal) {
        return res.status(403).json({ error: 'Access denied: You can only view your own personal deal details.' });
      }
    }

    await syncCompletedDealStage(deal, req.user?.id);
    formatDealDocuments(deal);
    try {
      const { ensureInvoicesTable } = require('../lib/invoiceGenerator');
      await ensureInvoicesTable();
      const invoiceRows = await prisma.$queryRawUnsafe(
        `SELECT "id", "invoiceNo", "prefix", "seqNo", "paymentId", "trancheNumber", "accountName", "isGst", "totalAmount", "fileUrl", "fileName", "emailedTo", "emailedAt", "createdAt"
         FROM "invoices"
         WHERE "dealId" = $1
         ORDER BY "trancheNumber" ASC, "createdAt" ASC`,
        deal.id
      );
      deal.invoices = invoiceRows || [];
    } catch {
      deal.invoices = [];
    }

    return res.json({ deal });
  } catch (error) {
    console.error('Fetch deal error:', error);
    return res.status(500).json({ error: 'Failed to fetch deal details.' });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals - Stages 01-03: BDM Creates Deal & Initial Client Info
// -----------------------------------------------------------------------------
router.post('/', authenticateToken, requireRoles('BDM', 'ADMIN'), async (req, res) => {
  try {
    const {
      companyName,
      clientName,
      clientEmail,
      clientPhone,
      gstStatus,
      gstin,
      panNumber,
      billingAddress,
      address,
      city,
      state,
      pincode,
      consultantName,
      industry,
      sector,
      remarks,
      paymentRemarks,
      hasDisbursement,
      disbursementPercentage,
      isExtraTrancheEdit,
      extraTrancheAmount,
      accountName, // Account in which payment is received
      receivingAccount,
      cashCollectorName, // Name of person who collected cash (if CASH)
      coBdmIds, // Array of BDM user IDs associated with this deal
      directors, // Array of { name, din, pan, email, phone }
      services,  // Array of { serviceName, standardAmount, serviceFee, govtFee }
      standardAmount,
      totalAmount,
      amountReceived,
      priorAmountReceived,
      paymentType, // FULL_PAYMENT or PART_PAYMENT
      paymentMode,
      transactionReference,
      paymentDate,
      lmsLeadId,
      existingClientId,
      reusedDocumentIds,
    } = req.body;

    // Validation
    if (!companyName || !clientName || !clientEmail || !clientPhone) {
      return res.status(400).json({ error: 'Company Name, Client Name, Email, and Phone are mandatory.' });
    }

    if (!panNumber || !panNumber.trim()) {
      return res.status(400).json({ error: 'Company PAN number is mandatory.' });
    }

    if (!billingAddress || !String(billingAddress).trim()) {
      return res.status(400).json({ error: 'Office / Registered Address is mandatory.' });
    }

    if (!services || services.length === 0 || services.some((s) => !s.serviceName || !String(s.serviceName).trim())) {
      return res.status(400).json({ error: 'At least one service line item must be selected and all service names are mandatory.' });
    }

    const selectedAccount = (accountName || receivingAccount || 'Corporatemart private limited').trim();
    const isCashPayment = paymentMode === 'CASH';

    if (isCashPayment && (!cashCollectorName || !cashCollectorName.trim())) {
      return res.status(400).json({ error: 'For Cash payment, the name of the person who collected the cash is mandatory.' });
    }

    const totalVal = parseFloat(totalAmount) || 0;
    const receivedVal = parseFloat(amountReceived) || 0;
    const priorVal = Math.max(0, parseFloat(priorAmountReceived) || 0);
    const totalSettledVal = priorVal + receivedVal;
    const pendingVal = Math.max(0, totalVal - totalSettledVal);
    const standardVal = parseFloat(standardAmount) || totalVal;

    if (totalVal <= 0) {
      return res.status(400).json({ error: 'Total deal amount must be greater than zero.' });
    }

    if (receivedVal <= 0) {
      return res.status(400).json({ error: 'Amount received must be greater than zero.' });
    }

    if (totalSettledVal > totalVal + 0.01) {
      return res.status(400).json({ error: 'Prior collected amount + current amount received cannot exceed total deal amount.' });
    }

    const dealCode = await generateDealCode();

    // Transaction to create Client, Directors, Deal, Services, and Initial Payment
    // Prevent accidental duplicate deal creation (e.g., double-click or retry within 2 minutes)
    const twoMinsAgo = new Date(Date.now() - 2 * 60 * 1000);
    const recentDuplicate = await prisma.deal.findFirst({
      where: {
        bdmId: req.user.id,
        totalAmount: totalVal,
        createdAt: { gte: twoMinsAgo },
        client: {
          companyName: companyName.trim().toUpperCase(),
        },
      },
      select: { id: true, dealCode: true },
    });
    if (recentDuplicate) {
      return res.status(409).json({
        error: `A deal for "${companyName.trim().toUpperCase()}" (${recentDuplicate.dealCode}) was just created. Please refresh the page instead of submitting again.`,
      });
    }

    // Check whether this client email already exists in the CRM (repeat client portal handling)
    const normalizedEmail = clientEmail.trim();
    const existingClientById = existingClientId && typeof existingClientId === 'string'
      ? await prisma.client.findUnique({ where: { id: existingClientId }, include: { directors: true } })
      : null;
    const existingClientByEmail = !existingClientById
      ? await prisma.client.findFirst({
          where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
          select: { id: true },
        })
      : null;
    const isRepeatClient = Boolean(existingClientById || existingClientByEmail);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Reuse existing Client when selected, otherwise create Client
      let client;
      if (existingClientById) {
        client = await tx.client.update({
          where: { id: existingClientById.id },
          data: {
            companyName: companyName.trim().toUpperCase(),
            clientName: clientName.trim().toUpperCase(),
            email: clientEmail.trim().toUpperCase(),
            phone: clientPhone.trim(),
            gstStatus: Boolean(gstStatus),
            gstin: gstin ? gstin.trim().toUpperCase() : existingClientById.gstin,
            panNumber: panNumber.trim().toUpperCase(),
            billingAddress: (address || billingAddress || '').trim().toUpperCase() || existingClientById.billingAddress,
            city: city ? city.trim().toUpperCase() : existingClientById.city,
            state: state ? state.trim().toUpperCase() : existingClientById.state,
            pincode: pincode ? pincode.trim() : existingClientById.pincode,
            consultantName: consultantName ? consultantName.trim().toUpperCase() : existingClientById.consultantName,
            industry: industry ? industry.trim().toUpperCase() : existingClientById.industry,
            sector: sector ? sector.trim().toUpperCase() : existingClientById.sector,
          },
        });
      } else {
        client = await tx.client.create({
          data: {
            companyName: companyName.trim().toUpperCase(),
            clientName: clientName.trim().toUpperCase(),
            email: clientEmail.trim().toUpperCase(),
            phone: clientPhone.trim(),
            gstStatus: Boolean(gstStatus),
            gstin: gstin ? gstin.trim().toUpperCase() : null,
            panNumber: panNumber.trim().toUpperCase(),
            billingAddress: (address || billingAddress || '').trim().toUpperCase() || null,
            city: city ? city.trim().toUpperCase() : null,
            state: state ? state.trim().toUpperCase() : null,
            pincode: pincode ? pincode.trim() : null,
            consultantName: consultantName ? consultantName.trim().toUpperCase() : null,
            industry: industry ? industry.trim().toUpperCase() : null,
            sector: sector ? sector.trim().toUpperCase() : null,
          },
        });
      }

      // 2. Create Directors (skip duplicates when reusing an existing client)
      if (directors && Array.isArray(directors) && directors.length > 0) {
        const existingDirectorKeys = new Set(
          (existingClientById?.directors || []).map(
            (ed) => (ed.pan || '').trim().toUpperCase() || (ed.name || '').trim().toUpperCase()
          )
        );
        const newDirectors = directors
          .filter((d) => d.name && d.name.trim().length > 0)
          .filter((d) => {
            if (!existingClientById) return true;
            const key = (d.pan || '').trim().toUpperCase() || d.name.trim().toUpperCase();
            return !existingDirectorKeys.has(key);
          })
          .map((d) => ({
            clientId: client.id,
            name: d.name.trim().toUpperCase(),
            din: d.din ? d.din.trim().toUpperCase() : null,
            pan: d.pan ? d.pan.trim().toUpperCase() : null,
            email: d.email ? d.email.trim().toUpperCase() : null,
            phone: d.phone ? d.phone.trim() : null,
          }));
        if (newDirectors.length > 0) {
          await tx.director.createMany({ data: newDirectors });
        }
      }

      // 3. Create Deal Record with associated co-BDMs
      const validCoBdmIds = Array.isArray(coBdmIds)
        ? coBdmIds.filter((id) => id && typeof id === 'string' && id !== req.user.id)
        : [];

      // Accounts and Legal have one dedicated member each (no assignment needed)
      const soleAccountsUser = await tx.user.findFirst({ where: { role: 'ACCOUNTS' } });
      const soleLegalUser = await tx.user.findFirst({ where: { role: 'LEGAL' } });

      const deal = await tx.deal.create({
        data: {
          dealCode,
          clientId: client.id,
          bdmId: req.user.id,
          stage: 'STAGE_04_ACCOUNTS_VERIFICATION',
          assignedAccountsUserId: soleAccountsUser?.id || null,
          assignedLegalUserId: soleLegalUser?.id || null,
          standardAmount: standardVal,
          totalAmount: totalVal,
          amountReceived: totalSettledVal,
          pendingAmount: pendingVal,
          receivingAccount: selectedAccount.toUpperCase(),
          disbursementPercentage: resolveDisbursementPercentage(hasDisbursement, disbursementPercentage),
          paymentType: pendingVal > 0 ? 'PART_PAYMENT' : 'FULL_PAYMENT',
          isBdmEntryComplete: true,
          bdmHandoverAt: new Date(),
          remarks: (paymentRemarks || remarks || '').trim().toUpperCase() || null,
          coBdms: validCoBdmIds.length > 0 ? { connect: validCoBdmIds.map((id) => ({ id })) } : undefined,
        },
      });

      // 4. Create Service line items with standard and deal amounts
      await tx.dealService.createMany({
        data: services.map((s) => ({
          dealId: deal.id,
          serviceName: s.serviceName ? s.serviceName.trim().toUpperCase() : s.serviceName,
          standardAmount: s.standardAmount ? parseFloat(s.standardAmount) : null,
          serviceFee: parseFloat(s.serviceFee || s.dealAmount) || 0,
          govtFee: ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(selectedAccount.trim().toLowerCase())
            ? 0
            : (s.gstAmount !== undefined ? parseFloat(s.gstAmount) : (s.govtFee ? parseFloat(s.govtFee) : null)),
          status: 'PENDING',
        })),
      });

      // 5. Create Payment record(s): optional Tranche #0 for Pre-CRM prior collection + Tranche #1 for current collection
      if (priorVal > 0) {
        await tx.payment.create({
          data: {
            dealId: deal.id,
            trancheNumber: 0,
            amount: priorVal,
            paymentDate: new Date(),
            paymentMode: paymentMode || 'UPI',
            transactionReference: 'PRE-CRM PRIOR COLLECTION (EXCLUDED FROM CURRENT ACHIEVEMENT)',
            paymentProofUrl: null,
            accountName: selectedAccount.toUpperCase(),
            cashCollectorName: null,
            status: 'VERIFIED',
            verifiedById: req.user.id,
            verifiedAt: new Date(),
            verificationNotes: 'Pre-CRM prior payment recorded for settlement balance.',
            remarks: 'PRE-CRM PRIOR COLLECTION',
          },
        });
      }

      const finalTxRef = isCashPayment
        ? (transactionReference && transactionReference.trim() ? transactionReference.trim().toUpperCase() : `CASH: COLLECTED BY ${cashCollectorName.trim().toUpperCase()}`)
        : (transactionReference && transactionReference.trim() ? transactionReference.trim().toUpperCase() : `${(paymentMode || 'Online').toUpperCase()} - ${selectedAccount.toUpperCase()}`);

      await tx.payment.create({
        data: {
          dealId: deal.id,
          trancheNumber: 1,
          amount: receivedVal,
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
          paymentMode: paymentMode || 'UPI',
          transactionReference: finalTxRef,
          paymentProofUrl: isCashPayment ? null : '', // Empty string if awaiting proof upload, null if cash
          accountName: selectedAccount.toUpperCase(),
          cashCollectorName: isCashPayment ? cashCollectorName.trim().toUpperCase() : null,
          status: 'PENDING_VERIFICATION',
          remarks: (paymentRemarks || remarks || '').trim().toUpperCase() || null,
        },
      });

      // 5b. Optionally copy/reuse existing verified KYC documents onto this repeat deal
      const cleanReusedIds = Array.isArray(reusedDocumentIds)
        ? reusedDocumentIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
        : [];
      if (cleanReusedIds.length > 0) {
        const sourceDocs = await tx.document.findMany({
          where: {
            id: { in: cleanReusedIds },
            documentType: {
              notIn: ['PAYMENT_PROOF', 'LEGAL_AGREEMENT', 'FINAL_DELIVERABLE_CERTIFICATE'],
            },
          },
        });
        if (sourceDocs.length > 0) {
          await tx.document.createMany({
            data: sourceDocs.map((doc) => ({
              dealId: deal.id,
              title: doc.title,
              documentType: doc.documentType,
              fileUrl: doc.fileUrl,
              fileName: doc.fileName,
              fileSize: doc.fileSize,
              mimeType: doc.mimeType,
              uploadedByUserId: req.user.id,
              isVerified: Boolean(doc.isVerified),
              verifiedByRole: doc.verifiedByRole || null,
            })),
          });
        }
      }

      await tx.auditLog.create({
        data: {
          dealId: deal.id,
          userId: req.user.id,
          action: 'DEAL_CREATED',
          fromStage: null,
          toStage: 'STAGE_04_ACCOUNTS_VERIFICATION',
          remarks: `Deal ${dealCode} initialized by BDM ${req.user.fullName}${isRepeatClient ? ' (Repeat Client)' : ''} and forwarded to Accounts verification queue. Total: ₹${totalVal}, Received: ₹${receivedVal}.${cleanReusedIds.length > 0 ? ` Reused ${cleanReusedIds.length} KYC doc(s).` : ''}`,
        },
      });

      return deal;
    }, { maxWait: 15000, timeout: 30000 });

    const isPreCrmDeal = priorVal > 0;
    if (!isPreCrmDeal && !req.body?.deferNotification) {
      try {
        let portalCredentials = null;
        if (!isRepeatClient && typeof provisionClientPortalAccount === 'function') {
          portalCredentials = await provisionClientPortalAccount({
            name: clientName,
            companyName,
            email: clientEmail,
            phone: clientPhone,
          });
        }
        await notifyCustomerStageChange({
          dealId: result.id,
          event: 'DEAL_CREATED',
          notes: `Deal ${dealCode} initialized by BDM ${req.user.fullName} and forwarded to Accounts verification queue.`,
          isRepeatClient,
          portalCredentials,
        });
      } catch (notifyErr) {
        console.warn('[Deals] Post-create notification/provisioning warning:', notifyErr.message);
      }
    }

    if (!req.body?.deferNotification) {
      await markMatchingLeadsClosedWon({
        lmsLeadId,
        clientPhone,
        clientEmail,
        companyName,
      });
    }

    return res.status(201).json({
      message: 'Deal created successfully.',
      dealId: result.id,
      dealCode,
    });
  } catch (error) {
    console.error('Deal creation error:', error);
    return res.status(500).json({ error: error.message || 'Failed to create deal record.' });
  }
});

// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// PUT /api/deals/:id - BDM / Admin Edits & Re-enters Deal Details and Re-submits Application
// -----------------------------------------------------------------------------
router.put('/:id', authenticateToken, requireRoles('BDM', 'ADMIN'), async (req, res) => {
  try {
    const dealId = req.params.id;
    const deal = await prisma.deal.findUnique({
      where: { id: dealId },
      include: {
        client: { include: { directors: true } },
        services: true,
        payments: true,
        documents: true,
        coBdms: true,
      },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const isOwner =
      req.user.role === 'ADMIN' ||
      deal.bdmId === req.user.id ||
      deal.coBdms.some((cb) => cb.id === req.user.id);

    if (!isOwner) {
      return res.status(403).json({ error: 'You are not authorized to edit this deal.' });
    }

    const {
      companyName,
      clientName,
      clientEmail,
      clientPhone,
      gstStatus,
      gstin,
      panNumber,
      billingAddress,
      address,
      city,
      state,
      pincode,
      consultantName,
      industry,
      sector,
      remarks,
      paymentRemarks,
      hasDisbursement,
      disbursementPercentage,
      isExtraTrancheEdit,
      extraTrancheAmount,
      accountName,
      receivingAccount,
      cashCollectorName,
      coBdmIds,
      directors,
      services,
      standardAmount,
      totalAmount,
      amountReceived,
      priorAmountReceived,
      paymentType,
      paymentMode,
      transactionReference,
      paymentDate,
      resubmit,
    } = req.body;

    if (!companyName || !clientName || !clientEmail || !clientPhone) {
      return res.status(400).json({ error: 'Company Name, Client Name, Email, and Phone are mandatory.' });
    }

    if (!panNumber || !panNumber.trim()) {
      return res.status(400).json({ error: 'Company PAN number is mandatory.' });
    }

    if (!billingAddress || !String(billingAddress).trim()) {
      return res.status(400).json({ error: 'Office / Registered Address is mandatory.' });
    }

    if (!services || services.length === 0 || services.some((s) => !s.serviceName || !String(s.serviceName).trim())) {
      return res.status(400).json({ error: 'At least one service line item must be selected and all service names are mandatory.' });
    }

    const selectedAccount = (accountName || receivingAccount || deal.receivingAccount || 'Corporatemart private limited').trim();
    const isCashPayment = paymentMode === 'CASH';

    if (isCashPayment && (!cashCollectorName || !cashCollectorName.trim())) {
      return res.status(400).json({ error: 'For Cash payment, collector name is mandatory.' });
    }

    const totalVal = parseFloat(totalAmount) || 0;
    const receivedVal = parseFloat(amountReceived) || 0;
    const priorVal = Math.max(0, parseFloat(priorAmountReceived) || 0);
    const totalSettledVal = priorVal + receivedVal;
    const pendingVal = Math.max(0, totalVal - totalSettledVal);
    const standardVal = parseFloat(standardAmount) || totalVal;

    if (totalVal <= 0) {
      return res.status(400).json({ error: 'Total deal amount must be greater than zero.' });
    }

    if (!isExtraTrancheEdit && receivedVal <= 0) {
      return res.status(400).json({ error: 'Amount received must be greater than zero.' });
    }

    if (!isExtraTrancheEdit && totalSettledVal > totalVal + 0.01) {
      return res.status(400).json({ error: 'Prior collected amount + current amount received cannot exceed total deal amount.' });
    }

    const validCoBdmIds = Array.isArray(coBdmIds)
      ? coBdmIds.filter((id) => id && typeof id === 'string' && id !== req.user.id)
      : [];

    let newStage = deal.stage;
    let discrepancyCleared = deal.currentDiscrepancy;
    if (resubmit) {
      if (deal.stage === 'STAGE_05_LEGAL_REJECTED') {
        newStage = 'STAGE_05_LEGAL_VERIFICATION';
      } else {
        newStage = 'STAGE_04_ACCOUNTS_VERIFICATION';
      }
      discrepancyCleared = null;
    }

    // Prevent overwriting totalAmount below already verified payments or pending balance tranches
    const existingVerifiedSum = (deal.payments || [])
      .filter((p) => p.status === 'VERIFIED')
      .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    const existingPendingBalanceSum = (deal.payments || [])
      .filter((p) => p.trancheNumber > 1 && p.status === 'PENDING_VERIFICATION')
      .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);

    if (totalVal + 0.01 < existingVerifiedSum) {
      return res.status(400).json({
        error: `Total deal amount (₹${totalVal.toLocaleString('en-IN')}) cannot be less than already verified payments (₹${existingVerifiedSum.toLocaleString('en-IN')}).`,
      });
    }
    if (existingPendingBalanceSum > 0 && totalVal + 0.01 < existingVerifiedSum + existingPendingBalanceSum) {
      return res.status(400).json({
        error: `Total deal amount (₹${totalVal.toLocaleString('en-IN')}) cannot be less than verified + pending balance tranches (₹${(existingVerifiedSum + existingPendingBalanceSum).toLocaleString('en-IN')}).`,
      });
    }

    const updatedDeal = await prisma.$transaction(async (tx) => {
      // 1. Update Client
      await tx.client.update({
        where: { id: deal.clientId },
        data: {
          companyName: companyName.trim().toUpperCase(),
          clientName: clientName.trim().toUpperCase(),
          email: clientEmail.trim().toUpperCase(),
          phone: clientPhone.trim(),
          gstStatus: Boolean(gstStatus),
          gstin: gstin ? gstin.trim().toUpperCase() : null,
          panNumber: panNumber.trim().toUpperCase(),
          billingAddress: (address || billingAddress || '').trim().toUpperCase() || null,
          city: city ? city.trim().toUpperCase() : null,
          state: state ? state.trim().toUpperCase() : null,
          pincode: pincode ? pincode.trim() : null,
          consultantName: consultantName ? consultantName.trim().toUpperCase() : null,
          industry: industry ? industry.trim().toUpperCase() : null,
          sector: sector ? sector.trim().toUpperCase() : null,
        },
      });

      // 2. Update Directors
      await tx.director.deleteMany({ where: { clientId: deal.clientId } });
      if (directors && Array.isArray(directors) && directors.length > 0) {
        await tx.director.createMany({
          data: directors
            .filter((d) => d.name && d.name.trim().length > 0)
            .map((d) => ({
              clientId: deal.clientId,
              name: d.name.trim().toUpperCase(),
              din: d.din ? d.din.trim().toUpperCase() : null,
              pan: d.pan ? d.pan.trim().toUpperCase() : null,
              email: d.email ? d.email.trim().toUpperCase() : null,
              phone: d.phone ? d.phone.trim() : null,
            })),
        });
      }

      // 3. Update Services (preserve existing Ops assignment/status when service matches)
      const existingServices = deal.services || [];
      await tx.dealService.deleteMany({ where: { dealId: deal.id } });
      await tx.dealService.createMany({
        data: services.map((s) => {
          const prevSvc =
            (s.id && existingServices.find((es) => es.id === s.id)) ||
            existingServices.find(
              (es) => (es.serviceName || '').trim().toUpperCase() === (s.serviceName || '').trim().toUpperCase()
            );
          return {
            dealId: deal.id,
            serviceName: s.serviceName ? s.serviceName.trim().toUpperCase() : s.serviceName,
            standardAmount: s.standardAmount ? parseFloat(s.standardAmount) : null,
            serviceFee: parseFloat(s.serviceFee || s.dealAmount) || 0,
            govtFee: ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(selectedAccount.trim().toLowerCase())
              ? 0
              : (s.gstAmount !== undefined ? parseFloat(s.gstAmount) : (s.govtFee ? parseFloat(s.govtFee) : null)),
            status: prevSvc ? prevSvc.status : 'PENDING',
            assignedOpsUserId: prevSvc ? prevSvc.assignedOpsUserId : null,
            govApplicationNumber: prevSvc ? prevSvc.govApplicationNumber : null,
            targetCompletionDate: prevSvc ? prevSvc.targetCompletionDate : null,
            completedAt: prevSvc ? prevSvc.completedAt : null,
            notes: prevSvc ? prevSvc.notes : null,
          };
        }),
      });

      // 4. Update Initial Payment (Tranche 1) while preserving subsequent tranches
      const finalTxRef = isCashPayment
        ? (transactionReference && transactionReference.trim() ? transactionReference.trim().toUpperCase() : `CASH: COLLECTED BY ${cashCollectorName.trim().toUpperCase()}`)
        : (transactionReference && transactionReference.trim() ? transactionReference.trim().toUpperCase() : `${(paymentMode || 'Online').toUpperCase()} - ${selectedAccount.toUpperCase()}`);

      const tranche1 = deal.payments.find((p) => p.trancheNumber === 1);
      const prevTranche1Amount = tranche1 ? parseFloat(tranche1.amount) || 0 : parseFloat(deal.amountReceived) || 0;
      const prevTotalAmount = parseFloat(deal.totalAmount) || 0;
      const extraAmtVal = Math.max(0, parseFloat(extraTrancheAmount) || 0);
      const isVerifiedEditFlow = Boolean(
        isExtraTrancheEdit && (deal.isAccountsVerified || (tranche1 && tranche1.status === 'VERIFIED'))
      );

      let totalReceivedAll = 0;
      let finalPendingVal = 0;
      let needsAccountsReverification = false;

      if (isVerifiedEditFlow) {
        // Preserve existing verified tranches untouched and auto-create next tranche for any extra amount added
        const verifiedSum = (deal.payments || [])
          .filter((p) => p.status === 'VERIFIED' || (p.trancheNumber === 1 && deal.isAccountsVerified && p.status !== 'REJECTED'))
          .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);

        if (extraAmtVal > 0) {
          const maxTrancheNum = Math.max(1, ...(deal.payments || []).map((p) => p.trancheNumber || 1));
          const nextTrancheNum = maxTrancheNum + 1;
          const balanceTxRef = finalTxRef.startsWith('BALANCE:') ? finalTxRef : `BALANCE: ${finalTxRef}`;
          await tx.payment.create({
            data: {
              dealId: deal.id,
              trancheNumber: nextTrancheNum,
              amount: extraAmtVal,
              paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
              paymentMode: paymentMode || 'UPI',
              transactionReference: balanceTxRef,
              accountName: selectedAccount.toUpperCase(),
              cashCollectorName: isCashPayment ? cashCollectorName.trim().toUpperCase() : null,
              status: 'PENDING_VERIFICATION',
              remarks: (paymentRemarks || remarks || '').trim().toUpperCase() || null,
            },
          });
        }

        totalReceivedAll = verifiedSum;
        finalPendingVal = Math.max(0, totalVal - totalReceivedAll);
        // Keep current deal stage (do not send whole deal back to STAGE_04_ACCOUNTS_VERIFICATION)
        newStage = deal.stage;
      } else {
        const tranche1AmountChanged = Math.abs(receivedVal - prevTranche1Amount) > 0.01;
        const totalAmountChanged = Math.abs(totalVal - prevTotalAmount) > 0.01;
        const accountChanged = selectedAccount.toUpperCase() !== (deal.receivingAccount || '').toUpperCase();
        const returnDirectlyToOps = Boolean(
          resubmit &&
          deal.stage === 'STAGE_04_ACCOUNTS_REJECTED' &&
          deal.isAccountsVerified &&
          deal.isLegalVerified &&
          !tranche1AmountChanged &&
          !accountChanged
        );
        if (returnDirectlyToOps) {
          newStage = 'STAGE_06_OPERATIONS_PROCESSING';
        }
        needsAccountsReverification =
          (resubmit && !returnDirectlyToOps && newStage === 'STAGE_04_ACCOUNTS_VERIFICATION') ||
          tranche1AmountChanged ||
          accountChanged;

        if (tranche1) {
          await tx.payment.update({
            where: { id: tranche1.id },
            data: {
              amount: receivedVal,
              paymentDate: paymentDate ? new Date(paymentDate) : tranche1.paymentDate,
              paymentMode: paymentMode || tranche1.paymentMode,
              transactionReference: finalTxRef,
              accountName: selectedAccount.toUpperCase(),
              cashCollectorName: isCashPayment ? cashCollectorName.trim().toUpperCase() : null,
              status: needsAccountsReverification ? 'PENDING_VERIFICATION' : tranche1.status,
              ...(needsAccountsReverification
                ? { verifiedById: null, verifiedAt: null, verificationNotes: null }
                : {}),
              remarks: (paymentRemarks || remarks || '').trim().toUpperCase() || null,
            },
          });
        }

        const tranche0 = (deal.payments || []).find((p) => p.trancheNumber === 0);
        let effectivePriorVal = tranche0 ? parseFloat(tranche0.amount) || 0 : 0;
        if (priorAmountReceived !== undefined) {
          const requestedPriorVal = Math.max(0, parseFloat(priorAmountReceived) || 0);
          effectivePriorVal = requestedPriorVal;
          if (requestedPriorVal > 0) {
            if (tranche0) {
              await tx.payment.update({
                where: { id: tranche0.id },
                data: {
                  amount: requestedPriorVal,
                  accountName: selectedAccount.toUpperCase(),
                  status: 'VERIFIED',
                },
              });
            } else {
              await tx.payment.create({
                data: {
                  dealId: deal.id,
                  trancheNumber: 0,
                  amount: requestedPriorVal,
                  paymentDate: new Date(),
                  paymentMode: paymentMode || 'UPI',
                  transactionReference: 'PRE-CRM PRIOR COLLECTION (EXCLUDED FROM CURRENT ACHIEVEMENT)',
                  paymentProofUrl: null,
                  accountName: selectedAccount.toUpperCase(),
                  cashCollectorName: null,
                  status: 'VERIFIED',
                  verifiedById: req.user.id,
                  verifiedAt: new Date(),
                  verificationNotes: 'Pre-CRM prior payment recorded for settlement balance.',
                  remarks: 'PRE-CRM PRIOR COLLECTION',
                },
              });
            }
          } else if (tranche0) {
            await tx.payment.delete({ where: { id: tranche0.id } });
          }
        }

        const otherVerifiedTranchesTotal = (deal.payments || [])
          .filter((p) => p.trancheNumber > 1 && p.status === 'VERIFIED')
          .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
        totalReceivedAll = effectivePriorVal + receivedVal + otherVerifiedTranchesTotal;
        finalPendingVal = Math.max(0, totalVal - totalReceivedAll);

        // If BDM changed Tranche 1 amount, total deal amount, or settled the full deal, clear stale unverified Tranche 2+ entries
        if (tranche1AmountChanged || totalAmountChanged || finalPendingVal <= 0) {
          await tx.payment.deleteMany({
            where: {
              dealId: deal.id,
              trancheNumber: { gt: 1 },
              status: 'PENDING_VERIFICATION',
            },
          });
        }
      }

      // 5. Update Deal Record
      const updated = await tx.deal.update({
        where: { id: deal.id },
        data: {
          standardAmount: standardVal,
          totalAmount: totalVal,
          amountReceived: totalReceivedAll,
          pendingAmount: finalPendingVal,
          receivingAccount: selectedAccount.toUpperCase(),
          ...(hasDisbursement !== undefined || disbursementPercentage !== undefined
            ? { disbursementPercentage: resolveDisbursementPercentage(hasDisbursement, disbursementPercentage) }
            : {}),
          paymentType: finalPendingVal > 0 ? 'PART_PAYMENT' : 'FULL_PAYMENT',
          remarks: (paymentRemarks || remarks || '').trim().toUpperCase() || null,
          isBdmEntryComplete: true,
          bdmHandoverAt: resubmit ? new Date() : deal.bdmHandoverAt,
          stage: newStage,
          currentDiscrepancy: discrepancyCleared,
          isAccountsVerified: needsAccountsReverification ? false : deal.isAccountsVerified,
          accountsVerifiedAt: needsAccountsReverification ? null : deal.accountsVerifiedAt,
          accountsVerifiedById: needsAccountsReverification ? null : deal.accountsVerifiedById,
          isLegalVerified: (resubmit && (newStage === 'STAGE_04_ACCOUNTS_VERIFICATION' || newStage === 'STAGE_05_LEGAL_VERIFICATION')) ? false : deal.isLegalVerified,
          coBdms: {
            set: validCoBdmIds.map((id) => ({ id })),
          },
        },
        include: {
          client: { include: { directors: true } },
          services: true,
          payments: true,
          documents: true,
          coBdms: true,
        },
      });

      return updated;
    }, { maxWait: 15000, timeout: 30000 });

    const auditAction = resubmit ? 'DEAL_RESUBMITTED_BY_BDM' : 'DEAL_UPDATED_BY_BDM';
    const targetDeptName =
      newStage === 'STAGE_06_OPERATIONS_PROCESSING'
        ? 'Operations'
        : newStage === 'STAGE_05_LEGAL_VERIFICATION'
        ? 'Legal'
        : 'Accounts';
    const auditRemarks = resubmit
      ? `BDM ${req.user.fullName} updated deal details, re-entered information, and re-submitted application to ${targetDeptName} for verification.`
      : `BDM ${req.user.fullName} updated deal details.`;

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: auditAction,
      fromStage: deal.stage,
      toStage: updatedDeal.stage,
      remarks: auditRemarks,
    });

    return res.json({
      message: resubmit
        ? `Deal #${updatedDeal.dealCode} successfully updated and re-submitted to ${targetDeptName} for verification!`
        : `Deal #${updatedDeal.dealCode} details updated successfully.`,
      deal: updatedDeal,
    });
  } catch (error) {
    console.error('Update deal error:', error);
    return res.status(500).json({ error: error.message || 'Failed to update deal.' });
  }
});

// POST /api/deals/:id/resubmit (and legacy /:id/handover) - Resubmit Rejected Deal to Accounts
// -----------------------------------------------------------------------------
const handleDealResubmit = async (req, res) => {
  try {
    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { client: { include: { directors: true } }, services: true, payments: true, documents: true },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    // Validation Enforcements:
    if (!deal.client.companyName || !deal.client.clientName || !deal.client.phone) {
      return res.status(400).json({ error: 'Incomplete client details. Company, Contact Name, and Phone are required.' });
    }

    if (!deal.services || deal.services.length === 0) {
      return res.status(400).json({ error: 'At least one service must be attached before submission.' });
    }

    if (!deal.client.panNumber) {
      return res.status(400).json({ error: 'Company PAN number is mandatory before submission.' });
    }

    // Gate Enforcement: Only Company PAN photo/document is strictly mandatory
    const hasCompanyPanDoc = deal.documents.some((d) => d.documentType === 'COMPANY_PAN' || d.documentType === 'KYC_PAN') || Boolean(deal.client.companyPanUrl);
    if (!hasCompanyPanDoc) {
      return res.status(400).json({ error: 'Company PAN card image/document must be uploaded before submission.' });
    }

    const targetStage = deal.stage === 'STAGE_05_LEGAL_REJECTED' ? 'STAGE_05_LEGAL_VERIFICATION' : 'STAGE_04_ACCOUNTS_VERIFICATION';
    const targetDept = targetStage === 'STAGE_05_LEGAL_VERIFICATION' ? 'Legal' : 'Accounts';

    const updated = await prisma.deal.update({
      where: { id: deal.id },
      data: {
        isBdmEntryComplete: true,
        bdmHandoverAt: new Date(),
        stage: targetStage,
        currentDiscrepancy: null,
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: targetStage === 'STAGE_05_LEGAL_VERIFICATION' ? 'RESUBMIT_TO_LEGAL' : 'RESUBMIT_TO_ACCOUNTS',
      fromStage: deal.stage,
      toStage: targetStage,
      remarks: `BDM ${req.user.fullName} resubmitted file to ${targetDept} for verification.`,
    });

    return res.json({ message: `File successfully forwarded to ${targetDept} for verification.`, deal: updated });
  } catch (error) {
    console.error('Submission error:', error);
    return res.status(500).json({ error: 'Failed to complete submission.' });
  }
};

router.post('/:id/resubmit', authenticateToken, requireRoles('BDM', 'ADMIN'), handleDealResubmit);
router.post('/:id/handover', authenticateToken, requireRoles('BDM', 'ADMIN'), handleDealResubmit);

// -----------------------------------------------------------------------------
// -----------------------------------------------------------------------------
// POST /api/deals/:id/preview-invoice - Generate Invoice Preview (no DB write/email)
// -----------------------------------------------------------------------------
router.post('/:id/preview-invoice', authenticateToken, requireRoles('ACCOUNTS', 'ADMIN'), async (req, res) => {
  try {
    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { payments: true },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const requestedPaymentId = req.body?.paymentId;
    const targetPayment = requestedPaymentId
      ? (deal.payments || []).find((p) => p.id === requestedPaymentId)
      : (deal.payments || []).find((p) => p.trancheNumber === 1) ||
        (deal.payments || []).find((p) => p.trancheNumber > 0);

    if (!targetPayment) {
      return res.status(400).json({ error: 'No eligible payment tranche found for invoice generation.' });
    }

    const invoicePreview = await previewInvoiceForPayment({
      dealId: deal.id,
      paymentId: targetPayment.id,
    });

    if (!invoicePreview?.success) {
      return res.status(400).json({
        error: invoicePreview?.error || invoicePreview?.reason || 'Failed to generate invoice preview.',
      });
    }

    return res.json({ invoice: invoicePreview });
  } catch (error) {
    console.error('Preview invoice error:', error);
    return res.status(500).json({ error: 'Failed to generate invoice preview.' });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals/:id/accounts-verify - Stage 04: Accounts Verification Gate
// -----------------------------------------------------------------------------
router.post('/:id/accounts-verify', authenticateToken, requireRoles('ACCOUNTS', 'ADMIN'), async (req, res) => {
  try {
    const { action, notes, transactionRemark, skipInvoice } = req.body; // action: 'APPROVE' or 'REJECT'

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { payments: true },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    if (action === 'APPROVE') {
      const dealRemarkUpdate = transactionRemark && transactionRemark.trim() ? transactionRemark.trim() : undefined;
      const tranche1 = (deal.payments || []).find((p) => p.trancheNumber === 1);
      const hasOtherPendingTranches = (deal.payments || []).some(
        (p) => p.trancheNumber > 1 && p.status === 'PENDING_VERIFICATION'
      );
      const totalDealAmount = parseFloat(deal.totalAmount) || 0;
      const recomputedAmountReceived = (deal.payments || []).length > 0
        ? (deal.payments || []).reduce((sum, p) => {
            if (p.trancheNumber === 1 || p.status === 'VERIFIED') {
              return sum + (parseFloat(p.amount) || 0);
            }
            return sum;
          }, 0)
        : (parseFloat(deal.amountReceived) || 0);
      const recomputedPendingAmount = Math.max(0, totalDealAmount - recomputedAmountReceived);

      // Mark Tranche 1 verified (preserving unverified Tranche 2+ statuses) & move to Legal
      await prisma.$transaction([
        prisma.payment.updateMany({
          where: { dealId: deal.id, trancheNumber: 1 },
          data: {
            status: 'VERIFIED',
            verifiedById: req.user.id,
            verifiedAt: new Date(),
            verificationNotes: notes || 'Verified by Accounts.',
            ...(dealRemarkUpdate ? { narration: dealRemarkUpdate } : {}),
          },
        }),
        prisma.deal.update({
          where: { id: deal.id },
          data: {
            isAccountsVerified: true,
            accountsVerifiedAt: new Date(),
            accountsVerifiedById: req.user.id,
            accountsNotes: notes || null,
            amountReceived: recomputedAmountReceived,
            pendingAmount: recomputedPendingAmount,
            paymentType: recomputedPendingAmount === 0 ? 'FULL_PAYMENT' : 'PART_PAYMENT',
            ...(dealRemarkUpdate ? { remarks: dealRemarkUpdate } : {}),
            stage:
              deal.isLegalVerified &&
              ['STAGE_06_OPERATIONS_PROCESSING', 'STAGE_07_SERVICE_COMPLETED', 'STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER', 'CLOSED'].includes(deal.stage)
                ? deal.stage
                : 'STAGE_05_LEGAL_VERIFICATION',
            currentDiscrepancy: null,
          },
        }),
        // Also auto-verify company pan document if attached
        prisma.document.updateMany({
          where: {
            dealId: deal.id,
            documentType: 'COMPANY_PAN',
          },
          data: {
            isVerified: true,
            verifiedByRole: 'ACCOUNTS',
          },
        }),
        // Auto-verify initial payment proof documents (or all if no other tranches are pending)
        prisma.document.updateMany({
          where: {
            dealId: deal.id,
            documentType: 'PAYMENT_PROOF',
            ...(hasOtherPendingTranches
              ? {
                  OR: [
                    ...(tranche1?.paymentProofUrl ? [{ fileUrl: tranche1.paymentProofUrl }] : []),
                    { title: { contains: 'Tranche #1', mode: 'insensitive' } },
                    { NOT: { title: { contains: 'Tranche #', mode: 'insensitive' } } },
                  ],
                }
              : {}),
          },
          data: {
            isVerified: true,
            verifiedByRole: 'ACCOUNTS',
          },
        }),
      ]);

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'ACCOUNTS_APPROVED',
        fromStage: deal.stage,
        toStage: 'STAGE_05_LEGAL_VERIFICATION',
        remarks: `Accounts ${req.user.fullName} verified payment, PAN, and forwarded file to Legal${skipInvoice ? ' (without generating invoice)' : ''}. Notes: ${notes || 'N/A'}${dealRemarkUpdate ? ` | Txn Remark: "${dealRemarkUpdate}"` : ''}`,
      });

      // Auto-generate & email Tax Invoice for Tranche #1 unless skipped (non-blocking)
      let invoiceResult = null;
      if (!skipInvoice && tranche1?.id) {
        invoiceResult = await generateAndSendInvoiceForPayment({
          dealId: deal.id,
          paymentId: tranche1.id,
          actorUserId: req.user.id,
        });
      }

      return res.json({
        message: skipInvoice
          ? 'Accounts verification approved without invoice. File forwarded to Legal queue.'
          : invoiceResult?.invoiceNo
            ? `Accounts verification approved. Invoice ${invoiceResult.invoiceNo} generated${invoiceResult.emailedTo ? ` & emailed to ${invoiceResult.emailedTo}` : ''}. File forwarded to Legal queue.`
            : 'Accounts verification approved. File forwarded to Legal queue.',
        invoice: invoiceResult,
      });
    } else if (action === 'REJECT') {
      if (!notes) {
        return res.status(400).json({ error: 'Discrepancy reason is mandatory when returning a file to BDM.' });
      }

      await prisma.deal.update({
        where: { id: deal.id },
        data: {
          stage: 'STAGE_04_ACCOUNTS_REJECTED',
          currentDiscrepancy: notes,
          accountsNotes: notes,
        },
      });

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'ACCOUNTS_REJECTED',
        fromStage: deal.stage,
        toStage: 'STAGE_04_ACCOUNTS_REJECTED',
        remarks: `Returned to BDM by Accounts: ${notes}`,
      });

      return res.json({ message: 'File returned to BDM for discrepancy correction.' });
    } else {
      return res.status(400).json({ error: 'Invalid action. Must be APPROVE or REJECT.' });
    }
  } catch (error) {
    console.error('Accounts verify error:', error);
    return res.status(500).json({ error: 'Failed to process Accounts verification.' });
  }
});

// -----------------------------------------------------------------------------
// PATCH /api/deals/:id/transaction-remark - Accounts / Admin updates deal transaction remark
// -----------------------------------------------------------------------------
router.patch('/:id/transaction-remark', authenticateToken, requireRoles('ACCOUNTS', 'ADMIN', 'BDM'), async (req, res) => {
  try {
    const { transactionRemark } = req.body;
    if (transactionRemark === undefined) {
      return res.status(400).json({ error: 'Transaction remark is required.' });
    }

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { payments: { orderBy: { trancheNumber: 'asc' } } },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const trimmed = (transactionRemark || '').trim();

    // Save Accounts narration in payment.narration without overwriting BDM payment remarks or verificationNotes
    if (deal.payments.length > 0) {
      await prisma.payment.updateMany({
        where: { dealId: deal.id },
        data: {
          narration: trimmed || null,
        },
      });
    }

    const updated = await prisma.deal.findUnique({
      where: { id: deal.id },
      include: {
        client: true,
        payments: { orderBy: { trancheNumber: 'asc' } },
        documents: true,
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'TRANSACTION_REMARK_UPDATED',
      fromStage: deal.stage,
      toStage: deal.stage,
      remarks: `Transaction remark updated by ${req.user.fullName} (${req.user.role}): "${trimmed || 'None'}"`,
    });

    return res.json({ message: 'Transaction remark saved successfully.', deal: updated });
  } catch (error) {
    console.error('Update transaction remark error:', error);
    return res.status(500).json({ error: 'Failed to update transaction remark.' });
  }
});

// -----------------------------------------------------------------------------
// PATCH /api/deals/:id/pan - Accounts / Admin updates client PAN number
// -----------------------------------------------------------------------------
router.patch('/:id/pan', authenticateToken, requireRoles('ACCOUNTS', 'ADMIN', 'BDM', 'LEGAL'), async (req, res) => {
  try {
    const { panNumber } = req.body;
    if (!panNumber || !panNumber.trim()) {
      return res.status(400).json({ error: 'Valid PAN number is required.' });
    }

    const formattedPan = panNumber.trim().toUpperCase();
    const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
    if (!panRegex.test(formattedPan)) {
      return res.status(400).json({ error: 'Invalid PAN format. Must be 10 characters (e.g. ABCDE1234F).' });
    }

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { client: true },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const updatedClient = await prisma.client.update({
      where: { id: deal.clientId },
      data: {
        panNumber: formattedPan,
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'CLIENT_PAN_UPDATED',
      fromStage: deal.stage,
      toStage: deal.stage,
      remarks: `Company PAN updated to "${formattedPan}" by ${req.user.fullName} (${req.user.role}).`,
    });

    return res.json({ message: 'Company PAN updated successfully.', client: updatedClient });
  } catch (error) {
    console.error('Update PAN error:', error);
    return res.status(500).json({ error: 'Failed to update PAN number.' });
  }
});

// -----------------------------------------------------------------------------
// PATCH /api/deals/:id/gstin - Accounts / Admin updates client GSTIN number
// -----------------------------------------------------------------------------
router.patch('/:id/gstin', authenticateToken, requireRoles('ACCOUNTS', 'ADMIN', 'BDM', 'LEGAL'), async (req, res) => {
  try {
    const rawGstin = String(req.body?.gstin ?? '').trim().toUpperCase();
    if (rawGstin && rawGstin !== 'NA' && rawGstin.length !== 15) {
      return res.status(400).json({ error: 'Invalid GSTIN. Enter a 15-character GSTIN, "NA", or leave blank.' });
    }

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { client: true },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const valueToSave = rawGstin || null;
    const updatedClient = await prisma.client.update({
      where: { id: deal.clientId },
      data: {
        gstin: valueToSave,
        ...(valueToSave && valueToSave !== 'NA' ? { gstStatus: true } : {}),
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'CLIENT_GSTIN_UPDATED',
      fromStage: deal.stage,
      toStage: deal.stage,
      remarks: `Client GSTIN updated to "${valueToSave || 'Blank'}" by ${req.user.fullName} (${req.user.role}).`,
    });

    return res.json({ message: 'Client GSTIN updated successfully.', client: updatedClient });
  } catch (error) {
    console.error('Update GSTIN error:', error);
    return res.status(500).json({ error: 'Failed to update GSTIN number.' });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals/:id/balance-payment - BDM Logs Part-Payment Balance Tranche
// -----------------------------------------------------------------------------
const balancePaymentInFlight = new Set();

router.post(
  '/:id/balance-payment',
  authenticateToken,
  requireRoles('BDM', 'ADMIN'),
  upload.single('file'),
  async (req, res) => {
    if (balancePaymentInFlight.has(req.params.id)) {
      return res.status(409).json({
        error: 'A balance payment submission for this deal is already being processed. Please wait.',
      });
    }
    balancePaymentInFlight.add(req.params.id);
    try {
      const {
        amount,
        paymentMode,
        transactionReference,
        paymentDate,
        notes,
        accountName,
        cashCollectorName,
        filePath,
        fileName,
        fileSize,
        mimeType,
        waiveRemainingGst,
        coBdmId,
      } = req.body;
      const file = req.file;
      const isCash = paymentMode === 'CASH';

      const selectedAccount = (accountName || 'Corporatemart private limited').trim();
      const isNonGstWaiver =
        (waiveRemainingGst === true || waiveRemainingGst === 'true') &&
        ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(selectedAccount.toLowerCase());

      if (!file && !filePath) {
        return res.status(400).json({ error: 'Payment screenshot / proof is mandatory. Please attach the payment screenshot.' });
      }

      if (isCash) {
        if (!cashCollectorName || !cashCollectorName.trim()) {
          return res.status(400).json({ error: 'For Cash payment, the name of the person who collected the cash is mandatory.' });
        }
      }

      const paymentVal = parseFloat(amount);
      if (isNaN(paymentVal) || paymentVal <= 0) {
        return res.status(400).json({ error: 'Valid payment amount greater than zero is required.' });
      }

      const finalTxRef = isCash
        ? (transactionReference && transactionReference.trim() ? transactionReference.trim() : `Cash: Collected by ${cashCollectorName.trim()}`)
        : (transactionReference && transactionReference.trim() ? transactionReference.trim() : `Balance: ${paymentMode || 'Payment'} - ${selectedAccount}`);

      const deal = await prisma.deal.findUnique({
        where: { id: req.params.id },
        include: { payments: true },
      });

      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }

      const resolvedCoBdmId =
        coBdmId && String(coBdmId).trim() && String(coBdmId).trim() !== deal.bdmId
          ? String(coBdmId).trim()
          : null;

      const currentPending = parseFloat(deal.pendingAmount) || 0;
      if (currentPending <= 0) {
        return res.status(400).json({ error: 'This deal already has zero pending balance.' });
      }

      // Allow submitting another tranche even if earlier tranche(s) are still pending Accounts verification,
      // while ensuring total submitted pending balance tranches do not exceed remaining pendingAmount.
      const pendingBalanceSum = (deal.payments || [])
        .filter((p) => p.trancheNumber > 1 && p.status === 'PENDING_VERIFICATION')
        .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
      const remainingUnsubmitted = Math.max(0, currentPending - pendingBalanceSum);
      if (remainingUnsubmitted <= 0) {
        return res.status(400).json({
          error: 'Full pending balance has already been submitted across pending payment tranches.',
        });
      }
      if (paymentVal > remainingUnsubmitted) {
        return res.status(400).json({
          error: `Payment amount exceeds remaining unsubmitted balance of ₹${remainingUnsubmitted.toLocaleString('en-IN')}.`,
        });
      }

      const maxTranche = (deal.payments || []).reduce((max, p) => Math.max(max, p.trancheNumber || 0), 0);
      const nextTrancheNumber = maxTranche + 1;

      // 1. Upload payment proof to storage if file present (or use direct-uploaded path)
      let uploadResult = null;
      let resolvedFileMeta = null;
      if (file) {
        uploadResult = await uploadFile({
          dealCode: deal.dealCode,
          fileBuffer: file.buffer,
          fileName: file.originalname,
          mimeType: file.mimetype,
          subfolder: 'payments',
        });
        resolvedFileMeta = {
          originalname: file.originalname,
          size: file.size,
          mimetype: file.mimetype,
        };
      } else if (filePath) {
        uploadResult = { path: filePath };
        resolvedFileMeta = {
          originalname: fileName || 'payment-proof',
          size: Number(fileSize) || 0,
          mimetype: mimeType || 'application/octet-stream',
        };
      }

      // 2. Database transaction: Create payment tranche and document record (if file present)
      const result = await prisma.$transaction(async (tx) => {
        let docRecord = null;
        if (uploadResult && resolvedFileMeta) {
          docRecord = await tx.document.create({
            data: {
              dealId: deal.id,
              title: `Payment Proof - Tranche #${nextTrancheNumber} (₹${paymentVal})`,
              documentType: 'PAYMENT_PROOF',
              fileUrl: uploadResult.path,
              fileName: resolvedFileMeta.originalname,
              fileSize: resolvedFileMeta.size,
              mimeType: resolvedFileMeta.mimetype,
              uploadedByUserId: req.user.id,
              isVerified: false,
            },
          });
        }

        // Payment record
        const baseRemarks = notes ? notes.trim() : '';
        const finalRemarks = isNonGstWaiver
          ? (baseRemarks ? `${baseRemarks} [NON_GST_SETTLEMENT_WAIVER]` : '[NON_GST_SETTLEMENT_WAIVER]')
          : (baseRemarks || null);

        const paymentRecord = await tx.payment.create({
          data: {
            dealId: deal.id,
            trancheNumber: nextTrancheNumber,
            amount: paymentVal,
            paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
            paymentMode: paymentMode || 'UPI',
            transactionReference: finalTxRef,
            paymentProofUrl: uploadResult ? uploadResult.path : null,
            accountName: selectedAccount,
            cashCollectorName: isCash ? cashCollectorName.trim() : null,
            coBdmId: resolvedCoBdmId,
            splitWithCoBdm: Boolean(resolvedCoBdmId),
            status: 'PENDING_VERIFICATION',
            remarks: finalRemarks,
            verificationNotes: null,
          },
        });

        return { docRecord, paymentRecord };
      });

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'BALANCE_PAYMENT_LOGGED',
        fromStage: deal.stage,
        toStage: deal.stage,
        remarks: `BDM ${req.user.fullName} logged Tranche #${nextTrancheNumber} balance payment of ₹${paymentVal} (Mode: ${paymentMode}, Ref: ${finalTxRef}, Account: ${selectedAccount}). Forwarded to Accounts for verification.`,
      });

      return res.status(201).json({
        message: `Tranche #${nextTrancheNumber} balance payment of ₹${paymentVal} recorded. Awaiting Accounts verification.`,
        payment: result.paymentRecord,
      });
    } catch (error) {
      console.error('Balance payment error:', error);
      return res.status(500).json({ error: `Failed to record balance payment: ${error.message}` });
    } finally {
      balancePaymentInFlight.delete(req.params.id);
    }
  }
);

// -----------------------------------------------------------------------------
// DELETE /api/deals/:id/payments/:paymentId - Delete a mistaken payment tranche (Admin/Accounts)
// -----------------------------------------------------------------------------
router.delete(
  '/:id/payments/:paymentId',
  authenticateToken,
  requireRoles('ACCOUNTS', 'ADMIN'),
  async (req, res) => {
    try {
      const { id: dealId, paymentId } = req.params;

      const deal = await prisma.deal.findUnique({
        where: { id: dealId },
        include: { payments: true },
      });

      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }

      const paymentToDelete = (deal.payments || []).find((p) => p.id === paymentId);
      if (!paymentToDelete) {
        return res.status(404).json({ error: 'Payment tranche not found.' });
      }

      const remainingPayments = (deal.payments || []).filter((p) => p.id !== paymentId);
      const totalDealAmount = parseFloat(deal.totalAmount) || 0;
      const newAmountReceived = remainingPayments.reduce((sum, p) => {
        if (p.status === 'VERIFIED' || (p.trancheNumber === 1 && p.status !== 'REJECTED')) {
          return sum + (parseFloat(p.amount) || 0);
        }
        return sum;
      }, 0);
      const newPendingAmount = Math.max(0, totalDealAmount - newAmountReceived);
      const newPaymentType = newPendingAmount === 0 ? 'FULL_PAYMENT' : 'PART_PAYMENT';

      await prisma.$transaction(async (tx) => {
        // Delete linked payment proof document only if no other payment shares the same fileUrl
        if (paymentToDelete.paymentProofUrl) {
          const sharedProof = remainingPayments.some(
            (p) => p.paymentProofUrl && p.paymentProofUrl === paymentToDelete.paymentProofUrl
          );
          if (!sharedProof) {
            await tx.document.deleteMany({
              where: {
                dealId,
                documentType: 'PAYMENT_PROOF',
                fileUrl: paymentToDelete.paymentProofUrl,
              },
            });
          }
        }

        await tx.payment.delete({ where: { id: paymentId } });

        await tx.deal.update({
          where: { id: dealId },
          data: {
            amountReceived: newAmountReceived,
            pendingAmount: newPendingAmount,
            paymentType: newPaymentType,
          },
        });
      });

      await recordAuditLog({
        dealId,
        userId: req.user.id,
        action: 'PAYMENT_TRANCHE_DELETED',
        fromStage: deal.stage,
        toStage: deal.stage,
        remarks: `${req.user.fullName} (${req.user.role}) deleted Tranche #${paymentToDelete.trancheNumber} of ₹${Number(paymentToDelete.amount).toLocaleString('en-IN')} (${paymentToDelete.paymentMode}, ${paymentToDelete.status}, Account: ${paymentToDelete.accountName || 'N/A'}). Recalculated Received: ₹${newAmountReceived.toLocaleString('en-IN')}, Pending: ₹${newPendingAmount.toLocaleString('en-IN')}.`,
      });

      return res.json({
        message: `Tranche #${paymentToDelete.trancheNumber} (₹${Number(paymentToDelete.amount).toLocaleString('en-IN')}) deleted successfully.`,
        amountReceived: newAmountReceived,
        pendingAmount: newPendingAmount,
        paymentType: newPaymentType,
      });
    } catch (error) {
      console.error('Delete payment tranche error:', error);
      return res.status(500).json({ error: `Failed to delete payment tranche: ${error.message}` });
    }
  }
);

// -----------------------------------------------------------------------------
// POST /api/deals/:id/verify-balance-payment - Accounts Verifies Balance Tranche
// -----------------------------------------------------------------------------
router.post(
  '/:id/verify-balance-payment',
  authenticateToken,
  requireRoles('ACCOUNTS', 'ADMIN'),
  async (req, res) => {
    try {
      const { paymentId, action, notes, transactionRemark, skipInvoice } = req.body; // action: 'APPROVE' or 'REJECT'

      const deal = await prisma.deal.findUnique({
        where: { id: req.params.id },
        include: { payments: true },
      });

      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }

      // Find the payment to verify
      let paymentToVerify = null;
      if (paymentId) {
        paymentToVerify = deal.payments.find((p) => p.id === paymentId);
      } else {
        paymentToVerify = deal.payments.find((p) => p.status === 'PENDING_VERIFICATION' && p.trancheNumber > 1);
      }

      if (!paymentToVerify) {
        return res.status(404).json({ error: 'No balance payment tranche awaiting verification.' });
      }

      if (action === 'APPROVE') {
        const paymentAmount = parseFloat(paymentToVerify.amount);
        const totalDealAmount = parseFloat(deal.totalAmount) || 0;

        // Recompute from verified payments (plus Tranche 1 if not rejected, and this payment) so Tranche 1 or re-verifications never double-count or get dropped
        const newAmountReceived = (deal.payments || []).reduce((sum, p) => {
          if (p.id === paymentToVerify.id || p.status === 'VERIFIED' || (p.trancheNumber === 1 && p.status !== 'REJECTED')) {
            return sum + (parseFloat(p.amount) || 0);
          }
          return sum;
        }, 0);
        const hasNonGstWaiver =
          String(paymentToVerify.remarks || '').includes('[NON_GST_SETTLEMENT_WAIVER]') &&
          ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(String(paymentToVerify.accountName || '').trim().toLowerCase());
        const effectiveTotalAmount = hasNonGstWaiver
          ? Math.min(totalDealAmount, newAmountReceived)
          : totalDealAmount;
        const newPendingAmount = Math.max(0, effectiveTotalAmount - newAmountReceived);
        const isFullyPaid = newPendingAmount === 0;

        const narrationText = transactionRemark && transactionRemark.trim() ? transactionRemark.trim() : undefined;

        await prisma.$transaction([
          prisma.payment.update({
            where: { id: paymentToVerify.id },
            data: {
              status: 'VERIFIED',
              verifiedById: req.user.id,
              verifiedAt: new Date(),
              verificationNotes:
                notes ||
                (hasNonGstWaiver
                  ? 'Balance payment verified (Non-GST settlement: remaining GST waived).'
                  : 'Balance payment verified in bank credit.'),
              ...(narrationText ? { narration: narrationText } : {}),
            },
          }),
          prisma.deal.update({
            where: { id: deal.id },
            data: {
              ...(hasNonGstWaiver ? { totalAmount: effectiveTotalAmount } : {}),
              amountReceived: newAmountReceived,
              pendingAmount: newPendingAmount,
              paymentType: isFullyPaid ? 'FULL_PAYMENT' : 'PART_PAYMENT',
            },
          }),
          prisma.document.updateMany({
            where: {
              dealId: deal.id,
              documentType: 'PAYMENT_PROOF',
              OR: [
                ...(paymentToVerify.paymentProofUrl ? [{ fileUrl: paymentToVerify.paymentProofUrl }] : []),
                { title: { contains: 'Tranche #' + paymentToVerify.trancheNumber, mode: 'insensitive' } },
                { title: { contains: 'Tranche ' + paymentToVerify.trancheNumber, mode: 'insensitive' } },
                { title: { contains: 'Tranche-' + paymentToVerify.trancheNumber, mode: 'insensitive' } },
                { title: { contains: 'Tranche' + paymentToVerify.trancheNumber, mode: 'insensitive' } },
                { title: { contains: '#' + paymentToVerify.trancheNumber, mode: 'insensitive' } },
                ...(paymentToVerify.transactionReference ? [{ title: { contains: paymentToVerify.transactionReference, mode: 'insensitive' } }] : []),
              ],
            },
            data: {
              isVerified: true,
              verifiedByRole: 'ACCOUNTS',
            },
          }),
        ]);

        // If all payments on this deal are now verified or paid, ensure all attached payment proof docs are verified
        if (isFullyPaid || (deal.payments || []).every((p) => p.id === paymentToVerify.id || p.status === 'VERIFIED')) {
          await prisma.document.updateMany({
            where: {
              dealId: deal.id,
              documentType: 'PAYMENT_PROOF',
            },
            data: {
              isVerified: true,
              verifiedByRole: 'ACCOUNTS',
            },
          });
        }

        await recordAuditLog({
          dealId: deal.id,
          userId: req.user.id,
          action: 'BALANCE_PAYMENT_VERIFIED',
          fromStage: deal.stage,
          toStage: deal.stage,
          remarks: `Accounts ${req.user.fullName} verified balance payment Tranche #${paymentToVerify.trancheNumber} of ₹${paymentAmount}${skipInvoice ? ' (without generating invoice)' : ''}. Deal now ₹${newAmountReceived}/₹${totalDealAmount} paid. Part-payment lock released. ${notes || ''}`,
        });

        // Auto-generate & email Tax Invoice for verified balance tranche unless skipped (non-blocking)
        let invoiceResult = null;
        if (!skipInvoice) {
          invoiceResult = await generateAndSendInvoiceForPayment({
            dealId: deal.id,
            paymentId: paymentToVerify.id,
            actorUserId: req.user.id,
          });
        }

        return res.json({
          message: skipInvoice
            ? `Balance payment of ₹${paymentAmount} verified without invoice! Total received: ₹${newAmountReceived}. Part-payment lock released for Operations.`
            : invoiceResult?.invoiceNo
              ? `Balance payment of ₹${paymentAmount} verified! Invoice ${invoiceResult.invoiceNo} generated${invoiceResult.emailedTo ? ` & emailed to ${invoiceResult.emailedTo}` : ''}.`
              : `Balance payment of ₹${paymentAmount} verified! Total received: ₹${newAmountReceived}. Part-payment lock released for Operations.`,
          pendingAmount: newPendingAmount,
          isFullyPaid,
          invoice: invoiceResult,
        });
      } else if (action === 'REJECT') {
        if (!notes) {
          return res.status(400).json({ error: 'Rejection reason is mandatory.' });
        }

        await prisma.payment.update({
          where: { id: paymentToVerify.id },
          data: {
            status: 'REJECTED',
            verifiedById: req.user.id,
            verifiedAt: new Date(),
            verificationNotes: notes,
          },
        });

        await recordAuditLog({
          dealId: deal.id,
          userId: req.user.id,
          action: 'BALANCE_PAYMENT_REJECTED',
          fromStage: deal.stage,
          toStage: deal.stage,
          remarks: `Accounts ${req.user.fullName} rejected balance payment Tranche #${paymentToVerify.trancheNumber}: ${notes}`,
        });

        return res.json({ message: 'Balance payment tranche rejected. BDM notified.' });
      } else {
        return res.status(400).json({ error: 'Invalid action. Must be APPROVE or REJECT.' });
      }
    } catch (error) {
      console.error('Verify balance payment error:', error);
      return res.status(500).json({ error: 'Failed to verify balance payment.' });
    }
  }
);

// -----------------------------------------------------------------------------
// PATCH /api/deals/:id/assign - Department Claim or Manager Assignment
// -----------------------------------------------------------------------------
router.patch('/:id/assign', authenticateToken, async (req, res) => {
  try {
    const { department, userId } = req.body; // department: 'ACCOUNTS' | 'LEGAL' | 'OPERATIONS'
    const targetUserId = userId || req.user.id; // If not provided, user claims for themselves

    if (department === 'ACCOUNTS' || department === 'LEGAL') {
      return res.status(400).json({ error: `${department} has a single dedicated member and does not require assignment to other members.` });
    }

    if (department !== 'OPERATIONS') {
      return res.status(400).json({ error: 'Assignment is only applicable for Operations department.' });
    }

    // Role permission check:
    // A user can claim for themselves if they belong to that department or ADMIN.
    // Assigning to someone else requires ADMIN or being a member of that department.
    if (req.user.role !== 'ADMIN' && req.user.role !== department) {
      return res.status(403).json({ error: `You do not have permission to assign deals in ${department}.` });
    }

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    // Find the target user
    let assigneeName = 'Unassigned';
    if (targetUserId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, fullName: true, role: true },
      });
      if (!targetUser) {
        return res.status(404).json({ error: 'Target user not found.' });
      }
      assigneeName = targetUser.fullName;
    }

    const updateData = {};
    if (department === 'ACCOUNTS') {
      updateData.assignedAccountsUserId = targetUserId || null;
    } else if (department === 'LEGAL') {
      updateData.assignedLegalUserId = targetUserId || null;
    } else if (department === 'OPERATIONS') {
      updateData.assignedOpsUserId = targetUserId || null;
    }

    const updated = await prisma.deal.update({
      where: { id: deal.id },
      data: updateData,
      include: {
        assignedAccountsUser: { select: { id: true, fullName: true, email: true } },
        assignedLegalUser: { select: { id: true, fullName: true, email: true } },
        assignedOpsUser: { select: { id: true, fullName: true, email: true } },
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'DEAL_ASSIGNMENT_UPDATED',
      fromStage: deal.stage,
      toStage: deal.stage,
      remarks: `${req.user.fullName} updated ${department} assignment for deal ${deal.dealCode} to "${assigneeName}".`,
    });

    return res.json({
      message: `${department} assignment updated to ${assigneeName}.`,
      deal: updated,
    });
  } catch (error) {
    console.error('Deal assignment error:', error);
    return res.status(500).json({ error: 'Failed to update deal assignment.' });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals/:id/legal-verify - Stage 05: Legal Verification Gate
// -----------------------------------------------------------------------------
router.post('/:id/legal-verify', authenticateToken, requireRoles('LEGAL', 'ADMIN'), async (req, res) => {
  try {
    const { action, notes } = req.body; // action: 'APPROVE' or 'REJECT'

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: {
        client: true,
        documents: true,
      },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    if (action === 'APPROVE') {
      await prisma.deal.update({
        where: { id: deal.id },
        data: {
          isLegalVerified: true,
          legalVerifiedAt: new Date(),
          legalVerifiedById: req.user.id,
          legalNotes: notes || null,
          stage: 'STAGE_06_OPERATIONS_PROCESSING',
          operationsStartedAt: new Date(),
          currentDiscrepancy: null,
        },
      });

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'LEGAL_APPROVED',
        fromStage: deal.stage,
        toStage: 'STAGE_06_OPERATIONS_PROCESSING',
        remarks: `Legal team ${req.user.fullName} cleared compliance and documents. Forwarded to Operations. ${notes || ''}`,
      });

      // Dispatch single official legal completion email with agreement attached to the client
      await notifyCustomerStageChange({
        dealId: deal.id,
        event: 'LEGAL_APPROVED',
        notes: notes || undefined,
        attachAgreement: true,
      }).catch((err) => {
        console.error('[Deals] Failed to dispatch legal approved customer notification:', err);
      });

      return res.json({ message: 'Legal scrutiny passed. File forwarded to Operations queue.' });
    } else if (action === 'REJECT') {
      if (!notes) {
        return res.status(400).json({ error: 'Deficiency reason is mandatory when raising a legal query.' });
      }

      await prisma.deal.update({
        where: { id: deal.id },
        data: {
          stage: 'STAGE_05_LEGAL_REJECTED',
          currentDiscrepancy: notes,
          legalNotes: notes,
        },
      });

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'LEGAL_REJECTED',
        fromStage: deal.stage,
        toStage: 'STAGE_05_LEGAL_REJECTED',
        remarks: `Legal deficiency raised by ${req.user.fullName}: ${notes}`,
      });

      return res.json({ message: 'Legal deficiency raised. File returned to BDM/Client.' });
    } else {
      return res.status(400).json({ error: 'Invalid action. Must be APPROVE or REJECT.' });
    }
  } catch (error) {
    console.error('Legal verify error:', error);
    return res.status(500).json({ error: 'Failed to process Legal verification.' });
  }
});

// POST /api/deals/:id/ops-reject - Stage 06: Operations Manager returns file to Legal with discrepancy
router.post('/:id/ops-reject', authenticateToken, requireRoles('OPERATIONS', 'ADMIN'), async (req, res) => {
  try {
    const { notes } = req.body;
    if (!notes || !String(notes).trim()) {
      return res.status(400).json({ error: 'Discrepancy reason is mandatory when returning a file to Legal.' });
    }

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    if (deal.stage !== 'STAGE_06_OPERATIONS_PROCESSING') {
      return res.status(400).json({ error: 'Only deals currently in Operations Processing can be returned to Legal.' });
    }

    const cleanNotes = String(notes).trim();

    await prisma.deal.update({
      where: { id: deal.id },
      data: {
        stage: 'STAGE_05_LEGAL_VERIFICATION',
        isLegalVerified: false,
        currentDiscrepancy: cleanNotes,
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'OPS_RETURNED_TO_LEGAL',
      fromStage: deal.stage,
      toStage: 'STAGE_05_LEGAL_VERIFICATION',
      remarks: `Operations Manager ${req.user.fullName} returned file to Legal with discrepancy: ${cleanNotes}`,
    });

    return res.json({
      message: 'File returned to Legal with discrepancy. Legal can review or return it to BDM if correction is needed.',
    });
  } catch (error) {
    console.error('Ops reject error:', error);
    return res.status(500).json({ error: 'Failed to return file to Legal.' });
  }
});

// POST /api/deals/:id/admin-return-bdm - Admin can return ANY deal (even completed/delivered) back to BDM
router.post('/:id/admin-return-bdm', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    const cleanNotes = String(req.body?.notes || '').trim();
    if (!cleanNotes) {
      return res.status(400).json({ error: 'Discrepancy reason is mandatory when returning a deal to BDM.' });
    }

    const deal = await prisma.deal.findUnique({ where: { id: req.params.id } });
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const fromStage = deal.stage;
    const updatedDeal = await prisma.deal.update({
      where: { id: deal.id },
      data: {
        stage: 'STAGE_04_ACCOUNTS_REJECTED',
        currentDiscrepancy: cleanNotes,
      },
      include: {
        client: { include: { directors: true } },
        services: true,
        payments: true,
        documents: true,
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'ADMIN_RETURNED_TO_BDM',
      fromStage,
      toStage: 'STAGE_04_ACCOUNTS_REJECTED',
      remarks: `Admin ${req.user.fullName} returned deal ${deal.dealCode} from ${fromStage} to BDM with reason: ${cleanNotes}`,
    });

    return res.json({
      message: `Deal ${deal.dealCode} returned to BDM for correction.`,
      deal: updatedDeal,
    });
  } catch (error) {
    console.error('Admin return to BDM error:', error);
    return res.status(500).json({ error: 'Failed to return deal to BDM.' });
  }
});

// POST /api/deals/:id/legal-return-accounts - Stage 05: Legal returns deal to Accounts with discrepancy
router.post('/:id/legal-return-accounts', authenticateToken, requireRoles('LEGAL', 'ADMIN'), async (req, res) => {
  try {
    const { notes } = req.body;
    if (!notes || !String(notes).trim()) {
      return res.status(400).json({ error: 'Discrepancy reason is mandatory when returning a file to Accounts.' });
    }

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    if (!['STAGE_05_LEGAL_VERIFICATION', 'STAGE_05_LEGAL_REJECTED'].includes(deal.stage)) {
      return res.status(400).json({ error: 'Only deals in Legal scrutiny/deficiency can be returned to Accounts.' });
    }

    const cleanNotes = String(notes).trim();

    await prisma.$transaction([
      prisma.payment.updateMany({
        where: { dealId: deal.id },
        data: {
          status: 'PENDING_VERIFICATION',
        },
      }),
      prisma.document.updateMany({
        where: { dealId: deal.id, verifiedByRole: 'ACCOUNTS' },
        data: {
          isVerified: false,
          verifiedByRole: null,
        },
      }),
      prisma.deal.update({
        where: { id: deal.id },
        data: {
          stage: 'STAGE_04_ACCOUNTS_VERIFICATION',
          isAccountsVerified: false,
          isLegalVerified: false,
          currentDiscrepancy: cleanNotes,
        },
      }),
    ]);

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'LEGAL_RETURNED_TO_ACCOUNTS',
      fromStage: deal.stage,
      toStage: 'STAGE_04_ACCOUNTS_VERIFICATION',
      remarks: `Legal team ${req.user.fullName} returned file to Accounts with discrepancy: ${cleanNotes}`,
    });

    return res.json({
      message: 'File returned to Accounts with discrepancy for re-verification.',
    });
  } catch (error) {
    console.error('Legal return to accounts error:', error);
    return res.status(500).json({ error: 'Failed to return file to Accounts.' });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals/:id/legal-agreement - Upload Legal Service Agreement
// Stored in Supabase/Storage vault & queued for automatic client email after handover
// -----------------------------------------------------------------------------
router.post(
  '/:id/legal-agreement',
  authenticateToken,
  requireRoles('LEGAL', 'ADMIN'),
  upload.single('file'),
  async (req, res) => {
    try {
      const file = req.file;
      const { filePath, fileName, fileSize, mimeType } = req.body || {};
      if (!file && !filePath) {
        return res.status(400).json({ error: 'Please select an agreement file to upload.' });
      }

      const deal = await prisma.deal.findUnique({
        where: { id: req.params.id },
        include: { client: true },
      });

      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }

      // 1. Upload to Storage in agreements subfolder (or use direct-uploaded path)
      const uploadResult = file
        ? await uploadFile({
            dealCode: deal.dealCode,
            fileBuffer: file.buffer,
            fileName: file.originalname,
            mimeType: file.mimetype,
            subfolder: 'agreements',
          })
        : { path: filePath };

      const resolvedName = file ? file.originalname : (fileName || 'legal-agreement');
      const resolvedSize = file ? file.size : (Number(fileSize) || 0);
      const resolvedMime = file ? file.mimetype : (mimeType || 'application/octet-stream');

      // 2. Replace any previous Legal Service Agreement records so re-upload cleanly updates preview & attachments
      const docRecord = await prisma.$transaction(async (tx) => {
        await tx.document.deleteMany({
          where: {
            dealId: deal.id,
            documentType: 'LEGAL_AGREEMENT',
          },
        });

        return tx.document.create({
          data: {
            dealId: deal.id,
            title: `Legal Service Agreement - ${deal.client?.companyName || deal.dealCode}`,
            documentType: 'LEGAL_AGREEMENT',
            fileUrl: uploadResult.path,
            fileName: resolvedName,
            fileSize: resolvedSize,
            mimeType: resolvedMime,
            uploadedByUserId: req.user.id,
            isVerified: true,
            verifiedByRole: 'LEGAL',
          },
        });
      });

      // 3. Link legalAgreementUrl on Deal
      const updatedDeal = await prisma.deal.update({
        where: { id: deal.id },
        data: {
          legalAgreementUrl: uploadResult.path,
        },
        include: {
          client: { include: { directors: true } },
          documents: true,
          services: true,
          payments: true,
        },
      });

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'LEGAL_AGREEMENT_UPLOADED',
        fromStage: deal.stage,
        toStage: deal.stage,
        remarks: `Legal associate ${req.user.fullName} uploaded Legal Service Agreement ("${resolvedName}"). Saved in storage vault for client email handover dispatch (${deal.client?.email || 'N/A'}).`,
      });

      return res.status(201).json({
        message: 'Legal Agreement uploaded successfully and stored in vault.',
        document: docRecord,
        deal: updatedDeal,
      });
    } catch (error) {
      console.error('Upload legal agreement error:', error);
      return res.status(500).json({ error: `Failed to upload legal agreement: ${error.message}` });
    }
  }
);

// -----------------------------------------------------------------------------
// DELETE /api/deals/:id/legal-agreement - Delete Legal Service Agreement
// -----------------------------------------------------------------------------
router.delete(
  '/:id/legal-agreement',
  authenticateToken,
  requireRoles('LEGAL', 'ADMIN'),
  async (req, res) => {
    try {
      const deal = await prisma.deal.findUnique({
        where: { id: req.params.id },
        include: { documents: true },
      });

      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }

      const agreementDocs = (deal.documents || []).filter(
        (d) =>
          d.documentType === 'LEGAL_AGREEMENT' ||
          (deal.legalAgreementUrl && d.fileUrl === deal.legalAgreementUrl) ||
          d.title?.toLowerCase().includes('legal service agreement')
      );

      const filePathsToDelete = [
        ...new Set([
          ...(deal.legalAgreementUrl ? [deal.legalAgreementUrl] : []),
          ...agreementDocs.map((d) => d.fileUrl).filter(Boolean),
        ]),
      ];

      for (const filePath of filePathsToDelete) {
        try {
          await deleteFile(filePath);
        } catch (delErr) {
          console.warn('Could not delete legal agreement file from storage:', filePath, delErr.message);
        }
      }

      const updatedDeal = await prisma.$transaction(async (tx) => {
        if (agreementDocs.length > 0) {
          await tx.document.deleteMany({
            where: {
              id: { in: agreementDocs.map((d) => d.id) },
            },
          });
        }

        return tx.deal.update({
          where: { id: deal.id },
          data: { legalAgreementUrl: null },
          include: {
            client: { include: { directors: true } },
            documents: true,
            services: true,
            payments: true,
          },
        });
      });

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'LEGAL_AGREEMENT_DELETED',
        fromStage: deal.stage,
        toStage: deal.stage,
        remarks: `Legal associate ${req.user.fullName} deleted Legal Service Agreement from deal ${deal.dealCode}.`,
      });

      return res.json({
        message: 'Legal Agreement deleted successfully.',
        deal: updatedDeal,
      });
    } catch (error) {
      console.error('Delete legal agreement error:', error);
      return res.status(500).json({ error: `Failed to delete legal agreement: ${error.message}` });
    }
  }
);

// -----------------------------------------------------------------------------
// POST /api/deals/:id/signed-agreement - Upload Signed Agreement (Internal Vault Only, No Client Email)
// -----------------------------------------------------------------------------
router.post(
  '/:id/signed-agreement',
  authenticateToken,
  requireRoles('LEGAL', 'ADMIN'),
  upload.single('file'),
  async (req, res) => {
    try {
      const file = req.file;
      const { filePath, fileName, fileSize, mimeType } = req.body || {};
      if (!file && !filePath) {
        return res.status(400).json({ error: 'Please select a signed agreement file to upload.' });
      }

      const deal = await prisma.deal.findUnique({
        where: { id: req.params.id },
        include: { client: true },
      });

      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }

      const uploadResult = file
        ? await uploadFile({
            dealCode: deal.dealCode,
            fileBuffer: file.buffer,
            fileName: file.originalname,
            mimeType: file.mimetype,
            subfolder: 'signed-documents',
          })
        : { path: filePath };

      const resolvedName = file ? file.originalname : (fileName || 'signed-agreement');
      const resolvedSize = file ? file.size : (Number(fileSize) || 0);
      const resolvedMime = file ? file.mimetype : (mimeType || 'application/octet-stream');

      const docRecord = await prisma.document.create({
        data: {
          dealId: deal.id,
          title: `Signed Document - ${deal.client?.companyName || deal.dealCode}`,
          documentType: 'OTHER',
          fileUrl: uploadResult.path,
          fileName: resolvedName,
          fileSize: resolvedSize,
          mimeType: resolvedMime,
          uploadedByUserId: req.user.id,
          isVerified: true,
          verifiedByRole: 'LEGAL',
        },
      });

      const updatedDeal = await prisma.deal.findUnique({
        where: { id: deal.id },
        include: {
          client: { include: { directors: true } },
          documents: true,
          services: true,
          payments: true,
        },
      });

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'SIGNED_AGREEMENT_UPLOADED',
        fromStage: deal.stage,
        toStage: deal.stage,
        remarks: `Legal team (${req.user.fullName}) uploaded Signed Document ("${resolvedName}") to vault. No client email dispatched.`,
        skipNotification: true,
      });

      return res.status(201).json({
        message: 'Signed agreement uploaded and stored as signed document (no email sent to client).',
        document: docRecord,
        deal: updatedDeal,
      });
    } catch (error) {
      console.error('Upload signed agreement error:', error);
      return res.status(500).json({ error: `Failed to upload signed agreement: ${error.message}` });
    }
  }
);

// -----------------------------------------------------------------------------
// DELETE /api/deals/:id/signed-agreement/:docId - Delete a Signed Agreement Document
// -----------------------------------------------------------------------------
router.delete(
  '/:id/signed-agreement/:docId',
  authenticateToken,
  requireRoles('LEGAL', 'ADMIN'),
  async (req, res) => {
    try {
      const { id, docId } = req.params;
      const deal = await prisma.deal.findUnique({
        where: { id },
        include: { documents: true },
      });

      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }

      const targetDoc = (deal.documents || []).find((d) => d.id === docId);
      if (!targetDoc) {
        return res.status(404).json({ error: 'Signed agreement document not found.' });
      }

      const titleLower = String(targetDoc.title || '').toLowerCase();
      if (!titleLower.includes('signed document') && !titleLower.includes('signed agreement')) {
        return res.status(400).json({ error: 'Only signed agreement documents can be removed from here.' });
      }

      if (targetDoc.fileUrl) {
        try {
          await deleteFile(targetDoc.fileUrl);
        } catch (delErr) {
          console.warn('Could not delete signed agreement file from storage:', targetDoc.fileUrl, delErr.message);
        }
      }

      await prisma.document.delete({ where: { id: targetDoc.id } });

      const updatedDeal = await prisma.deal.findUnique({
        where: { id: deal.id },
        include: {
          client: { include: { directors: true } },
          documents: true,
          services: true,
          payments: true,
        },
      });

      await recordAuditLog({
        dealId: deal.id,
        userId: req.user.id,
        action: 'SIGNED_AGREEMENT_DELETED',
        fromStage: deal.stage,
        toStage: deal.stage,
        remarks: `Legal team (${req.user.fullName}) deleted Signed Document ("${targetDoc.fileName || targetDoc.title}") from vault.`,
        skipNotification: true,
      });

      return res.json({
        message: 'Signed agreement deleted successfully.',
        deal: updatedDeal,
      });
    } catch (error) {
      console.error('Delete signed agreement error:', error);
      return res.status(500).json({ error: `Failed to delete signed agreement: ${error.message}` });
    }
  }
);

// -----------------------------------------------------------------------------
// PATCH /api/deals/:id/services/:serviceId - Stage 06: Ops Milestone / Service Amount Update
// -----------------------------------------------------------------------------
router.patch('/:id/services/:serviceId', authenticateToken, requireRoles('OPERATIONS', 'ADMIN', 'BDM', 'RM', 'ACCOUNTS', 'LEGAL'), async (req, res) => {
  try {
    const { assignedOpsUserId, status, govApplicationNumber, notes, completedAt, targetCompletionDate, serviceFee, dealAmount, overdueReason } = req.body;

    // Fetch existing service and parent deal details for validation
    const currentService = await prisma.dealService.findUnique({
      where: { id: req.params.serviceId },
      include: {
        deal: {
          include: {
            payments: true,
            documents: true,
          },
        },
      },
    });

    if (!currentService) {
      return res.status(404).json({ error: 'Service task not found.' });
    }

    // Requirement 3: Once a service is completed, it cannot be changed or edited again
    if (currentService.status === 'COMPLETED') {
      return res.status(400).json({
        error: `Service "${currentService.serviceName}" has already been COMPLETED and is locked. Completed services cannot be edited or modified again.`,
      });
    }

    // Requirements: When setting status to 'COMPLETED'
    if (status === 'COMPLETED') {
      const parentDeal = currentService.deal;

      // Requirement: Full payment must be received and verified before service can be marked as COMPLETED
      const totalAmt = Math.round(parseFloat(parentDeal?.totalAmount || 0));
      const receivedAmt = Math.round(parseFloat(parentDeal?.amountReceived || 0));
      const pendingAmt = Math.max(0, Math.round(parseFloat(parentDeal?.pendingAmount ?? (totalAmt - receivedAmt))));
      const isKinjalUser =
        (req.user.email || '').toLowerCase().trim() === 'kinjal.pandya@corporatemart.com' ||
        (req.user.fullName || '').toLowerCase().includes('kinjal');
      if (!isKinjalUser && (pendingAmt > 0 || !parentDeal?.isAccountsVerified)) {
        return res.status(400).json({
          error: `Service cannot be marked as COMPLETED until full payment is received and verified by Accounts (Pending: ₹${pendingAmt.toLocaleString('en-IN')}).`,
        });
      }

      // Requirement: Deliverable must be submitted before service can be marked as COMPLETED (except DSC-only services)
      const dealDocuments = parentDeal?.documents || [];
      if (!isDscOnlyService(currentService.serviceName) && !hasDeliverableDocument(dealDocuments)) {
        return res.status(400).json({
          error: `Service cannot be marked as COMPLETED because no filing deliverable or certificate has been submitted yet. Please upload and submit the filing deliverable certificate before completing this service.`,
        });
      }
    }

    const updateData = {};
    if (assignedOpsUserId !== undefined) {
      const resolvedUserId = await resolveOpsUserId(assignedOpsUserId);
      if (resolvedUserId) {
        const effectiveDate = targetCompletionDate !== undefined ? targetCompletionDate : null;
        if (!effectiveDate && !currentService.targetCompletionDate) {
          return res.status(400).json({ error: 'Target Deadline is mandatory when assigning a specialist.' });
        }
      }
      updateData.assignedOpsUserId = resolvedUserId;
    }
    if (status !== undefined) {
      updateData.status = status;
    }
    if (govApplicationNumber !== undefined) {
      updateData.govApplicationNumber = govApplicationNumber;
    }
    if (notes !== undefined) {
      updateData.notes = notes;
    }
    const cleanOverdueReason = typeof overdueReason === 'string' ? overdueReason.trim() : '';
    if (cleanOverdueReason) {
      const baseNotes = (updateData.notes !== undefined ? updateData.notes : currentService.notes) || '';
      const cleanedBase = baseNotes
        .replace(/\[OVERDUE COMPLETION REASON\]:[^\n]*/gi, '')
        .trim();
      updateData.notes = cleanedBase
        ? `${cleanedBase}\n[OVERDUE COMPLETION REASON]: ${cleanOverdueReason}`
        : `[OVERDUE COMPLETION REASON]: ${cleanOverdueReason}`;
    }
    if (targetCompletionDate !== undefined) {
      const isOpsManager = req.user.role === 'ADMIN' || req.user.email === 'ops@corporatemart.com' || (req.user.fullName || '').toLowerCase().includes('manager');
      if (req.user.role === 'OPERATIONS' && !isOpsManager) {
        return res.status(403).json({ error: 'Target completion deadline can only be set or modified by the Operations Manager.' });
      }
      if (!targetCompletionDate) {
        if (currentService.assignedOpsUserId && updateData.assignedOpsUserId !== null) {
          return res.status(400).json({ error: 'Target Deadline is mandatory and cannot be cleared for an assigned service.' });
        }
      }
      updateData.targetCompletionDate = targetCompletionDate ? new Date(targetCompletionDate) : null;
    }
    if (completedAt !== undefined) {
      updateData.completedAt = completedAt ? new Date(completedAt) : null;
    } else if (status === 'COMPLETED') {
      updateData.completedAt = new Date();
    }
    if (serviceFee !== undefined || dealAmount !== undefined) {
      const feeVal = parseFloat(serviceFee !== undefined ? serviceFee : dealAmount);
      if (!isNaN(feeVal) && feeVal >= 0) {
        updateData.serviceFee = feeVal;
      }
    }

    const updatedService = await prisma.dealService.update({
      where: { id: req.params.serviceId },
      data: updateData,
      include: {
        assignedOpsUser: {
          select: { id: true, fullName: true, email: true },
        },
      },
    });

    let newDealTotal = null;
    if (updateData.serviceFee !== undefined) {
      const [dealMeta, allServices] = await Promise.all([
        prisma.deal.findUnique({
          where: { id: req.params.id },
          select: { receivingAccount: true, amountReceived: true },
        }),
        prisma.dealService.findMany({
          where: { dealId: req.params.id },
        }),
      ]);
      const isNonGstAcc = ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(
        String(dealMeta?.receivingAccount || '').trim().toLowerCase()
      );
      const sumServiceFee = allServices.reduce((sum, s) => sum + (parseFloat(s.serviceFee) || 0), 0);
      newDealTotal = isNonGstAcc ? Math.round(sumServiceFee) : Math.round(sumServiceFee * 1.18);
      const verifiedReceived = parseFloat(dealMeta?.amountReceived) || 0;
      const newPending = Math.max(0, newDealTotal - verifiedReceived);
      await prisma.deal.update({
        where: { id: req.params.id },
        data: {
          totalAmount: newDealTotal,
          pendingAmount: newPending,
          paymentType: newPending > 0 ? 'PART_PAYMENT' : 'FULL_PAYMENT',
        },
      });
    }

    const feeMsg = updateData.serviceFee !== undefined
      ? ` Deal Amount updated to ₹${updateData.serviceFee.toLocaleString('en-IN')}.${newDealTotal !== null ? ` New Deal Total: ₹${newDealTotal.toLocaleString('en-IN')}.` : ''}`
      : '';

    const assignMsg = updateData.assignedOpsUserId !== undefined
      ? ` Assigned to: ${updatedService.assignedOpsUser?.fullName || 'Unassigned'}.`
      : '';

    const overdueMsg = cleanOverdueReason ? ` Overdue Completion Reason: "${cleanOverdueReason}".` : '';

    await recordAuditLog({
      dealId: req.params.id,
      userId: req.user.id,
      action: 'SERVICE_MILESTONE_UPDATED',
      remarks: `Service "${updatedService.serviceName}" updated.${assignMsg}${updateData.status ? ` Status: ${updatedService.status}.` : ''}${feeMsg}${overdueMsg}`,
    });

    if (updateData.status === 'COMPLETED') {
      const dealForSync = await prisma.deal.findUnique({
        where: { id: req.params.id },
        include: { services: true, documents: true },
      });
      await syncCompletedDealStage(dealForSync, req.user.id);
    }

    return res.json({ message: 'Service updated.', service: updatedService, totalAmount: newDealTotal });
  } catch (error) {
    console.error('Service update error:', error);
    return res.status(500).json({ error: error.message || 'Failed to update service milestone.' });
  }
});

// -----------------------------------------------------------------------------
// PATCH /api/deals/:id/deal-amount - Direct Update to Total Deal Amount
// -----------------------------------------------------------------------------
router.patch('/:id/deal-amount', authenticateToken, requireRoles('BDM', 'ADMIN', 'RM', 'ACCOUNTS', 'OPERATIONS', 'LEGAL'), async (req, res) => {
  try {
    const { totalAmount, remarks } = req.body;
    const newTotal = parseFloat(totalAmount);
    if (isNaN(newTotal) || newTotal <= 0) {
      return res.status(400).json({ error: 'Valid total deal amount greater than zero is required.' });
    }

    const currentDeal = await prisma.deal.findUnique({
      where: { id: req.params.id },
    });
    if (!currentDeal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const updatedDeal = await prisma.deal.update({
      where: { id: req.params.id },
      data: { totalAmount: newTotal },
      include: {
        client: { include: { directors: true } },
        bdm: { select: { id: true, fullName: true, email: true } },
        coBdms: { select: { id: true, fullName: true, email: true } },
        services: { include: { assignedOpsUser: { select: { id: true, fullName: true, email: true } } } },
        documents: true,
        payments: true,
        auditLogs: { include: { user: { select: { id: true, fullName: true } } }, orderBy: { createdAt: 'desc' } },
      },
    });

    await recordAuditLog({
      dealId: req.params.id,
      userId: req.user.id,
      action: 'DEAL_AMOUNT_UPDATED',
      remarks: `Total Deal Amount updated from ₹${Number(currentDeal.totalAmount).toLocaleString('en-IN')} to ₹${newTotal.toLocaleString('en-IN')}.${remarks ? ` Note: ${remarks}` : ''}`,
    });

    return res.json({ message: 'Deal amount updated successfully.', deal: updatedDeal });
  } catch (error) {
    console.error('Update deal amount error:', error);
    return res.status(500).json({ error: error.message || 'Failed to update deal amount.' });
  }
});

router.post('/:id/service-complete', authenticateToken, requireRoles('OPERATIONS', 'ADMIN', 'ACCOUNTS', 'BDM'), async (req, res) => {
  try {
    if (req.user.role === 'BDM' && !isDualOpsBdmUser(req.user)) {
      return res.status(403).json({ error: 'Access denied. Only Operations personnel can complete services.' });
    }
    const { outcomeNotes, skipEmail } = req.body;

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { documents: true, services: true },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    if (
      deal.stage === 'STAGE_07_SERVICE_COMPLETED' ||
      deal.stage === 'STAGE_08_FINAL_DOCS_DELIVERED' ||
      deal.stage === 'STAGE_09_RM_HANDOVER'
    ) {
      return res.json({ message: 'Service already marked as completed.', deal });
    }

    // Check if ALL individual services are COMPLETED
    const incompleteServices = (deal.services || []).filter((s) => s.status !== 'COMPLETED');
    if (incompleteServices.length > 0) {
      return res.status(400).json({
        error: `Cannot complete deal. All ${deal.services.length} services must be completed by operations first (${incompleteServices.length} still in progress).`,
      });
    }

    // Check if deliverable certificate is uploaded (not required if all services are DSC-only)
    const allDscOnly =
      (deal.services || []).length > 0 && deal.services.every((s) => isDscOnlyService(s.serviceName));
    const hasDeliverable =
      allDscOnly || deal.documents.some((d) => d.documentType === 'FINAL_DELIVERABLE_CERTIFICATE');
    if (!hasDeliverable) {
      return res.status(400).json({ error: 'Please upload the final deliverable/certificate before completing the service.' });
    }

    const updated = await prisma.deal.update({
      where: { id: deal.id },
      data: {
        stage: 'STAGE_07_SERVICE_COMPLETED',
        serviceCompletedAt: new Date(),
        serviceOutcomeNotes: outcomeNotes || null,
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'SERVICE_COMPLETED',
      fromStage: deal.stage,
      toStage: 'STAGE_07_SERVICE_COMPLETED',
      remarks: `Operations executive ${req.user.fullName} confirmed service outcome and verified final deliverables. ${outcomeNotes || ''}`,
      skipNotification: Boolean(skipEmail),
    });

    return res.json({ message: 'Service successfully marked as completed.', deal: updated });
  } catch (error) {
    console.error('Service complete error:', error);
    return res.status(500).json({ error: 'Failed to mark service complete.' });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals/:id/final-delivery - Stage 08: Deliver Documents to Client
// -----------------------------------------------------------------------------
router.post('/:id/final-delivery', authenticateToken, requireRoles('OPERATIONS', 'ADMIN', 'ACCOUNTS', 'BDM'), async (req, res) => {
  try {
    if (req.user.role === 'BDM' && !isDualOpsBdmUser(req.user)) {
      return res.status(403).json({ error: 'Access denied. Only Operations personnel can dispatch final deliverables.' });
    }
    const { deliveryProof, skipEmail } = req.body;

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    if (deal.stage === 'STAGE_08_FINAL_DOCS_DELIVERED' || deal.stage === 'STAGE_09_RM_HANDOVER') {
      return res.json({ message: 'Deliverables already marked as delivered to client.', deal });
    }

    // Part-Payment Safeguard: If balance is pending, prevent dispatch unless overridden
    if (parseFloat(deal.pendingAmount) > 0) {
      return res.status(400).json({
        error: `PART-PAYMENT LOCK: Pending amount of ₹${deal.pendingAmount} must be cleared by Accounts before final deliverables can be released to the client.`,
      });
    }

    const updated = await prisma.deal.update({
      where: { id: deal.id },
      data: {
        stage: 'STAGE_08_FINAL_DOCS_DELIVERED',
        finalDocsDeliveredAt: new Date(),
        finalDeliveryProof: deliveryProof || 'Email dispatched with certificate attachments.',
      },
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'FINAL_DOCS_DELIVERED',
      fromStage: deal.stage,
      toStage: 'STAGE_08_FINAL_DOCS_DELIVERED',
      remarks: `Deliverables dispatched to client. Proof: ${deliveryProof || 'N/A'}. Handover pending with RM.`,
      skipNotification: Boolean(skipEmail),
    });

    return res.json({ message: 'Deliverables marked as delivered to client. Ready for RM Handover.', deal: updated });
  } catch (error) {
    console.error('Final delivery error:', error);
    return res.status(500).json({ error: 'Failed to record delivery.' });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals/:id/rm-handover - Stage 09: RM Client Handover & Renewals
// -----------------------------------------------------------------------------
router.post('/:id/rm-handover', authenticateToken, requireRoles('RM', 'ADMIN'), async (req, res) => {
  try {
    const { notes, renewals } = req.body; // renewals: Array of { serviceName, dueDate, remindAt, notes }

    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { services: true },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    // Verify all individual services are completed before closing deal
    const incompleteServices = (deal.services || []).filter((s) => s.status !== 'COMPLETED');
    if (incompleteServices.length > 0) {
      return res.status(400).json({
        error: `Cannot close deal workflow. All individual services must be completed by operations first (${incompleteServices.length} still in progress).`,
      });
    }

    await prisma.$transaction(async (tx) => {
      // 1. Create renewal reminders if any
      if (renewals && Array.isArray(renewals) && renewals.length > 0) {
        await tx.renewalReminder.createMany({
          data: renewals.map((r) => ({
            dealId: deal.id,
            clientId: deal.clientId,
            serviceName: r.serviceName,
            dueDate: new Date(r.dueDate),
            remindAt: r.remindAt ? new Date(r.remindAt) : new Date(r.dueDate),
            status: 'UPCOMING',
            assignedRmId: req.user.id,
            notes: r.notes || null,
          })),
        });
      }

      // 2. Close CRM Workflow
      await tx.deal.update({
        where: { id: deal.id },
        data: {
          stage: 'CLOSED',
          rmHandoverAt: new Date(),
          rmHandoverNotes: notes || 'Client handover confirmed. Next steps communicated.',
          closedAt: new Date(),
        },
      });
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'WORKFLOW_CLOSED',
      fromStage: deal.stage,
      toStage: 'CLOSED',
      remarks: `Relationship Manager ${req.user.fullName} completed client handover and closed the workflow. ${notes || ''}`,
    });

    return res.json({ message: 'Client handover completed. Workflow successfully closed!' });
  } catch (error) {
    console.error('RM handover error:', error);
    return res.status(500).json({ error: 'Failed to complete RM handover.' });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals/:id/rm-communication - RM Client Communication for Services
// -----------------------------------------------------------------------------
router.post('/:id/rm-communication', authenticateToken, requireRoles('RM', 'ADMIN'), async (req, res) => {
  try {
    const { serviceId, channel, notes, communicationType } = req.body;
    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { services: true },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    let serviceName = 'General Service';
    let serviceStatus = '';
    if (serviceId) {
      const svc = deal.services.find((s) => s.id === serviceId);
      if (!svc) {
        return res.status(404).json({ error: 'Service not found in this deal.' });
      }
      serviceName = svc.serviceName;
      serviceStatus = svc.status;
    }

    const typeDesc = communicationType || (serviceStatus === 'COMPLETED' ? 'Completion & Delivery' : 'Detail Acquisition / Status Update');

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'RM_CLIENT_COMMUNICATION',
      remarks: `RM ${req.user.fullName} communicated with client via ${channel || 'WhatsApp / Direct'} regarding service "${serviceName}" [Type: ${typeDesc}]. Notes: ${notes || 'Client communication recorded.'}`,
    });

    return res.json({ message: 'Client communication recorded in CRM.' });
  } catch (error) {
    console.error('RM communication error:', error);
    return res.status(500).json({ error: 'Failed to record communication.' });
  }
});

// -----------------------------------------------------------------------------
// DELETE /api/deals/:id - Archive full snapshot and Delete a Deal
// -----------------------------------------------------------------------------
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const deal = await prisma.deal.findUnique({
      where: { id },
      include: {
        client: { include: { directors: true } },
        bdm: { select: { id: true, fullName: true, email: true, phone: true } },
        coBdms: { select: { id: true, fullName: true, email: true, phone: true } },
        assignedAccountsUser: { select: { id: true, fullName: true, email: true } },
        assignedLegalUser: { select: { id: true, fullName: true, email: true } },
        assignedOpsUser: { select: { id: true, fullName: true, email: true } },
        services: {
          include: {
            assignedOpsUser: { select: { id: true, fullName: true, email: true } },
          },
        },
        payments: { orderBy: { trancheNumber: 'asc' } },
        documents: { orderBy: { createdAt: 'desc' } },
        renewals: true,
        auditLogs: {
          include: { user: { select: { id: true, fullName: true, email: true, role: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    // Only Admin can delete deals (except automatic rollback of a just-created deal whose upload failed)
    const isFreshOwnUploadRollback =
      req.query.rollback === 'true' &&
      req.user.role === 'BDM' &&
      deal.bdmId === req.user.id &&
      Date.now() - new Date(deal.createdAt).getTime() <= 5 * 60 * 1000;

    if (req.user.role !== 'ADMIN' && !isFreshOwnUploadRollback) {
      return res.status(403).json({ error: 'Permission denied. Only Admins can delete deals.' });
    }

    if (req.query.rollback !== 'true') {
      await archiveDeletedRecord({
        recordType: 'DEAL',
        originalId: deal.id,
        recordCode: deal.dealCode,
        title: deal.client?.companyName || deal.client?.clientName || deal.dealCode,
        deletedByUser: req.user,
        snapshot: deal,
      });
    }

    await prisma.$transaction(async (tx) => {
      // 1. Delete associated payments
      await tx.payment.deleteMany({ where: { dealId: id } });

      // 2. Delete associated documents
      await tx.document.deleteMany({ where: { dealId: id } });

      // 3. Delete associated services
      await tx.dealService.deleteMany({ where: { dealId: id } });

      // 4. Delete associated renewal reminders
      await tx.renewalReminder.deleteMany({ where: { dealId: id } });

      // 5. Delete associated audit logs
      await tx.auditLog.deleteMany({ where: { dealId: id } });

      // 6. Delete deal itself (Prisma automatically disconnects many-to-many coBdms)
      await tx.deal.delete({ where: { id } });
    });

    return res.json({ message: `Deal ${deal.dealCode} deleted successfully.` });
  } catch (error) {
    console.error('Delete deal error:', error);
    return res.status(500).json({ error: error.message || 'Failed to delete deal.' });
  }
});

/**
 * POST /api/deals/:id/send-email-update
 * Send manual custom email notification to the customer with optional document attachments
 */
router.post('/:id/send-email-update', authenticateToken, async (req, res) => {
  try {
    const {
      subject,
      message,
      documentIds,
      attachAgreement,
      attachCertificates,
      event,
      serviceName,
      stepCompleted,
      stepStarted,
      hideNote,
    } = req.body;
    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { client: true, documents: true, services: true },
    });

    if (!deal) return res.status(404).json({ error: 'Deal not found.' });
    if (!deal.client?.email) return res.status(400).json({ error: 'Client has no email address configured.' });

    const isDeliverable =
      attachCertificates ||
      event === 'OPERATIONS_FINAL_DELIVERABLE' ||
      (subject && subject.toLowerCase().includes('deliverable'));

    if (isDeliverable && parseFloat(deal.pendingAmount || 0) > 0) {
      return res.status(400).json({
        error: `PART-PAYMENT LOCK: Pending amount of ₹${Number(deal.pendingAmount).toLocaleString('en-IN')} must be cleared by Accounts before final deliverables can be emailed to the client.`,
      });
    }
    const resolvedServiceName =
      serviceName ||
      (deal.services && deal.services.length > 0 ? deal.services.map((s) => s.serviceName).join(', ') : 'Service');

    let resolvedSubject = subject;
    if (isDeliverable) {
      if (!resolvedSubject) {
        resolvedSubject = `Final Deliverable Certificate(s): ${resolvedServiceName} - Deal #${deal.dealCode} | Corporate Mart`;
      } else if (!resolvedSubject.includes(resolvedServiceName)) {
        resolvedSubject = `Final Deliverable Certificate(s): ${resolvedServiceName} - ${resolvedSubject}`;
      }
    } else if (!resolvedSubject) {
      resolvedSubject = `Update Regarding Deal #${deal.dealCode} | Corporate Mart`;
    }

    const resolvedEvent = event || (isDeliverable ? 'OPERATIONS_FINAL_DELIVERABLE' : 'CUSTOM_UPDATE');
    const resolvedStepCompleted = stepCompleted !== undefined ? stepCompleted : (isDeliverable ? `Completed: ${resolvedServiceName}` : null);
    const resolvedStepStarted = stepStarted !== undefined ? stepStarted : (isDeliverable ? null : undefined);
    const resolvedHideNote = hideNote !== undefined ? hideNote : isDeliverable;

    const isLegalSender = req.user.role === 'LEGAL';

    await notifyCustomerStageChange({
      dealId: deal.id,
      event: resolvedEvent,
      customSubject: resolvedSubject,
      notes: message,
      serviceName: resolvedServiceName,
      stepCompleted: resolvedStepCompleted,
      stepStarted: resolvedStepStarted,
      hideNote: resolvedHideNote,
      documentIds,
      attachAgreement,
      attachCertificates,
      ...(isLegalSender ? { cc: 'ronakcorporatemart@gmail.com', replyTo: 'ronakcorporatemart@gmail.com' } : {}),
    });

    const docCountNote = documentIds?.length ? ` [Attached ${documentIds.length} document(s)]` : '';
    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'EMAIL_SENT_TO_CLIENT',
      remarks: `Manual email update dispatched to ${deal.client.email} by ${req.user.fullName}. Subject: "${resolvedSubject}"${docCountNote}`,
    });

    return res.json({ message: `Email successfully queued and sent to ${deal.client.email}.` });
  } catch (err) {
    console.error('Manual email update error:', err);
    return res.status(500).json({ error: err.message || 'Failed to send email update.' });
  }
});

/**
 * POST /api/deals/test-email
 * System testing endpoint to verify Microsoft Graph email connectivity
 */
router.post('/test-email', authenticateToken, async (req, res) => {
  try {
    const recipient = req.body.to || req.user.email;
    const subject = req.body.subject || 'Corporate Mart CRM - Status & Tranche Notification Test';

    const testHtml = buildStageEmailHtml({
      clientName: req.body.clientName || req.user.fullName || 'Valued Client',
      companyName: req.body.companyName || 'Corporate Mart Client Corp',
      dealCode: req.body.dealCode || 'CM-2026-0002',
      totalAmount: 20060,
      amountReceived: 10000,
      pendingAmount: 10060,
      stepCompleted: 'Account & Advance Payment Verification Completed',
      stepStarted: 'Legal Documentation & Drafting Started',
      description: 'Your advance payment has been reconciled and approved by the accounts department. Our legal compliance team has commenced drafting your ROC incorporation and registration documents.',
      remarks: 'All payment proofs and documentation verified. Zero discrepancies noted.',
      payments: [
        {
          trancheNumber: 1,
          amount: 10000,
          paymentDate: new Date(),
          paymentMode: 'IMPS/UPI',
          transactionReference: 'TXN891238910',
          status: 'VERIFIED',
        },
      ],
      services: ['Private Limited Company Incorporation', 'GST Registration & Filing', 'Trademark Application'],
      bdmName: req.user.fullName || 'Corporate Mart Account Manager',
      bdmPhone: req.user.phone || '+91 98765 43210',
      bdmEmail: req.user.email || 'Admin@corporate-mart.com',
    });

    await sendEmail({
      to: recipient,
      subject,
      html: testHtml,
    });

    return res.json({ success: true, message: `Test email successfully sent to ${recipient}` });
  } catch (err) {
    console.error('Test email failed:', err);
    return res.status(500).json({ error: err.message || 'Failed to send test email.' });
  }
});

/**
 * PATCH /api/deals/:id/receiving-account
 * Admin & BDM: Change the payment receiving account on a deal (and sync payment accountName & service GST).
 */
router.patch('/:id/receiving-account', authenticateToken, requireRoles('ADMIN', 'BDM'), async (req, res) => {
  try {
    const { receivingAccount } = req.body;
    const cleanAccount = String(receivingAccount || '').trim();
    if (!cleanAccount) {
      return res.status(400).json({ error: 'Receiving account name is required.' });
    }

    const existing = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: { services: true, payments: true, coBdms: { select: { id: true } } },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    if (
      req.user.role === 'BDM' &&
      existing.bdmId !== req.user.id &&
      !(existing.coBdms || []).some((cb) => cb.id === req.user.id)
    ) {
      return res.status(403).json({ error: 'You are only authorized to update receiving account on your own deals.' });
    }

    const previousAccount = existing.receivingAccount || 'Not Set';
    const isNonGst = ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(
      cleanAccount.toLowerCase()
    );

    await prisma.$transaction(async (tx) => {
      await tx.deal.update({
        where: { id: existing.id },
        data: { receivingAccount: cleanAccount },
      });

      await tx.payment.updateMany({
        where: { dealId: existing.id },
        data: { accountName: cleanAccount },
      });

      for (const svc of existing.services || []) {
        const nextGovtFee = isNonGst ? 0 : Math.round((Number(svc.serviceFee) || 0) * 0.18);
        await tx.dealService.update({
          where: { id: svc.id },
          data: { govtFee: nextGovtFee },
        });
      }

      await tx.auditLog.create({
        data: {
          dealId: existing.id,
          userId: req.user.id,
          action: 'RECEIVING_ACCOUNT_UPDATED',
          fromStage: existing.stage,
          toStage: existing.stage,
          remarks: `${req.user.role === 'ADMIN' ? 'Admin' : 'BDM'} ${req.user.fullName} changed receiving account from "${previousAccount}" to "${cleanAccount}".`,
        },
      });
    });

    let reallocatedInvoices = [];
    if (previousAccount.toLowerCase() !== cleanAccount.toLowerCase()) {
      try {
        const { reallocateInvoicesForDealAccountChange } = require('../lib/invoiceGenerator');
        const result = await reallocateInvoicesForDealAccountChange({
          dealId: existing.id,
          newAccount: cleanAccount,
          actorUserId: req.user.id,
        });
        reallocatedInvoices = result.reallocated || [];
      } catch (invErr) {
        console.error('Failed to reallocate invoices on receiving account change:', invErr.message);
      }
    }

    if (reallocatedInvoices.length > 0) {
      const summaryText = reallocatedInvoices
        .map((r) => `${r.releasedInvoiceNo} released → ${r.newInvoiceNo || 'reallocation failed'}`)
        .join(', ');
      await prisma.auditLog.create({
        data: {
          dealId: existing.id,
          userId: req.user.id,
          action: 'INVOICE_REALLOCATED',
          fromStage: existing.stage,
          toStage: existing.stage,
          remarks: `Invoices updated for account change to "${cleanAccount}": ${summaryText}.`,
        },
      }).catch(() => {});
    }

    const invoiceNote =
      reallocatedInvoices.length > 0
        ? ` Invoices updated: ${reallocatedInvoices
            .map((r) => `${r.releasedInvoiceNo} → ${r.newInvoiceNo || 'failed'}`)
            .join(', ')}.`
        : '';

    return res.json({
      success: true,
      receivingAccount: cleanAccount,
      reallocatedInvoices,
      message: `Receiving account updated to "${cleanAccount}".${invoiceNote}`,
    });
  } catch (err) {
    console.error('Update receiving account failed:', err);
    return res.status(500).json({ error: err.message || 'Failed to update receiving account.' });
  }
});

/**
 * PATCH /api/deals/:id/count-in-last-month
 * Admin-only: Move a deal and all its connected payments/services/achievements into a chosen date in last month.
 */
router.patch('/:id/count-in-last-month', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    const { id } = req.params;
    const { targetDate } = req.body || {};

    if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(targetDate).trim())) {
      return res.status(400).json({ error: 'A valid targetDate (YYYY-MM-DD) in last month is required.' });
    }

    const cleanDate = String(targetDate).trim();
    // Validate strictly within last month (Asia/Kolkata calendar)
    const nowIstStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const [curY, curM] = nowIstStr.split('-').map(Number);
    const prevM = curM === 1 ? 12 : curM - 1;
    const prevY = curM === 1 ? curY - 1 : curY;
    const lastDayOfPrevMonth = new Date(Date.UTC(prevY, prevM, 0)).getUTCDate();
    const minStr = `${prevY}-${String(prevM).padStart(2, '0')}-01`;
    const maxStr = `${prevY}-${String(prevM).padStart(2, '0')}-${String(lastDayOfPrevMonth).padStart(2, '0')}`;

    if (cleanDate < minStr || cleanDate > maxStr) {
      return res.status(400).json({
        error: `Selected date must be within last month (${minStr} to ${maxStr}).`,
      });
    }

    const existing = await prisma.deal.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    // Noon IST so the calendar date is identical in both IST and UTC
    const targetDt = new Date(`${cleanDate}T12:00:00+05:30`);

    const dealUpdateData = { createdAt: targetDt };
    const timestampFields = [
      'bdmHandoverAt',
      'accountsVerifiedAt',
      'legalVerifiedAt',
      'operationsStartedAt',
      'serviceCompletedAt',
      'finalDocsDeliveredAt',
      'rmHandoverAt',
      'closedAt',
    ];
    timestampFields.forEach((field) => {
      if (existing[field]) {
        dealUpdateData[field] = targetDt;
      }
    });

    const updatedDeal = await prisma.$transaction(async (tx) => {
      const updated = await tx.deal.update({
        where: { id },
        data: dealUpdateData,
      });

      await tx.payment.updateMany({
        where: { dealId: id, trancheNumber: 1 },
        data: { paymentDate: targetDt, createdAt: targetDt },
      });

      await tx.payment.updateMany({
        where: { dealId: id, trancheNumber: 1, verifiedAt: { not: null } },
        data: { verifiedAt: targetDt },
      });

      await tx.dealService.updateMany({
        where: { dealId: id },
        data: { createdAt: targetDt },
      });

      await tx.dealService.updateMany({
        where: { dealId: id, completedAt: { not: null } },
        data: { completedAt: targetDt },
      });

      await tx.auditLog.create({
        data: {
          dealId: id,
          userId: req.user.id,
          action: 'COUNT_IN_LAST_MONTH',
          remarks: `Admin ${req.user.fullName} moved deal #${existing.dealCode} and connected payments/services/achievements to ${cleanDate} (last month).`,
        },
      });

      return updated;
    });

    return res.json({
      message: `Deal #${existing.dealCode} and all connected payments/achievements moved to ${cleanDate}.`,
      deal: updatedDeal,
    });
  } catch (err) {
    console.error('Count in last month failed:', err);
    return res.status(500).json({ error: err.message || 'Failed to move deal to last month.' });
  }
});

async function markMatchingLeadsClosedWon({ lmsLeadId, clientPhone, clientEmail, companyName }) {
  try {
    if (lmsLeadId && typeof lmsLeadId === 'string') {
      await prisma.$executeRawUnsafe(
        `UPDATE "leads" SET "leadStatus" = 'CLOSED_WON', "updatedAt" = NOW() WHERE "id" = $1`,
        lmsLeadId
      );
    }

    const cleanPhoneDigits = String(clientPhone || '').replace(/\D/g, '');
    const phone10 = cleanPhoneDigits.length >= 10 ? cleanPhoneDigits.slice(-10) : '';
    const cleanEmail = String(clientEmail || '').trim().toLowerCase();
    const cleanCompany = String(companyName || '').trim().toLowerCase();

    const matchConditions = [];
    const matchParams = [];
    if (phone10.length === 10) {
      matchParams.push(phone10);
      matchConditions.push(`RIGHT(REGEXP_REPLACE(COALESCE("mobileNo", ''), '\\D', '', 'g'), 10) = $${matchParams.length}`);
    }
    if (cleanEmail) {
      matchParams.push(cleanEmail);
      matchConditions.push(`LOWER(TRIM(COALESCE("emailId", ''))) = $${matchParams.length}`);
    }
    if (cleanCompany) {
      matchParams.push(cleanCompany);
      matchConditions.push(`LOWER(TRIM(COALESCE("companyName", ''))) = $${matchParams.length}`);
    }

    if (matchConditions.length > 0) {
      await prisma.$executeRawUnsafe(
        `UPDATE "leads"
         SET "leadStatus" = 'CLOSED_WON', "updatedAt" = NOW()
         WHERE "leadStatus" NOT IN ('CLOSED_WON', 'CLOSED_LOST')
           AND (${matchConditions.join(' OR ')})`,
        ...matchParams
      );
    }
  } catch (leadErr) {
    console.warn('[Deals] Failed to mark matching LMS lead as CLOSED_WON:', leadErr.message);
  }
}

// -----------------------------------------------------------------------------
// POST /api/deals/:id/notify-created - Send deferred DEAL_CREATED client email & mark LMS lead won
// -----------------------------------------------------------------------------
router.post('/:id/notify-created', authenticateToken, requireRoles('BDM', 'ADMIN'), async (req, res) => {
  try {
    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: {
        client: true,
        payments: { where: { trancheNumber: 0 }, select: { id: true } },
      },
    });
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }
    const isPreCrmDeal = (deal.payments || []).length > 0;
    if (isPreCrmDeal) {
      return res.json({ skipped: true, reason: 'Pre-CRM deal' });
    }

    const priorDealsCount = await prisma.deal.count({
      where: { clientId: deal.clientId, id: { not: deal.id } },
    });
    const isRepeatClient = priorDealsCount > 0;

    let portalCredentials = null;
    if (!isRepeatClient && typeof provisionClientPortalAccount === 'function') {
      portalCredentials = await provisionClientPortalAccount({
        name: deal.client?.clientName,
        companyName: deal.client?.companyName,
        email: deal.client?.email,
        phone: deal.client?.phone,
      });
    }

    await notifyCustomerStageChange({
      dealId: deal.id,
      event: 'DEAL_CREATED',
      notes: `Deal ${deal.dealCode} initialized by BDM ${req.user.fullName} and forwarded to Accounts verification queue.`,
      isRepeatClient,
      portalCredentials,
    });

    await markMatchingLeadsClosedWon({
      lmsLeadId: req.body?.lmsLeadId,
      clientPhone: deal.client?.phone,
      clientEmail: deal.client?.email,
      companyName: deal.client?.companyName,
    });

    return res.json({ success: true });
  } catch (err) {
    console.warn('[Deals] Deferred notification warning:', err.message);
    return res.json({ success: false, warning: err.message });
  }
});

// -----------------------------------------------------------------------------
// POST /api/deals/:id/rm-review-reminder - RM sends "Application Under Review" email
// -----------------------------------------------------------------------------
router.post('/:id/rm-review-reminder', authenticateToken, requireRoles('RM', 'ADMIN'), async (req, res) => {
  try {
    const deal = await prisma.deal.findUnique({
      where: { id: req.params.id },
      include: {
        client: true,
        services: true,
      },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const clientEmail = (deal.client?.email || '').trim();
    if (!clientEmail || !clientEmail.includes('@')) {
      return res.status(400).json({ error: 'Client email address is missing or invalid on this deal.' });
    }

    const clientName = deal.client?.clientName || deal.client?.companyName || 'Valued Client';
    const companyName = deal.client?.companyName || deal.dealCode;
    const serviceNames = (deal.services || []).map((s) => s.serviceName).filter(Boolean);

    await sendEmail({
      to: clientEmail,
      subject: `Application Status Update: Under Review at Centers — ${companyName} (${deal.dealCode})`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #1e293b; font-size: 14px; line-height: 1.6; max-width: 600px;">
          <p>Dear <strong>${clientName}</strong>,</p>
          <p>Greetings from <strong>CorporateMart</strong>.</p>
          <p>We would like to assure you that your application for <strong>${companyName}</strong> (Reference: <strong>${deal.dealCode}</strong>) is currently <strong>under review at the respective centers / authorities</strong>.</p>
          ${
            serviceNames.length > 0
              ? `<p style="margin: 12px 0 6px;"><strong>Services in Progress:</strong></p>
                 <ul style="margin: 0 0 12px; padding-left: 18px; color: #334155;">
                   ${serviceNames.map((name) => `<li>${name}</li>`).join('')}
                 </ul>`
              : ''
          }
          <p>Our team is actively tracking the review process and will notify you immediately as soon as there is any update or approval from the center.</p>
          <p style="margin-top: 20px; color: #475569;">Warm regards,<br/><strong>Relationship Management Team</strong><br/>CorporateMart</p>
        </div>
      `,
    });

    await recordAuditLog({
      dealId: deal.id,
      userId: req.user.id,
      action: 'RM_REVIEW_REMINDER_SENT',
      fromStage: deal.stage,
      toStage: deal.stage,
      remarks: `RM ${req.user.fullName} sent "Application Under Review in Centers" reminder email to ${clientEmail}.`,
    });

    return res.json({
      message: `Reminder email sent to ${clientEmail}`,
      emailedTo: clientEmail,
    });
  } catch (error) {
    console.error('RM review reminder email error:', error);
    return res.status(500).json({ error: 'Failed to send reminder email.' });
  }
});

module.exports = router;
