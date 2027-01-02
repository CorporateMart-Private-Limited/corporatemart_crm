const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const ExcelJS = require('exceljs');
const prisma = require('../lib/prisma');
const { archiveDeletedRecord } = require('../lib/deletedRecords');
const { uploadFile, getSignedUrl, BUCKET_NAME, supabase } = require('../lib/storage');
const { authenticateToken, requireRoles } = require('../middleware/auth');
const { sendLmsEnquiryEmail, sendLmsFollowUpEmail, sendLmsLostEmail } = require('../lib/emailService');

// -----------------------------------------------------------------------------
// MULTER CONFIGURATION FOR QUOTATION UPLOAD (PDF & WORD ONLY)
// -----------------------------------------------------------------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const validExts = ['.pdf', '.doc', '.docx'];
    if (validExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid file format (${ext}). Only PDF (.pdf) and Word (.doc, .docx) quotation documents are allowed.`));
    }
  },
});

// -----------------------------------------------------------------------------
// LEAD MANAGEMENT SYSTEM (LMS) CONFIGURATION & MASTER LISTS
// -----------------------------------------------------------------------------
const LEADERS_LIST = [
  'Jayesh Rohit',
  'Yash Rathod',
  'Management',
];

const BDMS_LIST = [
  'Sarika Jayesh',
  'Jayesh Rohit',
  'Neel Boda',
  'Krishna Parmar',
  'Mauli Koshti',
  'Vishishta Dixit',
  'Mitali Shah',
  'Akash Rawal',
  'Darshak Fichadiya',
  'Manish Chauhan',
  'Vairagi Shah',
  'Pandya Parimal',
  'Rathod Mehul',
  'Yash Rathod',
  'Pankaj Solanki',
  'Rishi Hemnani',
  'Vinay Raj',
  'Himanshu Goswami',
  'Jimit Panchal',
];

const BDM_LEADER_MAP = {
  'Sarika Jayesh': 'Jayesh Rohit',
  'Jayesh Rohit': 'Jayesh Rohit',
  'Neel Boda': 'Jayesh Rohit',
  'Krishna Parmar': 'Vishishta Dixit',
  'Mauli Koshti': 'Vishishta Dixit',
  'Vishishta Dixit': 'Vishishta Dixit',
  'Mitali Shah': 'Vishishta Dixit',
  'Akash Rawal': 'Jayesh Rohit',
  'Darshak Fichadiya': 'Yash Rathod',
  'Manish Chauhan': 'Vishishta Dixit',
  'Vairagi Shah': 'Yash Rathod',
  'Pandya Parimal': 'Vishishta Dixit',
  'Rathod Mehul': 'Yash Rathod',
  'Yash Rathod': 'Yash Rathod',
  'Pankaj Solanki': 'Yash Rathod',
  'Rishi Hemnani': 'Yash Rathod',
  'Vinay Raj': 'Vishishta Dixit',
  'Himanshu Goswami': 'Vishishta Dixit',
  'Jimit Panchal': 'Vishishta Dixit',
  'Krishna Khamar': 'Vishishta Dixit',
  'Hitanshu Shrimali': 'Vishishta Dixit',
  'Riya Sejpal': 'Yash Rathod',
  'Stuti Pandya': 'Jayesh Rohit',
  'Rishikumar Patel': 'Jayesh Rohit',
  'Jeeten Shahani': 'Jayesh Rohit',
  'Jaimin Amin': 'Yash Rathod',
  'Avhade Ashutosh': 'Jayesh Rohit',
};

const BDM_TARGET_MAP = {
  'Sarika Jayesh': 180000,
  'Jayesh Rohit': 240000,
  'Neel Boda': 200000,
  'Krishna Parmar': 160000,
  'Mauli Koshti': 100000,
  'Vishishta Dixit': 240000,
  'Mitali Shah': 80000,
  'Akash Rawal': 2000,
  'Darshak Fichadiya': 60000,
  'Manish Chauhan': 140000,
  'Vairagi Shah': 280000,
  'Pandya Parimal': 140000,
  'Rathod Mehul': 112000,
  'Yash Rathod': 300000,
  'Pankaj Solanki': 200000,
  'Rishi Hemnani': 120000,
  'Vinay Raj': 62500,
  'Himanshu Goswami': 57500,
  'Jimit Panchal': 120000,
  'Krishna Khamar': 69000,
  'Hitanshu Shrimali': 105000,
  'Riya Sejpal': 60000,
  'Riya Sejap': 60000,
  'Stuti Pandya': 60000,
  'Rishikumar Patel': 105000,
  'Jeeten Shahani': 105000,
  'Jaimin Amin': 69000,
  'Avhade Ashutosh': 90000,
};

function getCanonicalBdmName(rawName) {
  if (!rawName) return '';
  const trimmed = String(rawName).replace(/\s*\([^)]*\)/g, '').trim();
  if (!trimmed || trimmed === '-- None (Single BDM) --') return '';
  const lower = trimmed.toLowerCase();
  const matchedLeader = LEADERS_LIST.find((l) => l.toLowerCase() === lower);
  if (matchedLeader) return matchedLeader;
  const matchedBdm = BDMS_LIST.find((b) => b.toLowerCase() === lower);
  if (matchedBdm) return matchedBdm;
  return trimmed
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

const CLOSER_STATUS_LIST = [
  'Self Closer',
  'Lead Sharing',
];

const CLIENT_STATUS_LIST = [
  'Hot',
  'Warm',
  'Lost',
];

const SOURCING_STATUS_LIST = [
  'Dialer',
  'Mail',
  'Rohit Lead',
  'CA/Consultant',
  'Self Sourcing',
];

const MEETING_STATUS_LIST = [
  'Google/Team Meet',
  'Conference Call',
  'Document Received',
  'Physical Meeting',
];

const LEAD_STAGES_LIST = [
  'OPEN',
  'FOLLOW_UP',
  'MEETING_SCHEDULED',
  'DOCUMENT_COLLECTED',
  'CLOSED_WON',
  'CLOSED_LOST',
];

const EXACT_10_DIGIT_PHONE_REGEX = /^[6-9]\d{9}$/;

/**
 * Validates phone numbers with or without international country code (+91, +1, +971, etc.)
 */
function validateLeadPhoneNumber(mobileNo) {
  if (!mobileNo || typeof mobileNo !== 'string') {
    return { valid: false, error: 'Mobile Number is mandatory. Please provide a valid mobile number.' };
  }
  const cleanPhone = mobileNo.trim();
  const digits = cleanPhone.replace(/\D/g, '');

  if (digits.length < 8 || digits.length > 15) {
    return { valid: false, error: 'Invalid mobile number. Please check country code and number (must be 8-15 digits).' };
  }

  // If Indian number (+91 or 10 digits without +)
  if (cleanPhone.startsWith('+91') || (!cleanPhone.startsWith('+') && digits.length === 10)) {
    const indianDigits = cleanPhone.startsWith('+91') ? digits.slice(2) : digits;
    if (indianDigits.length !== 10 || !/^[6-9]\d{9}$/.test(indianDigits)) {
      return { valid: false, error: 'Invalid Indian mobile number. Must be 10 digits starting with 6, 7, 8, or 9.' };
    }
  }

  return { valid: true, cleanPhone, digits };
}

/**
 * Access Control Helper: Checks if a user has permission to access a specific lead
 */
function userCanAccessLead(lead, user) {
  if (!user || !lead) return false;
  if (user.role === 'ADMIN') return true;

  const userName = (user.fullName || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
  const bdm1 = (lead.bdmName1 || '').toLowerCase();
  const bdm2 = (lead.bdmName2 || '').toLowerCase();
  const leader = (lead.leaderName || '').toLowerCase();
  const isCreator = lead.createdById === user.id;

  if (isCreator) return true;
  if (bdm1 && (bdm1.includes(userName) || userName.includes(bdm1))) return true;
  if (bdm2 && (bdm2.includes(userName) || userName.includes(bdm2))) return true;

  // Leaders can ONLY access team member leads if closerStatus is 'Lead Sharing'!
  // A leader will NOT get the lead which are self close.
  const isLeadSharing = (lead.closerStatus || '').toUpperCase().includes('LEAD SHARING');
  if (isLeadSharing) {
    if (leader && (leader.includes(userName) || userName.includes(leader))) return true;
    const bdm1Key = Object.keys(BDM_LEADER_MAP).find((b) => b.toLowerCase() === bdm1);
    if (bdm1Key && BDM_LEADER_MAP[bdm1Key]) {
      const ldrClean = BDM_LEADER_MAP[bdm1Key].toLowerCase();
      if (ldrClean.includes(userName) || userName.includes(ldrClean)) return true;
    }
  }

  return false;
}

/**
 * Date Validation Helper: Validates that a date is not strictly in the past (before today in IST)
 */
function toIstDateStr(val) {
  if (!val) return null;
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getLeadOverdueStatus(lead, todayStrOverride = null) {
  if (!lead) return { isOverdue: false, daysOverdue: 0, targetDateStr: null };
  const stage = (lead.leadStatus || 'OPEN').toUpperCase();
  const cs = (lead.clientStatus || 'warm').toLowerCase();
  if (stage === 'CLOSED_WON' || stage === 'CLOSED_LOST' || cs === 'lost' || cs === 'closed') {
    return { isOverdue: false, daysOverdue: 0, targetDateStr: null };
  }

  const todayStr = todayStrOverride || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const candidateDates = [];
  let fus = [];
  if (Array.isArray(lead.followUps)) fus = lead.followUps;
  else if (typeof lead.followUps === 'string') {
    try { fus = JSON.parse(lead.followUps); } catch {}
  }
  if (Array.isArray(fus) && fus.length > 0) {
    const sorted = [...fus].sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : (a.addedAt ? new Date(a.addedAt).getTime() : 0);
      const db = b.date ? new Date(b.date).getTime() : (b.addedAt ? new Date(b.addedAt).getTime() : 0);
      return db - da;
    });
    const latestFu = sorted[0];
    if (latestFu && latestFu.date && (latestFu.status || '').toLowerCase() !== 'closed' && (latestFu.status || '').toLowerCase() !== 'lost') {
      const dStr = toIstDateStr(latestFu.date);
      if (dStr) candidateDates.push(dStr);
    }
  }
  if (lead.nextFollowUpDate) {
    const nfuStr = toIstDateStr(lead.nextFollowUpDate);
    if (nfuStr) candidateDates.push(nfuStr);
  }
  if (lead.meetingDate) {
    const mdStr = toIstDateStr(lead.meetingDate);
    if (mdStr) candidateDates.push(mdStr);
  }

  if (candidateDates.length === 0) return { isOverdue: false, daysOverdue: 0, targetDateStr: null };

  // Use the LATEST scheduled action date so a future follow-up supersedes older meeting/follow-up dates
  const targetDateStr = [...candidateDates].sort().pop();
  if (targetDateStr && targetDateStr < todayStr) {
    const daysOverdue = Math.max(1, Math.floor((new Date(todayStr).getTime() - new Date(targetDateStr).getTime()) / (1000 * 60 * 60 * 24)));
    return { isOverdue: true, daysOverdue, targetDateStr };
  }
  return { isOverdue: false, daysOverdue: 0, targetDateStr };
}

function isBeforeToday(dateInput) {
  if (!dateInput) return false;
  let dateStr = '';
  if (typeof dateInput === 'string') {
    dateStr = dateInput.includes('T') ? dateInput.split('T')[0] : dateInput.trim();
  } else if (dateInput instanceof Date) {
    dateStr = dateInput.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return false;
  const targetDateOnly = dateStr.substring(0, 10);
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return targetDateOnly < todayStr;
}

// -----------------------------------------------------------------------------
// AUTOMATIC TABLE INITIALIZATION (PostgreSQL) & SHORT-TTL RESPONSE CACHES
// -----------------------------------------------------------------------------
let tableReady = false; // Ensures columns & partial unique index are verified once per cold start
const leadsCache = new Map();
const LEADS_CACHE_TTL_MS = 15000;
const leadNotifCache = new Map();
const LEAD_NOTIF_CACHE_TTL_MS = 15000;
function invalidateLeadsCaches() {
  leadsCache.clear();
  leadNotifCache.clear();
}
async function ensureLeadsTable() {
  if (tableReady) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "leads" (
        "id" TEXT PRIMARY KEY,
        "companyName" TEXT NOT NULL,
        "directorName" TEXT,
        "mobileNo" TEXT NOT NULL,
        "emailId" TEXT,
        "leaderName" TEXT NOT NULL,
        "bdmName1" TEXT NOT NULL,
        "bdmName2" TEXT,
        "closerStatus" TEXT NOT NULL,
        "sourcingStatus" TEXT NOT NULL,
        "meetingStatus" TEXT NOT NULL,
        "meetingDate" TIMESTAMP(3),
        "clientStatus" TEXT NOT NULL DEFAULT 'Warm',
        "expectedDateOfCloser" TIMESTAMP(3),
        "leadStatus" TEXT NOT NULL DEFAULT 'OPEN',
        "dealValue" DECIMAL(12, 2),
        "remarks" TEXT,
        "quotationFileUrl" TEXT,
        "quotationFileName" TEXT,
        "quotationFileSize" INTEGER,
        "createdById" TEXT,
        "followUps" JSONB DEFAULT '[]'::jsonb,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Ensure columns exist on previously created tables
    await prisma.$executeRawUnsafe(`
      DO $$ 
      BEGIN 
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "quotationFileUrl" TEXT;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "quotationFileName" TEXT;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "quotationFileSize" INTEGER;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "meetingProofUrl" TEXT;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "meetingProofName" TEXT;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "meetingProofSize" INTEGER;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "documentReceived" TEXT DEFAULT 'NO';
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "receivedDocUrl" TEXT;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "receivedDocName" TEXT;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "receivedDocSize" INTEGER;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "clientStatus" TEXT DEFAULT 'Warm';
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "meetingDate" TIMESTAMP(3);
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "followUps" JSONB DEFAULT '[]'::jsonb;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "nextFollowUpDate" TIMESTAMP(3);
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          UPDATE "leads"
          SET "nextFollowUpDate" = (
            SELECT (elem->>'date')::timestamp
            FROM jsonb_array_elements("followUps") AS elem
            WHERE elem->>'date' IS NOT NULL AND elem->>'date' != ''
            ORDER BY (elem->>'date')::timestamp DESC
            LIMIT 1
          )
          WHERE "nextFollowUpDate" IS NULL AND "followUps" IS NOT NULL AND jsonb_array_length("followUps") > 0;
        EXCEPTION WHEN OTHERS THEN END;
        BEGIN
          UPDATE "leads"
          SET "nextFollowUpDate" = COALESCE("meetingDate", "expectedDateOfCloser", "createdAt")
          WHERE "nextFollowUpDate" IS NULL;
        EXCEPTION WHEN OTHERS THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "reassignmentHistory" JSONB DEFAULT '[]'::jsonb;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "parentLeadId" TEXT;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "lastFollowUpEmailDate" TEXT;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "lostEmailSentCount" INTEGER DEFAULT 0;
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          ALTER TABLE "leads" ADD COLUMN "lastLostEmailSentAt" TIMESTAMP(3);
        EXCEPTION WHEN duplicate_column THEN END;
        BEGIN
          UPDATE "leads" SET "clientStatus" = 'Hot' WHERE UPPER("clientStatus") = 'HOT';
          UPDATE "leads" SET "clientStatus" = 'Warm' WHERE UPPER("clientStatus") = 'WARM';
          UPDATE "leads" SET "clientStatus" = 'Lost' WHERE UPPER("clientStatus") = 'LOST';
        EXCEPTION WHEN OTHERS THEN END;
      END $$;
    `);

    // Ensure lead_notifications table exists for revocation and assignment alerts
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "lead_notifications" (
        "id" TEXT PRIMARY KEY,
        "targetBdmName" TEXT NOT NULL,
        "targetUserId" TEXT,
        "title" TEXT NOT NULL,
        "message" TEXT NOT NULL,
        "type" TEXT NOT NULL,
        "leadId" TEXT,
        "companyName" TEXT,
        "reason" TEXT,
        "isRead" BOOLEAN DEFAULT false,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    try {
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_lead_notif_target" ON "lead_notifications"("targetBdmName")
      `);
    } catch (e) {
      // Index might already exist
    }

    try {
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_lead_notif_created" ON "lead_notifications"("createdAt" DESC)
      `);
    } catch (e) {
      // Index might already exist
    }

    // Ensure overdue_leads_pool table exists for 1-day-overdue released leads
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "overdue_leads_pool" (
        "id" TEXT PRIMARY KEY,
        "originalLeadId" TEXT UNIQUE NOT NULL,
        "companyName" TEXT,
        "contactPerson" TEXT,
        "mobileNo" TEXT,
        "emailId" TEXT,
        "city" TEXT,
        "state" TEXT,
        "businessType" TEXT,
        "serviceName" TEXT,
        "dealValue" DECIMAL(12, 2),
        "clientStatus" TEXT,
        "leadStatus" TEXT,
        "meetingStatus" TEXT,
        "meetingDate" TIMESTAMPTZ,
        "meetingProofUrl" TEXT,
        "documentReceived" TEXT,
        "receivedDocUrl" TEXT,
        "sourcingStatus" TEXT,
        "closerStatus" TEXT,
        "expectedClosureDate" TIMESTAMPTZ,
        "nextFollowUpDate" TIMESTAMPTZ,
        "lastFollowUpDate" TEXT,
        "daysOverdueAtRemoval" INTEGER DEFAULT 1,
        "sourceBdmId" TEXT,
        "sourceBdmName" TEXT,
        "sourceBdmName2" TEXT,
        "sourceLeaderName" TEXT,
        "isQualifiedProspect" BOOLEAN DEFAULT FALSE,
        "originalCreatedAt" TIMESTAMPTZ,
        "removedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
        "resurfacedAt" TIMESTAMPTZ,
        "resurfacedToLeadId" TEXT,
        "rawPayload" JSONB
      )
    `);

    try {
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "idx_overdue_pool_status" ON "overdue_leads_pool"("status")`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "idx_overdue_pool_source_bdm" ON "overdue_leads_pool"("sourceBdmName")`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "idx_overdue_pool_created" ON "overdue_leads_pool"("originalCreatedAt" DESC)`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "idx_overdue_pool_prospect" ON "overdue_leads_pool"("isQualifiedProspect")`);
    } catch (e) {
      // Indexes might already exist
    }

    try {
      await prisma.$executeRawUnsafe(`
        DROP INDEX IF EXISTS "idx_leads_mobile_no_unique"
      `);
      await prisma.$executeRawUnsafe(`
        DROP INDEX IF EXISTS "leads_mobileNo_key"
      `);
      await prisma.$executeRawUnsafe(`
        DROP INDEX IF EXISTS "leads_companyName_key"
      `);
      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "idx_leads_mobile_primary_unique" ON "leads"("mobileNo") WHERE "parentLeadId" IS NULL
      `);
    } catch (e) {
      // Index might already exist
    }

    try {
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "hotMarkedAt" TIMESTAMPTZ;
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "warmMarkedAt" TIMESTAMPTZ;
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "overdue_leads_pool" ADD COLUMN IF NOT EXISTS "removalReason" TEXT DEFAULT 'WARM_EXPIRED_11D';
      `);
    } catch (e) {
      // Columns might already exist
    }

    try {
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "leaderName" TEXT;
      `);
    } catch (e) {
      // Column might already exist
    }

    tableReady = true;
  } catch (err) {
    console.error('[LMS] Warning: Could not ensure leads table via raw SQL:', err.message);
  }
}

// -----------------------------------------------------------------------------
// GET /api/leads/meta - Returns Master Configuration Lists
// -----------------------------------------------------------------------------
router.get('/meta', authenticateToken, (req, res) => {
  return res.json({
    leaders: LEADERS_LIST,
    bdms: BDMS_LIST,
    closerStatuses: CLOSER_STATUS_LIST,
    clientStatuses: CLIENT_STATUS_LIST,
    sourcingStatuses: SOURCING_STATUS_LIST,
    meetingStatuses: MEETING_STATUS_LIST,
    leadStages: LEAD_STAGES_LIST,
  });
});

// -----------------------------------------------------------------------------
// POST /api/leads/quotation-excel - Fill QUOTATION.xlsx template & download
// -----------------------------------------------------------------------------
router.post('/quotation-excel', authenticateToken, requireRoles('BDM', 'ADMIN'), async (req, res) => {
  try {
    const {
      date,
      companyName,
      address,
      city,
      state,
      gstApplicable,
      gstNumber,
      roundOff,
      services = [],
    } = req.body || {};

    const templatePath = path.join(__dirname, '../../QUOTATION.xlsx');
    if (!fs.existsSync(templatePath)) {
      return res.status(404).json({ error: 'Quotation template (QUOTATION.xlsx) not found on server.' });
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(templatePath);
    const ws = workbook.getWorksheet('Sheet1') || workbook.worksheets[0];

    const todayStr =
      date ||
      new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });

    ws.getCell('D3').value = todayStr;
    ws.getCell('A7').value = (companyName || '').trim();
    ws.getCell('A8').value = [address, city].map((v) => (v || '').trim()).filter(Boolean).join(', ');
    ws.getCell('A9').value = `State  :   ${(state || '').trim()}`;
    ws.getCell('A11').value = `GST :  ${gstApplicable && gstNumber ? gstNumber.trim() : 'N/A'}`;

    const cleanServices = Array.isArray(services) ? services.filter((s) => s && s.serviceName) : [];
    const maxTemplateRows = 7; // Rows 13..19 in QUOTATION.xlsx
    let subtotal = 0;
    let totalGst = 0;

    for (let i = 0; i < maxTemplateRows; i++) {
      const rowNum = 13 + i;
      const svc = cleanServices[i];
      if (svc) {
        const qty = Math.max(1, Number(svc.quantity) || 1);
        const price = Number(svc.price) || 0;
        const lineAmt = qty * price;
        subtotal += lineAmt;
        totalGst += Number(svc.gst) || 0;

        ws.getCell(`A${rowNum}`).value = qty;
        ws.getCell(`B${rowNum}`).value = String(svc.serviceName).trim();
        ws.getCell(`D${rowNum}`).value = lineAmt;
      } else {
        ws.getCell(`A${rowNum}`).value = null;
        ws.getCell(`B${rowNum}`).value = null;
        ws.getCell(`D${rowNum}`).value = null;
      }
    }

    // If more than 7 services, add remaining into total as well
    if (cleanServices.length > maxTemplateRows) {
      for (let i = maxTemplateRows; i < cleanServices.length; i++) {
        const svc = cleanServices[i];
        const qty = Math.max(1, Number(svc.quantity) || 1);
        subtotal += qty * (Number(svc.price) || 0);
        totalGst += Number(svc.gst) || 0;
      }
    }

    const roundOffVal = Number(roundOff) || 0;
    const grandTotal = subtotal + totalGst + roundOffVal;

    ws.getCell('D20').value = subtotal;
    ws.getCell('A21').value = '    GST';
    ws.getCell('D21').value = totalGst;
    ws.getCell('D22').value = roundOffVal;
    ws.getCell('D23').value = grandTotal;

    const buffer = await workbook.xlsx.writeBuffer();
    const safeName = (companyName || 'Client').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Quotation_${safeName}.xlsx"`);
    return res.send(Buffer.from(buffer));
  } catch (error) {
    console.error('[LMS] Generate quotation excel error:', error);
    return res.status(500).json({ error: error.message || 'Failed to generate quotation Excel.' });
  }
});

