const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const router = express.Router();
const prisma = require('../lib/prisma');
const { uploadFile, getSignedUrl } = require('../lib/storage');
const { authenticateToken, requireRoles } = require('../middleware/auth');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

let ticketsTableReady = false;
async function ensureTicketsTable() {
  if (ticketsTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "tickets" (
      "id" TEXT PRIMARY KEY,
      "ticketCode" TEXT UNIQUE NOT NULL,
      "userId" TEXT NOT NULL,
      "userName" TEXT NOT NULL,
      "userRole" TEXT NOT NULL,
      "userEmail" TEXT,
      "branch" TEXT DEFAULT 'Ahmedabad',
      "module" TEXT NOT NULL DEFAULT 'CRM',
      "subject" TEXT NOT NULL,
      "description" TEXT NOT NULL,
      "screenshotPath" TEXT,
      "screenshotName" TEXT,
      "status" TEXT NOT NULL DEFAULT 'OPEN',
      "adminRemark" TEXT,
      "resolvedBy" TEXT,
      "resolvedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  ticketsTableReady = true;
}

async function generateTicketCode() {
  await ensureTicketsTable();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS cnt FROM "tickets"`
  );
  const nextNum = Number(rows?.[0]?.cnt || 0) + 1;
  return `TKT-${String(nextNum).padStart(3, '0')}`;
}

/**
 * GET /api/tickets
 * Admin sees all tickets; any other user sees their own submitted tickets
 */
router.get('/', authenticateToken, async (req, res) => {
  try {
    await ensureTicketsTable();
    const isAdmin = req.user.role === 'ADMIN';
    const tickets = isAdmin
      ? await prisma.$queryRawUnsafe(
          `SELECT * FROM "tickets" ORDER BY "createdAt" DESC`
        )
      : await prisma.$queryRawUnsafe(
          `SELECT * FROM "tickets" WHERE "userId" = $1 ORDER BY "createdAt" DESC`,
          req.user.id
        );

    const openCount = (tickets || []).filter((t) => t.status === 'OPEN').length;
    return res.json({ tickets: tickets || [], openCount });
  } catch (error) {
    console.error('Fetch tickets error:', error);
    return res.status(500).json({ error: 'Failed to load tickets.' });
  }
});

/**
 * POST /api/tickets
 * Any authenticated employee can raise a support/query ticket with optional screenshot
 */
router.post('/', authenticateToken, upload.single('screenshot'), async (req, res) => {
  try {
    await ensureTicketsTable();
    const subject = String(req.body?.subject || '').trim();
    const description = String(req.body?.description || '').trim();
    const moduleName = String(req.body?.module || 'CRM').trim();

    if (!subject || subject.length < 3) {
      return res.status(400).json({ error: 'Ticket subject is required (at least 3 characters).' });
    }
    if (!description || description.length < 5) {
      return res.status(400).json({ error: 'Please describe your query or issue.' });
    }

    const id = crypto.randomUUID();
    let ticketCode = await generateTicketCode();
    // Ensure uniqueness if any ticket was deleted
    const existing = await prisma.$queryRawUnsafe(
      `SELECT 1 FROM "tickets" WHERE "ticketCode" = $1 LIMIT 1`,
      ticketCode
    );
    if (existing && existing.length > 0) {
      ticketCode = `TKT-${Date.now().toString().slice(-6)}`;
    }

    let screenshotPath = null;
    let screenshotName = null;
    if (req.file) {
      const uploaded = await uploadFile({
        dealCode: ticketCode,
        fileBuffer: req.file.buffer,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        subfolder: 'tickets',
      });
      screenshotPath = uploaded.path;
      screenshotName = req.file.originalname;
    }

    const branchRows = await prisma.$queryRawUnsafe(
      `SELECT COALESCE("branch", 'Ahmedabad') AS "branch" FROM "users" WHERE "id" = $1 LIMIT 1`,
      req.user.id
    ).catch(() => []);
    const userBranch = branchRows?.[0]?.branch || 'Ahmedabad';

    const inserted = await prisma.$queryRawUnsafe(
      `INSERT INTO "tickets" (
        "id", "ticketCode", "userId", "userName", "userRole", "userEmail", "branch",
        "module", "subject", "description", "screenshotPath", "screenshotName", "status"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'OPEN')
      RETURNING *`,
      id,
      ticketCode,
      req.user.id,
      req.user.fullName || 'Employee',
      req.user.role || 'USER',
      req.user.email || null,
      userBranch,
      moduleName,
      subject,
      description,
      screenshotPath,
      screenshotName
    );

    return res.status(201).json({
      message: `Ticket ${ticketCode} raised successfully! Admin has been notified.`,
      ticket: inserted?.[0] || null,
    });
  } catch (error) {
    console.error('Create ticket error:', error);
    return res.status(500).json({ error: error.message || 'Failed to raise ticket.' });
  }
});

/**
 * PATCH /api/tickets/:id
 * Admin updates ticket status and remark
 */
router.patch('/:id', authenticateToken, requireRoles('ADMIN'), async (req, res) => {
  try {
    await ensureTicketsTable();
    const { id } = req.params;
    const status = req.body?.status ? String(req.body.status).trim().toUpperCase() : undefined;
    const adminRemark = req.body?.adminRemark !== undefined ? String(req.body.adminRemark || '').trim() : undefined;

    const allowedStatuses = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid ticket status.' });
    }

    const existing = await prisma.$queryRawUnsafe(`SELECT * FROM "tickets" WHERE "id" = $1 LIMIT 1`, id);
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Ticket not found.' });
    }

    const nextStatus = status || existing[0].status;
    const nextRemark = adminRemark !== undefined ? adminRemark : existing[0].adminRemark;
    const isResolved = nextStatus === 'RESOLVED' || nextStatus === 'CLOSED';

    const updated = await prisma.$queryRawUnsafe(
      `UPDATE "tickets"
       SET "status" = $1,
           "adminRemark" = $2,
           "resolvedBy" = $3,
           "resolvedAt" = $4,
           "updatedAt" = NOW()
       WHERE "id" = $5
       RETURNING *`,
      nextStatus,
      nextRemark || null,
      isResolved ? req.user.fullName : existing[0].resolvedBy,
      isResolved ? (existing[0].resolvedAt || new Date()) : null,
      id
    );

    return res.json({
      message: `Ticket ${existing[0].ticketCode} updated.`,
      ticket: updated?.[0] || null,
    });
  } catch (error) {
    console.error('Update ticket error:', error);
    return res.status(500).json({ error: 'Failed to update ticket.' });
  }
});

/**
 * GET /api/tickets/:id/screenshot-url
 * Generate signed preview URL for a ticket's screenshot
 */
router.get('/:id/screenshot-url', authenticateToken, async (req, res) => {
  try {
    await ensureTicketsTable();
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "tickets" WHERE "id" = $1 LIMIT 1`,
      req.params.id
    );
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'Ticket not found.' });
    }
    const ticket = rows[0];
    if (req.user.role !== 'ADMIN' && ticket.userId !== req.user.id) {
      return res.status(403).json({ error: 'Permission denied.' });
    }
    if (!ticket.screenshotPath) {
      return res.status(404).json({ error: 'No screenshot attached to this ticket.' });
    }
    const signedUrl = await getSignedUrl(ticket.screenshotPath);
    return res.json({ signedUrl, fileName: ticket.screenshotName || 'screenshot.png' });
  } catch (error) {
    console.error('Ticket screenshot URL error:', error);
    return res.status(500).json({ error: 'Failed to load screenshot.' });
  }
});

module.exports = router;
