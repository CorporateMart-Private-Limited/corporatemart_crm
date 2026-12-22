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
} from 'lucide-react';
import api from '../lib/api';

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

  const fetchMetrics = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/dashboard/sector-metrics');
      setData(res.data);
    } catch (err) {
      console.error('Failed to load sector metrics:', err);
    } finally {
      setLoading(false);
    }
  }, []);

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
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
            {currentUser?.fullName} — Performance Dashboard
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live sector metrics and operational performance overview ({currentUser?.role})
          </p>
        </div>
        <button
          type="button"
          onClick={fetchMetrics}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Metrics</span>
        </button>
      </div>

      {/* 1. BDM SECTOR DASHBOARD */}
      {data.role === 'BDM' && data.sales && (
        <>
          {/* Sales Target vs Achievement */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard label="Sales Target" value={fmtInr(data.sales.target)} sub="Assigned monthly target" icon={Target} />
            <KpiCard
              label="Total Achievement"
              value={fmtInr(data.sales.achievement)}
              sub={`${data.sales.progressPercent}% of target • This month: ${fmtInr(data.sales.monthAchievement)}`}
              icon={TrendingUp}
              tone="emerald"
            />
            <KpiCard
              label="Remaining to Target"
              value={fmtInr(data.sales.pending)}
              sub={`${data.sales.totalDeals} total deals (${data.sales.closedWonDeals} closed)`}
              icon={Clock}
              tone="amber"
            />
            <KpiCard
              label="Avg Deal Size (Net)"
              value={fmtInr(data.sales.avgDealSize)}
              sub={`${data.sales.activeDeals} active deals in pipeline`}
              icon={Briefcase}
              tone="indigo"
              onClick={() => onNavigateTab?.('pipeline')}
            />
          </div>

          {/* LMS Funnel & Conversion */}
          {data.lms && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">LMS Funnel & Lead Conversion</h3>
                  <p className="text-xs text-slate-500">Lead pipeline health, follow-ups, and conversion rate</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('lms')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                >
                  <span>Open LMS</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <KpiCard
                  label="LMS Funnel Value"
                  value={fmtInr(data.lms.totalFunnelValue)}
                  sub={`Hot: ${fmtInr(data.lms.hotFunnelValue)} • Warm: ${fmtInr(data.lms.warmFunnelValue)}`}
                  icon={TrendingUp}
                  tone="indigo"
                />
                <KpiCard
                  label="Total / Active Leads"
                  value={`${data.lms.totalLeads} / ${data.lms.activeLeads}`}
                  sub={`Hot: ${data.lms.hotCount} • Warm: ${data.lms.warmCount} • Lost: ${data.lms.lostCount}`}
                  icon={Users}
                />
                <KpiCard
                  label="Lead Conversion Rate"
                  value={`${data.lms.conversionRate}%`}
                  sub={`${data.lms.convertedLeads} leads converted (Closed Won)`}
                  icon={CheckCircle2}
                  tone="emerald"
                />
                <KpiCard
                  label="Pending Follow-ups"
                  value={data.lms.pendingFollowups}
                  sub={`${data.lms.meetingsScheduled} meetings scheduled`}
                  icon={AlertTriangle}
                  tone={data.lms.pendingFollowups > 0 ? 'rose' : 'slate'}
                />
              </div>
            </div>
          )}

          {/* CRM Stage Breakdown & Recent Deals */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">CRM Deal Stage Breakdown</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('pipeline')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  <span>View CRM</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {[
                  { label: 'Accounts Queue', val: data.stages.pendingAccounts },
                  { label: 'Accounts Returned', val: data.stages.accountsRejected },
                  { label: 'Legal Scrutiny', val: data.stages.pendingLegal },
                  { label: 'Legal Deficiency', val: data.stages.legalRejected },
                  { label: 'In Operations', val: data.stages.inOperations },
                  { label: 'Services Completed', val: data.stages.completedServices },
                  { label: 'RM Handover', val: data.stages.pendingRmHandover },
                  { label: 'Closed Won', val: data.stages.closedDeals },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
                    <span className="text-slate-600 font-medium truncate">{item.label}</span>
                    <span className="font-mono font-bold text-slate-900 ml-2">{item.val}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Recent Deals</h3>
              {(!data.recentDeals || data.recentDeals.length === 0) ? (
                <p className="text-xs text-slate-500">No deals logged yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.recentDeals.map((d) => (
                    <div
                      key={d.id}
                      onClick={() => onOpenDossier?.(d.id)}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{d.companyName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{d.dealCode} • {d.stage}</div>
                      </div>
                      <div className="font-mono font-bold text-slate-900 shrink-0">{fmtInr(d.totalAmount)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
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
              onClick={() => onNavigateTab?.('accounts')}
            />
            <KpiCard
              label="Discrepancies Returned"
              value={data.summary.discrepanciesReturnedCount}
              sub="Sent back to BDM for correction"
              icon={AlertTriangle}
              tone={data.summary.discrepanciesReturnedCount > 0 ? 'rose' : 'slate'}
              onClick={() => onNavigateTab?.('accounts')}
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
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard
              label="Total Active Services"
              value={data.summary.totalServices}
              sub={`Unassigned Queue: ${data.summary.unassignedCount}`}
              icon={Cog}
              tone="indigo"
              onClick={() => onNavigateTab?.('operations')}
            />
            <KpiCard
              label="In Progress / Pending"
              value={data.summary.inProgressCount + data.summary.pendingCount}
              sub={`Pending: ${data.summary.pendingCount} • In Progress: ${data.summary.inProgressCount}`}
              icon={Clock}
              tone="amber"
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
              sub={`Due today: ${data.summary.dueTodayCount} • Returned to Legal: ${data.summary.returnedToLegalCount}`}
              icon={AlertTriangle}
              tone={data.summary.overdueCount > 0 ? 'rose' : 'slate'}
            />
          </div>

          {Array.isArray(data.specialistBreakdown) && data.specialistBreakdown.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Specialist Workload & Completion</h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('operations')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                >
                  <span>Manage Allocation</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="py-2 px-3">Specialist</th>
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 px-3 text-right">Pending</th>
                      <th className="py-2 px-3 text-right">In Progress</th>
                      <th className="py-2 px-3 text-right">Completed</th>
                      <th className="py-2 px-3 text-right">Overdue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.specialistBreakdown.map((sp) => (
                      <tr key={sp.name} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-semibold text-slate-900">{sp.name}</td>
                        <td className="py-2 px-3 text-right font-mono">{sp.total}</td>
                        <td className="py-2 px-3 text-right font-mono text-amber-700">{sp.pending}</td>
                        <td className="py-2 px-3 text-right font-mono text-blue-700">{sp.inProgress}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">{sp.completed}</td>
                        <td className="py-2 px-3 text-right font-mono text-rose-700">{sp.overdue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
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
            label="Closed Deals"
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
      )}
    </div>
  );
}
