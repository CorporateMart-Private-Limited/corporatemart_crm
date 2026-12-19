const express = require('express');
const path = require('path');
const router = express.Router();
const prisma = require('../lib/prisma');
const { getSignedUrl } = require('../lib/storage');

/**
 * Middleware: Authenticate server-to-server requests from the CorporateMart Client Portal
 */
function authenticateClientPortalKey(req, res, next) {
  if (!process.env.CLIENT_PORTAL_API_KEY) {
    try {
      require('dotenv').config({ path: path.join(__dirname, '../../.env') });
    } catch {}
  }
  const configuredKey = process.env.CLIENT_PORTAL_API_KEY;
  if (!configuredKey) {
    return res.status(503).json({ error: 'Client Portal API key is not configured on CRM server.' });
  }
  const providedKey = req.headers['x-crm-api-key'];
  if (!providedKey || providedKey !== configuredKey) {
    return res.status(401).json({ error: 'Unauthorized Client Portal request.' });
  }
  return next();
}

/**
 * Map internal CRM DealStage to Client-facing Queue (no RM stage exposed)
 */
function mapDealStageForClient(dealStage, serviceStatus) {
  const stage = String(dealStage || '').toUpperCase();
  const svcNorm = String(serviceStatus || '').toUpperCase();

  if (
    stage === 'STAGE_07_SERVICE_COMPLETED' ||
    stage === 'STAGE_08_FINAL_DOCS_DELIVERED' ||
    stage === 'STAGE_09_RM_HANDOVER' ||
    stage === 'CLOSED' ||
    svcNorm === 'COMPLETED'
  ) {
    return 'Completed';
  }
  if (stage === 'STAGE_06_OPERATIONS_PROCESSING') {
    return 'Operation Queue';
  }
  if (stage === 'STAGE_05_LEGAL_VERIFICATION' || stage === 'STAGE_05_LEGAL_REJECTED') {
    return 'Legal Queue';
  }
  return 'Account Queue';
}

/**
 * Map internal CRM DealService status to Client Portal case status
 */
function mapServiceStatusForClient(serviceStatus, dealStage) {
  const norm = (serviceStatus || 'PENDING').toUpperCase();
  const stage = String(dealStage || '').toUpperCase();
  if (
    norm === 'COMPLETED' ||
    stage === 'STAGE_07_SERVICE_COMPLETED' ||
    stage === 'STAGE_08_FINAL_DOCS_DELIVERED' ||
    stage === 'STAGE_09_RM_HANDOVER' ||
    stage === 'CLOSED'
  ) {
    return 'approved';
  }
  if (norm === 'QUERY_RAISED' || stage.includes('REJECTED')) {
    return 'pending_documents';
  }
  return 'in_review';
}

function buildStatusNote(svc, deal) {
  const clientStage = mapDealStageForClient(deal.stage, svc.status);
  const norm = (svc.status || 'PENDING').toUpperCase();
  const statusTextMap = {
    PENDING: 'Queued for processing',
    ASSIGNED: 'Assigned to specialist',
    IN_PROGRESS: 'Application preparation & processing in progress',
    GOVT_SUBMITTED: 'Submitted to government / regulatory authority',
    QUERY_RAISED: 'Clarification or additional document required',
    APPROVED: 'Approved by authority; final certificate pending',
    COMPLETED: 'Completed & deliverables ready',
  };

  const parts = [`Current Queue: ${clientStage}`, statusTextMap[norm] || 'In progress'];
  if (svc.govApplicationNumber) {
    parts.push(`Application / SRN: ${svc.govApplicationNumber}`);
  }
  if (svc.notes) {
    parts.push(svc.notes);
  }
  return parts.join(' • ');
}

function formatAssignee(userObj) {
  if (!userObj) return null;
  return {
    name: userObj.fullName || null,
    workEmail: userObj.workEmail || userObj.email || null,
  };
}

function mapDocumentCategory(documentType) {
  const t = String(documentType || '').toUpperCase();
  if (t === 'FINAL_DELIVERABLE_CERTIFICATE') return 'Deliverable Certificate';
  if (t === 'LEGAL_AGREEMENT') return 'Legal Agreement';
  return 'KYC Document';
}

/**
 * GET /api/client-portal/overview?email=...&phone=...
 * Returns safe client basic details, deals, service progression, KYC documents, timestamps, and assignees.
 */
