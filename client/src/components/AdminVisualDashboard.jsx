import React, { useState } from 'react';
import {
  TrendingUp,
  CreditCard,
  Scale,
  Cog,
  Send,
  Building2,
  Briefcase,
  UserPlus,
  CheckCircle2,
  Clock,
  IndianRupee,
  ArrowRight,
  Trophy,
  AlertCircle,
  ClipboardList,
  Trash2,
  Search,
} from 'lucide-react';

function fmtInr(n) {
  return `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
}

function fmtShort(v) {
  const n = Math.abs(Number(v || 0));
  if (n >= 10000000) return `${(n / 10000000).toFixed(1)}Cr`;
  if (n >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return `${Math.round(n)}`;
}

function RadialGauge({ percent = 0, topText = '', subText = '', statusLabel = '', statusColor = '#10b981' }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 46;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <div className="relative w-36 h-36">
        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="#e2e8f0" strokeWidth="13" />
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke={statusColor}
            strokeWidth="13"
            strokeDasharray={`${dash} ${c - dash}`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-extrabold text-slate-900 font-mono leading-none">{percent}%</span>
          <span className="text-[10px] font-semibold text-slate-500 mt-1">Collected</span>
        </div>
      </div>
      {topText && (
        <div className="text-sm font-bold text-slate-800 font-mono mt-2 tabular-nums text-center">
          {topText}
        </div>
      )}
      {subText && <div className="text-xs text-slate-500 mt-0.5 text-center">{subText}</div>}
      {statusLabel && (
        <span
          className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border"
          style={{
            backgroundColor: `${statusColor}15`,
            color: statusColor,
            borderColor: `${statusColor}40`,
          }}
        >
          <CheckCircle2 className="w-3 h-3" /> {statusLabel}
        </span>
      )}
    </div>
  );
}

function WeeklyCollectionChart({ allDeals = [], weeklyLeadCounts = [], selectedMonth = '' }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  // Compute real calendar weeks (Sun–Sat) of the selected IST month from verified non-Pre-CRM payments
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(Date.now() + istOffsetMs).toISOString();
  const currentMonth = selectedMonth && selectedMonth !== 'ALL' ? selectedMonth : nowIst.slice(0, 7);
  const [curY, curM] = currentMonth.split('-').map(Number);
  const firstDow = new Date(Date.UTC(curY, curM - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(curY, curM, 0)).getUTCDate();
  const totalWeeks = Math.ceil((firstDow + daysInMonth) / 7);

  const toIstDate = (d) => (d ? new Date(new Date(d).getTime() + istOffsetMs).toISOString().slice(0, 10) : '');
  const toWeekIdx = (d) => {
    const s = toIstDate(d);
    if (!s || s.slice(0, 7) !== currentMonth) return -1;
    const day = Number(s.slice(8, 10)) || 1;
    return Math.min(totalWeeks - 1, Math.floor((firstDow + day - 1) / 7));
  };

  const weeks = Array.from({ length: totalWeeks }, (_, i) => ({
    label: `Week ${i + 1}`,
    collected: 0,
    payments: 0,
    deals: 0,
    leads: Number(weeklyLeadCounts?.[i] || 0),
  }));

  allDeals.forEach((d) => {
    const dIdx = toWeekIdx(d.createdAt);
    if (dIdx >= 0) weeks[dIdx].deals += 1;

    if (Array.isArray(d.payments) && d.payments.length > 0) {
      d.payments
        .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
        .forEach((p) => {
          const pIdx = toWeekIdx(p.paymentDate || p.createdAt || d.createdAt);
          if (pIdx >= 0) {
            weeks[pIdx].collected += Number(p.amount || 0);
            weeks[pIdx].payments += 1;
          }
        });
    } else if (d.isAccountsVerified && dIdx >= 0) {
      weeks[dIdx].collected += Number(d.amountReceived || 0);
      weeks[dIdx].payments += 1;
    }
  });

  const maxCol = Math.max(1000, ...weeks.map((w) => w.collected));
  const maxDeals = Math.max(4, ...weeks.map((w) => w.deals));
  const maxLeads = Math.max(4, ...weeks.map((w) => w.leads));
  const xPositions = weeks.map((_, i) => Math.round(54 + (i * (274 - 54)) / Math.max(1, weeks.length - 1)));
  const colHitW = Math.min(56, Math.floor(220 / weeks.length));
  const chartBottom = 114;
  const chartTop = 26;
  const chartH = chartBottom - chartTop;
  const dealPts = weeks.map((w, i) => `${xPositions[i]},${chartBottom - (w.deals / maxDeals) * chartH}`).join(' ');
  const leadPts = weeks.map((w, i) => `${xPositions[i]},${chartBottom - (w.leads / maxLeads) * chartH}`).join(' ');
  const hasLeadsData = weeks.some((w) => w.leads > 0);
  const hoveredWeek = hoveredIdx !== null ? weeks[hoveredIdx] : null;
  const totalMonthCollected = weeks.reduce((s, w) => s + w.collected, 0);

  return (
    <div className="space-y-2 relative">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-500 font-medium">
          {selectedMonth && selectedMonth !== 'ALL' ? `${currentMonth}: ` : 'This Month: '}
          <strong className="font-mono text-slate-900">{fmtInr(totalMonthCollected)}</strong>
        </span>
        <div className="flex items-center gap-3 font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: '#2563eb' }} />
            Collected (₹)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: '#10b981' }} />
            Deals
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: '#8b5cf6' }} />
            Leads
          </span>
        </div>
      </div>

      {hoveredWeek && (
        <div
          className="absolute z-20 top-7 pointer-events-none bg-slate-900 text-white rounded-xl px-3 py-2 shadow-lg border border-slate-700 text-[11px] min-w-[160px]"
          style={{
            left: hoveredIdx < weeks.length / 2 ? `${Math.min(55, hoveredIdx * 20 + 14)}%` : undefined,
            right: hoveredIdx >= weeks.length / 2 ? `${Math.max(2, (weeks.length - 1 - hoveredIdx) * 18 + 4)}%` : undefined,
          }}
        >
          <div className="font-bold text-slate-100 border-b border-slate-700 pb-1 mb-1">{hoveredWeek.label}</div>
          <div className="space-y-0.5 font-mono">
            <div className="flex justify-between gap-3">
              <span className="font-sans text-slate-300">Collected</span>
              <span className="font-bold text-white">{fmtInr(hoveredWeek.collected)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="font-sans text-slate-300">Tranches</span>
              <span className="font-bold text-blue-300">{hoveredWeek.payments}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="font-sans text-slate-300">New Deals</span>
              <span className="font-bold text-emerald-300">{hoveredWeek.deals}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="font-sans text-slate-300">New Leads</span>
              <span className="font-bold text-violet-300">{hoveredWeek.leads}</span>
            </div>
          </div>
        </div>
      )}

      <svg
        viewBox="0 0 310 138"
        className="w-full h-48 select-none"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {[0, 0.5, 1].map((t) => {
          const y = chartBottom - t * chartH;
          return (
            <g key={t}>
              <line x1="36" y1={y} x2="298" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" strokeWidth="1" />
              <text x="32" y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono">
                {t === 0 ? '0' : `₹${fmtShort(Math.round(maxCol * t))}`}
              </text>
            </g>
          );
        })}

        {hoveredIdx !== null && (
          <rect x={xPositions[hoveredIdx] - colHitW / 2} y={chartTop - 16} width={colHitW} height={chartBottom - chartTop + 18} rx="8" fill="#eff6ff" />
        )}

        {weeks.map((w, i) => {
          const h = w.collected > 0 ? Math.max(6, (w.collected / maxCol) * chartH) : 2;
          const y = chartBottom - h;
          const isHov = hoveredIdx === i;
          return (
            <g key={w.label}>
              <rect
                x={xPositions[i] - 16}
                y={y}
                width="32"
                height={h}
                rx="6"
                fill={isHov ? '#1d4ed8' : '#3b82f6'}
              />
              <text
                x={xPositions[i]}
                y={Math.max(12, y - 5)}
                textAnchor="middle"
                fontSize="8.5"
                fill={isHov ? '#1d4ed8' : '#475569'}
                fontWeight="700"
                className="font-mono"
              >
                {w.collected > 0 ? `₹${fmtShort(w.collected)}` : '₹0'}
              </text>
              <text
                x={xPositions[i]}
                y="130"
                textAnchor="middle"
                fontSize="10"
                fill={isHov ? '#0f172a' : '#64748b'}
                fontWeight={isHov ? '700' : '600'}
              >
                {w.label}
              </text>
            </g>
          );
        })}

        <polyline fill="none" stroke="#10b981" strokeWidth="2" points={dealPts} />
        {weeks.map((w, i) => (
          <circle
            key={`pt-${w.label}`}
            cx={xPositions[i]}
            cy={chartBottom - (w.deals / maxDeals) * chartH}
            r={hoveredIdx === i ? '4.5' : '3.5'}
            fill="#ffffff"
            stroke="#10b981"
            strokeWidth="2"
          />
        ))}

        {hasLeadsData && (
          <>
            <polyline fill="none" stroke="#8b5cf6" strokeWidth="2" strokeDasharray="4 2" points={leadPts} />
            {weeks.map((w, i) => (
              <circle
                key={`lead-pt-${w.label}`}
                cx={xPositions[i]}
                cy={chartBottom - (w.leads / maxLeads) * chartH}
                r={hoveredIdx === i ? '4.5' : '3.5'}
                fill="#ffffff"
                stroke="#8b5cf6"
                strokeWidth="2"
              />
            ))}
          </>
        )}

        {weeks.map((w, i) => (
          <rect
            key={`hit-${w.label}`}
            x={xPositions[i] - colHitW / 2}
            y="0"
            width={colHitW}
            height="138"
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => setHoveredIdx(i)}
          />
        ))}
      </svg>
    </div>
  );
}

function LmsDonutChart({ analytics, selectedMonth = '' }) {
  const [hoveredLabel, setHoveredLabel] = useState(null);
  const bdmList = Array.isArray(analytics?.allBdmPerformance) ? analytics.allBdmPerformance : [];
  const sumBdm = (key) => bdmList.reduce((s, m) => s + Number(m[key] || 0), 0);

  const hot = analytics?.byClientStatus !== undefined
    ? Number(analytics?.byClientStatus?.Hot || 0)
    : sumBdm('hotCount');
  const warm = analytics?.byClientStatus !== undefined
    ? Number(analytics?.byClientStatus?.Warm || 0)
    : sumBdm('warmCount');
  const lost =
    analytics?.monthLostCount !== undefined
      ? Number(analytics.monthLostCount || 0)
      : Number(analytics?.byClientStatus?.Lost || 0) ||
        Number(analytics?.byStage?.CLOSED_LOST || 0) ||
        sumBdm('lostCount');
  const won =
    analytics?.monthWonCount !== undefined
      ? Number(analytics.monthWonCount || 0)
      : Number(analytics?.byStage?.CLOSED_WON || 0) ||
        Number(analytics?.byClientStatus?.Closed || 0) ||
        sumBdm('closedCount');
  const pendingFu =
    selectedMonth && selectedMonth !== 'ALL' && analytics?.activePendingFollowupsCount !== undefined
      ? Number(analytics.activePendingFollowupsCount || 0)
      : Number(analytics?.pendingFollowupsCount ?? analytics?.activePendingFollowupsCount ?? 0) ||
        sumBdm('pendingFollowupsCount');
  const totalLeads =
    hot + warm + lost + won ||
    Number(analytics?.totalLeads ?? analytics?.thisMonthCount ?? 0);

  const segments = [
    { label: 'Hot', count: hot, color: '#10b981', funnelValue: Number(analytics?.hotFunnelValue || 0) },
    { label: 'Warm', count: warm, color: '#f59e0b', funnelValue: Number(analytics?.warmFunnelValue || 0) },
    { label: 'Pending F/U', count: pendingFu, color: '#ef4444', funnelValue: Number(analytics?.pendingFollowupsFunnelValue || 0) },
    { label: 'Lost', count: lost, color: '#8b5cf6', funnelValue: Number(analytics?.lostFunnelValue || 0) },
    { label: 'Won', count: won, color: '#3b82f6', funnelValue: Number(analytics?.convertedFunnelValue || 0) },
  ];
  const chartTotal = segments.reduce((s, x) => s + x.count, 0);
  const r = 46;
  const c = 2 * Math.PI * r;
  let offset = 0;

  const activeSeg = hoveredLabel ? segments.find((s) => s.label === hoveredLabel) : null;
  const activePct = activeSeg && chartTotal > 0 ? Math.round((activeSeg.count / chartTotal) * 100) : 0;
  const displayFunnelLabel = activeSeg ? `${activeSeg.label} Funnel Value` : 'Total Funnel Value';
  const displayFunnelValue = activeSeg ? activeSeg.funnelValue : Number(analytics?.activeFunnelValue || 0);
  const displayFunnelColor = activeSeg ? activeSeg.color : '#0f172a';

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row items-center gap-5 py-1">
        <div className="relative w-36 h-36 shrink-0">
          <svg
            viewBox="0 0 120 120"
            className="w-full h-full -rotate-90 overflow-visible"
            onMouseLeave={() => setHoveredLabel(null)}
          >
            <circle cx="60" cy="60" r={r} fill="none" stroke="#f1f5f9" strokeWidth="14" />
            {chartTotal > 0 &&
              segments.map((seg) => {
                const dash = (seg.count / chartTotal) * c;
                const cur = offset;
                offset += dash;
                if (seg.count <= 0) return null;
                const isHov = hoveredLabel === seg.label;
                return (
                  <circle
                    key={seg.label}
                    cx="60"
                    cy="60"
                    r={r}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHov ? '18' : '14'}
                    strokeDasharray={`${dash} ${c - dash}`}
                    strokeDashoffset={-cur}
                    strokeLinecap="butt"
                    opacity={hoveredLabel && !isHov ? 0.35 : 1}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setHoveredLabel(seg.label)}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
            {activeSeg ? (
              <>
                <span className="text-2xl font-extrabold font-mono leading-none" style={{ color: activeSeg.color }}>
                  {activeSeg.count}
                </span>
                <span className="text-[11px] font-bold text-slate-800 mt-1">{activeSeg.label}</span>
                <span className="text-[10px] font-semibold text-slate-400 font-mono">{activePct}%</span>
              </>
            ) : (
              <>
                <span className="text-2xl font-extrabold text-slate-900 font-mono leading-none">{totalLeads}</span>
                <span className="text-[11px] font-semibold text-slate-500 mt-1">
                  {selectedMonth === 'ALL' ? 'All Time' : selectedMonth || 'This Month'}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex-1 w-full space-y-1.5 text-sm min-w-0">
          {segments.map((seg) => {
            const pct = chartTotal > 0 ? Math.round((seg.count / chartTotal) * 100) : 0;
            const isHov = hoveredLabel === seg.label;
            return (
              <div
                key={seg.label}
                onMouseEnter={() => setHoveredLabel(seg.label)}
                onMouseLeave={() => setHoveredLabel(null)}
                className={`flex items-center justify-between gap-3 px-2 py-1 rounded-lg transition cursor-pointer ${
                  isHov ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-3 h-3 rounded-full shrink-0 inline-block" style={{ backgroundColor: seg.color }} />
                  <span className={`truncate ${isHov ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>{seg.label}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                  <span className="text-slate-400 text-xs">{pct}%</span>
                  <span className="font-bold w-8 text-right text-slate-900">{seg.count}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Single dynamic Funnel Value label strip (Total when idle, hovered segment on hover) */}
      <div
        className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors"
        style={{
          backgroundColor: activeSeg ? `${activeSeg.color}12` : '#f8fafc',
          borderColor: activeSeg ? `${activeSeg.color}40` : '#e2e8f0',
        }}
      >
        <span
          className="text-xs font-bold flex items-center gap-2"
          style={{ color: activeSeg ? activeSeg.color : '#475569' }}
        >
          <span
            className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
            style={{ backgroundColor: activeSeg ? activeSeg.color : '#0f172a' }}
          />
          {displayFunnelLabel}
        </span>
        <span
          className="text-sm font-extrabold font-mono tabular-nums"
          style={{ color: displayFunnelColor }}
        >
          {fmtInr(displayFunnelValue)}
        </span>
      </div>
    </div>
  );
}

export default function AdminVisualDashboard({
  summary = {},
  allDeals = [],
  chartDeals = null,
  selectedMonth = '',
  selectedBranch = 'ALL',
  bdmPerformance = [],
  accountsPerformance = [],
  legalPerformance = [],
  opsPerformance = [],
  unassignedOpsServices = [],
  rmPerformance = [],
  clients = [],
  lmsCount = 0,
  lmsAnalytics = null,
  deletedCounts = { total: 0, deals: 0, leads: 0 },
  onNavigateTab,
  onOpenDossier,
}) {
  const [hoveredStage, setHoveredStage] = useState(null);
  const [leaderboardSearch, setLeaderboardSearch] = useState('');
  const [leaderboardLeader, setLeaderboardLeader] = useState('ALL');
  const [selfLmsSearch, setSelfLmsSearch] = useState('');
  const [selfLmsLeader, setSelfLmsLeader] = useState('ALL');
  const [sharedLmsSearch, setSharedLmsSearch] = useState('');
  const [sharedLmsLeader, setSharedLmsLeader] = useState('ALL');

  const normLdr = (s) => String(s || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
  const leaderOptions = Array.from(
    new Set([
      ...(bdmPerformance || []).map((b) => String(b.leaderName || '').trim()).filter(Boolean),
      ...((lmsAnalytics?.allBdmPerformance || []).filter((m) => m.isLeader).map((m) => String(m.name || '').trim()).filter(Boolean)),
    ])
  ).sort((a, b) => a.localeCompare(b));
  const matchesLeader = (itemName, itemLeader, selectedLeader) => {
    if (!selectedLeader || selectedLeader === 'ALL') return true;
    const target = normLdr(selectedLeader);
    return normLdr(itemName) === target || normLdr(itemLeader) === target;
  };

  const totalRevenue = Number(summary.totalRevenue || 0);
  const totalCollected = Number(summary.totalCollected || 0);
  const totalPending = Number(summary.totalPending || Math.max(0, totalRevenue - totalCollected));
  const collectionRate = totalRevenue > 0 ? Math.round((totalCollected / totalRevenue) * 100) : 0;

  // Stage counts across all deals
  const stageCounts = {
    accounts: allDeals.filter((d) => ['STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage)).length,
    legal: allDeals.filter((d) => ['STAGE_05_LEGAL_VERIFICATION', 'STAGE_05_LEGAL_REJECTED'].includes(d.stage)).length,
    ops: allDeals.filter((d) => ['STAGE_06_OPERATIONS_PROCESSING', 'STAGE_07_SERVICE_COMPLETED'].includes(d.stage)).length,
    rm: allDeals.filter((d) => ['STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER'].includes(d.stage)).length,
    closed: allDeals.filter((d) => d.stage === 'CLOSED').length,
    returned: allDeals.filter((d) => d.stage?.includes('REJECTED')).length,
  };

  const stageBars = [
    { id: 'accounts', label: 'Accounts', count: stageCounts.accounts, color: '#f59e0b', tab: 'accounts' },
    { id: 'legal', label: 'Legal', count: stageCounts.legal, color: '#6366f1', tab: 'legal' },
    { id: 'ops', label: 'Ops', count: stageCounts.ops, color: '#3b82f6', tab: 'operations' },
    { id: 'rm', label: 'RM', count: stageCounts.rm, color: '#0ea5e9', tab: 'rm' },
    { id: 'closed', label: 'Closed', count: stageCounts.closed, color: '#10b981', tab: 'deals' },
    { id: 'returned', label: 'Discrepancy', count: stageCounts.returned, color: '#ef4444', tab: 'deals' },
  ];
  const maxStageVal = Math.max(1, ...stageBars.map((s) => s.count));

  // Filter BDMs by selected branch ('ALL' = Both Branches, 'Ahmedabad', 'Chennai')
  const branchBdms =
    !selectedBranch || selectedBranch === 'ALL'
      ? bdmPerformance
      : bdmPerformance.filter(
          (b) => String(b.branch || 'Ahmedabad').trim().toLowerCase() === selectedBranch.toLowerCase()
        );
  const branchLabel =
    !selectedBranch || selectedBranch === 'ALL' ? 'Both Branches' : `${selectedBranch} Branch`;
  const totalBranchTarget = branchBdms.reduce((s, b) => s + Number(b.salesTarget || 0), 0);
  const totalBranchAchievement = branchBdms.reduce((s, b) => s + Number(b.totalCollected || 0), 0);
  const branchAchievementPercent =
    totalBranchTarget > 0 ? Math.round((totalBranchAchievement / totalBranchTarget) * 100) : 0;

  // All BDMs in selected branch sorted by collected amount
  const topBdms = [...branchBdms]
    .sort((a, b) => Number(b.totalCollected || 0) - Number(a.totalCollected || 0));

  // Ops aggregates
  const opsTotals = opsPerformance.reduce(
    (acc, op) => {
      acc.completed += Number(op.completedServices || 0);
      acc.inProgress += Number(op.inProgressServices || 0);
      acc.pending += Number(op.pendingServices || 0);
      acc.hold += Number(op.holdServices || 0);
      acc.total += Number(op.totalServices || 0);
      return acc;
    },
    { completed: 0, inProgress: 0, pending: 0, hold: 0, total: 0 }
  );
  const opsCountable = Math.max(0, opsTotals.total - opsTotals.hold);
  const opsCompletionRate = opsCountable > 0 ? Math.round((opsTotals.completed / opsCountable) * 100) : 0;

  // Accounts & Legal stats
  const totalAccountsVerified = accountsPerformance.reduce((s, a) => s + Number(a.dealsVerifiedCount || a.verifiedDealsCount || a.verifiedCount || 0), 0);
  const legalForwardedDeals = allDeals.filter((d) =>
    ['STAGE_06_OPERATIONS_PROCESSING', 'STAGE_07_SERVICE_COMPLETED', 'STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER', 'CLOSED'].includes(d.stage)
  );
  const legalWithAgreement = legalForwardedDeals.filter((d) =>
    Boolean(d.legalAgreementUrl) ||
    (d.documents || []).some((doc) => {
      const dt = String(doc.documentType || '').toUpperCase();
      const titleLower = String(doc.title || '').toLowerCase();
      return (
        dt === 'LEGAL_AGREEMENT' ||
        dt === 'SERVICE_AGREEMENT' ||
        titleLower.includes('signed document') ||
        titleLower.includes('signed agreement') ||
        titleLower.includes('legal service agreement')
      );
    })
  ).length;
  const legalWithoutAgreement = Math.max(0, legalForwardedDeals.length - legalWithAgreement);
  const legalAgreePct = legalForwardedDeals.length > 0 ? Math.round((legalWithAgreement / legalForwardedDeals.length) * 100) : 0;

  const repeatCustomerStats = (() => {
    const sourceDeals = Array.isArray(chartDeals) && chartDeals.length > 0 ? chartDeals : allDeals;
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const toIstMonth = (dt) => (dt ? new Date(new Date(dt).getTime() + istOffsetMs).toISOString().slice(0, 7) : '');
    const isAll = !selectedMonth || selectedMonth === 'ALL';

    const sorted = [...sourceDeals].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
    const firstDealByClient = new Map();
    const totalDealsByClient = new Map();
    sorted.forEach((d) => {
      const cKey =
        d.client?.id ||
        d.clientId ||
        String(d.client?.companyName || '').trim().toLowerCase() ||
        null;
      if (!cKey) return;
      if (!firstDealByClient.has(cKey)) firstDealByClient.set(cKey, d.id);
      totalDealsByClient.set(cKey, (totalDealsByClient.get(cKey) || 0) + 1);
    });

    const repeatMap = new Map();
    let repeatDealsCount = 0;
    let repeatDealValue = 0;
    let repeatCollected = 0;

    sorted.forEach((d) => {
      const cKey =
        d.client?.id ||
        d.clientId ||
        String(d.client?.companyName || '').trim().toLowerCase() ||
        null;
      if (!cKey) return;
      if (firstDealByClient.get(cKey) === d.id) return;

      const dealMonth = toIstMonth(d.createdAt);
      const inSelectedMonth = isAll || dealMonth === selectedMonth;

      let dealVerifiedInPeriod = 0;
      if (Array.isArray(d.payments) && d.payments.length > 0) {
        d.payments
          .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
          .forEach((p) => {
            const pDate = p.paymentDate || p.verifiedAt || p.createdAt || d.createdAt;
            if (isAll || toIstMonth(pDate) === selectedMonth) {
              dealVerifiedInPeriod += Number(p.amount || 0);
            }
          });
      } else if (d.isAccountsVerified && inSelectedMonth) {
        dealVerifiedInPeriod = Number(d.amountReceived || 0);
      }

      if (!inSelectedMonth && dealVerifiedInPeriod <= 0) return;

      if (!repeatMap.has(cKey)) {
        repeatMap.set(cKey, {
          clientKey: cKey,
          companyName: d.client?.companyName || 'Unknown Client',
          clientName: d.client?.clientName || '',
          phone: d.client?.phone || '',
          email: d.client?.email || '',
          totalDealsAllTime: totalDealsByClient.get(cKey) || 1,
          repeatDealsCount: 0,
          repeatDealValue: 0,
          repeatCollected: 0,
          deals: [],
        });
      }
      const entry = repeatMap.get(cKey);
      if (inSelectedMonth) {
        entry.repeatDealsCount += 1;
        entry.repeatDealValue += Number(d.totalAmount || 0);
        repeatDealsCount += 1;
        repeatDealValue += Number(d.totalAmount || 0);
      }
      entry.repeatCollected += dealVerifiedInPeriod;
      repeatCollected += dealVerifiedInPeriod;
      entry.deals.push({
        id: d.id,
        dealCode: d.dealCode,
        totalAmount: Number(d.totalAmount || 0),
        collectedInPeriod: Math.round(dealVerifiedInPeriod),
        bdmName: d.bdm?.fullName || 'N/A',
        createdAt: d.createdAt,
        isPriorMonthBalance: !inSelectedMonth,
        services: (d.services || []).map((s) => s.serviceName).filter(Boolean).join(', '),
      });
    });

    const clientsList = Array.from(repeatMap.values())
      .map((c) => ({
        ...c,
        repeatDealValue: Math.round(c.repeatDealValue),
        repeatCollected: Math.round(c.repeatCollected),
      }))
      .sort((a, b) => b.repeatCollected - a.repeatCollected || b.repeatDealValue - a.repeatDealValue);

    const sharePercent =
      totalRevenue > 0 ? Math.min(100, Math.round((repeatDealValue / totalRevenue) * 100)) : 0;

    return {
      repeatClientsCount: clientsList.length,
      repeatDealsCount,
      repeatDealValue: Math.round(repeatDealValue),
      repeatCollected: Math.round(repeatCollected),
      sharePercent,
      clients: clientsList,
    };
  })();

  const recentDeals = (() => {
    if (!selectedMonth || selectedMonth === 'ALL') {
      return allDeals.slice(0, 6);
    }
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const toIstMonth = (dt) => (dt ? new Date(new Date(dt).getTime() + istOffsetMs).toISOString().slice(0, 7) : '');
    const sourceDeals = Array.isArray(chartDeals) && chartDeals.length > 0 ? chartDeals : allDeals;
    const items = [];
    sourceDeals.forEach((d) => {
      const createdInMonth = toIstMonth(d.createdAt) === selectedMonth;
      let collectedInMonth = 0;
      let latestPayTs = 0;
      if (Array.isArray(d.payments)) {
        d.payments
          .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
          .forEach((p) => {
            const pDate = p.paymentDate || p.verifiedAt || p.createdAt || d.createdAt;
            if (toIstMonth(pDate) === selectedMonth) {
              collectedInMonth += Number(p.amount || 0);
              const ts = pDate ? new Date(pDate).getTime() : 0;
              if (ts > latestPayTs) latestPayTs = ts;
            }
          });
      }
      if (createdInMonth) {
        items.push({
          ...d,
          _displayAmount: Number(d.totalAmount || 0),
          _isBalanceCollection: false,
          _sortTs: new Date(d.createdAt).getTime(),
        });
      } else if (collectedInMonth > 0) {
        items.push({
          ...d,
          _displayAmount: Math.round(collectedInMonth),
          _isBalanceCollection: true,
          _sortTs: latestPayTs,
        });
      }
    });
    return items.sort((a, b) => (b._sortTs || 0) - (a._sortTs || 0)).slice(0, 6);
  })();

  return (
    <div className="space-y-5">
      {/* Row 1: 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => onNavigateTab?.('bdm')}
          className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition space-y-2.5"
          style={{ background: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 70%)', borderColor: '#bfdbfe' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#2563eb' }}>
              <Briefcase className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#1d4ed8' }}>Total Branch Target</div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums truncate">{fmtInr(totalBranchTarget)}</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: '#1d4ed8' }}>
            <span><strong>{branchLabel}</strong></span>
            <span><strong>{branchBdms.length}</strong> BDMs</span>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab?.('bdm')}
          className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition space-y-2.5"
          style={{ background: 'linear-gradient(135deg, #ecfdf5 0%, #ffffff 70%)', borderColor: '#a7f3d0' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#059669' }}>
              <IndianRupee className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#047857' }}>Total Branch Achievement</div>
              <div className="text-2xl font-extrabold font-mono tabular-nums truncate" style={{ color: '#064e3b' }}>{fmtInr(totalBranchAchievement)}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: '#d1fae5' }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, branchAchievementPercent)}%`, backgroundColor: '#059669' }} />
            </div>
            <span className="text-xs font-bold font-mono" style={{ color: '#047857' }}>{branchAchievementPercent}%</span>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab?.('deals')}
          className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition space-y-2.5"
          style={{ background: 'linear-gradient(135deg, #fffbeb 0%, #ffffff 70%)', borderColor: '#fde68a' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#f59e0b' }}>
              <Clock className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#b45309' }}>Pending Balance</div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums truncate">{fmtInr(totalPending)}</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: '#92400e' }}>
            <span>Uncollected: <strong>{Math.max(0, 100 - collectionRate)}%</strong></span>
            <span>Discrepancy: <strong>{stageCounts.returned}</strong></span>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab?.('lms')}
          className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition space-y-2.5"
          style={{ background: 'linear-gradient(135deg, #f5f3ff 0%, #ffffff 70%)', borderColor: '#ddd6fe' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#7c3aed' }}>
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#6d28d9' }}>LMS Leads & Clients</div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums">{lmsCount}</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: '#6d28d9' }}>
            <span>Clients: <strong>{clients.length}</strong></span>
            <span>BDMs: <strong>{bdmPerformance.length}</strong></span>
          </div>
        </div>
      </div>

      {/* Row 2: Week-wise Collection Graph & LMS Lead Funnel Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Week-wise Collection Trend</h3>
              <p className="text-xs text-slate-500">Verified collections (excl. Pre-CRM prior) • Hover for details</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('accounts')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
            >
              Accounts <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <WeeklyCollectionChart allDeals={chartDeals || allDeals} weeklyLeadCounts={lmsAnalytics?.weeklyLeadCounts} selectedMonth={selectedMonth} />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">LMS Lead Status Overview</h3>
              <p className="text-xs text-slate-500">Hot, Warm, Pending F/U, Lost & Won • Hover slice for details</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('lms')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
            >
              Open LMS <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <LmsDonutChart analytics={lmsAnalytics} selectedMonth={selectedMonth} />
        </div>
      </div>

      {/* Row 2b: Pipeline Stage Bar Chart & Collection Radial Gauge */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Deals Pipeline Breakdown</h3>
              <p className="text-xs text-slate-500">Click any bar to jump to that department</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('deals')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
            >
              View Deals <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-end justify-between gap-3 h-48 pt-6 px-2">
            {stageBars.map((bar) => {
              const pct = Math.max(bar.count > 0 ? 12 : 4, Math.round((bar.count / maxStageVal) * 100));
              const isHov = hoveredStage === bar.id;
              return (
                <div
                  key={bar.id}
                  onMouseEnter={() => setHoveredStage(bar.id)}
                  onMouseLeave={() => setHoveredStage(null)}
                  onClick={() => onNavigateTab?.(bar.tab)}
                  className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer"
                >
                  <span className="text-xs font-extrabold text-slate-800 font-mono">{bar.count}</span>
                  <div className="w-full max-w-[44px] bg-slate-100 rounded-t-xl flex items-end overflow-hidden h-full">
                    <div
                      className="w-full rounded-t-xl transition-all duration-300"
                      style={{
                        height: `${pct}%`,
                        backgroundColor: bar.color,
                        opacity: hoveredStage && !isHov ? 0.45 : 1,
                      }}
                    />
                  </div>
                  <span className={`text-[11px] ${isHov ? 'font-bold text-slate-900' : 'font-semibold text-slate-500'}`}>
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            <h3 className="text-base font-bold text-slate-900">Overall Collection Rate</h3>
          </div>
          <RadialGauge
            percent={collectionRate}
            topText={`${fmtInr(totalCollected)} / ${fmtInr(totalRevenue)}`}
            subText={`Pending: ${fmtInr(totalPending)}`}
            statusLabel={collectionRate >= 80 ? 'Strong Collection' : collectionRate >= 50 ? 'On Track' : 'Needs Follow-up'}
            statusColor={collectionRate >= 80 ? '#059669' : collectionRate >= 50 ? '#3b82f6' : '#f59e0b'}
          />
        </div>
      </div>

      {/* Row 3: BDM Team Leaderboard (Search + Leader Filter) */}
      <div className="grid grid-cols-1 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3.5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <h3 className="text-base font-bold text-slate-900">BDM Performance Leaderboard</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1 sm:flex-none">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={leaderboardSearch}
                  onChange={(e) => setLeaderboardSearch(e.target.value)}
                  placeholder="Search BDM..."
                  className="w-full h-8 pl-8 pr-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <select
                value={leaderboardLeader}
                onChange={(e) => setLeaderboardLeader(e.target.value)}
                className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:bg-white focus:border-blue-500 focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Leaders</option>
                {leaderOptions.map((ldr) => (
                  <option key={ldr} value={ldr}>{ldr}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onNavigateTab?.('bdm')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer shrink-0 ml-1"
              >
                BDM Team <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {(() => {
            const lbQ = leaderboardSearch.trim().toLowerCase();
            const filteredTopBdms = topBdms.filter((b) => {
              if (!matchesLeader(b.fullName, b.leaderName, leaderboardLeader)) return false;
              if (lbQ && !String(b.fullName || '').toLowerCase().includes(lbQ)) return false;
              return true;
            });
            if (filteredTopBdms.length === 0) {
              return <p className="text-xs text-slate-400 py-6 text-center">No matching BDM performance records.</p>;
            }
            return (
            <div className="space-y-3 max-h-[250px] overflow-y-auto pr-2">
              {filteredTopBdms.map((b, idx) => {
                const target = Number(b.salesTarget || 1);
                const collected = Number(b.totalCollected || 0);
                const pct = Math.min(100, Math.round((collected / target) * 100));
                const barColors = ['#059669', '#2563eb', '#7c3aed', '#0ea5e9', '#f59e0b', '#64748b'];
                const lmsMatch = (lmsAnalytics?.allBdmPerformance || []).find(
                  (m) => String(m.name || m.bdmName || '').replace(/\s*\([^)]*\)/g, '').toLowerCase().trim() === String(b.fullName || '').replace(/\s*\([^)]*\)/g, '').toLowerCase().trim()
                );
                return (
                  <div key={b.id} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 truncate">
                        {idx + 1}. {b.fullName}
                        {lmsMatch && (
                          <span className="ml-2 text-[10px] font-normal text-slate-500 font-mono">
                            ({lmsMatch.activeLeads ?? 0} leads • {lmsMatch.hotCount ?? 0} hot{lmsMatch.pendingFollowupsCount > 0 ? ` • ${lmsMatch.pendingFollowupsCount} overdue` : ''})
                          </span>
                        )}
                      </span>
                      <span className="font-mono font-bold text-slate-900 shrink-0">
                        {fmtInr(collected)}{' '}
                        <span className="text-[11px] font-normal text-slate-400">/ ₹{fmtShort(target)} ({b.achievementPercent ?? pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(collected > 0 ? 4 : 0, pct)}%`, backgroundColor: barColors[idx % barColors.length] }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            );
          })()}
        </div>
      </div>

      {/* Row 3a: Team Performance & Today's Daily Performance */}
      {(() => {
        // 1. Group BDMs into teams by leaderName
        const teamMap = new Map();
        const normName = (s) => String(s || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
        bdmPerformance.forEach((b) => {
          const rawLeader = String(b.leaderName || 'Management').trim() || 'Management';
          const key = normName(rawLeader) || 'management';
          if (!teamMap.has(key)) {
            teamMap.set(key, {
              leaderName: rawLeader,
              members: 0,
              collected: 0,
              target: 0,
              deals: 0,
              activeLeads: 0,
              hotLeads: 0,
              overdueLeads: 0,
            });
          }
          const t = teamMap.get(key);
          t.members += 1;
          t.collected += Number(b.totalCollected || 0);
          t.target += Number(b.salesTarget || 0);
          t.deals += Number(b.dealsCount || 0);
          const lmsMatch = (lmsAnalytics?.allBdmPerformance || []).find(
            (m) => normName(m.name || m.bdmName) === normName(b.fullName)
          );
          if (lmsMatch) {
            t.activeLeads += Number(lmsMatch.activeLeads || 0);
            t.hotLeads += Number(lmsMatch.hotCount || 0);
            t.overdueLeads += Number(lmsMatch.pendingFollowupsCount || 0);
          }
        });
        const teams = Array.from(teamMap.values()).sort((a, b) => b.collected - a.collected);

        // 2. Today's Performance (IST) from allDeals
        const istOffsetMs = 5.5 * 60 * 60 * 1000;
        const todayIstStr = new Date(Date.now() + istOffsetMs).toISOString().slice(0, 10);
        const toIst = (d) => (d ? new Date(new Date(d).getTime() + istOffsetMs).toISOString().slice(0, 10) : '');
        const todayDeals = allDeals.filter((d) => toIst(d.createdAt) === todayIstStr);
        const todayDealsValue = todayDeals.reduce((s, d) => s + Number(d.totalAmount || 0), 0);

        let todayVerifiedAmt = 0;
        let todayVerifiedCount = 0;
        let todayPendingAmt = 0;
        let todayPendingCount = 0;
        const todayBdmMap = new Map();
        const ensureTodayBdm = (name, isLeader = false) => {
          const clean = String(name || 'Unknown').trim() || 'Unknown';
          const k = normName(clean) || 'unknown';
          if (!todayBdmMap.has(k)) {
            const matchedLms = (lmsAnalytics?.allBdmPerformance || []).find((m) => normName(m.name) === k);
            todayBdmMap.set(k, {
              name: clean,
              isLeader: isLeader || Boolean(matchedLms?.isLeader),
              deals: 0,
              dealValue: 0,
              verified: 0,
              pending: 0,
            });
          }
          return todayBdmMap.get(k);
        };

        todayDeals.forEach((d) => {
          const bName = d.bdm?.fullName || 'Unknown';
          const row = ensureTodayBdm(bName);
          row.deals += 1;
          row.dealValue += Number(d.totalAmount || 0);
        });

        allDeals.forEach((d) => {
          const bName = d.bdm?.fullName || 'Unknown';
          (d.payments || []).forEach((p) => {
            if (p.trancheNumber === 0) return;
            const pDate = toIst(p.paymentDate || p.createdAt);
            const cDate = toIst(p.createdAt || p.paymentDate);
            if (p.status === 'VERIFIED' && pDate === todayIstStr) {
              const amt = Number(p.amount || 0);
              todayVerifiedAmt += amt;
              todayVerifiedCount += 1;
              ensureTodayBdm(bName).verified += amt;
            } else if (p.status === 'PENDING_VERIFICATION' && cDate === todayIstStr) {
              const amt = Number(p.amount || 0);
              todayPendingAmt += amt;
              todayPendingCount += 1;
              ensureTodayBdm(bName).pending += amt;
            }
          });
        });

        const todayBdmRows = Array.from(todayBdmMap.values()).sort(
          (a, b) => (b.verified + b.pending + b.dealValue) - (a.verified + a.pending + a.dealValue)
        );

        const teamColors = ['#2563eb', '#059669', '#7c3aed', '#d97706', '#0ea5e9'];
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Team Performance Card */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Team Performance</h3>
                  <p className="text-xs text-slate-500">Grouped by reporting Team Leader • Deals, collections & LMS activity</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('bdm')}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  BDM Team <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {teams.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No team data available yet.</p>
              ) : (
                <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
                  {teams.map((t, idx) => {
                    const pct = t.target > 0 ? Math.min(100, Math.round((t.collected / t.target) * 100)) : 0;
                    const rawPct = t.target > 0 ? Math.round((t.collected / t.target) * 100) : 0;
                    return (
                      <div key={t.leaderName} className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-slate-900 truncate">{t.leaderName}</span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                              {t.members} {t.members === 1 ? 'member' : 'members'}
                            </span>
                          </div>
                          <span className="font-mono font-bold text-slate-900 shrink-0">
                            {fmtInr(t.collected)}{' '}
                            <span className="text-[11px] font-normal text-slate-500">/ ₹{fmtShort(t.target)} ({rawPct}%)</span>
                          </span>
                        </div>
                        <div className="h-2 bg-slate-200/70 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(t.collected > 0 ? 4 : 0, pct)}%`, backgroundColor: teamColors[idx % teamColors.length] }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 font-mono">
                          <span>Deals: <strong className="text-slate-900">{t.deals}</strong></span>
                          <span>Active Leads: <strong className="text-slate-900">{t.activeLeads}</strong></span>
                          <span style={{ color: '#059669' }}>Hot: <strong>{t.hotLeads}</strong></span>
                          <span style={{ color: t.overdueLeads > 0 ? '#dc2626' : '#94a3b8' }}>Overdue: <strong>{t.overdueLeads}</strong></span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Today's Performance Card */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Today's Performance</h3>
                  <p className="text-xs text-slate-500">
                    Daily snapshot • {new Date(Date.now() + istOffsetMs).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} (IST)
                  </p>
                </div>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Live
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl border" style={{ backgroundColor: '#eff6ff', borderColor: '#bfdbfe' }}>
                  <div className="text-[10px] font-bold uppercase" style={{ color: '#1d4ed8' }}>New Deals</div>
                  <div className="text-xl font-extrabold font-mono text-slate-900 mt-0.5">{todayDeals.length}</div>
                  <div className="text-[10px] font-mono text-blue-700 mt-0.5 truncate">₹{fmtShort(todayDealsValue)}</div>
                </div>
                <div className="p-3 rounded-xl border" style={{ backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' }}>
                  <div className="text-[10px] font-bold uppercase" style={{ color: '#047857' }}>Verified</div>
                  <div className="text-base font-extrabold font-mono mt-1 truncate" style={{ color: '#064e3b' }}>
                    ₹{fmtShort(todayVerifiedAmt)}
                  </div>
                  <div className="text-[10px] font-mono text-emerald-700 mt-0.5">{todayVerifiedCount} tranche{todayVerifiedCount === 1 ? '' : 's'}</div>
                </div>
                <div className="p-3 rounded-xl border" style={{ backgroundColor: '#fffbeb', borderColor: '#fde68a' }}>
                  <div className="text-[10px] font-bold uppercase" style={{ color: '#b45309' }}>Pending</div>
                  <div className="text-base font-extrabold font-mono mt-1 truncate" style={{ color: '#78350f' }}>
                    ₹{fmtShort(todayPendingAmt)}
                  </div>
                  <div className="text-[10px] font-mono text-amber-700 mt-0.5">{todayPendingCount} tranche{todayPendingCount === 1 ? '' : 's'}</div>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">BDM / Leader Wise Today</div>
                {todayBdmRows.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No BDM activity recorded today yet.</p>
                ) : (
                  <div className="overflow-x-auto max-h-[165px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                        <tr>
                          <th className="py-1.5 px-2">BDM / Leader</th>
                          <th className="py-1.5 px-1.5 text-center">New Deal</th>
                          <th className="py-1.5 px-2 text-right" style={{ color: '#047857' }}>Verified</th>
                          <th className="py-1.5 px-2 text-right" style={{ color: '#b45309' }}>Pending</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {todayBdmRows.map((row) => (
                          <tr key={row.name} className="hover:bg-slate-50 transition">
                            <td className="py-2 px-2 font-semibold text-slate-900 whitespace-nowrap">
                              {row.name}
                              {row.isLeader && (
                                <span className="ml-1.5 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                  Leader
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-1.5 text-center font-mono font-bold text-slate-900">
                              {row.deals}
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-bold" style={{ color: row.verified > 0 ? '#047857' : '#94a3b8' }}>
                              {fmtInr(row.verified)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-bold" style={{ color: row.pending > 0 ? '#b45309' : '#94a3b8' }}>
                              {fmtInr(row.pending)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Row 3b: Full-width Stacked Self & Not Sharing Table + Lead Sharing Breakdown */}
      {Array.isArray(lmsAnalytics?.allBdmPerformance) && lmsAnalytics.allBdmPerformance.length > 0 && (() => {
        const lmsList = lmsAnalytics.allBdmPerformance;
        const selfQ = selfLmsSearch.trim().toLowerCase();
        const sharedQ = sharedLmsSearch.trim().toLowerCase();

        const selfOnlyList = [...lmsList]
          .filter((m) => (m.selfNotSharingCount ?? 0) > 0 || m.isLeader)
          .filter((m) => matchesLeader(m.name, m.leaderName, selfLmsLeader))
          .filter((m) => !selfQ || String(m.name || '').toLowerCase().includes(selfQ))
          .sort((a, b) => (a.isLeader === b.isLeader ? (b.selfNotSharingFunnel || 0) - (a.selfNotSharingFunnel || 0) : a.isLeader ? -1 : 1));

        const sharedList = [...lmsList]
          .filter((m) => (m.selfSharingCount || 0) + (m.sharedByOtherCount || 0) > 0)
          .filter((m) => matchesLeader(m.name, m.leaderName, sharedLmsLeader))
          .filter((m) => !sharedQ || String(m.name || '').toLowerCase().includes(sharedQ))
          .sort((a, b) => ((b.selfSharingCount || 0) + (b.sharedByOtherCount || 0)) - ((a.selfSharingCount || 0) + (a.sharedByOtherCount || 0)));

        return (
          <div className="space-y-4">
            {/* Full-Width Card 1: Self & Not Sharing Leads Only (No Duplicates) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                <div>
                  <h3 className="text-base font-bold text-slate-900">BDM Performance — Self & Not Sharing</h3>
                  <p className="text-xs text-slate-500">
                    Unique self-filled leads only (no shared/duplicate leads) • Showing {selfOnlyList.length} BDMs & Leaders
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[180px] flex-1 sm:flex-none">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={selfLmsSearch}
                      onChange={(e) => setSelfLmsSearch(e.target.value)}
                      placeholder="Search BDM..."
                      className="w-full h-8 pl-8 pr-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <select
                    value={selfLmsLeader}
                    onChange={(e) => setSelfLmsLeader(e.target.value)}
                    className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:bg-white focus:border-blue-500 focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">All Leaders</option>
                    {leaderOptions.map((ldr) => (
                      <option key={ldr} value={ldr}>{ldr}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('lms')}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer shrink-0 ml-1"
                  >
                    Open LMS <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-bold">
                    <tr>
                      <th className="py-2.5 px-3">BDM</th>
                      <th className="py-2.5 px-2 text-center">Total</th>
                      <th className="py-2.5 px-2 text-center">Active</th>
                      <th className="py-2.5 px-2 text-center">Hot</th>
                      <th className="py-2.5 px-2 text-center">Warm</th>
                      <th className="py-2.5 px-2 text-center">Won</th>
                      <th className="py-2.5 px-2 text-center">Lost</th>
                      <th className="py-2.5 px-2 text-center">Overdue</th>
                      <th className="py-2.5 px-3 text-right">Funnel Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selfOnlyList.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-slate-400">No matching BDM records.</td>
                      </tr>
                    ) : (
                      selfOnlyList.map((m) => (
                        <tr key={m.name} className="hover:bg-slate-50 transition">
                          <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                            <span>{m.name}</span>
                            {m.isLeader && (
                              <span className="ml-1.5 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                Leader
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-900">{m.selfNotSharingCount ?? 0}</td>
                          <td className="py-2.5 px-2 text-center font-mono text-slate-700">{m.selfNotSharingActive ?? 0}</td>
                          <td className="py-2.5 px-2 text-center font-mono font-bold" style={{ color: '#059669' }}>{m.selfNotSharingHot ?? 0}</td>
                          <td className="py-2.5 px-2 text-center font-mono font-bold" style={{ color: '#d97706' }}>{m.selfNotSharingWarm ?? 0}</td>
                          <td className="py-2.5 px-2 text-center font-mono font-bold" style={{ color: '#2563eb' }}>{m.selfNotSharingWon ?? 0}</td>
                          <td className="py-2.5 px-2 text-center font-mono font-bold" style={{ color: '#7c3aed' }}>{m.selfNotSharingLost ?? 0}</td>
                          <td className="py-2.5 px-2 text-center font-mono font-bold">
                            <span style={{ color: (m.selfNotSharingOverdue || 0) > 0 ? '#dc2626' : '#94a3b8' }}>
                              {m.selfNotSharingOverdue ?? 0}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            {fmtInr(m.selfNotSharingFunnel || 0)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Full-Width Card 2 (Beneath): Lead Sharing Breakdown with separate Self (Sharing) Funnel */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Lead Sharing Breakdown</h3>
                  <p className="text-xs text-slate-500">Active funnel value for Self (Sharing) & Shared by Other • Showing {sharedList.length} BDMs & Leaders</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[180px] flex-1 sm:flex-none">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={sharedLmsSearch}
                      onChange={(e) => setSharedLmsSearch(e.target.value)}
                      placeholder="Search BDM..."
                      className="w-full h-8 pl-8 pr-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <select
                    value={sharedLmsLeader}
                    onChange={(e) => setSharedLmsLeader(e.target.value)}
                    className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:bg-white focus:border-blue-500 focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">All Leaders</option>
                    {leaderOptions.map((ldr) => (
                      <option key={ldr} value={ldr}>{ldr}</option>
                    ))}
                  </select>
                </div>
              </div>

              {sharedList.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">No matching shared leads found.</p>
              ) : (
                <div className="overflow-x-auto max-h-96 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                      <tr>
                        <th className="py-2.5 px-3">BDM</th>
                        <th className="py-2.5 px-2 text-center" style={{ color: '#b45309' }}>Self (Sharing)</th>
                        <th className="py-2.5 px-2 text-right" style={{ color: '#b45309' }}>Self (Sharing) Funnel</th>
                        <th className="py-2.5 px-2 text-center" style={{ color: '#6d28d9' }}>Shared by Other</th>
                        <th className="py-2.5 px-2 text-right" style={{ color: '#6d28d9' }}>Shared by Other Funnel</th>
                        <th className="py-2.5 px-3 text-right">Total Funnel Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sharedList.map((m) => {
                        const selfSh = Number(m.selfSharingCount || 0);
                        const selfVal = Number(m.selfSharingFunnel || 0);
                        const byOther = Number(m.sharedByOtherCount || 0);
                        const otherVal = Number(m.sharedByOtherFunnel || 0);
                        const totalVal = selfVal + otherVal;
                        return (
                          <tr key={m.name} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                              {m.name}
                              {m.isLeader && (
                                <span className="ml-1.5 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                  Leader
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono font-bold" style={{ color: selfSh > 0 ? '#b45309' : '#94a3b8' }}>
                              {selfSh}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-bold whitespace-nowrap" style={{ color: selfVal > 0 ? '#b45309' : '#94a3b8' }}>
                              {fmtInr(selfVal)}
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono font-bold" style={{ color: byOther > 0 ? '#6d28d9' : '#94a3b8' }}>
                              {byOther}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-bold whitespace-nowrap" style={{ color: otherVal > 0 ? '#6d28d9' : '#94a3b8' }}>
                              {fmtInr(otherVal)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                              {fmtInr(totalVal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Row 4: Deleted Records Card (Accounts, Legal & RM/Clients moved to Admin Operations Dashboard) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Deleted Records */}
        <div
          onClick={() => onNavigateTab?.('deleted')}
          className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3 cursor-pointer hover:border-rose-300 transition"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              <h3 className="text-sm font-bold text-slate-900">Deleted Records</h3>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/70">
              <div className="text-[10px] font-bold uppercase text-rose-700">Deleted Deals</div>
              <div className="text-xl font-extrabold font-mono text-rose-900 mt-0.5">{deletedCounts?.deals ?? 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
              <div className="text-[10px] font-bold uppercase text-amber-700">Deleted Leads</div>
              <div className="text-xl font-extrabold font-mono text-amber-900 mt-0.5">{deletedCounts?.leads ?? 0}</div>
            </div>
          </div>
          <div className="text-xs text-slate-500">
            Total Archived: <strong className="text-slate-800">{deletedCounts?.total ?? 0}</strong>
          </div>
        </div>
      </div>

      {/* Row 4.5: Repeat / Existing Customer Revenue Tracker */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Building2 className="w-4 h-4 text-indigo-600" />
              <h3 className="text-base font-bold text-slate-900">Repeat / Existing Customer Revenue</h3>
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold font-mono">
                {selectedMonth === 'ALL' ? 'All Time' : selectedMonth || 'This Month'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Clients returning for a 2nd or subsequent service deal and the revenue generated from them
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab?.('clients')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            Client Directory <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Repeat Clients</div>
            <div className="text-2xl font-extrabold font-mono text-indigo-950 mt-0.5">
              {repeatCustomerStats.repeatClientsCount}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Repeat Deals</div>
            <div className="text-2xl font-extrabold font-mono text-blue-950 mt-0.5">
              {repeatCustomerStats.repeatDealsCount}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Repeat Deal Value</div>
            <div className="text-xl font-extrabold font-mono text-amber-950 mt-0.5 truncate">
              {fmtInr(repeatCustomerStats.repeatDealValue)}
            </div>
            <div className="text-[10px] font-semibold text-amber-700 mt-0.5">
              {repeatCustomerStats.sharePercent}% of period deal value
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Verified Collected</div>
            <div className="text-xl font-extrabold font-mono text-emerald-950 mt-0.5 truncate">
              {fmtInr(repeatCustomerStats.repeatCollected)}
            </div>
          </div>
        </div>

        {repeatCustomerStats.clients.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-slate-400 py-3">
            <AlertCircle className="w-4 h-4" /> No repeat customer deals found for this period.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5 font-bold">Client</th>
                  <th className="px-3.5 py-2.5 font-bold text-center">Total Deals</th>
                  <th className="px-3.5 py-2.5 font-bold">Repeat Deal(s) &amp; Services</th>
                  <th className="px-3.5 py-2.5 font-bold text-right">Deal Value</th>
                  <th className="px-3.5 py-2.5 font-bold text-right">Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {repeatCustomerStats.clients.map((c) => (
                  <tr key={c.clientKey} className="hover:bg-slate-50/70 transition">
                    <td className="px-3.5 py-2.5 align-top">
                      <div className="font-bold text-slate-900">{c.companyName}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.clientName}{c.phone ? ` • ${c.phone}` : ''}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-center align-top">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono font-bold text-[11px]">
                        {c.totalDealsAllTime}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 align-top">
                      <div className="space-y-1">
                        {c.deals.map((d) => (
                          <div key={d.id} className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDossier?.(d.id)}
                              className="font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-800 border border-slate-200 cursor-pointer"
                            >
                              {d.dealCode}
                            </button>
                            {d.isPriorMonthBalance && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-bold">
                                Balance Rcvd
                              </span>
                            )}
                            <span className="text-[11px] text-slate-600 truncate max-w-[260px]" title={d.services}>
                              {d.services || 'Service'}
                            </span>
                            <span className="text-[10px] text-slate-400">({d.bdmName})</span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-slate-900 align-top">
                      {fmtInr(c.repeatDealValue)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-extrabold text-emerald-700 align-top">
                      {fmtInr(c.repeatCollected)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Row 5: Recent Deals */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Recent Deals</h3>
          <button
            type="button"
            onClick={() => onNavigateTab?.('deals')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
          >
            Open Deals Monitor <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        {recentDeals.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-slate-400 py-4">
            <AlertCircle className="w-4 h-4" /> No deals found.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentDeals.map((d) => (
              <div
                key={d.id}
                onClick={() => onOpenDossier?.(d.id)}
                className="p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 hover:border-slate-300 cursor-pointer transition text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono font-bold text-[11px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">{d.dealCode}</span>
                    {d._isBalanceCollection && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-bold">
                        Balance Rcvd
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-extrabold text-emerald-700">{fmtInr(d._displayAmount ?? d.totalAmount)}</span>
                </div>
                <div className="font-bold text-slate-900 truncate">{d.client?.companyName || 'N/A'}</div>
                <div className="text-[11px] text-slate-500 truncate">
                  BDM: {d.bdm?.fullName || 'N/A'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
