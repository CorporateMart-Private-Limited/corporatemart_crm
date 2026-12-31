import * as XLSX from 'xlsx';
import { detectSectorName } from './sectorUtils';

/**
 * Strip country code / non-digit characters and return only the 10-digit phone number for export.
 */
function formatPhone10Digits(phone) {
  if (!phone) return 'N/A';
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return 'N/A';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Build a styled, auto-fitted XLSX worksheet from headers & rows.
 */
function buildAutoFittedSheet(headers, rows, options = {}) {
  const {
    defaultLinkLabel = 'View Screenshot',
    defaultLinkTooltip = 'Click to open payment screenshot',
    maxRowHeight = 65,
  } = options;

  const formatCell = (val) => {
    if (val === null || val === undefined) return '';
    const raw = String(val).trim();
    // Preserve exact URL casing for clickable links (signed URLs are case-sensitive)
    if (/^https?:\/\//i.test(raw)) {
      return raw;
    }
    let str = raw.toUpperCase();
    // Prevent formula injection in Microsoft Excel / Google Sheets
    if (/^[=+@\-\t\r]/.test(str)) {
      str = "'" + str;
    }
    return str;
  };

  const headerValues = headers.map((h) => formatCell(h.label || h.key || h));
  const rawUrls = rows.map(() => []);
  const dataRows = rows.map((row, rIdx) =>
    headers.map((h, cIdx) => {
      const key = typeof h === 'object' ? h.key : h;
      const value = typeof h === 'object' && h.formatter ? h.formatter(row[key], row) : row[key];
      const formatted = formatCell(value);
      if (typeof formatted === 'string' && /^https?:\/\//i.test(formatted)) {
        rawUrls[rIdx][cIdx] = formatted;
        return (typeof h === 'object' && h.linkLabel) || defaultLinkLabel;
      }
      return formatted;
    })
  );

  const aoa = [headerValues, ...dataRows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);

  // Make http/https URLs clickable hyperlinks in Excel while keeping cell text clean
  for (let r = 0; r < dataRows.length; r++) {
    for (let c = 0; c < headers.length; c++) {
      const targetUrl = rawUrls[r][c];
      if (targetUrl) {
        const cellAddr = XLSX.utils.encode_cell({ r: r + 1, c });
        const h = headers[c];
        const tooltip = (typeof h === 'object' && h.linkTooltip) || defaultLinkTooltip;
        if (worksheet[cellAddr]) {
          worksheet[cellAddr].l = { Target: targetUrl, Tooltip: tooltip };
        }
      }
    }
  }

  // Auto-fit each column width to its longest content line (+ generous padding)
  const colWidths = headers.map((_, colIdx) => {
    let maxLen = 10;
    for (let r = 0; r < aoa.length; r++) {
      const cellStr = String(aoa[r][colIdx] ?? '');
      const lines = cellStr.split(/\r?\n/);
      for (const line of lines) {
        if (line.length > maxLen) {
          maxLen = line.length;
        }
      }
    }
    return { wch: Math.min(Math.max(maxLen + 6, 14), 50) };
  });
  worksheet['!cols'] = colWidths;

  // Auto-fit each row height based on explicit newlines and wrapped content (compact & readable)
  worksheet['!rows'] = aoa.map((row, rowIdx) => {
    if (rowIdx === 0) return { hpt: 28 };
    let maxLines = 1;
    row.forEach((cell, colIdx) => {
      const cellStr = String(cell ?? '');
      const colWch = colWidths[colIdx]?.wch || 16;
      const lines = cellStr.split(/\r?\n/);
      let wrappedLineCount = 0;
      for (const line of lines) {
        wrappedLineCount += Math.max(1, Math.ceil(line.length / Math.max(colWch - 3, 1)));
      }
      if (wrappedLineCount > maxLines) {
        maxLines = wrappedLineCount;
      }
    });
    return { hpt: Math.min(Math.max(22, maxLines * 17 + 6), maxRowHeight) };
  });

  // Freeze header row for better Excel viewing
  worksheet['!views'] = [{ state: 'frozen', ySplit: 1 }];

  return worksheet;
}

/**
 * Utility to export tabular data to an Excel (.xlsx) file with auto-fitted column widths and row heights.
 */
export function downloadCsv(filename, headers, rows, options = {}) {
  if (!rows || !rows.length) {
    alert('No data available to export.');
    return;
  }

  const worksheet = buildAutoFittedSheet(headers, rows, options);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, options.sheetName || 'Report');

  const baseName = filename.replace(/\.(csv|xlsx?)$/i, '');
  const safeFilename = `${baseName}.xlsx`;
  XLSX.writeFile(workbook, safeFilename);
}

/**
 * Format deals for CSV export
 */