router.get('/overview', authenticateClientPortalKey, async (req, res) => {
  try {
    const rawEmail = (req.query.email || '').trim();
    const rawPhone = (req.query.phone || '').trim();
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const corePhoneDigits = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : '';

    if (!rawEmail && !corePhoneDigits) {
      return res.status(400).json({ error: 'Either email or phone query parameter is required.' });
    }

    const clientFilters = [];
    if (rawEmail) {
      clientFilters.push({ email: { equals: rawEmail, mode: 'insensitive' } });
    }
    if (corePhoneDigits) {
      clientFilters.push({ phone: { endsWith: corePhoneDigits } });
    }

    const deals = await prisma.deal.findMany({
      where: {
        client: {
          OR: clientFilters,
        },
      },
      select: {
        id: true,
        dealCode: true,
        stage: true,
        totalAmount: true,
        amountReceived: true,
        pendingAmount: true,
        bdmHandoverAt: true,
        accountsVerifiedAt: true,
        legalVerifiedAt: true,
        operationsStartedAt: true,
        serviceCompletedAt: true,
        finalDocsDeliveredAt: true,
        closedAt: true,
        createdAt: true,
        updatedAt: true,
        client: {
          select: {
            id: true,
            companyName: true,
            clientName: true,
            email: true,
            phone: true,
            gstin: true,
            panNumber: true,
            city: true,
            state: true,
          },
        },
        bdm: {
          select: { fullName: true, phone: true, workEmail: true, email: true },
        },
        assignedAccountsUser: {
          select: { fullName: true, workEmail: true, email: true },
        },
        accountsVerifiedBy: {
          select: { fullName: true, workEmail: true, email: true },
        },
        assignedLegalUser: {
          select: { fullName: true, workEmail: true, email: true },
        },
        legalVerifiedBy: {
          select: { fullName: true, workEmail: true, email: true },
        },
        services: {
          select: {
            id: true,
            serviceName: true,
            status: true,
            govApplicationNumber: true,
            targetCompletionDate: true,
            completedAt: true,
            notes: true,
            createdAt: true,
            updatedAt: true,
            assignedOpsUser: {
              select: { fullName: true, workEmail: true, email: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        documents: {
          select: {
            id: true,
            title: true,
            fileName: true,
            fileUrl: true,
            documentType: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!deals || deals.length === 0) {
      return res.json({
        success: true,
        client: null,
        deals: [],
        services: [],
        documents: [],
      });
    }

    const primaryClient = deals[0].client;
    const services = [];
    const documents = [];

    for (const deal of deals) {
      const accountsAssignee = formatAssignee(deal.accountsVerifiedBy || deal.assignedAccountsUser);
      const legalAssignee = formatAssignee(deal.legalVerifiedBy || deal.assignedLegalUser);
      const bdmAssignee = formatAssignee(deal.bdm);

      (deal.services || []).forEach((svc, idx) => {
        const clientStage = mapDealStageForClient(deal.stage, svc.status);
        const opsAssignee = formatAssignee(svc.assignedOpsUser);

        services.push({
          id: svc.id,
          caseId: `${deal.dealCode}-${idx + 1}`,
          dealCode: deal.dealCode,
          dealStage: deal.stage,
          clientStage,
          companyName: deal.client?.companyName || primaryClient?.companyName || '',
          serviceName: svc.serviceName,
          status: mapServiceStatusForClient(svc.status, deal.stage),
          rawStatus: svc.status,
          statusNote: buildStatusNote(svc, deal),
          govApplicationNumber: svc.govApplicationNumber || null,
          targetCompletionDate: svc.targetCompletionDate,
          completedAt: svc.completedAt,
          createdAt: deal.createdAt || svc.createdAt,
          updatedAt: svc.updatedAt,
          timestamps: {
            dealCreatedAt: deal.createdAt,
            bdmHandoverAt: deal.bdmHandoverAt,
            accountsVerifiedAt: deal.accountsVerifiedAt,
            legalVerifiedAt: deal.legalVerifiedAt,
            operationsStartedAt: deal.operationsStartedAt,
            serviceCompletedAt: svc.completedAt || deal.serviceCompletedAt,
            finalDocsDeliveredAt: deal.finalDocsDeliveredAt,
            updatedAt: svc.updatedAt || deal.updatedAt,
          },
          assignments: {
            bdm: bdmAssignee,
            accounts: accountsAssignee,
            legal: legalAssignee,
            operations: opsAssignee,
          },
          bdmName: bdmAssignee?.name || null,
          bdmPhone: deal.bdm?.phone || null,
          bdmEmail: bdmAssignee?.workEmail || null,
        });
      });

      const dealDocs = await Promise.all(
        (deal.documents || []).map(async (doc) => {
          let downloadUrl = null;
          if (doc.fileUrl) {
            try {
              downloadUrl = await getSignedUrl(doc.fileUrl, 3600);
            } catch {
              downloadUrl = null;
            }
          }
          return {
            id: doc.id,
            dealCode: deal.dealCode,
            companyName: deal.client?.companyName || '',
            title: doc.title || doc.fileName || doc.documentType || 'KYC Document',
            fileName: doc.fileName,
            documentType: doc.documentType,
            category: mapDocumentCategory(doc.documentType),
            downloadUrl,
            createdAt: doc.createdAt,
          };
        })
      );
      documents.push(...dealDocs);
    }

    return res.json({
      success: true,
      client: primaryClient,
      deals: deals.map((d) => ({
        id: d.id,
        dealCode: d.dealCode,
        stage: mapDealStageForClient(d.stage),
        rawStage: d.stage,
        totalAmount: Number(d.totalAmount || 0),
        amountReceived: Number(d.amountReceived || 0),
        pendingAmount: Number(d.pendingAmount || 0),
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      })),
      services,
      documents,
    });
  } catch (error) {
    console.error('[ClientPortal API] Error fetching overview:', error);
    return res.status(500).json({ error: error.message || 'Failed to fetch CRM client overview.' });
  }
});

module.exports = router;
