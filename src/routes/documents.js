const express = require('express');
const path = require('path');
const router = express.Router();
const multer = require('multer');
const prisma = require('../lib/prisma');
const { uploadFile, createSignedUploadUrl, buildDealFilePath, getSignedUrl, deleteFile } = require('../lib/storage');
const { authenticateToken } = require('../middleware/auth');

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

// In-memory Multer storage for buffer processing
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE }, // 50MB
});

function resolveSubfolder(documentType, explicitSubfolder) {
  const allowedSubfolders = ['kyc', 'payments', 'deliverables', 'agreements', 'signed-documents'];
  if (explicitSubfolder && allowedSubfolders.includes(explicitSubfolder)) {
    return explicitSubfolder;
  }
  if (documentType === 'PAYMENT_PROOF') return 'payments';
  if (documentType === 'FINAL_DELIVERABLE_CERTIFICATE') return 'deliverables';
  if (documentType === 'LEGAL_AGREEMENT') return 'agreements';
  return 'kyc';
}

/**
 * POST /api/documents/signed-upload-url
 * Generate a short-lived signed upload URL for direct client-to-Supabase upload.
 * Bypasses Vercel's 4.5 MB serverless request payload limit.
 */
router.post('/signed-upload-url', authenticateToken, async (req, res) => {
  try {
    const { dealId, fileName, fileSize, documentType, subfolder, folder } = req.body || {};

    if (!fileName || typeof fileName !== 'string') {
      return res.status(400).json({ error: 'fileName is required.' });
    }

    if (fileSize !== undefined && Number(fileSize) > MAX_FILE_SIZE) {
      return res.status(400).json({ error: 'File size exceeds the 50MB limit.' });
    }

    let targetPath;
    if (folder === 'leads/quotations') {
      const ext = path.extname(fileName).toLowerCase();
      if (!['.pdf', '.doc', '.docx'].includes(ext)) {
        return res.status(400).json({
          error: `Invalid file format (${ext}). Only PDF (.pdf) and Word (.doc, .docx) quotation documents are allowed.`,
        });
      }
      const cleanName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      targetPath = `leads/quotations/${Date.now()}_${cleanName}`;
    } else if (folder === 'leads/meeting-proofs') {
      const ext = path.extname(fileName).toLowerCase();
      if (!['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic'].includes(ext)) {
        return res.status(400).json({
          error: `Invalid file format (${ext}). Only image files (JPG, PNG, WEBP, GIF, HEIC) are allowed for meeting proof.`,
        });
      }
      const cleanName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      targetPath = `leads/meeting-proofs/${Date.now()}_${cleanName}`;
    } else if (folder === 'leads/received-docs') {
      const ext = path.extname(fileName).toLowerCase();
      if (!['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic'].includes(ext)) {
        return res.status(400).json({
          error: `Invalid file format (${ext}). Only PDF, Word, or image files are allowed for received documents.`,
        });
      }
      const cleanName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      targetPath = `leads/received-docs/${Date.now()}_${cleanName}`;
    } else {
      if (!dealId) {
        return res.status(400).json({ error: 'Deal ID is required.' });
      }
      const deal = await prisma.deal.findUnique({
        where: { id: dealId },
        select: { id: true, dealCode: true },
      });
      if (!deal) {
        return res.status(404).json({ error: 'Deal not found.' });
      }
      targetPath = buildDealFilePath({
        dealCode: deal.dealCode,
        fileName,
        subfolder: resolveSubfolder(documentType, subfolder),
      });
    }

    const signed = await createSignedUploadUrl(targetPath);
    return res.json(signed);
  } catch (error) {
    console.error('Signed upload URL error:', error);
    return res.status(500).json({ error: `Failed to prepare file upload: ${error.message}` });
  }
});

/**
 * POST /api/documents/upload
 * Upload document to Supabase Object Storage (or record direct-uploaded metadata) & save in PostgreSQL
 */
