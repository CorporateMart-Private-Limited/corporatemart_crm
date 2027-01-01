import React, { useState, useEffect, useRef } from 'react';
import {
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Eye,
  FileText,
  Percent,
  Check,
  RotateCcw,
  IndianRupee,
  Clock,
  UserCheck,
  User,
  Users,
  Edit2,
  Edit3,
  Save,
  X,
  FileCheck2,
  AlertTriangle,
  MessageSquare,
  ShieldCheck,
  Download,
  Search,
  Calendar,
  Building2,
  ChevronDown,
  ChevronUp,
  Trash2,
} from 'lucide-react';
import api from '../lib/api';
import { toast } from '../context/ToastContext';
import DealFinancialMetrics, { calculateGst } from './DealFinancialMetrics';
import { exportAccountsPaymentsToCsv } from '../lib/exportCsv';
import PortalLoader from './PortalLoader';
import CoiExtractedCard from './CoiExtractedCard';

const COMMON_DISCREPANCY_REASONS = [
  'Bank statement credit not reflecting for this UTR reference',
  'Amount received does not match the logged CRM value',
  'TDS deducted without proper Form 16A or advance intimation',
  'GSTIN is inactive / cancelled on the GST portal',
  'Payment receipt / screenshot is unreadable or cropped',
  'Company PAN number mismatch or photo blurry/unreadable',
  'Cheque realization is still pending with the bank',
];

const getLocalDateKey = (dateValue) => {
  if (!dateValue) return '';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-CA');
};

const getAccountsRequestDateKey = (deal) =>
  getLocalDateKey(deal?.bdmHandoverAt || deal?.createdAt);

