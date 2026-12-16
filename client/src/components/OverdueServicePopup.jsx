import React from 'react';
import {
  AlertTriangle,
  Clock,
  Building2,
  X,
  ArrowRight,
  Calendar,
} from 'lucide-react';

/**
 * Pop-up notification for overdue Operations services assigned to an Operation Member
 * or self-assigned to the Operation Manager.
 */
export default function OverdueServicePopup({
  services = [],
  isManager = false,
  onSelectService,
  onViewAllOverdue,
  onClose,
}) {
  if (!services || services.length === 0) return null;

  const sortedServices = [...services].sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
  const totalOverdue = sortedServices.length;

  return (
    <div
      role="alert"
      className="fixed top-16 right-4 sm:right-6 z-50 max-w-md w-[92vw] sm:w-[420px] bg-white rounded-xl shadow-2xl border border-rose-200 overflow-hidden animate-in fade-in slide-in-from-top-3"
    >
      {/* Top Urgent Accent Line */}
      <div className="h-1.5 bg-rose-600" />

      {/* Header */}
      <div className="px-4 py-3 bg-rose-50/70 border-b border-rose-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 leading-tight">
                Overdue Service Alert
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                {totalOverdue} Overdue
              </span>
            </div>
            <p className="text-[11px] text-slate-600 truncate mt-0.5">
              {isManager
                ? 'Self-assigned service(s) past target deadline'
                : 'Assigned service(s) past target deadline'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Dismiss notification"
          className="p-1 text-slate-400 hover:text-slate-700 hover:bg-rose-100/70 rounded-lg transition shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Overdue Services List */}
      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
        {sortedServices.map((svc) => {
          const overdueDays = Math.abs(svc.daysLeft ?? 0);
          const targetDateLabel = svc.targetCompletionDate
            ? new Date(svc.targetCompletionDate).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : 'N/A';

          return (
            <button
              key={svc.id}
              type="button"
              onClick={() => onSelectService?.(svc)}
              className="w-full text-left px-4 py-3 hover:bg-rose-50/40 transition flex items-start justify-between gap-3 group"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-[11px] font-bold text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                    {svc.dealCode}
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    Overdue by {overdueDays}d
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-900 truncate group-hover:text-rose-700 transition">
                  {svc.serviceName}
                </div>

                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1 truncate">
                    <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{svc.companyName}</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0 text-slate-500">
                    <Calendar className="w-3 h-3 text-slate-400" />
                    {targetDateLabel}
                  </span>
                </div>
              </div>

              <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-rose-600 group-hover:translate-x-0.5 transition shrink-0 mt-1" />
            </button>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition"
        >
          Dismiss
        </button>
        <button
          type="button"
          onClick={() => onViewAllOverdue?.(sortedServices[0])}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs flex items-center gap-1.5 transition"
        >
          {isManager ? 'Open My Overdue' : 'Filter Overdue'}
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
