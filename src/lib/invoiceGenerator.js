const PDFDocument = require('pdfkit');
const prisma = require('./prisma');
const { uploadFile } = require('./storage');
const { sendEmail } = require('./mailer');

const GST_STATE_CODES = {
  'jammu and kashmir': '01',
  'himachal pradesh': '02',
  punjab: '03',
  chandigarh: '04',
  uttarakhand: '05',
  haryana: '06',
  delhi: '07',
  rajasthan: '08',
  'uttar pradesh': '09',
  bihar: '10',
  sikkim: '11',
  'arunachal pradesh': '12',
  nagaland: '13',
  manipur: '14',
  mizoram: '15',
  tripura: '16',
  meghalaya: '17',
  assam: '18',
  'west bengal': '19',
  jharkhand: '20',
  odisha: '21',
  chhattisgarh: '22',
  'madhya pradesh': '23',
  gujarat: '24',
  'dadra and nagar haveli and daman and diu': '26',
  maharashtra: '27',
  'andhra pradesh': '37',
  karnataka: '29',
  goa: '30',
  lakshadweep: '31',
  kerala: '32',
  'tamil nadu': '33',
  puducherry: '34',
  'andaman and nicobar islands': '35',
  telangana: '36',
  ladakh: '38',
};

const SELLER_PROFILES = {
  'corporatemart private limited': {
    legalName: 'CORPORATEMART PRIVATE LIMITED',
    prefix: 'CPL',
    isGst: true,
    addressLines: [
      'J-404, AARADHYA HOMES,',
      'B/H SATYAMEV HOSPITAL',
      'Circular Road',
      'Chandkheda',
      'Ahmedabad',
    ],
    gstin: '24AANCC2934R1Z3',
    stateName: 'Gujarat',
    stateCode: '24',
  },
  'cm services': {
    legalName: 'CM SERVICES',
    prefix: 'CMS',
    isGst: false,
    addressLines: ['Ahmedabad', 'Gujarat'],
    gstin: '',
    stateName: 'Gujarat',
    stateCode: '24',
  },
  'tendermart private limited': {
    legalName: 'TENDERMART PRIVATE LIMITED',
    prefix: 'TPL',
    isGst: false,
    addressLines: ['Ahmedabad', 'Gujarat'],
    gstin: '',
    stateName: 'Gujarat',
    stateCode: '24',
  },
  'corporatemart advisory': {
    legalName: 'CORPORATEMART ADVISORY PRIVATE LIMITED',
    prefix: 'CMA',
    isGst: false,
    addressLines: ['Ahmedabad', 'Gujarat'],
    gstin: '',
    stateName: 'Gujarat',
    stateCode: '24',
  },
  'corporatemart advisory private limited': {
    legalName: 'CORPORATEMART ADVISORY PRIVATE LIMITED',
    prefix: 'CMA',
    isGst: false,
    addressLines: ['Ahmedabad', 'Gujarat'],
    gstin: '',
    stateName: 'Gujarat',
    stateCode: '24',
  },
};

function getSellerProfile(accountName) {
  const key = String(accountName || '').trim().toLowerCase();
  if (SELLER_PROFILES[key]) return SELLER_PROFILES[key];
  return SELLER_PROFILES['corporatemart private limited'];
}

function getStateCode(stateName, gstin) {
  if (gstin && /^\d{2}/.test(String(gstin).trim())) {
    return String(gstin).trim().slice(0, 2);
  }
  const clean = String(stateName || '').trim().toLowerCase();
  return GST_STATE_CODES[clean] || '';
}

const STATE_ALIASES = {
  'jammu & kashmir': 'jammu and kashmir',
  'nct of delhi': 'delhi',
  'new delhi': 'delhi',
  orissa: 'odisha',
  pondicherry: 'puducherry',
  uttaranchal: 'uttarakhand',
  chattisgarh: 'chhattisgarh',
  tamilnadu: 'tamil nadu',
  westbengal: 'west bengal',
  'andaman & nicobar islands': 'andaman and nicobar islands',
  'andaman & nicobar': 'andaman and nicobar islands',
  'dadra & nagar haveli and daman & diu': 'dadra and nagar haveli and daman and diu',
  'dadra and nagar haveli': 'dadra and nagar haveli and daman and diu',
  'daman and diu': 'dadra and nagar haveli and daman and diu',
  'daman & diu': 'dadra and nagar haveli and daman and diu',
};

const STATE_DISPLAY_NAMES = Object.keys(GST_STATE_CODES).reduce((acc, key) => {
  acc[key] = key
    .split(' ')
    .map((w) => (w === 'and' ? 'and' : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
  return acc;
}, {});

const STATE_MATCHERS = [
  ...Object.keys(GST_STATE_CODES).map((k) => ({ needle: k, canonical: k })),
  ...Object.entries(STATE_ALIASES).map(([needle, canonical]) => ({ needle, canonical })),
].sort((a, b) => b.needle.length - a.needle.length);

function extractStateFromAddress(address) {
  const raw = String(address || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!raw) return '';
  for (const { needle, canonical } of STATE_MATCHERS) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, 'i');
    if (re.test(raw)) {
      return STATE_DISPLAY_NAMES[canonical] || '';
    }
  }
  return '';
}

