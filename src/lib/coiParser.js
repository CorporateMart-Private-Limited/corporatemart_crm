async function extractPdfText(buffer) {
  // Lazy-load pdf-parse inside the function so serverless cold starts (e.g. login)
  // never fail if pdf-parse / pdfjs-dist tries to load optional native/browser globals.
  const pdfParsePkg = require('pdf-parse');

  // pdf-parse v2 API: { PDFParse } class
  if (pdfParsePkg && typeof pdfParsePkg.PDFParse === 'function') {
    const parser = new pdfParsePkg.PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return String(result?.text || '');
    } finally {
      if (typeof parser.destroy === 'function') {
        await parser.destroy().catch(() => {});
      }
    }
  }
  // pdf-parse v1 API fallback: function(buffer)
  if (typeof pdfParsePkg === 'function') {
    const data = await pdfParsePkg(buffer);
    return String(data?.text || '');
  }
  throw new Error('Unsupported pdf-parse module export shape.');
}

const PAN_REGEX = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/;
const CIN_REGEX = /\b([UL]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6})\b/;
const TAN_REGEX = /\b([A-Z]{4}\d{5}[A-Z])\b/;

function cleanWhitespace(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extract structured company details (Company Name, PAN, CIN, TAN, Registered Address)
 * from an Indian MCA Certificate of Incorporation (COI) PDF buffer.
 */
async function parseCoiPdf(buffer) {
  const extractedText = await extractPdfText(buffer);
  const rawText = cleanWhitespace(extractedText);

  if (!rawText || rawText.length < 20) {
    return {
      isTextPdf: false,
      rawTextLength: rawText.length,
      companyName: null,
      panNumber: null,
      cin: null,
      tan: null,
      address: null,
      message: 'This COI PDF appears to be scanned/image-only (no selectable text). Please preview it manually.',
    };
  }

  // 1. CIN
  const cinMatch = rawText.match(CIN_REGEX);
  const cin = cinMatch ? cinMatch[1] : null;

  // 2. PAN (prefer labeled PAN first, else first valid PAN pattern)
  let panNumber = null;
  const labeledPan =
    rawText.match(/(?:Permanent Account Number|PAN)\s*(?:\(PAN\))?\s*(?:of the company)?\s*(?:is|[:\-])?\s*([A-Z]{5}[0-9]{4}[A-Z])/i) ||
    rawText.match(/PAN\s*[:\-]?\s*([A-Z]{5}[0-9]{4}[A-Z])/i);
  if (labeledPan) {
    panNumber = labeledPan[1].toUpperCase();
  } else {
    const panMatch = rawText.match(PAN_REGEX);
    panNumber = panMatch ? panMatch[1].toUpperCase() : null;
  }

  // 3. TAN
  const labeledTan = rawText.match(/(?:Tax Deduction and Collection Account Number|TAN)\s*(?:\(TAN\))?\s*(?:of the company)?\s*(?:is|[:\-])?\s*([A-Z]{4}\d{5}[A-Z])/i);
  const tan = labeledTan ? labeledTan[1].toUpperCase() : (rawText.match(TAN_REGEX)?.[1] || null);

  // 4. Company Name (common MCA COI phrasings)
  let companyName = null;
  const companyPatterns = [
    /I hereby certify that\s+(.+?)\s+is incorporated on/i,
    /I hereby certify that\s+(.+?)\s+has this day been incorporated/i,
    /name of the company\s*(?:is|[:\-])\s*([^\n]+)/i,
    /certify that\s+([A-Z0-9&.,()' \-]+(?:PRIVATE LIMITED|LIMITED|LLP|OPC|FOUNDATION))/i,
  ];
  for (const pat of companyPatterns) {
    const m = rawText.match(pat);
    if (m && m[1]) {
      companyName = m[1].replace(/\s+/g, ' ').replace(/[,.;]+$/, '').trim();
      break;
    }
  }

  // 5. Mailing / Registered Address
  let address = null;
  const addrPatterns = [
    /mailing\s+address\s+as\s+per\s+record\s+available\s+in\s+registrar\s+of\s+companies\s+office\s*[:\-]?\s*([\s\S]{5,500}?)(?:\n\s*(?:\*?\s*as\s+issued\s+by|note\b|disclaimer\b|given\s+under|for\s+office\s+use|certificate\b|permanent\s+account|\bpan\b|\btan\b|corporate\s+identity|this\s+certificate|page\s+\d+|-\s*-+\s*\d+\s*of\s*\d+)|$)/i,
    /registered\s+office(?:\s+address)?\s*(?:is\s+situated\s+at|of\s+the\s+company\s+is|[:\-])\s*([\s\S]{5,400}?)(?:\n\s*(?:\*?\s*as\s+issued\s+by|note\b|disclaimer\b|given\s+under|for\s+office\s+use|permanent\s+account|\bpan\b|\btan\b|corporate\s+identity|page\s+\d+|-\s*-+\s*\d+\s*of\s*\d+)|$)/i,
  ];
  for (const pat of addrPatterns) {
    const m = rawText.match(pat);
    if (m && m[1]) {
      let lines = m[1]
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !/^--\s*\d+\s*of\s*\d+\s*--$/i.test(l) && !/^\*?\s*as\s+issued\s+by/i.test(l));

      // Drop leading company name line if present
      if (lines.length > 1) {
        const firstUpper = lines[0].toUpperCase().replace(/[^A-Z0-9]/g, '');
        const compUpper = (companyName || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const looksLikeCompanyLine =
          (compUpper && firstUpper === compUpper) ||
          /(PRIVATE\s*LIMITED|PVT\.?\s*LTD|LIMITED|LLP|FOUNDATION|OPC)$/i.test(lines[0]);
        if (looksLikeCompanyLine) {
          lines = lines.slice(1);
        }
      }

      address = lines
        .join(', ')
        .replace(/\s{2,}/g, ' ')
        .replace(/,\s*,+/g, ', ')
        .replace(/^[,.\s]+|[,.\s]+$/g, '')
        .trim();

      if (address) break;
    }
  }

  return {
    isTextPdf: true,
    rawTextLength: rawText.length,
    companyName,
    panNumber,
    cin,
    tan,
    address,
    message: null,
  };
}

module.exports = { parseCoiPdf };