export function exportDealsToCsv(deals, filename = 'CorporateMart_Deals_Report.csv') {
  const headers = [
    { key: 'dealCode', label: 'Deal Code' },
    { key: 'companyName', label: 'Client / Company' },
    { key: 'clientName', label: 'Contact Person' },
    { key: 'phone', label: 'Phone' },
    { key: 'email', label: 'Email' },
    { key: 'bdm', label: 'Primary BDM' },
    { key: 'coBdms', label: 'Co-BDMs' },
    { key: 'stage', label: 'Workflow Stage' },
    { key: 'totalAmount', label: 'Total Value (₹)' },
    { key: 'amountReceived', label: 'Amount Received (₹)' },
    { key: 'pendingAmount', label: 'Pending Balance (₹)' },
    { key: 'paymentType', label: 'Payment Type' },
    { key: 'receivingAccount', label: 'Receiving Bank Account' },
    { key: 'accountsStatus', label: 'Accounts Verification' },
    { key: 'legalStatus', label: 'Legal Scrutiny' },
    { key: 'serviceName', label: 'Service Name' },
    { key: 'expertiseSector', label: 'Expertise Sector' },
    { key: 'taskAssignedTo', label: 'Task Assigned To' },
    { key: 'createdAt', label: 'Created At' },
  ];

  const rows = deals.flatMap((d) => {
    const baseRow = {
      dealCode: d.dealCode || 'N/A',
      companyName: d.client?.companyName || 'N/A',
      clientName: d.client?.clientName || 'N/A',
      phone: formatPhone10Digits(d.client?.phone),
      email: d.client?.email || 'N/A',
      bdm: d.bdm?.fullName || 'N/A',
      coBdms: (d.coBdms || []).map((cb) => cb.fullName).join(', ') || 'None',
      stage: formatStageName(d.stage),
      totalAmount: Number(d.totalAmount || 0).toLocaleString('en-IN'),
      amountReceived: Number(d.amountReceived || 0).toLocaleString('en-IN'),
      pendingAmount: Number(d.pendingAmount || 0).toLocaleString('en-IN'),
      paymentType: d.paymentType === 'PART_PAYMENT' ? 'Part Payment' : 'Full Payment',
      receivingAccount: d.receivingAccount || 'N/A',
      accountsStatus: d.isAccountsVerified ? 'Verified' : 'Pending / Review',
      legalStatus: d.isLegalVerified ? 'Verified' : 'Pending / Scrutiny',
      createdAt: d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-IN') : 'N/A',
    };

    if (d.services && d.services.length > 0) {
      return d.services.map((s) => ({
        ...baseRow,
        serviceName: s.serviceName || 'N/A',
        expertiseSector: detectSectorName(s.serviceName),
        taskAssignedTo:
          s.assignedOpsUser?.fullName ||
          d.assignedOpsUser?.fullName ||
          (s.assignedOpsUserId ? 'Assigned' : 'Unassigned'),
      }));
    }

    return [
      {
        ...baseRow,
        serviceName: 'N/A',
        expertiseSector: 'Other',
        taskAssignedTo: d.assignedOpsUser?.fullName || 'Unassigned',
      },
    ];
  });

  downloadCsv(filename, headers, rows);
}

/**
 * Format clients for CSV export
 */
export function exportClientsToCsv(clients, filename = 'CorporateMart_Clients_Directory.csv') {
  const headers = [
    { key: 'companyName', label: 'Company / Firm' },
    { key: 'clientName', label: 'Primary Contact' },
    { key: 'email', label: 'Email Address' },
    { key: 'phone', label: 'Phone Number' },
    { key: 'city', label: 'City' },
    { key: 'state', label: 'State' },
    { key: 'gstin', label: 'GSTIN' },
    { key: 'panNumber', label: 'PAN' },
    { key: 'dealsCount', label: 'Total Deals' },
    { key: 'totalAmount', label: 'Total Business Value (₹)' },
    { key: 'amountReceived', label: 'Total Paid (₹)' },
    { key: 'pendingAmount', label: 'Outstanding Balance (₹)' },
    { key: 'consultantName', label: 'CA / Consultant' },
    { key: 'createdAt', label: 'Client Since' },
  ];

  const rows = clients.map((c) => ({
    companyName: c.companyName || 'N/A',
    clientName: c.clientName || 'N/A',
    email: c.email || 'N/A',
    phone: formatPhone10Digits(c.phone),
    city: c.city || 'N/A',
    state: c.state || 'N/A',
    gstin: c.gstin || (c.gstStatus ? 'Yes (Not provided)' : 'Non-GST'),
    panNumber: c.panNumber || 'N/A',
    dealsCount: c.dealsCount || 0,
    totalAmount: Number(c.totalAmount || 0).toLocaleString('en-IN'),
    amountReceived: Number(c.amountReceived || 0).toLocaleString('en-IN'),
    pendingAmount: Number(c.pendingAmount || 0).toLocaleString('en-IN'),
    consultantName: c.consultantName || 'Direct',
    createdAt: c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : 'N/A',
  }));

  downloadCsv(filename, headers, rows);
}

/**
 * Format BDM team performance for CSV export
 */