function getStateNameFromGstin(gstin) {
  const g = String(gstin || '').trim();
  if (!/^\d{2}/.test(g)) return '';
  const code = g.slice(0, 2);
  const match = Object.entries(GST_STATE_CODES).find(([, c]) => c === code);
  return match ? STATE_DISPLAY_NAMES[match[0]] : '';
}

function formatInvoiceDate(dateVal) {
  const d = dateVal ? new Date(dateVal) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mmm = months[ist.getUTCMonth()];
  const yy = String(ist.getUTCFullYear()).slice(-2);
  return `${dd}-${mmm}-${yy}`;
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// Indian numbering system amount-in-words converter
function numberToIndianWords(num) {
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigits(n) {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`;
  }

  function threeDigits(n) {
    if (n === 0) return '';
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && rem ? ' ' : ''}${twoDigits(rem)}`;
  }

  function intWords(n) {
    if (n === 0) return 'Zero';
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;
    const parts = [];
    if (crore) parts.push(`${intWords(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (rest) parts.push(threeDigits(rest));
    return parts.join(' ').trim();
  }

  const abs = Math.abs(Number(num || 0));
  const rounded = Math.round(abs * 100) / 100;
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);

  let str = `INR ${intWords(rupees)}`;
  if (paise > 0) {
    str += ` and ${twoDigits(paise)} paise`;
  }
  return `${str} Only`;
}

let invoicesTableReady = false;
async function ensureInvoicesTable() {
  if (invoicesTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "invoices" (
      "id" TEXT PRIMARY KEY,
      "invoiceNo" TEXT UNIQUE NOT NULL,
      "prefix" TEXT NOT NULL,
      "seqNo" INTEGER NOT NULL,
      "dealId" TEXT NOT NULL,
      "paymentId" TEXT UNIQUE NOT NULL,
      "trancheNumber" INTEGER NOT NULL,
      "accountName" TEXT,
      "isGst" BOOLEAN NOT NULL DEFAULT true,
      "taxableAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
      "cgstAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
      "sgstAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
      "igstAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
      "roundOff" DECIMAL(12, 2) NOT NULL DEFAULT 0,
      "totalAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
      "fileUrl" TEXT,
      "fileName" TEXT,
      "emailedTo" TEXT,
      "emailedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  invoicesTableReady = true;
}

const INVOICE_PREFIX_CONFIG = {
  CPL: { separator: '/', startAt: 802, padLength: 0 },
  CMA: { separator: '-', startAt: 13, padLength: 0 },
  TPL: { separator: '-', startAt: 160, padLength: 0 },
  CMS: { separator: '/', startAt: 1, padLength: 3 },
};

async function getNextInvoiceNumber(prefix) {
  await ensureInvoicesTable();
  const cfg = INVOICE_PREFIX_CONFIG[prefix] || { separator: '/', startAt: 1, padLength: 3 };
  const rows = await prisma.$queryRawUnsafe(
    `SELECT "seqNo"::int AS seq_no FROM "invoices" WHERE "prefix" = $1 AND "seqNo" >= $2 ORDER BY "seqNo" ASC`,
    prefix,
    cfg.startAt
  );
  const used = new Set((rows || []).map((r) => Number(r.seq_no)));
  let nextSeq = cfg.startAt;
  while (used.has(nextSeq)) {
    nextSeq += 1;
  }
  const numStr = cfg.padLength > 0 ? String(nextSeq).padStart(cfg.padLength, '0') : String(nextSeq);
  return { seqNo: nextSeq, invoiceNo: `${prefix}${cfg.separator}${numStr}` };
}

/**
 * Render a clean Tally-style Tax Invoice PDF matching the uploaded template.
 * Returns a Promise<Buffer>.
 */
function buildInvoicePdfBuffer({
  invoiceNo,
  invoiceDate,
  seller,
  buyer,
  deliveryNote,
  paymentMode,
  referenceNo,
  otherReference,
  hsnCode = '998311',
  particulars = 'Consultancy Charges',
  serviceNames = [],
  totalAmount,
  taxableAmount,
  cgstAmount,
  sgstAmount,
  igstAmount,
  roundOff,
  isInterState,
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 36;
    const width = 523; // 595.28 - 72
    const midX = left + 250;
    const rightColMidX = midX + (width - 250) / 2;

    const lineColor = '#000000';
    doc.strokeColor(lineColor).lineWidth(0.75);

    // Title
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#000000');
    doc.text(seller.isGst ? 'Tax Invoice' : 'Invoice', left, 36, {
      width,
      align: 'center',
    });

    const topY = 56;

    // ------------------------------------------------------------------
    // TOP HEADER SECTION (Seller + Buyer/Consignee on left, Meta grid on right)
    // ------------------------------------------------------------------
    const rightRowH = 26;
    const metaRowsHeight = rightRowH * 6 + 44; // 200
    const sellerBoxH = 96;
    const consigneeH = 76;
    const buyerH = 76;
    const leftTotalH = sellerBoxH + consigneeH + buyerH; // 248
    const headerH = Math.max(leftTotalH, metaRowsHeight); // 248

    // Outer header border
    doc.rect(left, topY, width, headerH).stroke();
    // Vertical split
    doc.moveTo(midX, topY).lineTo(midX, topY + headerH).stroke();

    // Left: Seller box
    doc.font('Helvetica-Bold').fontSize(9.5).text(seller.legalName, left + 5, topY + 5, { width: 240 });
    doc.font('Helvetica').fontSize(8.2);
    let sy = topY + 18;
    seller.addressLines.forEach((line) => {
      if (line) {
        doc.text(line, left + 5, sy, { width: 240 });
        sy += 10;
      }
    });
    if (seller.gstin) {
      doc.text(`GSTIN/UIN: ${seller.gstin}`, left + 5, sy, { width: 240 });
      sy += 10;
    }
    doc.text(`State Name : ${seller.stateName}, Code : ${seller.stateCode}`, left + 5, sy, { width: 240 });

    // Divider Seller / Consignee
    const consY = topY + sellerBoxH;
    doc.moveTo(left, consY).lineTo(midX, consY).stroke();

    const drawParty = (label, yStart) => {
      doc.font('Helvetica').fontSize(7.5).text(label, left + 5, yStart + 4, { width: 240 });
      doc.font('Helvetica-Bold').fontSize(9).text(buyer.companyName || 'Client', left + 5, yStart + 14, { width: 240 });
      doc.font('Helvetica').fontSize(7.8);
      let py = yStart + 26;
      const addrLines = (buyer.addressLines || []).filter(Boolean).slice(0, 3);
      addrLines.forEach((line) => {
        doc.text(line, left + 5, py, { width: 240, ellipsis: true, height: 10 });
        py += 9.5;
      });
      if (seller.isGst) {
        doc.text(`GSTIN/UIN : ${buyer.gstin || 'NA'}`, left + 5, yStart + 53, { width: 240 });
      } else if (buyer.pan) {
        doc.text(`PAN/IT No : ${buyer.pan}`, left + 5, yStart + 53, { width: 240 });
      }
      const stateLabel = buyer.stateName
        ? `State Name : ${buyer.stateName}${buyer.stateCode ? `, Code : ${buyer.stateCode}` : ''}`
        : 'State Name : —';
      doc.text(stateLabel, left + 5, yStart + 63, { width: 240 });
    };

    drawParty('Consignee (Ship to)', consY);

    // Divider Consignee / Buyer
    const buyY = consY + consigneeH;
    doc.moveTo(left, buyY).lineTo(midX, buyY).stroke();
    drawParty('Buyer (Bill to)', buyY);

    // Right: Metadata Grid (6 rows of 2 cells + Terms of Delivery)
    const metaRows = [
      { lLabel: 'Invoice No.', lVal: invoiceNo, rLabel: 'Dated', rVal: invoiceDate, bold: true },
      { lLabel: 'Delivery Note', lVal: deliveryNote || '', rLabel: 'Mode/Terms of Payment', rVal: paymentMode || '' },
      { lLabel: 'Reference No. & Date.', lVal: referenceNo || '', rLabel: 'Other References', rVal: otherReference || '' },
      { lLabel: "Buyer's Order No.", lVal: '', rLabel: 'Dated', rVal: '' },
      { lLabel: 'Dispatch Doc No.', lVal: '', rLabel: 'Delivery Note Date', rVal: '' },
      { lLabel: 'Dispatched through', lVal: '', rLabel: 'Destination', rVal: buyer.city || '' },
    ];

    const cellW = (width - 250) / 2;
    metaRows.forEach((row, idx) => {
      const ry = topY + idx * rightRowH;
      if (idx > 0) {
        doc.moveTo(midX, ry).lineTo(left + width, ry).stroke();
      }
      doc.moveTo(rightColMidX, ry).lineTo(rightColMidX, ry + rightRowH).stroke();

      doc.font('Helvetica').fontSize(7).text(row.lLabel, midX + 4, ry + 3, { width: cellW - 8 });
      doc.font(row.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.2).text(row.lVal, midX + 4, ry + 13, {
        width: cellW - 8,
        ellipsis: true,
        height: 11,
      });

      doc.font('Helvetica').fontSize(7).text(row.rLabel, rightColMidX + 4, ry + 3, { width: cellW - 8 });
      doc.font(row.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.2).text(row.rVal, rightColMidX + 4, ry + 13, {
        width: cellW - 8,
        ellipsis: true,
        height: 11,
      });
    });

    const termsY = topY + metaRows.length * rightRowH;
    doc.moveTo(midX, termsY).lineTo(left + width, termsY).stroke();
    doc.font('Helvetica').fontSize(7).text('Terms of Delivery', midX + 4, termsY + 3, { width: width - 258 });

    // ------------------------------------------------------------------
    // LINE ITEMS TABLE
    // ------------------------------------------------------------------
    const tableTop = topY + headerH;
    const cols = [
      { key: 'sl', label: 'Sl\nNo.', x: left, w: 24, align: 'center' },
      { key: 'part', label: 'Particulars', x: left + 24, w: 226, align: 'left' },
      { key: 'hsn', label: 'HSN/SAC', x: left + 250, w: 58, align: 'center' },
      { key: 'qty', label: 'Quantity', x: left + 308, w: 46, align: 'center' },
      { key: 'rate', label: 'Rate', x: left + 354, w: 52, align: 'right' },
      { key: 'per', label: 'per', x: left + 406, w: 28, align: 'center' },
      { key: 'amt', label: 'Amount', x: left + 434, w: 89, align: 'right' },
    ];
    const thH = 26;
    const bodyH = 176;
    const totH = 20;

    // Header row border
    doc.rect(left, tableTop, width, thH + bodyH + totH).stroke();
    doc.moveTo(left, tableTop + thH).lineTo(left + width, tableTop + thH).stroke();
    doc.moveTo(left, tableTop + thH + bodyH).lineTo(left + width, tableTop + thH + bodyH).stroke();

    // Column vertical lines
    cols.slice(1).forEach((c) => {
      doc.moveTo(c.x, tableTop).lineTo(c.x, tableTop + thH + bodyH + totH).stroke();
    });

    // Header text
    doc.font('Helvetica').fontSize(8);
    cols.forEach((c) => {
      doc.text(c.label, c.x + 2, tableTop + 4, { width: c.w - 4, align: c.align });
    });

    // Item Row 1
    let iy = tableTop + thH + 10;
    doc.font('Helvetica').fontSize(8.5).text('1', cols[0].x + 2, iy, { width: cols[0].w - 4, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(9).text(particulars, cols[1].x + 6, iy, { width: cols[1].w - 12 });
    if (seller.isGst) {
      doc.font('Helvetica').fontSize(8.5).text(hsnCode, cols[2].x + 2, iy, { width: cols[2].w - 4, align: 'center' });
    }
    doc.font('Helvetica-Bold').fontSize(9).text(fmtNum(taxableAmount), cols[6].x + 2, iy, {
      width: cols[6].w - 8,
      align: 'right',
    });

    iy += 14;
    if (Array.isArray(serviceNames) && serviceNames.length > 0) {
      doc.font('Helvetica-Oblique').fontSize(7.3).fillColor('#444444');
      doc.text(serviceNames.join(', '), cols[1].x + 6, iy, { width: cols[1].w - 12 });
      doc.fillColor('#000000');
      iy += doc.heightOfString(serviceNames.join(', '), { width: cols[1].w - 12 }) + 6;
    }

    if (seller.isGst) {
      doc.font('Helvetica-Bold').fontSize(8.8);
      if (isInterState) {
        doc.text('IGST', cols[1].x + 6, iy, { width: cols[1].w - 12, align: 'right' });
        doc.text(fmtNum(igstAmount), cols[6].x + 2, iy, { width: cols[6].w - 8, align: 'right' });
        iy += 13;
      } else {
        doc.text('CGST', cols[1].x + 6, iy, { width: cols[1].w - 12, align: 'right' });
        doc.text(fmtNum(cgstAmount), cols[6].x + 2, iy, { width: cols[6].w - 8, align: 'right' });
        iy += 13;
        doc.text('SGST', cols[1].x + 6, iy, { width: cols[1].w - 12, align: 'right' });
        doc.text(fmtNum(sgstAmount), cols[6].x + 2, iy, { width: cols[6].w - 8, align: 'right' });
        iy += 13;
      }

      if (Math.abs(roundOff) >= 0.005) {
        iy += 4;
        doc.font('Helvetica').fontSize(8).text('Less : ', cols[1].x + 6, iy, { continued: true });
        doc.font('Helvetica-Bold').text('ROUND OFF');
        const rSign = roundOff < 0 ? '(-)' : '';
        doc.font('Helvetica-Bold').fontSize(8.5).text(
          `${rSign}${Math.abs(roundOff).toFixed(2)}`,
          cols[6].x + 2,
          iy,
          { width: cols[6].w - 8, align: 'right' }
        );
      }
    }

    // Total Row
    const totY = tableTop + thH + bodyH + 5;
    doc.font('Helvetica').fontSize(8.5).text('Total', cols[1].x + 2, totY, { width: cols[1].w - 8, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(9.5).text(
      `Rs. ${fmtNum(totalAmount)}`,
      cols[6].x + 2,
      totY - 1,
      { width: cols[6].w - 8, align: 'right' }
    );

    // ------------------------------------------------------------------
    // AMOUNT IN WORDS
    // ------------------------------------------------------------------
    let curY = tableTop + thH + bodyH + totH;
    const wordsBoxH = 34;
    doc.rect(left, curY, width, wordsBoxH).stroke();
    doc.font('Helvetica').fontSize(7.5).text('Amount Chargeable (in words)', left + 5, curY + 4);
    doc.font('Helvetica-Oblique').fontSize(7.5).text('E. & O.E', left + width - 50, curY + 4, { width: 45, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(9).text(numberToIndianWords(totalAmount), left + 5, curY + 17, { width: width - 10 });
    curY += wordsBoxH;

    // ------------------------------------------------------------------
    // HSN/SAC TAX SUMMARY TABLE (GST accounts only)
    // ------------------------------------------------------------------
    if (seller.isGst) {
      const tCols = [
        { x: left, w: 185, label: 'HSN/SAC' },
        { x: left + 185, w: 72, label: 'Taxable\nValue' },
        { x: left + 257, w: 92, label: isInterState ? 'Integrated Tax' : 'CGST' },
        { x: left + 349, w: 92, label: isInterState ? '' : 'SGST/UTGST' },
        { x: left + 441, w: 82, label: 'Total\nTax Amount' },
      ];
      const taxThH = 26;
      const taxRowH = 16;
      const totalTaxBoxH = taxThH + taxRowH * 2;
      doc.rect(left, curY, width, totalTaxBoxH).stroke();

      // Header lines
      doc.moveTo(left, curY + taxThH).lineTo(left + width, curY + taxThH).stroke();
      doc.moveTo(left, curY + taxThH + taxRowH).lineTo(left + width, curY + taxThH + taxRowH).stroke();
      doc.moveTo(tCols[2].x, curY + 12).lineTo(tCols[4].x, curY + 12).stroke();

      tCols.slice(1).forEach((c) => {
        doc.moveTo(c.x, curY).lineTo(c.x, curY + totalTaxBoxH).stroke();
      });
      // Rate / Amount sub-column splits
      doc.moveTo(tCols[2].x + 34, curY + 12).lineTo(tCols[2].x + 34, curY + totalTaxBoxH).stroke();
      doc.moveTo(tCols[3].x + 34, curY + 12).lineTo(tCols[3].x + 34, curY + totalTaxBoxH).stroke();

      doc.font('Helvetica').fontSize(7.5);
      doc.text('HSN/SAC', tCols[0].x + 4, curY + 8, { width: tCols[0].w - 8, align: 'center' });
      doc.text('Taxable\nValue', tCols[1].x + 2, curY + 4, { width: tCols[1].w - 4, align: 'center' });
      doc.text(isInterState ? 'IGST' : 'CGST', tCols[2].x + 2, curY + 2, { width: tCols[2].w - 4, align: 'center' });
      doc.text(isInterState ? '—' : 'SGST/UTGST', tCols[3].x + 2, curY + 2, { width: tCols[3].w - 4, align: 'center' });
      doc.text('Total\nTax Amount', tCols[4].x + 2, curY + 4, { width: tCols[4].w - 4, align: 'center' });

      doc.text('Rate', tCols[2].x + 2, curY + 15, { width: 30, align: 'center' });
      doc.text('Amount', tCols[2].x + 36, curY + 15, { width: 54, align: 'center' });
      doc.text('Rate', tCols[3].x + 2, curY + 15, { width: 30, align: 'center' });
      doc.text('Amount', tCols[3].x + 36, curY + 15, { width: 54, align: 'center' });

      const r1Y = curY + taxThH + 4;
      const totalTaxAmt = isInterState ? igstAmount : cgstAmount + sgstAmount;
      doc.font('Helvetica').fontSize(8);
      doc.text(hsnCode, tCols[0].x + 6, r1Y);
      doc.text(fmtNum(taxableAmount), tCols[1].x + 2, r1Y, { width: tCols[1].w - 6, align: 'right' });
      doc.text(isInterState ? '18%' : '9%', tCols[2].x + 2, r1Y, { width: 30, align: 'center' });
      doc.text(fmtNum(isInterState ? igstAmount : cgstAmount), tCols[2].x + 36, r1Y, { width: 52, align: 'right' });
      doc.text(isInterState ? '—' : '9%', tCols[3].x + 2, r1Y, { width: 30, align: 'center' });
      doc.text(isInterState ? '0.00' : fmtNum(sgstAmount), tCols[3].x + 36, r1Y, { width: 52, align: 'right' });
      doc.text(fmtNum(totalTaxAmt), tCols[4].x + 2, r1Y, { width: tCols[4].w - 6, align: 'right' });

      const r2Y = curY + taxThH + taxRowH + 4;
      doc.font('Helvetica-Bold').fontSize(8);
      doc.text('Total', tCols[0].x + 2, r2Y, { width: tCols[0].w - 8, align: 'right' });
      doc.text(fmtNum(taxableAmount), tCols[1].x + 2, r2Y, { width: tCols[1].w - 6, align: 'right' });
      doc.text(fmtNum(isInterState ? igstAmount : cgstAmount), tCols[2].x + 36, r2Y, { width: 52, align: 'right' });
      doc.text(isInterState ? '0.00' : fmtNum(sgstAmount), tCols[3].x + 36, r2Y, { width: 52, align: 'right' });
      doc.text(fmtNum(totalTaxAmt), tCols[4].x + 2, r2Y, { width: tCols[4].w - 6, align: 'right' });

      curY += totalTaxBoxH;

      // Tax amount in words + signature box
      const footerH = 128;
      doc.rect(left, curY, width, footerH).stroke();
      doc.font('Helvetica').fontSize(7.8).text('Tax Amount (in words) : ', left + 5, curY + 6, { continued: true });
      doc.font('Helvetica-Bold').text(numberToIndianWords(totalTaxAmt));

      const sigBoxX = left + 260;
      const sigBoxY = curY + 68;
      doc.rect(sigBoxX, sigBoxY, width - 260, footerH - 68).stroke();
      doc.font('Helvetica-Bold').fontSize(8.5).text(`for ${seller.legalName}`, sigBoxX + 6, sigBoxY + 6, {
        width: width - 272,
        align: 'right',
      });
      doc.font('Helvetica').fontSize(8).text('Authorised Signatory', sigBoxX + 6, sigBoxY + 46, {
        width: width - 272,
        align: 'right',
      });
      curY += footerH;
    } else {
      const footerH = 90;
      doc.rect(left, curY, width, footerH).stroke();
      const sigBoxX = left + 260;
      const sigBoxY = curY + 30;
      doc.rect(sigBoxX, sigBoxY, width - 260, footerH - 30).stroke();
      doc.font('Helvetica-Bold').fontSize(8.5).text(`for ${seller.legalName}`, sigBoxX + 6, sigBoxY + 6, {
        width: width - 272,
        align: 'right',
      });
      doc.font('Helvetica').fontSize(8).text('Authorised Signatory', sigBoxX + 6, sigBoxY + 46, {
        width: width - 272,
        align: 'right',
      });
      curY += footerH;
    }

    doc.font('Helvetica').fontSize(8).fillColor('#000000').text('This is a Computer Generated Invoice', left, curY + 8, {
      width,
      align: 'center',
    });

    doc.end();
  });
}

/**
 * Prepare invoice context & PDF buffer without persisting or emailing.
 */
async function prepareInvoiceContext({ dealId, paymentId }) {
  await ensureInvoicesTable();

  const existing = await prisma.$queryRawUnsafe(
    `SELECT * FROM "invoices" WHERE "paymentId" = $1 LIMIT 1`,
    paymentId
  );
  if (existing && existing.length > 0) {
    return { skipped: true, reason: 'Already exists', existingInvoice: existing[0] };
  }

  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: {
      client: true,
      services: true,
      payments: true,
    },
  });
  if (!deal) return { skipped: true, reason: 'Deal not found' };

  const payment = (deal.payments || []).find((p) => p.id === paymentId);
  if (!payment || payment.trancheNumber === 0) {
    return { skipped: true, reason: 'Invalid or Pre-CRM prior tranche' };
  }

  const accountName = payment.accountName || deal.receivingAccount || 'Corporatemart private limited';
  const seller = getSellerProfile(accountName);
  const totalAmount = Math.round((Number(payment.amount) || 0) * 100) / 100;
  if (totalAmount <= 0) {
    return { skipped: true, reason: 'Zero payment amount' };
  }

  // Build Buyer details (check billingAddress first, then coi_extractions fallback)
  let clientAddress = deal.client?.billingAddress || deal.client?.address || '';
  if (!clientAddress) {
    try {
      const coiRows = await prisma.$queryRawUnsafe(
        `SELECT "extracted" FROM "coi_extractions" WHERE "dealId" = $1 ORDER BY "updatedAt" DESC LIMIT 1`,
        deal.id
      );
      const extractedAddr = coiRows?.[0]?.extracted?.address;
      if (extractedAddr) clientAddress = extractedAddr;
    } catch {
      // ignore if table not present yet
    }
  }

  const resolvedStateName =
    String(deal.client?.state || '').trim() ||
    extractStateFromAddress(clientAddress) ||
    getStateNameFromGstin(deal.client?.gstin);

  const rawCityState = [deal.client?.city, resolvedStateName, deal.client?.pincode].filter(Boolean).join(', ');
  const addressLines = [
    clientAddress,
    rawCityState && !clientAddress.toLowerCase().includes(String(deal.client?.city || '___').toLowerCase())
      ? rawCityState
      : '',
  ].filter(Boolean);

  const buyerStateCode = getStateCode(resolvedStateName, deal.client?.gstin);
  const isInterState = Boolean(seller.isGst && buyerStateCode && buyerStateCode !== '24');

  // Compute GST breakdown (rounded to nearest rupee on taxable value to match Tally style)
  let taxableAmount = totalAmount;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let roundOff = 0;

  if (seller.isGst) {
    taxableAmount = Math.round(totalAmount / 1.18);
    if (isInterState) {
      igstAmount = Math.round(taxableAmount * 0.18 * 100) / 100;
      roundOff = Math.round((totalAmount - (taxableAmount + igstAmount)) * 100) / 100;
    } else {
      cgstAmount = Math.round(taxableAmount * 0.09 * 100) / 100;
      sgstAmount = Math.round(taxableAmount * 0.09 * 100) / 100;
      roundOff = Math.round((totalAmount - (taxableAmount + cgstAmount + sgstAmount)) * 100) / 100;
    }
  }

  const { seqNo, invoiceNo } = await getNextInvoiceNumber(seller.prefix);
  const invoiceDate = formatInvoiceDate(payment.verifiedAt || new Date());
  const serviceNames = (deal.services || []).map((s) => s.serviceName).filter(Boolean);

  const pdfBuffer = await buildInvoicePdfBuffer({
    invoiceNo,
    invoiceDate,
    seller,
    buyer: {
      companyName: deal.client?.companyName || deal.client?.clientName || 'Valued Client',
      addressLines,
      city: deal.client?.city || '',
      gstin: deal.client?.gstin || '',
      pan: deal.client?.panNumber || '',
      stateName: resolvedStateName,
      stateCode: buyerStateCode,
    },
    deliveryNote: deal.dealCode,
    paymentMode: payment.paymentMode || '',
    referenceNo: payment.transactionReference || '',
    otherReference: `Tranche #${payment.trancheNumber}`,
    hsnCode: '998311',
    particulars: 'Consultancy Charges',
    serviceNames,
    totalAmount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    roundOff,
    isInterState,
  });

  const safeFileName = `Invoice_${invoiceNo.replace(/[^a-zA-Z0-9_-]/g, '_')}_${deal.dealCode}.pdf`;

  return {
    skipped: false,
    deal,
    payment,
    accountName,
    seller,
    totalAmount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    roundOff,
    seqNo,
    invoiceNo,
    invoiceDate,
    pdfBuffer,
    safeFileName,
  };
}

/**
 * Preview/generate invoice PDF & number WITHOUT saving to DB, uploading, or emailing.
 */
async function previewInvoiceForPayment({ dealId, paymentId }) {
  try {
    const ctx = await prepareInvoiceContext({ dealId, paymentId });
    if (ctx.skipped) {
      if (ctx.existingInvoice) {
        return {
          success: true,
          alreadyExists: true,
          invoiceNo: ctx.existingInvoice.invoiceNo,
          prefix: ctx.existingInvoice.prefix,
          seqNo: ctx.existingInvoice.seqNo,
          accountName: ctx.existingInvoice.accountName,
          isGst: ctx.existingInvoice.isGst,
          totalAmount: Number(ctx.existingInvoice.totalAmount || 0),
          fileUrl: ctx.existingInvoice.fileUrl,
          fileName: ctx.existingInvoice.fileName,
          emailedTo: ctx.existingInvoice.emailedTo,
        };
      }
      return { success: false, skipped: true, reason: ctx.reason };
    }

    return {
      success: true,
      invoiceNo: ctx.invoiceNo,
      prefix: ctx.seller.prefix,
      seqNo: ctx.seqNo,
      accountName: ctx.accountName,
      isGst: ctx.seller.isGst,
      totalAmount: ctx.totalAmount,
      clientEmail: (ctx.deal.client?.email || '').trim(),
      clientName: ctx.deal.client?.clientName || ctx.deal.client?.companyName || 'Client',
      companyName: ctx.deal.client?.companyName || ctx.deal.dealCode,
      dealCode: ctx.deal.dealCode,
      trancheNumber: ctx.payment.trancheNumber,
      fileName: ctx.safeFileName,
      pdfBase64: ctx.pdfBuffer.toString('base64'),
    };
  } catch (err) {
    console.error('[Invoice] Preview error:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Generate, store, record, and email the invoice for a newly verified payment.
 * Safe/idempotent: skips if an invoice already exists for this paymentId.
 */
async function generateAndSendInvoiceForPayment({ dealId, paymentId, actorUserId, sendEmailToClient = true }) {
  try {
    const ctx = await prepareInvoiceContext({ dealId, paymentId });
    if (ctx.skipped) {
      return {
        skipped: true,
        reason: ctx.reason,
        invoice: ctx.existingInvoice,
        invoiceNo: ctx.existingInvoice?.invoiceNo,
        emailedTo: ctx.existingInvoice?.emailedTo,
      };
    }

    const {
      deal,
      payment,
      accountName,
      seller,
      totalAmount,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      roundOff,
      seqNo,
      invoiceNo,
      invoiceDate,
      pdfBuffer,
      safeFileName,
    } = ctx;
    let fileUrl = null;
    try {
      const uploaded = await uploadFile({
        dealCode: deal.dealCode,
        fileBuffer: pdfBuffer,
        fileName: safeFileName,
        mimeType: 'application/pdf',
        subfolder: 'invoices',
      });
      fileUrl = uploaded.path;

      await prisma.document.create({
        data: {
          dealId: deal.id,
          title: `${seller.isGst ? 'Tax Invoice' : 'Invoice'} ${invoiceNo} - Tranche #${payment.trancheNumber}`,
          documentType: 'OTHER',
          fileUrl: uploaded.path,
          fileName: safeFileName,
          fileSize: pdfBuffer.length,
          mimeType: 'application/pdf',
          uploadedByUserId: actorUserId || null,
          isVerified: true,
          verifiedByRole: 'ACCOUNTS',
        },
      });
    } catch (uploadErr) {
      console.error('[Invoice] Failed to upload PDF to storage:', uploadErr.message);
    }

    // Send email to client with PDF attached
    let emailedTo = null;
    let emailedAt = null;
    const clientEmail = (deal.client?.email || '').trim();
    if (sendEmailToClient && clientEmail && clientEmail.includes('@')) {
      try {
        await sendEmail({
          to: clientEmail,
          subject: `${seller.isGst ? 'Tax Invoice' : 'Invoice'} ${invoiceNo} — ${deal.client?.companyName || deal.dealCode} (${seller.legalName})`,
          fromName: seller.legalName,
          html: `
            <div style="font-family: Arial, sans-serif; color: #1e293b; font-size: 14px; line-height: 1.6;">
              <p>Dear <strong>${deal.client?.clientName || deal.client?.companyName || 'Client'}</strong>,</p>
              <p>Thank you for your payment of <strong>₹${fmtNum(totalAmount)}</strong> (Tranche #${payment.trancheNumber}) towards deal <strong>${deal.dealCode}</strong>.</p>
              <p>Please find attached your ${seller.isGst ? 'Tax Invoice' : 'Invoice'} <strong>${invoiceNo}</strong> dated <strong>${invoiceDate}</strong>.</p>
              <p style="margin-top: 20px; color: #475569;">Warm regards,<br/><strong>${seller.legalName}</strong></p>
            </div>
          `,
          attachments: [
            {
              name: safeFileName,
              contentType: 'application/pdf',
              contentBytes: pdfBuffer.toString('base64'),
            },
          ],
        });
        emailedTo = clientEmail;
        emailedAt = new Date();
      } catch (mailErr) {
        console.error('[Invoice] Failed to email invoice PDF:', mailErr.message);
      }
    }

    const invoiceId = require('crypto').randomUUID();
    await prisma.$executeRawUnsafe(
      `INSERT INTO "invoices" (
        "id", "invoiceNo", "prefix", "seqNo", "dealId", "paymentId", "trancheNumber",
        "accountName", "isGst", "taxableAmount", "cgstAmount", "sgstAmount", "igstAmount",
        "roundOff", "totalAmount", "fileUrl", "fileName", "emailedTo", "emailedAt"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      invoiceId,
      invoiceNo,
      seller.prefix,
      seqNo,
      deal.id,
      payment.id,
      payment.trancheNumber,
      accountName,
      seller.isGst,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      roundOff,
      totalAmount,
      fileUrl,
      safeFileName,
      emailedTo,
      emailedAt
    );

    return {
      success: true,
      invoiceNo,
      fileUrl,
      emailedTo,
    };
  } catch (err) {
    console.error('[Invoice] Unexpected error generating invoice:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * When a deal's receiving account changes, release any existing invoice number(s)
 * allocated under the old account and attach new invoice number(s) under the new account.
 */
async function reallocateInvoicesForDealAccountChange({ dealId, newAccount, actorUserId }) {
  await ensureInvoicesTable();
  const newSeller = getSellerProfile(newAccount);
  const existingInvoices = await prisma.$queryRawUnsafe(
    `SELECT * FROM "invoices" WHERE "dealId" = $1 ORDER BY "trancheNumber" ASC, "createdAt" ASC`,
    dealId
  );

  if (!existingInvoices || existingInvoices.length === 0) {
    return { reallocated: [] };
  }

  const reallocated = [];
  for (const inv of existingInvoices) {
    if (inv.prefix === newSeller.prefix) {
      continue;
    }

    const oldInvoiceNo = inv.invoiceNo;
    const oldPrefix = inv.prefix;
    const oldFileName = inv.fileName;

    // 1. Delete old invoice row so the old account's invoice number is immediately released for reuse
    await prisma.$executeRawUnsafe(`DELETE FROM "invoices" WHERE "id" = $1`, inv.id);

    // 2. Remove stale document entry if one was stored for the old invoice PDF
    if (oldFileName) {
      await prisma.document.deleteMany({
        where: {
          dealId,
          fileName: oldFileName,
        },
      }).catch(() => {});
    }

    // 3. Allocate the new account's next invoice number, regenerate PDF, and store in "invoices"
    const gen = await generateAndSendInvoiceForPayment({
      dealId,
      paymentId: inv.paymentId,
      actorUserId,
      sendEmailToClient: false,
    });

    reallocated.push({
      paymentId: inv.paymentId,
      trancheNumber: inv.trancheNumber,
      releasedInvoiceNo: oldInvoiceNo,
      releasedPrefix: oldPrefix,
      newInvoiceNo: gen?.invoiceNo || null,
      newPrefix: newSeller.prefix,
      success: Boolean(gen?.success),
      error: gen?.error || null,
    });
  }

  return { reallocated };
}

module.exports = {
  generateAndSendInvoiceForPayment,
  previewInvoiceForPayment,
  reallocateInvoicesForDealAccountChange,
  buildInvoicePdfBuffer,
  numberToIndianWords,
  ensureInvoicesTable,
};
