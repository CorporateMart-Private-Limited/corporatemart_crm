import React, { useState } from 'react';
import {
  Cog,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Users,
  Layers,
  PauseCircle,
  TrendingUp,
} from 'lucide-react';

function fmtDate(d) {
  if (!d) return 'No target';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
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
          <span className="text-[10px] font-semibold text-slate-500 mt-1">Completed</span>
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

function WeeklyThroughputChart({ weeklyTrend = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const [curY, curM] = istNow.split('-').map(Number);
  const fallbackWeeksCount = Math.ceil(
    (new Date(Date.UTC(curY, curM - 1, 1)).getUTCDay() + new Date(Date.UTC(curY, curM, 0)).getUTCDate()) / 7
  );
  const weeks = weeklyTrend.length >= 4
    ? weeklyTrend
    : Array.from({ length: fallbackWeeksCount }, (_, i) => ({
        label: `Week ${i + 1}`,
        assigned: 0,
        completed: 0,
      }));

  const maxVal = Math.max(4, ...weeks.map((w) => Math.max(w.assigned, w.completed)));
  const xPositions = weeks.map((_, i) => Math.round(54 + (i * (274 - 54)) / Math.max(1, weeks.length - 1)));
  const colHitW = Math.min(56, Math.floor(220 / weeks.length));
  const chartBottom = 114;
  const chartTop = 26;
  const chartH = chartBottom - chartTop;
  const compPts = weeks.map((w, i) => `${xPositions[i]},${chartBottom - (w.completed / maxVal) * chartH}`).join(' ');
  const hoveredWeek = hoveredIdx !== null ? weeks[hoveredIdx] : null;
  const totalAssigned = weeks.reduce((s, w) => s + Number(w.assigned || 0), 0);
  const totalCompleted = weeks.reduce((s, w) => s + Number(w.completed || 0), 0);

  return (
    <div className="space-y-2 relative">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-500 font-medium">
          This Month: <strong className="font-mono text-slate-900">{totalAssigned}</strong> added • <strong className="font-mono text-emerald-700">{totalCompleted}</strong> done
        </span>
        <div className="flex items-center gap-3 font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: '#2563eb' }} />
            New Tasks
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: '#10b981' }} />
            Completed
          </span>
        </div>
      </div>

      {hoveredWeek && (
        <div
          className="absolute z-20 top-7 pointer-events-none bg-slate-900 text-white rounded-xl px-3 py-2 shadow-lg border border-slate-700 text-[11px] min-w-[155px]"
          style={{
            left: hoveredIdx < weeks.length / 2 ? `${Math.min(55, hoveredIdx * 20 + 14)}%` : undefined,
            right: hoveredIdx >= weeks.length / 2 ? `${Math.max(2, (weeks.length - 1 - hoveredIdx) * 18 + 4)}%` : undefined,
          }}
        >
          <div className="font-bold text-slate-100 border-b border-slate-700 pb-1 mb-1">{hoveredWeek.label}</div>
          <div className="space-y-0.5 font-mono">
            <div className="flex justify-between gap-3">
              <span className="font-sans text-slate-300">New Tasks</span>
              <span className="font-bold text-blue-300">{hoveredWeek.assigned}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="font-sans text-slate-300">Completed</span>
              <span className="font-bold text-emerald-300">{hoveredWeek.completed}</span>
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
                {Math.round(maxVal * t)}
              </text>
            </g>
          );
        })}

        {hoveredIdx !== null && (
          <rect x={xPositions[hoveredIdx] - colHitW / 2} y={chartTop - 16} width={colHitW} height={chartBottom - chartTop + 18} rx="8" fill="#eff6ff" />
        )}

        {weeks.map((w, i) => {
          const h = w.assigned > 0 ? Math.max(6, (w.assigned / maxVal) * chartH) : 2;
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
                {w.assigned}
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

        <polyline fill="none" stroke="#10b981" strokeWidth="2.5" points={compPts} />
        {weeks.map((w, i) => (
          <circle
            key={`pt-${w.label}`}
            cx={xPositions[i]}
            cy={chartBottom - (w.completed / maxVal) * chartH}
            r={hoveredIdx === i ? '4.5' : '3.5'}
            fill="#ffffff"
            stroke="#10b981"
            strokeWidth="2"
          />
        ))}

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

function StatusDonutChart({ statusBreakdown = {}, totalServices = 0 }) {
  const [hoveredLabel, setHoveredLabel] = useState(null);

  const segments = [
    { label: 'Completed', count: Number(statusBreakdown.completed || 0), color: '#10b981' },
    { label: 'In Progress', count: Number(statusBreakdown.inProgress || 0), color: '#3b82f6' },
    { label: 'Pending', count: Number(statusBreakdown.pending || 0), color: '#f59e0b' },
    { label: 'On Hold', count: Number(statusBreakdown.hold || 0), color: '#8b5cf6' },
    { label: 'Overdue', count: Number(statusBreakdown.overdue || 0), color: '#ef4444' },
  ];
  const chartTotal = segments.reduce((s, x) => s + x.count, 0);
  const r = 46;
  const c = 2 * Math.PI * r;
  let offset = 0;

  const activeSeg = hoveredLabel ? segments.find((s) => s.label === hoveredLabel) : null;
  const activePct = activeSeg && chartTotal > 0 ? Math.round((activeSeg.count / chartTotal) * 100) : 0;

  return (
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
              <span className="text-2xl font-extrabold text-slate-900 font-mono leading-none">{totalServices}</span>
              <span className="text-[11px] font-semibold text-slate-500 mt-1">Services</span>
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
  );
}

export default function OpsManagerVisualDashboard({
  data = {},
  onNavigateTab,
  onOpenDossier,
}) {
  const summary = data.summary || {};
  const specialistBreakdown = Array.isArray(data.specialistBreakdown) ? data.specialistBreakdown : [];
  const weeklyTrend = Array.isArray(data.weeklyTrend) ? data.weeklyTrend : [];
  const statusBreakdown = data.statusBreakdown || {
    completed: summary.completedCount || 0,
    inProgress: summary.inProgressCount || 0,
    pending: summary.pendingCount || 0,
    hold: summary.holdCount || 0,
    overdue: summary.overdueCount || 0,
  };
  const topServices = Array.isArray(data.topServices) ? data.topServices : [];
  const urgentServices = Array.isArray(data.urgentServices) ? data.urgentServices : [];

  const totalServices = Number(summary.totalServices || 0);
  const holdCount = Number(summary.holdCount || 0);
  const countableTotal = summary.countableTotal !== undefined ? Number(summary.countableTotal) : Math.max(0, totalServices - holdCount);
  const completedCount = Number(summary.completedCount || 0);
  const completionRate = summary.completionRate !== undefined
    ? Number(summary.completionRate)
    : (countableTotal > 0 ? Math.round((completedCount / countableTotal) * 100) : 0);

  const pendingPlusInProg = Number(summary.pendingCount || 0) + Number(summary.inProgressCount || 0);
  const activePct = totalServices > 0 ? Math.round((pendingPlusInProg / totalServices) * 100) : 0;
  const maxSpTotal = Math.max(1, ...specialistBreakdown.map((sp) => Number(sp.total || 0)));
  const maxTopSvc = Math.max(1, ...topServices.map((s) => Number(s.total || 0)));

  const gaugeColor = completionRate >= 75 ? '#10b981' : completionRate >= 45 ? '#f59e0b' : '#ef4444';
  const gaugeStatus = completionRate >= 75 ? 'On Track' : completionRate >= 45 ? 'In Progress' : 'Needs Push';

  return (
    <div className="space-y-5">
      {/* Row 1: 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => onNavigateTab?.('operations-allocation')}
          className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition space-y-2.5"
          style={{ background: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 70%)', borderColor: '#bfdbfe' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#2563eb' }}>
              <Cog className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#1d4ed8' }}>Total Active Services</div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums">{totalServices}</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: '#1d4ed8' }}>
            <span><strong>{summary.uniqueDealsCount ?? '—'}</strong> deals</span>
            <span>Unassigned: <strong>{summary.unassignedCount || 0}</strong></span>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab?.('operations-team')}
          className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition space-y-2.5"
          style={{ background: 'linear-gradient(135deg, #fffbeb 0%, #ffffff 70%)', borderColor: '#fde68a' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#d97706' }}>
              <Clock className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#b45309' }}>In Progress / Pending</div>
              <div className="text-2xl font-extrabold font-mono tabular-nums" style={{ color: '#78350f' }}>{pendingPlusInProg}</div>
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: '#fef3c7' }}>
                <div className="h-full rounded-full" style={{ width: `${activePct}%`, backgroundColor: '#f59e0b' }} />
              </div>
              <span className="text-[11px] font-mono font-bold" style={{ color: '#b45309' }}>{activePct}%</span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-amber-800/80">
              <span>Pending: <strong>{summary.pendingCount || 0}</strong></span>
              <span>Active: <strong>{summary.inProgressCount || 0}</strong></span>
            </div>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab?.('operations-dossier')}
          className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition space-y-2.5"
          style={{ background: 'linear-gradient(135deg, #ecfdf5 0%, #ffffff 70%)', borderColor: '#a7f3d0' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#059669' }}>
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#047857' }}>Completed Services</div>
              <div className="text-2xl font-extrabold font-mono tabular-nums" style={{ color: '#064e3b' }}>{completedCount}</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: '#047857' }}>
            <span>Month: <strong>{summary.monthCompletedCount || 0}</strong></span>
            <span>Today: <strong>{summary.todayCompletedCount || 0}</strong></span>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab?.('operations-allocation')}
          className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition space-y-2.5"
          style={
            (summary.overdueCount || 0) > 0
              ? { background: 'linear-gradient(135deg, #fff1f2 0%, #ffffff 70%)', borderColor: '#fecdd3' }
              : { background: 'linear-gradient(135deg, #f8fafc 0%, #ffffff 70%)', borderColor: '#e2e8f0' }
          }
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0"
              style={{ backgroundColor: (summary.overdueCount || 0) > 0 ? '#e11d48' : '#64748b' }}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <div
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: (summary.overdueCount || 0) > 0 ? '#be123c' : '#475569' }}
              >
                Overdue Tasks
              </div>
              <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">{summary.overdueCount || 0}</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-600">
            <span>Due Today: <strong>{summary.dueTodayCount || 0}</strong></span>
            <span className="inline-flex items-center gap-1" style={{ color: '#6d28d9' }}>
              <PauseCircle className="w-3 h-3" /> Hold: <strong>{holdCount}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: Throughput Trend + Status Donut + Completion Rate Gauge */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Week-wise Service Throughput</h3>
              <p className="text-xs text-slate-500">New tasks vs completed this month • Hover for details</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('operations-allocation')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer shrink-0"
            >
              Allocate <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <WeeklyThroughputChart weeklyTrend={weeklyTrend} />
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Service Status Overview</h3>
            <p className="text-xs text-slate-500">Hover any slice for exact count & share</p>
          </div>
          <StatusDonutChart statusBreakdown={statusBreakdown} totalServices={totalServices} />
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Unassigned Queue: <strong className="text-amber-700 font-mono">{summary.unassignedCount || 0}</strong></span>
            <span>Returned to Legal: <strong className="text-rose-700 font-mono">{summary.returnedToLegalCount || 0}</strong></span>
          </div>
        </div>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Completion Rate</h3>
            <p className="text-xs text-slate-500">Excludes On Hold services</p>
          </div>
          <RadialGauge
            percent={completionRate}
            topText={`${completedCount} / ${countableTotal}`}
            subText={holdCount > 0 ? `${holdCount} on hold excluded` : 'Active countable services'}
            statusLabel={gaugeStatus}
            statusColor={gaugeColor}
          />
        </div>
      </div>

      {/* Row 3: Specialist Stacked Workload Bars + Top Services */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" />
                Team Workload Distribution
              </h3>
              <p className="text-xs text-slate-500">Completed, In Progress, Pending & On Hold per specialist</p>
            </div>
            <div className="flex items-center gap-2.5 text-[10px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ backgroundColor: '#10b981' }} />Done</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ backgroundColor: '#3b82f6' }} />Active</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ backgroundColor: '#f59e0b' }} />Pending</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ backgroundColor: '#8b5cf6' }} />Hold</span>
            </div>
          </div>

          <div className="space-y-3">
            {specialistBreakdown.slice(0, 8).map((sp) => {
              const tot = Number(sp.total || 0);
              const wPct = (val) => `${Math.max(0, (Number(val || 0) / maxSpTotal) * 100)}%`;
              const rate = sp.completionRate ?? (Math.max(0, tot - (sp.hold || 0)) > 0 ? Math.round((sp.completed / (tot - (sp.hold || 0))) * 100) : 0);
              return (
                <div key={sp.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-900 truncate">{sp.name}</span>
                    <div className="flex items-center gap-2 font-mono shrink-0 text-[11px]">
                      <span className="text-slate-500">{sp.completed}/{tot}</span>
                      <span
                        className="px-1.5 py-0.5 rounded font-bold text-[10px]"
                        style={{
                          backgroundColor: rate >= 70 ? '#ecfdf5' : rate >= 40 ? '#fffbeb' : '#f1f5f9',
                          color: rate >= 70 ? '#047857' : rate >= 40 ? '#b45309' : '#475569',
                        }}
                      >
                        {rate}%
                      </span>
                    </div>
                  </div>
                  <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex">
                    <div style={{ width: wPct(sp.completed), backgroundColor: '#10b981' }} title={`Completed: ${sp.completed}`} />
                    <div style={{ width: wPct(sp.inProgress), backgroundColor: '#3b82f6' }} title={`In Progress: ${sp.inProgress}`} />
                    <div style={{ width: wPct(sp.pending), backgroundColor: '#f59e0b' }} title={`Pending: ${sp.pending}`} />
                    <div style={{ width: wPct(sp.hold), backgroundColor: '#8b5cf6' }} title={`Hold: ${sp.hold}`} />
                  </div>
                </div>
              );
            })}
            {specialistBreakdown.length === 0 && (
              <div className="text-xs text-slate-400 text-center py-6">No service allocations yet.</div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600" />
                Top Services in Queue
              </h3>
              <p className="text-xs text-slate-500">Highest volume service categories</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('operations-allocation')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-3">
            {topServices.map((svc) => {
              const barW = Math.round((Number(svc.total || 0) / maxTopSvc) * 100);
              const donePct = svc.total > 0 ? Math.round((Number(svc.completed || 0) / svc.total) * 100) : 0;
              return (
                <div key={svc.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 truncate">{svc.name}</span>
                    <span className="font-mono text-[11px] text-slate-600 shrink-0">
                      <strong className="text-emerald-700">{svc.completed}</strong>/{svc.total} ({donePct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${barW}%`, backgroundColor: '#6366f1' }} />
                  </div>
                </div>
              );
            })}
            {topServices.length === 0 && (
              <div className="text-xs text-slate-400 text-center py-6">No service breakdown available yet.</div>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: Urgent Attention Queue + Specialist Scorecard Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Urgent Attention Queue
              </h3>
              <p className="text-xs text-slate-500">Overdue, due today & unassigned tasks</p>
            </div>
            <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
              {urgentServices.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {urgentServices.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => (item.dealId && onOpenDossier ? onOpenDossier(item.dealId) : onNavigateTab?.('operations-allocation'))}
                className="w-full py-2.5 px-1 text-left hover:bg-slate-50 rounded-lg transition flex items-start justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                      {item.dealCode}
                    </span>
                    <span className="text-xs font-bold text-slate-900 truncate">{item.companyName}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 truncate mt-0.5">{item.serviceName}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Assigned: <strong className="text-slate-600">{item.assignedTo}</strong> • Target: {fmtDate(item.targetDate)}
                  </div>
                </div>
                <span
                  className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full shrink-0 border"
                  style={
                    item.isOverdue
                      ? { backgroundColor: '#fff1f2', color: '#be123c', borderColor: '#fecdd3' }
                      : item.isDueToday
                      ? { backgroundColor: '#fffbeb', color: '#b45309', borderColor: '#fde68a' }
                      : { backgroundColor: '#eff6ff', color: '#1d4ed8', borderColor: '#bfdbfe' }
                  }
                >
                  {item.isOverdue ? 'Overdue' : item.isDueToday ? 'Due Today' : 'Unassigned'}
                </span>
              </button>
            ))}
            {urgentServices.length === 0 && (
              <div className="py-8 text-center text-xs text-emerald-700 font-medium">
                All clear — no overdue, due today, or unassigned services.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Specialist Workload & Completion
              </h3>
              <p className="text-xs text-slate-500">Full team scorecard (Hold excluded from %)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('operations-allocation')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
            >
              <span>Manage Allocation</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-slate-50 text-slate-600 uppercase text-[10px] font-bold">
                <tr>
                  <th className="py-2 px-3">Specialist</th>
                  <th className="py-2 px-2 text-right">Total</th>
                  <th className="py-2 px-2 text-right">Pending</th>
                  <th className="py-2 px-2 text-right">Active</th>
                  <th className="py-2 px-2 text-right">Done</th>
                  <th className="py-2 px-2 text-right">Hold</th>
                  <th className="py-2 px-2 text-right">Overdue</th>
                  <th className="py-2 px-3 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {specialistBreakdown.map((sp) => {
                  const tot = Number(sp.total || 0);
                  const countable = Math.max(0, tot - Number(sp.hold || 0));
                  const rate = sp.completionRate ?? (countable > 0 ? Math.round((Number(sp.completed || 0) / countable) * 100) : 0);
                  return (
                    <tr key={sp.name} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">{sp.name}</td>
                      <td className="py-2 px-2 text-right font-mono">{tot}</td>
                      <td className="py-2 px-2 text-right font-mono" style={{ color: '#b45309' }}>{sp.pending || 0}</td>
                      <td className="py-2 px-2 text-right font-mono" style={{ color: '#1d4ed8' }}>{sp.inProgress || 0}</td>
                      <td className="py-2 px-2 text-right font-mono font-bold" style={{ color: '#047857' }}>{sp.completed || 0}</td>
                      <td className="py-2 px-2 text-right font-mono" style={{ color: '#6d28d9' }}>{sp.hold || 0}</td>
                      <td className="py-2 px-2 text-right font-mono font-bold" style={{ color: (sp.overdue || 0) > 0 ? '#be123c' : '#94a3b8' }}>
                        {sp.overdue || 0}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{rate}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
