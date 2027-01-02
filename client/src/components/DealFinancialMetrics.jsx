import React from 'react';
import { IndianRupee, Building2, Percent } from 'lucide-react';

export const RECEIVING_ACCOUNTS = [
  'Corporatemart private limited',
  'CM Services',
  'Tendermart private limited',
  'Corporatemart Advisory Private Limited',
];

export const NON_GST_ACCOUNTS = [
  'tendermart private limited',
  'cm services',
  'corporatemart advisory',
  'corporatemart advisory private limited',
];

export const isNonGstAccount = (accountName) =>
  NON_GST_ACCOUNTS.includes(String(accountName || '').trim().toLowerCase());

export const calculateGst = (val, accountName = null) => {
  if (isNonGstAccount(accountName)) return 0;
  const num = parseFloat(val) || 0;
  return Math.round(num * 0.18);
};

export default function DealFinancialMetrics({
  standardAmount = 0,
  dealAmount = 0,
  receivedAmount = 0,
  pendingAmount = 0,
  receivingAccount = null,
  compact = false,
  className = '',
  onEditDealAmount = null,
  gstAmount = null,
  disbursementPercentage = null,
}) {
  const numStandard = Math.round(parseFloat(standardAmount) || 0);
  const numDeal = Math.round(parseFloat(dealAmount) || 0);
  const numReceived = Math.round(parseFloat(receivedAmount) || 0);
  const numPending = Math.round(parseFloat(pendingAmount) || 0);
  const nonGst = isNonGstAccount(receivingAccount);
  const effectiveGst = nonGst
    ? 0
    : gstAmount !== null && gstAmount !== undefined
      ? Number(gstAmount)
      : calculateGst(numDeal);
  const hasDisbursement =
    disbursementPercentage !== null &&
    disbursementPercentage !== undefined &&
    String(disbursementPercentage).trim() !== '';

  return (
    <div className={`space-y-3 ${className}`}>
      {(receivingAccount || hasDisbursement) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-lg">
          {receivingAccount ? (
            <div className="flex items-center gap-2 text-slate-700 font-medium">
              <Building2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Receiving Account:</span>
              <strong className="text-slate-900 font-semibold">{receivingAccount}</strong>
            </div>
          ) : (
            <div />
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded border ${
                hasDisbursement
                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                  : 'bg-white text-slate-500 border-slate-200'
              }`}
            >
              <Percent className="w-3 h-3" />
              Disbursement: {hasDisbursement ? `Yes (${String(disbursementPercentage).trim()})` : 'No'}
            </span>
            {receivingAccount && (
              <span className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded border ${nonGst ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-white text-slate-700 border-slate-200'}`}>
                {nonGst ? 'Non-GST Account' : 'Designated Account'}
              </span>
            )}
          </div>
        </div>
      )}

      <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs`}>
        {/* 1. Deal Amount */}
        <div className="p-3.5 bg-white border border-slate-200 rounded-xl shadow-xs">
          <div className="flex items-center justify-between">
            <div className="text-slate-500 font-semibold text-[11px] uppercase tracking-wider">
              Deal Amount
            </div>
            {onEditDealAmount && (
              <button
                type="button"
                onClick={onEditDealAmount}
                className="text-[10px] text-indigo-600 hover:text-indigo-800 font-bold underline cursor-pointer"
                title="Edit deal amount"
              >
                Edit
              </button>
            )}
          </div>
          <div className={`${compact ? 'text-base' : 'text-lg'} font-bold text-slate-900 mt-1`}>
            ₹{numDeal.toLocaleString('en-IN')}
          </div>
        </div>

        {/* 3. Received Amount */}
        <div className="p-3.5 bg-emerald-50/40 border border-emerald-200/70 rounded-xl shadow-xs">
          <div className="text-emerald-800 font-semibold text-[11px] uppercase tracking-wider">
            Received Amount
          </div>
          <div className={`${compact ? 'text-base' : 'text-lg'} font-bold text-emerald-700 mt-1`}>
            ₹{numReceived.toLocaleString('en-IN')}
          </div>
        </div>

        {/* 4. Pending Amount */}
        <div className="p-3.5 bg-amber-50/40 border border-amber-200/70 rounded-xl shadow-xs">
          <div className="text-amber-800 font-semibold text-[11px] uppercase tracking-wider">
            Pending Amount
          </div>
          <div className={`${compact ? 'text-base' : 'text-lg'} font-bold text-amber-700 mt-1`}>
            ₹{numPending.toLocaleString('en-IN')}
          </div>
        </div>
      </div>
    </div>
  );
}