router.post('/upload', authenticateToken, upload.single('file'), async (req, res) => {
  try {
    const { dealId, documentType, title, filePath, fileName, fileSize, mimeType } = req.body;
    const file = req.file;

    if (!file && !filePath) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    if (!dealId) {
      return res.status(400).json({ error: 'Deal ID is required.' });
    }

    const deal = await prisma.deal.findUnique({
      where: { id: dealId },
    });

    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    let resolvedPath = filePath;
    let resolvedFileName = fileName || 'document';
    let resolvedFileSize = Number(fileSize) || 0;
    let resolvedMimeType = mimeType || 'application/octet-stream';

    if (file) {
      const subfolder = resolveSubfolder(documentType);
      const uploadResult = await uploadFile({
        dealCode: deal.dealCode,
        fileBuffer: file.buffer,
        fileName: file.originalname,
        mimeType: file.mimetype,
        subfolder,
      });
      resolvedPath = uploadResult.path;
      resolvedFileName = file.originalname;
      resolvedFileSize = file.size;
      resolvedMimeType = file.mimetype;
    }

    // 2. Save document record in PostgreSQL
    const docRecord = await prisma.document.create({
      data: {
        dealId: deal.id,
        title: title || resolvedFileName,
        documentType: documentType || 'OTHER',
        fileUrl: resolvedPath,
        fileName: resolvedFileName,
        fileSize: resolvedFileSize,
        mimeType: resolvedMimeType,
        uploadedByUserId: req.user.id,
        isVerified: ['LEGAL', 'ADMIN'].includes(req.user.role) && documentType === 'LEGAL_AGREEMENT',
        verifiedByRole: ['LEGAL', 'ADMIN'].includes(req.user.role) && documentType === 'LEGAL_AGREEMENT' ? 'LEGAL' : null,
      },
    });

    // If this is payment proof, link it to the corresponding payment and verify if payment is verified
    if (documentType === 'PAYMENT_PROOF') {
      const targetPayment = await prisma.payment.findFirst({
        where: {
          dealId: deal.id,
          OR: [{ paymentProofUrl: '' }, { paymentProofUrl: null }],
        },
        orderBy: { trancheNumber: 'asc' },
      });
      if (targetPayment) {
        await prisma.payment.update({
          where: { id: targetPayment.id },
          data: { paymentProofUrl: resolvedPath },
        });
        if (targetPayment.status === 'VERIFIED') {
          await prisma.document.update({
            where: { id: docRecord.id },
            data: { isVerified: true, verifiedByRole: 'ACCOUNTS' },
          });
          docRecord.isVerified = true;
          docRecord.verifiedByRole = 'ACCOUNTS';
        }
      } else {
        // If all payments on the deal are verified, auto-verify this proof
        const allPayments = await prisma.payment.findMany({ where: { dealId: deal.id } });
        if (allPayments.length > 0 && allPayments.every((p) => p.status === 'VERIFIED')) {
          await prisma.document.update({
            where: { id: docRecord.id },
            data: { isVerified: true, verifiedByRole: 'ACCOUNTS' },
          });
          docRecord.isVerified = true;
          docRecord.verifiedByRole = 'ACCOUNTS';
        }
      }
    }

    // If this is Company PAN document, link to client record
    if (documentType === 'COMPANY_PAN' || (documentType === 'KYC_PAN' && title?.toLowerCase().includes('company pan'))) {
      await prisma.client.update({
        where: { id: deal.clientId },
        data: { companyPanUrl: resolvedPath },
      });
    }

    // If this is Legal Agreement document, link to deal record
    if (documentType === 'LEGAL_AGREEMENT' || title?.toLowerCase().includes('legal agreement') || title?.toLowerCase().includes('service agreement')) {
      await prisma.deal.update({
        where: { id: deal.id },
        data: { legalAgreementUrl: resolvedPath },
      });
    }

    return res.status(201).json({
      message: 'Document uploaded successfully.',
      document: docRecord,
    });
  } catch (error) {
    console.error('Document upload error:', error);
    return res.status(500).json({ error: `Failed to upload document: ${error.message}` });
  }
});

/**
 * POST /api/documents/signed-urls
 * Generate batch signed URLs for Excel export / multi-document access
 */
router.post('/signed-urls', authenticateToken, async (req, res) => {
  try {
    const { filePaths = [], expiresIn = 604800 } = req.body || {};
    if (!Array.isArray(filePaths) || filePaths.length === 0) {
      return res.json({ urls: {} });
    }

    const uniquePaths = Array.from(new Set(filePaths.filter((p) => typeof p === 'string' && p.trim())));
    const safeExpiry = Math.min(Math.max(Number(expiresIn) || 604800, 60), 604800);
    const urls = {};

    await Promise.all(
      uniquePaths.map(async (filePath) => {
        try {
          urls[filePath] = await getSignedUrl(filePath, safeExpiry);
        } catch (e) {
          // Leave missing/errored files unmapped so export still completes cleanly
        }
      })
    );

    return res.json({ urls });
  } catch (error) {
    console.error('Batch signed URL generation error:', error);
    return res.status(500).json({ error: 'Failed to generate document links.' });
  }
});

/**
 * GET /api/documents/:id/signed-url
 * Generate a secure 1-hour signed preview URL for in-app viewing
 */
router.get('/:id/signed-url', authenticateToken, async (req, res) => {
  try {
    const document = await prisma.document.findUnique({
      where: { id: req.params.id },
    });

    if (!document) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const signedUrl = await getSignedUrl(document.fileUrl, 3600); // 1 hour

    return res.json({
      signedUrl,
      fileName: document.fileName,
      mimeType: document.mimeType,
      title: document.title,
    });
  } catch (error) {
    console.error('Signed URL generation error:', error);
    return res.status(500).json({ error: 'Failed to generate document preview link.' });
  }
});

/**
 * PATCH /api/documents/:id/verify
 * Legal or Accounts marks document verified or deficient
 */
router.patch('/:id/verify', authenticateToken, async (req, res) => {
  try {
    const { isVerified, deficiencyNotes } = req.body;

    const updated = await prisma.document.update({
      where: { id: req.params.id },
      data: {
        isVerified: Boolean(isVerified),
        verifiedByRole: req.user.role,
        deficiencyNotes: deficiencyNotes || null,
      },
    });

    return res.json({ message: 'Document verification status updated.', document: updated });
  } catch (error) {
    console.error('Document status error:', error);
    return res.status(500).json({ error: 'Failed to update document status.' });
  }
});

/**
 * DELETE /api/documents/:id
 * Delete document
 */
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const document = await prisma.document.findUnique({
      where: { id: req.params.id },
    });

    if (!document) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    await deleteFile(document.fileUrl);
    await prisma.document.delete({ where: { id: document.id } });

    return res.json({ message: 'Document deleted successfully.' });
  } catch (error) {
    console.error('Delete document error:', error);
    return res.status(500).json({ error: 'Failed to delete document.' });
  }
});

module.exports = router;