export function exportBdmPerformanceToCsv(bdms, filename = 'CorporateMart_BDM_Performance_Report.csv') {
  const headers = [
    { key: 'fullName', label: 'BDM Name' },
    { key: 'leaderName', label: 'Leader Name' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    { key: 'salesTarget', label: 'Target (₹)' },
    { key: 'totalRevenue', label: 'Revenue Generated (₹)' },
    { key: 'totalCollected', label: 'Amount Collected (₹)' },
    { key: 'totalPending', label: 'Pending Balance (₹)' },
    { key: 'achievementPercent', label: 'Achievement (%)' },
    { key: 'dealsCount', label: 'Total Deals' },
    { key: 'avgDealSize', label: 'Average Ticket Size (₹)' },
  ];

  const rows = bdms.map((b) => {
    const nameLower = (b.fullName || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
    const leaderLower = (b.leaderName || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
    let displayLeader = 'Management';

    if (b.isLeader || (leaderLower && leaderLower === nameLower)) {
      displayLeader = 'Team Leader';
    } else if (b.leaderName && b.leaderName.trim() && leaderLower !== nameLower) {
      displayLeader = b.leaderName.trim();
    }

    return {
      fullName: b.fullName,
      leaderName: displayLeader,
      email: b.email,
      phone: formatPhone10Digits(b.phone),
      salesTarget: Math.round(Number(b.salesTarget || 0)).toLocaleString('en-IN'),
      totalRevenue: Math.round(Number(b.totalRevenue || 0)).toLocaleString('en-IN'),
      totalCollected: Math.round(Number(b.totalCollected || 0)).toLocaleString('en-IN'),
      totalPending: Math.round(Number(b.totalPending || 0)).toLocaleString('en-IN'),
      achievementPercent: `${Math.round(Number(b.achievementPercent || 0))}%`,
      dealsCount: b.dealsCount,
      avgDealSize: Math.round(Number(b.avgDealSize || 0)).toLocaleString('en-IN'),
    };
  });

  downloadCsv(filename, headers, rows);
}

/**
 * Format Department Team (Accounts, Legal, Operations, RM) for CSV export
 */
export function exportDepartmentMembersToCsv(departmentsData, filename = 'CorporateMart_Department_Workload.csv') {
  const headers = [
    { key: 'department', label: 'Department' },
    { key: 'fullName', label: 'Member Name' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    { key: 'assignedCount', label: 'Assigned Workload' },
    { key: 'completedCount', label: 'Completed / Verified' },
    { key: 'additionalMetrics', label: 'Performance / Output' },
  ];

  const rows = [];

  // Accounts
  (departmentsData.accounts || []).forEach((m) => {
    rows.push({
      department: 'Accounts Desk',
      fullName: m.fullName,
      email: m.email,
      phone: formatPhone10Digits(m.phone),
      assignedCount: `${m.assignedDealsCount || 0} deals`,
      completedCount: `${m.dealsVerifiedCount || 0} deals, ${m.paymentsVerifiedCount || 0} payments`,
      additionalMetrics: `₹${Number(m.totalVerifiedAmount || 0).toLocaleString('en-IN')} verified`,
    });
  });

  // Legal
  (departmentsData.legal || []).forEach((m) => {
    rows.push({
      department: 'Legal Scrutiny',
      fullName: m.fullName,
      email: m.email,
      phone: formatPhone10Digits(m.phone),
      assignedCount: `${m.assignedDealsCount || 0} deals`,
      completedCount: `${m.dealsVerifiedCount || 0} deals scrutinized`,
      additionalMetrics: 'Agreements & Docs Scrutiny',
    });
  });

  // Operations
  (departmentsData.operations || []).forEach((m) => {
    rows.push({
      department: 'Operations Processing',
      fullName: m.fullName,
      email: m.email,
      phone: formatPhone10Digits(m.phone),
      assignedCount: `${m.totalServices || 0} services`,
      completedCount: `${m.completedServices || 0} completed`,
      additionalMetrics: `${m.completionRate}% completion rate (₹${Number(m.totalFee || 0).toLocaleString('en-IN')})`,
    });
  });

  // RM
  (departmentsData.rm || []).forEach((m) => {
    rows.push({
      department: 'RM & Renewals',
      fullName: m.fullName,
      email: m.email,
      phone: formatPhone10Digits(m.phone),
      assignedCount: `${m.renewalsCount || 0} renewals`,
      completedCount: 'Active relationships',
      additionalMetrics: `₹${Number(m.totalRenewalFee || 0).toLocaleString('en-IN')} renewals pipeline`,
    });
  });

  downloadCsv(filename, headers, rows);
}

function formatStageName(stage) {
  if (!stage) return 'N/A';
  const stageMap = {
    STAGE_01_PAYMENT_RECEIVED: 'Stage 01: Payment Received',
    STAGE_02_DOCUMENTS_COLLECTED: 'Stage 02: Docs Collected',
    STAGE_04_ACCOUNTS_VERIFICATION: 'Stage 04: Accounts Verification Queue',
    STAGE_04_ACCOUNTS_REJECTED: 'Stage 04: Accounts Discrepancy (Rejected)',
    STAGE_05_LEGAL_VERIFICATION: 'Stage 05: Legal Scrutiny Queue',
    STAGE_05_LEGAL_REJECTED: 'Stage 05: Legal Deficiencies (Rejected)',
    STAGE_06_OPERATIONS_PROCESSING: 'Stage 06: Operations Processing',
    STAGE_07_SERVICE_COMPLETED: 'Stage 07: Service Completed',
    STAGE_08_FINAL_DOCS_DELIVERED: 'Stage 08: Final Deliverable Dispatched',
    STAGE_09_RM_HANDOVER: 'Stage 09: RM Handover & Relationship',
    CLOSED: 'Deal Closed',
  };
  return stageMap[stage] || stage.replace(/_/g, ' ');
}

/**
 * Format Operations services allocation for CSV export
 */
export function exportOpsServicesToCsv(services, filename = 'Operations_Services_Allocation_Report.csv') {
  const headers = [
    { key: 'dealCode', label: 'Deal Code' },
    { key: 'companyName', label: 'Client / Company' },
    { key: 'serviceName', label: 'Service Task' },
    { key: 'sector', label: 'Expertise Sector' },
    { key: 'assignedMember', label: 'Assigned Specialist' },
    { key: 'status', label: 'Milestone Status' },
    { key: 'govApplicationNumber', label: 'SRN / Govt Application No.' },
    { key: 'targetCompletionDate', label: 'Target Deadline' },
    { key: 'deadlineStatus', label: 'Deadline Status' },
    { key: 'serviceFee', label: 'Service Fee (₹)' },
  ];

  const rows = services.map((s) => ({
    dealCode: s.dealCode || 'N/A',
    companyName: s.companyName || 'N/A',
    serviceName: s.serviceName || 'N/A',
    sector: s.sectorName || 'General Operations',
    assignedMember: s.assignedOpsUser?.fullName || 'Unassigned (In Pool)',
    status: s.status || 'PENDING',
    govApplicationNumber: s.govApplicationNumber || 'Not Filed',
    targetCompletionDate: s.targetCompletionDate ? new Date(s.targetCompletionDate).toLocaleDateString('en-IN') : 'Not Set',
    deadlineStatus: s.deadlineStatus || 'On Track',
    serviceFee: Number(s.serviceFee || 0).toLocaleString('en-IN'),
  }));

  downloadCsv(filename, headers, rows);
}

/**
 * Format Operations team workload and capacity for CSV export
 */
export function exportOpsTeamWorkloadToCsv(teamList, filename = 'Operations_Team_Capacity_Report.csv') {
  const headers = [
    { key: 'fullName', label: 'Team Member' },
    { key: 'role', label: 'Role / Designation' },
    { key: 'sector', label: 'Expertise Sector' },
    { key: 'email', label: 'Email' },
    { key: 'totalAssigned', label: 'Total Assigned' },
    { key: 'inProgress', label: 'In Progress' },
    { key: 'completed', label: 'Completed' },
    { key: 'overdue', label: 'Overdue Tasks' },
    { key: 'completionRate', label: 'Completion Rate (%)' },
  ];

  const rows = teamList.map((m) => ({
    fullName: m.fullName,
    role: m.designation || 'Operations Executive',
    sector: m.sectorName || 'General Operations',
    email: m.email,
    totalAssigned: m.totalAssigned || 0,
    inProgress: m.inProgress || 0,
    completed: m.completed || 0,
    overdue: m.overdue || 0,
    completionRate: `${m.completionRate || 0}%`,
  }));

  downloadCsv(filename, headers, rows);
}


/**
 * Format LMS leads for CSV export
 */
export function exportLeadsToCsv(leads, filename = 'CorporateMart_LMS_Leads.csv') {
  const headers = [
    { key: 'companyName', label: 'Company Name' },
    { key: 'directorName', label: 'Director Name' },
    { key: 'mobileNo', label: 'Mobile No' },
    { key: 'emailId', label: 'Email ID' },
    { key: 'leaderName', label: "Leader's Name" },
    { key: 'bdmName1', label: "BDM's Name - I" },
    { key: 'bdmName2', label: "BDM's Name - II" },
    { key: 'closerStatus', label: 'Closer Status' },
    { key: 'clientStatus', label: 'Client Status (Hot/Warm/Lost)' },
    { key: 'followUpHistory', label: 'Follow-up Status History' },
    { key: 'sourcingStatus', label: 'Sourcing Status' },
    { key: 'meetingStatus', label: 'Meeting Status' },
    { key: 'meetingDate', label: 'Meeting Date' },
    { key: 'expectedDateOfCloser', label: 'Expected Date of Closer (EDC)' },
    { key: 'leadStatus', label: 'Lead Stage / Status' },
    { key: 'dealValue', label: 'Estimated Deal Value (₹)' },
    { key: 'quotationFileName', label: 'Quotation Document' },
    { key: 'remarks', label: 'Remarks / Notes' },
    { key: 'createdAt', label: 'Date Logged' },
  ];

  const rows = leads.map((l) => ({
    companyName: l.companyName || 'N/A',
    directorName: l.directorName || 'N/A',
    mobileNo: formatPhone10Digits(l.mobileNo),
    emailId: l.emailId || 'N/A',
    leaderName: l.leaderName || 'N/A',
    bdmName1: l.bdmName1 || 'N/A',
    bdmName2: l.bdmName2 || 'None',
    closerStatus: l.closerStatus || 'N/A',
    clientStatus: l.clientStatus ? (
      l.clientStatus.trim().toLowerCase() === 'hot' ? 'Hot' :
      l.clientStatus.trim().toLowerCase() === 'lost' ? 'Lost' : 'Warm'
    ) : 'Warm',
    followUpHistory: (() => {
      let fus = [];
      if (l.followUps) {
        fus = typeof l.followUps === 'string' ? JSON.parse(l.followUps) : l.followUps;
      }
      if (!Array.isArray(fus) || fus.length === 0) return 'No follow-ups';
      return fus.map((f) => `${f.date}: ${f.status}`).join(' | ');
    })(),
    sourcingStatus: l.sourcingStatus || 'N/A',
    meetingStatus: l.meetingStatus || 'N/A',
    meetingDate: l.meetingDate ? new Date(l.meetingDate).toLocaleDateString('en-IN') : 'Not Set',
    expectedDateOfCloser: l.expectedDateOfCloser ? new Date(l.expectedDateOfCloser).toLocaleDateString('en-IN') : 'Not Set',
    leadStatus: l.leadStatus || 'OPEN',
    dealValue: l.dealValue ? Number(l.dealValue).toLocaleString('en-IN') : 'N/A',
    quotationFileName: l.quotationFileName || 'None',
    remarks: l.remarks || 'N/A',
    createdAt: l.createdAt ? new Date(l.createdAt).toLocaleDateString('en-IN') : 'N/A',
  }));

  downloadCsv(filename, headers, rows);
}

/**
 * Format Accounts payment tranches & related account details (with payment screenshot links) for Excel export
 */
export function exportAccountsPaymentsToCsv(
  deals,
  signedUrlMap = {},
  filename = 'CorporateMart_Accounts_Payments_Report.xlsx'
) {
  const headers = [
    { key: 'dealCode', label: 'Deal Code' },
    { key: 'dealCreatedDate', label: 'Deal Created Date' },
    { key: 'companyName', label: 'Client / Company' },
    { key: 'clientName', label: 'Contact Person' },
    { key: 'phone', label: 'Phone' },
    { key: 'email', label: 'Email' },
    { key: 'services', label: 'Services' },
    { key: 'bdm', label: 'Primary BDM' },
    { key: 'coBdms', label: 'Co-BDM(s)' },
    { key: 'operationsNames', label: 'Operations Member(s)' },
    { key: 'stage', label: 'Workflow Stage' },
    { key: 'trancheNumber', label: 'Tranche #' },
    { key: 'trancheAmount', label: 'Tranche Amount (₹)' },
    { key: 'paymentMode', label: 'Payment Mode' },
    { key: 'transactionReference', label: 'UTR / Transaction Reference' },
    { key: 'paymentDate', label: 'Payment Date' },
    { key: 'receivingAccount', label: 'Receiving Bank Account' },
    { key: 'cashCollectorName', label: 'Cash Collector' },
    { key: 'trancheStatus', label: 'Tranche Status' },
    { key: 'verificationNotes', label: 'Accounts Verification Notes' },
    { key: 'narration', label: 'Accounts Narration' },
    { key: 'bdmRemark', label: 'BDM Payment Remark' },
    { key: 'totalAmount', label: 'Deal Total Value (₹)' },
    { key: 'amountReceived', label: 'Deal Amount Received (₹)' },
    { key: 'pendingAmount', label: 'Deal Pending Balance (₹)' },
    { key: 'gstStatus', label: 'GST Status' },
    { key: 'gstin', label: 'GSTIN' },
    { key: 'panNumber', label: 'Company PAN' },
    { key: 'billingAddress', label: 'Billing Address' },
    { key: 'screenshotLink', label: 'Payment Screenshot Link' },
  ];

  const resolveScreenshotUrl = (deal, payment) => {
    const proofDocs = (deal.documents || []).filter((doc) => doc.documentType === 'PAYMENT_PROOF');
    const trNum = payment?.trancheNumber;
    const matchedDoc =
      (payment?.paymentProofUrl && proofDocs.find((doc) => doc.fileUrl === payment.paymentProofUrl)) ||
      (trNum && proofDocs.find((doc) => doc.title?.toLowerCase().includes(`tranche #${trNum}`))) ||
      (trNum === 1 ? proofDocs[0] : null);
    const filePath = payment?.paymentProofUrl || matchedDoc?.fileUrl || '';
    if (!filePath) return 'No Screenshot Uploaded';
    return signedUrlMap[filePath] || filePath;
  };

  const rows = (deals || []).flatMap((d) => {
    const serviceNames = (d.services || [])
      .map((s) => s.serviceName)
      .filter(Boolean)
      .join(', ');
    const coBdmNames = (d.coBdms || [])
      .map((cb) => cb.fullName)
      .filter(Boolean)
      .join(', ');
    const opsNameSet = new Set();
    if (d.assignedOpsUser?.fullName) opsNameSet.add(d.assignedOpsUser.fullName);
    (d.services || []).forEach((s) => {
      if (s.assignedOpsUser?.fullName) opsNameSet.add(s.assignedOpsUser.fullName);
    });
    const operationsNames = Array.from(opsNameSet).join(', ') || 'Unassigned';

    const baseRow = {
      dealCode: d.dealCode || 'N/A',
      dealCreatedDate: d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-IN') : 'N/A',
      companyName: d.client?.companyName || 'N/A',
      clientName: d.client?.clientName || 'N/A',
      phone: formatPhone10Digits(d.client?.phone),
      email: d.client?.email || 'N/A',
      services: serviceNames || 'N/A',
      bdm: d.bdm?.fullName || 'N/A',
      coBdms: coBdmNames || '-',
      operationsNames,
      stage: formatStageName(d.stage),
      totalAmount: Number(d.totalAmount || 0).toLocaleString('en-IN'),
      amountReceived: Number(d.amountReceived || 0).toLocaleString('en-IN'),
      pendingAmount: Number(d.pendingAmount || 0).toLocaleString('en-IN'),
      gstStatus: d.client?.gstStatus ? 'Tax Invoice (GST)' : 'Commercial Receipt (Non-GST)',
      gstin: d.client?.gstin || 'Non-GST',
      panNumber: d.client?.panNumber || 'N/A',
      billingAddress: d.client?.billingAddress || 'N/A',
    };

    const payments = [...(d.payments || [])].sort(
      (a, b) => (a.trancheNumber || 1) - (b.trancheNumber || 1)
    );

    if (payments.length > 0) {
      return payments.map((p) => ({
        ...baseRow,
        trancheNumber: `Tranche #${p.trancheNumber || 1}`,
        trancheAmount: Number(p.amount || 0).toLocaleString('en-IN'),
        paymentMode: p.paymentMode || 'N/A',
        transactionReference: p.transactionReference || 'N/A',
        paymentDate: p.paymentDate ? new Date(p.paymentDate).toLocaleDateString('en-IN') : 'N/A',
        receivingAccount: p.accountName || d.receivingAccount || 'N/A',
        cashCollectorName: p.paymentMode === 'CASH' ? (p.cashCollectorName || 'N/A') : '-',
        trancheStatus: p.status ? p.status.replace(/_/g, ' ') : 'PENDING',
        verificationNotes: p.verificationNotes || d.accountsNotes || '-',
        narration: p.narration || '-',
        bdmRemark: p.remarks || (p.trancheNumber === 1 ? d.remarks : '') || '-',
        screenshotLink: resolveScreenshotUrl(d, p),
      }));
    }

    return [
      {
        ...baseRow,
        trancheNumber: 'Tranche #1',
        trancheAmount: Number(d.amountReceived || 0).toLocaleString('en-IN'),
        paymentMode: 'N/A',
        transactionReference: 'N/A',
        paymentDate: d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-IN') : 'N/A',
        receivingAccount: d.receivingAccount || 'N/A',
        cashCollectorName: '-',
        trancheStatus: d.isAccountsVerified ? 'VERIFIED' : 'PENDING VERIFICATION',
        verificationNotes: d.accountsNotes || '-',
        narration: '-',
        bdmRemark: d.remarks || '-',
        screenshotLink: resolveScreenshotUrl(d, null),
      },
    ];
  });

  downloadCsv(filename, headers, rows);
}

/**
 * Format Legal Scrutiny & Compliance deals (with Unsigned & Signed Legal Agreement links)
 * into a multi-sheet Excel (.xlsx) workbook with frozen headers and auto-fitted layout.
 */
export function exportLegalDealsToExcel(
  deals,
  signedUrlMap = {},
  filename = 'CorporateMart_Legal_Compliance_Report.xlsx'
) {
  if (!deals || !deals.length) {
    alert('No legal deals available to export.');
    return;
  }

  const headers = [
    { key: 'dealCode', label: 'Deal Code' },
    { key: 'queueStatus', label: 'Legal Queue Status' },
    { key: 'stage', label: 'Workflow Stage' },
    { key: 'companyName', label: 'Company / Client Name' },
    { key: 'clientName', label: 'Contact Person' },
    { key: 'phone', label: 'Phone' },
    { key: 'email', label: 'Email' },
    { key: 'panNumber', label: 'Company PAN' },
    { key: 'gstStatus', label: 'GST Status' },
    { key: 'gstin', label: 'GSTIN' },
    { key: 'billingAddress', label: 'Registered / Billing Address' },
    { key: 'directors', label: 'Directors (Name / DIN / PAN)' },
    { key: 'services', label: 'Services Included' },
    { key: 'bdm', label: 'Primary BDM' },
    { key: 'totalAmount', label: 'Deal Value (₹)' },
    { key: 'amountReceived', label: 'Amount Received (₹)' },
    { key: 'pendingAmount', label: 'Pending Balance (₹)' },
    {
      key: 'unsignedAgreementLink',
      label: 'Unsigned Legal Agreement Link',
      linkLabel: 'View Unsigned Agreement',
      linkTooltip: 'Click to open unsigned legal service agreement',
    },
    {
      key: 'signedAgreementLink',
      label: 'Signed Legal Agreement Link',
      linkLabel: 'View Signed Agreement',
      linkTooltip: 'Click to open signed legal agreement',
    },
    { key: 'legalNotes', label: 'Legal Notes / Deficiency Remarks' },
    { key: 'createdAt', label: 'Deal Created Date' },
  ];

  const rows = deals.map((d) => {
    const docs = d.documents || [];
    const unsignedDoc =
      docs.find((doc) => doc.fileUrl && d.legalAgreementUrl && doc.fileUrl === d.legalAgreementUrl) ||
      [...docs]
        .filter(
          (doc) =>
            doc.documentType === 'LEGAL_AGREEMENT' ||
            doc.title?.toLowerCase().includes('legal service agreement')
        )
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0] ||
      null;

    const unsignedPath = unsignedDoc?.fileUrl || d.legalAgreementUrl || '';
    const hasUnsigned = Boolean(unsignedPath);

    const signedDocs = [...docs]
      .filter(
        (doc) =>
          doc.title?.toLowerCase().includes('signed document') ||
          doc.title?.toLowerCase().includes('signed agreement')
      )
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const latestSignedDoc = signedDocs[0] || null;
    const signedPath = latestSignedDoc?.fileUrl || '';
    const hasSigned = Boolean(signedPath);

    const isRejected = d.stage === 'STAGE_05_LEGAL_REJECTED';
    const isPending = d.stage === 'STAGE_05_LEGAL_VERIFICATION';
    const queueStatus = isRejected
      ? 'DEFICIENCY RETURNED'
      : isPending
      ? 'PENDING SCRUTINY'
      : 'FORWARDED';

    const directorsText = (d.client?.directors || []).length
      ? d.client.directors
          .map((dir) => {
            const parts = [dir.name || 'Director'];
            if (dir.din) parts.push(`DIN: ${dir.din}`);
            if (dir.pan) parts.push(`PAN: ${dir.pan}`);
            return parts.join(' | ');
          })
          .join('\n')
      : 'N/A';

    const servicesText = (d.services || []).length
      ? d.services.map((s) => `${s.serviceName}${s.serviceType ? ` (${s.serviceType})` : ''}`).join('\n')
      : 'N/A';

    return {
      dealCode: d.dealCode || 'N/A',
      queueStatus,
      stage: formatStageName(d.stage),
      companyName: d.client?.companyName || 'N/A',
      clientName: d.client?.clientName || 'N/A',
      phone: formatPhone10Digits(d.client?.phone),
      email: d.client?.email || 'N/A',
      panNumber: d.client?.panNumber || 'N/A',
      gstStatus: d.client?.gstStatus ? 'Tax Invoice (GST)' : 'Commercial Receipt (Non-GST)',
      gstin: d.client?.gstin || 'Non-GST',
      billingAddress: d.client?.billingAddress || 'N/A',
      directors: directorsText,
      services: servicesText,
      bdm: d.bdm?.fullName || 'N/A',
      totalAmount: Number(d.totalAmount || 0).toLocaleString('en-IN'),
      amountReceived: Number(d.amountReceived || 0).toLocaleString('en-IN'),
      pendingAmount: Number(d.pendingAmount || 0).toLocaleString('en-IN'),
      unsignedAgreementLink: hasUnsigned ? signedUrlMap[unsignedPath] || unsignedPath : 'Not Uploaded',
      signedAgreementLink: hasSigned ? signedUrlMap[signedPath] || signedPath : 'Not Uploaded',
      _hasUnsigned: hasUnsigned,
      _hasSigned: hasSigned,
      legalNotes: d.legalNotes || d.remarks || '-',
      createdAt: d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-IN') : 'N/A',
    };
  });

  const sheetOpts = {
    defaultLinkLabel: 'View Document',
    defaultLinkTooltip: 'Click to open document',
    maxRowHeight: 120,
  };

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, buildAutoFittedSheet(headers, rows, sheetOpts), 'All Legal Deals');

  const signedRows = rows.filter((r) => r._hasSigned);
  if (signedRows.length > 0) {
    XLSX.utils.book_append_sheet(workbook, buildAutoFittedSheet(headers, signedRows, sheetOpts), 'Signed Agreements');
  }

  const unsignedOnlyRows = rows.filter((r) => r._hasUnsigned && !r._hasSigned);
  if (unsignedOnlyRows.length > 0) {
    XLSX.utils.book_append_sheet(workbook, buildAutoFittedSheet(headers, unsignedOnlyRows, sheetOpts), 'Unsigned Only');
  }

  const missingRows = rows.filter((r) => !r._hasUnsigned && !r._hasSigned);
  if (missingRows.length > 0) {
    XLSX.utils.book_append_sheet(workbook, buildAutoFittedSheet(headers, missingRows, sheetOpts), 'Missing Agreements');
  }

  const baseName = filename.replace(/\.(csv|xlsx?)$/i, '');
  XLSX.writeFile(workbook, `${baseName}.xlsx`);
}

/**
 * Export LMS BDM & Team Leaders Performance Tracker cards to Excel.
 */
export function exportLmsBdmTrackerToCsv(bdmCards = [], filename = 'LMS_BDM_Performance_Tracker.xlsx') {
  const headers = [
    { key: 'name', label: 'BDM / Leader Name' },
    { key: 'role', label: 'Role' },
    { key: 'leaderName', label: 'Team Leader' },
    { key: 'selfClosedValue', label: 'Self Closed Value (INR)' },
    { key: 'selfFunnelValue', label: 'Self Closer Funnel Value (INR)' },
    { key: 'totalFunnelValue', label: 'Total Funnel Value - All Leads (INR)' },
    { key: 'totalLeads', label: 'Total Leads' },
    { key: 'activeLeads', label: 'Active Leads' },
    { key: 'hotCount', label: 'Hot Leads' },
    { key: 'warmCount', label: 'Warm Leads' },
    { key: 'lostCount', label: 'Lost Leads' },
    { key: 'closedCount', label: 'Closed Won' },
    { key: 'overdueCount', label: 'Overdue Follow-ups' },
    { key: 'maxDaysOverdue', label: 'Max Days Overdue' },
    { key: 'nextMeeting', label: 'Next Meeting' },
    { key: 'lastFollowUp', label: 'Last Follow-up' },
    { key: 'nearestEdc', label: 'Nearest EDC' },
  ];

  const cleanBdmName = (raw) =>
    String(raw || '')
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  const isSelfCloser = (l) => (l.closerStatus || '').toUpperCase().includes('SELF');

  const rows = (bdmCards || []).map((member) => {
    const memberKey = cleanBdmName(member.name);
    const memberLeads = member.leads || [];
    const selfCloserFunnel =
      memberLeads.length > 0
        ? memberLeads
            .filter((l) => {
              const cs = (l.clientStatus || 'warm').toLowerCase();
              const isActiveLead =
                l.leadStatus !== 'CLOSED_WON' &&
                l.leadStatus !== 'CLOSED_LOST' &&
                cs !== 'closed' &&
                cs !== 'lost';
              return isActiveLead && cleanBdmName(l.bdmName1) === memberKey && isSelfCloser(l);
            })
            .reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0)
        : 0;

    const selfClosedVal =
      memberLeads.length > 0
        ? memberLeads
            .filter((l) => {
              const cs = (l.clientStatus || '').toLowerCase();
              const isWonLead = l.leadStatus === 'CLOSED_WON' || cs === 'closed';
              return isWonLead && cleanBdmName(l.bdmName1) === memberKey && isSelfCloser(l);
            })
            .reduce((sum, l) => sum + (parseFloat(l.dealValue) || 0), 0)
        : 0;

    return {
      name: member.name || '',
      role: member.isLeader ? 'Team Leader' : 'BDM Member',
      leaderName: member.leaderName || (member.isLeader ? member.name : 'Management'),
      selfClosedValue: Math.round(selfClosedVal),
      selfFunnelValue: Math.round(selfCloserFunnel),
      totalFunnelValue: Math.round(Number(member.totalFunnel || 0)),
      totalLeads: member.totalLeads || 0,
      activeLeads: member.activeLeads || 0,
      hotCount: member.hotCount || 0,
      warmCount: member.warmCount || 0,
      lostCount: member.lostCount || 0,
      closedCount: member.closedCount || 0,
      overdueCount: member.pendingFollowupsCount || 0,
      maxDaysOverdue: member.maxDaysOverdue || 0,
      nextMeeting: member.nextMeetingLead
        ? `${member.nextMeetingLead.companyName || ''}${member.nextMeetingLead.meetingDate ? ` (${new Date(member.nextMeetingLead.meetingDate).toLocaleDateString('en-IN')})` : ''}`
        : '—',
      lastFollowUp: member.lastFollowUp?.companyName || '—',
      nearestEdc: member.nearestEdcLead?.expectedDateOfCloser
        ? `${member.nearestEdcLead.companyName || ''} (${new Date(member.nearestEdcLead.expectedDateOfCloser).toLocaleDateString('en-IN')})`
        : '—',
    };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    buildAutoFittedSheet(headers, rows, { maxRowHeight: 65 }),
    'BDM Performance Tracker'
  );
  const baseName = filename.replace(/\.(csv|xlsx?)$/i, '');
  XLSX.writeFile(workbook, `${baseName}.xlsx`);
}
