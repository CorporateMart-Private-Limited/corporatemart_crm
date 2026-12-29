import React, { useState, useEffect, useMemo } from 'react';
import {
  Send,
  CheckCircle2,
  Calendar,
  RotateCcw,
  Check,
  Eye,
  Plus,
  Trash2,
  Briefcase,
  Lock,
  MessageSquare,
  Copy,
  ExternalLink,
  Layers,
  Building2,
  User,
  Phone,
  Mail,
  FileText,
  FolderOpen,
  Paperclip,
  AlertCircle,
  Clock,
  ShieldCheck,
  Download,
  Search,
  CheckCheck,
  HelpCircle,
  FileQuestion,
  RefreshCw,
} from 'lucide-react';
import api from '../lib/api';
import { toast } from '../context/ToastContext';
import PortalLoader from './PortalLoader';

const DEFAULT_RENEWAL_TEMPLATES = [
  { name: 'DIR-3 KYC Annual Filing (Director KYC)', dueMonths: 11, desc: 'Mandatory annual filing before September 30' },
  { name: 'Annual ROC Return (Form AOC-4 & MGT-7)', dueMonths: 12, desc: 'Annual statutory accounts & return filing' },
  { name: 'Monthly GST Returns (GSTR-1 & 3B)', dueMonths: 1, desc: 'Monthly compliance & tax return filing' },
  { name: 'Trademark 10-Year Renewal', dueMonths: 120, desc: 'Statutory trademark renewal at 10-year expiry' },
];

const getServiceStatusConfig = (status) => {
  const norm = (status || 'PENDING').toUpperCase();
  switch (norm) {
    case 'COMPLETED':
      return {
        label: 'Completed',
        leftBadgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
        rightBadgeClass: 'bg-emerald-600 text-white shadow-xs',
        icon: Check,
        iconClass: 'w-3.5 h-3.5 text-white',
      };
    case 'APPROVED':
      return {
        label: 'Approved by Authority',
        leftBadgeClass: 'bg-teal-100 text-teal-800 border-teal-300',
        rightBadgeClass: 'bg-white text-teal-800 border border-teal-300 shadow-xs',
        icon: Clock,
        iconClass: 'w-3.5 h-3.5 text-teal-600',
      };
    case 'IN_PROGRESS':
      return {
        label: 'In Progress',
        leftBadgeClass: 'bg-sky-100 text-sky-800 border-sky-300',
        rightBadgeClass: 'bg-white text-sky-800 border border-sky-300 shadow-xs',
        icon: Clock,
        iconClass: 'w-3.5 h-3.5 text-sky-600',
      };
    case 'PENDING':
      return {
        label: 'Pending',
        leftBadgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
        rightBadgeClass: 'bg-white text-amber-800 border border-amber-300 shadow-xs',
        icon: Clock,
        iconClass: 'w-3.5 h-3.5 text-amber-600',
      };
    case 'ASSIGNED':
      return {
        label: 'Assigned',
        leftBadgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-300',
        rightBadgeClass: 'bg-white text-indigo-800 border border-indigo-300 shadow-xs',
        icon: Clock,
        iconClass: 'w-3.5 h-3.5 text-indigo-600',
      };
    case 'GOVT_SUBMITTED':
      return {
        label: 'Govt Submitted',
        leftBadgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
        rightBadgeClass: 'bg-white text-blue-800 border border-blue-300 shadow-xs',
        icon: Clock,
        iconClass: 'w-3.5 h-3.5 text-blue-600',
      };
    case 'QUERY_RAISED':
      return {
        label: 'Query Raised',
        leftBadgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
        rightBadgeClass: 'bg-white text-rose-800 border border-rose-300 shadow-xs',
        icon: AlertCircle,
        iconClass: 'w-3.5 h-3.5 text-rose-600',
      };
    default:
      return {
        label: norm.replace(/_/g, ' '),
        leftBadgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
        rightBadgeClass: 'bg-white text-slate-700 border border-slate-300 shadow-xs',
        icon: Clock,
        iconClass: 'w-3.5 h-3.5 text-slate-600',
      };
  }
};

