import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  Target,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Users,
  Briefcase,
  Scale,
  CreditCard,
  Cog,
  Send,
  FileCheck2,
  Calendar,
  ArrowRight,
  RefreshCw,
  Trophy,
  Sparkles,
  Crown,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import api from '../lib/api';
import OpsManagerVisualDashboard from './OpsManagerVisualDashboard';

function LeadDonutChart({
  hot = 0,
  warm = 0,
  lost = 0,
  converted = 0,
  pendingFollowups = 0,
  totalFunnelValue = 0,
  hotFunnelValue = 0,
  warmFunnelValue = 0,
  lostFunnelValue = 0,
  convertedFunnelValue = 0,
  pendingFollowupsFunnelValue = 0,
  fmtInr = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`,
}) {
  const [hoveredLabel, setHoveredLabel] = useState(null);
  const segments = [
    { label: 'Hot', count: hot, color: '#10b981', funnelValue: hotFunnelValue },
    { label: 'Warm', count: warm, color: '#f59e0b', funnelValue: warmFunnelValue },
    { label: 'Pending F/U', count: pendingFollowups, color: '#ef4444', funnelValue: pendingFollowupsFunnelValue },
    { label: 'Lost', count: lost, color: '#8b5cf6', funnelValue: lostFunnelValue },
    { label: 'Won', count: converted, color: '#3b82f6', funnelValue: convertedFunnelValue },
  ];
  const chartTotal = segments.reduce((sum, s) => sum + (s.count || 0), 0);
  const totalLeads = hot + warm + lost + converted;
  const r = 46;
  const c = 2 * Math.PI * r;
  let offset = 0;

  const activeSeg = hoveredLabel ? segments.find((s) => s.label === hoveredLabel) : null;
  const activePct = activeSeg && chartTotal > 0 ? Math.round((activeSeg.count / chartTotal) * 100) : 0;

  const displayFunnelLabel = activeSeg ? `${activeSeg.label} Funnel Value` : 'Total Funnel Value';
  const displayFunnelValue = activeSeg ? activeSeg.funnelValue : totalFunnelValue;
  const displayFunnelColor = activeSeg ? activeSeg.color : '#0f172a';

  return (
    <div className="flex-1 flex flex-col justify-between gap-3">
      <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
      <div className="relative w-36 h-36 shrink-0">
        <svg
          viewBox="0 0 120 120"
          className="w-full h-full -rotate-90 overflow-visible"
          onMouseLeave={() => setHoveredLabel(null)}
        >
          <circle cx="60" cy="60" r={r} fill="none" stroke="#f1f5f9" strokeWidth="14" />
          {chartTotal > 0 &&
            segments.map((seg) => {
              const frac = seg.count / chartTotal;
              const dash = frac * c;
              const currentOffset = offset;
              offset += dash;
              if (seg.count <= 0) return null;
              const isHovered = hoveredLabel === seg.label;
              const isDimmed = hoveredLabel !== null && !isHovered;
              return (
                <circle
                  key={seg.label}
                  cx="60"
                  cy="60"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHovered ? '18' : '14'}
                  strokeDasharray={`${dash} ${c - dash}`}
                  strokeDashoffset={-currentOffset}
                  strokeLinecap="butt"
                  opacity={isDimmed ? 0.35 : 1}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHoveredLabel(seg.label)}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
          {activeSeg ? (
            <>
              <span
                className="text-2xl font-extrabold font-mono leading-none"
                style={{ color: activeSeg.color }}
              >
                {activeSeg.count}
              </span>
              <span className="text-[11px] font-bold text-slate-800 mt-1 truncate max-w-[82px]">
                {activeSeg.label}
              </span>
              <span className="text-[10px] font-semibold text-slate-400 font-mono">
                {activePct}%
              </span>
            </>
          ) : (
            <>
              <span className="text-2xl font-extrabold text-slate-900 font-mono leading-none">{totalLeads}</span>
              <span className="text-[11px] font-semibold text-slate-500 mt-1">Total Leads</span>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 w-full space-y-1.5 text-sm min-w-0">
        {segments.map((seg) => {
          const pct = chartTotal > 0 ? Math.round((seg.count / chartTotal) * 100) : 0;
          const isHovered = hoveredLabel === seg.label;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredLabel(seg.label)}
              onMouseLeave={() => setHoveredLabel(null)}
              className={`flex items-center justify-between gap-3 px-2 py-1 rounded-lg transition cursor-pointer ${
                isHovered ? 'bg-slate-100' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-3 h-3 rounded-full shrink-0 inline-block"
                  style={{ backgroundColor: seg.color }}
                />
                <span className={`truncate ${isHovered ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                  {seg.label}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                <span className="text-slate-400 text-xs">{pct}%</span>
                <span className="font-bold w-8 text-right text-slate-900">
                  {seg.count}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      </div>

      {/* Dynamic Funnel Value Strip (Total when idle, hovered segment value on hover) */}
      <div
        className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors"
        style={{
          backgroundColor: activeSeg ? `${activeSeg.color}12` : '#f8fafc',
          borderColor: activeSeg ? `${activeSeg.color}40` : '#e2e8f0',
        }}
      >
        <span className="text-xs font-bold flex items-center gap-2" style={{ color: activeSeg ? activeSeg.color : '#475569' }}>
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

function WeeklyTrendChart({ weeks = [], fmtInr }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const [curY, curM] = istNow.split('-').map(Number);
  const fallbackWeeksCount = Math.ceil(
    (new Date(Date.UTC(curY, curM - 1, 1)).getUTCDay() + new Date(Date.UTC(curY, curM, 0)).getUTCDate()) / 7
  );
  const safeWeeks = weeks.length >= 4 ? weeks : Array.from({ length: fallbackWeeksCount }, (_, i) => ({
    label: `Week ${i + 1}`,
    achievement: 0,
    deals: 0,
    leads: 0,
  }));
  const maxAch = Math.max(1000, ...safeWeeks.map((w) => w.achievement || 0));
  const maxCount = Math.max(4, ...safeWeeks.map((w) => Math.max(w.deals || 0, w.leads || 0)));
  const fmtShort = (v) => {
    if (v >= 100000) return `${(v / 100000).toFixed(1)}L`;
    if (v >= 1000) return `${Math.round(v / 1000)}k`;
    return `${v}`;
  };
  const xPositions = safeWeeks.map((_, i) => Math.round(54 + (i * (268 - 54)) / Math.max(1, safeWeeks.length - 1)));
  const colHitW = Math.min(56, Math.floor(214 / safeWeeks.length));
  const chartBottom = 114;
  const chartTop = 26;
  const chartH = chartBottom - chartTop;

  const dealPts = safeWeeks.map((w, i) => `${xPositions[i]},${chartBottom - ((w.deals || 0) / maxCount) * chartH}`).join(' ');
  const leadPts = safeWeeks.map((w, i) => `${xPositions[i]},${chartBottom - ((w.leads || 0) / maxCount) * chartH}`).join(' ');
  const hoveredWeek = hoveredIdx !== null ? safeWeeks[hoveredIdx] : null;
  const formatMoney = fmtInr || ((n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`);

  return (
    <div className="space-y-2 relative">
      {/* Legend with guaranteed inline colors */}
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-[11px] font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: '#3b82f6' }} />
          Achieved (₹)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: '#10b981' }} />
          Deals
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: '#f59e0b' }} />
          Leads
        </span>
      </div>

      {/* Floating Tooltip on Hover */}
      {hoveredWeek && (
        <div
          className="absolute z-20 top-7 pointer-events-none bg-slate-900 text-white rounded-xl px-3 py-2 shadow-lg border border-slate-700 text-[11px] min-w-[148px] transition-all duration-100"
          style={{
            left: hoveredIdx < safeWeeks.length / 2 ? `${Math.min(58, hoveredIdx * 20 + 14)}%` : undefined,
            right: hoveredIdx >= safeWeeks.length / 2 ? `${Math.max(2, (safeWeeks.length - 1 - hoveredIdx) * 18 + 4)}%` : undefined,
          }}
        >
          <div className="font-bold text-slate-100 border-b border-slate-700 pb-1 mb-1">
            {hoveredWeek.label}
          </div>
          <div className="space-y-0.5 font-mono">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1 font-sans text-slate-300">
                <span className="w-2 h-2 rounded-sm inline-block" style={{ backgroundColor: '#60a5fa' }} />
                Achieved
              </span>
              <span className="font-bold text-white">{formatMoney(hoveredWeek.achievement)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1 font-sans text-slate-300">
                <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: '#34d399' }} />
                Deals
              </span>
              <span className="font-bold text-emerald-300">{hoveredWeek.deals || 0}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1 font-sans text-slate-300">
                <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: '#fbbf24' }} />
                Leads
              </span>
              <span className="font-bold text-amber-300">{hoveredWeek.leads || 0}</span>
            </div>
          </div>
        </div>
      )}

      <svg
        viewBox="0 0 304 138"
        className="w-full h-48 select-none"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {[0, 0.5, 1].map((t) => {
          const y = chartBottom - t * chartH;
          return (
            <g key={t}>
              <line x1="34" y1={y} x2="294" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" strokeWidth="1" />
              <text x="30" y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono">
                {t === 0 ? '0' : `₹${fmtShort(Math.round(maxAch * t))}`}
              </text>
            </g>
          );
        })}

        {/* Hovered column backdrop */}
        {hoveredIdx !== null && (
          <rect
            x={xPositions[hoveredIdx] - colHitW / 2}
            y={chartTop - 16}
            width={colHitW}
            height={chartBottom - chartTop + 18}
            rx="8"
            fill="#eff6ff"
          />
        )}

        {/* Achievement bars + direct amount label */}
        {safeWeeks.map((w, i) => {
          const rawH = ((w.achievement || 0) / maxAch) * chartH;
          const h = w.achievement > 0 ? Math.max(6, rawH) : 2;
          const x = xPositions[i] - 15;
          const y = chartBottom - h;
          const isHovered = hoveredIdx === i;
          return (
            <g key={w.label}>
              <rect
                x={x}
                y={y}
                width="30"
                height={h}
                rx="6"
                fill={isHovered ? '#2563eb' : 'url(#barGrad)'}
              />
              <text
                x={xPositions[i]}
                y={Math.max(12, y - 5)}
                textAnchor="middle"
                fontSize="8.5"
                fill={isHovered ? '#1d4ed8' : '#475569'}
                fontWeight="700"
                className="font-mono"
              >
                {w.achievement > 0 ? `₹${fmtShort(w.achievement)}` : '₹0'}
              </text>
              <text
                x={xPositions[i]}
                y="130"
                textAnchor="middle"
                fontSize="10"
                fill={isHovered ? '#1e293b' : '#64748b'}
                fontWeight={isHovered ? '700' : '600'}
              >
                {w.label}
              </text>
            </g>
          );
        })}

        {/* Deals & Leads trend lines */}
        <polyline fill="none" stroke="#f59e0b" strokeWidth="2" points={leadPts} />
        <polyline fill="none" stroke="#10b981" strokeWidth="2" points={dealPts} />

        {safeWeeks.map((w, i) => {
          const dealY = chartBottom - ((w.deals || 0) / maxCount) * chartH;
          const leadY = chartBottom - ((w.leads || 0) / maxCount) * chartH;
          const isHovered = hoveredIdx === i;
          return (
            <g key={`pts-${w.label}`}>
              <circle cx={xPositions[i]} cy={leadY} r={isHovered ? '4.5' : '3.5'} fill="#ffffff" stroke="#f59e0b" strokeWidth="2" />
              <circle cx={xPositions[i]} cy={dealY} r={isHovered ? '4.5' : '3.5'} fill="#ffffff" stroke="#10b981" strokeWidth="2" />
            </g>
          );
        })}

        {/* Full-column invisible hover targets */}
        {safeWeeks.map((w, i) => (
          <rect
            key={`hit-${w.label}`}
            x={xPositions[i] - colHitW / 2}
            y="0"
            width="64"
            height="138"
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => setHoveredIdx(i)}
          />
        ))}

        <defs>
          <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.85" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