// -----------------------------------------------------------------------------
// FOLLOW-UP & LOST FEEDBACK EMAIL SCHEDULER
// -----------------------------------------------------------------------------
const isLeadLostStatus = (lead) => {
  const cs = (lead?.clientStatus || '').trim().toLowerCase();
  const ls = (lead?.leadStatus || '').trim().toUpperCase();
  return cs === 'lost' || ls === 'CLOSED_LOST';
};

async function findBdmUserForLead(lead, fallbackUser = null) {
  const targetBdmName = (lead?.bdmName1 || fallbackUser?.fullName || '').trim();
  if (!targetBdmName && !fallbackUser?.id) return fallbackUser || null;
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        ...(fallbackUser?.id ? [{ id: fallbackUser.id }] : []),
        ...(targetBdmName ? [{ fullName: { equals: targetBdmName, mode: 'insensitive' } }] : []),
      ],
    },
    select: { fullName: true, phone: true, email: true, workEmail: true },
  });
  return user || fallbackUser || null;
}

async function dispatchInitialLostEmailIfNeeded({ previousLead, updatedLead, fallbackUser } = {}) {
  try {
    if (!updatedLead || !isLeadLostStatus(updatedLead)) return false;
    if (previousLead && isLeadLostStatus(previousLead)) return false;
    if (Number(updatedLead.lostEmailSentCount || 0) >= 4) return false;

    const bdmUser = await findBdmUserForLead(updatedLead, fallbackUser);
    const ok = await sendLmsLostEmail({ lead: updatedLead, bdmUser });
    if (ok) {
      await prisma.$executeRawUnsafe(
        `UPDATE "leads"
         SET "lostEmailSentCount" = COALESCE("lostEmailSentCount", 0) + 1,
             "lastLostEmailSentAt" = NOW()
         WHERE "id" = $1`,
        updatedLead.id
      );
    }
    return ok;
  } catch (err) {
    console.error('[LMS] Initial lost email dispatch warning:', err.message);
    return false;
  }
}

let lastFollowUpSweepAt = 0;
let followUpSweepInFlight = false;

