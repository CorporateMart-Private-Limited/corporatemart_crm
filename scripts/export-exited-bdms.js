require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const XLSX = require(path.join(__dirname, '..', 'client', 'node_modules', 'xlsx'));
const prisma = require('../src/lib/prisma');

const TARGET_BDMS = [
  { name: 'Akash Chauhan', filename: 'Akash_Chauhan_Data.xlsx' },
  { name: 'Bhavin Manghani', filename: 'Bhavin_Manghani_Data.xlsx' },
  { name: 'Panchal Kunal', filename: 'Panchal_Kunal_Data.xlsx' },
];

function formatDate(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN');
}

function getLatestFollowUp(followUps) {
  let list = [];
  if (Array.isArray(followUps)) list = followUps;
  else if (typeof followUps === 'string') {
    try {
      list = JSON.parse(followUps);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list) || list.length === 0) return '';
  const sorted = [...list].sort((a, b) => new Date(b.addedAt || b.date || 0) - new Date(a.addedAt || a.date || 0));
  const latest = sorted[0];
  return `${formatDate(latest.date || latest.addedAt)} - ${latest.status || ''} ${latest.notes || latest.remark || ''}`.trim();
}

function leadBelongedTo(lead, bdmName) {
  const lower = bdmName.toLowerCase();
  if ((lead.bdmName1 || '').toLowerCase().includes(lower)) return true;
  if ((lead.bdmName2 || '').toLowerCase().includes(lower)) return true;

  let history = [];
  if (Array.isArray(lead.reassignmentHistory)) history = lead.reassignmentHistory;
  else if (typeof lead.reassignmentHistory === 'string') {
    try {
      history = JSON.parse(lead.reassignmentHistory);
    } catch {
      history = [];
    }
  }
  return Array.isArray(history) && history.some((h) => (h?.from || '').toLowerCase().includes(lower));
}

async function main() {
  const outDir = path.join(__dirname, '..', '..', 'exports');
  fs.mkdirSync(outDir, { recursive: true });

  const allLeads = await prisma.lead.findMany({
    orderBy: { createdAt: 'desc' },
  });

  for (const target of TARGET_BDMS) {
    const matchedLeads = allLeads.filter((l) => leadBelongedTo(l, target.name));

    const leadRows = matchedLeads.map((l, idx) => ({
      'S.No': idx + 1,
      'Company Name': l.companyName || '',
      'Director Name': l.directorName || '',
      'Mobile No': l.mobileNo || '',
      'Email ID': l.emailId || '',
      'Current Owner (BDM 1)': l.bdmName1 || '',
      'Co-BDM (BDM 2)': l.bdmName2 || '',
      'Leader Name': l.leaderName || '',
      'Closer Status': l.closerStatus || '',
      'Sourcing Status': l.sourcingStatus || '',
      'Meeting Status': l.meetingStatus || '',
      'Meeting Date': formatDate(l.meetingDate),
      'Client Status': l.clientStatus || '',
      'Lead Stage': l.leadStatus || '',
      'Deal Value (INR)': Number(l.dealValue || 0),
      'Expected Closer Date': formatDate(l.expectedDateOfCloser),
      'Next Follow-Up Date': formatDate(l.nextFollowUpDate),
      'Latest Follow-Up': getLatestFollowUp(l.followUps),
      'Remarks': l.remarks || '',
      'Created At': formatDate(l.createdAt),
    }));

    const isWon = (l) => l.leadStatus === 'CLOSED_WON' || (l.clientStatus || '').toLowerCase() === 'closed';
    const isLost = (l) => l.leadStatus === 'CLOSED_LOST' || (l.clientStatus || '').toLowerCase() === 'lost';
    const isActive = (l) => !isWon(l) && !isLost(l);

    const activeLeads = matchedLeads.filter(isActive);
    const activeFunnel = activeLeads.reduce((s, l) => s + (Number(l.dealValue || 0) || 0), 0);
    const closedWonVal = matchedLeads.filter(isWon).reduce((s, l) => s + (Number(l.dealValue || 0) || 0), 0);

    const summaryRows = [
      { Metric: 'BDM Name', Value: target.name },
      { Metric: 'Total Leads', Value: matchedLeads.length },
      { Metric: 'Active Leads', Value: activeLeads.length },
      { Metric: 'Hot Leads', Value: activeLeads.filter((l) => (l.clientStatus || '').toLowerCase() === 'hot').length },
      { Metric: 'Warm Leads', Value: activeLeads.filter((l) => (l.clientStatus || 'warm').toLowerCase() === 'warm').length },
      { Metric: 'Lost Leads', Value: matchedLeads.filter(isLost).length },
      { Metric: 'Closed Won Leads', Value: matchedLeads.filter(isWon).length },
      { Metric: 'Active Funnel Value (INR)', Value: Math.round(activeFunnel) },
      { Metric: 'Closed Won Value (INR)', Value: Math.round(closedWonVal) },
    ];

    function autoFitSheet(sheet, rows) {
      if (!rows || rows.length === 0) return sheet;
      const keys = Object.keys(rows[0]);
      const colWidths = keys.map((k) => {
        let maxLen = k.length;
        for (const r of rows) {
          const lines = String(r[k] ?? '').split(/\r?\n/);
          for (const line of lines) {
            if (line.length > maxLen) maxLen = line.length;
          }
        }
        return { wch: Math.min(Math.max(maxLen + 4, 12), 55) };
      });
      sheet['!cols'] = colWidths;

      const rowHeights = [{ hpt: 26 }];
      for (const r of rows) {
        let maxLines = 1;
        keys.forEach((k, idx) => {
          const text = String(r[k] ?? '');
          const wch = colWidths[idx]?.wch || 16;
          const lines = text.split(/\r?\n/);
          let wrapped = 0;
          for (const line of lines) {
            wrapped += Math.max(1, Math.ceil(line.length / Math.max(wch - 2, 1)));
          }
          if (wrapped > maxLines) maxLines = wrapped;
        });
        rowHeights.push({ hpt: Math.min(Math.max(20, maxLines * 16 + 6), 120) });
      }
      sheet['!rows'] = rowHeights;
      sheet['!views'] = [{ state: 'frozen', ySplit: 1 }];
      return sheet;
    }

    const wb = XLSX.utils.book_new();
    const finalLeadRows = leadRows.length > 0 ? leadRows : [{ Info: 'No leads found' }];
    const leadsSheet = autoFitSheet(XLSX.utils.json_to_sheet(finalLeadRows), finalLeadRows);
    const summarySheet = autoFitSheet(XLSX.utils.json_to_sheet(summaryRows), summaryRows);
    XLSX.utils.book_append_sheet(wb, leadsSheet, 'Leads');
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

    const outPath = path.join(outDir, target.filename);
    XLSX.writeFile(wb, outPath);
    console.log(`${target.name}: ${matchedLeads.length} leads -> ${outPath}`);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
