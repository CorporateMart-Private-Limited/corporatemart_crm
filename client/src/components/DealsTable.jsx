import React from 'react';
import {
  FileText,
  Building,
  User,
  AlertCircle,
  Clock,
  ChevronRight,
  IndianRupee,
  Pencil,
} from 'lucide-react';

export const STAGE_CONFIG = {
  STAGE_01_PAYMENT_RECEIVED: { label: '01. Payment Recv', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  STAGE_02_DOCUMENTS_COLLECTED: { label: '02. Docs Collected', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  STAGE_04_ACCOUNTS_VERIFICATION: { label: '04. Accounts Queue', color: 'bg-amber-50 text-amber-800 border-amber-200 font-medium' },
  STAGE_04_ACCOUNTS_REJECTED: { label: '04. Accounts Discrepancy', color: 'bg-rose-50 text-rose-800 border-rose-200 font-medium' },
  STAGE_05_LEGAL_VERIFICATION: { label: '05. Legal Scrutiny', color: 'bg-indigo-50 text-indigo-800 border-indigo-200 font-medium' },
  STAGE_05_LEGAL_REJECTED: { label: '05. Legal Deficiency', color: 'bg-rose-50 text-rose-800 border-rose-200 font-medium' },
  STAGE_06_OPERATIONS_PROCESSING: { label: '06. Operations Filing', color: 'bg-sky-50 text-sky-800 border-sky-200 font-medium' },
  STAGE_07_SERVICE_COMPLETED: { label: '07. Service Completed', color: 'bg-emerald-50 text-emerald-800 border-emerald-200 font-medium' },
  STAGE_08_FINAL_DOCS_DELIVERED: { label: '08. Delivered', color: 'bg-teal-50 text-teal-800 border-teal-200 font-medium' },
  STAGE_09_RM_HANDOVER: { label: '09. RM Handover', color: 'bg-purple-50 text-purple-800 border-purple-200 font-medium' },
  CLOSED: { label: 'Closed (Success)', color: 'bg-slate-100 text-slate-700 border-slate-200 font-medium' },
};

export default function DealsTable({
  deals,
  onSelectDeal,
  onCollectBalance,
  onEditDeal,
  currentUser,
  loading,
  pagination,
  onPageChange,
  onLimitChange,
  dateFilter,
}) {
  const hasDateFilter = Boolean(dateFilter?.date || dateFilter?.year || dateFilter?.month);
  const matchesDateFilter = (rawDate) => {
    if (!hasDateFilter) return true;
    if (!rawDate) return false;
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return false;
    const key = parsed.toLocaleDateString('en-CA');
    if (dateFilter.date) return key === dateFilter.date;
    if (dateFilter.year && key.slice(0, 4) !== dateFilter.year) return false;
    if (dateFilter.month && key.slice(5, 7) !== dateFilter.month) return false;
    return true;
  };
  const periodLabel = dateFilter?.date
    ? 'Selected Day'
    : dateFilter?.month
      ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(dateFilter.month) - 1] || 'This Month'}`
      : 'This Year';
  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-500 shadow-sm">
        <Clock className="w-6 h-6 animate-spin mx-auto mb-2 text-slate-400" />
        <span className="text-xs">Loading records...</span>
      </div>
    );
  }

  if (!deals || deals.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-500 shadow-sm">
        <FileText className="w-8 h-8 mx-auto mb-2 text-slate-300" />
        <h3 className="text-sm font-semibold text-slate-800">No deals in this queue</h3>
        <p className="text-xs text-slate-500 mt-1">Switch queues or create a new deal entry.</p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse min-w-[760px] lg:min-w-0 lg:table-fixed">
          <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] uppercase font-bold text-slate-500 tracking-wider">
            <tr>
              <th className="py-3 px-3 font-bold lg:w-[17%]">Deal Code</th>
              <th className="py-3 px-3 font-bold lg:w-[22%]">Client Company</th>
              <th className="py-3 px-3 font-bold lg:w-[19%]">Services Scope</th>
              <th className="py-3 px-3 font-bold lg:w-[17%]">Financials</th>
              <th className="py-3 px-3 font-bold lg:w-[13%]">Status</th>
              <th className="py-3 px-3 text-right font-bold lg:w-[12%]">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {deals.map((deal) => {
              const isAdminRejected =
                deal.stage === 'STAGE_04_ACCOUNTS_REJECTED' &&
                deal.isAccountsVerified &&
                deal.isLegalVerified;
              const stageConf = isAdminRejected
                ? { label: 'Admin Rejected', color: 'bg-amber-50 text-amber-800 border-amber-300' }
                : STAGE_CONFIG[deal.stage] || {
                    label: deal.stage,
                    color: 'bg-slate-100 text-slate-700 border-slate-200',
                  };

              const pending = Math.round(Number(deal.pendingAmount || 0));
              const pendingBalanceTranchesSum = Array.isArray(deal.payments)
                ? deal.payments
                    .filter((p) => p.trancheNumber > 1 && p.status === 'PENDING_VERIFICATION')
                    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
                : 0;
              const unsubmittedPending = Math.max(0, pending - Math.round(pendingBalanceTranchesSum));
              const isRejected = deal.stage.includes('REJECTED');
              const preCrmPayment = Array.isArray(deal.payments)
                ? deal.payments.find((p) => p.trancheNumber === 0)
                : null;
              const isPreCrmDeal = Boolean(preCrmPayment);
              const periodCollected = hasDateFilter
                ? Math.round(
                    (Array.isArray(deal.payments) ? deal.payments : [])
                      .filter(
                        (p) =>
                          p.status === 'VERIFIED' &&
                          p.trancheNumber !== 0 &&
                          matchesDateFilter(p.paymentDate)
                      )
                      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
                  )
                : 0;
              const isPrevMonthRemaining =
                hasDateFilter && !matchesDateFilter(deal.createdAt) && periodCollected > 0;

              return (
                <tr
                  key={deal.id}
                  onClick={() => onSelectDeal(deal.id)}
                  className={`cursor-pointer transition-colors ${
                    isPreCrmDeal
                      ? 'bg-amber-50/60 hover:bg-amber-50 border-l-4 border-l-amber-500'
                      : isPrevMonthRemaining
                        ? 'bg-indigo-50/60 hover:bg-indigo-50 border-l-4 border-l-indigo-500'
                        : 'hover:bg-slate-50/80'
                  }`}
                >
                  {/* Deal Code & BDM (Strict 2-Line Rhythm) */}
                  <td className="py-3.5 px-3 align-middle">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 text-xs inline-block">
                        {deal.dealCode}
                      </span>
                      {isPreCrmDeal && (
                        <span
                          className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                          title={`Remaining Payment • Already Collected: ₹${Math.round(Number(preCrmPayment?.amount || 0)).toLocaleString('en-IN')}`}
                        >
                          Remaining Payment
                        </span>
                      )}
                      {isPrevMonthRemaining && (
                        <span
                          className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-300"
                          title={`Remaining amount collected in ${periodLabel} from a previous month deal`}
                        >
                          Prev Month • Remaining
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-1">
                      <span>BDM:</span>
                      <span className="font-semibold text-slate-800">
                        {(deal.bdm?.fullName || 'N/A').replace(/\s*\(BDM\)/gi, '')}
                      </span>
                      {deal.coBdms && deal.coBdms.length > 0 && (
                        <span
                          className="text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded-full cursor-help whitespace-nowrap"
                          title={`Co-BDMs: ${deal.coBdms.map((b) => b.fullName).join(', ')}`}
                        >
                          +{deal.coBdms.length} co-BDM{deal.coBdms.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                    {deal.createdAt && (
                      <div className="text-[10px] text-slate-400 font-mono mt-1">
                        Created: {new Date(deal.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </div>
                    )}
                  </td>

                  {/* Company & Client */}
                  <td className="py-3.5 px-3 align-middle max-w-[230px]">
                    <div className="font-bold text-slate-900 text-sm flex items-start gap-1.5">
                      <Building className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <span className="break-words">{deal.client.companyName}</span>
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-1 font-medium">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-700">{deal.client.clientName}</span>
                      <span>•</span>
                      <span className="font-mono">{deal.client.phone}</span>
                    </div>
                  </td>

                  {/* Services */}
                  <td className="py-3.5 px-3 align-middle max-w-[220px]">
                    <div className="flex flex-wrap gap-1.5">
                      {deal.services?.map((s, idx) => (
                        <span
                          key={s.id || idx}
                          className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80 font-medium break-words"
                        >
                          {s.serviceName}
                        </span>
                      ))}
                    </div>
                  </td>

                  {/* Financials */}
                  <td className="py-3.5 px-3 align-middle">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-semibold text-slate-500">Deal:</span>
                      <span className="font-extrabold text-slate-900 text-sm sm:text-base font-mono tabular-nums">
                        ₹{Math.round(Number(deal.totalAmount || 0)).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        <span className="text-[10px] text-emerald-600 font-medium">Recv:</span>
                        <span className="font-mono tabular-nums font-bold">₹{Math.round(Number(deal.amountReceived || 0)).toLocaleString('en-IN')}</span>
                      </span>

                      {pending > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                          <span className="text-[10px] text-amber-700 font-medium">Due:</span>
                          <span className="font-mono tabular-nums font-bold">₹{pending.toLocaleString('en-IN')}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-[10px] font-bold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded">
                          ✓ Settled
                        </span>
                      )}
                    </div>

                    {isPrevMonthRemaining && (
                      <div className="mt-1.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-800 bg-indigo-100/80 px-2 py-0.5 rounded-md border border-indigo-300">
                          <span className="text-[10px] text-indigo-700 font-semibold">{periodLabel} Collected:</span>
                          <span className="font-mono tabular-nums">₹{periodCollected.toLocaleString('en-IN')}</span>
                        </span>
                      </div>
                    )}

                    {deal.receivingAccount && (
                      <div className="mt-1.5 text-xs text-slate-500 flex items-center gap-1.5 truncate max-w-full" title={deal.receivingAccount}>
                        <span className="text-slate-400 shrink-0">🏦</span>
                        <span className="truncate">{deal.receivingAccount}</span>
                      </div>
                    )}
                  </td>

                  {/* Current Stage */}
                  <td className="py-3.5 px-3 align-middle">
                    <div className="inline-flex flex-col items-start gap-1 max-w-full">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border font-semibold ${stageConf.color}`}
                      >
                        {isRejected && <AlertCircle className="w-3 h-3 text-rose-600 shrink-0" />}
                        <span>{stageConf.label}</span>
                      </span>
                      {pending > 0 && (
                        deal.payments?.some((p) => p.status === 'PENDING_VERIFICATION') ? (
                          <span className="inline-flex items-center gap-1.5 text-[10px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-300 font-bold">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
                            <span>Bal Verify Pending</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[10px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200 font-medium">
                            Part Payment
                          </span>
                        )
                      )}
                    </div>
                    {deal.currentDiscrepancy && (
                      <div className="text-[11px] text-rose-600 mt-1 max-w-full font-medium truncate" title={deal.currentDiscrepancy}>
                        Query: {deal.currentDiscrepancy}
                      </div>
                    )}
                  </td>

                  {/* Action */}
                  <td className="py-3.5 px-3 text-right align-middle">
                    <div className="flex flex-wrap items-center gap-1.5 justify-end">
                      {(currentUser?.role === 'BDM' || currentUser?.role === 'ADMIN') && onEditDeal && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditDeal(deal);
                          }}
                          className={`h-8 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 transition-colors shadow-2xs ${
                            deal.stage.includes('REJECTED')
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                          }`}
                          title={deal.stage.includes('REJECTED') ? 'Edit deal details, fix discrepancies, and re-submit' : 'Edit deal details'}
                        >
                          <Pencil className={`w-3.5 h-3.5 ${deal.stage.includes('REJECTED') ? 'text-rose-700' : 'text-slate-600'}`} />
                          <span>{deal.stage.includes('REJECTED') ? 'Edit & Resubmit' : 'Edit'}</span>
                        </button>
                      )}

                      {(currentUser?.role === 'BDM' || currentUser?.role === 'ADMIN') && unsubmittedPending > 0 && onCollectBalance && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onCollectBalance(deal);
                          }}
                          className="h-8 px-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-lg border border-amber-300 text-xs font-bold inline-flex items-center gap-1 transition-colors shadow-2xs"
                          title="Collect balance payment and submit proof to Accounts"
                        >
                          <IndianRupee className="w-3.5 h-3.5 text-amber-700" />
                          <span>Collect Balance</span>
                        </button>
                      )}
                      {(currentUser?.role === 'BDM' || currentUser?.role === 'ADMIN') && pending > 0 && unsubmittedPending <= 0 && (
                        <span
                          className="h-8 px-2.5 bg-amber-50/70 text-amber-800 rounded-lg border border-amber-200 text-[11px] font-semibold inline-flex items-center"
                          title="Full balance has been submitted and is awaiting Accounts verification"
                        >
                          Balance Pending Verification
                        </span>
                      )}

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDeal(deal.id);
                        }}
                        className="h-8 px-2.5 bg-white hover:bg-slate-100 text-slate-800 rounded-lg border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors shadow-2xs"
                      >
                        <span>View</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      {pagination && pagination.total > 0 && (
        <div className="bg-white border-t border-slate-200 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2 flex-wrap">
            <span>
              Showing{' '}
              <strong className="text-slate-900">
                {(pagination.page - 1) * pagination.limit + 1}
              </strong>{' '}
              to{' '}
              <strong className="text-slate-900">
                {Math.min(pagination.page * pagination.limit, pagination.total)}
              </strong>{' '}
              of <strong className="text-slate-900">{pagination.total}</strong> deals
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => onPageChange && onPageChange(pagination.page - 1)}
              disabled={pagination.page <= 1}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium transition"
            >
              Previous
            </button>

            {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
              .filter((p) => {
                return p === 1 || p === pagination.totalPages || Math.abs(p - pagination.page) <= 1;
              })
              .map((p, idx, arr) => {
                const prev = arr[idx - 1];
                return (
                  <React.Fragment key={p}>
                    {prev && p - prev > 1 && (
                      <span className="px-1 text-slate-400">...</span>
                    )}
                    <button
                      onClick={() => onPageChange && onPageChange(p)}
                      className={`w-7 h-7 rounded-lg font-semibold transition ${
                        p === pagination.page
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {p}
                    </button>
                  </React.Fragment>
                );
              })}

            <button
              onClick={() => onPageChange && onPageChange(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium transition"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