async function processTodayFollowUpEmails({ force = false } = {}) {
  const now = Date.now();
  if (!force && (followUpSweepInFlight || now - lastFollowUpSweepAt < 30 * 60 * 1000)) {
    return { skipped: true };
  }
  followUpSweepInFlight = true;
  lastFollowUpSweepAt = now;

  try {
    await ensureLeadsTable();
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    const candidateLeads = await prisma.$queryRawUnsafe(
      `SELECT * FROM "leads"
       WHERE "emailId" IS NOT NULL AND TRIM("emailId") != ''
         AND COALESCE("leadStatus", 'OPEN') NOT IN ('CLOSED_WON', 'CLOSED_LOST')
         AND LOWER(COALESCE("clientStatus", 'Warm')) NOT IN ('lost', 'closed')
         AND COALESCE("lastFollowUpEmailDate", '') != $1`,
      todayStr
    );

    if (!candidateLeads || candidateLeads.length === 0) {
      return { checked: 0, sent: 0, date: todayStr };
    }

    const bdmUsers = await prisma.user.findMany({
      where: { role: 'BDM', isActive: true },
      select: { id: true, fullName: true, phone: true, email: true, workEmail: true },
    });

    const bdmByName = new Map();
    for (const u of bdmUsers) {
      const clean = (u.fullName || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
      if (clean) bdmByName.set(clean, u);
    }

    let sentCount = 0;
    for (const lead of candidateLeads) {
      const status = getLeadOverdueStatus(lead, todayStr);
      if (status.targetDateStr === todayStr) {
        const bdmKey = (lead.bdmName1 || '').trim().toLowerCase();
        const bdmUser = bdmByName.get(bdmKey) || null;
        const ok = await sendLmsFollowUpEmail({ lead, bdmUser });
        if (ok) {
          await prisma.$executeRawUnsafe(
            `UPDATE "leads" SET "lastFollowUpEmailDate" = $1 WHERE "id" = $2`,
            todayStr,
            lead.id
          );
          sentCount++;
        }
      }
    }

    // Lost Lead 10-day interval hammering (1 immediate + 3 follow-ups = max 4 times total per Lost lead)
    const lostCandidates = await prisma.$queryRawUnsafe(
      `SELECT * FROM "leads"
       WHERE "emailId" IS NOT NULL AND TRIM("emailId") != ''
         AND (LOWER(COALESCE("clientStatus", '')) = 'lost' OR COALESCE("leadStatus", '') = 'CLOSED_LOST')
         AND COALESCE("lostEmailSentCount", 0) < 4
         AND (
           "lastLostEmailSentAt" IS NULL
           OR "lastLostEmailSentAt" <= NOW() - INTERVAL '10 days'
         )`
    );

    let lostSentCount = 0;
    for (const lead of lostCandidates || []) {
      const bdmKey = (lead.bdmName1 || '').trim().toLowerCase();
      const bdmUser = bdmByName.get(bdmKey) || null;
      const ok = await sendLmsLostEmail({ lead, bdmUser });
      if (ok) {
        await prisma.$executeRawUnsafe(
          `UPDATE "leads"
           SET "lostEmailSentCount" = COALESCE("lostEmailSentCount", 0) + 1,
               "lastLostEmailSentAt" = NOW()
           WHERE "id" = $1`,
          lead.id
        );
        lostSentCount++;
      }
    }

    return { checked: candidateLeads.length, sent: sentCount, lostSent: lostSentCount, date: todayStr };
  } catch (err) {
    console.error('[LMS] Follow-up email sweep error:', err.message);
    return { error: err.message };
  } finally {
    followUpSweepInFlight = false;
  }
}

let lastOverduePoolSweepAt = 0;
let overduePoolSweepInFlight = false;

function isLeadQualifiedProspectServer(lead) {
  if (!lead) return false;
  const ms = String(lead.meetingStatus || '').toLowerCase().trim();
  const hasMeetingWithProof = ms === 'meeting' && Boolean(lead.meetingProofUrl);
  const hasDocWithProof =
    String(lead.documentReceived || '').toUpperCase() === 'YES' && Boolean(lead.receivedDocUrl);
  return hasMeetingWithProof || hasDocWithProof;
}

async function archiveOverdueLeadsToPool({ force = false } = {}) {
  const now = Date.now();
  if (!force && (overduePoolSweepInFlight || now - lastOverduePoolSweepAt < 2 * 60 * 1000)) {
    return { skipped: true, archived: 0 };
  }
  overduePoolSweepInFlight = true;
  lastOverduePoolSweepAt = now;
  try {
    await ensureLeadsTable();
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    const openLeads = await prisma.$queryRawUnsafe(`
      SELECT * FROM "leads"
      WHERE COALESCE("leadStatus", 'OPEN') NOT IN ('CLOSED_WON', 'CLOSED_LOST')
        AND LOWER(COALESCE("clientStatus", 'warm')) NOT IN ('lost', 'closed')
    `);

    if (!openLeads || openLeads.length === 0) {
      return { checked: 0, archived: 0, date: todayStr };
    }

    let archivedCount = 0;
    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
    const currentMonthStr = todayStr.slice(0, 7);
    const calcDaysFromDateStr = (dateStr) => {
      if (!dateStr) return 0;
      const dtMs = new Date(`${dateStr}T00:00:00Z`).getTime();
      return Math.floor((todayMs - dtMs) / (1000 * 60 * 60 * 24));
    };
    const getEffectiveDateStr = (l) => {
      if (l.nextFollowUpDate) return toIstDateStr(l.nextFollowUpDate);
      if (l.meetingDate) return toIstDateStr(l.meetingDate);
      return toIstDateStr(l.createdAt);
    };

    for (const lead of openLeads) {
      const effDateStr = getEffectiveDateStr(lead);
      const effMonthStr = effDateStr ? effDateStr.slice(0, 7) : currentMonthStr;

      // Exception: if a lead is scheduled for next month (or any future month),
      // its countdown starts on the 1st of that month — do NOT revoke in the current month!
      if (effMonthStr > currentMonthStr) {
        continue;
      }

      const firstOfEffMonthStr = `${effMonthStr}-01`;
      const csLower = String(lead.clientStatus || 'warm').trim().toLowerCase();
      let removalReason = null;
      let daysMetric = 0;

      if (csLower === 'hot') {
        const hotBaseStr = toIstDateStr(lead.hotMarkedAt || lead.createdAt);
        const effectiveHotStart =
          hotBaseStr && hotBaseStr < firstOfEffMonthStr ? firstOfEffMonthStr : hotBaseStr;
        const hotDays = calcDaysFromDateStr(effectiveHotStart);
        if (hotDays >= 5) {
          removalReason = 'HOT_EXPIRED_5D';
          daysMetric = hotDays;
        }
      } else if (csLower === 'warm' || !csLower) {
        const warmBaseStr = toIstDateStr(lead.warmMarkedAt || lead.createdAt);
        const effectiveWarmStart =
          warmBaseStr && warmBaseStr < firstOfEffMonthStr ? firstOfEffMonthStr : warmBaseStr;
        const warmDays = calcDaysFromDateStr(effectiveWarmStart);
        if (warmDays >= 11) {
          removalReason = 'WARM_EXPIRED_11D';
          daysMetric = warmDays;
        }
      }

      if (!removalReason) continue;

      const isProspect = isLeadQualifiedProspectServer(lead);
      const poolId = require('crypto').randomUUID();
      const rawJson = JSON.stringify(lead);

      const inserted = await prisma.$executeRawUnsafe(
        `INSERT INTO "overdue_leads_pool" (
          "id", "originalLeadId", "companyName", "contactPerson", "mobileNo", "emailId",
          "city", "state", "businessType", "serviceName", "dealValue",
          "clientStatus", "leadStatus", "meetingStatus", "meetingDate", "meetingProofUrl",
          "documentReceived", "receivedDocUrl", "sourcingStatus", "closerStatus",
          "expectedClosureDate", "nextFollowUpDate", "lastFollowUpDate", "daysOverdueAtRemoval",
          "sourceBdmId", "sourceBdmName", "sourceBdmName2", "sourceLeaderName",
          "isQualifiedProspect", "originalCreatedAt", "status", "removalReason", "rawPayload"
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11,
          $12, $13, $14, $15, $16,
          $17, $18, $19, $20,
          $21, $22, $23, $24,
          $25, $26, $27, $28,
          $29, $30, 'AVAILABLE', $31, $32::jsonb
        )
        ON CONFLICT ("originalLeadId") DO NOTHING`,
        poolId,
        lead.id,
        lead.companyName || null,
        lead.contactPerson || null,
        lead.mobileNo || null,
        lead.emailId || null,
        lead.city || null,
        lead.state || null,
        lead.businessType || null,
        lead.serviceName || null,
        lead.dealValue !== null && lead.dealValue !== undefined ? Number(lead.dealValue) : null,
        lead.clientStatus || null,
        lead.leadStatus || null,
        lead.meetingStatus || null,
        lead.meetingDate ? new Date(lead.meetingDate) : null,
        lead.meetingProofUrl || null,
        lead.documentReceived || null,
        lead.receivedDocUrl || null,
        lead.sourcingStatus || null,
        lead.closerStatus || null,
        lead.expectedClosureDate ? new Date(lead.expectedClosureDate) : null,
        lead.nextFollowUpDate ? new Date(lead.nextFollowUpDate) : null,
        effDateStr || null,
        daysMetric || 1,
        lead.createdById || null,
        lead.bdmName1 || null,
        lead.bdmName2 || null,
        lead.leaderName || null,
        isProspect,
        lead.createdAt ? new Date(lead.createdAt) : new Date(),
        removalReason,
        rawJson
      );

      if (inserted > 0) {
        await prisma.$executeRawUnsafe(`DELETE FROM "leads" WHERE "id" = $1`, lead.id);
        archivedCount++;
      } else {
        // Already archived in pool previously — ensure removed from active leads table
        await prisma.$executeRawUnsafe(`DELETE FROM "leads" WHERE "id" = $1`, lead.id);
      }
    }

    return { checked: openLeads.length, archived: archivedCount, date: todayStr };
  } catch (err) {
    console.error('[LMS] Overdue leads pool sweep error:', err.message);
    return { error: err.message, archived: 0 };
  } finally {
    overduePoolSweepInFlight = false;
  }
}

router.get('/overdue-pool', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    await ensureLeadsTable();
    if (req.query.refresh === '1' || req.query.refresh === 'true') {
      await archiveOverdueLeadsToPool({ force: true });
    } else {
      await archiveOverdueLeadsToPool({ force: false });
    }

    const statusFilter = String(req.query.status || 'ALL').toUpperCase();
    const bdmFilter = String(req.query.bdm || '').trim().toLowerCase();
    const search = String(req.query.search || '').trim().toLowerCase();

    const rows = await prisma.$queryRawUnsafe(`
      SELECT
        "id", "originalLeadId", "companyName", "contactPerson", "mobileNo", "emailId",
        "city", "state", "businessType", "serviceName", "dealValue",
        "clientStatus", "leadStatus", "meetingStatus", "meetingDate", "meetingProofUrl",
        "documentReceived", "receivedDocUrl", "sourcingStatus", "closerStatus",
        "expectedClosureDate", "nextFollowUpDate", "lastFollowUpDate", "daysOverdueAtRemoval",
        "sourceBdmId", "sourceBdmName", "sourceBdmName2", "sourceLeaderName",
        "isQualifiedProspect", "originalCreatedAt", "removedAt", "status", "removalReason",
        "resurfacedAt", "resurfacedToLeadId"
      FROM "overdue_leads_pool"
      ORDER BY "removedAt" DESC
    `);

    const allRows = rows || [];
    const counts = {
      total: allRows.length,
      available: allRows.filter((r) => r.status === 'AVAILABLE').length,
      resurfaced: allRows.filter((r) => r.status === 'RESURFACED').length,
      qualifiedProspects: allRows.filter((r) => r.isQualifiedProspect).length,
    };

    const filtered = allRows.filter((r) => {
      if (statusFilter !== 'ALL' && String(r.status || '').toUpperCase() !== statusFilter) return false;
      if (bdmFilter && bdmFilter !== 'all') {
        const b1 = String(r.sourceBdmName || '').toLowerCase();
        const b2 = String(r.sourceBdmName2 || '').toLowerCase();
        if (!b1.includes(bdmFilter) && !b2.includes(bdmFilter)) return false;
      }
      if (search) {
        const hay = [
          r.companyName,
          r.contactPerson,
          r.mobileNo,
          r.emailId,
          r.sourceBdmName,
          r.sourceLeaderName,
          r.serviceName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    return res.json({ leads: filtered, counts });
  } catch (err) {
    console.error('[LMS] GET /overdue-pool error:', err);
    return res.status(500).json({ error: err.message || 'Failed to load overdue leads pool.' });
  }
});

router.post('/overdue-pool/sync', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    const result = await archiveOverdueLeadsToPool({ force: true });
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('[LMS] POST /overdue-pool/sync error:', err);
    return res.status(500).json({ error: err.message || 'Failed to sync overdue leads pool.' });
  }
});

router.post('/overdue-pool/:id/resurface', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    await ensureLeadsTable();
    const poolId = req.params.id;
    const { assignToBdmName, assignToBdmId, nextFollowUpDate } = req.body || {};

    const poolRows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "overdue_leads_pool" WHERE "id" = $1 LIMIT 1`,
      poolId
    );
    if (!poolRows || poolRows.length === 0) {
      return res.status(404).json({ error: 'Overdue pool lead not found.' });
    }
    const row = poolRows[0];
    if (row.status === 'RESURFACED') {
      return res.status(400).json({ error: 'This lead has already been resurfaced.' });
    }

    const raw = row.rawPayload && typeof row.rawPayload === 'object' ? row.rawPayload : {};
    const companyName = String(row.companyName || raw.companyName || '').trim();
    const mobileNo = String(row.mobileNo || raw.mobileNo || '').trim();
    const normCompanyName = companyName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const phoneDigits = mobileNo.replace(/\D/g, '');
    const coreDigits = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;

    if (normCompanyName) {
      const existingCompany = await prisma.$queryRawUnsafe(
        `SELECT "id", "companyName", "bdmName1" FROM "leads" WHERE REGEXP_REPLACE(LOWER("companyName"), '[^a-z0-9]', '', 'g') = $1 LIMIT 1`,
        normCompanyName
      );
      if (existingCompany && existingCompany.length > 0) {
        return res.status(400).json({
          error: `Company "${existingCompany[0].companyName}" is already active in LMS under ${existingCompany[0].bdmName1 || 'another BDM'}.`,
        });
      }
    }
    if (coreDigits) {
      const existingPhone = await prisma.$queryRawUnsafe(
        `SELECT "id", "companyName", "bdmName1" FROM "leads"
         WHERE "mobileNo" = $1
            OR REGEXP_REPLACE("mobileNo", '\\D', '', 'g') = $2
            OR (LENGTH($3) >= 10 AND RIGHT(REGEXP_REPLACE("mobileNo", '\\D', '', 'g'), 10) = $3)
         LIMIT 1`,
        mobileNo,
        phoneDigits,
        coreDigits
      );
      if (existingPhone && existingPhone.length > 0) {
        return res.status(400).json({
          error: `Mobile number ${mobileNo} is already active in LMS under ${existingPhone[0].bdmName1 || 'another BDM'}.`,
        });
      }
    }

    let finalBdmName = String(assignToBdmName || row.sourceBdmName || '').trim();
    let finalBdmId = assignToBdmId || row.sourceBdmId || null;
    let finalLeaderName = row.sourceLeaderName || raw.leaderName || null;

    if (assignToBdmId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: assignToBdmId },
        select: { id: true, fullName: true, leaderName: true },
      });
      if (targetUser) {
        finalBdmName = targetUser.fullName;
        finalBdmId = targetUser.id;
        finalLeaderName = targetUser.leaderName || finalLeaderName;
      }
    } else if (assignToBdmName) {
      const targetUser = await prisma.user.findFirst({
        where: { fullName: { equals: assignToBdmName, mode: 'insensitive' }, role: 'BDM' },
        select: { id: true, fullName: true, leaderName: true },
      });
      if (targetUser) {
        finalBdmName = targetUser.fullName;
        finalBdmId = targetUser.id;
        finalLeaderName = targetUser.leaderName || finalLeaderName;
      }
    }

    const newLeadId = require('crypto').randomUUID();
    const tomorrowDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const followUpDateObj = nextFollowUpDate ? new Date(nextFollowUpDate) : tomorrowDate;

    await prisma.$executeRawUnsafe(
      `INSERT INTO "leads" (
        "id", "companyName", "contactPerson", "mobileNo", "emailId",
        "city", "state", "businessType", "serviceName", "dealValue",
        "clientStatus", "leadStatus", "meetingStatus", "meetingDate", "meetingProofUrl",
        "documentReceived", "receivedDocUrl", "sourcingStatus", "closerStatus",
        "expectedClosureDate", "nextFollowUpDate",
        "bdmName1", "bdmName2", "leaderName", "createdById",
        "followUps", "hotMarkedAt", "warmMarkedAt", "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, 'OPEN', $12, $13, $14,
        $15, $16, $17, $18,
        $19, $20,
        $21, NULL, $22, $23,
        $24::jsonb, $25, $26, NOW(), NOW()
      )`,
      newLeadId,
      companyName || 'Unnamed Company',
      row.contactPerson || raw.contactPerson || null,
      mobileNo || null,
      row.emailId || raw.emailId || null,
      row.city || raw.city || null,
      row.state || raw.state || null,
      row.businessType || raw.businessType || null,
      row.serviceName || raw.serviceName || null,
      row.dealValue !== null && row.dealValue !== undefined ? Number(row.dealValue) : null,
      row.clientStatus || raw.clientStatus || 'Warm',
      row.meetingStatus || raw.meetingStatus || null,
      row.meetingDate ? new Date(row.meetingDate) : null,
      row.meetingProofUrl || raw.meetingProofUrl || null,
      row.documentReceived || raw.documentReceived || null,
      row.receivedDocUrl || raw.receivedDocUrl || null,
      row.sourcingStatus || raw.sourcingStatus || null,
      row.closerStatus || raw.closerStatus || null,
      row.expectedClosureDate ? new Date(row.expectedClosureDate) : null,
      followUpDateObj,
      finalBdmName || null,
      finalLeaderName || null,
      finalBdmId || req.user.id,
      JSON.stringify([
        {
          id: require('crypto').randomUUID(),
          date: followUpDateObj.toISOString(),
          note: `Resurfaced from Overdue Pool by Admin (originally from ${row.sourceBdmName || 'Unknown BDM'}, overdue since ${row.lastFollowUpDate || 'N/A'}).`,
          status: 'Open',
          addedAt: new Date().toISOString(),
          addedBy: req.user.fullName || 'Admin',
        },
      ]),
      String(row.clientStatus || raw.clientStatus || '').trim().toLowerCase() === 'hot' ? new Date() : null,
      String(row.clientStatus || raw.clientStatus || 'warm').trim().toLowerCase() === 'warm' ? new Date() : null
    );

    await prisma.$executeRawUnsafe(
      `UPDATE "overdue_leads_pool"
       SET "status" = 'RESURFACED', "resurfacedAt" = NOW(), "resurfacedToLeadId" = $1
       WHERE "id" = $2`,
      newLeadId,
      poolId
    );

    return res.json({ ok: true, newLeadId, assignedTo: finalBdmName });
  } catch (err) {
    console.error('[LMS] POST /overdue-pool/:id/resurface error:', err);
    return res.status(500).json({ error: err.message || 'Failed to resurface lead.' });
  }
});

router.all('/cron/follow-up-emails', async (req, res) => {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.authorization || '';
      if (authHeader !== `Bearer ${cronSecret}`) {
        return res.status(401).json({ error: 'Unauthorized cron request.' });
      }
    }
    const result = await processTodayFollowUpEmails({ force: true });
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to process follow-up emails.' });
  }
});

// -----------------------------------------------------------------------------
// GET /api/leads - Fetch Leads with Filtering & Analytics
// -----------------------------------------------------------------------------
router.get('/', authenticateToken, requireRoles('BDM', 'ADMIN'), async (req, res) => {
  try {
    await ensureLeadsTable();
    await archiveOverdueLeadsToPool();
    processTodayFollowUpEmails().catch(() => {});

    const {
      scope, // 'my' | 'all'
      leaderName,
      bdmName,
      closerStatus,
      clientStatus,
      sourcingStatus,
      meetingStatus,
      leadStatus,
      search,
      teamMember,
      todayMeetings,
      monthFilter, // 'ALL' | 'THIS_MONTH' | 'NEXT_MONTH'
      loggedDate,
    } = req.query;

    const loggedDateStr = loggedDate && /^\d{4}-\d{2}-\d{2}$/.test(String(loggedDate).trim())
      ? String(loggedDate).trim()
      : null;

    const isAdmin = req.user.role === 'ADMIN';
    const isBdmOnly = req.user.role === 'BDM';

    const cacheKey = `${req.user.id}:${req.user.role}:${req.originalUrl}`;
    const cached = leadsCache.get(cacheKey);
    if (!req.query.refresh && cached && Date.now() - cached.timestamp < LEADS_CACHE_TTL_MS) {
      return res.json(cached.data);
    }

    // Compute calendar bounds for This Month and Next Month
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0 to 11

    const startOfThisMonth = new Date(currentYear, currentMonth, 1, 0, 0, 0, 0);
    const endOfThisMonth = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59, 999);

    const nextMonth = (currentMonth + 1) % 12;
    const nextYear = currentMonth === 11 ? currentYear + 1 : currentYear;
    const startOfNextMonth = new Date(nextYear, nextMonth, 1, 0, 0, 0, 0);
    const endOfNextMonth = new Date(nextYear, nextMonth + 1, 0, 23, 59, 59, 999);

    // Fetch all BDM and Leader data directly from the DB users table
    let dbUsers = [];
    try {
      dbUsers = await prisma.$queryRawUnsafe(`
        SELECT "id", "fullName", "leaderName", "salesTarget"::float as "salesTarget"
        FROM "users"
        WHERE "role" = 'BDM' AND "isActive" = true
      `);
    } catch (e) {
      console.warn('[LMS] Warning: could not query users table for BDMs:', e.message);
    }

    const dbBdmLeaderMap = {};
    const dbBdmTargetMap = {};
    const dbBdmsMap = new Map();
    const dbLeadersMap = new Map();

    LEADERS_LIST.forEach((ldr) => {
      if (ldr.toLowerCase() !== 'management') {
        dbLeadersMap.set(ldr.toLowerCase(), ldr);
      }
    });

    dbUsers.forEach((u) => {
      const canonicalName = getCanonicalBdmName(u.fullName);
      if (!canonicalName || canonicalName.toLowerCase() === 'management') return;
      const lowerName = canonicalName.toLowerCase();
      dbBdmsMap.set(lowerName, canonicalName);
      if (u.salesTarget) {
        dbBdmTargetMap[canonicalName] = parseFloat(u.salesTarget);
        dbBdmTargetMap[lowerName] = parseFloat(u.salesTarget);
      }
      if (u.leaderName) {
        const canonicalLeader = getCanonicalBdmName(u.leaderName);
        if (canonicalLeader) {
          dbBdmLeaderMap[canonicalName] = canonicalLeader;
          dbBdmLeaderMap[lowerName] = canonicalLeader;
          if (canonicalLeader.toLowerCase() !== 'management') {
            dbLeadersMap.set(canonicalLeader.toLowerCase(), canonicalLeader);
          }
        }
      }
    });

    const activeLeadersList = Array.from(dbLeadersMap.values());
    const dbBdmsList = Array.from(dbBdmsMap.values());

    const userFullName = (req.user.fullName || '').replace(/\s*\([^)]*\)/g, '').trim();
    const matchedLeader = activeLeadersList.find((l) => {
      const cl = l.toLowerCase().trim();
      const cu = userFullName.toLowerCase().trim();
      return cu.includes(cl) || cl.includes(cu);
    });
    const targetLeader = req.query.myLeaderName && req.query.myLeaderName.trim()
      ? req.query.myLeaderName.trim()
      : (matchedLeader || null);

    // Get team members for targetLeader directly from the DB users table
    let myTeamMemberNames = [];
    if (targetLeader) {
      const tl = targetLeader.toLowerCase().trim();
      const uniqueTeamMembers = new Map();

      dbUsers.forEach((u) => {
        const canonicalLeader = getCanonicalBdmName(u.leaderName || dbBdmLeaderMap[u.fullName] || BDM_LEADER_MAP[u.fullName] || '');
        const uLeader = canonicalLeader.toLowerCase().trim();
        const canonicalName = getCanonicalBdmName(u.fullName);
        const uName = canonicalName.toLowerCase().trim();
        if ((uLeader === tl || uLeader.includes(tl) || tl.includes(uLeader)) && uName !== tl) {
          uniqueTeamMembers.set(uName, canonicalName);
        }
      });

      // Fallback to static mapping if needed
      if (uniqueTeamMembers.size === 0) {
        Object.entries(BDM_LEADER_MAP).forEach(([bdm, ldr]) => {
          const cl = ldr.toLowerCase().trim();
          const cb = bdm.toLowerCase().trim();
          if ((cl === tl || cl.includes(tl) || tl.includes(cl)) && cb !== tl) {
            const canonicalBdm = getCanonicalBdmName(bdm);
            uniqueTeamMembers.set(cb, canonicalBdm);
          }
        });
      }

      myTeamMemberNames = Array.from(uniqueTeamMembers.values());
    }

    // Build SQL Query conditions (Separated into Scope vs Table Filters)
    const scopeConditions = [];
    const scopeParams = [];
    let scopeParamIndex = 1;

    // RBAC: If BDM and scope is 'my' (or default for BDM):
    // 1. Their own leads (as BDM-1, BDM-2, or creator)
    // 2. If user is an LMS Leader, include all team member leads from DB
    if (isBdmOnly || scope === 'my') {
      const targetBdm = (!isBdmOnly && req.query.myBdmName && req.query.myBdmName.trim()) 
        ? req.query.myBdmName.trim() 
        : userFullName;

      if (targetLeader) {
        let teamMemberSql = '';
        if (myTeamMemberNames.length > 0) {
          const placeholders = myTeamMemberNames.map((_, i) => `$${scopeParamIndex + 3 + i}`).join(', ');
          teamMemberSql = ` OR "bdmName1" IN (${placeholders}) OR "bdmName2" IN (${placeholders})`;
        }

        scopeConditions.push(`(
          "bdmName1" ILIKE $${scopeParamIndex} 
          OR "bdmName2" ILIKE $${scopeParamIndex}
          OR ("createdById" = $${scopeParamIndex + 1} AND ("bdmName1" ILIKE $${scopeParamIndex} OR "bdmName1" = '' OR "bdmName1" IS NULL))
          OR (
            ("leaderName" ILIKE $${scopeParamIndex + 2}${teamMemberSql})
            AND ("closerStatus" ILIKE '%LEAD SHARING%')
          )
        )`);
        scopeParams.push(`%${targetBdm}%`, req.user.id, `%${targetLeader}%`, ...myTeamMemberNames);
        scopeParamIndex += 3 + myTeamMemberNames.length;
      } else {
        // Regular BDM: strictly their own leads only
        scopeConditions.push(`(
          "bdmName1" ILIKE $${scopeParamIndex} 
          OR "bdmName2" ILIKE $${scopeParamIndex}
          OR ("createdById" = $${scopeParamIndex + 1} AND ("bdmName1" ILIKE $${scopeParamIndex} OR "bdmName1" = '' OR "bdmName1" IS NULL))
        )`);
        scopeParams.push(`%${targetBdm}%`, req.user.id);
        scopeParamIndex += 2;
      }
    }

    const scopeWhereClause = scopeConditions.length > 0 ? `WHERE ${scopeConditions.join(' AND ')}` : '';
    
    // 1. Fetch lightweight summary rows for 100% accurate full-dataset analytics across ALL months & BDM Cockpit tracker
    const summarySql = `
      SELECT 
        "id", "companyName", "directorName", "mobileNo", "bdmName1", "bdmName2", "leaderName", "createdById",
        "closerStatus", "sourcingStatus", "meetingStatus", "meetingDate",
        "meetingProofUrl", "meetingProofName", "documentReceived", "receivedDocUrl", "receivedDocName",
        "clientStatus", "leadStatus", "dealValue", "expectedDateOfCloser",
        "followUps", "nextFollowUpDate", "createdAt"
      FROM "leads" ${scopeWhereClause}
      ORDER BY "createdAt" DESC
    `;
    const summaryRows = await prisma.$queryRawUnsafe(summarySql, ...scopeParams);

    // Target month filter: strictly default to THIS_MONTH
    const targetMonth = (monthFilter === 'NEXT_MONTH') ? 'NEXT_MONTH' : 'THIS_MONTH';

    // Compute Analytics on the full summary dataset
    const analytics = {
      totalLeads: 0,
      allLeadsCount: summaryRows.length,
      byMeetingStatus: {},
      bySourcingStatus: {},
      byCloserStatus: {},
      byClientStatus: { Hot: 0, Warm: 0, Lost: 0 },
      byLeader: {},
      byBdm: {},
      byStage: {},
      upcomingEdcCount: 0,
      overdueEdcCount: 0,
      pendingFollowupsCount: 0,
      myPendingFollowupsCount: 0,
      activePendingFollowupsCount: 0,
      myActivePendingFollowupsCount: 0,
      totalEstimatedValue: 0,
      activeFunnelValue: 0,
      hotFunnelValue: 0,
      warmFunnelValue: 0,
      lostFunnelValue: 0,
      pendingFollowupsFunnelValue: 0,
      convertedFunnelValue: 0,
      monthLostCount: 0,
      monthWonCount: 0,
      weeklyLeadCounts: (() => {
        const curYm = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7);
        const targetYm = /^\d{4}-\d{2}$/.test(monthFilter || '') ? monthFilter : curYm;
        const [y, m] = targetYm.split('-').map(Number);
        const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
        const daysInM = new Date(Date.UTC(y, m, 0)).getUTCDate();
        return Array(Math.ceil((firstDow + daysInM) / 7)).fill(0);
      })(),
      bdmFunnel: {},
      monthMeta: {
        thisMonthLabel: startOfThisMonth.toLocaleString('en-US', { month: 'short', year: 'numeric' }),
        nextMonthLabel: startOfNextMonth.toLocaleString('en-US', { month: 'short', year: 'numeric' }),
        activeFilter: targetMonth,
      },
      thisMonthCount: 0,
      nextMonthCount: 0,
      thisMonthFunnel: 0,
      nextMonthFunnel: 0,
      myThisMonthCount: 0,
      myNextMonthCount: 0,
      myThisMonthFunnel: 0,
      myNextMonthFunnel: 0,
      myThisMonthHot: 0,
      myNextMonthHot: 0,
      myThisMonthWarm: 0,
      myNextMonthWarm: 0,
    };

    // Initialize counts with 0 for all standard options
    MEETING_STATUS_LIST.forEach((s) => (analytics.byMeetingStatus[s] = 0));
    SOURCING_STATUS_LIST.forEach((s) => (analytics.bySourcingStatus[s] = 0));
    CLOSER_STATUS_LIST.forEach((s) => (analytics.byCloserStatus[s] = 0));
    const activeLeaders = activeLeadersList.length > 0 ? activeLeadersList : LEADERS_LIST;
    const activeBdms = dbBdmsList.length > 0 ? dbBdmsList : BDMS_LIST;
    activeLeaders.forEach((l) => {
      analytics.byLeader[l] = 0;
      if (!analytics.bdmFunnel[l]) {
        analytics.bdmFunnel[l] = { count: 0, totalValue: 0, hotValue: 0, warmValue: 0, lostValue: 0 };
      }
    });
    activeBdms.forEach((b) => {
      if (!analytics.bdmFunnel[b]) {
        analytics.bdmFunnel[b] = { count: 0, totalValue: 0, hotValue: 0, warmValue: 0, lostValue: 0 };
      }
    });

    const userFullNameClean = (req.user.fullName || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
    const targetLeaderClean = (targetLeader || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
    const leaderKey = targetLeaderClean || userFullNameClean;

    let myDirectCount = 0;
    let myDirectFunnel = 0;
    let myDirectHot = 0;
    let myDirectWarm = 0;
    let myDirectHotCount = 0;
    let myDirectWarmCount = 0;
    let myDirectLostCount = 0;
    let myDirectMeetingCount = 0;
    let mySharedTeamCount = 0;
    const isCustomYearMonth = /^\d{4}-\d{2}$/.test(monthFilter || '');
    const isClosedStageFilter =
      (leadStatus && ['CLOSED_WON', 'CLOSED_LOST'].includes(leadStatus.trim().toUpperCase())) ||
      (clientStatus && ['lost', 'closed'].includes(clientStatus.trim().toLowerCase()));
    const showClosedLeads = monthFilter === 'ALL' || isClosedStageFilter;

    const matchesMonthFilterForLead = (l, overdueFlag) => {
      if (loggedDateStr || monthFilter === 'ALL') return true;
      if (monthFilter === 'PENDING_FOLLOWUPS') return overdueFlag;
      const effDate = l.nextFollowUpDate
        ? new Date(l.nextFollowUpDate)
        : (l.meetingDate ? new Date(l.meetingDate) : new Date(l.createdAt));
      if (isCustomYearMonth) {
        const effDateIstMonth = new Date(effDate.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7);
        return effDateIstMonth === monthFilter;
      }
      const isThisM = effDate >= startOfThisMonth && effDate <= endOfThisMonth;
      const isNextM = effDate >= startOfNextMonth && effDate <= endOfNextMonth;
      return targetMonth === 'NEXT_MONTH' ? isNextM : isThisM;
    };
    const teamMembersMap = {};
    const activeSummaryRows = [];

    // Initialize ONLY this leader's team members from DB in teamMembersMap
    if (targetLeader) {
      myTeamMemberNames.forEach((bdm) => {
        teamMembersMap[bdm] = {
          name: bdm,
          salesTarget: dbBdmTargetMap[bdm] || BDM_TARGET_MAP[bdm] || 0,
          leads: [],
        };
      });
    }

    summaryRows.forEach((l) => {
      const val = l.dealValue ? parseFloat(l.dealValue) || 0 : 0;
      const stage = l.leadStatus || 'OPEN';
      const rawCs = (l.clientStatus || 'warm').toLowerCase();
      const bdm1 = (l.bdmName1 || '').trim();
      // Pending Follow-ups / Overdue Meeting Date & Follow-up Date (based on latest scheduled date)
      const { isOverdue } = getLeadOverdueStatus(l);
      if (isOverdue) {
        analytics.pendingFollowupsCount++;
      }

      // Personal direct leads vs leader shared team leads metrics
      const bdm1Lower = (l.bdmName1 || '').toLowerCase().trim();
      const bdm2Lower = (l.bdmName2 || '').toLowerCase().trim();
      const leadLeaderLower = (l.leaderName || '').toLowerCase().trim();

      const isOwnLead = isAdmin
        ? true
        : (
            bdm1Lower.includes(userFullNameClean) ||
            userFullNameClean.includes(bdm1Lower) ||
            bdm2Lower.includes(userFullNameClean) ||
            (l.createdById === req.user.id && (!l.bdmName1 || bdm1Lower.includes(userFullNameClean) || userFullNameClean.includes(bdm1Lower)))
          );

      // Check if lead belongs to a team member under this leader (strictly requires Lead Sharing)
      const assignedLeader = (dbBdmLeaderMap[l.bdmName1] || BDM_LEADER_MAP[l.bdmName1] || '').toLowerCase().trim();
      const isLeadSharing = (l.closerStatus || '').toUpperCase().includes('LEAD SHARING');
      const isTeamLeadUnderMe = Boolean(
        targetLeader &&
        leaderKey &&
        isLeadSharing &&
        (
          (leadLeaderLower.includes(leaderKey) || leaderKey.includes(leadLeaderLower)) ||
          (assignedLeader && (assignedLeader.includes(leaderKey) || leaderKey.includes(assignedLeader))) ||
          myTeamMemberNames.some((m) => m.toLowerCase() === bdm1Lower || m.toLowerCase() === bdm2Lower)
        )
      );
      const isCountedInMyFunnel = isAdmin || isOwnLead;

      if (isOverdue && isCountedInMyFunnel) {
        analytics.myPendingFollowupsCount++;
      }

      // Monthly categorization (This Month vs Next Month)
      const effDate = l.nextFollowUpDate
        ? new Date(l.nextFollowUpDate)
        : (l.meetingDate ? new Date(l.meetingDate) : new Date(l.createdAt));
      const isThisMonth = effDate >= startOfThisMonth && effDate <= endOfThisMonth;
      const isNextMonth = effDate >= startOfNextMonth && effDate <= endOfNextMonth;

      // Always populate monthly counters across the entire dataset so both tabs retain their numbers!
      if (isThisMonth) {
        analytics.thisMonthCount++;
        analytics.thisMonthFunnel += val;
        if (isCountedInMyFunnel) {
          analytics.myThisMonthCount++;
          analytics.myThisMonthFunnel += val;
          if (rawCs === 'hot') analytics.myThisMonthHot += val;
          else if (rawCs === 'warm') analytics.myThisMonthWarm += val;
        }
      } else if (isNextMonth) {
        analytics.nextMonthCount++;
        analytics.nextMonthFunnel += val;
        if (isCountedInMyFunnel) {
          analytics.myNextMonthCount++;
          analytics.myNextMonthFunnel += val;
          if (rawCs === 'hot') analytics.myNextMonthHot += val;
          else if (rawCs === 'warm') analytics.myNextMonthWarm += val;
        }
      }

      // Check if lead matches the active month tab view (bypassed when filtering by specific loggedDate or monthFilter=ALL)
      const matchesActiveMonth = matchesMonthFilterForLead(l, isOverdue);

      // Check if lead matches table-level search and dropdown filters
      let matchesTableFilter = true;
      if (loggedDateStr) {
        if (toIstDateStr(l.createdAt) !== loggedDateStr) {
          matchesTableFilter = false;
        }
      }
      if (bdmName && bdmName !== 'ALL') {
        const b = bdmName.trim().toLowerCase();
        if ((l.bdmName1 || '').toLowerCase() !== b && (l.bdmName2 || '').toLowerCase() !== b) {
          matchesTableFilter = false;
        }
      }
      if (leaderName && leaderName !== 'ALL') {
        const ldrTarget = leaderName.trim().toLowerCase();
        const leadLdr = (l.leaderName || '').toLowerCase().trim();
        const b1 = (l.bdmName1 || '').toLowerCase().trim();
        const b2 = (l.bdmName2 || '').toLowerCase().trim();
        const isLeaderOwn = b1.includes(ldrTarget) || ldrTarget.includes(b1) || b2.includes(ldrTarget) || ldrTarget.includes(b2);
        const isLeadSharing = (l.closerStatus || '').toUpperCase().includes('LEAD SHARING');

        // Lead belongs to this leader IF they are the direct BDM OR if it is a shared team lead (strictly exclude Self Closer team leads)
        if (leadLdr !== ldrTarget || (!isLeaderOwn && !isLeadSharing)) {
          matchesTableFilter = false;
        }
      }
      if (closerStatus && closerStatus !== 'ALL') {
        if ((l.closerStatus || '').toLowerCase() !== closerStatus.trim().toLowerCase()) {
          matchesTableFilter = false;
        }
      }
      if (clientStatus && clientStatus !== 'ALL') {
        if (!l.clientStatus || !l.clientStatus.toLowerCase().includes(clientStatus.trim().toLowerCase())) {
          matchesTableFilter = false;
        }
      }
      if (sourcingStatus && sourcingStatus !== 'ALL') {
        if ((l.sourcingStatus || '').toLowerCase() !== sourcingStatus.trim().toLowerCase()) {
          matchesTableFilter = false;
        }
      }
      if (meetingStatus && meetingStatus !== 'ALL') {
        if ((l.meetingStatus || '').toLowerCase() !== meetingStatus.trim().toLowerCase()) {
          matchesTableFilter = false;
        }
      }
      if (leadStatus && leadStatus !== 'ALL') {
        if ((l.leadStatus || '').toLowerCase() !== leadStatus.trim().toLowerCase()) {
          matchesTableFilter = false;
        }
      }
      let isClosedHidden = false;
      if (!showClosedLeads) {
        const ls = (l.leadStatus || '').toUpperCase();
        const cs = (l.clientStatus || '').toLowerCase().trim();
        if (ls === 'CLOSED_WON' || ls === 'CLOSED_LOST' || cs === 'lost' || cs === 'closed') {
          isClosedHidden = true;
        }
      }
      if (teamMember && teamMember !== 'ALL') {
        const tm = teamMember.trim().toLowerCase();
        const b1 = (l.bdmName1 || '').toLowerCase();
        const b2 = (l.bdmName2 || '').toLowerCase();
        if (!b1.includes(tm) && !b2.includes(tm)) {
          matchesTableFilter = false;
        }
      }
      if (todayMeetings === 'true') {
        if (!l.meetingDate || l.leadStatus === 'CLOSED_LOST') {
          matchesTableFilter = false;
        }
      }
      if (search && search.trim()) {
        const sq = search.trim().toLowerCase();
        const matchesSearch =
          (l.companyName && l.companyName.toLowerCase().includes(sq)) ||
          (l.directorName && l.directorName.toLowerCase().includes(sq)) ||
          (l.mobileNo && l.mobileNo.toLowerCase().includes(sq)) ||
          (l.emailId && l.emailId.toLowerCase().includes(sq)) ||
          (l.remarks && l.remarks.toLowerCase().includes(sq));
        if (!matchesSearch) {
          matchesTableFilter = false;
        }
      }

      // Count weekly leads created in the target IST month (real calendar weeks Sun-Sat, incl. closed/won)
      if (l.createdAt) {
        const createdIst = toIstDateStr(l.createdAt);
        const curYm = toIstDateStr(new Date()).slice(0, 7);
        const targetYm = /^\d{4}-\d{2}$/.test(monthFilter || '') ? monthFilter : curYm;
        if (createdIst && createdIst.slice(0, 7) === targetYm) {
          const [y, m] = targetYm.split('-').map(Number);
          const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
          const day = Number(createdIst.slice(8, 10)) || 1;
          const wIdx = Math.min(analytics.weeklyLeadCounts.length - 1, Math.floor((firstDow + day - 1) / 7));
          analytics.weeklyLeadCounts[wIdx] += 1;
        }
      }
      if (matchesActiveMonth && matchesTableFilter) {
        if (stage === 'CLOSED_WON' || rawCs === 'closed') {
          analytics.monthWonCount += 1;
        } else if (stage === 'CLOSED_LOST' || rawCs === 'lost') {
          analytics.monthLostCount += 1;
        }
      }
      if (matchesActiveMonth && matchesTableFilter && isClosedHidden && val > 0) {
        if (stage === 'CLOSED_WON' || rawCs === 'closed') {
          analytics.convertedFunnelValue += val;
        } else if (stage === 'CLOSED_LOST' || rawCs === 'lost') {
          analytics.lostFunnelValue += val;
        }
      }

      if (matchesActiveMonth && matchesTableFilter && !isClosedHidden) {
        activeSummaryRows.push(l);

        // Client status for active month
        if (l.clientStatus) {
          const cs = l.clientStatus.charAt(0).toUpperCase() + l.clientStatus.slice(1).toLowerCase();
          analytics.byClientStatus[cs] = (analytics.byClientStatus[cs] || 0) + 1;
        }
        // Meeting status for active month
        if (l.meetingStatus) {
          analytics.byMeetingStatus[l.meetingStatus] = (analytics.byMeetingStatus[l.meetingStatus] || 0) + 1;
        }
        // Sourcing status for active month
        if (l.sourcingStatus) {
          analytics.bySourcingStatus[l.sourcingStatus] = (analytics.bySourcingStatus[l.sourcingStatus] || 0) + 1;
        }
        // Closer status for active month
        if (l.closerStatus) {
          analytics.byCloserStatus[l.closerStatus] = (analytics.byCloserStatus[l.closerStatus] || 0) + 1;
        }
        // Leader (strictly excludes team member Self Closer leads)
        if (l.leaderName) {
          const b1 = (l.bdmName1 || '').toLowerCase().trim();
          const b2 = (l.bdmName2 || '').toLowerCase().trim();
          const leadLdr = l.leaderName.trim().toLowerCase();
          const isLeaderOwn = b1.includes(leadLdr) || leadLdr.includes(b1) || b2.includes(leadLdr) || leadLdr.includes(b2);
          const isLeadSharing = (l.closerStatus || '').toUpperCase().includes('LEAD SHARING');
          if (isLeaderOwn || isLeadSharing) {
            analytics.byLeader[l.leaderName] = (analytics.byLeader[l.leaderName] || 0) + 1;
          }
        }
        // BDM
        if (l.bdmName1) {
          analytics.byBdm[l.bdmName1] = (analytics.byBdm[l.bdmName1] || 0) + 1;
        }
        // Stage
        analytics.byStage[stage] = (analytics.byStage[stage] || 0) + 1;

        // Deal value and Funnel aggregation for active month
        if (val > 0) {
          analytics.totalEstimatedValue += val;
          if (rawCs === 'hot') analytics.hotFunnelValue += val;
          else if (rawCs === 'warm') analytics.warmFunnelValue += val;
          else if (rawCs === 'lost' || stage === 'CLOSED_LOST') analytics.lostFunnelValue += val;
          if (isOverdue) analytics.pendingFollowupsFunnelValue += val;

          if (stage === 'CLOSED_WON' || rawCs === 'closed') {
            analytics.convertedFunnelValue += val;
          } else if (stage !== 'CLOSED_LOST') {
            analytics.activeFunnelValue += val;
          }
        }

        // Aggregate into bdmFunnel for active month
        if (bdm1) {
          if (!analytics.bdmFunnel[bdm1]) {
            analytics.bdmFunnel[bdm1] = { count: 0, totalValue: 0, hotValue: 0, warmValue: 0, lostValue: 0 };
          }
          analytics.bdmFunnel[bdm1].count++;
          analytics.bdmFunnel[bdm1].totalValue += val;
          if (rawCs === 'hot') analytics.bdmFunnel[bdm1].hotValue += val;
          else if (rawCs === 'warm') analytics.bdmFunnel[bdm1].warmValue += val;
          else if (rawCs === 'lost') analytics.bdmFunnel[bdm1].lostValue += val;
        }

        // EDC Urgency
        if (l.expectedDateOfCloser) {
          const edcDate = new Date(l.expectedDateOfCloser);
          const diffDays = Math.ceil((edcDate - now) / (1000 * 60 * 60 * 24));
          if (diffDays < 0 && l.leadStatus !== 'CLOSED_WON' && l.leadStatus !== 'CLOSED_LOST') {
            analytics.overdueEdcCount++;
          } else if (diffDays >= 0 && diffDays <= 7 && l.leadStatus !== 'CLOSED_WON') {
            analytics.upcomingEdcCount++;
          }
        }

        if (isOverdue) {
          analytics.activePendingFollowupsCount++;
        }

        if (isCountedInMyFunnel) {
          myDirectCount++;
          myDirectFunnel += val;
          if (isOverdue) {
            analytics.myActivePendingFollowupsCount++;
          }
          if (['Google/Team Meet', 'Conference Call', 'Physical Meeting'].includes(l.meetingStatus)) {
            myDirectMeetingCount++;
          }
          if (rawCs === 'hot') {
            myDirectHot += val;
            myDirectHotCount++;
          } else if (rawCs === 'warm') {
            myDirectWarm += val;
            myDirectWarmCount++;
          } else if (rawCs === 'lost') {
            myDirectLostCount++;
          }
        }
      }

      const isSharedWithMeAsLeader = !isOwnLead && isTeamLeadUnderMe;

      if (isSharedWithMeAsLeader && matchesActiveMonth && matchesTableFilter && !isClosedHidden) {
        mySharedTeamCount++;
        let memberName = (l.bdmName1 || '').trim();
        if (!memberName || memberName.toLowerCase() === leaderKey || memberName === '-- None (Single BDM) --') {
          memberName = (l.bdmName2 || '').trim();
        }
        const cleanMemberName = memberName.toLowerCase();
        const matchKey = Object.keys(teamMembersMap).find((k) => {
          const kl = k.toLowerCase();
          return kl === cleanMemberName || kl.includes(cleanMemberName) || cleanMemberName.includes(kl);
        });
        if (matchKey) {
          teamMembersMap[matchKey].leads.push(l);
        }
      }
    });

    analytics.totalLeads = activeSummaryRows.length;
    analytics.myDirectFunnel = myDirectFunnel;
    analytics.myDirectHot = myDirectHot;
    analytics.myDirectWarm = myDirectWarm;
    analytics.myDirectCount = myDirectCount;
    analytics.myDirectHotCount = myDirectHotCount;
    analytics.myDirectWarmCount = myDirectWarmCount;
    analytics.myDirectLostCount = myDirectLostCount;
    analytics.myDirectMeetingCount = myDirectMeetingCount;
    analytics.mySharedTeamCount = mySharedTeamCount;

    // 2. Fetch paginated lead slice strictly for active month
    const total = activeSummaryRows.length;
    const isAll = req.query.limit === 'all' || req.query.all === 'true';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = isAll ? null : Math.max(1, parseInt(req.query.limit, 10) || 10);
    const offset = isAll ? 0 : (page - 1) * limit;

    let leads = [];
    if (total > 0) {
      const pageSlice = isAll ? activeSummaryRows : activeSummaryRows.slice(offset, offset + limit);
      const pageIds = pageSlice.map((r) => r.id);
      if (pageIds.length > 0) {
        const placeholders = pageIds.map((_, i) => `$${i + 1}`).join(', ');
        const rawLeads = await prisma.$queryRawUnsafe(
          `SELECT * FROM "leads" WHERE "id" IN (${placeholders}) ORDER BY "createdAt" DESC`,
          ...pageIds
        );
        leads = rawLeads.map((l) => ({
          ...l,
          clientStatus: l.clientStatus ? (
            l.clientStatus.trim().toLowerCase() === 'hot' ? 'Hot' :
            l.clientStatus.trim().toLowerCase() === 'lost' ? 'Lost' : 'Warm'
          ) : 'Warm',
        }));
      }
    }
    const totalPages = isAll ? 1 : Math.max(1, Math.ceil(total / limit));

    // Compute team member pipeline cards for Leader BDM (include overall member counts: active, hot, warm, lost, closed, self close, pending follow-ups)
    const teamMemberAllLeadsMap = {};
    if (targetLeader && myTeamMemberNames.length > 0) {
      myTeamMemberNames.forEach((bdm) => {
        teamMemberAllLeadsMap[bdm] = [];
      });
      const lowerTeamNames = myTeamMemberNames.map((n) => n.toLowerCase().trim()).filter(Boolean);
      const placeholders = lowerTeamNames.map((_, i) => `$${i + 1}`).join(', ');
      const allMemberLeadsRaw = lowerTeamNames.length > 0 ? await prisma.$queryRawUnsafe(
        `SELECT "id", "bdmName1", "bdmName2", "clientStatus", "leadStatus", "closerStatus", "dealValue", "followUps", "nextFollowUpDate", "meetingDate", "createdAt"
         FROM "leads"
         WHERE LOWER(TRIM("bdmName1")) IN (${placeholders}) OR LOWER(TRIM("bdmName2")) IN (${placeholders})`,
        ...lowerTeamNames
      ) : [];
      const leaderLower = (targetLeader || '').toLowerCase().trim();
      allMemberLeadsRaw.forEach((ml) => {
        const { isOverdue: mlOverdue } = getLeadOverdueStatus(ml);
        if (!matchesMonthFilterForLead(ml, mlOverdue)) return;
        if (loggedDateStr && toIstDateStr(ml.createdAt) !== loggedDateStr) return;
        if (!showClosedLeads) {
          const ls = (ml.leadStatus || '').toUpperCase();
          const cs = (ml.clientStatus || '').toLowerCase().trim();
          if (ls === 'CLOSED_WON' || ls === 'CLOSED_LOST' || cs === 'lost' || cs === 'closed') return;
        }
        let mName = (ml.bdmName1 || '').trim();
        if (!mName || mName.toLowerCase() === leaderLower || mName === '-- None (Single BDM) --') {
          mName = (ml.bdmName2 || '').trim();
        }
        const cleanM = mName.toLowerCase();
        const matchKey = Object.keys(teamMemberAllLeadsMap).find((k) => {
          const kl = k.toLowerCase();
          return kl === cleanM || kl.includes(cleanM) || cleanM.includes(kl);
        });
        if (matchKey) {
          teamMemberAllLeadsMap[matchKey].push(ml);
        }
      });
    }

    const isLeadOverdueForCard = (lead) => getLeadOverdueStatus(lead).isOverdue;

    const teamMembersOverview = Object.values(teamMembersMap).map((member) => {
      const mLeads = member.leads;
      const allMemberLeads = teamMemberAllLeadsMap[member.name] || mLeads;
      const isWon = (l) => l.leadStatus === 'CLOSED_WON' || (l.clientStatus || '').toLowerCase().trim() === 'closed';
      const isLost = (l) => l.leadStatus === 'CLOSED_LOST' || (l.clientStatus || '').toLowerCase().trim() === 'lost';
      const isActive = (l) => !isWon(l) && !isLost(l);
      const activeLeads = allMemberLeads.filter(isActive).length;
      const hotCount = allMemberLeads.filter((l) => isActive(l) && (l.clientStatus || '').toLowerCase().trim() === 'hot').length;
      const warmCount = allMemberLeads.filter((l) => isActive(l) && (l.clientStatus || 'warm').toLowerCase().trim() === 'warm').length;
      const lostCount = allMemberLeads.filter(isLost).length;
      const closedCount = allMemberLeads.filter(isWon).length;
      const selfCloseCount = allMemberLeads.filter((l) => (l.closerStatus || '').toUpperCase().includes('SELF')).length;
      const pendingFollowUpsCount = allMemberLeads.filter((l) => isLeadOverdueForCard(l)).length;
      const meetingLeads = mLeads.filter((l) => l.meetingDate || (l.meetingStatus && l.meetingStatus !== 'None'));
      const sortedMeetings = [...meetingLeads].sort((a, b) => {
        const da = a.meetingDate ? new Date(a.meetingDate).getTime() : 0;
        const db = b.meetingDate ? new Date(b.meetingDate).getTime() : 0;
        return db - da;
      });
      const nextMeetingLead = sortedMeetings[0] || null;

      const allFollowUps = [];
      mLeads.forEach((l) => {
        let fus = [];
        if (Array.isArray(l.followUps)) fus = l.followUps;
        else if (typeof l.followUps === 'string') {
          try { fus = JSON.parse(l.followUps); } catch {}
        }
        if (Array.isArray(fus)) {
          fus.forEach((fu) => {
            allFollowUps.push({
              ...fu,
              companyName: l.companyName,
              leadId: l.id,
            });
          });
        }
      });
      allFollowUps.sort((a, b) => new Date(b.addedAt || b.date).getTime() - new Date(a.addedAt || a.date).getTime());
      const lastFollowUp = allFollowUps[0] || null;

      const activeLeadsWithEdc = mLeads.filter((l) => l.expectedDateOfCloser && l.leadStatus !== 'CLOSED_WON' && l.leadStatus !== 'CLOSED_LOST');
      activeLeadsWithEdc.sort((a, b) => new Date(a.expectedDateOfCloser) - new Date(b.expectedDateOfCloser));
      const nearestEdcLead = activeLeadsWithEdc[0] || mLeads.find((l) => l.expectedDateOfCloser) || null;
      const memberKey = getCanonicalBdmName(member.name).toLowerCase();
      const isSelfCloserLead = (l) => (l.closerStatus || '').toUpperCase().includes('SELF');
      const totalFunnel = allMemberLeads.filter(isActive).reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0);
      const selfCloserFunnel = allMemberLeads
        .filter((l) => isActive(l) && getCanonicalBdmName(l.bdmName1).toLowerCase() === memberKey && isSelfCloserLead(l))
        .reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0);
      const selfClosedValue = allMemberLeads
        .filter((l) => isWon(l) && getCanonicalBdmName(l.bdmName1).toLowerCase() === memberKey && isSelfCloserLead(l))
        .reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0);

      return {
        name: member.name,
        salesTarget: member.salesTarget || dbBdmTargetMap[member.name] || BDM_TARGET_MAP[member.name] || 0,
        totalLeads: mLeads.length,
        activeLeads,
        hotCount,
        warmCount,
        lostCount,
        closedCount,
        selfCloseCount,
        pendingFollowUpsCount,
        meetingCount: meetingLeads.length,
        nextMeetingLead,
        lastFollowUp,
        nearestEdcLead,
        totalFunnel,
        selfCloserFunnel,
        selfClosedValue,
      };
    });

    teamMembersOverview.sort((a, b) => {
      if ((b.totalFunnel || 0) !== (a.totalFunnel || 0)) {
        return (b.totalFunnel || 0) - (a.totalFunnel || 0);
      }
      if ((b.totalLeads || 0) !== (a.totalLeads || 0)) {
        return (b.totalLeads || 0) - (a.totalLeads || 0);
      }
      return a.name.localeCompare(b.name);
    });

    analytics.myDirectFunnel = myDirectFunnel;
    analytics.myDirectHot = myDirectHot;
    analytics.myDirectWarm = myDirectWarm;
    analytics.myDirectCount = myDirectCount;
    analytics.teamMembersOverview = teamMembersOverview;
    analytics.dbTeamMembers = myTeamMemberNames;
    analytics.dbLeaderMap = dbBdmLeaderMap;
    analytics.dbTargetMap = dbBdmTargetMap;

    // Compute comprehensive BDM & Leader performance cards for Admin and Executive Tracking
    const allBdmMap = {};

    // 1. Initialize all known leaders and BDMs from DB (excluding Management)
    activeLeaders.forEach((rawLdr) => {
      const canonical = getCanonicalBdmName(rawLdr);
      if (!canonical) return;
      const key = canonical.toLowerCase();
      if (key === 'management') return;
      if (!allBdmMap[key]) {
        allBdmMap[key] = {
          name: canonical,
          isLeader: true,
          leads: [],
          leaderName: dbBdmLeaderMap[key] || dbBdmLeaderMap[canonical] || BDM_LEADER_MAP[canonical] || canonical,
          salesTarget: dbBdmTargetMap[key] || dbBdmTargetMap[canonical] || BDM_TARGET_MAP[canonical] || 0,
        };
      }
    });

    activeBdms.forEach((rawBdm) => {
      const canonical = getCanonicalBdmName(rawBdm);
      if (!canonical) return;
      const key = canonical.toLowerCase();
      if (key === 'management') return;
      const isLdr = LEADERS_LIST.some((l) => l.toLowerCase() === key);
      if (!allBdmMap[key]) {
        allBdmMap[key] = {
          name: canonical,
          isLeader: isLdr,
          leads: [],
          leaderName: dbBdmLeaderMap[key] || dbBdmLeaderMap[canonical] || BDM_LEADER_MAP[canonical] || null,
          salesTarget: dbBdmTargetMap[key] || dbBdmTargetMap[canonical] || BDM_TARGET_MAP[canonical] || 0,
        };
      }
    });

    // 2. Distribute summaryRows (full dataset across all months & statuses) to BDMs and Leaders
    summaryRows.forEach((l) => {
      const bdm1 = getCanonicalBdmName(l.bdmName1);
      const bdm2 = getCanonicalBdmName(l.bdmName2);
      const ldr = getCanonicalBdmName(l.leaderName);

      const namesToAssign = new Set();
      if (bdm1 && bdm1.toLowerCase() !== 'management') namesToAssign.add(bdm1);
      if (bdm2 && bdm2.toLowerCase() !== 'management' && bdm2.toLowerCase() !== bdm1.toLowerCase()) namesToAssign.add(bdm2);

      namesToAssign.forEach((canonical) => {
        const key = canonical.toLowerCase();
        if (key === 'management') return;
        const isLdr = LEADERS_LIST.some((l) => l.toLowerCase() === key);
        if (!allBdmMap[key]) {
          allBdmMap[key] = {
            name: canonical,
            isLeader: isLdr,
            leads: [],
            leaderName: ldr || null,
            salesTarget: dbBdmTargetMap[key] || dbBdmTargetMap[canonical] || BDM_TARGET_MAP[canonical] || 0,
          };
        }
        allBdmMap[key].leads.push(l);
        if (ldr && !allBdmMap[key].leaderName && !allBdmMap[key].isLeader) {
          allBdmMap[key].leaderName = ldr;
        }
      });

      // If leader is also in allBdmMap and not already having this lead directly (only if Lead Sharing)
      const isLeadSharing = (l.closerStatus || '').toUpperCase().includes('LEAD SHARING');
      if (ldr) {
        const ldrKey = ldr.toLowerCase();
        if (ldrKey !== 'management') {
          const hasDirectly = Array.from(namesToAssign).some((n) => n.toLowerCase() === ldrKey);
          if (allBdmMap[ldrKey] && !hasDirectly && isLeadSharing) {
            if (!allBdmMap[ldrKey].teamLeads) allBdmMap[ldrKey].teamLeads = [];
            allBdmMap[ldrKey].teamLeads.push(l);
          }
        }
      }
    });

    // Fetch archived qualified prospects from overdue_leads_pool so BDM/Admin prospect counts remain unchanged
    const archivedProspectsByBdm = {};
    if (isAdmin) {
      try {
        const poolProspectRows = await prisma.$queryRawUnsafe(`
          SELECT
            "id", "originalLeadId", "companyName", "contactPerson", "mobileNo",
            "meetingStatus", "meetingProofUrl", "documentReceived", "receivedDocUrl",
            "sourceBdmName", "sourceBdmName2", "sourceLeaderName", "clientStatus",
            "dealValue", "originalCreatedAt"
          FROM "overdue_leads_pool"
          WHERE "isQualifiedProspect" = TRUE
        `);
        (poolProspectRows || []).forEach((pr) => {
          const synth = {
            id: `pool_${pr.id}`,
            companyName: pr.companyName,
            contactPerson: pr.contactPerson,
            mobileNo: pr.mobileNo,
            meetingStatus: pr.meetingStatus,
            meetingProofUrl: pr.meetingProofUrl,
            documentReceived: pr.documentReceived,
            receivedDocUrl: pr.receivedDocUrl,
            bdmName1: pr.sourceBdmName,
            bdmName2: pr.sourceBdmName2,
            leaderName: pr.sourceLeaderName,
            clientStatus: pr.clientStatus,
            leadStatus: 'OVERDUE_RELEASED',
            dealValue: pr.dealValue,
            createdAt: pr.originalCreatedAt,
            fromOverduePool: true,
          };
          const assignName = (raw) => {
            const c = getCanonicalBdmName(raw);
            if (!c || c.toLowerCase() === 'management') return;
            const k = c.toLowerCase();
            if (!archivedProspectsByBdm[k]) archivedProspectsByBdm[k] = [];
            archivedProspectsByBdm[k].push(synth);
          };
          assignName(pr.sourceBdmName);
          if (pr.sourceBdmName2 && pr.sourceBdmName2 !== pr.sourceBdmName) {
            assignName(pr.sourceBdmName2);
          }
        });
      } catch (e) {
        console.error('[LMS] Failed to load archived prospects:', e.message);
      }
    }

    // 3. Transform into rich card objects
    const todayStr = new Date().toISOString().split('T')[0];
    const allBdmPerformance = Object.values(allBdmMap).map((entry) => {
      const seenLeadIds = new Set();
      const mLeads = [];
      [...(entry.leads || []), ...(entry.teamLeads || [])].forEach((l) => {
        if (!seenLeadIds.has(l.id)) {
          seenLeadIds.add(l.id);
          mLeads.push(l);
        }
      });
      const isWonLead = (l) => l.leadStatus === 'CLOSED_WON' || (l.clientStatus || '').toLowerCase().trim() === 'closed';
      const isLostLead = (l) => l.leadStatus === 'CLOSED_LOST' || (l.clientStatus || '').toLowerCase().trim() === 'lost';
      const isActiveLead = (l) => !isWonLead(l) && !isLostLead(l);

      const activeLeads = mLeads.filter(isActiveLead).length;
      const hotCount = mLeads.filter((l) => isActiveLead(l) && (l.clientStatus || '').toLowerCase().trim() === 'hot').length;
      const warmCount = mLeads.filter((l) => isActiveLead(l) && (l.clientStatus || 'warm').toLowerCase().trim() === 'warm').length;
      const lostCount = mLeads.filter(isLostLead).length;
      const closedCount = mLeads.filter(isWonLead).length;

      const hotValue = mLeads.filter((l) => isActiveLead(l) && (l.clientStatus || '').toLowerCase().trim() === 'hot')
        .reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0);
      const warmValue = mLeads.filter((l) => isActiveLead(l) && (l.clientStatus || 'warm').toLowerCase().trim() === 'warm')
        .reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0);
      const closedValue = mLeads.filter(isWonLead)
        .reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0);
      const totalFunnel = mLeads.filter(isActiveLead)
        .reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0);

      const meetingLeads = mLeads.filter((l) => l.meetingDate || (l.meetingStatus && l.meetingStatus !== 'None'));
      const sortedMeetings = [...meetingLeads].sort((a, b) => {
        const da = a.meetingDate ? new Date(a.meetingDate).getTime() : 0;
        const db = b.meetingDate ? new Date(b.meetingDate).getTime() : 0;
        return db - da;
      });
      const nextMeetingLead = sortedMeetings[0] || null;

      const allFollowUps = [];
      mLeads.forEach((l) => {
        let fus = [];
        if (Array.isArray(l.followUps)) fus = l.followUps;
        else if (typeof l.followUps === 'string') {
          try { fus = JSON.parse(l.followUps); } catch {}
        }
        if (Array.isArray(fus)) {
          fus.forEach((fu) => {
            allFollowUps.push({
              ...fu,
              companyName: l.companyName,
              leadId: l.id,
            });
          });
        }
      });
      allFollowUps.sort((a, b) => new Date(b.addedAt || b.date).getTime() - new Date(a.addedAt || a.date).getTime());
      const lastFollowUp = allFollowUps[0] || null;

      const activeLeadsWithEdc = mLeads.filter((l) => l.expectedDateOfCloser && l.leadStatus !== 'CLOSED_WON' && l.leadStatus !== 'CLOSED_LOST');
      activeLeadsWithEdc.sort((a, b) => new Date(a.expectedDateOfCloser) - new Date(b.expectedDateOfCloser));
      const nearestEdcLead = activeLeadsWithEdc[0] || mLeads.find((l) => l.expectedDateOfCloser) || null;

      let pendingFollowupsCount = 0;
      let maxDaysOverdue = 0;

      mLeads.forEach((l) => {
        const { isOverdue, daysOverdue } = getLeadOverdueStatus(l, todayStr);
        if (isOverdue) {
          pendingFollowupsCount++;
          if (daysOverdue > maxDaysOverdue) {
            maxDaysOverdue = daysOverdue;
          }
        }
      });

      const modalLeads = mLeads.map((l) => {
        const { isOverdue, daysOverdue: overdueDays } = getLeadOverdueStatus(l, todayStr);

        return {
          id: l.id,
          companyName: l.companyName,
          directorName: l.directorName,
          mobileNo: l.mobileNo,
          closerStatus: l.closerStatus,
          sourcingStatus: l.sourcingStatus,
          meetingStatus: l.meetingStatus,
          meetingDate: l.meetingDate,
          meetingProofUrl: l.meetingProofUrl || null,
          meetingProofName: l.meetingProofName || null,
          documentReceived: l.documentReceived || 'NO',
          receivedDocUrl: l.receivedDocUrl || null,
          receivedDocName: l.receivedDocName || null,
          clientStatus: l.clientStatus,
          leadStatus: l.leadStatus,
          dealValue: l.dealValue,
          expectedDateOfCloser: l.expectedDateOfCloser,
          nextFollowUpDate: l.nextFollowUpDate,
          followUps: l.followUps,
          bdmName1: l.bdmName1,
          bdmName2: l.bdmName2,
          leaderName: l.leaderName,
          createdAt: l.createdAt,
          isOverdue,
          overdueDays,
        };
      });

      const entryKey = (entry.name || '').toLowerCase().trim();
      let selfNotSharingCount = 0;
      let selfSharingCount = 0;
      let selfSharingFunnel = 0;
      let sharedByOtherCount = 0;
      let sharedByOtherFunnel = 0;
      let selfNotSharingActive = 0;
      let selfNotSharingHot = 0;
      let selfNotSharingWarm = 0;
      let selfNotSharingWon = 0;
      let selfNotSharingLost = 0;
      let selfNotSharingOverdue = 0;
      let selfNotSharingFunnel = 0;

      mLeads.forEach((l) => {
        const b1 = getCanonicalBdmName(l.bdmName1).toLowerCase().trim();
        const b2Raw = getCanonicalBdmName(l.bdmName2).toLowerCase().trim();
        const b2 = b2Raw && b2Raw !== 'management' ? b2Raw : '';
        const ldrRaw = getCanonicalBdmName(l.leaderName).toLowerCase().trim();
        const ldr = ldrRaw && ldrRaw !== 'management' ? ldrRaw : '';
        const isLeadSharingFlag = String(l.closerStatus || '').toUpperCase().includes('LEAD SHARING');
        const isSharedLead = isLeadSharingFlag || Boolean(b2 && b2 !== b1);

        if (b1 === entryKey) {
          if (isSharedLead) {
            selfSharingCount++;
            if (isActiveLead(l)) {
              selfSharingFunnel += parseFloat(l.dealValue) || 0;
            }
          } else {
            selfNotSharingCount++;
            if (isWonLead(l)) {
              selfNotSharingWon++;
            } else if (isLostLead(l)) {
              selfNotSharingLost++;
            } else {
              selfNotSharingActive++;
              const csLower = (l.clientStatus || 'warm').toLowerCase().trim();
              if (csLower === 'hot') selfNotSharingHot++;
              else selfNotSharingWarm++;
              selfNotSharingFunnel += parseFloat(l.dealValue) || 0;
            }
            const { isOverdue: snsOverdue } = getLeadOverdueStatus(l, todayStr);
            if (snsOverdue) selfNotSharingOverdue++;
          }
        } else {
          const isExplicitShare = b2 === entryKey;
          const isImplicitLeaderShare = !b2 && isLeadSharingFlag && ldr === entryKey;
          if (isExplicitShare || isImplicitLeaderShare) {
            sharedByOtherCount++;
            if (isActiveLead(l)) {
              sharedByOtherFunnel += parseFloat(l.dealValue) || 0;
            }
          }
        }
      });

      return {
        name: entry.name,
        isLeader: Boolean(entry.isLeader),
        leaderName: entry.leaderName,
        salesTarget: entry.salesTarget || BDM_TARGET_MAP[entry.name] || 0,
        totalLeads: mLeads.length,
        activeLeads,
        hotCount,
        hotValue,
        warmCount,
        warmValue,
        lostCount,
        closedCount,
        closedValue,
        meetingCount: meetingLeads.length,
        nextMeetingLead,
        lastFollowUp,
        nearestEdcLead,
        totalFunnel,
        pendingFollowupsCount,
        maxDaysOverdue,
        selfNotSharingCount,
        selfSharingCount,
        selfSharingFunnel,
        sharedByOtherCount,
        sharedByOtherFunnel,
        selfNotSharingActive,
        selfNotSharingHot,
        selfNotSharingWarm,
        selfNotSharingWon,
        selfNotSharingLost,
        selfNotSharingOverdue,
        selfNotSharingFunnel,
        leads: modalLeads,
        archivedProspects: archivedProspectsByBdm[entry.name.toLowerCase()] || [],
      };
    });

    allBdmPerformance.sort((a, b) => {
      if (a.isLeader && !b.isLeader) return -1;
      if (!a.isLeader && b.isLeader) return 1;
      return (b.totalFunnel || 0) - (a.totalFunnel || 0) || (b.totalLeads || 0) - (a.totalLeads || 0);
    });

    // Only send allBdmPerformance to Admin users (non-Admin BDMs don't render the Admin BDM Cockpit)
    analytics.allBdmPerformance = isAdmin ? allBdmPerformance : [];

    const responsePayload = {
      leads,
      pagination: {
        page: isAll ? 1 : page,
        limit: isAll ? total : limit,
        total,
        totalPages,
      },
      analytics,
      userRole: req.user.role,
      userName: req.user.fullName,
    };
    leadsCache.set(cacheKey, { timestamp: Date.now(), data: responsePayload });
    return res.json(responsePayload);
  } catch (error) {
    console.error('[LMS] Fetch leads error:', error);
    return res.status(500).json({ error: 'Failed to retrieve LMS leads: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// POST /api/leads - Create a New Lead (WITH MANDATORY QUOTATION FILE & CLIENT STATUS)
// -----------------------------------------------------------------------------
router.post('/', authenticateToken, requireRoles('BDM', 'ADMIN'), upload.single('quotation'), async (req, res) => {
  try {
    await ensureLeadsTable();

    const {
      companyName,
      directorName,
      mobileNo,
      emailId,
      leaderName,
      bdmName1,
      bdmName2,
      closerStatus,
      clientStatus,
      sourcingStatus,
      meetingStatus,
      meetingDate,
      expectedDateOfCloser,
      leadStatus,
      dealValue,
      remarks,
      parentLeadId,
      quotationFilePath,
      quotationFileName: bodyQuotationFileName,
      quotationFileSize: bodyQuotationFileSize,
      meetingProofPath,
      meetingProofName: bodyMeetingProofName,
      meetingProofSize: bodyMeetingProofSize,
      documentReceived: bodyDocumentReceived,
      receivedDocPath,
      receivedDocName: bodyReceivedDocName,
      receivedDocSize: bodyReceivedDocSize,
    } = req.body;

    const cleanParentLeadId = parentLeadId && String(parentLeadId).trim() ? String(parentLeadId).trim() : null;
    const file = req.file;

    // 1. Validate Required Text Fields first
    if (!companyName || !companyName.trim()) {
      return res.status(400).json({ error: 'Company Name is mandatory. Please enter the client company name.' });
    }
    const phoneVal = validateLeadPhoneNumber(mobileNo);
    if (!phoneVal.valid) {
      return res.status(400).json({ error: phoneVal.error });
    }
    const cleanPhone = phoneVal.cleanPhone;
    const phoneDigits = phoneVal.digits;
    const coreDigits = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;

    const cleanEmailId = emailId ? String(emailId).trim() : '';
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmailId || !emailRegex.test(cleanEmailId)) {
      return res.status(400).json({ error: 'Client Email ID is mandatory. Please enter a valid email address.' });
    }

    // 2. Duplicate check by Company Name & Mobile Number
    // Only enforced for primary/new leads; bypassed when creating an additional requirement linked via parentLeadId
    const normCompanyName = (companyName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!normCompanyName) {
      return res.status(400).json({ error: 'Company Name must contain valid alphanumeric characters.' });
    }

    if (cleanParentLeadId) {
      const parentRows = await prisma.$queryRawUnsafe(
        `SELECT "id" FROM "leads" WHERE "id" = $1 LIMIT 1`,
        cleanParentLeadId
      );
      if (!parentRows || parentRows.length === 0) {
        return res.status(404).json({ error: 'Original parent lead not found.' });
      }
    } else {
      const existingCompanyLeads = await prisma.$queryRawUnsafe(
        `SELECT "id", "companyName" FROM "leads" WHERE REGEXP_REPLACE(LOWER("companyName"), '[^a-z0-9]', '', 'g') = $1 LIMIT 1`,
        normCompanyName
      );
      if (existingCompanyLeads && existingCompanyLeads.length > 0) {
        return res.status(400).json({
          error: `A lead with company name "${existingCompanyLeads[0].companyName}" already exists in LMS. Company Name must be strictly unique.`,
        });
      }

      const existingPhoneLeads = await prisma.$queryRawUnsafe(
        `SELECT "id", "companyName" FROM "leads" 
         WHERE "mobileNo" = $1 
            OR REGEXP_REPLACE("mobileNo", '\\D', '', 'g') = $2 
            OR (LENGTH($3) >= 10 AND RIGHT(REGEXP_REPLACE("mobileNo", '\\D', '', 'g'), 10) = $3)
         LIMIT 1`,
        cleanPhone,
        phoneDigits,
        coreDigits
      );
      if (existingPhoneLeads && existingPhoneLeads.length > 0) {
        return res.status(400).json({
          error: `A lead with mobile number ${cleanPhone} already exists (${existingPhoneLeads[0].companyName}). Each lead must have a unique phone number in LMS.`,
        });
      }
    }

    // Ensure Leader is strictly fetched from stored user data for BDM
    let finalLeaderName = (leaderName || '').trim();
    if (req.user.role === 'BDM') {
      const u = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { leaderName: true, fullName: true },
      });
      if (u?.leaderName && u.leaderName.trim()) {
        finalLeaderName = u.leaderName.trim();
      } else if (u?.fullName && BDM_LEADER_MAP[u.fullName]) {
        finalLeaderName = BDM_LEADER_MAP[u.fullName];
      }
    }

    if (!finalLeaderName && !leaderName) {
      return res.status(400).json({ error: "Leader's Name is mandatory." });
    }
    if (!finalLeaderName) {
      finalLeaderName = leaderName.trim();
    }
    if (!bdmName1) {
      return res.status(400).json({ error: "BDM's Name - I is mandatory." });
    }
    if (!closerStatus) {
      return res.status(400).json({ error: 'Closer Status is mandatory.' });
    }
    if (!sourcingStatus) {
      return res.status(400).json({ error: 'Sourcing Status is mandatory.' });
    }
    if (!meetingStatus) {
      return res.status(400).json({ error: 'Meeting Status is mandatory.' });
    }
    if (leadStatus && !LEAD_STAGES_LIST.includes(leadStatus)) {
      return res.status(400).json({
        error: `Invalid leadStatus "${leadStatus}". Allowed values: ${LEAD_STAGES_LIST.join(', ')}`,
      });
    }

    if (!meetingDate || !String(meetingDate).trim()) {
      return res.status(400).json({
        error: 'Meeting Date (First Follow-Up) is mandatory.',
      });
    }

    const isMeetingStatus = String(meetingStatus || '').trim().toLowerCase() === 'meeting';
    if (isMeetingStatus && (!meetingProofPath || !String(meetingProofPath).trim())) {
      return res.status(400).json({
        error: 'Meeting proof image is mandatory when Meeting is selected.',
      });
    }

    const normalizedDocReceived = String(bodyDocumentReceived || 'NO').trim().toUpperCase() === 'YES' ? 'YES' : 'NO';
    if (normalizedDocReceived === 'YES' && (!receivedDocPath || !String(receivedDocPath).trim())) {
      return res.status(400).json({
        error: 'Please upload the received document when Document Received is set to Yes.',
      });
    }

    if (meetingDate && isBeforeToday(meetingDate)) {
      return res.status(400).json({
        error: 'Meeting date cannot be in the past. Please select today or an upcoming date.',
      });
    }

    if (expectedDateOfCloser && isBeforeToday(expectedDateOfCloser)) {
      return res.status(400).json({
        error: 'Expected Date of Closer (EDC) cannot be in the past. Please select today or an upcoming date.',
      });
    }

    let quotationFileUrl = null;
    let quotationFileName = null;
    let quotationFileSize = null;

    if (quotationFilePath && !file) {
      const origName = bodyQuotationFileName || path.basename(quotationFilePath);
      const ext = path.extname(origName).toLowerCase();
      const validExtensions = ['.pdf', '.doc', '.docx'];
      if (!validExtensions.includes(ext)) {
        return res.status(400).json({
          error: `Invalid file extension "${ext}". Quotation must be in PDF (.pdf) or Word (.doc, .docx) format.`,
        });
      }
      quotationFileUrl = quotationFilePath;
      quotationFileName = origName.toUpperCase();
      quotationFileSize = bodyQuotationFileSize ? Number(bodyQuotationFileSize) : null;
    } else if (file) {
      const ext = path.extname(file.originalname).toLowerCase();
      const validExtensions = ['.pdf', '.doc', '.docx'];
      if (!validExtensions.includes(ext)) {
        return res.status(400).json({
          error: `Invalid file extension "${ext}". Quotation must be in PDF (.pdf) or Word (.doc, .docx) format.`,
        });
      }

      const cleanFileName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      const localFileName = `${Date.now()}_${cleanFileName}`;
      const storagePath = `leads/quotations/${localFileName}`;
      const mimeType = ext === '.pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

      quotationFileUrl = storagePath;
      quotationFileName = file.originalname ? file.originalname.toUpperCase() : file.originalname;
      quotationFileSize = file.size;

      // 1. Primary: Upload directly to Supabase Object Storage
      try {
        const { data, error } = await supabase.storage
          .from(BUCKET_NAME)
          .upload(storagePath, file.buffer, {
            contentType: file.mimetype || mimeType,
            upsert: false,
          });

        if (!error && data?.path) {
          quotationFileUrl = data.path;
        }
      } catch (e) {
        console.warn('[LMS] Supabase storage upload notice:', e.message);
      }

      // 2. Safe local filesystem caching (will not throw on read-only environments like Vercel Lambda)
      try {
        const localDir = path.join(__dirname, '../../uploads/quotations');
        if (!fs.existsSync(localDir)) {
          fs.mkdirSync(localDir, { recursive: true });
        }
        const localFilePath = path.join(localDir, localFileName);
        fs.writeFileSync(localFilePath, file.buffer);
        if (!quotationFileUrl) {
          quotationFileUrl = `/uploads/quotations/${localFileName}`;
        }
      } catch (fsErr) {
        // Gracefully ignored on read-only serverless filesystems (e.g. AWS Lambda / Vercel EROFS)
      }
    }

    const rawClientStatus = (clientStatus || 'Warm').trim().toLowerCase();
    let finalClientStatus = 'Warm';
    if (rawClientStatus === 'hot') finalClientStatus = 'Hot';
    else if (rawClientStatus === 'lost') finalClientStatus = 'Lost';
    else if (rawClientStatus === 'warm') finalClientStatus = 'Warm';

    const id = crypto.randomUUID();
    const edc = expectedDateOfCloser ? new Date(expectedDateOfCloser) : null;
    const parsedMeetingDate = meetingDate ? new Date(meetingDate) : null;
    const finalStage = leadStatus || 'OPEN';
    const finalValue = dealValue ? parseFloat(dealValue) : null;
    const initialFollowUpDate = parsedMeetingDate || edc || new Date();

    await prisma.$executeRawUnsafe(
      `INSERT INTO "leads" (
        "id", "companyName", "directorName", "mobileNo", "emailId",
        "leaderName", "bdmName1", "bdmName2", "closerStatus", "sourcingStatus",
        "meetingStatus", "meetingDate", "clientStatus", "expectedDateOfCloser", "leadStatus", "dealValue",
        "remarks", "quotationFileUrl", "quotationFileName", "quotationFileSize",
        "meetingProofUrl", "meetingProofName", "meetingProofSize",
        "documentReceived", "receivedDocUrl", "receivedDocName", "receivedDocSize",
        "createdById", "nextFollowUpDate", "parentLeadId", "hotMarkedAt", "warmMarkedAt", "createdAt", "updatedAt"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, NOW(), NOW())`,
      id,
      companyName.trim().toUpperCase(),
      directorName ? directorName.trim().toUpperCase() : null,
      mobileNo.trim(),
      emailId ? emailId.trim().toUpperCase() : null,
      finalLeaderName ? finalLeaderName.trim().toUpperCase() : 'MANAGEMENT',
      bdmName1 ? bdmName1.trim().toUpperCase() : bdmName1,
      bdmName2 && bdmName2.trim() && bdmName2.trim().toUpperCase() !== 'MANAGEMENT' ? bdmName2.trim().toUpperCase() : null,
      closerStatus ? closerStatus.trim().toUpperCase() : closerStatus,
      sourcingStatus ? sourcingStatus.trim().toUpperCase() : sourcingStatus,
      meetingStatus ? meetingStatus.trim().toUpperCase() : meetingStatus,
      parsedMeetingDate,
      finalClientStatus || 'Warm',
      edc,
      finalStage ? finalStage.trim().toUpperCase() : 'OPEN',
      finalValue,
      remarks ? remarks.trim().toUpperCase() : null,
      quotationFileUrl,
      quotationFileName,
      quotationFileSize,
      meetingProofPath ? String(meetingProofPath).trim() : null,
      bodyMeetingProofName ? String(bodyMeetingProofName).trim() : null,
      bodyMeetingProofSize ? parseInt(bodyMeetingProofSize, 10) || null : null,
      normalizedDocReceived,
      receivedDocPath ? String(receivedDocPath).trim() : null,
      bodyReceivedDocName ? String(bodyReceivedDocName).trim() : null,
      bodyReceivedDocSize ? parseInt(bodyReceivedDocSize, 10) || null : null,
      req.user.id,
      initialFollowUpDate,
      cleanParentLeadId,
      String(finalClientStatus || '').trim().toLowerCase() === 'hot' ? new Date() : null,
      String(finalClientStatus || 'warm').trim().toLowerCase() === 'warm' ? new Date() : null
    );

    const [created] = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    invalidateLeadsCaches();

    // Send LMS initial email: Lost feedback email if created as Lost, otherwise Enquiry confirmation email
    try {
      if (isLeadLostStatus(created)) {
        await dispatchInitialLostEmailIfNeeded({
          previousLead: null,
          updatedLead: created,
          fallbackUser: req.user,
        });
      } else {
        const bdmUser = await findBdmUserForLead(created, req.user);
        await sendLmsEnquiryEmail({
          lead: created,
          bdmUser: bdmUser || req.user,
        });
      }
    } catch (mailErr) {
      console.error('[LMS] Lead creation email dispatch warning:', mailErr.message);
    }

    return res.status(201).json({
      message: quotationFileName ? 'Lead created successfully with quotation document.' : 'Lead created successfully.',
      lead: created,
    });
  } catch (error) {
    if (error.code === '23505' || error.code === 'P2002' || (error.message && error.message.includes('unique'))) {
      return res.status(400).json({ error: 'A lead with this mobile number already exists. Phone numbers must be unique in LMS.' });
    }
    console.error('[LMS] Create lead error:', error);
    return res.status(500).json({ error: error.message || 'Failed to create lead.' });
  }
});

// -----------------------------------------------------------------------------
// GET /api/leads/:id/quotation - Download or View Quotation Document
// -----------------------------------------------------------------------------
router.get('/:id/quotation', authenticateToken, async (req, res) => {
  try {
    await ensureLeadsTable();
    const { id } = req.params;

    const [lead] = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    if (!lead || !lead.quotationFileUrl) {
      return res.status(404).json({ error: 'Quotation file not found for this lead.' });
    }

    // RBAC: Verify user has permission to access this lead's quotation
    if (!userCanAccessLead(lead, req.user)) {
      return res.status(403).json({ error: 'You are not authorized to view or download this quotation.' });
    }

    const filename = lead.quotationFileName || 'quotation';
    const isInline = req.query.inline === 'true';
    const isJsonAccept = req.headers.accept?.includes('application/json');

    // 1. Check local filesystem first
    if (lead.quotationFileUrl.startsWith('/uploads/')) {
      const fullPath = path.join(__dirname, '../..', lead.quotationFileUrl);
      if (fs.existsSync(fullPath)) {
        if (isInline) {
          res.setHeader('Content-Type', filename.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
          res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
          return fs.createReadStream(fullPath).pipe(res);
        }
        return res.download(fullPath, filename);
      }
    }

    // 2. Check local uploads folder for matching filename timestamp
    const localDir = path.join(__dirname, '../../uploads/quotations');
    if (fs.existsSync(localDir)) {
      const files = fs.readdirSync(localDir);
      const matched = files.find((f) => f.includes(lead.quotationFileName));
      if (matched) {
        const fullPath = path.join(localDir, matched);
        if (isInline) {
          res.setHeader('Content-Type', filename.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
          res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
          return fs.createReadStream(fullPath).pipe(res);
        }
        return res.download(path.join(localDir, matched), filename);
      }
    }

    // 3. Check Supabase Storage signed URL
    try {
      const signedUrl = await getSignedUrl(lead.quotationFileUrl);
      if (isInline && isJsonAccept) {
        return res.json({ signedUrl, fileName: filename });
      }
      return res.redirect(signedUrl);
    } catch (err) {
      console.error('[LMS] Signed URL error:', err);
      return res.status(500).json({ error: 'Could not access quotation from storage: ' + err.message });
    }
  } catch (error) {
    console.error('[LMS] Quotation retrieval error:', error);
    return res.status(500).json({ error: 'Failed to retrieve quotation: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// GET /api/leads/:id/meeting-proof - Signed URL for Meeting Proof image
// -----------------------------------------------------------------------------
router.get('/:id/meeting-proof', authenticateToken, async (req, res) => {
  try {
    await ensureLeadsTable();
    const { id } = req.params;
    const [lead] = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    if (!lead || !lead.meetingProofUrl) {
      return res.status(404).json({ error: 'Meeting proof not found for this lead.' });
    }
    if (!userCanAccessLead(lead, req.user)) {
      return res.status(403).json({ error: 'Not authorized to view this meeting proof.' });
    }
    const signedUrl = await getSignedUrl(lead.meetingProofUrl);
    if (req.query.inline === 'true' && req.headers.accept?.includes('application/json')) {
      return res.json({ signedUrl, fileName: lead.meetingProofName || 'meeting-proof' });
    }
    return res.redirect(signedUrl);
  } catch (error) {
    console.error('[LMS] Meeting proof retrieval error:', error);
    return res.status(500).json({ error: 'Failed to retrieve meeting proof: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// GET /api/leads/:id/received-doc - Signed URL for Received Document
// -----------------------------------------------------------------------------
router.get('/:id/received-doc', authenticateToken, async (req, res) => {
  try {
    await ensureLeadsTable();
    const { id } = req.params;
    const [lead] = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    if (!lead || !lead.receivedDocUrl) {
      return res.status(404).json({ error: 'Received document not found for this lead.' });
    }
    if (!userCanAccessLead(lead, req.user)) {
      return res.status(403).json({ error: 'Not authorized to view this received document.' });
    }
    const signedUrl = await getSignedUrl(lead.receivedDocUrl);
    if (req.query.inline === 'true' && req.headers.accept?.includes('application/json')) {
      return res.json({ signedUrl, fileName: lead.receivedDocName || 'received-document' });
    }
    return res.redirect(signedUrl);
  } catch (error) {
    console.error('[LMS] Received document retrieval error:', error);
    return res.status(500).json({ error: 'Failed to retrieve received document: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// PATCH /api/leads/:id - Update Lead
// -----------------------------------------------------------------------------
router.patch('/:id', authenticateToken, requireRoles('BDM', 'ADMIN'), async (req, res) => {
  try {
    await ensureLeadsTable();

    const { id } = req.params;
    const existing = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    const currentLead = existing[0];
    if (!userCanAccessLead(currentLead, req.user)) {
      return res.status(403).json({ error: 'You are not authorized to update this lead.' });
    }

    const {
      companyName,
      directorName,
      mobileNo,
      emailId,
      leaderName,
      bdmName1,
      bdmName2,
      closerStatus,
      clientStatus,
      sourcingStatus,
      meetingStatus,
      meetingDate,
      expectedDateOfCloser,
      leadStatus,
      dealValue,
      remarks,
    } = req.body;

    const updates = [];
    const params = [];
    let pIdx = 1;

    if (companyName !== undefined) {
      const cleanCompany = (companyName || '').trim();
      const normCompany = cleanCompany.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!normCompany) {
        return res.status(400).json({ error: 'Company Name must contain valid alphanumeric characters.' });
      }
      const existingCompanyLeads = await prisma.$queryRawUnsafe(
        `SELECT "id", "companyName" FROM "leads" WHERE REGEXP_REPLACE(LOWER("companyName"), '[^a-z0-9]', '', 'g') = $1 AND "id" != $2 LIMIT 1`,
        normCompany,
        id
      );
      if (existingCompanyLeads && existingCompanyLeads.length > 0) {
        return res.status(400).json({
          error: `A lead with company name "${existingCompanyLeads[0].companyName}" already exists in LMS. Company Name must be strictly unique.`,
        });
      }
      updates.push(`"companyName" = $${pIdx++}`);
      params.push(cleanCompany.toUpperCase());
    }
    if (directorName !== undefined) {
      updates.push(`"directorName" = $${pIdx++}`);
      params.push(directorName ? directorName.trim().toUpperCase() : null);
    }
    if (mobileNo !== undefined) {
      const phoneVal = validateLeadPhoneNumber(mobileNo);
      if (!phoneVal.valid) {
        return res.status(400).json({ error: phoneVal.error });
      }
      const cleanPhone = phoneVal.cleanPhone;
      const phoneDigits = phoneVal.digits;
      const coreDigits = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;

      const existingPhoneLeads = await prisma.$queryRawUnsafe(
        `SELECT "id", "companyName" FROM "leads" 
         WHERE ("mobileNo" = $1 
            OR REGEXP_REPLACE("mobileNo", '\\D', '', 'g') = $2 
            OR (LENGTH($3) >= 10 AND RIGHT(REGEXP_REPLACE("mobileNo", '\\D', '', 'g'), 10) = $3))
           AND "id" != $4 
         LIMIT 1`,
        cleanPhone,
        phoneDigits,
        coreDigits,
        id
      );
      if (existingPhoneLeads && existingPhoneLeads.length > 0) {
        return res.status(400).json({
          error: `A lead with mobile number ${cleanPhone} already exists (${existingPhoneLeads[0].companyName}). Phone numbers must be unique in LMS.`,
        });
      }
      updates.push(`"mobileNo" = $${pIdx++}`);
      params.push(cleanPhone);
    }
    if (emailId !== undefined) {
      updates.push(`"emailId" = $${pIdx++}`);
      params.push(emailId ? emailId.trim().toUpperCase() : null);
    }
    if (leaderName !== undefined) {
      updates.push(`"leaderName" = $${pIdx++}`);
      params.push(leaderName ? leaderName.trim().toUpperCase() : leaderName);
    }
    if (bdmName1 !== undefined) {
      updates.push(`"bdmName1" = $${pIdx++}`);
      params.push(bdmName1 ? bdmName1.trim().toUpperCase() : bdmName1);
    }
    if (bdmName2 !== undefined) {
      updates.push(`"bdmName2" = $${pIdx++}`);
      const cleanBdm2 = bdmName2 ? bdmName2.trim().toUpperCase() : null;
      params.push(cleanBdm2 && cleanBdm2 !== 'MANAGEMENT' ? cleanBdm2 : null);
    }
    if (closerStatus !== undefined) {
      updates.push(`"closerStatus" = $${pIdx++}`);
      params.push(closerStatus ? closerStatus.trim().toUpperCase() : closerStatus);
    }
    if (clientStatus !== undefined) {
      const prevNorm = String(existing.clientStatus || 'Warm').trim().toLowerCase();
      const raw = (clientStatus || 'Warm').trim().toLowerCase();
      let norm = 'Warm';
      if (raw === 'hot') norm = 'Hot';
      else if (raw === 'lost') norm = 'Lost';
      else if (raw === 'warm') norm = 'Warm';

      if (prevNorm === 'hot' && norm === 'Warm') {
        return res.status(400).json({
          error: 'A Hot lead cannot be converted back to Warm.',
        });
      }

      updates.push(`"clientStatus" = $${pIdx++}`);
      params.push(norm);

      if (prevNorm !== 'hot' && norm === 'Hot') {
        updates.push(`"hotMarkedAt" = NOW()`);
      }
    }
    if (sourcingStatus !== undefined) {
      updates.push(`"sourcingStatus" = $${pIdx++}`);
      params.push(sourcingStatus ? sourcingStatus.trim().toUpperCase() : sourcingStatus);
    }
    if (meetingStatus !== undefined) {
      updates.push(`"meetingStatus" = $${pIdx++}`);
      params.push(meetingStatus ? meetingStatus.trim().toUpperCase() : meetingStatus);
    }
    if (meetingDate !== undefined) {
      if (meetingDate && isBeforeToday(meetingDate)) {
        return res.status(400).json({
          error: 'Meeting date cannot be in the past. Please select today or an upcoming date.',
        });
      }
      updates.push(`"meetingDate" = $${pIdx++}`);
      params.push(meetingDate ? new Date(meetingDate) : null);
    }
    if (expectedDateOfCloser !== undefined) {
      if (expectedDateOfCloser && isBeforeToday(expectedDateOfCloser)) {
        return res.status(400).json({
          error: 'Expected Date of Closer (EDC) cannot be in the past. Please select today or an upcoming date.',
        });
      }
      updates.push(`"expectedDateOfCloser" = $${pIdx++}`);
      params.push(expectedDateOfCloser ? new Date(expectedDateOfCloser) : null);
    }
    if (leadStatus !== undefined) {
      if (!LEAD_STAGES_LIST.includes(leadStatus) && !LEAD_STAGES_LIST.includes(leadStatus.toUpperCase())) {
        return res.status(400).json({ error: `Invalid leadStatus "${leadStatus}". Allowed values: ${LEAD_STAGES_LIST.join(', ')}` });
      }
      updates.push(`"leadStatus" = $${pIdx++}`);
      params.push(leadStatus ? leadStatus.trim().toUpperCase() : leadStatus);
    }
    if (dealValue !== undefined) {
      updates.push(`"dealValue" = $${pIdx++}`);
      params.push(dealValue ? parseFloat(dealValue) : null);
    }
    if (remarks !== undefined) {
      updates.push(`"remarks" = $${pIdx++}`);
      params.push(remarks ? remarks.trim().toUpperCase() : null);
    }

    updates.push(`"updatedAt" = NOW()`);

    params.push(id);
    const updateSql = `UPDATE "leads" SET ${updates.join(', ')} WHERE "id" = $${pIdx} RETURNING *`;

    const [updated] = await prisma.$queryRawUnsafe(updateSql, ...params);
    invalidateLeadsCaches();

    if (!isLeadLostStatus(existing) && isLeadLostStatus(updated)) {
      await dispatchInitialLostEmailIfNeeded({
        previousLead: existing,
        updatedLead: updated,
        fallbackUser: req.user,
      });
    }

    return res.json({
      message: 'Lead updated successfully.',
      lead: updated,
    });
  } catch (error) {
    if (error.code === '23505' || error.code === 'P2002' || (error.message && error.message.includes('unique'))) {
      return res.status(400).json({ error: 'A lead with this mobile number already exists. Phone numbers must be unique in LMS.' });
    }
    console.error('[LMS] Update lead error:', error);
    return res.status(500).json({ error: 'Failed to update lead: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// POST /api/leads/:id/follow-up - Add Frozen Follow-up Status Entry
// -----------------------------------------------------------------------------
router.post('/:id/follow-up', authenticateToken, requireRoles('BDM', 'ADMIN'), async (req, res) => {
  try {
    await ensureLeadsTable();
    const { id } = req.params;
    const { date, status, remarks, expectedDateOfCloser } = req.body;

    if (!date) {
      return res.status(400).json({ error: 'Follow-up date is mandatory.' });
    }
    if (isBeforeToday(date)) {
      return res.status(400).json({
        error: 'Follow-up date cannot be in the past. Please select today or an upcoming date.',
      });
    }
    if (!status) {
      return res.status(400).json({ error: 'Follow-up status is mandatory.' });
    }

    // Optional EDC validation: cannot be in the past
    let finalEdcDate = null;
    let shouldUpdateEdc = false;
    if (expectedDateOfCloser !== undefined) {
      shouldUpdateEdc = true;
      if (expectedDateOfCloser && expectedDateOfCloser.toString().trim()) {
        const edcStr = expectedDateOfCloser.toString().trim();
        if (isBeforeToday(edcStr)) {
          return res.status(400).json({
            error: 'Expected Date of Closer (EDC) cannot be in the past. Please select today or an upcoming date.',
          });
        }
        finalEdcDate = new Date(edcStr);
        if (isNaN(finalEdcDate.getTime())) finalEdcDate = null;
      }
    }

    const validStatuses = ['Hot', 'Warm', 'Closed', 'Lost'];
    const matchedStatus = validStatuses.find((s) => s.toLowerCase() === status.trim().toLowerCase());
    if (!matchedStatus) {
      return res.status(400).json({ error: `Invalid status "${status}". Allowed: ${validStatuses.join(', ')}` });
    }

    const [lead] = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    if (!lead) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    if (!userCanAccessLead(lead, req.user)) {
      return res.status(403).json({ error: 'You are not authorized to add follow-up to this lead.' });
    }

    // New immutable/frozen entry
    const newEntry = {
      id: crypto.randomUUID(),
      date: date,
      status: matchedStatus.toUpperCase(),
      remarks: remarks && remarks.trim() ? remarks.trim().toUpperCase() : null,
      expectedDateOfCloser: finalEdcDate ? finalEdcDate.toISOString() : (shouldUpdateEdc ? null : (lead.expectedDateOfCloser ? new Date(lead.expectedDateOfCloser).toISOString() : null)),
      addedAt: new Date().toISOString(),
      addedById: req.user.id,
      addedByName: req.user.fullName ? req.user.fullName.toUpperCase() : 'BDM',
    };

    // Synchronize clientStatus and leadStatus accordingly
    let finalClientStatus = lead.clientStatus ? (
      lead.clientStatus.trim().toLowerCase() === 'hot' ? 'Hot' :
      lead.clientStatus.trim().toLowerCase() === 'lost' ? 'Lost' : 'Warm'
    ) : 'Warm';
    let finalLeadStatus = (lead.leadStatus || 'OPEN').toUpperCase();

    if (['hot', 'warm', 'lost'].includes(matchedStatus.toLowerCase())) {
      finalClientStatus = matchedStatus.charAt(0).toUpperCase() + matchedStatus.slice(1).toLowerCase();
    } else if (matchedStatus.toUpperCase() === 'CLOSED') {
      finalLeadStatus = 'CLOSED_WON';
    }

    // Atomic SQL JSONB append to prevent race conditions and update nextFollowUpDate and EDC
    const followUpDateObj = new Date(date);
    const queryParams = [
      JSON.stringify([newEntry]),
      finalClientStatus,
      finalLeadStatus,
      isNaN(followUpDateObj.getTime()) ? new Date() : followUpDateObj,
    ];
    let edcSqlClause = '';
    if (shouldUpdateEdc) {
      queryParams.push(finalEdcDate);
      edcSqlClause = `, "expectedDateOfCloser" = $${queryParams.length}`;
    }
    queryParams.push(id);
    const idParamPos = queryParams.length;

    await prisma.$executeRawUnsafe(
      `UPDATE "leads" SET 
        "followUps" = COALESCE("followUps", '[]'::jsonb) || $1::jsonb,
        "clientStatus" = $2,
        "leadStatus" = $3,
        "nextFollowUpDate" = $4
        ${edcSqlClause},
        "updatedAt" = NOW()
      WHERE "id" = $${idParamPos}`,
      ...queryParams
    );

    const updatedLeadForLostCheck = {
      ...lead,
      clientStatus: finalClientStatus,
      leadStatus: finalLeadStatus,
    };
    if (!isLeadLostStatus(lead) && isLeadLostStatus(updatedLeadForLostCheck)) {
      await dispatchInitialLostEmailIfNeeded({
        previousLead: lead,
        updatedLead: updatedLeadForLostCheck,
        fallbackUser: req.user,
      });
    }

    const [updated] = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    const updatedFollowUps = typeof updated.followUps === 'string' ? JSON.parse(updated.followUps) : (updated.followUps || []);
    invalidateLeadsCaches();

    return res.status(200).json({
      message: `Follow-up on ${date} (${matchedStatus}) recorded and frozen successfully.`,
      followUp: newEntry,
      followUps: updatedFollowUps,
      lead: updated,
    });
  } catch (error) {
    console.error('[LMS] Follow-up recording error:', error);
    return res.status(500).json({ error: 'Failed to record follow-up: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// DELETE /api/leads/:id - Delete a Lead (Admin only)
// -----------------------------------------------------------------------------
router.delete('/:id', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    await ensureLeadsTable();
    const { id } = req.params;

    const existing = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    const leadSnapshot = existing[0];
    await archiveDeletedRecord({
      recordType: 'LEAD',
      originalId: id,
      recordCode: leadSnapshot.leadCode || id.slice(0, 8).toUpperCase(),
      title: leadSnapshot.companyName || leadSnapshot.clientName || leadSnapshot.contactName || 'Deleted Lead',
      deletedByUser: req.user,
      snapshot: leadSnapshot,
    });

    await prisma.$executeRawUnsafe(`DELETE FROM "leads" WHERE "id" = $1`, id);
    invalidateLeadsCaches();

    return res.json({ message: 'Lead deleted successfully.', id });
  } catch (error) {
    console.error('[LMS] Delete lead error:', error);
    return res.status(500).json({ error: 'Failed to delete lead: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// GET /api/leads/notifications/my - Notifications for the authenticated user
// -----------------------------------------------------------------------------
router.get('/notifications/my', authenticateToken, async (req, res) => {
  try {
    const cacheKey = `${req.user.id}:${req.user.role}`;
    const cached = leadNotifCache.get(cacheKey);
    if (!req.query.refresh && cached && Date.now() - cached.timestamp < LEAD_NOTIF_CACHE_TTL_MS) {
      return res.json(cached.data);
    }

    const rawName = req.user.fullName || '';
    const cleanName = rawName.replace(/\s*\([^)]*\)/g, '').trim().toUpperCase();
    const isAdmin = req.user.role === 'ADMIN';

    let notifications = [];
    if (isAdmin) {
      notifications = await prisma.$queryRawUnsafe(
        `SELECT * FROM "lead_notifications" ORDER BY "createdAt" DESC LIMIT 50`
      );
    } else {
      notifications = await prisma.$queryRawUnsafe(
        `SELECT * FROM "lead_notifications" 
         WHERE UPPER("targetBdmName") LIKE $1 
            OR ($2 != '' AND $2 LIKE '%' || UPPER("targetBdmName") || '%')
            OR "targetUserId" = $3
         ORDER BY "createdAt" DESC LIMIT 50`,
        `%${cleanName}%`,
        cleanName,
        req.user.id
      );
    }

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    const payload = { notifications, unreadCount };
    leadNotifCache.set(cacheKey, { timestamp: Date.now(), data: payload });

    return res.json(payload);
  } catch (error) {
    console.error('[LMS] Fetch notifications error:', error);
    return res.status(500).json({ error: 'Failed to fetch notifications: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// POST /api/leads/notifications/mark-read - Mark notifications as read
// -----------------------------------------------------------------------------
router.post('/notifications/mark-read', authenticateToken, async (req, res) => {
  try {
    await ensureLeadsTable();
    const { id } = req.body;
    const rawName = req.user.fullName || '';
    const cleanName = rawName.replace(/\s*\([^)]*\)/g, '').trim().toUpperCase();
    const isAdmin = req.user.role === 'ADMIN';

    if (id) {
      await prisma.$executeRawUnsafe(`UPDATE "lead_notifications" SET "isRead" = true WHERE "id" = $1`, id);
    } else if (isAdmin) {
      await prisma.$executeRawUnsafe(`UPDATE "lead_notifications" SET "isRead" = true`);
    } else {
      await prisma.$executeRawUnsafe(
        `UPDATE "lead_notifications" 
         SET "isRead" = true 
         WHERE UPPER("targetBdmName") LIKE $1 
            OR ($2 != '' AND $2 LIKE '%' || UPPER("targetBdmName") || '%')
            OR "targetUserId" = $3`,
        `%${cleanName}%`,
        cleanName,
        req.user.id
      );
    }

    leadNotifCache.clear();
    return res.json({ success: true });
  } catch (error) {
    console.error('[LMS] Mark read notifications error:', error);
    return res.status(500).json({ error: 'Failed to mark notifications as read: ' + error.message });
  }
});

// -----------------------------------------------------------------------------
// POST /api/leads/:id/revoke-reassign - Revoke and Reassign an Overdue Lead (Admin only)
// -----------------------------------------------------------------------------
router.post('/:id/revoke-reassign', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    await ensureLeadsTable();
    const { id } = req.params;
    const { newBdmName, newLeaderName, reason, nextFollowUpDate, handoverNotes } = req.body;

    if (!newBdmName || !newBdmName.trim()) {
      return res.status(400).json({ error: 'New BDM assignment is mandatory.' });
    }
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Reason for lead revocation is mandatory.' });
    }

    const [lead] = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    if (!lead) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    const previousBdm = (lead.bdmName1 || 'UNASSIGNED').trim().toUpperCase();
    const previousLeader = (lead.leaderName || 'Management').trim().toUpperCase();
    const targetNewBdm = newBdmName.trim().toUpperCase();
    const targetNewLeader = newLeaderName ? newLeaderName.trim().toUpperCase() : previousLeader;
    const cleanReason = reason.trim();

    // Compute next follow-up date
    let followUpDateObj = nextFollowUpDate ? new Date(nextFollowUpDate) : new Date(Date.now() + 86400000);
    if (isNaN(followUpDateObj.getTime())) {
      followUpDateObj = new Date(Date.now() + 86400000);
    }

    // 1. Audit trail in followUps array
    const auditEntry = {
      id: crypto.randomUUID(),
      date: followUpDateObj.toISOString().split('T')[0],
      status: 'WARM',
      remarks: `[LEAD REVOKED & REASSIGNED BY ADMIN] Revoked from ${previousBdm} and assigned to ${targetNewBdm}. Reason: ${cleanReason}${handoverNotes ? ` | Handover Notes: ${handoverNotes.trim()}` : ''}`,
      addedAt: new Date().toISOString(),
      addedById: req.user.id,
      addedByName: req.user.fullName ? req.user.fullName.toUpperCase() : 'ADMIN',
      isReassignment: true,
      revokedFrom: previousBdm,
      assignedTo: targetNewBdm,
      reason: cleanReason,
    };

    // 2. Reassignment history object
    const historyEntry = {
      id: crypto.randomUUID(),
      revokedAt: new Date().toISOString(),
      revokedFrom: previousBdm,
      revokedFromLeader: previousLeader,
      assignedTo: targetNewBdm,
      assignedToLeader: targetNewLeader,
      reason: cleanReason,
      handoverNotes: handoverNotes ? handoverNotes.trim() : null,
      revokedById: req.user.id,
      revokedByName: req.user.fullName || 'Admin',
    };

    // 3. Update lead in DB
    await prisma.$executeRawUnsafe(
      `UPDATE "leads" SET 
        "bdmName1" = $1,
        "leaderName" = $2,
        "nextFollowUpDate" = $3,
        "followUps" = COALESCE("followUps", '[]'::jsonb) || $4::jsonb,
        "reassignmentHistory" = COALESCE("reassignmentHistory", '[]'::jsonb) || $5::jsonb,
        "updatedAt" = NOW()
      WHERE "id" = $6`,
      targetNewBdm,
      targetNewLeader,
      followUpDateObj,
      JSON.stringify([auditEntry]),
      JSON.stringify([historyEntry]),
      id
    );

    // 4. Create notifications for BOTH previous BDM and new BDM
    const prevNotifId = crypto.randomUUID();
    const prevTitle = `Lead Revoked: ${lead.companyName}`;
    const prevMessage = `Admin revoked lead "${lead.companyName}" from your pipeline. Reason: "${cleanReason}". Reassigned to ${targetNewBdm}.`;

    const newNotifId = crypto.randomUUID();
    const newTitle = `New Lead Assigned: ${lead.companyName}`;
    const newMessage = `Admin assigned lead "${lead.companyName}" to your pipeline (previously with ${previousBdm}). Reason/Notes: "${cleanReason}".`;

    await prisma.$executeRawUnsafe(
      `INSERT INTO "lead_notifications" ("id", "targetBdmName", "title", "message", "type", "leadId", "companyName", "reason", "isRead", "createdAt")
       VALUES 
         ($1, $2, $3, $4, 'LEAD_REVOKED', $5, $6, $7, false, NOW()),
         ($8, $9, $10, $11, 'LEAD_ASSIGNED', $5, $6, $7, false, NOW())`,
      prevNotifId,
      previousBdm,
      prevTitle,
      prevMessage,
      lead.id,
      lead.companyName,
      cleanReason,
      newNotifId,
      targetNewBdm,
      newTitle,
      newMessage
    );

    const [updated] = await prisma.$queryRawUnsafe(`SELECT * FROM "leads" WHERE "id" = $1`, id);
    invalidateLeadsCaches();

    return res.json({
      message: `Lead "${lead.companyName}" was successfully revoked from ${previousBdm} and assigned to ${targetNewBdm}. Both BDMs have been notified.`,
      lead: updated,
    });
  } catch (error) {
    console.error('[LMS] Revoke & Reassign error:', error);
    return res.status(500).json({ error: 'Failed to revoke and reassign lead: ' + error.message });
  }
});

module.exports = router;