const STAGE_LABELS = {
  STAGE_01_PROSPECT: { label: 'Prospect / Draft', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  STAGE_02_ENGAGEMENT_LETTER: { label: 'Engagement Letter', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  STAGE_03_PAYMENT_PROOF_ATTACHED: { label: 'Payment Attached', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  STAGE_04_ACCOUNTS_VERIFICATION: { label: 'Accounts Verification', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  STAGE_04_ACCOUNTS_REJECTED: { label: 'Accounts Hold', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  STAGE_05_LEGAL_VERIFICATION: { label: 'Legal Verification', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  STAGE_05_LEGAL_REJECTED: { label: 'Legal Hold', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  STAGE_06_OPERATIONS_PROCESSING: { label: 'Operations Filing Active', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  STAGE_07_SERVICE_COMPLETED: { label: 'Services Completed (Ops)', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  STAGE_08_FINAL_DOCS_DELIVERED: { label: 'Deliverables Dispatched', color: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  STAGE_09_RM_HANDOVER: { label: 'Awaiting RM Handover', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  CLOSED: { label: 'Workflow Closed', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export default function RmWorkbench({ currentUser, onRefreshParent, onOpenDossier }) {
  const [deals, setDeals] = useState([]);
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Filters
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [activeTab, setActiveTab] = useState('ALL'); // 'ALL' | 'ACTIVE_FILING' | 'READY_HANDOVER' | 'CLOSED'
  const [searchQuery, setSearchQuery] = useState('');
  const [createdDateFilter, setCreatedDateFilter] = useState(''); // 'YYYY-MM-DD'
  const [ageFilter, setAgeFilter] = useState('ALL'); // 'ALL' | '25' | '50'
  const [sendingReminderDealId, setSendingReminderDealId] = useState(null);
  const [sentReminderDealIds, setSentReminderDealIds] = useState({});

  // RM Communication state
  const [copiedServiceId, setCopiedServiceId] = useState(null);
  const [commModes, setCommModes] = useState({}); // svcId -> 'ACQUIRE_DETAILS' | 'STATUS_UPDATE'
  const [customMessages, setCustomMessages] = useState({}); // svcId -> edited message string
  const [commNotes, setCommNotes] = useState({});
  const [savingCommServiceId, setSavingCommServiceId] = useState(null);

  // Preview document state
  const [previewDoc, setPreviewDoc] = useState(null);

  // Stage 09 Handover state
  const [handoverNotes, setHandoverNotes] = useState('Client confirmed receipt of incorporation documents. Next steps briefed.');
  const [renewals, setRenewals] = useState([
    {
      serviceName: 'Annual ROC Compliance (AOC-4 & MGT-7)',
      dueDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      remindAt: new Date(Date.now() + 330 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      notes: '1-year annual return filing',
    },
    {
      serviceName: 'DIR-3 KYC (Director Annual KYC)',
      dueDate: new Date(Date.now() + 300 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      remindAt: new Date(Date.now() + 270 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      notes: 'Due by September 30 for all active DIN holders',
    },
  ]);

  const [editingTotalDealId, setEditingTotalDealId] = useState(null);
  const [editingTotalDealAmount, setEditingTotalDealAmount] = useState('');
  const [editingSvcId, setEditingSvcId] = useState(null);
  const [editingSvcAmount, setEditingSvcAmount] = useState('');

  const handleSaveTotalDealAmount = async () => {
    if (!selectedDeal) return;
    try {
      const newTotal = parseFloat(editingTotalDealAmount);
      if (isNaN(newTotal) || newTotal <= 0) {
        toast.warning('Please enter a valid deal amount.');
        return;
      }
      await api.patch(`/deals/${selectedDeal.id}/deal-amount`, {
        totalAmount: newTotal,
      });
      toast.success(`Total deal amount updated to ₹${newTotal.toLocaleString('en-IN')}`);
      setEditingTotalDealId(null);
      await fetchRmQueue();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update deal amount.');
    }
  };

  const handleSaveServiceDealAmount = async (serviceId, amount) => {
    if (!selectedDeal) return;
    try {
      const newFee = parseFloat(amount);
      if (isNaN(newFee) || newFee < 0) {
        toast.warning('Please enter a valid service amount.');
        return;
      }
      await api.patch(`/deals/${selectedDeal.id}/services/${serviceId}`, {
        serviceFee: newFee,
      });
      toast.success(`Service deal amount updated to ₹${newFee.toLocaleString('en-IN')}`);
      setEditingSvcId(null);
      await fetchRmQueue();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update service deal amount.');
    }
  };

  const fetchRmQueue = async (targetPage = page) => {
    try {
      setLoading(true);
      const params = {
        roleFilter: 'RM',
        page: targetPage,
        limit: 10,
      };
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (createdDateFilter) params.createdDate = createdDateFilter;
      if (ageFilter === '25' || ageFilter === '50') params.minAgeDays = ageFilter;
      const res = await api.get('/deals', { params });
      const fetchedDeals = res.data.deals || [];
      setDeals(fetchedDeals);
      setPage(targetPage);
      if (res.data.pagination) {
        setPagination(res.data.pagination);
      } else {
        setPagination({ page: targetPage, limit: 10, total: fetchedDeals.length, totalPages: 1 });
      }

      if (fetchedDeals.length > 0) {
        if (selectedDeal) {
          const updated = fetchedDeals.find((d) => d.id === selectedDeal.id);
          setSelectedDeal(updated || fetchedDeals[0]);
        } else {
          setSelectedDeal(fetchedDeals[0]);
        }
      } else {
        setSelectedDeal(null);
      }
    } catch (err) {
      console.error('Failed to load RM queue:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRmQueue(1);

    const handleGlobalRefresh = () => {
      fetchRmQueue(page);
    };
    window.addEventListener('app_refresh_all', handleGlobalRefresh);
    return () => {
      window.removeEventListener('app_refresh_all', handleGlobalRefresh);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchRmQueue(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, createdDateFilter, ageFilter]);

  const handleSendReviewReminder = async (deal, e) => {
    if (e) e.stopPropagation();
    if (!deal) return;
    if (!deal.client?.email) {
      toast.warning('Client email address is missing on this deal.');
      return;
    }
    try {
      setSendingReminderDealId(deal.id);
      const res = await api.post(`/deals/${deal.id}/rm-review-reminder`);
      setSentReminderDealIds((prev) => ({ ...prev, [deal.id]: true }));
      toast.success(res.data?.message || `Reminder email sent to ${deal.client.email}`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to send reminder email.');
    } finally {
      setSendingReminderDealId(null);
    }
  };

  const handleAddRenewal = (template) => {
    const futureDate = new Date(Date.now() + template.dueMonths * 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];
    const reminderDate = new Date(Date.now() + (template.dueMonths * 30 - 30) * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    setRenewals((prev) => [
      ...prev,
      {
        serviceName: template.name,
        dueDate: futureDate,
        remindAt: reminderDate,
        notes: template.desc,
      },
    ]);
  };

  const handleRemoveRenewal = (index) => {
    setRenewals((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCompleteHandover = async () => {
    if (!selectedDeal) return;
    try {
      setActionLoading(true);
      setFeedback(null);

      await api.post(`/deals/${selectedDeal.id}/rm-handover`, {
        notes: handoverNotes,
        renewals: [],
      });

      setFeedback({
        type: 'success',
        message: `Deal ${selectedDeal.dealCode} closed! Handover confirmed in CRM.`,
      });

      await fetchRmQueue();
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'RM handover failed.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handlePreviewDocument = async (docId) => {
    try {
      const res = await api.get(`/documents/${docId}/preview`);
      setPreviewDoc(res.data.document);
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Failed to preview document.' });
    }
  };

  // Generate default communication text depending on service state & RM intent
  const getDefaultMessage = (svc) => {
    if (!selectedDeal) return '';
    const clientName = selectedDeal.client?.clientName || 'Valued Client';
    const companyName = selectedDeal.client?.companyName || 'your company';
    const serviceName = svc.serviceName;
    const rmName = currentUser?.fullName || 'Relationship Manager';
    const mode = commModes[svc.id] || (svc.status === 'COMPLETED' ? 'COMPLETED' : 'ACQUIRE_DETAILS');

    if (svc.status === 'COMPLETED') {
      const ref = svc.govApplicationNumber ? `Govt Reference / SRN: ${svc.govApplicationNumber}` : 'Status: Cleared & Verified';
      return `Dear ${clientName},\n\nGreetings from Corporate Mart!\n\nWe are pleased to inform you that the service "${serviceName}" for ${companyName} has been successfully COMPLETED by our operations team.\n\n${ref}\nCompletion Date: ${svc.completedAt ? new Date(svc.completedAt).toLocaleDateString('en-IN') : 'Recently'}\n\nOur team is working diligently on your entire engagement. Feel free to reach out if you need additional certificates or copies.\n\nWarm regards,\n${rmName}\nCorporate Mart Relationship Desk`;
    }

    if (mode === 'ACQUIRE_DETAILS') {
      return `Dear ${clientName},\n\nGreetings from Corporate Mart!\n\nWe are currently processing the service "${serviceName}" for ${companyName}. To proceed with the drafting and official government filing, our operations team requires a few additional details / documents from your side:\n\n• Required: [Specify details, e.g., Electricity bill, signed form, PAN/Aadhaar copy, DSC, etc.]\n\nPlease share the requested information at your earliest convenience so we can complete this filing smoothly.\n\nWarm regards,\n${rmName}\nCorporate Mart Relationship Desk`;
    }

    // Default to STATUS_UPDATE for incomplete service
    const srnInfo = svc.govApplicationNumber ? `\nGovt Application / SRN: ${svc.govApplicationNumber}` : '';
    return `Dear ${clientName},\n\nGreetings from Corporate Mart!\n\nThis is a quick progress update regarding your ongoing service "${serviceName}" for ${companyName}.\n\nCurrent Status: ${svc.status}${srnInfo}\n\nOur team is actively processing your application with the relevant authorities, and we will update you as soon as the next milestone is achieved.\n\nWarm regards,\n${rmName}\nCorporate Mart Relationship Desk`;
  };

  // Get active text (custom edited if present, else default)
  const getActiveMessageText = (svc) => {
    if (customMessages[svc.id] !== undefined) {
      return customMessages[svc.id];
    }
    return getDefaultMessage(svc);
  };

  const handleCopyMessage = (svc) => {
    const text = getActiveMessageText(svc);
    navigator.clipboard.writeText(text);
    setCopiedServiceId(svc.id);
    setTimeout(() => setCopiedServiceId(null), 3000);
  };

  const handleRecordCommunication = async (svc) => {
    if (!selectedDeal) return;
    try {
      setSavingCommServiceId(svc.id);
      const isCompleted = svc.status === 'COMPLETED';
      const mode = commModes[svc.id] || (isCompleted ? 'COMPLETED' : 'ACQUIRE_DETAILS');
      const typeLabel = isCompleted
        ? 'Completion & Deliverable Sharing'
        : mode === 'ACQUIRE_DETAILS'
        ? 'Acquiring Details / Documents'
        : 'Milestone Progress Update';

      const note = commNotes[svc.id] || `Client contacted via WhatsApp / Direct regarding ${typeLabel}.`;

      await api.post(`/deals/${selectedDeal.id}/rm-communication`, {
        serviceId: svc.id,
        channel: 'WhatsApp / Call',
        communicationType: typeLabel,
        notes: note,
      });

      setFeedback({
        type: 'success',
        message: `Client communication regarding "${svc.serviceName}" successfully logged in CRM audit trail!`,
      });
      setCommNotes((prev) => ({ ...prev, [svc.id]: '' }));
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Failed to record communication.' });
    } finally {
      setSavingCommServiceId(null);
    }
  };

  const getDaysSinceCreated = (createdAt) => {
    if (!createdAt) return 0;
    const diffMs = Date.now() - new Date(createdAt).getTime();
    return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  };

  const getIstDateKey = (dateVal) => {
    if (!dateVal) return '';
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return '';
    const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().slice(0, 10);
  };

  // Filter deals
  const filteredDeals = useMemo(() => {
    return deals.filter((d) => {
      // Tab filter
      const totalServices = d.services?.length || 0;
      const completedServices = (d.services || []).filter((s) => s.status === 'COMPLETED').length;
      const allServicesDone = totalServices > 0 && completedServices === totalServices;

      if (activeTab === 'ACTIVE_FILING') {
        if (d.stage === 'CLOSED' || allServicesDone) return false;
      } else if (activeTab === 'READY_HANDOVER') {
        if (d.stage === 'CLOSED' || !allServicesDone) return false;
      } else if (activeTab === 'CLOSED') {
        if (d.stage !== 'CLOSED') return false;
      }

      // Specific created date filter (IST)
      if (createdDateFilter && getIstDateKey(d.createdAt) !== createdDateFilter) {
        return false;
      }

      // Deal age filter (since created)
      if (ageFilter === '25' || ageFilter === '50') {
        const minDays = Number(ageFilter);
        if (getDaysSinceCreated(d.createdAt) < minDays) return false;
      }

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const code = d.dealCode?.toLowerCase() || '';
        const comp = d.client?.companyName?.toLowerCase() || '';
        const client = d.client?.clientName?.toLowerCase() || '';
        const phone = d.client?.phone?.toLowerCase() || '';
        const bdm = d.bdm?.fullName?.toLowerCase() || '';
        if (!code.includes(q) && !comp.includes(q) && !client.includes(q) && !phone.includes(q) && !bdm.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [deals, activeTab, createdDateFilter, ageFilter, searchQuery]);

  // Derived selected deal status
  const selectedDealTotalServices = selectedDeal?.services?.length || 0;
  const selectedDealCompletedServices = (selectedDeal?.services || []).filter((s) => s.status === 'COMPLETED').length;
  const selectedDealAllServicesDone = selectedDealTotalServices > 0 && selectedDealCompletedServices === selectedDealTotalServices;
  const selectedDealIncompleteCount = selectedDealTotalServices - selectedDealCompletedServices;

  // Global counts
  const totalCount = deals.length;
  const activeFilingCount = deals.filter((d) => d.stage !== 'CLOSED' && !(d.services?.length > 0 && d.services.every((s) => s.status === 'COMPLETED'))).length;
  const readyHandoverCount = deals.filter((d) => d.stage !== 'CLOSED' && d.services?.length > 0 && d.services.every((s) => s.status === 'COMPLETED')).length;
  const closedCount = deals.filter((d) => d.stage === 'CLOSED').length;
  const age25Count = deals.filter((d) => getDaysSinceCreated(d.createdAt) >= 25).length;
  const age50Count = deals.filter((d) => getDaysSinceCreated(d.createdAt) >= 50).length;

  if (loading && deals.length === 0) {
    return (
      <PortalLoader
        title="Loading RM & Renewals Desk"
        subtitle="Fetching client handovers, deliverables, and renewal schedules..."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Top RM Desk Header */}
      <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-1.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
              <Send className="w-4 h-4 text-cyan-700" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Relationship Manager (RM) Client Dossier & Handover Desk
              </h2>
              <p className="text-xs text-slate-500">
                Track full deal lifecycle from BDM form entry, monitor real-time Operations milestones, acquire required client details, and communicate updates for both in-progress and completed services.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => setActiveTab('ALL')}
            className={`px-2.5 py-1 rounded-md border font-medium transition ${
              activeTab === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            All Deals ({totalCount})
          </button>
          <button
            onClick={() => setActiveTab('ACTIVE_FILING')}
            className={`px-2.5 py-1 rounded-md border font-medium transition ${
              activeTab === 'ACTIVE_FILING'
                ? 'bg-sky-700 text-white border-sky-700'
                : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
            }`}
          >
            Ops Filing Active ({activeFilingCount})
          </button>
          <button
            onClick={() => setActiveTab('READY_HANDOVER')}
            className={`px-2.5 py-1 rounded-md border font-medium transition ${
              activeTab === 'READY_HANDOVER'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            }`}
          >
            Ready to Close ({readyHandoverCount})
          </button>
          <button
            onClick={() => setActiveTab('CLOSED')}
            className={`px-2.5 py-1 rounded-md border font-medium transition ${
              activeTab === 'CLOSED'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
          >
            Closed ({closedCount})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center justify-between border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="font-medium">{feedback.message}</span>
          <button onClick={() => setFeedback(null)} className="font-bold ml-2">✕</button>
        </div>
      )}

      {/* Main Split Layout: Deals Queue (4 cols) & Live Dossier / Communication Desk (8 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[650px]">
        {/* LEFT PANE: Deals Queue List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
          <div className="p-3 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                RM Deal Queue ({filteredDeals.length})
              </span>
              <button
                onClick={fetchRmQueue}
                disabled={loading}
                className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1.5 font-medium px-2 py-1 rounded hover:bg-slate-200/60 transition"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>

            {/* Search Box */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search deal code, client, company, BDM..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-800"
              />
            </div>

            {/* Created Date Filter */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 shrink-0">
                <Calendar className="w-3 h-3 text-slate-400" /> Created Date:
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={createdDateFilter}
                  onChange={(e) => setCreatedDateFilter(e.target.value)}
                  className="bg-white border border-slate-300 rounded-md px-2 py-1 text-[11px] font-medium text-slate-800 focus:outline-none focus:border-slate-800"
                />
                {createdDateFilter && (
                  <button
                    type="button"
                    onClick={() => setCreatedDateFilter('')}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                    title="Clear date filter"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Deal Age Filter (Days Since Created) */}
            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 shrink-0">
                <Clock className="w-3 h-3 text-slate-400" /> Since Created:
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAgeFilter('ALL')}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                    ageFilter === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setAgeFilter((prev) => (prev === '25' ? 'ALL' : '25'))}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                    ageFilter === '25'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                  }`}
                >
                  25 Days ({age25Count})
                </button>
                <button
                  type="button"
                  onClick={() => setAgeFilter((prev) => (prev === '50' ? 'ALL' : '50'))}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                    ageFilter === '50'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-rose-50'
                  }`}
                >
                  50 Days ({age50Count})
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1.5">
            {filteredDeals.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-xs">
                <CheckCircle2 className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                No deals match current filter.
              </div>
            ) : (
              filteredDeals.map((d) => {
                const isSelected = selectedDeal?.id === d.id;
                const totalSvc = d.services?.length || 0;
                const doneSvc = (d.services || []).filter((s) => s.status === 'COMPLETED').length;
                const allDone = totalSvc > 0 && doneSvc === totalSvc;
                const stageMeta = STAGE_LABELS[d.stage] || { label: d.stage, color: 'bg-slate-100 text-slate-700 border-slate-200' };
                const preCrmPayment = Array.isArray(d.payments)
                  ? d.payments.find((p) => p.trancheNumber === 0)
                  : null;
                const isPreCrmDeal = Boolean(preCrmPayment);

                return (
                  <div
                    key={d.id}
                    onClick={() => setSelectedDeal(d)}
                    className={`p-3.5 rounded-xl cursor-pointer transition-all border text-left ${
                      isPreCrmDeal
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
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${stageMeta.color}`}>
                        {stageMeta.label}
                      </span>
                    </div>

                    <div className="font-bold text-sm text-slate-900 mt-1.5 truncate">
                      {d.client?.companyName}
                    </div>

                    <div className="text-xs text-slate-500 mt-0.5 truncate flex items-center justify-between">
                      <span>{d.client?.clientName}</span>
                      <span className="font-mono text-[11px] text-slate-600">{d.client?.phone}</span>
                    </div>

                    {/* Progress Indicator */}
                    <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] gap-2">
                      <span className="text-slate-500">
                        BDM: <strong className="text-slate-700">{d.bdm?.fullName?.split(' ')[0] || 'N/A'}</strong>
                        {d.createdAt && (
                          <span className="ml-1.5 text-[10px] text-slate-400 font-medium">
                            • {getDaysSinceCreated(d.createdAt)}d
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        {(ageFilter === '25' || ageFilter === '50') && (
                          <button
                            type="button"
                            disabled={sendingReminderDealId === d.id}
                            onClick={(e) => handleSendReviewReminder(d, e)}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                              sentReminderDealIds[d.id]
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                            }`}
                            title={`Send review reminder email to ${d.client?.email || 'client'}`}
                          >
                            <Mail className="w-3 h-3" />
                            <span>
                              {sendingReminderDealId === d.id
                                ? 'Sending...'
                                : sentReminderDealIds[d.id]
                                  ? 'Sent'
                                  : 'Reminder'}
                            </span>
                          </button>
                        )}
                        <span
                          className={`font-semibold flex items-center gap-1 ${
                            allDone
                              ? 'text-emerald-700'
                              : 'text-sky-700'
                          }`}
                        >
                          {allDone ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>All Done ({doneSvc}/{totalSvc})</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5 text-sky-600" />
                              <span>{doneSvc}/{totalSvc} Done</span>
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {pagination.totalPages > 1 && (
            <div className="px-3 py-2 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => fetchRmQueue(page - 1)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
              >
                Prev
              </button>
              <span className="font-mono text-[11px]">
                Page <strong>{page}</strong> / {pagination.totalPages} ({pagination.total})
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages || loading}
                onClick={() => fetchRmQueue(page + 1)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>

        {/* RIGHT PANE: Deal Dossier, Live Ops Tracker, & Client Communication Desk */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
          {selectedDeal ? (
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Header */}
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
                    <h3 className="text-base font-bold text-slate-900">{selectedDeal.client?.companyName}</h3>
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded border ${
                        STAGE_LABELS[selectedDeal.stage]?.color || 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {STAGE_LABELS[selectedDeal.stage]?.label || selectedDeal.stage}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>Client: <strong className="text-slate-800">{selectedDeal.client?.clientName}</strong></span>
                    <span>•</span>
                    <span>Phone: <strong className="text-slate-800 font-mono">{selectedDeal.client?.phone}</strong></span>
                    <span>•</span>
                    <span>Email: <strong className="text-slate-800">{selectedDeal.client?.email}</strong></span>
                    {isSelectedPreCrm && (
                      <>
                        <span>•</span>
                        <span className="font-semibold text-amber-800">
                          Already Collected: ₹{Math.round(Number(selectedPreCrmPayment?.amount || 0)).toLocaleString('en-IN')}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {(ageFilter === '25' || ageFilter === '50') && (
                    <button
                      type="button"
                      disabled={sendingReminderDealId === selectedDeal.id}
                      onClick={(e) => handleSendReviewReminder(selectedDeal, e)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 transition shadow-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>
                        {sendingReminderDealId === selectedDeal.id
                          ? 'Sending...'
                          : sentReminderDealIds[selectedDeal.id]
                            ? 'Reminder Sent'
                            : 'Send Reminder'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenDossier && onOpenDossier(selectedDeal.id)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md border border-slate-300 flex items-center gap-1.5 transition shadow-xs whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4 text-slate-500" /> Full Modal Dossier
                  </button>
                </div>
              </div>
                );
              })()}

              {/* DEAL STATUS & CLOSURE READINESS BANNER */}
              <div
                className={`p-3.5 rounded-xl border flex items-start gap-3 text-xs ${
                  selectedDeal.stage === 'CLOSED'
                    ? 'bg-slate-50 border-slate-300 text-slate-800'
                    : selectedDealAllServicesDone
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-sky-50 border-sky-300 text-sky-900'
                }`}
              >
                {selectedDeal.stage === 'CLOSED' ? (
                  <CheckCheck className="w-5 h-5 text-slate-700 mt-0.5 flex-shrink-0" />
                ) : selectedDealAllServicesDone ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 mt-0.5 flex-shrink-0" />
                ) : (
                  <Clock className="w-5 h-5 text-sky-700 mt-0.5 flex-shrink-0" />
                )}

                <div className="flex-1 space-y-0.5">
                  <div className="font-bold text-sm">
                    {selectedDeal.stage === 'CLOSED'
                      ? 'Workflow Closed — Client Handover & Compliance Renewals Completed'
                      : selectedDealAllServicesDone
                      ? 'Ready to Close Deal — All Services Completed by Operations Team'
                      : `Deal Status: OPEN — Operations Filing in Progress (${selectedDealCompletedServices}/${selectedDealTotalServices} Services Completed)`}
                  </div>
                  <div className="text-xs leading-relaxed opacity-90">
                    {selectedDeal.stage === 'CLOSED'
                      ? 'This client has received all deliverables and has been enrolled into the annual compliance renewal schedule.'
                      : selectedDealAllServicesDone
                      ? 'Every service in this deal has been cleared by operations specialists. RM can perform final handover verification, schedule recurring renewals, and close the workflow.'
                      : `A deal is an overarching file containing multiple services. It will remain OPEN until all ${selectedDealTotalServices} services are completed by operations (${selectedDealIncompleteCount} pending). RM can communicate with the client to acquire necessary details or provide updates for in-progress services, and deliver completed filings.`}
                  </div>
                </div>
              </div>

              {/* 1. BDM ONBOARDING DOSSIER DETAILS */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-3.5 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <h4 className="font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-slate-500" /> 1. BDM Onboarding Dossier & Details
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Filled by BDM: <strong className="text-slate-800">{selectedDeal.bdm?.fullName || 'BDM'}</strong>
                    {selectedDeal.coBdms?.length > 0 && ` + ${selectedDeal.coBdms.map((c) => c.fullName).join(', ')}`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Company & Tax IDs</span>
                    <div className="font-bold text-slate-900">{selectedDeal.client?.companyName}</div>
                    <div className="text-slate-600 font-mono text-[11px]">
                      PAN: <strong>{selectedDeal.client?.panNumber || 'N/A'}</strong>
                    </div>
                    {selectedDeal.client?.gstin && (
                      <div className="text-slate-600 font-mono text-[11px]">
                        GSTIN: <strong>{selectedDeal.client.gstin}</strong>
                      </div>
                    )}
                  </div>

                  <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Registered Office</span>
                    <div className="text-slate-800 leading-snug">
                      {selectedDeal.client?.billingAddress || 'No street address provided'}
                    </div>
                    <div className="text-slate-500 text-[11px]">
                      {[selectedDeal.client?.city, selectedDeal.client?.state, selectedDeal.client?.pincode]
                        .filter(Boolean)
                        .join(', ') || 'Location N/A'}
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">Commercial Terms</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTotalDealId(selectedDeal.id);
                          setEditingTotalDealAmount(selectedDeal.totalAmount || 0);
                        }}
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-bold underline cursor-pointer"
                      >
                        Edit Deal Amount
                      </button>
                    </div>
                    {editingTotalDealId === selectedDeal.id ? (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center gap-1">
                          <span className="font-bold text-xs">₹</span>
                          <input
                            type="number"
                            min="1"
                            value={editingTotalDealAmount}
                            onChange={(e) => setEditingTotalDealAmount(e.target.value)}
                            onWheel={(e) => e.target.blur()}
                            className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-800"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleSaveTotalDealAmount}
                            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-white rounded text-[10px] font-bold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTotalDealId(null)}
                            className="px-1.5 py-0.5 text-slate-500 hover:text-slate-800 text-[10px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="font-bold text-slate-900 text-sm">
                          Total: ₹{Number(selectedDeal.totalAmount || 0).toLocaleString('en-IN')}
                        </div>
                        <div className="text-emerald-700 font-medium text-[11px]">
                          Received: ₹{Number(selectedDeal.amountReceived || 0).toLocaleString('en-IN')}
                        </div>
                        {Number(selectedDeal.pendingAmount) > 0 ? (
                          <div className="text-amber-700 font-medium text-[11px]">
                            Pending Balance: ₹{Number(selectedDeal.pendingAmount).toLocaleString('en-IN')}
                          </div>
                        ) : (
                          <div className="text-emerald-700 font-bold text-[11px]">✓ 100% Paid in Full</div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Directors */}
                {selectedDeal.client?.directors?.length > 0 && (
                  <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-2">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">
                      Directors on File ({selectedDeal.client.directors.length})
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {selectedDeal.client.directors.map((dir, idx) => (
                        <div key={idx} className="p-2 bg-slate-50 rounded border border-slate-100 text-[11px]">
                          <div className="font-semibold text-slate-900">{dir.name}</div>
                          {dir.din && <div className="text-slate-500 font-mono text-[10px]">DIN: {dir.din}</div>}
                          {dir.pan && <div className="text-slate-500 font-mono text-[10px]">PAN: {dir.pan}</div>}
                          {dir.phone && <div className="text-slate-500 font-mono text-[10px]">{dir.phone}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Remarks / BDM Note */}
                {selectedDeal.remarks && (
                  <div className="p-2.5 bg-amber-50/70 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                    <strong>BDM Notes:</strong> {selectedDeal.remarks}
                  </div>
                )}

                {/* Payment Tranches, Remarks & Narrations */}
                {selectedDeal.payments?.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">
                      Payment Tranches, Remarks &amp; Narrations ({selectedDeal.payments.length})
                    </span>
                    <div className="space-y-2">
                      {[...selectedDeal.payments]
                        .sort((a, b) => (a.trancheNumber || 1) - (b.trancheNumber || 1))
                        .map((p) => {
                          const remarkText = p.remarks || null;
                          const accountsNarration = p.narration || null;
                          const statusBadge =
                            p.status === 'VERIFIED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : p.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200';
                          return (
                            <div
                              key={p.id}
                              className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5 text-xs shadow-2xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-slate-900">
                                    Tranche #{p.trancheNumber}: ₹{Number(p.amount || 0).toLocaleString('en-IN')}
                                  </span>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${statusBadge}`}>
                                    {p.status}
                                  </span>
                                  {p.paymentMode && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                      {p.paymentMode}
                                    </span>
                                  )}
                                  {p.accountName && (
                                    <span className="text-[11px] text-slate-600 font-medium">{p.accountName}</span>
                                  )}
                                  {p.cashCollectorName && (
                                    <span className="text-[11px] text-slate-600">Collector: {p.cashCollectorName}</span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2">
                                  {p.transactionReference && <span>Ref: {p.transactionReference}</span>}
                                  {p.paymentDate && (
                                    <span>{new Date(p.paymentDate).toLocaleDateString('en-IN')}</span>
                                  )}
                                </div>
                              </div>

                              <div className="text-[11px] text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5">
                                <span className="font-semibold text-slate-800">Payment Remark: </span>
                                <span className={remarkText ? 'text-slate-700' : 'text-slate-400 italic'}>
                                  {remarkText || 'No remark filled'}
                                </span>
                              </div>

                              <div className="text-[11px] text-emerald-900 bg-emerald-50/60 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                                <span className="font-semibold">Accounts Narration: </span>
                                <span className={accountsNarration ? 'text-emerald-900' : 'text-emerald-700/70 italic'}>
                                  {accountsNarration || 'No narration filled'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Attached Files Bifurcated by Document Category */}
                {selectedDeal.documents?.length > 0 && (() => {
                  const docs = selectedDeal.documents;
                  const isDeliverableDoc = (d) =>
                    d.documentType === 'FINAL_DELIVERABLE_CERTIFICATE' ||
                    d.documentType === 'DELIVERABLE_CERTIFICATE' ||
                    d.documentType === 'GOVT_FILING_CHALLAN' ||
                    d.documentType === 'MCA_FORM';
                  const isPaymentDoc = (d) => d.documentType === 'PAYMENT_PROOF';
                  const isAgreementDoc = (d) =>
                    d.documentType === 'LEGAL_AGREEMENT' ||
                    d.documentType === 'SERVICE_AGREEMENT' ||
                    (d.title && d.title.toLowerCase().includes('signed document')) ||
                    (d.title && d.title.toLowerCase().includes('signed agreement'));
                  const isKycDoc = (d) =>
                    d.documentType?.startsWith('KYC_') ||
                    d.documentType === 'INCORPORATION_FORM' ||
                    d.documentType === 'DIRECTOR_ID';

                  const docCategories = [
                    {
                      key: 'deliverables',
                      label: 'Deliverables & Certificates',
                      items: docs.filter(isDeliverableDoc),
                      boxClass: 'bg-emerald-50/50 border-emerald-200',
                      headerClass: 'text-emerald-800',
                      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                      iconClass: 'text-emerald-600',
                    },
                    {
                      key: 'payments',
                      label: 'Payment Proofs',
                      items: docs.filter(isPaymentDoc),
                      boxClass: 'bg-amber-50/50 border-amber-200',
                      headerClass: 'text-amber-900',
                      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
                      iconClass: 'text-amber-600',
                    },
                    {
                      key: 'agreements',
                      label: 'Agreements & Legal',
                      items: docs.filter(isAgreementDoc),
                      boxClass: 'bg-indigo-50/50 border-indigo-200',
                      headerClass: 'text-indigo-900',
                      badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
                      iconClass: 'text-indigo-600',
                    },
                    {
                      key: 'kyc',
                      label: 'KYC & Incorporation Docs',
                      items: docs.filter(isKycDoc),
                      boxClass: 'bg-sky-50/50 border-sky-200',
                      headerClass: 'text-sky-900',
                      badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
                      iconClass: 'text-sky-600',
                    },
                    {
                      key: 'other',
                      label: 'Other Supporting Documents',
                      items: docs.filter(
                        (d) => !isDeliverableDoc(d) && !isPaymentDoc(d) && !isAgreementDoc(d) && !isKycDoc(d)
                      ),
                      boxClass: 'bg-slate-50/80 border-slate-200',
                      headerClass: 'text-slate-700',
                      badgeClass: 'bg-slate-200/70 text-slate-700 border-slate-300',
                      iconClass: 'text-slate-500',
                    },
                  ].filter((cat) => cat.items.length > 0);

                  return (
                    <div className="space-y-2.5 pt-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">
                        Deal Files & Verification Documents ({docs.length})
                      </span>
                      <div className="space-y-2.5">
                        {docCategories.map((cat) => (
                          <div key={cat.key} className={`p-3 rounded-xl border space-y-2 ${cat.boxClass}`}>
                            <div className="flex items-center justify-between">
                              <span className={`text-[11px] font-bold uppercase tracking-wide flex items-center gap-1.5 ${cat.headerClass}`}>
                                <FolderOpen className={`w-3.5 h-3.5 ${cat.iconClass}`} />
                                {cat.label}
                              </span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${cat.badgeClass}`}>
                                {cat.items.length}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {cat.items.map((doc) => (
                                <div
                                  key={doc.id}
                                  className="p-2 bg-white border border-slate-200 rounded-lg flex items-center justify-between text-xs shadow-2xs"
                                >
                                  <div className="flex items-center space-x-2 truncate mr-2">
                                    <FileText className={`w-3.5 h-3.5 flex-shrink-0 ${cat.iconClass}`} />
                                    <span className="font-medium text-slate-800 truncate" title={doc.title || doc.fileName}>
                                      {doc.title || doc.fileName}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handlePreviewDocument(doc.id)}
                                    className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium flex items-center gap-1 transition shrink-0"
                                  >
                                    <Eye className="w-3 h-3" /> Preview
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* 2. LIVE OPERATIONS SERVICES & FILING MILESTONES (Real-Time Reflection) */}
              <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-3.5 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-slate-200 gap-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-slate-500" /> 2. Operations Live Milestone Tracker ({selectedDeal.services?.length || 0})
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Live Status: <strong className="text-slate-800">{selectedDealCompletedServices} of {selectedDealTotalServices}</strong> Services Completed
                  </span>
                </div>

                <div className="space-y-3">
                  {selectedDeal.services?.map((svc) => {
                    const isCompleted = svc.status === 'COMPLETED';
                    const statusCfg = getServiceStatusConfig(svc.status);
                    const StatusIcon = statusCfg.icon;

                    return (
                      <div
                        key={svc.id}
                        className={`p-3.5 rounded-xl border transition ${
                          isCompleted
                            ? 'bg-emerald-50/40 border-emerald-300'
                            : 'bg-slate-50/70 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h5 className="text-sm font-bold text-slate-900">{svc.serviceName}</h5>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${statusCfg.leftBadgeClass}`}
                              >
                                {svc.status}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                              {editingSvcId === svc.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <span className="font-bold text-slate-700">Fee: ₹</span>
                                  <input
                                    type="number"
                                    min="0"
                                    value={editingSvcAmount}
                                    onChange={(e) => setEditingSvcAmount(e.target.value)}
                                    onWheel={(e) => e.target.blur()}
                                    className="w-24 bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-800"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveServiceDealAmount(svc.id, editingSvcAmount)}
                                    className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-white rounded text-[10px] font-bold cursor-pointer"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingSvcId(null)}
                                    className="px-1.5 py-0.5 text-slate-500 hover:text-slate-800 text-[10px] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5">
                                  
                                </span>
                              )}
                              <span>
                                Assigned Specialist: <strong className="text-slate-700">{svc.assignedOpsUser?.fullName || 'In Operations Pool'}</strong>
                              </span>
                              {svc.govApplicationNumber && (
                                <>
                                  <span>•</span>
                                  <span>
                                    SRN / Govt Ref: <strong className="font-mono text-slate-800">{svc.govApplicationNumber}</strong>
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="self-start sm:self-auto">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${statusCfg.rightBadgeClass}`}>
                              <StatusIcon className={statusCfg.iconClass} /> {statusCfg.label}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. WORKFLOW CLOSURE GATE & RECURRING RENEWALS (ENABLED ONLY WHEN ALL SERVICES ARE COMPLETED) */}
              <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-purple-600" /> 3. Final Handover & Recurring Compliance Gate
                  </h4>
                  <span className="text-[11px] text-slate-500">Stage 09 Closure Gate</span>
                </div>

                {!selectedDealAllServicesDone ? (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-3">
                    <Lock className="w-5 h-5 text-amber-700 mt-0.5 flex-shrink-0" />
                    <div className="space-y-1">
                      <div className="font-bold text-sm">Deal Closure Locked: Services Still in Progress</div>
                      <div className="leading-relaxed">
                        A deal cannot be closed while individual services remain pending. There are currently <strong>{selectedDealIncompleteCount} service(s)</strong> still being processed by the Operations team. Once all services reach <strong>COMPLETED</strong>, this closure gate will unlock automatically.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Handover Verification */}
                    <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Client Delivery Verification
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                        <div className="p-2.5 bg-white border border-slate-200 rounded-md flex items-center space-x-2">
                          <Check className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" />
                          <span>All {selectedDealTotalServices} Services Completed & Verified</span>
                        </div>
                        <div className="p-2.5 bg-white border border-slate-200 rounded-md flex items-center space-x-2">
                          <Check className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" />
                          <span>Accounts Clearance / Balance Check</span>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs text-slate-600 font-medium block mb-1">
                          Client Handover Communication Notes:
                        </label>
                        <textarea
                          rows={2}
                          value={handoverNotes}
                          onChange={(e) => setHandoverNotes(e.target.value)}
                          placeholder="Document conversation with client, confirmation of certificate receipt, next steps briefed..."
                          className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-slate-800"
                        />
                      </div>
                    </div>

                    {/* Stage 09 Handover Action Button */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-200">
                      <div>
                        <div className="font-bold text-slate-900 text-xs">Stage 09: Complete Handover & Close CRM Workflow</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Completes client handover and closes the CRM workflow.
                        </div>
                      </div>

                      {selectedDeal.stage !== 'CLOSED' ? (
                        <button
                          type="button"
                          onClick={handleCompleteHandover}
                          disabled={actionLoading}
                          className="w-full sm:w-auto px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center justify-center gap-2 transition disabled:opacity-50"
                        >
                          <Briefcase className="w-4 h-4" />
                          <span>Close CRM Workflow (Stage 09 Complete)</span>
                        </button>
                      ) : (
                        <div className="px-3.5 py-2 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5">
                          <Check className="w-4 h-4 text-emerald-600" /> Workflow Closed
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-400 text-xs">
              Select an operations file to view dossier details and communicate with client.
            </div>
          )}
        </div>
      </div>

      {/* DOCUMENT PREVIEW MODAL */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="font-semibold text-xs text-slate-800 flex items-center gap-2 truncate mr-3">
                <FileText className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                <span className="font-bold truncate">{previewDoc.title || previewDoc.fileName}</span>
                <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">({previewDoc.fileName})</span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <a
                  href={previewDoc.signedUrl}
                  download={previewDoc.fileName}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 rounded border border-slate-300 text-xs font-semibold flex items-center gap-1 transition shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 font-bold text-sm"
                >
                  ✕
                </button>
              </div>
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