export default function AccountsWorkbench({ currentUser, queueTab, onQueueTabChange, onRefreshParent, onOpenDossier }) {
  const [deals, setDeals] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [activeQueueTab, setActiveQueueTab] = useState(queueTab || 'pending'); // 'pending' | 'forwarded'
  const fetchSeqRef = useRef(0);
  const isFirstSearchRef = useRef(true);
  const [queueSearch, setQueueSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [discrepancyNote, setDiscrepancyNote] = useState('');
  const [approvalNotes, setApprovalNotes] = useState('Payment, UTR, and PAN verified in bank statement & MCA.');
  const [previewDoc, setPreviewDoc] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Transaction Remark state
  const [transactionRemark, setTransactionRemark] = useState('');
  const [savingRemark, setSavingRemark] = useState(false);

  // PAN Verification & Editing state
  const [isEditingPan, setIsEditingPan] = useState(false);
  const [panInput, setPanInput] = useState('');
  const [savingPan, setSavingPan] = useState(false);
  const [isEditingGstin, setIsEditingGstin] = useState(false);
  const [gstinInput, setGstinInput] = useState('');
  const [savingGstin, setSavingGstin] = useState(false);
  const [verifyingPan, setVerifyingPan] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [activeDashboardMetric, setActiveDashboardMetric] = useState(null); // null | 'total' | 'received' | 'pending'
  const [invoiceConfirmModal, setInvoiceConfirmModal] = useState(null);

  const isDealPendingInAccounts = (d) => {
    if (!d) return false;
    return Boolean(
      d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION' ||
      d.stage === 'STAGE_04_ACCOUNTS_REJECTED' ||
      !d.isAccountsVerified ||
      d.payments?.some((p) => p.status === 'PENDING_VERIFICATION')
    );
  };

  const dateFilteredDeals = selectedDate
    ? deals.filter((d) => getAccountsRequestDateKey(d) === selectedDate)
    : deals;
  const pendingDeals = dateFilteredDeals.filter(isDealPendingInAccounts);
  const forwardedDeals = dateFilteredDeals.filter((d) => !isDealPendingInAccounts(d));

  const accountsFinancialStats = dateFilteredDeals.reduce(
    (acc, d) => {
      const total = Number(d.totalAmount || 0);
      const received = Number(d.amountReceived || 0);
      const pending = Number(d.pendingAmount || 0);
      acc.totalAmount += total;
      acc.receivedAmount += received;
      acc.pendingAmount += pending;
      if (received > 0) acc.receivedCount += 1;
      if (pending > 0) acc.pendingCount += 1;
      return acc;
    },
    { totalAmount: 0, receivedAmount: 0, pendingAmount: 0, receivedCount: 0, pendingCount: 0 }
  );

  const dashboardMetricDeals =
    activeDashboardMetric === 'received'
      ? [...dateFilteredDeals]
          .filter((d) => Number(d.amountReceived || 0) > 0)
          .sort((a, b) => Number(b.amountReceived || 0) - Number(a.amountReceived || 0))
      : activeDashboardMetric === 'pending'
        ? [...dateFilteredDeals]
            .filter((d) => Number(d.pendingAmount || 0) > 0)
            .sort((a, b) => Number(b.pendingAmount || 0) - Number(a.pendingAmount || 0))
        : activeDashboardMetric === 'total'
          ? [...dateFilteredDeals].sort((a, b) => Number(b.totalAmount || 0) - Number(a.totalAmount || 0))
          : [];
  const normalizedQueueSearch = queueSearch.trim().toLowerCase();
  const matchesQueueSearch = (d) => {
    if (!normalizedQueueSearch) return true;
    return (
      d.client?.companyName?.toLowerCase().includes(normalizedQueueSearch) ||
      d.dealCode?.toLowerCase().includes(normalizedQueueSearch) ||
      d.bdm?.fullName?.toLowerCase().includes(normalizedQueueSearch)
    );
  };
  const visibleQueueDeals = (activeQueueTab === 'forwarded' ? forwardedDeals : pendingDeals).filter(matchesQueueSearch);

  const fetchAccountsQueue = async (_targetPage = 1, targetTab = activeQueueTab) => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      const params = {
        roleFilter: 'ACCOUNTS',
        queueTab: targetTab,
        limit: 'all',
      };
      const dealsRes = await api.get('/deals', { params });
      if (seq !== fetchSeqRef.current) return;

      const fetchedDeals = dealsRes.data.deals || [];
      setDeals(fetchedDeals);
      setPage(1);
      setPagination({ page: 1, limit: fetchedDeals.length || 1, total: fetchedDeals.length, totalPages: 1 });

      const currentTabDeals = targetTab === 'forwarded'
        ? fetchedDeals.filter((d) => !isDealPendingInAccounts(d))
        : fetchedDeals.filter(isDealPendingInAccounts);

      if (currentTabDeals.length > 0) {
        if (selectedDeal) {
          const updated = currentTabDeals.find((d) => d.id === selectedDeal.id);
          setSelectedDeal(updated || currentTabDeals[0]);
        } else {
          setSelectedDeal(currentTabDeals[0]);
        }
      } else {
        setSelectedDeal(null);
      }
    } catch (err) {
      if (seq === fetchSeqRef.current) {
        console.error('Failed to load accounts queue:', err);
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (queueTab && queueTab !== activeQueueTab) {
      setActiveQueueTab(queueTab);
      setDeals([]);
      setSelectedDeal(null);
      setPage(1);
      fetchAccountsQueue(1, queueTab);
    }
  }, [queueTab]);

  useEffect(() => {
    fetchAccountsQueue(1, activeQueueTab); // account begin fetched

    const handleGlobalRefresh = () => {
      fetchAccountsQueue(page, activeQueueTab);
    };
    window.addEventListener('app_refresh_all', handleGlobalRefresh);
    return () => {
      window.removeEventListener('app_refresh_all', handleGlobalRefresh);
    };
  }, []);

  useEffect(() => {
    // Client-side search filters loaded deals immediately without refetching
    isFirstSearchRef.current = false;
  }, [queueSearch]);

  useEffect(() => {
    if (selectedDeal) {
      setTransactionRemark(selectedDeal.payments?.[0]?.narration || '');
      setPanInput(selectedDeal.client?.panNumber || '');
      setGstinInput(selectedDeal.client?.gstin || '');
      setIsEditingGstin(false);
      setIsEditingPan(false);
    }
  }, [selectedDeal?.id]);



  const handleApprove = async () => {
    if (!selectedDeal) return;
    try {
      setActionLoading(true);
      setFeedback(null);
      const res = await api.post(`/deals/${selectedDeal.id}/preview-invoice`, {});
      setInvoiceConfirmModal({
        mode: 'ACCOUNTS_VERIFY',
        paymentId: null,
        invoice: res.data?.invoice,
      });
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to generate invoice preview.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveWithoutInvoice = async () => {
    if (!selectedDeal) return;
    try {
      setActionLoading(true);
      setFeedback(null);
      const res = await api.post(`/deals/${selectedDeal.id}/accounts-verify`, {
        action: 'APPROVE',
        notes: approvalNotes,
        transactionRemark: transactionRemark.trim() || undefined,
        skipInvoice: true,
      });
      toast.success(
        res.data?.message || `Deal ${selectedDeal.dealCode} forwarded to Legal without invoice!`
      );
      await fetchAccountsQueue();
      onRefreshParent();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Verification failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmInvoiceAndForward = async () => {
    if (!selectedDeal || !invoiceConfirmModal) return;
    try {
      setActionLoading(true);
      setFeedback(null);
      if (invoiceConfirmModal.mode === 'ACCOUNTS_VERIFY') {
        const res = await api.post(`/deals/${selectedDeal.id}/accounts-verify`, {
          action: 'APPROVE',
          notes: approvalNotes,
          transactionRemark: transactionRemark.trim() || undefined,
        });
        toast.success(res.data?.message || `Deal ${selectedDeal.dealCode} approved and forwarded to Legal!`);
      } else {
        const res = await api.post(`/deals/${selectedDeal.id}/verify-balance-payment`, {
          paymentId: invoiceConfirmModal.paymentId,
          action: 'APPROVE',
          notes: 'Balance payment verified in bank account.',
          transactionRemark: transactionRemark.trim() || undefined,
        });
        toast.success(res.data?.message || 'Balance payment verified!');
      }
      setInvoiceConfirmModal(null);
      await fetchAccountsQueue();
      onRefreshParent();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Verification failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveTransactionRemark = async () => {
    if (!selectedDeal) return;
    try {
      setSavingRemark(true);
      setFeedback(null);
      await api.patch(`/deals/${selectedDeal.id}/transaction-remark`, {
        transactionRemark,
      });
      toast.success('Transaction remark updated successfully for accounts records!');
      await fetchAccountsQueue();
      onRefreshParent?.();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update transaction remark.');
    } finally {
      setSavingRemark(false);
    }
  };

  const handleSavePan = async () => {
    if (!selectedDeal || !panInput.trim()) return;
    try {
      setSavingPan(true);
      setFeedback(null);
      await api.patch(`/deals/${selectedDeal.id}/pan`, {
        panNumber: panInput.trim().toUpperCase(),
      });
      toast.success(`Company PAN updated to ${panInput.trim().toUpperCase()}`);
      setIsEditingPan(false);
      await fetchAccountsQueue();
      onRefreshParent?.();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update PAN number.');
    } finally {
      setSavingPan(false);
    }
  };

  const handleSaveGstin = async () => {
    if (!selectedDeal) return;
    const formatted = gstinInput.trim().toUpperCase();
    if (formatted && formatted !== 'NA' && formatted.length !== 15) {
      toast.warning('Enter a 15-character GSTIN, "NA", or leave blank.');
      return;
    }
    try {
      setSavingGstin(true);
      setFeedback(null);
      await api.patch(`/deals/${selectedDeal.id}/gstin`, { gstin: formatted });
      toast.success(`Client GSTIN updated to ${formatted || 'Blank'}`);
      setIsEditingGstin(false);
      await fetchAccountsQueue();
      onRefreshParent?.();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update GSTIN number.');
    } finally {
      setSavingGstin(false);
    }
  };

  const handleVerifyPanDocument = async (docId, isVerified) => {
    try {
      setVerifyingPan(true);
      setFeedback(null);
      await api.patch(`/documents/${docId}/verify`, {
        isVerified,
        deficiencyNotes: isVerified ? null : 'Flagged during accounts verification',
      });
      if (isVerified) {
        toast.success('Company PAN document verified by Accounts!');
      } else {
        toast.warning('PAN verification status updated.');
      }
      await fetchAccountsQueue();
      onRefreshParent?.();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to verify PAN document.');
    } finally {
      setVerifyingPan(false);
    }
  };

  const handleReject = async () => {
    if (!selectedDeal || !discrepancyNote.trim()) return;
    try {
      setActionLoading(true);
      setFeedback(null);
      await api.post(`/deals/${selectedDeal.id}/accounts-verify`, {
        action: 'REJECT',
        notes: discrepancyNote.trim(),
      });
      toast.warning(`Deal ${selectedDeal.dealCode} returned to BDM for correction.`);
      setDiscrepancyNote('');
      await fetchAccountsQueue();
      onRefreshParent();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Rejection failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleVerifyBalancePayment = async (action, paymentId, options = {}) => {
    if (!selectedDeal) return;
    const { skipInvoice = false } = options;
    if (action === 'REJECT' && !discrepancyNote.trim()) {
      toast.warning('Please select or enter a discrepancy reason before rejecting.');
      return;
    }
    try {
      setActionLoading(true);
      setFeedback(null);
      if (action === 'APPROVE') {
        if (skipInvoice) {
          const res = await api.post(`/deals/${selectedDeal.id}/verify-balance-payment`, {
            paymentId,
            action: 'APPROVE',
            notes: 'Balance payment verified in bank account.',
            transactionRemark: transactionRemark.trim() || undefined,
            skipInvoice: true,
          });
          toast.success(res.data?.message || 'Balance payment verified without invoice!');
          await fetchAccountsQueue();
          onRefreshParent();
          return;
        }
        const res = await api.post(`/deals/${selectedDeal.id}/preview-invoice`, { paymentId });
        setInvoiceConfirmModal({
          mode: 'BALANCE_VERIFY',
          paymentId,
          invoice: res.data?.invoice,
        });
        return;
      }
      await api.post(`/deals/${selectedDeal.id}/verify-balance-payment`, {
        paymentId,
        action,
        notes: discrepancyNote.trim(),
      });
      toast.warning('Payment rejected.');
      setDiscrepancyNote('');
      await fetchAccountsQueue();
      onRefreshParent();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to verify balance payment.');
    } finally {
      setActionLoading(false);
    }
  };

  const handlePreviewDoc = async (docId) => {
    try {
      const res = await api.get(`/documents/${docId}/signed-url`);
      setPreviewDoc(res.data);
    } catch (err) {
      toast.error('Failed to generate preview link: ' + (err.response?.data?.error || err.message));
    }
  };

  const handleExportAccountsExcel = async () => {
    const baseFilteredDeals = activeDashboardMetric
      ? dashboardMetricDeals.filter(matchesQueueSearch)
      : visibleQueueDeals;

    if (!baseFilteredDeals || baseFilteredDeals.length === 0) {
      toast.warning('No accounts deals match the current filter to export.');
      return;
    }

    const filterLabel =
      activeDashboardMetric === 'pending'
        ? 'Pending_Amount'
        : activeDashboardMetric === 'received'
          ? 'Received_Amount'
          : activeDashboardMetric === 'total'
            ? 'Total_Deals'
            : activeQueueTab === 'forwarded'
              ? 'Forwarded_Deals'
              : 'Pending_Queue';
    const dateSuffix = selectedDate ? `_${selectedDate}` : '';
    const fileName = `Accounts_${filterLabel}${dateSuffix}_Report.xlsx`;

    try {
      setExportingExcel(true);
      const filePaths = [];
      baseFilteredDeals.forEach((d) => {
        (d.payments || []).forEach((p) => {
          if (p.paymentProofUrl) filePaths.push(p.paymentProofUrl);
        });
        (d.documents || []).forEach((doc) => {
          if (doc.documentType === 'PAYMENT_PROOF' && doc.fileUrl) {
            filePaths.push(doc.fileUrl);
          }
        });
      });

      let signedUrlMap = {};
      if (filePaths.length > 0) {
        const res = await api.post('/documents/signed-urls', {
          filePaths,
          expiresIn: 604800, // 7 days
        });
        signedUrlMap = res.data?.urls || {};
      }

      exportAccountsPaymentsToCsv(baseFilteredDeals, signedUrlMap, fileName);
      toast.success(`Exported ${baseFilteredDeals.length} filtered deal(s) to ${fileName}!`);
    } catch (err) {
      console.error('Export accounts Excel error:', err);
      toast.error('Failed to export Accounts Excel report.');
    } finally {
      setExportingExcel(false);
    }
  };

  const pendingAmount = selectedDeal ? Number(selectedDeal.pendingAmount) : 0;
  const paymentProofDocs = (selectedDeal?.documents || []).filter((d) => d.documentType === 'PAYMENT_PROOF');
  const paymentProofDoc = paymentProofDocs[0];
  const companyPanDoc = selectedDeal?.documents?.find(
    (d) => d.documentType === 'COMPANY_PAN' || (d.documentType === 'KYC_PAN' && d.title?.toLowerCase().includes('pan'))
  );
  const pendingBalancePayments = (selectedDeal?.payments || []).filter(
    (p) => p.status === 'PENDING_VERIFICATION' && p.trancheNumber > 1
  );
  const firstPayment = selectedDeal?.payments?.[0];

  if (loading && deals.length === 0) {
    return (
      <PortalLoader
        title="Loading Accounts Verification Desk"
        subtitle="Fetching payment tranches, receipts, and deal dossiers..."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Workbench Header */}
      <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-1.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
              <CreditCard className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 tracking-tight">Accounts Verification Desk</h2>
              <p className="text-xs text-slate-500">
                Stage 04: Verify bank receipts, PAN details, transaction remarks & validate GST
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">
            {deals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION').length} Awaiting Verification
          </div>
          {deals.some((d) => d.stage === 'STAGE_04_ACCOUNTS_REJECTED') && (
            <div className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {deals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_REJECTED').length} Discrepancies
            </div>
          )}
          <button
            type="button"
            onClick={handleExportAccountsExcel}
            disabled={exportingExcel || deals.length === 0}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingExcel ? 'Exporting...' : 'Export Excel'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center justify-between border ${feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedback.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
        >
          <span>{feedback.message}</span>
          <button onClick={() => setFeedback(null)} className="font-bold ml-2">✕</button>
        </div>
      )}

      {/* Accounts Financial Dashboard */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setActiveDashboardMetric((prev) => (prev === 'total' ? null : 'total'))}
            className={`text-left p-4 rounded-xl border transition shadow-xs cursor-pointer ${
              activeDashboardMetric === 'total'
                ? 'bg-slate-900 text-white border-slate-900 ring-2 ring-slate-900/15'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-bold uppercase tracking-wider ${activeDashboardMetric === 'total' ? 'text-slate-300' : 'text-slate-500'}`}>
                Total Amount
              </span>
              <span className={`p-1.5 rounded-lg ${activeDashboardMetric === 'total' ? 'bg-white/10 text-white' : 'bg-slate-100 text-slate-700'}`}>
                <IndianRupee className="w-4 h-4" />
              </span>
            </div>
            <div className={`text-2xl font-extrabold mt-1.5 ${activeDashboardMetric === 'total' ? 'text-white' : 'text-slate-900'}`}>
              ₹{Math.round(accountsFinancialStats.totalAmount).toLocaleString('en-IN')}
            </div>
            <div className={`mt-1.5 flex items-center justify-between text-[11px] font-medium ${activeDashboardMetric === 'total' ? 'text-slate-300' : 'text-slate-500'}`}>
              <span>Across {dateFilteredDeals.length} deal{dateFilteredDeals.length === 1 ? '' : 's'}</span>
              <span className="inline-flex items-center gap-1 font-semibold">
                {activeDashboardMetric === 'total' ? 'Hide list' : 'View list'}
                {activeDashboardMetric === 'total' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveDashboardMetric((prev) => (prev === 'received' ? null : 'received'))}
            className={`text-left p-4 rounded-xl border transition shadow-xs cursor-pointer ${
              activeDashboardMetric === 'received'
                ? 'bg-emerald-700 text-white border-emerald-700 ring-2 ring-emerald-500/20'
                : 'bg-white border-emerald-200 hover:border-emerald-400'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-bold uppercase tracking-wider ${activeDashboardMetric === 'received' ? 'text-emerald-100' : 'text-emerald-700'}`}>
                Received Amount
              </span>
              <span className={`p-1.5 rounded-lg ${activeDashboardMetric === 'received' ? 'bg-white/15 text-white' : 'bg-emerald-50 text-emerald-700'}`}>
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className={`text-2xl font-extrabold mt-1.5 ${activeDashboardMetric === 'received' ? 'text-white' : 'text-emerald-700'}`}>
              ₹{Math.round(accountsFinancialStats.receivedAmount).toLocaleString('en-IN')}
            </div>
            <div className={`mt-1.5 flex items-center justify-between text-[11px] font-medium ${activeDashboardMetric === 'received' ? 'text-emerald-100' : 'text-slate-500'}`}>
              <span>{accountsFinancialStats.receivedCount} compan{accountsFinancialStats.receivedCount === 1 ? 'y' : 'ies'} paid</span>
              <span className={`inline-flex items-center gap-1 font-semibold ${activeDashboardMetric === 'received' ? 'text-white' : 'text-emerald-700'}`}>
                {activeDashboardMetric === 'received' ? 'Hide list' : 'View companies'}
                {activeDashboardMetric === 'received' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveDashboardMetric((prev) => (prev === 'pending' ? null : 'pending'))}
            className={`text-left p-4 rounded-xl border transition shadow-xs cursor-pointer ${
              activeDashboardMetric === 'pending'
                ? 'bg-amber-600 text-white border-amber-600 ring-2 ring-amber-500/20'
                : 'bg-white border-amber-200 hover:border-amber-400'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-bold uppercase tracking-wider ${activeDashboardMetric === 'pending' ? 'text-amber-100' : 'text-amber-700'}`}>
                Pending Amount
              </span>
              <span className={`p-1.5 rounded-lg ${activeDashboardMetric === 'pending' ? 'bg-white/15 text-white' : 'bg-amber-50 text-amber-700'}`}>
                <Clock className="w-4 h-4" />
              </span>
            </div>
            <div className={`text-2xl font-extrabold mt-1.5 ${activeDashboardMetric === 'pending' ? 'text-white' : 'text-amber-700'}`}>
              ₹{Math.round(accountsFinancialStats.pendingAmount).toLocaleString('en-IN')}
            </div>
            <div className={`mt-1.5 flex items-center justify-between text-[11px] font-medium ${activeDashboardMetric === 'pending' ? 'text-amber-100' : 'text-slate-500'}`}>
              <span>{accountsFinancialStats.pendingCount} compan{accountsFinancialStats.pendingCount === 1 ? 'y' : 'ies'} pending</span>
              <span className={`inline-flex items-center gap-1 font-semibold ${activeDashboardMetric === 'pending' ? 'text-white' : 'text-amber-700'}`}>
                {activeDashboardMetric === 'pending' ? 'Hide list' : 'View companies'}
                {activeDashboardMetric === 'pending' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </div>
          </button>
        </div>

        {activeDashboardMetric && (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Building2 className={`w-4 h-4 ${
                  activeDashboardMetric === 'received'
                    ? 'text-emerald-600'
                    : activeDashboardMetric === 'pending'
                      ? 'text-amber-600'
                      : 'text-slate-700'
                }`} />
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    {activeDashboardMetric === 'received'
                      ? `Company-Wise Received Amount (${dashboardMetricDeals.length})`
                      : activeDashboardMetric === 'pending'
                        ? `Company-Wise Pending Amount (${dashboardMetricDeals.length})`
                        : `All Company Deals Financial Summary (${dashboardMetricDeals.length})`}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Click any company row to open its verification details below
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveDashboardMetric(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition cursor-pointer"
                title="Close list"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {dashboardMetricDeals.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No companies found for this category{selectedDate ? ` on ${selectedDate}` : ''}.
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                <div className="grid grid-cols-12 gap-2 px-4 py-2 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 sticky top-0 border-b border-slate-100">
                  <div className="col-span-5">Company & Client Details</div>
                  <div className="col-span-3">Deal / BDM / Account</div>
                  <div className="col-span-2 text-right">Total Deal</div>
                  <div className="col-span-2 text-right">
                    {activeDashboardMetric === 'pending'
                      ? 'Pending Amt'
                      : activeDashboardMetric === 'received'
                        ? 'Received Amt'
                        : 'Received / Pending'}
                  </div>
                </div>
                {dashboardMetricDeals.map((d) => {
                  const totalAmt = Math.round(Number(d.totalAmount || 0));
                  const recAmt = Math.round(Number(d.amountReceived || 0));
                  const pendAmt = Math.round(Number(d.pendingAmount || 0));
                  return (
                    <div
                      key={d.id}
                      onClick={() => {
                        setActiveQueueTab(isDealPendingInAccounts(d) ? 'pending' : 'forwarded');
                        setSelectedDeal(d);
                      }}
                      className={`grid grid-cols-12 gap-2 px-4 py-2.5 items-center text-xs transition cursor-pointer ${
                        d.payments?.some((p) => p.trancheNumber === 0)
                          ? selectedDeal?.id === d.id
                            ? 'bg-amber-100/80 border-l-4 border-l-amber-500'
                            : 'bg-amber-50/70 hover:bg-amber-100/60 border-l-4 border-l-amber-500'
                          : selectedDeal?.id === d.id
                            ? 'bg-indigo-50/50'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="col-span-5 min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {d.client?.companyName || 'Unnamed Company'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {d.client?.clientName || '—'}
                          {d.client?.phone ? ` • ${d.client.phone}` : ''}
                        </div>
                      </div>
                      <div className="col-span-3 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            {d.dealCode}
                          </span>
                          {d.payments?.some((p) => p.trancheNumber === 0) && (
                            <span
                              className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                              title={`Remaining Payment • Already Collected: ₹${Math.round(Number(d.payments.find((p) => p.trancheNumber === 0)?.amount || 0)).toLocaleString('en-IN')}`}
                            >
                              Remaining Payment
                            </span>
                          )}
                          <span className="text-[11px] text-slate-600 truncate">
                            {d.bdm?.fullName || '—'}
                          </span>
                        </div>
                        {d.receivingAccount && (
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {d.receivingAccount}
                          </div>
                        )}
                      </div>
                      <div className="col-span-2 text-right font-semibold text-slate-700">
                        ₹{totalAmt.toLocaleString('en-IN')}
                      </div>
                      <div className="col-span-2 text-right">
                        {activeDashboardMetric === 'received' ? (
                          <span className="font-extrabold text-emerald-700">
                            ₹{recAmt.toLocaleString('en-IN')}
                          </span>
                        ) : activeDashboardMetric === 'pending' ? (
                          <span className="font-extrabold text-amber-700">
                            ₹{pendAmt.toLocaleString('en-IN')}
                          </span>
                        ) : (
                          <div className="leading-tight">
                            <div className="font-bold text-emerald-700">₹{recAmt.toLocaleString('en-IN')}</div>
                            <div className="text-[10px] font-semibold text-amber-700">₹{pendAmt.toLocaleString('en-IN')}</div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Split Screen Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[640px]">
        {/* LEFT PANE: Queue List (4 cols) */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-sm">
          <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Accounts Queue ({visibleQueueDeals.length})
              </span>
              <button
                onClick={fetchAccountsQueue}
                className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1.5 font-medium px-2 py-1 rounded hover:bg-slate-200/60 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>

            {/* Search Company / Deal Code & Single Date Filter */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  placeholder="Search company or deal code..."
                  className="w-full bg-white border border-slate-200 focus:border-slate-400 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
                />
                {queueSearch && (
                  <button
                    type="button"
                    onClick={() => setQueueSearch('')}
                    title="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 bg-white border border-slate-200 focus-within:border-slate-400 rounded-lg px-2 py-1.5 shrink-0">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 pointer-events-none" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  title="Filter accounts requests by date"
                  className="bg-transparent text-xs text-slate-800 font-medium focus:outline-none"
                />
                {selectedDate && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate('')}
                    title="Clear date filter (show all dates)"
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2.5 space-y-1.5">
            {visibleQueueDeals.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-sm">
                <CheckCircle2 className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                {normalizedQueueSearch
                  ? `No deals match "${queueSearch.trim()}".`
                  : selectedDate
                    ? `No accounts requests found for ${selectedDate}.`
                    : activeQueueTab === 'forwarded'
                      ? 'No forwarded deals yet.'
                      : 'Queue is clear. No deals awaiting verification.'}
              </div>
            ) : (
              visibleQueueDeals.map((d) => {
                const isSelected = selectedDeal?.id === d.id;
                const isRejected = d.stage === 'STAGE_04_ACCOUNTS_REJECTED';
                const hasBalancePending = d.payments?.some((p) => p.status === 'PENDING_VERIFICATION' && p.trancheNumber > 1);
                const isForwarded = !isDealPendingInAccounts(d);
                const firstPayment = d.payments?.[0];
                const preCrmPayment = Array.isArray(d.payments)
                  ? d.payments.find((p) => p.trancheNumber === 0)
                  : null;
                const isPreCrmDeal = Boolean(preCrmPayment);

                return (
                  <div
                    key={d.id}
                    onClick={() => setSelectedDeal(d)}
                    className={`p-3.5 rounded-xl cursor-pointer transition-all border text-left ${isPreCrmDeal
                        ? isSelected
                          ? 'bg-amber-50 border-amber-500 border-l-4 shadow-xs ring-1 ring-amber-500'
                          : 'bg-amber-50/70 border-amber-300 border-l-4 border-l-amber-500 hover:bg-amber-50'
                        : isSelected
                          ? 'bg-slate-50 border-slate-900 shadow-xs ring-1 ring-slate-900'
                          : 'bg-white border-slate-200/90 hover:bg-slate-50/80 hover:border-slate-300'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {d.dealCode}
                        </span>
                        {isPreCrmDeal && (
                          <span
                            className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                            title={`Remaining Payment • Already Collected: ₹${Math.round(Number(preCrmPayment?.amount || 0)).toLocaleString('en-IN')}`}
                          >
                            Remaining Payment
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${isForwarded
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : isRejected
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : hasBalancePending
                                ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                      >
                        {isRejected
                          ? 'Discrepancy'
                          : !d.isAccountsVerified && hasBalancePending
                            ? 'Stage 04 + Balance'
                            : hasBalancePending
                              ? 'Balance Pending'
                              : 'Stage 04 Entry'}
                      </span>
                    </div>

                    <div className="font-bold text-sm text-slate-900 mt-2 truncate">
                      {d.client.companyName}
                    </div>

                    <div className="text-xs text-slate-500 flex items-center justify-between mt-2 pt-1.5 border-t border-slate-100">
                      <span className="text-emerald-700 font-bold font-mono tabular-nums">
                        Recv: ₹{Number(d.amountReceived).toLocaleString('en-IN')}
                      </span>
                      <span className="text-slate-500 font-mono text-[11px]">
                        {firstPayment?.paymentMode || 'NEFT'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANE: Verification Inspector & Action Desk (8 cols) */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-sm">
          {selectedDeal ? (
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Active Deal Banner */}
              {(() => {
                const selectedPreCrmPayment = Array.isArray(selectedDeal.payments)
                  ? selectedDeal.payments.find((p) => p.trancheNumber === 0)
                  : null;
                const isSelectedPreCrm = Boolean(selectedPreCrmPayment);
                return (
              <div
                className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                  isSelectedPreCrm
                    ? 'p-3.5 rounded-xl bg-amber-50/80 border border-amber-300 border-l-4 border-l-amber-500'
                    : 'pb-3.5 border-b border-slate-200'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-800 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200">
                      {selectedDeal.dealCode}
                    </span>
                    {isSelectedPreCrm && (
                      <span
                        className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                        title={`Remaining Payment • Already Collected: ₹${Math.round(Number(selectedPreCrmPayment?.amount || 0)).toLocaleString('en-IN')}`}
                      >
                        Remaining Payment
                      </span>
                    )}
                    <h3 className="text-base font-bold text-slate-900">{selectedDeal.client.companyName}</h3>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Client: <strong className="text-slate-800">{selectedDeal.client.clientName}</strong> ({selectedDeal.client.phone}) • BDM:{' '}
                    <strong className="text-slate-800">{selectedDeal.bdm?.fullName}</strong>
                    {isSelectedPreCrm && (
                      <>
                        {' '}• <span className="font-semibold text-amber-800">Already Collected: ₹{Math.round(Number(selectedPreCrmPayment?.amount || 0)).toLocaleString('en-IN')}</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => onOpenDossier(selectedDeal.id)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md border border-slate-300 flex items-center gap-1.5 transition shadow-sm"
                  >
                    <Eye className="w-4 h-4" /> View Full Dossier
                  </button>
                </div>
              </div>
                );
              })()}

              {selectedDeal.currentDiscrepancy && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <div className="font-bold">Discrepancy Note (Returned for Re-Verification):</div>
                    <div className="mt-0.5">{selectedDeal.currentDiscrepancy}</div>
                  </div>
                </div>
              )}

              {/* 1. FINANCIAL MATCHER LEDGER */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-3.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-slate-600" /> 1. Financial Verification & Payment Match
                </div>

                <DealFinancialMetrics
                  standardAmount={selectedDeal.standardAmount || selectedDeal.totalAmount}
                  dealAmount={selectedDeal.totalAmount}
                  receivedAmount={selectedDeal.amountReceived}
                  pendingAmount={pendingAmount}
                  receivingAccount={selectedDeal.receivingAccount}
                  disbursementPercentage={selectedDeal.disbursementPercentage}
                />

                {/* All Tranches Ledger */}
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Payment Tranches Recorded ({selectedDeal.payments?.length || 0})
                  </div>
                  {[...(selectedDeal.payments || [])]
                    .sort((a, b) => (a.trancheNumber || 1) - (b.trancheNumber || 1))
                    .map((p) => {
                      const isTranchePending = p.status === 'PENDING_VERIFICATION';
                      const matchingDoc = selectedDeal.documents?.find((d) => d.fileUrl === p.paymentProofUrl);

                      return (
                        <div
                          key={p.id}
                          className={`p-3 rounded-lg border text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 transition ${p.status === 'VERIFIED'
                              ? 'bg-emerald-50/80 border-emerald-300'
                              : p.status === 'REJECTED'
                                ? 'bg-rose-50/80 border-rose-300'
                                : 'bg-amber-50/80 border-amber-300'
                            }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                Tranche #{p.trancheNumber}: ₹{Number(p.amount).toLocaleString('en-IN')}
                              </span>
                              <span className="text-xs font-mono font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                {p.paymentMode}
                              </span>
                              <span
                                className={`text-xs px-2.5 py-0.5 rounded font-bold border shadow-xs ${p.status === 'VERIFIED'
                                    ? 'bg-emerald-700 text-white border-emerald-800'
                                    : p.status === 'REJECTED'
                                      ? 'bg-rose-700 text-white border-rose-800'
                                      : 'bg-amber-100 text-amber-900 border-amber-300'
                                  }`}
                              >
                                {p.status === 'VERIFIED' ? '✓ VERIFIED' : p.status.replace('_', ' ')}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 font-mono mt-1 space-y-0.5">
                              <div>
                                UTR / Ref: <strong className="text-slate-900">{p.transactionReference}</strong> • {new Date(p.paymentDate).toLocaleDateString()}
                                {p.accountName && (
                                  <span className="ml-2 font-sans font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded text-[11px] border border-slate-200">
                                    Account: {p.accountName}
                                  </span>
                                )}
                                {p.paymentMode === 'CASH' && p.cashCollectorName && (
                                  <span className="ml-2 font-sans font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded text-[11px] border border-amber-300">
                                    Collected By: {p.cashCollectorName}
                                  </span>
                                )}
                              </div>
                              {p.verificationNotes && <div className="text-slate-500">Note: {p.verificationNotes}</div>}
                            </div>
                            {p.remarks && (
                              <div className="mt-1.5 text-xs text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200 flex items-start gap-1.5">
                                <MessageSquare className="w-3.5 h-3.5 text-slate-500 mt-0.5 flex-shrink-0" />
                                <span><strong className="text-slate-800">Tranche Remark:</strong> {p.remarks}</span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-shrink-0">
                            {matchingDoc && (
                              <button
                                type="button"
                                onClick={() => handlePreviewDoc(matchingDoc.id)}
                                className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 rounded-md text-xs font-semibold border border-slate-300 flex items-center gap-1.5 shadow-sm"
                              >
                                <Eye className="w-3.5 h-3.5" /> View Proof
                              </button>
                            )}
                            {(currentUser?.role === 'ACCOUNTS' || currentUser?.role === 'ADMIN') && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!window.confirm(`Delete Tranche #${p.trancheNumber} (₹${Number(p.amount).toLocaleString('en-IN')}) from ${selectedDeal.dealCode}? This will recalculate received & pending amounts.`)) return;
                                  try {
                                    const res = await api.delete(`/deals/${selectedDeal.id}/payments/${p.id}`);
                                    toast.success(res.data?.message || `Tranche #${p.trancheNumber} deleted.`);
                                    await fetchAccountsQueue();
                                    onRefreshParent?.();
                                  } catch (err) {
                                    toast.error(err.response?.data?.error || 'Failed to delete payment tranche.');
                                  }
                                }}
                                disabled={actionLoading}
                                title={`Delete Tranche #${p.trancheNumber}`}
                                className="px-2.5 py-1 bg-white hover:bg-rose-50 text-rose-600 hover:text-rose-700 rounded-md text-xs font-semibold border border-rose-200 flex items-center gap-1 shadow-sm transition disabled:opacity-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Delete
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>

                {paymentProofDocs.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Uploaded Payment Screenshots ({paymentProofDocs.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {paymentProofDocs.map((doc, idx) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => handlePreviewDoc(doc.id)}
                          className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold border border-slate-300 flex items-center gap-1.5 shadow-2xs cursor-pointer transition"
                        >
                          <Eye className="w-3.5 h-3.5 text-indigo-600" />
                          <span className="truncate max-w-[200px]">
                            {doc.title || `Payment Proof #${idx + 1}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* DEAL TRANSACTION REMARK (ACCOUNTS DESK) */}
              <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-brand-600" /> Narration
                  </div>
                  {selectedDeal.payments?.[0]?.narration && (
                    <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
                      Logged on Deal
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-500">
                  Record bank account credit notes, bank statement narration, TDS / deduction details, or specific transaction remarks for this deal.
                </p>

                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={transactionRemark}
                    onChange={(e) => setTransactionRemark(e.target.value)}
                    placeholder="e.g. Received via IMPS in ICICI A/c #91823. UTR verified against bank statement. Net of 2% TDS."
                    className="w-full bg-slate-50/50 border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-slate-800 focus:bg-white transition"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Automatically saved as Accounts Desk Narration when you verify this dossier
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. COMPANY PAN & IDENTITY VERIFICATION */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-slate-600" /> 2. Company PAN & Identity Verification
                  </div>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border flex items-center gap-1 ${companyPanDoc?.isVerified
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : selectedDeal.client.panNumber && companyPanDoc
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : selectedDeal.client.panNumber && companyPanDoc
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                      }`}
                  >
                    {companyPanDoc?.isVerified ? (
                      <>
                        <Check className="w-3 h-3" /> PAN Verified
                      </>
                    ) : selectedDeal.client.panNumber && companyPanDoc ? (
                      <>
                        <Clock className="w-3 h-3" /> Ready for Accounts Verification
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3 h-3" /> Incomplete PAN Info
                      </>
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                  {/* Company PAN Number Card */}
                  <div className="p-3.5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 text-xs font-medium flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-slate-400" /> Company PAN Number
                      </span>
                      {!isEditingPan && (
                        <button
                          type="button"
                          onClick={() => {
                            setPanInput(selectedDeal.client?.panNumber || '');
      setGstinInput(selectedDeal.client?.gstin || '');
      setIsEditingGstin(false);
                            setIsEditingPan(true);
                          }}
                          className="text-[11px] text-slate-600 hover:text-slate-900 font-semibold flex items-center gap-1 hover:underline"
                        >
                          <Edit2 className="w-3 h-3" /> Edit PAN
                        </button>
                      )}
                    </div>

                    {!isEditingPan ? (
                      <div className="flex items-center justify-between pt-1">
                        <span className="font-mono font-bold text-base text-slate-900 tracking-wider">
                          {selectedDeal.client?.panNumber || <span className="text-rose-500 italic font-normal text-xs">Not Provided</span>}
                        </span>
                        {selectedDeal.client?.panNumber ? (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 text-[11px] font-mono rounded border border-slate-200">
                            Valid Format
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-rose-50 text-rose-700 text-[11px] rounded border border-rose-200">
                            Required
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={10}
                            value={panInput}
                            onChange={(e) => setPanInput(e.target.value.toUpperCase())}
                            placeholder="e.g. ABCDE1234F"
                            className="flex-1 uppercase font-mono font-bold text-xs bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-slate-800"
                          />
                          <button
                            type="button"
                            onClick={handleSavePan}
                            disabled={savingPan || !panInput.trim()}
                            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                          >
                            <Save className="w-3 h-3" /> {savingPan ? '...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPanInput(selectedDeal.client?.panNumber || '');
      setGstinInput(selectedDeal.client?.gstin || '');
      setIsEditingGstin(false);
                              setIsEditingPan(false);
                            }}
                            className="px-2 py-1.5 text-slate-500 hover:text-slate-800 text-xs"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-[10px] text-slate-400 block">
                          Format: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Company PAN Photo / Document Card */}
                  <div className="p-3.5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 text-xs font-medium flex items-center gap-1.5">
                        <FileCheck2 className="w-3.5 h-3.5 text-slate-400" /> PAN Card Photo / Document
                      </span>
                      {companyPanDoc ? (
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded font-semibold border ${companyPanDoc.isVerified
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                        >
                          {companyPanDoc.isVerified ? '✓ Verified' : 'Pending Verification'}
                        </span>
                      ) : (
                        <span className="text-[11px] px-2 py-0.5 rounded font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          Missing Document
                        </span>
                      )}
                    </div>

                    {companyPanDoc ? (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800 truncate" title={companyPanDoc.fileName}>
                            {companyPanDoc.fileName}
                          </span>
                          {companyPanDoc.fileSize && (
                            <span className="text-[10px] text-slate-400 flex-shrink-0">
                              {(companyPanDoc.fileSize / 1024).toFixed(0)} KB
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => handlePreviewDoc(companyPanDoc.id)}
                            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded text-xs font-semibold border border-slate-300 flex items-center gap-1.5 shadow-xs transition"
                          >
                            <Eye className="w-3.5 h-3.5 text-slate-600" /> Preview PAN Photo
                          </button>

                          <button
                            type="button"
                            onClick={() => handleVerifyPanDocument(companyPanDoc.id, !companyPanDoc.isVerified)}
                            disabled={verifyingPan}
                            className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition ${companyPanDoc.isVerified
                              ? 'bg-emerald-100 hover:bg-rose-50 text-emerald-900 hover:text-rose-700 border border-emerald-300 hover:border-rose-300'
                              : 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs'
                                ? 'bg-emerald-100 hover:bg-rose-50 text-emerald-900 hover:text-rose-700 border border-emerald-300 hover:border-rose-300'
                                : 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs'
                              }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{companyPanDoc.isVerified ? 'Verified (Toggle)' : 'Verify PAN Photo'}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        <div className="text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200 flex items-start gap-2 text-xs">
                          <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-600 mt-0.5" />
                          <span>No PAN card photo uploaded by BDM. If required, return file to BDM with a discrepancy note.</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <CoiExtractedCard deal={selectedDeal} enteredPan={selectedDeal.client?.panNumber} />
              </div>

              {/* 3. DEDICATED BALANCE PAYMENT VERIFICATION DESK (If Tranche 2+ is Pending) */}
              {pendingBalancePayments.map((pendingBalancePayment) => (
                <div key={pendingBalancePayment.id} className="bg-amber-50/80 border-2 border-amber-300 rounded-xl p-4.5 space-y-3.5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                      <IndianRupee className="w-4 h-4 text-amber-700" /> Action Required: Verify Balance Tranche #{pendingBalancePayment.trancheNumber}
                    </div>
                    {pendingBalancePayment.accountName && (
                      <span className="text-xs font-bold text-slate-800 bg-white px-2.5 py-1 rounded border border-slate-300">
                        Account: {pendingBalancePayment.accountName}
                      </span>
                    )}
                  </div>

                  {/* 3 Metrics: Recieved Amount - Total recieved amount - pending amount */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-3 bg-white border border-amber-200 rounded-lg shadow-xs">
                      <span className="text-emerald-800 font-bold block text-[11px] uppercase tracking-wider">
                        Recieved Amount
                      </span>
                      <span className="font-bold text-emerald-700 text-sm mt-0.5 block font-mono">
                        ₹{Number(pendingBalancePayment.amount).toLocaleString('en-IN')}
                      </span>
                      <div className="mt-1 pt-1 border-t border-slate-100 flex items-center justify-between text-[11px] text-emerald-700">
                        <span>GST (18%):</span>
                        <span className="font-semibold font-mono">
                          ₹{calculateGst(pendingBalancePayment.amount).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 bg-white border border-amber-200 rounded-lg shadow-xs">
                      <span className="text-slate-600 font-bold block text-[11px] uppercase tracking-wider">
                        Total recieved amount
                      </span>
                      <span className="font-bold text-slate-900 text-sm mt-0.5 block font-mono">
                        ₹{(Number(selectedDeal.amountReceived) + Number(pendingBalancePayment.amount)).toLocaleString('en-IN')}
                      </span>
                      <div className="mt-1 pt-1 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                        <span>GST (18%):</span>
                        <span className="font-semibold text-slate-800 font-mono">
                          ₹{calculateGst(Number(selectedDeal.amountReceived) + Number(pendingBalancePayment.amount)).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 bg-white border border-amber-200 rounded-lg shadow-xs">
                      <span className="text-amber-800 font-bold block text-[11px] uppercase tracking-wider">
                        pending amount
                      </span>
                      <span className="font-bold text-amber-700 text-sm mt-0.5 block font-mono">
                        ₹{Math.max(0, pendingAmount - Number(pendingBalancePayment.amount)).toLocaleString('en-IN')}
                      </span>
                      <div className="mt-1 pt-1 border-t border-slate-100 flex items-center justify-between text-[11px] text-amber-700">
                        <span>GST (18%):</span>
                        <span className="font-semibold font-mono">
                          ₹{calculateGst(Math.max(0, pendingAmount - Number(pendingBalancePayment.amount))).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-amber-900 bg-amber-100/60 p-2.5 rounded-lg border border-amber-200 space-y-1">
                    <div>
                      Payment Mode: <strong>{pendingBalancePayment.paymentMode}</strong> • Ref/UTR: <strong>{pendingBalancePayment.transactionReference}</strong>
                    </div>
                    {pendingBalancePayment.paymentMode === 'CASH' && pendingBalancePayment.cashCollectorName && (
                      <div className="font-semibold text-amber-950">
                        Cash Handover: Collected by <strong>{pendingBalancePayment.cashCollectorName}</strong> (Physical cash deposit)
                      </div>
                    )}
                    <div className="text-[11px] text-amber-800">
                      Once verified, the deal balance will update, removing the Part-Payment lock so Operations can release final deliverables.
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-amber-200">
                    <label className="text-xs text-amber-950 font-semibold block">
                      Discrepancy Reason (mandatory if rejecting balance tranche):
                    </label>
                    <select
                      value={COMMON_DISCREPANCY_REASONS.includes(discrepancyNote) ? discrepancyNote : ''}
                      onChange={(e) => setDiscrepancyNote(e.target.value)}
                      className="w-full bg-white border border-amber-300 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-amber-600"
                    >
                      <option value="">-- Choose standard discrepancy reason --</option>
                      {COMMON_DISCREPANCY_REASONS.map((r, i) => (
                        <option key={i} value={r}>{r}</option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      value={discrepancyNote}
                      onChange={(e) => setDiscrepancyNote(e.target.value)}
                      placeholder="Type detailed discrepancy note for BDM correction..."
                      className="w-full bg-white border border-amber-300 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-amber-600"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-amber-200">
                    <button
                      type="button"
                      onClick={() => handleVerifyBalancePayment('REJECT', pendingBalancePayment.id)}
                      disabled={!discrepancyNote.trim() || actionLoading}
                      className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-rose-50 text-rose-700 rounded-md text-xs font-medium border border-rose-300 transition disabled:opacity-40"
                    >
                      Reject Balance Tranche
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleVerifyBalancePayment('APPROVE', pendingBalancePayment.id, { skipInvoice: true })
                      }
                      disabled={actionLoading}
                      className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-amber-50 text-slate-800 rounded-md text-xs font-semibold border border-slate-300 shadow-xs flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Send without Invoice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerifyBalancePayment('APPROVE', pendingBalancePayment.id)}
                      disabled={actionLoading}
                      className="w-full sm:w-auto px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-xs font-semibold shadow-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Send with Invoice</span>
                    </button>
                  </div>
                </div>
              ))}

              {/* 4. GST DETAILS */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                  <Percent className="w-4 h-4 text-slate-500" /> 3. GST & Invoice Details
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-white border border-slate-200 rounded-lg">
                    <span className="text-slate-500 block text-xs font-medium">GST Applicable</span>
                    <span className="font-semibold text-sm text-slate-900 mt-0.5 block">
                      {selectedDeal.client.gstStatus ? 'Yes (Tax Invoice)' : 'No (Commercial Receipt)'}
                    </span>
                  </div>

                  <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 block text-xs font-medium">GSTIN</span>
                      {!isEditingGstin && (
                        <button
                          type="button"
                          onClick={() => {
                            setGstinInput(selectedDeal.client.gstin || '');
                            setIsEditingGstin(true);
                          }}
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </button>
                      )}
                    </div>
                    {!isEditingGstin ? (
                      <span className="font-mono font-semibold text-sm text-slate-900 block">
                        {selectedDeal.client.gstin || 'Non-GST'}
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={gstinInput}
                          onChange={(e) => setGstinInput(e.target.value.toUpperCase())}
                          placeholder="15-digit GSTIN or NA"
                          maxLength={15}
                          className="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-mono text-slate-900 focus:outline-none focus:border-slate-800"
                        />
                        <button
                          type="button"
                          onClick={handleSaveGstin}
                          disabled={savingGstin}
                          className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3 h-3" /> {savingGstin ? '...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingGstin(false);
                            setGstinInput(selectedDeal.client.gstin || '');
                          }}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="p-3 bg-white border border-slate-200 rounded-lg">
                    <span className="text-slate-500 block text-xs font-medium">Billing Address</span>
                    <span className="text-slate-800 text-xs truncate mt-0.5 block" title={selectedDeal.client.billingAddress}>
                      {selectedDeal.client.billingAddress || 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. ACCOUNTS VERIFICATION & HANDOVER DECISION (Visible for all deals requiring Accounts verification or discrepancy action) */}
              {(!selectedDeal.isAccountsVerified ||
                selectedDeal.stage === 'STAGE_04_ACCOUNTS_VERIFICATION' ||
                selectedDeal.stage === 'STAGE_04_ACCOUNTS_REJECTED' ||
                selectedDeal.payments?.some((p) => p.status === 'PENDING_VERIFICATION' && p.trancheNumber === 1)) && (
                  <div className="bg-white border-2 border-slate-900/10 rounded-xl p-5 space-y-4 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-slate-100 gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-slate-900" />
                        4. Accounts Verification & Handover Decision
                      </h4>
                      <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                        {firstPayment?.paymentMode === 'CASH' ? (
                          <span className="text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3 text-amber-600" /> Cash: {firstPayment?.cashCollectorName || 'Physical Cash Handover'}
                          </span>
                        ) : paymentProofDoc ? (
                          <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3" /> Payment Proof Attached
                          </span>
                        ) : (
                          <span className="text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 font-medium flex items-center gap-1">
                            Bank Statement Credit Verification
                          </span>
                        )}
                        <span className="text-slate-300">•</span>
                        <span className="flex items-center gap-1 font-medium">
                          {companyPanDoc?.isVerified ? (
                            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold flex items-center gap-1">
                              <Check className="w-3 h-3" /> Company PAN Verified
                            </span>
                          ) : companyPanDoc ? (
                            <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-semibold flex items-center gap-1">
                              <Clock className="w-3 h-3" /> PAN Photo Uploaded
                            </span>
                          ) : selectedDeal.client?.panNumber ? (
                            <span className="text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 font-mono font-semibold">
                              PAN: {selectedDeal.client.panNumber}
                            </span>
                          ) : (
                            <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 font-semibold flex items-center gap-1">
                              <AlertCircle className="w-3 h-3" /> PAN Number Missing
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-700 font-medium block">
                        Approval / Accounts Notes (forwarded to Legal):
                      </label>
                      <input
                        type="text"
                        value={approvalNotes}
                        onChange={(e) => setApprovalNotes(e.target.value)}
                        placeholder="e.g. Payment, UTR, and PAN verified in bank statement & MCA."
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-slate-800 focus:bg-white"
                      />
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <label className="text-xs text-slate-700 font-medium block">
                        Discrepancy Reason (if rejecting or returning file to BDM):
                      </label>
                      <select
                        onChange={(e) => setDiscrepancyNote(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-slate-800"
                      >
                        <option value="">-- Choose standard discrepancy reason --</option>
                        {COMMON_DISCREPANCY_REASONS.map((r, i) => (
                          <option key={i} value={r}>{r}</option>
                        ))}
                      </select>

                      <textarea
                        rows={2}
                        value={discrepancyNote}
                        onChange={(e) => setDiscrepancyNote(e.target.value)}
                        placeholder="Type detailed discrepancy note for BDM correction..."
                        className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-slate-800"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={handleReject}
                        disabled={!discrepancyNote.trim() || actionLoading}
                        className="w-full sm:w-auto px-4 py-2.5 bg-white hover:bg-rose-50 text-rose-700 rounded-lg text-xs font-semibold border border-rose-300 transition disabled:opacity-40 flex items-center justify-center gap-1.5 shadow-xs"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reject with Discrepancy to BDM</span>
                      </button>

                      <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={handleApproveWithoutInvoice}
                          disabled={actionLoading}
                          className="w-full sm:w-auto px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold border border-slate-300 shadow-xs flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Forward without Invoice</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleApprove}
                          disabled={actionLoading}
                          className="w-full sm:w-auto px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
                        >
                          <Check className="w-4 h-4" />
                          <span>Verify and Handover Deal to Legal (Stage 04 Clear)</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-400 text-xs">
              Select a deal from the left queue to verify payment.
            </div>
          )}
        </div>
      </div>

      {/* INVOICE CONFIRMATION MODAL */}
      {invoiceConfirmModal?.invoice && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  {invoiceConfirmModal.invoice.isGst ? 'Tax Invoice Generated' : 'Invoice Generated'}
                </h3>
              </div>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setInvoiceConfirmModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-center space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 block">
                  Invoice Number
                </span>
                <span className="text-xl font-mono font-extrabold text-slate-900 block">
                  {invoiceConfirmModal.invoice.invoiceNo}
                </span>
              </div>

              <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Account</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {invoiceConfirmModal.invoice.accountName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Type</span>
                  <span className="font-semibold text-slate-900">
                    {invoiceConfirmModal.invoice.isGst ? 'GST Tax Invoice' : 'Non-GST Invoice'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Amount</span>
                  <span className="font-bold text-slate-900">
                    ₹{Number(invoiceConfirmModal.invoice.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Client Email</span>
                  <span className="font-medium text-slate-800 text-right truncate max-w-[230px]">
                    {invoiceConfirmModal.invoice.clientEmail || 'No email on file'}
                  </span>
                </div>
              </div>

              {invoiceConfirmModal.invoice.pdfBase64 && (
                <button
                  type="button"
                  onClick={() => {
                    const byteChars = atob(invoiceConfirmModal.invoice.pdfBase64);
                    const byteNumbers = new Array(byteChars.length);
                    for (let i = 0; i < byteChars.length; i++) {
                      byteNumbers[i] = byteChars.charCodeAt(i);
                    }
                    const blob = new Blob([new Uint8Array(byteNumbers)], { type: 'application/pdf' });
                    const url = URL.createObjectURL(blob);
                    window.open(url, '_blank', 'noopener,noreferrer');
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview Generated Invoice PDF</span>
                </button>
              )}

              <p className="text-[11px] text-slate-600 leading-relaxed">
                Click <strong>Yes</strong> to {invoiceConfirmModal.mode === 'ACCOUNTS_VERIFY' ? 'move this deal forward to Legal' : 'verify this balance payment'} and email the invoice to the client. Click <strong>Cancel</strong> to abort without forwarding or sending email.
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setInvoiceConfirmModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleConfirmInvoiceAndForward}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{actionLoading ? 'Processing...' : 'Yes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DOCUMENT PREVIEW MODAL */}
      {previewDoc && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="font-semibold text-xs text-slate-800 flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-500" />
                {previewDoc.fileName}
              </div>
              <button
                onClick={() => setPreviewDoc(null)}
                className="p-1 text-slate-400 hover:text-slate-700 font-bold"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 bg-slate-100 p-2 overflow-auto flex items-center justify-center">
              {previewDoc.mimeType?.includes('pdf') ? (
                <iframe
                  src={previewDoc.signedUrl}
                  className="w-full h-full rounded border-0"
                  title="PDF Viewer"
                />
              ) : (
                <img
                  src={previewDoc.signedUrl}
                  alt="Preview"
                  className="max-w-full max-h-full object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// this is AccountWorkBranch