function TargetRadialGauge({ achieved = 0, target = 0, percent = 0, fmtInr }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 46;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;
  const stroke = clamped >= 100 ? '#059669' : clamped >= 70 ? '#10b981' : '#f59e0b';
  const statusLabel = clamped >= 100 ? 'Target Hit' : clamped >= 70 ? 'On Track' : 'Need Focus';
  const statusClass =
    clamped >= 100
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : clamped >= 70
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-amber-50 text-amber-800 border-amber-200';

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <div className="relative w-40 h-40">
        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="#e2e8f0" strokeWidth="12" />
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke={stroke}
            strokeWidth="12"
            strokeDasharray={`${dash} ${c - dash}`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-extrabold text-slate-900 font-mono leading-none">{percent}%</span>
        </div>
      </div>
      <div className="text-sm font-bold text-slate-800 font-mono mt-2.5 tabular-nums">
        {fmtInr(achieved)} / {fmtInr(target)}
      </div>
      <span className={`mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${statusClass}`}>
        <CheckCircle2 className="w-3.5 h-3.5" /> {statusLabel}
      </span>
    </div>
  );
}

function StageBarChart({ stages }) {
  const items = [
    { label: 'Accts', val: (stages?.pendingAccounts || 0) + (stages?.accountsRejected || 0), color: '#f59e0b' },
    { label: 'Legal', val: (stages?.pendingLegal || 0) + (stages?.legalRejected || 0), color: '#6366f1' },
    { label: 'Ops', val: (stages?.inOperations || 0) + (stages?.completedServices || 0), color: '#3b82f6' },
    { label: 'RM', val: stages?.pendingRmHandover || 0, color: '#0ea5e9' },
    { label: 'Won', val: stages?.closedDeals || 0, color: '#10b981' },
  ];
  const maxVal = Math.max(1, ...items.map((i) => i.val));

  return (
    <div className="flex items-end justify-between gap-2.5 h-36 pt-5 px-1">
      {items.map((item) => {
        const pct = Math.max(item.val > 0 ? 12 : 4, Math.round((item.val / maxVal) * 100));
        return (
          <div key={item.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
            <span className="text-xs font-extrabold text-slate-800 font-mono">{item.val}</span>
            <div className="w-full max-w-[36px] bg-slate-100 rounded-t-lg flex items-end overflow-hidden h-full">
              <div
                className="w-full rounded-t-lg transition-all duration-500"
                style={{ height: `${pct}%`, backgroundColor: item.color }}
                title={`${item.label}: ${item.val} deals`}
              />
            </div>
            <span className="text-[11px] font-semibold text-slate-500">{item.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function KpiCard({ label, value, sub, icon: Icon, tone = 'slate', onClick }) {
  const tones = {
    slate: 'bg-white border-slate-200 text-slate-900',
    emerald: 'bg-emerald-50/60 border-emerald-200 text-emerald-800',
    indigo: 'bg-indigo-50/60 border-indigo-200 text-indigo-800',
    amber: 'bg-amber-50/60 border-amber-200 text-amber-800',
    rose: 'bg-rose-50/60 border-rose-200 text-rose-800',
    blue: 'bg-blue-50/60 border-blue-200 text-blue-800',
  };
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border p-4 shadow-2xs transition ${tones[tone] || tones.slate} ${
        onClick ? 'cursor-pointer hover:shadow-xs' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider opacity-75 truncate">{label}</span>
        {Icon && <Icon className="w-4 h-4 opacity-70 shrink-0" />}
      </div>
      <div className="text-xl sm:text-2xl font-extrabold mt-1.5 font-mono tabular-nums truncate">{value}</div>
      {sub && <div className="text-[11px] opacity-75 mt-1 truncate">{sub}</div>}
    </div>
  );
}

export default function SectorDashboard({ currentUser, onNavigateTab, onOpenDossier }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [teamViewTab, setTeamViewTab] = useState('sales'); // 'sales' | 'pipeline' | 'leads'
  const [selectedMonth, setSelectedMonth] = useState(() =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7)
  );

  const fetchMetrics = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/dashboard/sector-metrics', {
        params: { month: selectedMonth },
      });
      setData(res.data);
    } catch (err) {
      console.error('Failed to load sector metrics:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics, currentUser?.id, currentUser?.role]);

  useEffect(() => {
    const handler = () => fetchMetrics();
    window.addEventListener('app_refresh_all', handler);
    return () => window.removeEventListener('app_refresh_all', handler);
  }, [fetchMetrics]);

  if (loading && !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
        Loading {currentUser?.role} performance dashboard...
      </div>
    );
  }

  if (!data) return null;

  const fmtInr = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-extrabold text-sm flex items-center justify-center shadow-sm shrink-0">
            {(currentUser?.fullName || 'U')
              .split(' ')
              .filter(Boolean)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase())
              .join('')}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                Welcome back, {(currentUser?.fullName || 'User').split(' ')[0]}!
              </h2>
              {data.isLeader && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase tracking-wide">
                  <Crown className="w-3 h-3" /> Team Leader
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Business performance overview for{' '}
              {selectedMonth === 'ALL'
                ? 'All Time'
                : new Date(`${selectedMonth}-01T00:00:00`).toLocaleDateString('en-IN', {
                    month: 'long',
                    year: 'numeric',
                  })}{' '}
              ({currentUser?.role})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {loading && data && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading...</span>
            </span>
          )}
          {data.role === 'BDM' && (
            <>
              <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <input
                  type="month"
                  disabled={loading}
                  value={selectedMonth === 'ALL' ? '' : selectedMonth}
                  onChange={(e) => {
                    if (e.target.value) setSelectedMonth(e.target.value);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer disabled:opacity-50"
                  title="Select Month"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    setSelectedMonth((prev) =>
                      prev === 'ALL'
                        ? new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7)
                        : 'ALL'
                    )
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer disabled:opacity-50 ${
                    selectedMonth === 'ALL'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  All Time
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab?.('lms')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700 transition cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" /> LMS
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.('pipeline')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 transition cursor-pointer"
              >
                <Briefcase className="w-3.5 h-3.5" /> CRM
              </button>
            </>
          )}
          <button
            type="button"
            onClick={fetchMetrics}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 1. BDM SECTOR DASHBOARD (VISUAL ANALYTICS + TEAM LEADER VIEW) */}
      {data.role === 'BDM' && data.sales && (
        <>
          {/* Row 1: 4 Soft-Tinted KPI Cards with Progress Bars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Target (shows Team Target for Leaders, Personal Target for Members) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5" style={{ background: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 70%)', borderColor: '#bfdbfe' }}>
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#2563eb' }}>
                  <Target className="w-5 h-5" />
                </div>
                <div className="text-right min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#1d4ed8' }}>
                    {data.isLeader && data.teamSummary ? 'Total Team Target' : 'Sales Target'}
                  </div>
                  <div className="text-xl font-extrabold text-slate-900 font-mono tabular-nums truncate">
                    {fmtInr(data.isLeader && data.teamSummary ? data.teamSummary.teamTarget : data.sales.target)}
                  </div>
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: '#dbeafe' }}>
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, (data.isLeader && data.teamSummary ? data.teamSummary.teamPercent : data.sales.progressPercent) || 0)}%`,
                        backgroundColor: '#2563eb',
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-bold font-mono" style={{ color: '#1d4ed8' }}>
                    {data.isLeader && data.teamSummary ? data.teamSummary.teamPercent : data.sales.progressPercent}%
                  </span>
                </div>
                {data.isLeader && data.teamSummary && (
                  <div className="text-[10px] font-medium text-blue-700/80 flex items-center justify-between">
                    <span>My Target: <strong className="font-mono">{fmtInr(data.sales.target)}</strong></span>
                    <span>{data.teamSummary.memberCount} members</span>
                  </div>
                )}
              </div>
            </div>

            {/* Achieved (shows Team Achieved for Leaders, Personal Achieved for Members) */}
            <div className="rounded-2xl border bg-white p-4 shadow-2xs space-y-2.5" style={{ background: 'linear-gradient(135deg, #ecfdf5 0%, #ffffff 70%)', borderColor: '#a7f3d0' }}>
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#059669' }}>
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="text-right min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#047857' }}>
                    {data.isLeader && data.teamSummary ? 'Total Team Achieved' : 'Achieved'}
                  </div>
                  <div className="text-xl font-extrabold font-mono tabular-nums truncate" style={{ color: '#064e3b' }}>
                    {fmtInr(data.isLeader && data.teamSummary ? data.teamSummary.teamAchieved : data.sales.achievement)}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium" style={{ color: '#047857' }}>
                {data.isLeader && data.teamSummary ? (
                  <>
                    <span>My Achieved: <strong className="font-mono">{fmtInr(data.sales.achievement)}</strong></span>
                    <span className="font-mono font-bold">{data.teamSummary.teamPercent}%</span>
                  </>
                ) : (
                  <>
                    <span>This month: <strong className="font-mono">{fmtInr(data.sales.monthAchievement)}</strong></span>
                    <span className="font-mono font-bold">{data.sales.progressPercent}%</span>
                  </>
                )}
              </div>
            </div>

            {/* Total Deals */}
            <div
              onClick={() => onNavigateTab?.('pipeline')}
              className="rounded-2xl border bg-white p-4 shadow-2xs space-y-2.5 cursor-pointer hover:shadow-xs transition"
              style={{ background: 'linear-gradient(135deg, #f5f3ff 0%, #ffffff 70%)', borderColor: '#ddd6fe' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#7c3aed' }}>
                  <Briefcase className="w-5 h-5" />
                </div>
                <div className="text-right min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#6d28d9' }}>Total Deals</div>
                  <div className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
                    {data.sales.totalDeals}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium" style={{ color: '#6d28d9' }}>
                <span>Active: <strong>{data.sales.activeDeals}</strong></span>
                <span>Avg: <strong className="font-mono">{fmtInr(data.sales.avgDealSize)}</strong></span>
              </div>
            </div>

            {/* Leads Converted / Active */}
            <div
              onClick={() => onNavigateTab?.('lms')}
              className="rounded-2xl border bg-white p-4 shadow-2xs space-y-2.5 cursor-pointer hover:shadow-xs transition"
              style={{ background: 'linear-gradient(135deg, #fffbeb 0%, #ffffff 70%)', borderColor: '#fde68a' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#f59e0b' }}>
                  <Users className="w-5 h-5" />
                </div>
                <div className="text-right min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#b45309' }}>Active Leads</div>
                  <div className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
                    {data.lms?.activeLeads ?? 0}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium" style={{ color: '#92400e' }}>
                <span>Converted: <strong>{data.lms?.convertedLeads ?? 0}</strong></span>
                <span className="font-mono font-bold">{data.lms?.conversionRate ?? 0}% conv.</span>
              </div>
            </div>
          </div>

          {/* Row 2: 2 Spacious Visual Analytics Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Lead Status Donut */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Lead Status Overview</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('lms')}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  Details <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <LeadDonutChart
                hot={data.lms?.hotCount || 0}
                warm={data.lms?.warmCount || 0}
                lost={data.lms?.lostCount || 0}
                converted={data.lms?.convertedLeads || 0}
                pendingFollowups={data.lms?.pendingFollowups || 0}
                totalFunnelValue={data.lms?.totalFunnelValue || 0}
                hotFunnelValue={data.lms?.hotFunnelValue || 0}
                warmFunnelValue={data.lms?.warmFunnelValue || 0}
                lostFunnelValue={data.lms?.lostFunnelValue || 0}
                convertedFunnelValue={data.lms?.convertedFunnelValue || 0}
                pendingFollowupsFunnelValue={data.lms?.pendingFollowupsFunnelValue || 0}
                fmtInr={fmtInr}
              />
            </div>

            {/* Weekly Performance Trend */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Performance Trend</h3>
                <span className="text-xs text-slate-400 font-medium">This Month (Hover for details)</span>
              </div>
              <WeeklyTrendChart weeks={data.weeklyTrend} fmtInr={fmtInr} />
            </div>
          </div>

          {/* Row 3: Target Progress & Quick Stats (2 spacious columns) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Monthly Target Progress Radial Gauge */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                <h3 className="text-base font-bold text-slate-900">Monthly Target Progress</h3>
              </div>
              <TargetRadialGauge
                achieved={data.sales.achievement}
                target={data.sales.target}
                percent={data.sales.progressPercent}
                fmtInr={fmtInr}
              />
            </div>

            {/* Quick Pipeline Stats */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Quick Pipeline Stats</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('pipeline')}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  Open CRM <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-2.5 text-sm">
                {[
                  { label: 'Accounts Queue', val: (data.stages.pendingAccounts || 0) + (data.stages.accountsRejected || 0), icon: CreditCard, cls: 'bg-amber-50 text-amber-600', tab: 'pipeline' },
                  { label: 'Legal Scrutiny', val: (data.stages.pendingLegal || 0) + (data.stages.legalRejected || 0), icon: Scale, cls: 'bg-indigo-50 text-indigo-600', tab: 'pipeline' },
                  { label: 'In Operations', val: (data.stages.inOperations || 0) + (data.stages.completedServices || 0), icon: Cog, cls: 'bg-blue-50 text-blue-600', tab: 'pipeline' },
                ].map((row) => {
                  const Icon = row.icon;
                  return (
                    <div
                      key={row.label}
                      onClick={() => onNavigateTab?.(row.tab)}
                      className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 hover:bg-slate-50 cursor-pointer transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${row.cls}`}>
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="text-slate-700 font-medium truncate">{row.label}</span>
                      </div>
                      <span className="font-mono font-extrabold text-slate-900 text-base">{row.val}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Row 3.25: Monthly Prospects Target (BDM: 40) / Monthly Meetings Target (Leader: 150) */}
          {data.prospectTarget && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                    <Target className="w-4.5 h-4.5 text-emerald-700" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900">{data.prospectTarget.label}</h3>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-mono">
                        {data.prospectTarget.month}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {data.prospectTarget.type === 'MEETINGS'
                        ? 'Includes both Meetings & Conference Calls (preserved even if released)'
                        : 'Qualified Docs & Meeting proof leads (preserved even if released)'}
                    </p>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-xl font-extrabold font-mono text-slate-900">
                    {data.prospectTarget.achieved}{' '}
                    <span className="text-sm font-semibold text-slate-400">/ {data.prospectTarget.target}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-700">
                    {data.prospectTarget.remaining === 0
                      ? 'Target Achieved!'
                      : `${data.prospectTarget.remaining} remaining`}
                  </div>
                </div>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    data.prospectTarget.percent >= 100
                      ? 'bg-emerald-600'
                      : data.prospectTarget.percent >= 60
                        ? 'bg-blue-600'
                        : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, data.prospectTarget.percent)}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                {data.prospectTarget.type === 'MEETINGS' ? (
                  <div className="flex items-center gap-4">
                    <span>
                      Meetings: <strong className="font-mono text-slate-900">{data.prospectTarget.breakdown?.meetings ?? 0}</strong>
                    </span>
                    <span>
                      Conference Calls: <strong className="font-mono text-slate-900">{data.prospectTarget.breakdown?.conferenceCalls ?? 0}</strong>
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-4">
                    <span>
                      Docs Collected: <strong className="font-mono text-slate-900">{data.prospectTarget.breakdown?.docs ?? 0}</strong>
                    </span>
                    <span>
                      Meetings: <strong className="font-mono text-slate-900">{data.prospectTarget.breakdown?.meetings ?? 0}</strong>
                    </span>
                  </div>
                )}
                <span className="font-mono font-bold text-slate-900">{data.prospectTarget.percent}%</span>
              </div>
            </div>
          )}

          {/* Row 3.5: Branch-Wise Weekly & Monthly Incentive Breakdown */}
          {data.incentives && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Trophy className="w-4 h-4 text-amber-500" />
                    <h3 className="text-sm font-bold text-slate-900">Weekly & Monthly Incentive Summary</h3>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded border bg-teal-50 text-teal-800 border-teal-200">
                      {data.incentives.branch} Branch
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Salary: <strong className="font-mono text-slate-800">{fmtInr(data.incentives.salary)}</strong>
                    {data.incentives.isSalaryDerived ? ' (Target ÷ 4)' : ''} • Weekly Bracket:{' '}
                    <strong className="text-slate-700">{data.incentives.weeklyBracket}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2">
                  <span className="text-[11px] font-semibold text-emerald-800">Total Earned Incentive:</span>
                  <span className="text-base font-extrabold font-mono text-emerald-700">
                    {fmtInr(data.incentives.totalIncentive)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Monthly Incentive Card */}
                <div className="lg:col-span-4 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Monthly Incentive
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        data.incentives.monthly?.incentiveAmount > 0
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      {data.incentives.monthly?.slabQualified}
                    </span>
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">This Month Achieved</span>
                      <span className="font-mono font-bold text-slate-900">
                        {fmtInr(data.incentives.monthly?.achievement)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Base Target (Salary × 4)</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {fmtInr(data.incentives.monthly?.baseTarget4x)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Excess Above 4×</span>
                      <span className="font-mono font-semibold text-indigo-700">
                        {fmtInr(data.incentives.monthly?.excessOver4x)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-slate-200">
                      <span className="font-bold text-slate-800">Monthly Incentive</span>
                      <span className="font-mono font-extrabold text-emerald-700 text-sm">
                        {fmtInr(data.incentives.monthly?.incentiveAmount)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Week-wise Incentive Table */}
                <div className="lg:col-span-8 overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs min-w-[520px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-2 px-3">Week</th>
                        <th className="py-2 px-3 text-right">Achieved</th>
                        <th className="py-2 px-3 text-right">Slab A (5%)</th>
                        <th className="py-2 px-3 text-right">Slab B (7%)</th>
                        <th className="py-2 px-3 text-center">Qualified Slab</th>
                        <th className="py-2 px-3 text-right">Incentive</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.incentives.weekly || []).map((w) => (
                        <tr key={w.label} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-bold text-slate-900">{w.label}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-slate-800">
                            {fmtInr(w.achievement)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-500">
                            {fmtInr(w.targetA)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-500">
                            {fmtInr(w.targetB)}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                w.slabCode === 'SLAB_B'
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : w.slabCode === 'SLAB_A'
                                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                    : 'bg-slate-100 text-slate-500 border-slate-200'
                              }`}
                            >
                              {w.slabQualified}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                            {fmtInr(w.incentiveAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 border-t border-slate-200 font-bold">
                        <td colSpan={5} className="py-2 px-3 text-right text-slate-700">
                          Total Weekly Incentive
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-700">
                          {fmtInr(data.incentives.totalWeeklyIncentive)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Row 4: Team Leader Performance Details (Full Width when Leader) */}
          {data.isLeader && Array.isArray(data.teamPerformance) && data.teamPerformance.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <h3 className="text-sm font-bold text-slate-900">Team Performance Details</h3>
                    </div>
                    {data.teamSummary && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {data.teamSummary.memberCount} members (including you) • Team Total:{' '}
                        <strong className="text-slate-800 font-mono">{fmtInr(data.teamSummary.teamAchieved)}</strong> /{' '}
                        <span className="font-mono">{fmtInr(data.teamSummary.teamTarget)}</span> ({data.teamSummary.teamPercent}%)
                      </p>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 self-start sm:self-auto">
                    {[
                      { id: 'sales', label: 'Sales' },
                      { id: 'pipeline', label: 'Deals' },
                      { id: 'leads', label: 'Leads' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTeamViewTab(t.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                          teamViewTab === t.id
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-bold">
                        <th className="py-2 pr-3">Member</th>
                        {teamViewTab === 'sales' && (
                          <>
                            <th className="py-2 px-2 text-right">Target</th>
                            <th className="py-2 px-2 text-right">Achieved</th>
                            <th className="py-2 px-2 text-center">%</th>
                            <th className="py-2 pl-2 text-right">Status</th>
                          </>
                        )}
                        {teamViewTab === 'pipeline' && (
                          <>
                            <th className="py-2 px-2 text-center">Total Deals</th>
                            <th className="py-2 px-2 text-center">Remaining Deals</th>
                            <th className="py-2 px-2 text-right">Remaining Amount</th>
                            <th className="py-2 pl-2 text-right">Total Deals Amount</th>
                          </>
                        )}
                        {teamViewTab === 'leads' && (
                          <>
                            <th className="py-2 px-2 text-center">Total Leads</th>
                            <th className="py-2 px-2 text-center">Hot</th>
                            <th className="py-2 px-2 text-center">Won</th>
                            <th className="py-2 px-2 text-center">Overdue F/U</th>
                            <th className="py-2 pl-2 text-right">Total Funnel Value</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.teamPerformance.map((m) => (
                        <tr
                          key={m.id}
                          className={m.isSelf ? 'bg-blue-50/50 hover:bg-blue-50/80' : 'hover:bg-slate-50'}
                        >
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                                {(m.fullName || 'U').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                                  <span>{m.fullName}</span>
                                  {m.isSelf && (
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 border border-blue-200">
                                      You
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          {teamViewTab === 'sales' && (
                            <>
                              <td className="py-2.5 px-2 text-right font-mono text-slate-600">{fmtInr(m.target)}</td>
                              <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900">{fmtInr(m.achieved)}</td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-800">{m.percent}%</td>
                              <td className="py-2.5 pl-2 text-right">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                    m.status === 'Target Hit'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                      : m.status === 'On Track'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {m.status}
                                </span>
                              </td>
                            </>
                          )}
                          {teamViewTab === 'pipeline' && (
                            <>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-900">{m.totalDeals}</td>
                              <td className="py-2.5 px-2 text-center font-mono text-amber-700 font-bold">{m.remainingDealsCount ?? 0}</td>
                              <td className="py-2.5 px-2 text-right font-mono text-amber-700 font-bold">{fmtInr(m.remainingDealsAmount || 0)}</td>
                              <td className="py-2.5 pl-2 text-right font-mono text-emerald-700 font-bold">{fmtInr(m.totalDealsAmount || 0)}</td>
                            </>
                          )}
                          {teamViewTab === 'leads' && (
                            <>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-900">{m.totalLeads}</td>
                              <td className="py-2.5 px-2 text-center font-mono text-emerald-700 font-bold">{m.hotLeads}</td>
                              <td className="py-2.5 px-2 text-center font-mono text-blue-700 font-bold">{m.convertedLeads}</td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold">
                                <span className={m.pendingFollowups > 0 ? 'text-rose-600' : 'text-slate-400'}>
                                  {m.pendingFollowups}
                                </span>
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono font-bold text-slate-900">
                                {fmtInr(m.totalFunnelValue || 0)}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          {/* Row 5: Top Services & Stage Breakdown (2 spacious columns) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Top Performing Services */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Top Services</h3>
                <span className="text-xs text-slate-400 font-medium">By Net Value</span>
              </div>
              {!data.topServices || data.topServices.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">No services logged yet.</p>
              ) : (
                <div className="space-y-3.5">
                  {data.topServices.map((svc, idx) => {
                    const barColors = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#0ea5e9'];
                    return (
                      <div key={svc.name} className="space-y-1.5 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 truncate">{svc.name}</span>
                          <span className="font-mono font-bold text-slate-900 shrink-0">
                            {fmtInr(svc.revenue)}{' '}
                            <span className="text-xs text-slate-400 font-normal">{svc.share}%</span>
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(4, svc.share)}%`, backgroundColor: barColors[idx % barColors.length] }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pipeline Stage Chart */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
              <h3 className="text-base font-bold text-slate-900">Stage Breakdown</h3>
              <StageBarChart stages={data.stages} />
            </div>
          </div>

          {/* Row 6: Recent Deals */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Recent Deals</h3>
              <button
                type="button"
                onClick={() => onNavigateTab?.('pipeline')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
              >
                View All <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {(!data.recentDeals || data.recentDeals.length === 0) ? (
              <p className="text-xs text-slate-500">No deals logged yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {data.recentDeals.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => onOpenDossier?.(d.id)}
                    className="p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 hover:border-slate-300 cursor-pointer transition text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-slate-500">{d.dealCode}</span>
                      {d.isBalanceCollection && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-bold">
                          Balance Rcvd
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-slate-900 truncate">{d.companyName}</div>
                    <div className="font-mono font-extrabold text-emerald-700 text-sm">
                      {fmtInr(d.isBalanceCollection ? d.collectedInMonth : d.totalAmount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* 2. ACCOUNTS SECTOR DASHBOARD */}
      {data.role === 'ACCOUNTS' && data.summary && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard
              label="Total Verified Volume"
              value={fmtInr(data.summary.totalVerifiedAmount)}
              sub={`${data.summary.verifiedPaymentsCount} verified payments • ${data.summary.verifiedDealsCount} deals`}
              icon={CreditCard}
              tone="emerald"
            />
            <KpiCard
              label="This Month Verified"
              value={fmtInr(data.summary.monthVerifiedAmount)}
              sub={`${data.summary.monthVerifiedCount} tranches • Today: ${fmtInr(data.summary.todayVerifiedAmount)} (${data.summary.todayVerifiedCount})`}
              icon={Calendar}
              tone="indigo"
            />
            <KpiCard
              label="Pending Verification Queue"
              value={data.summary.pendingInitialCount + data.summary.pendingBalanceCount}
              sub={`Initial: ${data.summary.pendingInitialCount} • Balance Tranches: ${data.summary.pendingBalanceCount}`}
              icon={Clock}
              tone="amber"
              onClick={() => onNavigateTab?.('accounts-pending')}
            />
            <KpiCard
              label="Discrepancies Returned"
              value={data.summary.discrepanciesReturnedCount}
              sub="Sent back to BDM for correction"
              icon={AlertTriangle}
              tone={data.summary.discrepanciesReturnedCount > 0 ? 'rose' : 'slate'}
              onClick={() => onNavigateTab?.('accounts-pending')}
            />
          </div>

          {data.myOps && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Assigned MSME / GST Operations Tasks</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('operations')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                >
                  <span>Open Operations</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <KpiCard label="Total Assigned" value={data.myOps.totalAssigned} icon={Cog} />
                <KpiCard label="Pending" value={data.myOps.pending} tone="amber" icon={Clock} />
                <KpiCard label="In Progress" value={data.myOps.inProgress} tone="blue" icon={TrendingUp} />
                <KpiCard label="Completed" value={data.myOps.completed} tone="emerald" icon={CheckCircle2} />
              </div>
            </div>
          )}
        </>
      )}

      {/* 3. LEGAL SECTOR DASHBOARD */}
      {data.role === 'LEGAL' && data.summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <KpiCard
            label="Total Deals Scrutinized"
            value={data.summary.totalScrutinizedCount}
            sub={`This month: ${data.summary.monthClearedCount} • Today: ${data.summary.todayClearedCount}`}
            icon={Scale}
            tone="emerald"
          />
          <KpiCard
            label="Pending Scrutiny Queue"
            value={data.summary.pendingScrutinyCount}
            sub="Awaiting legal compliance review"
            icon={Clock}
            tone="amber"
            onClick={() => onNavigateTab?.('legal-pending')}
          />
          <KpiCard
            label="Signed Agreements"
            value={data.summary.signedAgreementsCount}
            sub={`${data.summary.awaitingAgreementCount} cleared deals awaiting agreement upload`}
            icon={FileCheck2}
            tone="indigo"
            onClick={() => onNavigateTab?.('legal-signed')}
          />
          <KpiCard
            label="Deficiencies & Ops Returns"
            value={data.summary.deficienciesReturnedCount}
            sub={`Returned from Ops (history): ${data.summary.returnedFromOpsCount}`}
            icon={AlertTriangle}
            tone={data.summary.deficienciesReturnedCount > 0 ? 'rose' : 'slate'}
            onClick={() => onNavigateTab?.('legal-pending')}
          />
        </div>
      )}

      {/* 4. OPERATIONS MANAGER SECTOR DASHBOARD */}
      {data.role === 'OPERATIONS' && data.isOpsManager && data.summary && (
        <OpsManagerVisualDashboard
          data={data}
          onNavigateTab={onNavigateTab}
          onOpenDossier={onOpenDossier}
        />
      )}

      {/* 5. OPERATIONS MEMBER SECTOR DASHBOARD */}
      {data.role === 'OPERATIONS' && !data.isOpsManager && data.summary && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard
              label="Total Assigned Tasks"
              value={data.summary.totalAssigned}
              sub={`Completion Rate: ${data.summary.completionRate}%`}
              icon={Cog}
              tone="indigo"
              onClick={() => onNavigateTab?.('operations')}
            />
            <KpiCard
              label="Pending / In Progress"
              value={data.summary.pendingCount + data.summary.inProgressCount}
              sub={`Pending: ${data.summary.pendingCount} • In Progress: ${data.summary.inProgressCount}`}
              icon={Clock}
              tone="amber"
              onClick={() => onNavigateTab?.('operations')}
            />
            <KpiCard
              label="Completed Services"
              value={data.summary.completedCount}
              sub={`This month: ${data.summary.monthCompletedCount} • Today: ${data.summary.todayCompletedCount}`}
              icon={CheckCircle2}
              tone="emerald"
            />
            <KpiCard
              label="Overdue / Due Today"
              value={data.summary.overdueCount}
              sub={`Due today: ${data.summary.dueTodayCount}`}
              icon={AlertTriangle}
              tone={data.summary.overdueCount > 0 ? 'rose' : 'slate'}
            />
          </div>

          {Array.isArray(data.recentCompleted) && data.recentCompleted.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Recently Completed Services</h3>
              <div className="space-y-2">
                {data.recentCompleted.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{s.serviceName}</div>
                      <div className="text-[11px] text-slate-500 truncate">{s.dealCode} • {s.companyName}</div>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                      {s.completedAt ? new Date(s.completedAt).toLocaleDateString('en-IN') : 'Completed'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* 6. RM SECTOR DASHBOARD */}
      {data.role === 'RM' && data.summary && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard
              label="Pending RM Handover"
              value={data.summary.pendingHandoverCount}
              sub="Ready for client handover & closure"
              icon={Send}
              tone="amber"
              onClick={() => onNavigateTab?.('rm')}
            />
            <KpiCard
              label="Completed / Closed Deals"
              value={data.summary.closedDealsCount}
              sub={`This month: ${data.summary.monthClosedCount} • Today: ${data.summary.todayClosedCount}`}
              icon={CheckCircle2}
              tone="emerald"
            />
            <KpiCard
              label="Handover Completion Rate"
              value={`${data.summary.handoverRate}%`}
              sub="Closed vs total RM-stage deals"
              icon={TrendingUp}
              tone="indigo"
            />
            <KpiCard
              label="Total Closed Deal Value"
              value={fmtInr(data.summary.totalClosedValue)}
              sub="Completed & handed-over portfolio"
              icon={Briefcase}
            />
          </div>

          {/* Legal Scrutiny Summary Card */}
          {data.legalScrutiny && (
            <div
              onClick={() => document.getElementById('rm-legal-queue-table')?.scrollIntoView({ behavior: 'smooth' })}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3 cursor-pointer hover:border-indigo-300 transition"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">Legal Scrutiny</h3>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/70">
                  <div className="text-[10px] font-bold uppercase text-indigo-700">Pending</div>
                  <div className="text-xl font-extrabold font-mono text-indigo-900 mt-0.5">
                    {data.legalScrutiny.pendingCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-600">Forwarded</div>
                  <div className="text-xl font-extrabold font-mono text-slate-900 mt-0.5">
                    {data.legalScrutiny.forwardedCount}
                  </div>
                </div>
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between text-slate-600">
                  <span>With Agreement: <strong className="text-emerald-700">{data.legalScrutiny.withAgreementCount}</strong></span>
                  <span>Without: <strong className="text-amber-700">{data.legalScrutiny.withoutAgreementCount}</strong></span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${data.legalScrutiny.agreementPct}%`, backgroundColor: '#10b981' }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Pending RM Handover Files */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Pending RM Files ({data.pendingDeals?.length || 0})</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab?.('rm')}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
              >
                Open RM Queue <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[650px]">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px] bg-slate-50/60">
                    <th className="py-2 px-3">Deal Code</th>
                    <th className="py-2 px-3">Client Company</th>
                    <th className="py-2 px-3">BDM</th>
                    <th className="py-2 px-3">Services</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.pendingDeals || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No pending RM files right now.
                      </td>
                    </tr>
                  ) : (
                    (data.pendingDeals || []).map((deal) => (
                      <tr key={deal.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{deal.dealCode}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{deal.client?.companyName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{deal.bdm?.fullName || 'N/A'}</td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-[220px] truncate">
                          {(deal.services || []).map((s) => s.serviceName).filter(Boolean).join(', ') || 'N/A'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                          ₹{Number(deal.totalAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => onOpenDossier?.(deal.id)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-900 hover:text-white rounded text-[11px] font-semibold transition cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recently Completed / Closed RM Deals */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Completed / Closed Deals ({data.summary.closedDealsCount})</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[650px]">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px] bg-slate-50/60">
                    <th className="py-2 px-3">Deal Code</th>
                    <th className="py-2 px-3">Client Company</th>
                    <th className="py-2 px-3">BDM</th>
                    <th className="py-2 px-3">Services</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.completedDeals || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No completed deals yet.
                      </td>
                    </tr>
                  ) : (
                    (data.completedDeals || []).map((deal) => (
                      <tr key={deal.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{deal.dealCode}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{deal.client?.companyName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{deal.bdm?.fullName || 'N/A'}</td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-[220px] truncate">
                          {(deal.services || []).map((s) => s.serviceName).filter(Boolean).join(', ') || 'N/A'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                          ₹{Number(deal.totalAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => onOpenDossier?.(deal.id)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-900 hover:text-white rounded text-[11px] font-semibold transition cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          {/* Deals Currently in Legal Scrutiny */}
          {data.legalScrutiny && (
            <div id="rm-legal-queue-table" className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-purple-600" />
                <span>Deals Currently in Legal Scrutiny ({data.legalScrutiny.pendingDeals?.length || 0})</span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[700px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px] bg-slate-50/60">
                      <th className="py-2 px-3">Deal Code</th>
                      <th className="py-2 px-3">Client Company</th>
                      <th className="py-2 px-3">BDM</th>
                      <th className="py-2 px-3">Legal Counsel</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                      <th className="py-2 px-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.legalScrutiny.pendingDeals || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          No deals currently pending in Legal Scrutiny.
                        </td>
                      </tr>
                    ) : (
                      (data.legalScrutiny.pendingDeals || []).map((deal) => {
                        const preCrmPayment = Array.isArray(deal.payments)
                          ? deal.payments.find((p) => p.trancheNumber === 0)
                          : null;
                        const isPreCrmDeal = Boolean(preCrmPayment);
                        return (
                          <tr
                            key={deal.id}
                            className={
                              isPreCrmDeal
                                ? 'bg-amber-50/70 hover:bg-amber-50 border-l-4 border-l-amber-500'
                                : 'hover:bg-slate-50'
                            }
                          >
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>{deal.dealCode}</span>
                                {isPreCrmDeal && (
                                  <span
                                    className="text-[9px] font-sans font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                                    title={`Remaining Payment • Already Collected: ₹${Math.round(Number(preCrmPayment?.amount || 0)).toLocaleString('en-IN')}`}
                                  >
                                    Remaining Payment
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-800">{deal.client?.companyName}</td>
                            <td className="py-2.5 px-3 text-slate-600">{deal.bdm?.fullName}</td>
                            <td className="py-2.5 px-3 text-slate-600">
                              {deal.assignedLegalUser?.fullName || 'Adv. Ananya Roy (Legal)'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                              ₹{Number(deal.totalAmount || 0).toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => onOpenDossier?.(deal.id)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-900 hover:text-white rounded text-[11px] font-semibold transition cursor-pointer"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
