import React, { useState, useEffect } from 'react';
import LeadManagementWorkbench from './LeadManagementWorkbench';
import DashboardStats from './DashboardStats';
import DealsTable from './DealsTable';
import PortalLoader from './PortalLoader';
import AdminVisualDashboard from './AdminVisualDashboard';
import OpsManagerVisualDashboard from './OpsManagerVisualDashboard';
import OverdueLeadsPoolTab from './OverdueLeadsPoolTab';
import {
  TrendingUp,
  UserPlus,
  Users,
  Briefcase,
  CreditCard,
  Scale,
  Cog,
  Send,
  Download,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowUpRight,
  Edit3,
  RefreshCw,
  Eye,
  Building2,
  Phone,
  Mail,
  ChevronRight,
  FileSpreadsheet,
  Check,
  X,
  ShieldCheck,
  Percent,
  Layers,
  Trash2,
  Crown,
  ClipboardList,
  Calendar,
  KeyRound,
  EyeOff,
  Loader2,
  Award,
  LifeBuoy,
  Image as ImageIcon,
} from 'lucide-react';
import api from '../lib/api';
import { toast } from '../context/ToastContext';
import CountryCodePhoneInput from './CountryCodePhoneInput';
import {
  exportDealsToCsv,
  exportClientsToCsv,
  exportBdmPerformanceToCsv,
  exportDepartmentMembersToCsv,
  exportLeadsToCsv,
} from '../lib/exportCsv';

const STAGE_LABELS = {
  STAGE_01_PAYMENT_RECEIVED: { label: '01. Payment Rcvd', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  STAGE_02_DOCUMENTS_COLLECTED: { label: '02. Docs Collected', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  STAGE_04_ACCOUNTS_VERIFICATION: { label: '04. Accounts Queue', color: 'bg-amber-50 text-amber-800 border-amber-300' },
  STAGE_04_ACCOUNTS_REJECTED: { label: '04. Accounts Rejected', color: 'bg-rose-50 text-rose-700 border-rose-300' },
  STAGE_05_LEGAL_VERIFICATION: { label: '05. Legal Scrutiny', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  STAGE_05_LEGAL_REJECTED: { label: '05. Legal Rejected', color: 'bg-rose-50 text-rose-700 border-rose-300' },
  STAGE_06_OPERATIONS_PROCESSING: { label: '06. In Operations', color: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  STAGE_07_SERVICE_COMPLETED: { label: '07. Service Done', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  STAGE_08_FINAL_DOCS_DELIVERED: { label: '08. Docs Delivered', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  STAGE_09_RM_HANDOVER: { label: '09. RM Handover', color: 'bg-slate-100 text-slate-800 border-slate-300' },
  CLOSED: { label: 'Deal Closed', color: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
};

function getAccountGstDivisor(accountName) {
  return ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(String(accountName || '').trim().toLowerCase()) ? 1 : 1.18;
}

function getDealBaseVerifiedCollected(d) {
  if (d.payments && Array.isArray(d.payments) && d.payments.length > 0) {
    return d.payments
      .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
      .reduce((sum, p) => sum + Number(p.amount || 0) / getAccountGstDivisor(p.accountName || d.receivingAccount), 0);
  }
  if (d.isAccountsVerified || !['STAGE_01_PAYMENT_RECEIVED', 'STAGE_02_DOCUMENTS_COLLECTED', 'STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage)) {
    return Number(d.amountReceived || 0) / getAccountGstDivisor(d.receivingAccount);
  }
  return 0;
}

function getDealVerifiedCollected(d) {
  if (d.payments && Array.isArray(d.payments) && d.payments.length > 0) {
    return d.payments
      .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  }
  if (d.isAccountsVerified || !['STAGE_01_PAYMENT_RECEIVED', 'STAGE_02_DOCUMENTS_COLLECTED', 'STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage)) {
    return Number(d.amountReceived || 0);
  }
  return 0;
}

function isDealAccountsVerified(d) {
  return Boolean(d.isAccountsVerified || !['STAGE_01_PAYMENT_RECEIVED', 'STAGE_02_DOCUMENTS_COLLECTED', 'STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage));
}

function buildOverviewFromDeals(deals = [], users = [], stats = null) {
  const totalDeals = deals.length;
  const totalRevenue = deals.reduce((sum, d) => sum + Number(d.totalAmount || 0), 0);
  const totalCollected = deals.reduce((sum, d) => sum + getDealVerifiedCollected(d), 0);
  const totalPending = Math.max(0, totalRevenue - totalCollected);
  const avgDealSize = totalDeals > 0 ? Math.round(totalRevenue / totalDeals) : 0;
  const collectionRate = totalRevenue > 0 ? Math.round((totalCollected / totalRevenue) * 100) : 0;

  // Extract unique clients
  const uniqueClients = new Set();
  deals.forEach((d) => {
    if (d.client?.id) uniqueClients.add(d.client.id);
    else if (d.clientId) uniqueClients.add(d.clientId);
    else if (d.client?.companyName) uniqueClients.add(d.client.companyName);
  });
  const totalClients = Math.max(uniqueClients.size, stats?.counts?.totalClients || uniqueClients.size);

  // Group BDM Performance
  const bdmMap = new Map();
  (users || []).filter((u) => u.role === 'BDM').forEach((u) => {
    bdmMap.set(u.id, {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      leaderName: u.leaderName || 'Management',
      salesTarget: Number(u.salesTarget || 500000),
      dealsCount: 0,
      totalRevenue: 0,
      totalCollected: 0,
      totalPending: 0,
      achievementPercent: 0,
      closedDealsCount: 0,
      activeDealsCount: 0,
      avgDealSize: 0,
      isActive: u.isActive !== false,
    });
  });

  deals.forEach((d) => {
    const leadBdmId = d.bdm?.id || d.bdmId;
    const coBdmList = (d.coBdms || []).map((cb) => (typeof cb === 'string' ? cb : cb.id)).filter(Boolean);
    const participantIds = Array.from(new Set([leadBdmId, ...coBdmList].filter(Boolean)));
    const splitCount = participantIds.length || 1;
    const splitFactor = 1 / splitCount;

    // 1. Remove 18% GST for GST accounts (per-tranche for collected amounts, skip for Non-GST Tendermart private limited)
    const gstDivisor = getAccountGstDivisor(d.receivingAccount);
    const baseTotalRevenue = Number(d.totalAmount || 0) / gstDivisor;
    const baseVerifiedCollected = getDealBaseVerifiedCollected(d);
    const basePending = Math.max(0, baseTotalRevenue - baseVerifiedCollected);

    // 2. Then divide equally among primary BDM and co-BDMs (with per-tranche Co-BDM split support)
    const revShare = baseTotalRevenue * splitFactor;
    const pendShare = basePending * splitFactor;

    const ensureBdmEntry = (pId) => {
      if (!bdmMap.has(pId)) {
        const foundUser = (users || []).find((u) => u.id === pId);
        bdmMap.set(pId, {
          id: pId,
          fullName: foundUser?.fullName || (pId === leadBdmId ? d.bdm?.fullName : 'BDM Member') || 'BDM Member',
          email: foundUser?.email || (pId === leadBdmId ? d.bdm?.email : '') || '',
          workEmail: foundUser?.workEmail || (pId === leadBdmId ? d.bdm?.workEmail : '') || '',
          phone: foundUser?.phone || '',
          salesTarget: Number(foundUser?.salesTarget || 500000),
          dealsCount: 0,
          totalRevenue: 0,
          totalCollected: 0,
          totalPending: 0,
          achievementPercent: 0,
          closedDealsCount: 0,
          activeDealsCount: 0,
          avgDealSize: 0,
          isActive: true,
        });
      }
      return bdmMap.get(pId);
    };

    if (d.payments && Array.isArray(d.payments) && d.payments.length > 0) {
      d.payments
        .filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
        .forEach((p) => {
          const exGst = Number(p.amount || 0) / getAccountGstDivisor(p.accountName || d.receivingAccount);
          let trancheParticipants;
          if (p.splitWithCoBdm === false) {
            trancheParticipants = leadBdmId ? [leadBdmId] : [];
          } else if (p.coBdmId) {
            trancheParticipants = Array.from(new Set([leadBdmId, p.coBdmId].filter(Boolean)));
          } else {
            trancheParticipants = participantIds;
          }
          const share = exGst / (trancheParticipants.length || 1);
          trancheParticipants.forEach((pId) => {
            const b = ensureBdmEntry(pId);
            b.totalCollected += share;
          });
        });
    } else {
      const collShare = baseVerifiedCollected * splitFactor;
      participantIds.forEach((pId) => {
        const b = ensureBdmEntry(pId);
        b.totalCollected += collShare;
      });
    }

    participantIds.forEach((pId) => {
      const b = ensureBdmEntry(pId);
      b.dealsCount += 1;
      b.totalRevenue += revShare;
      b.totalPending += pendShare;
      if (d.stage === 'CLOSED') b.closedDealsCount += 1;
      else b.activeDealsCount += 1;
    });
  });

  const bdmPerformance = Array.from(bdmMap.values()).map((b) => {
    const target = b.salesTarget || 500000;
    const roundedRev = Math.round(b.totalRevenue);
    const roundedColl = Math.round(b.totalCollected);
    const roundedPend = Math.max(0, roundedRev - roundedColl);
    return {
      ...b,
      totalRevenue: roundedRev,
      totalCollected: roundedColl,
      totalPending: roundedPend,
      achievementPercent: target > 0 ? Math.round((roundedColl / target) * 100) : 0,
      avgDealSize: b.dealsCount > 0 ? Math.round(roundedRev / b.dealsCount) : 0,
    };
  });

  // Accounts Performance
  const accountsMap = new Map();
  (users || []).filter((u) => u.role === 'ACCOUNTS').forEach((u) => {
    accountsMap.set(u.id, {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      assignedDealsCount: 0,
      dealsVerifiedCount: 0,
      paymentsVerifiedCount: 0,
      totalVerifiedAmount: 0,
    });
  });

  deals.forEach((d) => {
    const accId = d.assignedAccountsUserId || d.accountsVerifiedById;
    if (accId && !accountsMap.has(accId)) {
      accountsMap.set(accId, {
        id: accId,
        fullName: d.assignedAccountsUser?.fullName || d.accountsVerifiedBy?.fullName || 'Accounts Executive',
        email: d.assignedAccountsUser?.email || '',
        phone: '',
        assignedDealsCount: 0,
        dealsVerifiedCount: 0,
        paymentsVerifiedCount: 0,
        totalVerifiedAmount: 0,
      });
    }

    if (d.assignedAccountsUserId && accountsMap.has(d.assignedAccountsUserId)) {
      accountsMap.get(d.assignedAccountsUserId).assignedDealsCount += 1;
    }
    if (d.isAccountsVerified && d.accountsVerifiedById && accountsMap.has(d.accountsVerifiedById)) {
      accountsMap.get(d.accountsVerifiedById).dealsVerifiedCount += 1;
    }

    // Tally all verified current-period payments (exclude Pre-CRM Tranche #0)
    (d.payments || []).forEach((p) => {
      if (p.status === 'VERIFIED' && p.trancheNumber !== 0) {
        const verifierId =
          (p.verifiedById && accountsMap.has(p.verifiedById) ? p.verifiedById : null) ||
          (d.accountsVerifiedById && accountsMap.has(d.accountsVerifiedById) ? d.accountsVerifiedById : null) ||
          d.assignedAccountsUserId;
        if (verifierId && accountsMap.has(verifierId)) {
          const acc = accountsMap.get(verifierId);
          acc.paymentsVerifiedCount += 1;
          acc.totalVerifiedAmount += Number(p.amount || 0);
        }
      }
    });
  });
  const accountsPerformance = Array.from(accountsMap.values());

  // Legal Performance
  const legalMap = new Map();
  (users || []).filter((u) => u.role === 'LEGAL').forEach((u) => {
    legalMap.set(u.id, {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      assignedDealsCount: 0,
      dealsVerifiedCount: 0,
    });
  });
  deals.forEach((d) => {
    if (d.assignedLegalUserId && legalMap.has(d.assignedLegalUserId)) {
      legalMap.get(d.assignedLegalUserId).assignedDealsCount += 1;
    }
    if (d.isLegalVerified && d.legalVerifiedById && legalMap.has(d.legalVerifiedById)) {
      legalMap.get(d.legalVerifiedById).dealsVerifiedCount += 1;
    }
  });
  const legalPerformance = Array.from(legalMap.values());

  // Operations Performance
  const opsMap = new Map();
  (users || [])
    .filter(
      (u) =>
        u.role === 'OPERATIONS' ||
        (u.email || '').toLowerCase().trim() === 'm.mahalakshmi@corporatemart.com'
    )
    .forEach((u) => {
    opsMap.set(u.id, {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      totalServices: 0,
      completedServices: 0,
      inProgressServices: 0,
      pendingServices: 0,
      holdServices: 0,
      totalFee: 0,
      completionRate: 0,
    });
  });
  const kinjalOpEntry = Array.from(opsMap.values()).find(
    (op) =>
      (op.email || '').toLowerCase().trim() === 'kinjal.pandya@corporatemart.com' ||
      (op.fullName || '').toLowerCase().includes('kinjal')
  );
  deals.forEach((d) => {
    (d.services || []).forEach((s) => {
      const opsId = s.assignedOpsUserId || d.assignedOpsUserId;
      if (opsId && opsMap.has(opsId)) {
        const op = opsMap.get(opsId);
        op.totalServices += 1;
        op.totalFee += Number(s.serviceFee || 0);
        if (s.status === 'COMPLETED') op.completedServices += 1;
        else if (s.status === 'HOLD') op.holdServices += 1;
        else if (['IN_PROGRESS', 'DRAFT_SHARED', 'GOVT_SUBMITTED', 'QUERY_RAISED', 'APPROVED'].includes(s.status)) {
          op.inProgressServices += 1;
        } else op.pendingServices += 1;
      }
      if (
        kinjalOpEntry &&
        (s.notes || '').toLowerCase().includes('pitch deck is sent to client') &&
        opsId !== kinjalOpEntry.id
      ) {
        kinjalOpEntry.totalServices += 1;
        kinjalOpEntry.completedServices += 1;
        kinjalOpEntry.totalFee += Number(s.serviceFee || 0);
      }
    });
  });
  const opsPerformance = Array.from(opsMap.values()).map((op) => {
    const countable = Math.max(0, op.totalServices - (op.holdServices || 0));
    return {
      ...op,
      completionRate: countable > 0 ? Math.round((op.completedServices / countable) * 100) : 0,
    };
  });

  // RM Performance
  const rmMap = new Map();
  (users || []).filter((u) => u.role === 'RM').forEach((u) => {
    rmMap.set(u.id, {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      renewalsCount: 0,
    });
  });
  const rmPerformance = Array.from(rmMap.values());

  // Stage Map
  const stageMap = {};
  deals.forEach((d) => {
    if (!stageMap[d.stage]) {
      stageMap[d.stage] = { count: 0, totalAmount: 0, amountReceived: 0, pendingAmount: 0 };
    }
    stageMap[d.stage].count += 1;
    stageMap[d.stage].totalAmount += Number(d.totalAmount || 0);
    stageMap[d.stage].amountReceived += Number(d.amountReceived || 0);
    stageMap[d.stage].pendingAmount += Number(d.pendingAmount || 0);
  });

  return {
    summary: {
      totalDeals,
      totalClients,
      totalRevenue,
      totalCollected,
      totalPending,
      avgDealSize,
      collectionRate,
    },
    stageMap,
    bdmPerformance,
    accountsPerformance,
    legalPerformance,
    opsPerformance,
    rmPerformance,
    allDeals: deals,
    recentDeals: deals.slice(0, 8),
  };
}

export default function AdminDashboard({
  currentUser,
  onOpenDossier,
  onRefreshParent,
  onConvertToDeal,
  initialDeals = [],
  initialStats = null,
  stats = null,
  onCollectBalance,
  onEditDeal,
  highlightLeadId,
  controlledTab,
  onTabChange,
  hideSubTabs = false,
}) {
  const [loading, setLoading] = useState(true);
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  const [dashboardView, setDashboardView] = useState('sales'); // 'sales' | 'operations'
  const [selectedBranch, setSelectedBranch] = useState('ALL'); // 'ALL' | 'Ahmedabad' | 'Chennai'
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return istNow.toISOString().slice(0, 7);
  });
  const [opsDashboardData, setOpsDashboardData] = useState(null);
  const [opsDashboardLoading, setOpsDashboardLoading] = useState(false);
  const [data, setData] = useState(() => {
    if (initialDeals && initialDeals.length > 0) {
      return buildOverviewFromDeals(initialDeals, [], initialStats);
    }
    return null;
  });
  const [clients, setClients] = useState([]);
  const [internalSubTab, setInternalSubTab] = useState(controlledTab || 'dashboard');
  const activeSubTab = controlledTab !== undefined ? controlledTab : internalSubTab;
  const setActiveSubTab = (tabId) => {
    setInternalSubTab(tabId);
    if (onTabChange) onTabChange(tabId);
  };
  const [lmsCount, setLmsCount] = useState(0);
  const [lmsAnalytics, setLmsAnalytics] = useState(null);
  const [overduePoolCount, setOverduePoolCount] = useState(0);
  
  // Master Pipeline tab filter & search
  const [pipelineFilterId, setPipelineFilterId] = useState('ALL');
  const [pipelineStageKey, setPipelineStageKey] = useState(null);
  const [pipelineSearch, setPipelineSearch] = useState('');

  // Switch to LMS subtab if a specific lead is highlighted
  useEffect(() => {
    if (highlightLeadId) {
      setActiveSubTab('lms');
    }
  }, [highlightLeadId]);

  // Deals tab filter & search
  const [dealSearch, setDealSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [bdmFilter, setBdmFilter] = useState('ALL');
  const [dealFilterYear, setDealFilterYear] = useState(() => String(new Date().getFullYear()));
  const [dealFilterMonth, setDealFilterMonth] = useState(() => String(new Date().getMonth() + 1).padStart(2, '0'));
  const [dealFilterDate, setDealFilterDate] = useState(''); // 'YYYY-MM-DD' (null/empty by default)
  const [dealMonitorPage, setDealMonitorPage] = useState(1);
  const [showMonthYearPicker, setShowMonthYearPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Math.max(2026, new Date().getFullYear()));

  // Clients tab filter & search
  const [clientSearch, setClientSearch] = useState('');
  const [deletingClientId, setDeletingClientId] = useState(null);

  // Deleted Records tab state
  const [deletedRecords, setDeletedRecords] = useState([]);
  const [deletedCounts, setDeletedCounts] = useState({ total: 0, deals: 0, leads: 0 });
  const [deletedLoading, setDeletedLoading] = useState(false);
  const [deletedFilterType, setDeletedFilterType] = useState('ALL'); // 'ALL' | 'DEAL' | 'LEAD'
  const [deletedSearch, setDeletedSearch] = useState('');
  const [selectedDeletedRecord, setSelectedDeletedRecord] = useState(null);

  const fetchDeletedRecords = async () => {
    try {
      setDeletedLoading(true);
      const res = await api.get('/dashboard/deleted-records', {
        params: { type: deletedFilterType, search: deletedSearch.trim() },
      });
      setDeletedRecords(res.data?.records || []);
      setDeletedCounts(res.data?.counts || { total: 0, deals: 0, leads: 0 });
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load deleted records.');
    } finally {
      setDeletedLoading(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'deleted') {
      fetchDeletedRecords();
    }
  }, [activeSubTab, deletedFilterType]);

  // Target editing state
  const [editingTargetUserId, setEditingTargetUserId] = useState(null);
  const [targetInputValue, setTargetInputValue] = useState('');
  const [savingTarget, setSavingTarget] = useState(false);

  // Export menu toggle
  const [showExportMenu, setShowExportMenu] = useState(false);

  // Receiving Accounts active/inactive state
  const [receivingAccounts, setReceivingAccounts] = useState([]);
  const [togglingAccountName, setTogglingAccountName] = useState(null);

  const fetchReceivingAccounts = async () => {
    try {
      const res = await api.get('/dashboard/receiving-accounts');
      if (Array.isArray(res.data?.accounts)) {
        setReceivingAccounts(res.data.accounts);
      }
    } catch {
      // silent fallback
    }
  };

  useEffect(() => {
    if (activeSubTab === 'accounts') {
      fetchReceivingAccounts();
    }
  }, [activeSubTab]);

  const handleToggleReceivingAccount = async (acc) => {
    try {
      setTogglingAccountName(acc.name);
      const res = await api.patch('/dashboard/receiving-accounts', {
        name: acc.name,
        isActive: !acc.isActive,
      });
      if (Array.isArray(res.data?.accounts)) {
        setReceivingAccounts(res.data.accounts);
      }
      toast.success(res.data?.message || `${acc.name} updated.`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update account status.');
    } finally {
      setTogglingAccountName(null);
    }
  };

  // Support Tickets state
  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketStatusFilter, setTicketStatusFilter] = useState('ALL');
  const [ticketEdits, setTicketEdits] = useState({}); // ticketId -> { status, adminRemark }
  const [savingTicketId, setSavingTicketId] = useState(null);
  const [ticketScreenshotPreview, setTicketScreenshotPreview] = useState(null);

  const fetchTickets = async () => {
    try {
      setTicketsLoading(true);
      const res = await api.get('/tickets');
      const list = res.data?.tickets || [];
      setTickets(list);
      const initialEdits = {};
      list.forEach((t) => {
        initialEdits[t.id] = {
          status: t.status || 'OPEN',
          adminRemark: t.adminRemark || '',
        };
      });
      setTicketEdits(initialEdits);
    } catch {
      toast.error('Failed to load support tickets.');
    } finally {
      setTicketsLoading(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'tickets') {
      fetchTickets();
    }
  }, [activeSubTab]);

  const handleSaveTicketUpdate = async (ticketId) => {
    const draft = ticketEdits[ticketId];
    if (!draft) return;
    try {
      setSavingTicketId(ticketId);
      const res = await api.patch(`/tickets/${ticketId}`, {
        status: draft.status,
        adminRemark: draft.adminRemark,
      });
      toast.success(res.data?.message || 'Ticket updated.');
      await fetchTickets();
      window.dispatchEvent(new CustomEvent('app_refresh_all'));
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update ticket.');
    } finally {
      setSavingTicketId(null);
    }
  };

  const handleViewTicketScreenshot = async (ticketId) => {
    try {
      const res = await api.get(`/tickets/${ticketId}/screenshot-url`);
      setTicketScreenshotPreview(res.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load screenshot.');
    }
  };

  // Member management modal state
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [memberFormData, setMemberFormData] = useState({
    fullName: '',
    email: '',
    workEmail: '',
    phone: '',
    branch: 'Ahmedabad',
    salary: '',
    password: '',
    salesTarget: '500000',
    isLeader: false,
    leaderName: 'Management',
    memberIds: [],
  });
  const [memberSaving, setMemberSaving] = useState(false);
  const [memberError, setMemberError] = useState(null);
  const [showMemberPassword, setShowMemberPassword] = useState(false);
  const [bdmSearch, setBdmSearch] = useState('');

  // Delete employee confirmation state
  const [deletingMember, setDeletingMember] = useState(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

  // Change password modal state
  const [passwordModalUser, setPasswordModalUser] = useState(null);
  const [passwordInfoLoading, setPasswordInfoLoading] = useState(false);
  const [passwordInfo, setPasswordInfo] = useState({ isEncrypted: true, currentPassword: null });
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const handleOpenChangePassword = async (bdm) => {
    setPasswordModalUser(bdm);
    setNewPasswordInput('');
    setShowCurrentPwd(false);
    setShowNewPwd(false);
    setPasswordInfo({ isEncrypted: true, currentPassword: null });
    try {
      setPasswordInfoLoading(true);
      const res = await api.get(`/users/${bdm.id}/password-info`);
      setPasswordInfo({
        isEncrypted: Boolean(res.data?.isEncrypted),
        currentPassword: res.data?.currentPassword || null,
      });
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load password details.');
    } finally {
      setPasswordInfoLoading(false);
    }
  };

  const handleSaveNewPassword = async (e) => {
    e.preventDefault();
    if (!passwordModalUser) return;
    if (!newPasswordInput || newPasswordInput.trim().length < 6) {
      toast.warning('New password must be at least 6 characters long.');
      return;
    }
    try {
      setSavingPassword(true);
      const res = await api.patch(`/users/${passwordModalUser.id}/password`, {
        newPassword: newPasswordInput.trim(),
      });
      toast.success(res.data?.message || `Password updated for ${passwordModalUser.fullName}.`);
      setPasswordModalUser(null);
      setNewPasswordInput('');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const fetchOpsDashboardData = async () => {
    try {
      setOpsDashboardLoading(true);
      const res = await api.get('/dashboard/sector-metrics', { params: { view: 'ops' } });
      setOpsDashboardData(res.data || null);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load Operations Dashboard.');
    } finally {
      setOpsDashboardLoading(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'dashboard' && dashboardView === 'operations' && !opsDashboardData && !opsDashboardLoading) {
      fetchOpsDashboardData();
    }
  }, [activeSubTab, dashboardView]);

  const fetchAdminData = async (monthParam = selectedMonth) => {
    try {
      setLoading(true);

      // Parallelize admin overview, clients, leads, deleted record counts, and overdue pool counts
      const [overviewResult, clientsResult, leadsResult, deletedResult, overduePoolResult] = await Promise.allSettled([
        api.get('/dashboard/admin-overview', { params: { month: monthParam } }),
        api.get('/dashboard/clients'),
        api.get('/leads', { params: { monthFilter: monthParam === 'ALL' ? 'ALL' : monthParam } }),
        api.get('/dashboard/deleted-records', { params: { type: 'ALL' } }),
        api.get('/leads/overdue-pool'),
      ]);

      const overviewData = overviewResult.status === 'fulfilled' ? overviewResult.value.data : null;
      const clientsData = clientsResult.status === 'fulfilled' ? clientsResult.value.data?.clients || [] : [];

      if (deletedResult.status === 'fulfilled' && deletedResult.value.data?.counts) {
        setDeletedCounts(deletedResult.value.data.counts);
      }

      if (overduePoolResult.status === 'fulfilled' && overduePoolResult.value.data?.counts) {
        setOverduePoolCount(overduePoolResult.value.data.counts.available ?? overduePoolResult.value.data.counts.total ?? 0);
      }
      
      if (leadsResult.status === 'fulfilled' && leadsResult.value.data) {
        const totalLeads = leadsResult.value.data.pagination?.total ?? leadsResult.value.data.analytics?.thisMonthCount ?? leadsResult.value.data.analytics?.totalLeads ?? (leadsResult.value.data.leads || []).length;
        setLmsCount(totalLeads);
        setLmsAnalytics(leadsResult.value.data.analytics || null);
      }

      // If backend returned complete overview, use it
      if (overviewData && overviewData.bdmPerformance && overviewData.bdmPerformance.length > 0) {
        setData(overviewData);
        if (clientsData.length > 0) {
          setClients(clientsData);
        } else {
          extractClientsFromDeals(overviewData.allDeals || []);
        }
      } else {
        // Fallback: Fetch directly from /deals and /users
        const [dealsRes, usersRes] = await Promise.all([
          api.get('/deals', { params: { limit: 'all' } }).catch(() => ({ data: { deals: initialDeals || [] } })),
          api.get('/users').catch(() => ({ data: { users: [] } })),
        ]);

        const rawDeals = (dealsRes.data?.deals && dealsRes.data.deals.length > 0)
          ? dealsRes.data.deals
          : (initialDeals || []);
        const rawUsers = usersRes.data?.users || [];

        const generated = buildOverviewFromDeals(rawDeals, rawUsers, initialStats);
        setData(generated);

        if (clientsData.length > 0) {
          setClients(clientsData);
        } else {
          extractClientsFromDeals(rawDeals);
        }
      }
    } catch (err) {
      console.error('Failed to load admin overview:', err);
      if (initialDeals && initialDeals.length > 0) {
        setData(buildOverviewFromDeals(initialDeals, [], initialStats));
        extractClientsFromDeals(initialDeals);
      }
    } finally {
      setLoading(false);
      setOverviewLoaded(true);
    }
  };

  const extractClientsFromDeals = (dealsList) => {
    const clientMap = new Map();
    dealsList.forEach((d) => {
      const c = d.client;
      if (c && (c.id || c.companyName)) {
        const key = c.id || c.companyName;
        if (!clientMap.has(key)) {
          clientMap.set(key, {
            id: c.id || key,
            companyName: c.companyName,
            clientName: c.clientName || 'N/A',
            email: c.email || 'N/A',
            phone: c.phone || 'N/A',
            city: c.city || '',
            state: c.state || '',
            gstin: c.gstin || '',
            panNumber: c.panNumber || '',
            consultantName: c.consultantName || '',
            dealsCount: 0,
            totalAmount: 0,
            amountReceived: 0,
            pendingAmount: 0,
            deals: [],
          });
        }
        const entry = clientMap.get(key);
        entry.dealsCount += 1;
        entry.totalAmount += Number(d.totalAmount || 0);
        entry.amountReceived += Number(d.amountReceived || 0);
        entry.pendingAmount += Number(d.pendingAmount || 0);
        entry.deals.push(d);
      }
    });
    setClients(Array.from(clientMap.values()));
  };

  useEffect(() => {
    fetchAdminData(selectedMonth);

    const handleLmsChanged = (event) => {
      if (selectedMonth !== 'ALL' && event?.detail?.thisMonthCount !== undefined) {
        const istCurMonth = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7);
        if (selectedMonth === istCurMonth) {
          setLmsCount(event.detail.thisMonthCount);
          if (event.detail.analytics) setLmsAnalytics(event.detail.analytics);
          return;
        }
      }
      api.get('/leads', { params: { monthFilter: selectedMonth === 'ALL' ? 'ALL' : selectedMonth } }).then((res) => {
        if (res.data) {
          const totalLeads = res.data.pagination?.total ?? res.data.analytics?.thisMonthCount ?? res.data.analytics?.totalLeads ?? (res.data.leads || []).length;
          setLmsCount(totalLeads);
          setLmsAnalytics(res.data.analytics || null);
        }
      }).catch(() => {});
    };

    const handleGlobalRefresh = () => {
      fetchAdminData(selectedMonth);
    };

    window.addEventListener('lms_leads_changed', handleLmsChanged);
    window.addEventListener('app_refresh_all', handleGlobalRefresh);
    return () => {
      window.removeEventListener('lms_leads_changed', handleLmsChanged);
      window.removeEventListener('app_refresh_all', handleGlobalRefresh);
    };
  }, [selectedMonth]);

  // If parent deals update, keep fallback in sync
  useEffect(() => {
    if (initialDeals && initialDeals.length > 0 && (!data || !data.allDeals || data.allDeals.length === 0)) {
      setData(buildOverviewFromDeals(initialDeals, [], initialStats));
      extractClientsFromDeals(initialDeals);
    }
  }, [initialDeals]);

  const handleUpdateTarget = async (userId) => {
    try {
      setSavingTarget(true);
      await api.patch(`/users/${userId}/sales-target`, {
        salesTarget: parseFloat(targetInputValue),
      });
      toast.success('Sales target updated successfully!');
      setEditingTargetUserId(null);
      await fetchAdminData();
    } catch (err) {
      toast.error('Failed to update sales target: ' + (err.response?.data?.error || err.message));
    } finally {
      setSavingTarget(false);
    }
  };

  const isBdmLeader = (user, allBdms = []) => {
    if (!user) return false;
    const name = (user.fullName || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
    const leader = (user.leaderName || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
    if (leader && leader === name) return true;
    const hasMembers = allBdms.some((m) => {
      if (m.id === user.id) return false;
      const mLdr = (m.leaderName || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
      return mLdr && (mLdr === name || name.includes(mLdr) || mLdr.includes(name));
    });
    if (hasMembers) return true;
    return false;
  };

  const activeLeaders = React.useMemo(() => {
    const list = [];
    (data?.bdmPerformance || []).forEach((u) => {
      if (isBdmLeader(u, data?.bdmPerformance || []) && !list.includes(u.fullName)) {
        list.push(u.fullName);
      }
    });
    return list;
  }, [data?.bdmPerformance]);

  // When assigning team members, show only:
  // 1. Members currently in this leader's team (so they are checked)
  // 2. Members who are not in ANY team (Management or unassigned)
  // Members belonging to other leaders are excluded so other leaders cannot add them
  const assignableMembers = React.useMemo(() => {
    const leaderNameLower = editingMember?.fullName ? editingMember.fullName.trim().toLowerCase() : '';
    return (data?.bdmPerformance || []).filter((m) => {
      if (editingMember?.id && m.id === editingMember.id) return false;
      if (isBdmLeader(m, data?.bdmPerformance || [])) return false;

      const memberLeader = (m.leaderName || '').trim().toLowerCase();

      // 1. Is this member already in this leader's team?
      const isCurrentMember = leaderNameLower && (
        memberLeader === leaderNameLower ||
        memberLeader.includes(leaderNameLower) ||
        leaderNameLower.includes(memberLeader)
      );
      if (isCurrentMember) return true;

      // 2. Is this member unassigned or under Management?
      const isUnassigned = !memberLeader || memberLeader === 'management' || memberLeader === 'not assigned';
      if (isUnassigned) return true;

      // 3. Already in another leader's team -> exclude
      return false;
    });
  }, [data?.bdmPerformance, editingMember]);

  const handleOpenAddMember = () => {
    setEditingMember(null);
    const defaultLeader = activeLeaders.length > 0 ? activeLeaders[0] : 'Management';
    setMemberFormData({
      fullName: '',
      email: '',
      workEmail: '',
      phone: '',
      branch: 'Ahmedabad',
      salary: '',
      password: '',
      salesTarget: '200000',
      isLeader: false,
      leaderName: defaultLeader,
      memberIds: [],
    });
    setMemberError(null);
    setShowMemberPassword(false);
    setMemberModalOpen(true);
  };

  const handleOpenEditMember = (bdm) => {
    const isOpsMember = bdm.role === 'OPERATIONS';
    const isLeader = isOpsMember ? false : isBdmLeader(bdm, data?.bdmPerformance || []);
    const leaderNameLower = (bdm.fullName || '').trim().toLowerCase();

    // Pre-check all members currently in this leader's team
    const currentTeamIds = isLeader
      ? (data?.bdmPerformance || [])
          .filter((u) => {
            if (u.id === bdm.id) return false;
            const uLdr = (u.leaderName || '').trim().toLowerCase();
            return uLdr && (uLdr === leaderNameLower || uLdr.includes(leaderNameLower) || leaderNameLower.includes(uLdr));
          })
          .map((u) => u.id)
      : [];

    const currentLeaderName = bdm.leaderName && bdm.leaderName !== bdm.fullName ? bdm.leaderName : (activeLeaders[0] || 'Management');

    setEditingMember(bdm);
    setMemberFormData({
      fullName: bdm.fullName || '',
      email: bdm.email || '',
      workEmail: bdm.workEmail || '',
      phone: bdm.phone || '',
      branch: bdm.branch || 'Ahmedabad',
      salary: bdm.salary !== null && bdm.salary !== undefined ? String(bdm.salary) : '',
      password: '',
      salesTarget: String(bdm.salesTarget || 500000),
      isLeader,
      leaderName: isLeader ? 'Management' : currentLeaderName,
      memberIds: currentTeamIds,
    });
    setMemberError(null);
    setShowMemberPassword(false);
    setMemberModalOpen(true);

    // Ensure latest workEmail is loaded even if overview data came from a cached/fallback source
    if (!bdm.workEmail && bdm.id) {
      api.get('/users')
        .then((res) => {
          const fresh = (res.data?.users || []).find((u) => u.id === bdm.id);
          if (fresh?.workEmail) {
            setMemberFormData((prev) => ({
              ...prev,
              workEmail: prev.workEmail || fresh.workEmail,
            }));
          }
        })
        .catch(() => {});
    }
  };

  const handleToggleMemberSelection = (memberId) => {
    setMemberFormData((prev) => {
      const exists = prev.memberIds.includes(memberId);
      return {
        ...prev,
        memberIds: exists
          ? prev.memberIds.filter((id) => id !== memberId)
          : [...prev.memberIds, memberId],
      };
    });
  };

  const handleSaveMember = async (e) => {
    e.preventDefault();
    setMemberSaving(true);
    setMemberError(null);

    try {
      const fullName = memberFormData.fullName.trim();
      const email = memberFormData.email.trim();
      const workEmail = (memberFormData.workEmail || '').trim();
      const phone = memberFormData.phone.trim();
      const password = memberFormData.password.trim();
      const target = parseFloat(memberFormData.salesTarget);

      // Validation 1: Full Name
      if (!fullName || fullName.length < 2) {
        throw new Error('Please enter a valid full name (at least 2 characters).');
      }

      // Validation 2: Email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!email || !emailRegex.test(email)) {
        throw new Error('Please enter a valid CRM email address (e.g. name@corporatemart.com).');
      }

      if (workEmail && !emailRegex.test(workEmail)) {
        throw new Error('Please enter a valid work email address.');
      }

      // Validation 3: Mobile Phone format
      if (phone) {
        const digits = phone.replace(/\D/g, '');
        const isValidPhone =
          (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) ||
          (digits.length === 12 && digits.startsWith('91') && /^91[6-9]\d{9}$/.test(digits)) ||
          (phone.startsWith('+') && digits.length >= 8 && digits.length <= 15);
        if (!isValidPhone) {
          throw new Error('Please enter a valid mobile number with country code (e.g. +91 98765 43210).');
        }
      }

      // Validation 4: Password
      if (!editingMember) {
        if (!password || password.length < 6) {
          throw new Error('Password is required and must be at least 6 characters long.');
        }
      } else if (password && password.length < 6) {
        throw new Error('New password must be at least 6 characters long.');
      }

      const isOpsEdit = editingMember?.role === 'OPERATIONS';

      // Validation 5: Sales Target (BDM only)
      if (!isOpsEdit && (isNaN(target) || target <= 0)) {
        throw new Error('Please enter a valid monthly sales target greater than zero.');
      }

      const payload = {
        fullName,
        email,
        workEmail: workEmail || null,
        phone,
        branch: memberFormData.branch || 'Ahmedabad',
        salary: memberFormData.salary !== '' && memberFormData.salary !== undefined ? Number(memberFormData.salary) : null,
        ...(isOpsEdit
          ? {}
          : {
              salesTarget: target,
              isLeader: memberFormData.isLeader,
              leaderName: memberFormData.isLeader ? fullName : memberFormData.leaderName,
              memberIds: memberFormData.isLeader ? memberFormData.memberIds : [],
            }),
      };

      if (password) {
        payload.password = password;
      }

      if (editingMember) {
        await api.put(`/users/${editingMember.id}`, payload);
        toast.success(`Employee "${payload.fullName}" updated successfully!`);
      } else {
        await api.post('/users', payload);
        toast.success(`New employee "${payload.fullName}" added successfully!`);
      }

      setMemberModalOpen(false);
      setEditingMember(null);
      await fetchAdminData();
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to save employee.';
      setMemberError(msg);
      toast.error(msg);
    } finally {
      setMemberSaving(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!deletingMember) return;
    setDeletingLoading(true);
    try {
      await api.delete(`/users/${deletingMember.id}`);
      toast.success(`Employee "${deletingMember.fullName}" removed successfully.`);
      setDeletingMember(null);
      await fetchAdminData();
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Failed to remove employee.');
    } finally {
      setDeletingLoading(false);
    }
  };

  const handleDeleteClient = async (client) => {
    if (!client?.id) return;
    const confirmed = window.confirm(
      `Are you sure you want to permanently delete "${client.companyName}" from the database?`
    );
    if (!confirmed) return;

    setDeletingClientId(client.id);
    try {
      await api.delete(`/dashboard/clients/${client.id}`);
      setClients((prev) => prev.filter((item) => item.id !== client.id));
      toast.success(`Client "${client.companyName}" removed from database.`);
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Failed to delete client.');
    } finally {
      setDeletingClientId(null);
    }
  };

  const summary = data?.summary || {
    totalDeals: 0,
    totalClients: 0,
    totalRevenue: 0,
    totalCollected: 0,
    totalPending: 0,
    collectionRate: 0,
    avgDealSize: 0,
  };

  const allDeals = data?.allDeals || initialDeals || [];
  const bdmPerformance = data?.bdmPerformance || [];
  const accountsPerformance = data?.accountsPerformance || [];
  const legalPerformance = data?.legalPerformance || [];
  const opsPerformance = data?.opsPerformance || [];
  const rmPerformance = data?.rmPerformance || [];

  // Operations Manager Service Allocation Metrics (for Operations-stage deals)
  const opsStageDeals = allDeals.filter((d) =>
    ['STAGE_06_OPERATIONS_PROCESSING', 'STAGE_07_SERVICE_COMPLETED', 'STAGE_08_FINAL_DOCS_DELIVERED'].includes(d.stage)
  );
  const allOpsServices = opsStageDeals.flatMap((d) => {
    const preCrmPayment = Array.isArray(d.payments)
      ? d.payments.find((p) => p.trancheNumber === 0)
      : null;
    return (d.services || []).map((s) => ({
      ...s,
      dealId: d.id,
      dealCode: d.dealCode,
      dealStage: d.stage,
      isPreCrm: Boolean(preCrmPayment),
      preCrmAmount: Number(preCrmPayment?.amount || 0),
      companyName: d.client?.companyName || 'N/A',
      clientName: d.client?.clientName || 'N/A',
      bdmName: d.bdm?.fullName || 'N/A',
    }));
  });
  const assignedOpsServices = allOpsServices.filter((s) => Boolean(s.assignedOpsUserId));
  const unassignedOpsServices = allOpsServices.filter((s) => !s.assignedOpsUserId);

  // Filtered Deals (supports both dropdowns and DashboardStats pipeline cards)
  const filteredDeals = allDeals.filter((d) => {
    if (dealFilterDate || dealFilterYear || dealFilterMonth) {
      const matchesDateVal = (rawDate) => {
        if (!rawDate) return false;
        const parsedDate = new Date(rawDate);
        const key = !Number.isNaN(parsedDate.getTime()) ? parsedDate.toLocaleDateString('en-CA') : '';
        if (!key) return false;
        if (dealFilterDate) return key === dealFilterDate;
        if (dealFilterYear && key.slice(0, 4) !== dealFilterYear) return false;
        if (dealFilterMonth && key.slice(5, 7) !== dealFilterMonth) return false;
        return true;
      };
      const verifiedPayments = Array.isArray(d.payments)
        ? d.payments.filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
        : [];
      const matchesDealDate =
        verifiedPayments.length > 0
          ? verifiedPayments.some((p) => matchesDateVal(p.paymentDate))
          : matchesDateVal(d.createdAt);
      if (!matchesDealDate) return false;
    }
    if (pipelineStageKey) {
      if (pipelineStageKey === 'STAGE_04_ACCOUNTS_VERIFICATION') {
        if (!['STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage)) {
          return false;
        }
      } else if (pipelineStageKey === 'STAGE_05_LEGAL_VERIFICATION') {
        if (!['STAGE_05_LEGAL_VERIFICATION', 'STAGE_05_LEGAL_REJECTED'].includes(d.stage)) {
          return false;
        }
      } else if (pipelineStageKey === 'STAGE_08_FINAL_DOCS_DELIVERED') {
        if (d.stage !== 'STAGE_08_FINAL_DOCS_DELIVERED' && d.stage !== 'STAGE_09_RM_HANDOVER') {
          return false;
        }
      } else if (pipelineStageKey === 'DEAL_CREATED') {
        if (!['STAGE_01_PAYMENT_RECEIVED', 'STAGE_02_BDM_ENTRY', 'STAGE_03_HANDOVER'].includes(d.stage)) {
          return false;
        }
      } else if (pipelineStageKey === 'PENDING_BALANCE') {
        if (Number(d.pendingAmount || 0) <= 0) {
          return false;
        }
      } else if (pipelineStageKey === 'OPERATION_QUEUE') {
        const hasUnassignedService = (d.services || []).some((s) => !s.assignedOpsUserId);
        if (d.stage !== 'STAGE_06_OPERATIONS_PROCESSING' || !hasUnassignedService) {
          return false;
        }
      } else if (pipelineStageKey === 'COMPLETED') {
        if (!['STAGE_07_SERVICE_COMPLETED', 'CLOSED'].includes(d.stage)) {
          return false;
        }
      } else if (d.stage !== pipelineStageKey) {
        return false;
      }
    } else if (stageFilter !== 'ALL' && d.stage !== stageFilter) {
      return false;
    }
    if (bdmFilter !== 'ALL') {
      const isLead = d.bdm?.id === bdmFilter || d.bdmId === bdmFilter;
      const isCoBdm = (d.coBdms || []).some((cb) => (typeof cb === 'string' ? cb : cb.id) === bdmFilter);
      if (!isLead && !isCoBdm) return false;
    }
    if (dealSearch.trim()) {
      const q = dealSearch.toLowerCase().trim();
      const code = (d.dealCode || '').toLowerCase();
      const company = (d.client?.companyName || '').toLowerCase();
      const client = (d.client?.clientName || '').toLowerCase();
      const bdmName = (d.bdm?.fullName || '').toLowerCase();
      return code.includes(q) || company.includes(q) || client.includes(q) || bdmName.includes(q);
    }
    return true;
  });

  const currentStats = {
    counts: stats?.counts || initialStats?.counts || {
      totalDeals: allDeals.length,
      pendingBdmHandover: 0,
      pendingAccounts: allDeals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION').length,
      accountsRejected: allDeals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_REJECTED').length,
      pendingLegal: allDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_VERIFICATION').length,
      legalRejected: allDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_REJECTED').length,
      inOperations: allDeals.filter((d) => d.stage === 'STAGE_06_OPERATIONS_PROCESSING').length,
      completedServices: allDeals.filter((d) => d.stage === 'STAGE_07_SERVICE_COMPLETED').length,
      pendingRmHandover: allDeals.filter((d) => d.stage === 'STAGE_08_FINAL_DOCS_DELIVERED' || d.stage === 'STAGE_09_RM_HANDOVER').length,
      closedDeals: allDeals.filter((d) => d.stage === 'CLOSED').length,
      pendingBalanceVerifications: 0,
    },
    financials: {
      totalDealValue: summary.totalRevenue ?? (stats?.financials?.totalDealValue || 0),
      totalCollected: summary.totalCollected ?? (stats?.financials?.totalCollected || 0),
      totalPending: summary.totalPending ?? (stats?.financials?.totalPending || 0),
    },
  };

  // Filtered Clients
  const filteredClients = clients.filter((c) => {
    if (!clientSearch.trim()) return true;
    const q = clientSearch.toLowerCase().trim();
    return (
      (c.companyName || '').toLowerCase().includes(q) ||
      (c.clientName || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q) ||
      (c.gstin || '').toLowerCase().includes(q) ||
      (c.city || '').toLowerCase().includes(q)
    );
  });

  if (loading && !data) {
    return (
      <PortalLoader
        title="Loading Admin Command Center"
        subtitle="Syncing deals, financials, and department metrics..."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. ADMIN HEADER & GLOBAL ACTIONS */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl p-6 shadow-md border border-slate-700">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                <ShieldCheck className="w-6 h-6" />
              </span>
              <div>
                <h1 className="text-xl font-bold tracking-tight">Admin Command Center</h1>
                <p className="text-xs text-slate-300 mt-0.5">
                  Complete real-time governance of Deals, Financial Flow, Department Workloads & Client Intelligence
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start lg:self-auto relative">
            <button
              onClick={() => {
                fetchAdminData();
                if (onRefreshParent) onRefreshParent();
              }}
              className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition border border-white/10 backdrop-blur-sm"
              title="Refresh All Metrics"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {/* EXPORT DATA DROPDOWN */}
            <div className="relative">
              <button
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Export Reports</span>
              </button>

              {showExportMenu && (
                <div
                  className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 text-slate-800 animate-in fade-in slide-in-from-top-1"
                  onClick={() => setShowExportMenu(false)}
                >
                  <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                    Export Data (Excel / CSV)
                  </div>
                  <button
                    onClick={() => exportDealsToCsv(allDeals)}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Briefcase className="w-4 h-4 text-indigo-600" />
                    <span>Export All Deals ({allDeals.length})</span>
                  </button>
                  <button
                    onClick={async () => {
                      const res = await api.get('/leads');
                      exportLeadsToCsv(res.data.leads || []);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <UserPlus className="w-4 h-4 text-amber-600" />
                    <span>Export All LMS Leads ({lmsCount})</span>
                  </button>
                  <button
                    onClick={() => exportClientsToCsv(clients)}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Building2 className="w-4 h-4 text-emerald-600" />
                    <span>Export Clients Directory ({clients.length})</span>
                  </button>
                  <button
                    onClick={() => exportBdmPerformanceToCsv(bdmPerformance)}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <TrendingUp className="w-4 h-4 text-amber-600" />
                    <span>Export BDM Scorecards ({bdmPerformance.length})</span>
                  </button>
                  <button
                    onClick={() =>
                      exportDepartmentMembersToCsv({
                        accounts: accountsPerformance,
                        legal: legalPerformance,
                        operations: opsPerformance,
                        rm: rmPerformance,
                      })
                    }
                    className="w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-purple-600" />
                    <span>Export Department Workloads</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 2. TOP KPI CARDS (DYNAMIC PER SELECTED DEPARTMENT TAB) */}
        {(() => {
          const fmtInr = (val) => `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
          const nowDate = new Date();

          let kpiCards = [];

          if (activeSubTab === 'deals') {
            kpiCards = [
              {
                label: 'Total Deals',
                value: allDeals.length,
                sub: `${allDeals.filter((d) => d.stage === 'CLOSED').length} Closed • ${allDeals.filter((d) => d.stage !== 'CLOSED').length} Active`,
                accent: 'text-indigo-300',
              },
              {
                label: 'Closed Pipeline Value',
                value: fmtInr(summary.totalRevenue),
                sub: `Avg Deal: ${fmtInr(summary.avgDealSize)}`,
                accent: 'text-white',
              },
              {
                label: 'Collected / Realized',
                value: fmtInr(summary.totalCollected),
                sub: `${Math.round(Number(summary.collectionRate || 0))}% Collection Rate`,
                accent: 'text-emerald-400',
                subAccent: 'text-emerald-300/80',
              },
              {
                label: 'Outstanding Balance',
                value: fmtInr(summary.totalPending),
                sub: 'Across Part-Payment Deals',
                accent: 'text-amber-400',
                subAccent: 'text-amber-300/80',
              },
            ];
          } else if (activeSubTab === 'lms') {
            kpiCards = [
              {
                label: 'Total Leads',
                value: lmsAnalytics?.allLeadsCount ?? lmsCount,
                sub: 'All-time LMS leads',
                accent: 'text-white',
              },
              {
                label: 'Current Month Leads',
                value: lmsAnalytics?.thisMonthCount ?? lmsCount,
                sub: lmsAnalytics?.monthMeta?.thisMonthLabel || 'This Month',
                accent: 'text-indigo-300',
              },
              {
                label: 'Next Month Deal',
                value: lmsAnalytics?.nextMonthCount ?? 0,
                sub: lmsAnalytics?.monthMeta?.nextMonthLabel || 'Next Month',
                accent: 'text-cyan-300',
              },
              {
                label: 'Total Lead Funnel',
                value: fmtInr(lmsAnalytics?.totalEstimatedValue),
                sub: 'Estimated funnel value',
                accent: 'text-amber-300',
                boxClass: 'bg-indigo-950/40 border-indigo-500/30',
              },
              {
                label: 'Total Pending',
                value: lmsAnalytics?.pendingFollowupsCount ?? 0,
                sub: 'Pending follow-ups',
                accent: 'text-rose-400',
              },
            ];
          } else if (activeSubTab === 'bdm') {
            const leaderEntries = bdmPerformance.filter((b) => isBdmLeader(b, bdmPerformance));
            const teamCountsByLeader = leaderEntries.map((ldr) => {
              const ldrName = (ldr.fullName || '').trim().toLowerCase();
              const membersCount = bdmPerformance.filter((u) => {
                if (u.id === ldr.id) return false;
                const uLdr = (u.leaderName || '').trim().toLowerCase();
                return uLdr && (uLdr === ldrName || uLdr.includes(ldrName) || ldrName.includes(uLdr));
              }).length;
              return { name: ldr.fullName, count: membersCount };
            });
            const maxTeam = teamCountsByLeader.sort((a, b) => b.count - a.count)[0] || { name: 'N/A', count: 0 };
            const managementMembersCount = bdmPerformance.filter((u) => {
              if (isBdmLeader(u, bdmPerformance)) return false;
              const uLdr = (u.leaderName || 'Management').trim().toLowerCase();
              return !uLdr || uLdr === 'management';
            }).length;

            kpiCards = [
              {
                label: 'Total Team Leader',
                value: leaderEntries.length,
                sub: 'Active BDM team leaders',
                accent: 'text-amber-300',
              },
              {
                label: 'Total BDM',
                value: bdmPerformance.length,
                sub: 'All active BDMs',
                accent: 'text-white',
              },
              {
                label: "Maximum Member's Team",
                value: `${maxTeam.count} Members`,
                sub: `Leader: ${maxTeam.name}`,
                accent: 'text-indigo-300',
              },
              {
                label: 'Management Team Members',
                value: managementMembersCount,
                sub: 'Reporting directly to Management',
                accent: 'text-emerald-400',
              },
            ];
          } else if (activeSubTab === 'accounts') {
            const accountsAssignedDeals = allDeals.filter(
              (d) => !['STAGE_01_PAYMENT_RECEIVED', 'STAGE_02_BDM_ENTRY', 'STAGE_03_HANDOVER'].includes(d.stage)
            );
            const accountsVerifiedDeals = allDeals.filter((d) => d.isAccountsVerified);
            const accountsPendingDeals = allDeals.filter(
              (d) => ['STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage) || !d.isAccountsVerified
            );
            const totalTranches = allDeals.reduce((sum, d) => sum + (d.payments?.length || 0), 0);

            kpiCards = [
              {
                label: 'Total Assign Deals',
                value: accountsAssignedDeals.length,
                sub: 'Sent to Accounts desk',
                accent: 'text-white',
              },
              {
                label: 'Total Deal Verified',
                value: accountsVerifiedDeals.length,
                sub: 'Cleared by Accounts',
                accent: 'text-emerald-400',
              },
              {
                label: 'Total Pending Deals',
                value: accountsPendingDeals.length,
                sub: 'Awaiting / Discrepancy',
                accent: 'text-amber-400',
              },
              {
                label: 'Total Tranches',
                value: totalTranches,
                sub: 'Logged payment tranches',
                accent: 'text-indigo-300',
              },
              {
                label: 'Total Amount Collected',
                value: fmtInr(summary.totalCollected),
                sub: `${Math.round(Number(summary.collectionRate || 0))}% Collection Rate`,
                accent: 'text-emerald-400',
              },
            ];
          } else if (activeSubTab === 'legal') {
            const legalStages = [
              'STAGE_05_LEGAL_VERIFICATION',
              'STAGE_05_LEGAL_REJECTED',
              'STAGE_06_OPERATIONS_PROCESSING',
              'STAGE_07_SERVICE_COMPLETED',
              'STAGE_08_FINAL_DOCS_DELIVERED',
              'STAGE_09_RM_HANDOVER',
              'CLOSED',
            ];
            const legalAssignedDeals = allDeals.filter((d) => legalStages.includes(d.stage));
            const dealHasAgr = (d) =>
              Boolean(
                d?.legalAgreementUrl ||
                  d?.documents?.some(
                    (doc) =>
                      doc.documentType === 'LEGAL_AGREEMENT' ||
                      doc.title?.toLowerCase().includes('legal service agreement')
                  )
              );
            const dealHasSigned = (d) =>
              Boolean(
                d?.documents?.some(
                  (doc) =>
                    doc.title?.toLowerCase().includes('signed document') ||
                    doc.title?.toLowerCase().includes('signed agreement')
                )
              );
            const legalPendingDeals = legalAssignedDeals.filter((d) =>
              ['STAGE_05_LEGAL_VERIFICATION', 'STAGE_05_LEGAL_REJECTED'].includes(d.stage)
            );
            const legalForwardedDeals = legalAssignedDeals.filter(
              (d) => !['STAGE_05_LEGAL_VERIFICATION', 'STAGE_05_LEGAL_REJECTED'].includes(d.stage)
            );

            kpiCards = [
              {
                label: 'Total Assign Deals',
                value: legalAssignedDeals.length,
                sub: 'Received in Legal desk',
                accent: 'text-white',
              },
              {
                label: 'Total Agreement Send',
                value: legalAssignedDeals.filter(dealHasAgr).length,
                sub: 'Legal agreements uploaded',
                accent: 'text-emerald-400',
              },
              {
                label: 'Total Signed Agreement',
                value: legalAssignedDeals.filter(dealHasSigned).length,
                sub: 'Signed copies stored',
                accent: 'text-indigo-300',
              },
              {
                label: 'Total Without Agreement Deals',
                value: legalForwardedDeals.filter((d) => !dealHasAgr(d)).length,
                sub: 'Forwarded without agreement',
                accent: 'text-amber-400',
              },
              {
                label: 'Total Pending Deals',
                value: legalPendingDeals.length,
                sub: 'Awaiting scrutiny / Deficiency',
                accent: 'text-rose-400',
              },
            ];
          } else if (activeSubTab === 'operations' || activeSubTab === 'ops_manager') {
            const totalOpsServices = allDeals
              .filter((d) =>
                ['STAGE_06_OPERATIONS_PROCESSING', 'STAGE_07_SERVICE_COMPLETED', 'STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER', 'CLOSED'].includes(d.stage)
              )
              .flatMap((d) => d.services || []);
            const opsCompleted = totalOpsServices.filter((s) => s.status === 'COMPLETED').length;
            const opsPending = totalOpsServices.filter((s) => s.status !== 'COMPLETED').length;
            const opsOverdue = totalOpsServices.filter(
              (s) => s.status !== 'COMPLETED' && s.targetCompletionDate && new Date(s.targetCompletionDate) < nowDate
            ).length;
            const outsourcingCount = Math.max(
              4,
              (data?.users || []).filter(
                (u) => u.role === 'OPERATIONS' && (u.email || '').toLowerCase().endsWith('@internal.corporatemart.com')
              ).length
            );

            kpiCards = [
              {
                label: 'Total Member',
                value: opsPerformance.length,
                sub: 'Active Operations specialists',
                accent: 'text-white',
              },
              {
                label: 'Total Outsourcing Member',
                value: outsourcingCount,
                sub: 'Manager-handled specialists',
                accent: 'text-indigo-300',
              },
              {
                label: 'Total Completed',
                value: opsCompleted,
                sub: 'Completed service filings',
                accent: 'text-emerald-400',
              },
              {
                label: 'Total Pending',
                value: opsPending,
                sub: 'Active & awaiting filings',
                accent: 'text-amber-400',
              },
              {
                label: 'Total Overdue',
                value: opsOverdue,
                sub: 'Past target deadline',
                accent: 'text-rose-400',
              },
            ];
          } else if (activeSubTab === 'rm') {
            const rmInProgress = allDeals.filter((d) =>
              ['STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER'].includes(d.stage)
            ).length;
            const rmCompleted = allDeals.filter((d) => d.stage === 'STAGE_07_SERVICE_COMPLETED').length;
            const rmClosed = allDeals.filter((d) => d.stage === 'CLOSED').length;

            kpiCards = [
              {
                label: 'Total Deal In-Progress',
                value: rmInProgress,
                sub: 'Final delivery & RM handover',
                accent: 'text-indigo-300',
              },
              {
                label: 'Total Completed',
                value: rmCompleted,
                sub: 'Service execution completed',
                accent: 'text-emerald-400',
              },
              {
                label: 'Total Closed',
                value: rmClosed,
                sub: 'Closed & concluded deals',
                accent: 'text-white',
              },
            ];
          } else if (activeSubTab === 'clients') {
            const totalClientsCount = clients.length || summary.totalClients || 0;

            kpiCards = [
              {
                label: 'Total Clients',
                value: totalClientsCount,
                sub: 'Registered client companies',
                accent: 'text-white',
              },
              {
                label: 'Total Deals',
                value: allDeals.length,
                sub: 'All deals across clients',
                accent: 'text-indigo-300',
              },
              {
                label: 'Deals Per Client',
                value: `${allDeals.length} Deals / ${totalClientsCount} Clients`,
                sub: 'Deals to clients ratio',
                accent: 'text-emerald-400',
              },
            ];
          } else if (activeSubTab === 'deleted') {
            kpiCards = [
              {
                label: 'Total Deleted',
                value: deletedCounts.total,
                sub: 'Archived deals & leads',
                accent: 'text-white',
              },
              {
                label: 'Deleted Deals',
                value: deletedCounts.deals,
                sub: 'Full deal snapshots preserved',
                accent: 'text-rose-300',
              },
              {
                label: 'Deleted Leads',
                value: deletedCounts.leads,
                sub: 'Full lead snapshots preserved',
                accent: 'text-amber-300',
              },
            ];
          }

          const gridColsClass =
            kpiCards.length === 3
              ? 'grid-cols-1 sm:grid-cols-3'
              : kpiCards.length === 4
                ? 'grid-cols-2 md:grid-cols-4'
                : 'grid-cols-2 md:grid-cols-5';

          return (
            <div className={`grid ${gridColsClass} gap-3.5 mt-6 pt-5 border-t border-white/10`}>
              {kpiCards.map((card) => (
                <div
                  key={card.label}
                  className={`${card.boxClass || 'bg-white/5 border-white/10'} rounded-xl p-3.5 border`}
                >
                  <span className="text-[11px] font-medium text-slate-300 uppercase tracking-wider block">
                    {card.label}
                  </span>
                  <div className={`text-xl font-extrabold ${card.accent || 'text-white'} mt-1 font-mono tabular-nums truncate`}>
                    {card.value}
                  </div>
                  <div className={`text-[11px] ${card.subAccent || 'text-slate-300'} mt-1 truncate`}>
                    {card.sub}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </div>

      {/* 3. SUB-NAVIGATION TABS */}
      {!hideSubTabs && (
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'dashboard', label: 'Dashboard', icon: Layers, count: allDeals.length },
          { id: 'deals', label: 'Deals Monitor', icon: Briefcase, count: allDeals.length },
          { id: 'lms', label: 'Lead Management (LMS)', icon: UserPlus, count: lmsCount },
          { id: 'overdue_pool', label: 'Overdue Pool', icon: Clock, count: overduePoolCount },
          { id: 'bdm', label: 'BDM Team', icon: TrendingUp, count: bdmPerformance.length },
          { id: 'accounts', label: 'Accounts Desk', icon: CreditCard, count: accountsPerformance.length },
          { id: 'legal', label: 'Legal Scrutiny', icon: Scale, count: legalPerformance.length },
          { id: 'operations', label: 'Operations Desk', icon: Cog, count: opsPerformance.length },
          { id: 'ops_manager', label: 'Operations Manager', icon: ClipboardList, count: unassignedOpsServices.length },
          { id: 'rm', label: 'RM & Renewals', icon: Send, count: rmPerformance.length },
          { id: 'clients', label: 'Client Directory', icon: Building2, count: clients.length },
          { id: 'deleted', label: 'Deleted Records', icon: Trash2, count: deletedCounts.total },
        ].map((tab) => {
          const isActive = activeSubTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${
                isActive
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>
      )}

      {/* 4. VIEW CONTENT */}

      {/* -------------------- TAB: VISUAL DASHBOARD -------------------- */}
      {activeSubTab === 'dashboard' && (
        <div className="space-y-4">
          {/* Dual Dashboard Switcher: Sales vs Operations */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-2 shadow-2xs">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setDashboardView('sales')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                  dashboardView === 'sales'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                <span>Sales Dashboard</span>
              </button>
              <button
                type="button"
                onClick={() => setDashboardView('operations')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                  dashboardView === 'operations'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Cog className="w-3.5 h-3.5 text-blue-600" />
                <span>Operations Dashboard</span>
              </button>
            </div>
            {dashboardView === 'sales' ? (
              <div className="flex flex-wrap items-center gap-2">
                {loading && overviewLoaded && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-700">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading...</span>
                  </span>
                )}
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  title="Filter Sales Dashboard by Branch"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500 focus:outline-none cursor-pointer"
                >
                  <option value="ALL">Both Branches</option>
                  <option value="Ahmedabad">Ahmedabad</option>
                  <option value="Chennai">Chennai</option>
                </select>
                <input
                  type="month"
                  disabled={loading}
                  value={selectedMonth === 'ALL' ? '' : selectedMonth}
                  onChange={(e) => {
                    if (e.target.value) setSelectedMonth(e.target.value);
                  }}
                  title="Filter Sales Dashboard by Month"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500 focus:outline-none cursor-pointer disabled:opacity-50"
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer disabled:opacity-50 ${
                    selectedMonth === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  All Time
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={fetchOpsDashboardData}
                disabled={opsDashboardLoading}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${opsDashboardLoading ? 'animate-spin' : ''}`} />
                <span>Refresh Ops</span>
              </button>
            )}
          </div>

          {dashboardView === 'sales' ? (
            !overviewLoaded ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 shadow-2xs flex flex-col items-center justify-center text-center gap-3 min-h-[360px]">
                <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
                <div className="text-sm font-bold text-slate-900">Loading Sales Dashboard...</div>
                <p className="text-xs text-slate-500">Fetching all deals, LMS analytics, clients, and team metrics</p>
              </div>
            ) : (
              <div className="relative space-y-5">
                {loading && (
                  <div className="absolute inset-0 z-20 bg-white/60 backdrop-blur-[1px] rounded-2xl flex items-start justify-center pt-24 pointer-events-auto">
                    <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 shadow-md text-xs font-bold text-slate-800">
                      <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                      <span>Updating dashboard for {selectedMonth === 'ALL' ? 'All Time' : selectedMonth}...</span>
                    </div>
                  </div>
                )}
                <AdminVisualDashboard
                  summary={summary}
                  allDeals={data?.dashboardDeals || allDeals}
                  chartDeals={allDeals}
                  selectedMonth={selectedMonth}
                  selectedBranch={selectedBranch}
                  bdmPerformance={bdmPerformance}
                  accountsPerformance={accountsPerformance}
                  legalPerformance={legalPerformance}
                  opsPerformance={opsPerformance}
                  unassignedOpsServices={unassignedOpsServices}
                  rmPerformance={rmPerformance}
                  clients={clients}
                  lmsCount={lmsCount}
                  lmsAnalytics={lmsAnalytics}
                  deletedCounts={deletedCounts}
                  onNavigateTab={(tabId) => setActiveSubTab(tabId)}
                  onOpenDossier={onOpenDossier}
                />

                {/* BDM Weekly & Monthly Incentives Summary Table */}
                {Array.isArray(bdmPerformance) && bdmPerformance.some((b) => b.incentives) && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <Award className="w-4 h-4 text-teal-600" />
                          <h3 className="text-sm font-bold text-slate-900">
                            BDM Weekly & Monthly Incentives ({selectedMonth === 'ALL' ? 'Current Month' : selectedMonth})
                          </h3>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Branch-wise slab qualification and incentive payouts across Ahmedabad & Chennai
                        </p>
                      </div>
                      <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-1.5 text-xs">
                        <span className="font-semibold text-emerald-800">Total BDM Incentives:</span>
                        <span className="font-extrabold font-mono text-emerald-700">
                          ₹{bdmPerformance.reduce((sum, b) => sum + Number(b.incentives?.totalIncentive || 0), 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left text-xs min-w-[820px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            <th className="py-2.5 px-3">BDM</th>
                            <th className="py-2.5 px-3">Branch</th>
                            <th className="py-2.5 px-3 text-right">Salary</th>
                            <th className="py-2.5 px-3 text-right">Monthly Achv.</th>
                            <th className="py-2.5 px-3">Monthly Slab & Payout</th>
                            {(bdmPerformance.find((b) => b.incentives?.weekly?.length)?.incentives?.weekly || []).map((w, idx) => (
                              <th key={w.label || idx} className="py-2.5 px-2 text-center">
                                W{idx + 1}
                              </th>
                            ))}
                            <th className="py-2.5 px-3 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {[...bdmPerformance]
                            .filter((b) => b.incentives)
                            .sort((a, b) => (b.incentives?.totalIncentive || 0) - (a.incentives?.totalIncentive || 0))
                            .map((b) => {
                              const inc = b.incentives;
                              return (
                                <tr key={b.id} className="hover:bg-slate-50">
                                  <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                                    {b.fullName}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <span
                                      className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                                        inc.branch === 'Chennai'
                                          ? 'bg-teal-50 text-teal-800 border-teal-200'
                                          : 'bg-slate-100 text-slate-700 border-slate-200'
                                      }`}
                                    >
                                      {inc.branch}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                                    ₹{Number(inc.salary || 0).toLocaleString('en-IN')}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                                    ₹{Number(inc.monthly?.achievement || 0).toLocaleString('en-IN')}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <div className="flex items-center justify-between gap-2">
                                      <span
                                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                          inc.monthly?.incentiveAmount > 0
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : 'bg-slate-100 text-slate-500 border-slate-200'
                                        }`}
                                      >
                                        {inc.monthly?.slabQualified}
                                      </span>
                                      <span className="font-mono font-bold text-emerald-700">
                                        ₹{Number(inc.monthly?.incentiveAmount || 0).toLocaleString('en-IN')}
                                      </span>
                                    </div>
                                  </td>
                                  {(inc.weekly || []).map((w, idx) => (
                                    <td
                                      key={w.label || idx}
                                      className="py-2.5 px-2 text-center whitespace-nowrap"
                                      title={`${w.label}: Achieved ₹${Number(w.achievement || 0).toLocaleString('en-IN')} • ${w.slabQualified}`}
                                    >
                                      {w.incentiveAmount > 0 ? (
                                        <div className="inline-flex flex-col items-center">
                                          <span className="text-[9px] font-bold text-indigo-700">
                                            {w.slabCode === 'SLAB_B' ? 'Slab B' : 'Slab A'}
                                          </span>
                                          <span className="font-mono font-bold text-emerald-700 text-[11px]">
                                            ₹{w.incentiveAmount.toLocaleString('en-IN')}
                                          </span>
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 font-mono">—</span>
                                      )}
                                    </td>
                                  ))}
                                  <td className="py-2.5 px-3 text-right font-mono font-extrabold text-emerald-700 whitespace-nowrap">
                                    ₹{Number(inc.totalIncentive || 0).toLocaleString('en-IN')}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )
          ) : opsDashboardLoading && !opsDashboardData ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 shadow-2xs flex flex-col items-center justify-center text-center gap-3 min-h-[360px]">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              <div className="text-sm font-bold text-slate-900">Loading Operations Dashboard...</div>
              <p className="text-xs text-slate-500">Fetching active services, throughput, and specialist workload</p>
            </div>
          ) : opsDashboardData ? (
            <div className="space-y-5">
              {/* Admin-only Department Summary Cards (Accounts, Legal, RM/Clients) — NOT shown to Operations Manager */}
              {(() => {
                const opsStageCounts = {
                  accounts: allDeals.filter((d) => ['STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage)).length,
                  legal: allDeals.filter((d) => ['STAGE_05_LEGAL_VERIFICATION', 'STAGE_05_LEGAL_REJECTED'].includes(d.stage)).length,
                  rm: allDeals.filter((d) => ['STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER'].includes(d.stage)).length,
                  closed: allDeals.filter((d) => d.stage === 'CLOSED').length,
                };
                const totalAccountsVerified = accountsPerformance.reduce(
                  (s, a) => s + Number(a.dealsVerifiedCount || a.verifiedDealsCount || a.verifiedCount || 0),
                  0
                );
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

                return (
                  <div className="space-y-4">
                    {/* Moved from Sales Dashboard: Total Deal Value */}
                    <div
                      onClick={() => setActiveSubTab('deals')}
                      className="rounded-2xl border p-5 shadow-2xs cursor-pointer hover:shadow-xs transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{ background: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 70%)', borderColor: '#bfdbfe' }}
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-11 h-11 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0" style={{ backgroundColor: '#2563eb' }}>
                          <Briefcase className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#1d4ed8' }}>Total Deal Value</div>
                          <div className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums">
                            ₹{Math.round(Number(summary.totalRevenue || 0)).toLocaleString('en-IN')}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-xs font-medium" style={{ color: '#1d4ed8' }}>
                        <span><strong>{(data?.dashboardDeals || allDeals).length}</strong> deals</span>
                        <span className="font-mono">
                          Avg: ₹{(() => {
                            const cnt = (data?.dashboardDeals || allDeals).length;
                            const avg = cnt > 0 ? Number(summary.totalRevenue || 0) / cnt : 0;
                            if (avg >= 100000) return `${(avg / 100000).toFixed(1)}L`;
                            if (avg >= 1000) return `${Math.round(avg / 1000)}k`;
                            return Math.round(avg);
                          })()}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Accounts Desk */}
                    <div
                      onClick={() => setActiveSubTab('accounts')}
                      className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3 cursor-pointer hover:border-amber-300 transition"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <CreditCard className="w-4 h-4 text-amber-600" />
                          <h3 className="text-sm font-bold text-slate-900">Accounts Desk</h3>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
                          <div className="text-[10px] font-bold uppercase text-amber-700">Pending Queue</div>
                          <div className="text-xl font-extrabold font-mono text-amber-900 mt-0.5">{opsStageCounts.accounts}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                          <div className="text-[10px] font-bold uppercase text-emerald-700">Verified Deals</div>
                          <div className="text-xl font-extrabold font-mono text-emerald-900 mt-0.5">{totalAccountsVerified}</div>
                        </div>
                      </div>
                      <div className="text-xs text-slate-500">
                        Accounts Staff: <strong className="text-slate-800">{accountsPerformance.length}</strong>
                      </div>
                    </div>

                    {/* Legal Scrutiny */}
                    <div
                      onClick={() => setActiveSubTab('legal')}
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
                          <div className="text-xl font-extrabold font-mono text-indigo-900 mt-0.5">{opsStageCounts.legal}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="text-[10px] font-bold uppercase text-slate-600">Forwarded</div>
                          <div className="text-xl font-extrabold font-mono text-slate-900 mt-0.5">{legalForwardedDeals.length}</div>
                        </div>
                      </div>
                      <div className="space-y-1 text-[11px]">
                        <div className="flex justify-between text-slate-600">
                          <span>With Agreement: <strong className="text-emerald-700">{legalWithAgreement}</strong></span>
                          <span>Without: <strong className="text-amber-700">{legalWithoutAgreement}</strong></span>
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${legalAgreePct}%`, backgroundColor: '#10b981' }} />
                        </div>
                      </div>
                    </div>

                    {/* RM, Renewals & Clients */}
                    <div
                      onClick={() => setActiveSubTab('rm')}
                      className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3 cursor-pointer hover:border-sky-300 transition"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Send className="w-4 h-4 text-sky-600" />
                          <h3 className="text-sm font-bold text-slate-900">RM, Renewals & Clients</h3>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/70">
                          <div className="text-[10px] font-bold uppercase text-sky-700">RM Handover</div>
                          <div className="text-xl font-extrabold font-mono text-sky-900 mt-0.5">{opsStageCounts.rm}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                          <div className="text-[10px] font-bold uppercase text-emerald-700">Closed Deals</div>
                          <div className="text-xl font-extrabold font-mono text-emerald-900 mt-0.5">{opsStageCounts.closed}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          Total Clients: <strong className="text-slate-800">{clients.length}</strong>
                        </span>
                        <span>RM Staff: <strong className="text-slate-800">{rmPerformance.length}</strong></span>
                      </div>
                    </div>
                  </div>
                  </div>
                );
              })()}

              <OpsManagerVisualDashboard
                data={opsDashboardData}
                onNavigateTab={(tabId) => {
                  if (tabId === 'operations-allocation' || tabId === 'operations-team' || tabId === 'operations-dossier') {
                    setActiveSubTab('ops_manager');
                  } else {
                    setActiveSubTab(tabId);
                  }
                }}
                onOpenDossier={onOpenDossier}
              />
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
              No Operations Dashboard data available yet.{' '}
              <button type="button" onClick={fetchOpsDashboardData} className="text-blue-600 font-semibold hover:underline cursor-pointer">
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      {/* -------------------- TAB: LEAD MANAGEMENT SYSTEM (LMS) -------------------- */}
      {activeSubTab === 'lms' && (
        <LeadManagementWorkbench
          currentUser={{ role: 'ADMIN', fullName: 'Master Admin' }}
          onConvertToDeal={onConvertToDeal}
        />
      )}

      {/* -------------------- TAB 1: DEALS MONITOR -------------------- */}
      {activeSubTab === 'deals' && (
        <div className="space-y-4">
          <DashboardStats
            stats={currentStats}
            activeFilter={pipelineFilterId}
            hideFinancialStrip
            onSelectFilter={(filterId, stageKey) => {
              setPipelineFilterId(filterId);
              setPipelineStageKey(stageKey || null);
              setStageFilter(stageKey || 'ALL');
            }}
            currentUser={currentUser || { role: 'ADMIN' }}
            onRefreshStats={() => {
              fetchAdminData();
              if (onRefreshParent) onRefreshParent();
            }}
          />

          {/* Controls: Search, Stage Filter, BDM Filter, Export */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-3 w-full">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search deal code, company, client, or BDM..."
                  value={dealSearch}
                  onChange={(e) => setDealSearch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-800"
                />
              </div>

              {/* Stage Filter */}
              <select
                value={stageFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setStageFilter(val);
                  setPipelineStageKey(val === 'ALL' ? null : val);
                  setPipelineFilterId(val === 'ALL' ? 'ALL' : val);
                }}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 font-medium focus:outline-none focus:border-slate-800"
              >
                <option value="ALL">All Stages</option>
                <option value="DEAL_CREATED">Deal Created</option>
                <option value="PENDING_BALANCE">Pending Balance</option>
                <option value="STAGE_04_ACCOUNTS_VERIFICATION">Accounts Queue</option>
                <option value="STAGE_05_LEGAL_VERIFICATION">Legal Queue</option>
                <option value="OPERATION_QUEUE">Operation Queue</option>
                <option value="STAGE_06_OPERATIONS_PROCESSING">Operation Filling</option>
                <option value="STAGE_08_FINAL_DOCS_DELIVERED">RM Queue</option>
                <option value="COMPLETED">Completed</option>
              </select>

              {/* BDM Filter */}
              <select
                value={bdmFilter}
                onChange={(e) => setBdmFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 font-medium focus:outline-none focus:border-slate-800"
              >
                <option value="ALL">All BDMs</option>
                {bdmPerformance.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.fullName}
                  </option>
                ))}
              </select>

              {/* Month & Year Calendar Popover (current month/year by default) */}
              <div className="relative">
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 focus-within:border-slate-800 rounded-lg px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (dealFilterYear) setPickerYear(Math.max(2026, Number(dealFilterYear)));
                      setShowMonthYearPicker((prev) => !prev);
                    }}
                    title="Select month and year"
                    className="flex items-center gap-1.5 text-xs text-slate-700 font-semibold cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>
                      {dealFilterMonth && dealFilterYear
                        ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(dealFilterMonth) - 1]} ${dealFilterYear}`
                        : dealFilterYear
                          ? `All ${dealFilterYear}`
                          : 'All Months'}
                    </span>
                  </button>
                  {(dealFilterMonth || dealFilterYear) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDealFilterMonth('');
                        setDealFilterYear('');
                        setDealFilterDate('');
                        setShowMonthYearPicker(false);
                      }}
                      title="Clear month & year filter"
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {showMonthYearPicker && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setShowMonthYearPicker(false)}
                    />
                    <div className="absolute left-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setPickerYear((y) => Math.max(2026, y - 1))}
                          disabled={pickerYear <= 2026}
                          className="px-2 py-1 rounded-md border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          ‹
                        </button>
                        <span className="text-xs font-bold text-slate-900">{pickerYear}</span>
                        <button
                          type="button"
                          onClick={() => setPickerYear((y) => y + 1)}
                          className="px-2 py-1 rounded-md border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          ›
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5">
                        {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(
                          (mLabel, idx) => {
                            const mVal = String(idx + 1).padStart(2, '0');
                            const isSelected = dealFilterYear === String(pickerYear) && dealFilterMonth === mVal;
                            return (
                              <button
                                key={mVal}
                                type="button"
                                onClick={() => {
                                  setDealFilterYear(String(pickerYear));
                                  setDealFilterMonth(mVal);
                                  setDealFilterDate('');
                                  setShowMonthYearPicker(false);
                                }}
                                className={`py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                  isSelected
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/70'
                                }`}
                              >
                                {mLabel}
                              </button>
                            );
                          }
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            const now = new Date();
                            const curY = String(now.getFullYear());
                            const curM = String(now.getMonth() + 1).padStart(2, '0');
                            setPickerYear(Math.max(2026, now.getFullYear()));
                            setDealFilterYear(curY);
                            setDealFilterMonth(curM);
                            setDealFilterDate('');
                            setShowMonthYearPicker(false);
                          }}
                          className="text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer"
                        >
                          This Month
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDealFilterYear('');
                            setDealFilterMonth('');
                            setDealFilterDate('');
                            setShowMonthYearPicker(false);
                          }}
                          className="text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                        >
                          All Months
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Separate Single Day Date Filter (null/empty by default) */}
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 focus-within:border-slate-800 rounded-lg px-2.5 py-1.5">
                <input
                  type="date"
                  value={dealFilterDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDealFilterDate(val);
                    if (val) {
                      setDealFilterYear(val.slice(0, 4));
                      setDealFilterMonth(val.slice(5, 7));
                    }
                  }}
                  title="Filter deals by specific date"
                  className="bg-transparent text-xs text-slate-700 font-medium focus:outline-none"
                />
                {dealFilterDate && (
                  <button
                    type="button"
                    onClick={() => setDealFilterDate('')}
                    title="Clear date filter"
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => exportDealsToCsv(filteredDeals, 'Filtered_Deals_Report.csv')}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition border border-slate-300"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export View ({filteredDeals.length})</span>
              </button>
            </div>
          </div>

          {/* Deals Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[1050px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Deal Code</th>
                    <th className="py-3 px-4">Client / Company</th>
                    <th className="py-3 px-4">BDM</th>
                    <th className="py-3 px-4">Stage / Gate</th>
                    <th className="py-3 px-4 text-right">Total Deal Value</th>
                    <th className="py-3 px-4 text-right">Received</th>
                    <th className="py-3 px-4 text-right">Balance</th>
                    <th className="py-3 px-4 text-center">Status Checks</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredDeals.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        No deals match the selected criteria.
                      </td>
                    </tr>
                  ) : (
                    (() => {
                      const totalPages = Math.max(1, Math.ceil(filteredDeals.length / 10));
                      const safePage = Math.min(dealMonitorPage, totalPages);
                      return filteredDeals.slice((safePage - 1) * 10, safePage * 10);
                    })().map((deal) => {
                      const isAdminRejected =
                        deal.stage === 'STAGE_04_ACCOUNTS_REJECTED' &&
                        deal.isAccountsVerified &&
                        deal.isLegalVerified;
                      const stageMeta = isAdminRejected
                        ? { label: 'Admin Rejected', color: 'bg-amber-50 text-amber-800 border-amber-300' }
                        : STAGE_LABELS[deal.stage] || {
                        label: deal.stage,
                        color: 'bg-slate-100 text-slate-700 border-slate-200',
                      };
                      const preCrmPayment = Array.isArray(deal.payments)
                        ? deal.payments.find((p) => p.trancheNumber === 0)
                        : null;
                      const isPreCrmDeal = Boolean(preCrmPayment);
                      const hasMonitorDateFilter = Boolean(dealFilterDate || dealFilterYear || dealFilterMonth);
                      const matchesMonitorDate = (rawDate) => {
                        if (!hasMonitorDateFilter) return true;
                        if (!rawDate) return false;
                        const dt = new Date(rawDate);
                        if (Number.isNaN(dt.getTime())) return false;
                        const key = dt.toLocaleDateString('en-CA');
                        if (dealFilterDate) return key === dealFilterDate;
                        if (dealFilterYear && key.slice(0, 4) !== dealFilterYear) return false;
                        if (dealFilterMonth && key.slice(5, 7) !== dealFilterMonth) return false;
                        return true;
                      };
                      const periodLabel = dealFilterDate
                        ? 'Selected Day'
                        : dealFilterMonth
                          ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(dealFilterMonth) - 1] || 'This Month'}`
                          : 'This Year';
                      const periodCollected = hasMonitorDateFilter
                        ? Math.round(
                            (deal.payments || [])
                              .filter(
                                (p) =>
                                  p.status === 'VERIFIED' &&
                                  p.trancheNumber !== 0 &&
                                  matchesMonitorDate(p.paymentDate)
                              )
                              .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
                          )
                        : 0;
                      const isPrevMonthRemaining =
                        hasMonitorDateFilter && !matchesMonitorDate(deal.createdAt) && periodCollected > 0;
                      return (
                        <tr
                          key={deal.id}
                          className={`transition ${
                            isPreCrmDeal
                              ? 'bg-amber-50/70 hover:bg-amber-50 border-l-4 border-l-amber-500'
                              : isPrevMonthRemaining
                                ? 'bg-indigo-50/60 hover:bg-indigo-50 border-l-4 border-l-indigo-500'
                                : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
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
                              {isPrevMonthRemaining && (
                                <span
                                  className="text-[9px] font-sans font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-300"
                                  title={`Remaining amount collected in ${periodLabel} from a previous month deal`}
                                >
                                  Prev Month • Remaining
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{deal.client?.companyName}</div>
                            <div className="text-[11px] text-slate-500">{deal.client?.clientName} • {deal.client?.phone}</div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-semibold text-slate-900 text-xs block">
                              {(deal.bdm?.fullName || 'N/A').replace(/\s*\(BDM\)/gi, '')}
                            </span>
                            {deal.coBdms?.length > 0 && (
                              <div className="text-[10px] text-slate-500 truncate max-w-[150px]" title={deal.coBdms.map((cb) => cb.fullName).join(', ')}>
                                + {deal.coBdms.map((cb) => cb.fullName).join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-bold border ${stageMeta.color}`}>
                              {stageMeta.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-slate-900">
                            ₹{Number(deal.totalAmount || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold text-emerald-600">
                            <div>₹{Number(deal.amountReceived || 0).toLocaleString('en-IN')}</div>
                            {isPrevMonthRemaining && (
                              <div className="inline-block text-[10px] font-bold text-indigo-800 bg-indigo-100/80 border border-indigo-300 rounded px-1.5 py-0.5 mt-1">
                                {periodLabel} Collected: ₹{periodCollected.toLocaleString('en-IN')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold text-amber-600">
                            ₹{Number(deal.pendingAmount || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5 text-[10px]">
                              <span
                                className={`px-1.5 py-0.5 rounded font-semibold ${
                                  deal.isAccountsVerified
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                Acc: {deal.isAccountsVerified ? '✓' : '—'}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-semibold ${
                                  deal.isLegalVerified
                                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                Leg: {deal.isLegalVerified ? '✓' : '—'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => onOpenDossier(deal.id)}
                              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition mx-auto"
                              title="Open Deal Dossier"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredDeals.length > 0 && (() => {
              const totalPages = Math.max(1, Math.ceil(filteredDeals.length / 10));
              const safePage = Math.min(dealMonitorPage, totalPages);
              const startIdx = (safePage - 1) * 10 + 1;
              const endIdx = Math.min(safePage * 10, filteredDeals.length);
              return (
                <div className="bg-white border-t border-slate-200 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
                  <span>
                    Showing <strong className="text-slate-900">{startIdx}</strong> to{' '}
                    <strong className="text-slate-900">{endIdx}</strong> of{' '}
                    <strong className="text-slate-900">{filteredDeals.length}</strong> deals
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDealMonitorPage(Math.max(1, safePage - 1))}
                      disabled={safePage <= 1}
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium transition cursor-pointer"
                    >
                      Previous
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                      .map((p, idx, arr) => {
                        const prev = arr[idx - 1];
                        return (
                          <React.Fragment key={p}>
                            {prev && p - prev > 1 && <span className="px-1.5 text-slate-400">...</span>}
                            <button
                              type="button"
                              onClick={() => setDealMonitorPage(p)}
                              className={`w-7 h-7 rounded-lg font-semibold transition cursor-pointer ${
                                p === safePage
                                  ? 'bg-slate-900 text-white'
                                  : 'border border-slate-200 hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              {p}
                            </button>
                          </React.Fragment>
                        );
                      })}
                    <button
                      type="button"
                      onClick={() => setDealMonitorPage(Math.min(totalPages, safePage + 1))}
                      disabled={safePage >= totalPages}
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium transition cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* -------------------- TAB 2: BDM TEAM PERFORMANCE -------------------- */}
      {activeSubTab === 'bdm' && (() => {
        const bdmQ = bdmSearch.trim().toLowerCase();
        const filteredBdmPerformance = bdmQ
          ? bdmPerformance.filter((b) =>
              [b.fullName, b.email, b.workEmail, b.phone, b.leaderName]
                .some((f) => String(f || '').toLowerCase().includes(bdmQ))
            )
          : bdmPerformance;
        return (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900">BDM Sales Team Scorecard</h2>
              <p className="text-xs text-slate-500">Track target achievements, revenue generated, collection rates and edit sales targets</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[210px] flex-1 sm:flex-none">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={bdmSearch}
                  onChange={(e) => setBdmSearch(e.target.value)}
                  placeholder="Search BDM name, email, phone..."
                  className="w-full pl-8 pr-7 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 transition"
                />
                {bdmSearch && (
                  <button
                    type="button"
                    onClick={() => setBdmSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                onClick={handleOpenAddMember}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add New Member</span>
              </button>
              <button
                onClick={() => exportBdmPerformanceToCsv(bdmPerformance)}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export BDM Scorecard</span>
              </button>
            </div>
          </div>

          {filteredBdmPerformance.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              No BDM members match <strong>"{bdmSearch}"</strong>.
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredBdmPerformance.map((bdm) => {
              const isEditing = editingTargetUserId === bdm.id;
              const isGoalMet = bdm.achievementPercent >= 100;
              const isLeader = isBdmLeader(bdm, bdmPerformance);
              const leaderNameLower = bdm.fullName.trim().toLowerCase();
              const teamMembers = (bdmPerformance || []).filter((u) => {
                if (u.id === bdm.id) return false;
                const uLdr = (u.leaderName || '').trim().toLowerCase();
                return uLdr && (uLdr === leaderNameLower || uLdr.includes(leaderNameLower) || leaderNameLower.includes(uLdr));
              });
              const progressColor =
                bdm.achievementPercent >= 100
                  ? 'bg-emerald-500'
                  : bdm.achievementPercent >= 60
                  ? 'bg-amber-500'
                  : 'bg-rose-500';

              return (
                <div
                  key={bdm.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4 hover:shadow-md transition"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-bold text-slate-900 text-sm truncate">{bdm.fullName}</h3>
                        {isLeader ? (
                          <span className="text-[10px] bg-indigo-100 text-indigo-800 font-extrabold px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0">
                            <Crown className="w-3 h-3 text-indigo-600" /> Leader
                          </span>
                        ) : (
                          <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-md shrink-0">
                            Member
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">{bdm.email}</p>
                      {bdm.workEmail && (
                        <p className="text-xs text-indigo-600 font-medium truncate" title={`Work Email: ${bdm.workEmail}`}>
                          Work: {bdm.workEmail}
                        </p>
                      )}
                      {bdm.phone && <p className="text-xs text-slate-400">{bdm.phone}</p>}
                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                            (bdm.branch || 'Ahmedabad').toLowerCase() === 'chennai'
                              ? 'bg-teal-50 text-teal-800 border-teal-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {bdm.branch || 'Ahmedabad'} Branch
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 pt-0.5 font-medium">
                        {isLeader ? (
                          <span className="text-indigo-700 font-semibold flex items-center gap-1">
                            <Users className="w-3 h-3 text-indigo-600" />
                            Team: {teamMembers.length} {teamMembers.length === 1 ? 'member' : 'members'}
                          </span>
                        ) : (
                          <span>
                            Leader: <strong className="text-slate-800 font-semibold">{bdm.leaderName && bdm.leaderName !== bdm.fullName ? bdm.leaderName : 'Management'}</strong>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`text-xs px-2.5 py-1 rounded-full font-extrabold ${
                          isGoalMet ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {Math.round(Number(bdm.achievementPercent || 0))}% Goal
                      </span>

                      {/* Edit, Change Password & Remove Action Buttons */}
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap justify-end">
                        <button
                          onClick={() => handleOpenEditMember(bdm)}
                          title="Edit employee details"
                          className="px-2 py-1 text-slate-700 hover:text-indigo-700 bg-slate-50 hover:bg-indigo-50/80 rounded-lg border border-slate-300 hover:border-indigo-300 transition-colors flex items-center gap-1 text-[11px] font-bold shadow-2xs cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3 text-slate-600" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => handleOpenChangePassword(bdm)}
                          title="View or change password"
                          className="px-2 py-1 text-amber-800 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-300 hover:border-amber-400 transition-colors flex items-center gap-1 text-[11px] font-bold shadow-2xs cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3 text-amber-700" />
                          <span>Change Password</span>
                        </button>
                        <button
                          onClick={() => setDeletingMember(bdm)}
                          title="Remove employee"
                          className="px-2 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-300 hover:border-rose-400 transition-colors flex items-center gap-1 text-[11px] font-bold shadow-2xs cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 text-rose-600" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Target & Inline Editor */}
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Monthly Sales Target:</span>
                      {!isEditing && (
                        <button
                          onClick={() => {
                            setEditingTargetUserId(bdm.id);
                            setTargetInputValue(String(bdm.salesTarget));
                          }}
                          className="text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1 text-[11px]"
                        >
                          <Edit3 className="w-3 h-3" /> Edit Target
                        </button>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-xs font-bold text-slate-700">₹</span>
                        <input
                          type="number"
                          value={targetInputValue}
                          onChange={(e) => setTargetInputValue(e.target.value)}
                          onWheel={(e) => e.target.blur()}
                          className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs text-slate-900 font-bold focus:outline-none focus:border-indigo-600"
                          autoFocus
                        />
                        <button
                          onClick={() => handleUpdateTarget(bdm.id)}
                          disabled={savingTarget}
                          className="p-1 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                          title="Save Target"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setEditingTargetUserId(null)}
                          className="p-1 bg-slate-300 text-slate-700 rounded hover:bg-slate-400"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="text-base font-extrabold text-slate-900">
                        ₹{Number(bdm.salesTarget || 0).toLocaleString('en-IN')}
                      </div>
                    )}

                    {/* Progress Bar */}
                    <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mt-2.5">
                      <div
                        className={`h-full ${progressColor} transition-all duration-500`}
                        style={{ width: `${Math.min(100, Math.round(Number(bdm.achievementPercent || 0)))}%` }}
                      />
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <span className="text-[10px] text-slate-500 uppercase font-semibold block">Revenue</span>
                      <span className="font-extrabold text-slate-900">
                        ₹{Math.round(Number(bdm.totalRevenue || 0)).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
                      <span className="text-[10px] text-emerald-600 uppercase font-semibold block">Collected</span>
                      <span className="font-extrabold text-emerald-700">
                        ₹{Math.round(Number(bdm.totalCollected || 0)).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-amber-50/50 border border-amber-100">
                      <span className="text-[10px] text-amber-600 uppercase font-semibold block">Pending</span>
                      <span className="font-extrabold text-amber-700">
                        ₹{Math.round(Number(bdm.totalPending || 0)).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-indigo-50/50 border border-indigo-100">
                      <span className="text-[10px] text-indigo-600 uppercase font-semibold block">Deals</span>
                      <span className="font-extrabold text-indigo-800">
                        {bdm.dealsCount} Total
                      </span>
                    </div>

                    {/* BDM LMS Lead Funnel Value */}
                    <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-100 col-span-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-indigo-700 uppercase font-bold flex items-center gap-1">
                          <TrendingUp className="w-3 h-3 text-indigo-600" /> LMS Deal Funnel
                        </span>
                        <span className="text-[10px] font-semibold text-indigo-600">
                          {lmsAnalytics?.bdmFunnel?.[bdm.fullName]?.count || 0} active leads
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-1">
                        <span className="font-extrabold text-indigo-950 text-sm">
                          ₹{Number(lmsAnalytics?.bdmFunnel?.[bdm.fullName]?.totalValue || 0).toLocaleString('en-IN')}
                        </span>
                        {(lmsAnalytics?.bdmFunnel?.[bdm.fullName]?.hotValue || 0) > 0 && (
                          <span className="text-[10px] bg-rose-100 text-rose-800 font-bold px-1.5 py-0.5 rounded">
                            🔥 Hot: ₹{Number(lmsAnalytics?.bdmFunnel?.[bdm.fullName]?.hotValue || 0).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Weekly & Monthly Incentive Slab Qualification */}
                  {bdm.incentives && (
                    <div className="p-3 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800">
                          Incentives ({bdm.incentives.branch})
                        </span>
                        <span className="font-extrabold text-teal-900 text-xs">
                          Total: ₹{Number(bdm.incentives.totalIncentive || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between bg-white rounded-lg px-2.5 py-1.5 border border-teal-100">
                        <div className="text-[11px] text-slate-600">
                          Monthly:{' '}
                          <strong className="text-slate-900">{bdm.incentives.monthly?.slabQualified}</strong>
                        </div>
                        <span className="font-mono font-bold text-emerald-700">
                          ₹{Number(bdm.incentives.monthly?.incentiveAmount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {(bdm.incentives.weekly || []).map((w, idx) => (
                          <div
                            key={w.label || idx}
                            title={`${w.label}: Achieved ₹${Number(w.achievement || 0).toLocaleString('en-IN')} • ${w.slabQualified}`}
                            className={`rounded px-1 py-1 text-center border text-[10px] ${
                              w.incentiveAmount > 0
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-white border-slate-200 text-slate-500'
                            }`}
                          >
                            <div className="font-bold">W{idx + 1}</div>
                            <div className="font-mono font-semibold truncate">
                              {w.incentiveAmount > 0 ? `₹${w.incentiveAmount.toLocaleString('en-IN')}` : '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Filter deals by this BDM trigger */}
                  <button
                    onClick={() => {
                      setBdmFilter(bdm.id);
                      setActiveSubTab('deals');
                    }}
                    className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg flex items-center justify-center gap-1.5 transition"
                  >
                    <span>View Deals by {bdm.fullName.split(' ')[0]}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
          )}
        </div>
        );
      })()}

      {/* -------------------- TAB 3: ACCOUNTS DESK MONITOR -------------------- */}
      {activeSubTab === 'accounts' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Accounts Verification Desk</h2>
              <p className="text-xs text-slate-500">Monitor transaction verification, payment tranches ledger, and accounts executive assignments</p>
            </div>
            <button
              onClick={() =>
                exportDepartmentMembersToCsv({ accounts: accountsPerformance }, 'Accounts_Workload_Report.csv')
              }
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Accounts Report</span>
            </button>
          </div>

          {/* Receiving Accounts Active / Inactive Control */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Receiving Accounts Control</h3>
                <p className="text-xs text-slate-500">
                  Toggle accounts Active / Inactive — inactive accounts are hidden from the New Deal modal
                </p>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Active: <strong className="text-emerald-700">{receivingAccounts.filter((a) => a.isActive).length}</strong> / {receivingAccounts.length || 4}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {receivingAccounts.map((acc) => {
                const isBusy = togglingAccountName === acc.name;
                return (
                  <div
                    key={acc.name}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition ${
                      acc.isActive
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : 'bg-slate-50 border-slate-200 opacity-75'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs font-bold text-slate-900 truncate">{acc.name}</div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                            acc.isGst
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {acc.isGst ? 'GST' : 'Non-GST'}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                            acc.isActive
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {acc.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleReceivingAccount(acc)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer shrink-0 disabled:opacity-50 ${
                        acc.isActive
                          ? 'bg-white hover:bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                      }`}
                    >
                      {isBusy ? '...' : acc.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {accountsPerformance.map((acc) => (
              <div key={acc.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">{acc.fullName}</h3>
                    <p className="text-xs text-slate-500">{acc.email}</p>
                    {acc.phone && <p className="text-xs text-slate-400">{acc.phone}</p>}
                  </div>
                  <span className="p-2 rounded-lg bg-amber-50 text-amber-700">
                    <CreditCard className="w-4 h-4" />
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">Assigned Deals</span>
                    <span className="font-extrabold text-slate-900">{acc.assignedDealsCount}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
                    <span className="text-[10px] text-emerald-600 uppercase font-semibold block">Deals Verified</span>
                    <span className="font-extrabold text-emerald-800">{acc.dealsVerifiedCount}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-100 col-span-2">
                    <span className="text-[10px] text-indigo-600 uppercase font-semibold block">Total Payment Verified</span>
                    <span className="font-extrabold text-indigo-900">
                      ₹{Number(acc.totalVerifiedAmount || 0).toLocaleString('en-IN')} ({acc.paymentsVerifiedCount} tranches)
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Deals pending in Accounts */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>Deals Currently in Accounts Queue ({allDeals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION').length})</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px] bg-slate-50/60">
                    <th className="py-2 px-3">Deal Code</th>
                    <th className="py-2 px-3">Client Company</th>
                    <th className="py-2 px-3">BDM</th>
                    <th className="py-2 px-3">Receiving Bank</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allDeals
                    .filter((d) => d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION')
                    .map((deal) => {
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
                        <td className="py-2.5 px-3 text-slate-600">{deal.receivingAccount || 'N/A'}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                          ₹{Number(deal.totalAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            onClick={() => onOpenDossier(deal.id)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-900 hover:text-white rounded text-[11px] font-semibold transition"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* -------------------- TAB 4: LEGAL SCRUTINY MONITOR -------------------- */}
      {activeSubTab === 'legal' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Legal Scrutiny & Compliance Desk</h2>
              <p className="text-xs text-slate-500">Monitor KYC verification, draft agreements, and compliance clearance rates</p>
            </div>
            <button
              onClick={() =>
                exportDepartmentMembersToCsv({ legal: legalPerformance }, 'Legal_Workload_Report.csv')
              }
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Legal Report</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {legalPerformance.map((leg) => (
              <div key={leg.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">{leg.fullName}</h3>
                    <p className="text-xs text-slate-500">{leg.email}</p>
                    {leg.phone && <p className="text-xs text-slate-400">{leg.phone}</p>}
                  </div>
                  <span className="p-2 rounded-lg bg-purple-50 text-purple-700">
                    <Scale className="w-4 h-4" />
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">Assigned Deals</span>
                    <span className="font-extrabold text-slate-900">{leg.assignedDealsCount}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-purple-50 border border-purple-100">
                    <span className="text-[10px] text-purple-600 uppercase font-semibold block">Deals Cleared</span>
                    <span className="font-extrabold text-purple-800">{leg.dealsVerifiedCount}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Deals pending in Legal */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-purple-600" />
              <span>Deals Currently in Legal Scrutiny ({allDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_VERIFICATION').length})</span>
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
                  {allDeals
                    .filter((d) => d.stage === 'STAGE_05_LEGAL_VERIFICATION')
                    .map((deal) => {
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
                        <td className="py-2.5 px-3 text-slate-600">{deal.assignedLegalUser?.fullName || 'Adv. Ananya Roy (Legal)'}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                          ₹{Number(deal.totalAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            onClick={() => onOpenDossier(deal.id)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-900 hover:text-white rounded text-[11px] font-semibold transition"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* -------------------- TAB 5: OPERATIONS TEAM MONITOR -------------------- */}
      {activeSubTab === 'operations' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Operations Processing & Service Milestones</h2>
              <p className="text-xs text-slate-500">Track service delivery turnaround, govt filings, and workload per Operations member</p>
            </div>
            <button
              onClick={() =>
                exportDepartmentMembersToCsv({ operations: opsPerformance }, 'Operations_Workload_Report.csv')
              }
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Operations Report</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {opsPerformance.map((op) => (
              <div key={op.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 text-sm truncate">{op.fullName}</h3>
                    <p className="text-xs text-slate-500 truncate">{op.email}</p>
                    {op.phone && <p className="text-xs text-slate-400">{op.phone}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className="p-2 rounded-lg bg-cyan-50 text-cyan-700">
                      <Cog className="w-4 h-4" />
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleOpenEditMember({ ...op, role: 'OPERATIONS' })}
                        title="Edit operation member details"
                        className="px-2.5 py-1 text-slate-700 hover:text-indigo-700 bg-slate-50 hover:bg-indigo-50/80 rounded-lg border border-slate-300 hover:border-indigo-300 transition-colors flex items-center gap-1 text-[11px] font-bold shadow-2xs cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3 text-slate-600" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={() => setDeletingMember({ ...op, role: 'OPERATIONS' })}
                        title="Remove operation member"
                        className="px-2.5 py-1 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-300 hover:border-rose-400 transition-colors flex items-center gap-1 text-[11px] font-bold shadow-2xs cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3 text-rose-600" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Completion Rate</span>
                    <span className="font-bold text-slate-900">{op.completionRate}%</span>
                  </div>
                  <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-cyan-600 h-full rounded-full transition-all duration-500"
                      style={{ width: `${op.completionRate}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100 text-center">
                    <span className="text-[10px] text-slate-500 block">Assigned</span>
                    <span className="font-bold text-slate-900">{op.totalServices}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-cyan-50 border border-cyan-100 text-center">
                    <span className="text-[10px] text-cyan-700 block">In Progress</span>
                    <span className="font-bold text-cyan-800">{op.inProgressServices}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-100 text-center">
                    <span className="text-[10px] text-emerald-700 block">Completed</span>
                    <span className="font-bold text-emerald-800">{op.completedServices}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* -------------------- TAB 5B: OPERATIONS MANAGER SERVICE ALLOCATION -------------------- */}
      {activeSubTab === 'ops_manager' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Operations Manager — Service Allocation Overview</h2>
              <p className="text-xs text-slate-500">
                Monitor total services in Operations, assigned specialist tasks, and unassigned services awaiting allocation
              </p>
            </div>
          </div>

          {/* 3 Summary Cards: Total Services, Assigned Services, Unassigned Services */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Total Services
                </span>
                <span className="text-2xl font-extrabold text-slate-900 mt-1 block font-mono tabular-nums">
                  {allOpsServices.length}
                </span>
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Across {opsStageDeals.length} Operations deal{opsStageDeals.length === 1 ? '' : 's'}
                </span>
              </div>
              <span className="p-3 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
                <Layers className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white rounded-xl border border-emerald-200 p-5 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
                  Assigned Services
                </span>
                <span className="text-2xl font-extrabold text-emerald-800 mt-1 block font-mono tabular-nums">
                  {assignedOpsServices.length}
                </span>
                <span className="text-[11px] text-emerald-600 mt-1 block">
                  Allocated to Operations specialists
                </span>
              </div>
              <span className="p-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white rounded-xl border border-amber-300 p-5 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block">
                  Unassigned Services
                </span>
                <span className="text-2xl font-extrabold text-amber-700 mt-1 block font-mono tabular-nums">
                  {unassignedOpsServices.length}
                </span>
                <span className="text-[11px] text-amber-700 mt-1 block">
                  Awaiting Operations Manager allocation
                </span>
              </div>
              <span className="p-3 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                <AlertCircle className="w-5 h-5" />
              </span>
            </div>
          </div>

          {/* Unassigned Services Queue (matching Accounts Desk table layout) */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>Unassigned Services Awaiting Allocation ({unassignedOpsServices.length})</span>
            </h3>

            {unassignedOpsServices.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs bg-slate-50/70 rounded-lg border border-slate-200">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
                All Operations services are currently assigned.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[750px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px] bg-slate-50/60">
                      <th className="py-2 px-3">Deal Code</th>
                      <th className="py-2 px-3">Client Company</th>
                      <th className="py-2 px-3">Service Task</th>
                      <th className="py-2 px-3">BDM</th>
                      <th className="py-2 px-3">Target Deadline</th>
                      <th className="py-2 px-3 text-right">Service Fee</th>
                      <th className="py-2 px-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unassignedOpsServices.map((svc) => (
                      <tr
                        key={svc.id}
                        className={
                          svc.isPreCrm
                            ? 'bg-amber-50/70 hover:bg-amber-50 border-l-4 border-l-amber-500'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{svc.dealCode}</span>
                            {svc.isPreCrm && (
                              <span
                                className="text-[9px] font-sans font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                                title={`Remaining Payment • Already Collected: ₹${Math.round(Number(svc.preCrmAmount || 0)).toLocaleString('en-IN')}`}
                              >
                                Remaining Payment
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800">{svc.companyName}</div>
                          <div className="text-[11px] text-slate-500">{svc.clientName}</div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{svc.serviceName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{svc.bdmName}</td>
                        <td className="py-2.5 px-3 text-slate-600 font-mono">
                          {svc.targetCompletionDate
                            ? new Date(svc.targetCompletionDate).toLocaleDateString('en-IN')
                            : 'Not Set'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900 font-mono">
                          ₹{Number(svc.serviceFee || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            onClick={() => onOpenDossier(svc.dealId)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-900 hover:text-white rounded text-[11px] font-semibold transition"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* -------------------- TAB 6: RM & RENEWALS MONITOR -------------------- */}
      {activeSubTab === 'rm' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Relationship Managers & Renewals Desk</h2>
              <p className="text-xs text-slate-500">Track client relationship handovers, annual ROC/GST compliances, and retention revenue</p>
            </div>
            <button
              onClick={() => exportDepartmentMembersToCsv({ rm: rmPerformance }, 'RM_Workload_Report.csv')}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export RM Report</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rmPerformance.map((rm) => (
              <div key={rm.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">{rm.fullName}</h3>
                    <p className="text-xs text-slate-500">{rm.email}</p>
                    {rm.phone && <p className="text-xs text-slate-400">{rm.phone}</p>}
                  </div>
                  <span className="p-2 rounded-lg bg-slate-100 text-slate-700">
                    <Send className="w-4 h-4" />
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">Renewals Assigned</span>
                    <span className="font-extrabold text-slate-900">{rm.renewalsCount}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
                    <span className="text-[10px] text-emerald-700 uppercase font-semibold block">Status</span>
                    <span className="font-extrabold text-emerald-800">Active Relationships</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* -------------------- TAB 7: CLIENTS DIRECTORY -------------------- */}
      {activeSubTab === 'clients' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by company name, contact person, phone, email, or GSTIN..."
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-800"
              />
            </div>

            <button
              onClick={() => exportClientsToCsv(filteredClients)}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Clients ({filteredClients.length})</span>
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[950px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Company Name</th>
                    <th className="py-3 px-4">Contact Person</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Tax IDs</th>
                    <th className="py-3 px-4 text-center">Deals</th>
                    <th className="py-3 px-4 text-right">Total Business</th>
                    <th className="py-3 px-4 text-right">Paid</th>
                    <th className="py-3 px-4 text-right">Balance</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredClients.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        No clients found matching your query.
                      </td>
                    </tr>
                  ) : (
                    filteredClients.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50 transition">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{c.companyName}</div>
                          {c.consultantName && (
                            <div className="text-[11px] text-slate-400">CA: {c.consultantName}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-800 font-semibold">{c.clientName}</div>
                          <div className="text-[11px] text-slate-500">{c.email}</div>
                          <div className="text-[11px] text-slate-400">{c.phone}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {c.city || 'N/A'}{c.state ? `, ${c.state}` : ''}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-[11px] font-mono">
                            {c.gstin ? (
                              <span className="text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded font-bold">
                                GST: {c.gstin}
                              </span>
                            ) : (
                              <span className="text-slate-400">Non-GST</span>
                            )}
                          </div>
                          {c.panNumber && (
                            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                              PAN: {c.panNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold text-slate-800">
                            {c.dealsCount}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">
                          ₹{Number(c.totalAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-emerald-600">
                          ₹{Number(c.amountReceived || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-amber-600">
                          ₹{Number(c.pendingAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteClient(c)}
                            disabled={deletingClientId === c.id}
                            title={`Delete ${c.companyName}`}
                            className="inline-flex items-center justify-center p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 hover:text-rose-700 border border-transparent hover:border-rose-200 transition disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* -------------------- TAB: SUPPORT TICKETS -------------------- */}
      {activeSubTab === 'tickets' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase text-slate-500">Total Tickets</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{tickets.length}</div>
            </div>
            <div className="bg-white border border-rose-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase text-rose-600">Open</div>
              <div className="text-2xl font-extrabold text-rose-700 mt-1">
                {tickets.filter((t) => t.status === 'OPEN').length}
              </div>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase text-amber-600">In Progress</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1">
                {tickets.filter((t) => t.status === 'IN_PROGRESS').length}
              </div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase text-emerald-600">Resolved / Closed</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                {tickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED').length}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTicketStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      ticketStatusFilter === st
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {st.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={fetchTickets}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ticketsLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {ticketsLoading && tickets.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">Loading support tickets...</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {tickets
                  .filter((t) => ticketStatusFilter === 'ALL' || t.status === ticketStatusFilter)
                  .map((t) => {
                    const draft = ticketEdits[t.id] || { status: t.status, adminRemark: t.adminRemark || '' };
                    return (
                      <div key={t.id} className="p-4 sm:p-5 space-y-3 hover:bg-slate-50/60 transition">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                              {t.ticketCode}
                            </span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {t.module}
                            </span>
                            <span className="text-xs font-semibold text-slate-800">
                              {t.userName} <span className="text-slate-400 font-normal">({t.userRole} • {t.branch || 'Ahmedabad'})</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500">
                            <span>{new Date(t.createdAt).toLocaleString('en-IN')}</span>
                            {t.screenshotPath && (
                              <button
                                type="button"
                                onClick={() => handleViewTicketScreenshot(t.id)}
                                className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                                <span>View Screenshot</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div>
                          <div className="text-sm font-bold text-slate-900">{t.subject}</div>
                          <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{t.description}</p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100 items-center text-xs">
                          <div className="sm:col-span-3">
                            <select
                              value={draft.status}
                              onChange={(e) =>
                                setTicketEdits((prev) => ({
                                  ...prev,
                                  [t.id]: { ...draft, status: e.target.value },
                                }))
                              }
                              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-800"
                            >
                              <option value="OPEN">OPEN</option>
                              <option value="IN_PROGRESS">IN PROGRESS</option>
                              <option value="RESOLVED">RESOLVED</option>
                              <option value="CLOSED">CLOSED</option>
                            </select>
                          </div>
                          <div className="sm:col-span-7">
                            <input
                              type="text"
                              value={draft.adminRemark}
                              onChange={(e) =>
                                setTicketEdits((prev) => ({
                                  ...prev,
                                  [t.id]: { ...draft, adminRemark: e.target.value },
                                }))
                              }
                              placeholder="Enter Admin remark / resolution note..."
                              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-slate-800"
                            />
                          </div>
                          <div className="sm:col-span-2 flex justify-end">
                            <button
                              type="button"
                              disabled={savingTicketId === t.id}
                              onClick={() => handleSaveTicketUpdate(t.id)}
                              className="w-full sm:w-auto px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {savingTicketId === t.id ? 'Saving...' : 'Save'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                {tickets.filter((t) => ticketStatusFilter === 'ALL' || t.status === ticketStatusFilter).length === 0 && (
                  <div className="p-10 text-center text-xs text-slate-400">
                    No tickets match the selected status filter.
                  </div>
                )}
              </div>
            )}
          </div>

          {ticketScreenshotPreview && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
              <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                  <span className="text-xs font-bold text-slate-800">{ticketScreenshotPreview.fileName}</span>
                  <button
                    type="button"
                    onClick={() => setTicketScreenshotPreview(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <div className="flex-1 bg-slate-100 p-3 overflow-auto flex items-center justify-center">
                  <img
                    src={ticketScreenshotPreview.signedUrl}
                    alt={ticketScreenshotPreview.fileName}
                    className="max-w-full max-h-[75vh] object-contain rounded"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* -------------------- TAB: DELETED RECORDS (DEALS & LEADS) -------------------- */}
      {activeSubTab === 'overdue_pool' && (
        <OverdueLeadsPoolTab
          bdmList={bdmPerformance}
          onCountsChange={(cnts) => setOverduePoolCount(cnts?.available ?? cnts?.total ?? 0)}
        />
      )}

      {activeSubTab === 'deleted' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'ALL', label: `All (${deletedCounts.total})` },
                  { id: 'DEAL', label: `Deleted Deals (${deletedCounts.deals})` },
                  { id: 'LEAD', label: `Deleted Leads (${deletedCounts.leads})` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDeletedFilterType(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      deletedFilterType === opt.id
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={deletedSearch}
                    onChange={(e) => setDeletedSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') fetchDeletedRecords();
                    }}
                    placeholder="Search code, company, user..."
                    className="pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 w-56"
                  />
                </div>
                <button
                  type="button"
                  onClick={fetchDeletedRecords}
                  disabled={deletedLoading}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${deletedLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50 text-slate-500 uppercase tracking-wider text-[11px] font-bold">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Code / ID</th>
                    <th className="py-3 px-4">Company / Contact</th>
                    <th className="py-3 px-4">Details</th>
                    <th className="py-3 px-4">Deleted By</th>
                    <th className="py-3 px-4">Deleted At</th>
                    <th className="py-3 px-4 text-center">Info</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deletedLoading ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        Loading deleted records...
                      </td>
                    </tr>
                  ) : deletedRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        No deleted deals or leads archived yet. Any deals or leads deleted from now on will appear here with full details.
                      </td>
                    </tr>
                  ) : (
                    deletedRecords.map((rec) => {
                      const snap = rec.snapshot || {};
                      const isDeal = rec.recordType === 'DEAL';
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                isDeal
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {isDeal ? 'DEAL' : 'LEAD'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {rec.recordCode || rec.originalId?.slice(0, 8)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">
                              {rec.title || (isDeal ? snap.client?.companyName : snap.companyName) || 'N/A'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {isDeal
                                ? `${snap.client?.clientName || '—'}${snap.client?.phone ? ` • ${snap.client.phone}` : ''}`
                                : `${snap.clientName || snap.contactName || '—'}${snap.phone ? ` • ${snap.phone}` : ''}`}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {isDeal ? (
                              <div className="space-y-0.5">
                                <div>
                                  Stage: <strong className="text-slate-800">{STAGE_LABELS[snap.stage]?.label || snap.stage || '—'}</strong>
                                </div>
                                <div className="font-mono text-[11px]">
                                  Total: <strong>₹{Number(snap.totalAmount || 0).toLocaleString('en-IN')}</strong> • Recv: <strong className="text-emerald-700">₹{Number(snap.amountReceived || 0).toLocaleString('en-IN')}</strong>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <div>
                                  Status: <strong className="text-slate-800">{snap.status || snap.leadStatus || '—'}</strong>
                                </div>
                                <div className="text-[11px]">
                                  {snap.serviceInterest || snap.service || snap.category || '—'}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-800">{rec.deletedByName || 'Unknown'}</div>
                            <div className="text-[11px] text-slate-500">
                              {rec.deletedByRole || '—'}{rec.deletedByEmail ? ` • ${rec.deletedByEmail}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {rec.deletedAt
                              ? new Date(rec.deletedAt).toLocaleString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedDeletedRecord(rec)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> View Info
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
        </div>
      )}

      {/* -------------------- DELETED RECORD FULL INFO MODAL -------------------- */}
      {selectedDeletedRecord && (() => {
        const rec = selectedDeletedRecord;
        const snap = rec.snapshot || {};
        const isDeal = rec.recordType === 'DEAL';
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 bg-rose-50/70 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                      isDeal ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-amber-100 text-amber-800 border-amber-300'
                    }`}>
                      Deleted {isDeal ? 'Deal' : 'Lead'}
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-300">
                      {rec.recordCode || rec.originalId}
                    </span>
                    <h3 className="text-base font-bold text-slate-900">{rec.title || 'N/A'}</h3>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Deleted by <strong>{rec.deletedByName || 'Unknown'}</strong> ({rec.deletedByRole || '—'}) on{' '}
                    <span className="font-mono">
                      {rec.deletedAt ? new Date(rec.deletedAt).toLocaleString('en-IN') : '—'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDeletedRecord(null)}
                  className="p-1.5 rounded-lg hover:bg-white text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
                {isDeal ? (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Client</div>
                        <div className="font-bold text-slate-900 mt-1">{snap.client?.companyName || '—'}</div>
                        <div className="text-slate-600">{snap.client?.clientName || '—'}</div>
                        <div className="text-slate-500 font-mono">{snap.client?.phone || '—'}</div>
                        <div className="text-slate-500">{snap.client?.email || '—'}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Team & Stage</div>
                        <div className="mt-1">Stage: <strong>{STAGE_LABELS[snap.stage]?.label || snap.stage || '—'}</strong></div>
                        <div>BDM: <strong>{snap.bdm?.fullName || '—'}</strong></div>
                        {snap.coBdms?.length > 0 && (
                          <div>Co-BDMs: <strong>{snap.coBdms.map((b) => b.fullName).join(', ')}</strong></div>
                        )}
                        <div>Account: <strong>{snap.receivingAccount || '—'}</strong></div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Financials</div>
                        <div className="mt-1 font-mono">Total: <strong>₹{Number(snap.totalAmount || 0).toLocaleString('en-IN')}</strong></div>
                        <div className="font-mono text-emerald-700">Received: <strong>₹{Number(snap.amountReceived || 0).toLocaleString('en-IN')}</strong></div>
                        <div className="font-mono text-amber-700">Pending: <strong>₹{Number(snap.pendingAmount || 0).toLocaleString('en-IN')}</strong></div>
                      </div>
                    </div>

                    {Array.isArray(snap.services) && snap.services.length > 0 && (
                      <div>
                        <h4 className="font-bold text-slate-800 uppercase text-[11px] mb-2">Services ({snap.services.length})</h4>
                        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                          {snap.services.map((s) => (
                            <div key={s.id} className="px-3 py-2 flex items-center justify-between gap-2">
                              <div>
                                <div className="font-semibold text-slate-900">{s.serviceName}</div>
                                <div className="text-[11px] text-slate-500">
                                  Status: {s.status} • Assigned: {s.assignedOpsUser?.fullName || 'Unassigned'}
                                </div>
                              </div>
                              <div className="font-mono font-bold text-slate-800">₹{Number(s.serviceFee || 0).toLocaleString('en-IN')}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {Array.isArray(snap.payments) && snap.payments.length > 0 && (
                      <div>
                        <h4 className="font-bold text-slate-800 uppercase text-[11px] mb-2">Payments ({snap.payments.length})</h4>
                        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                          {snap.payments.map((p) => (
                            <div key={p.id} className="px-3 py-2 flex items-center justify-between gap-2">
                              <div>
                                <div className="font-semibold text-slate-900">
                                  Tranche #{p.trancheNumber} • {p.paymentMode} ({p.status})
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {p.accountName || '—'}{p.transactionReference ? ` • Ref: ${p.transactionReference}` : ''}
                                </div>
                              </div>
                              <div className="font-mono font-bold text-emerald-700">₹{Number(p.amount || 0).toLocaleString('en-IN')}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {Array.isArray(snap.documents) && snap.documents.length > 0 && (
                      <div>
                        <h4 className="font-bold text-slate-800 uppercase text-[11px] mb-2">Documents ({snap.documents.length})</h4>
                        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                          {snap.documents.map((doc) => (
                            <div key={doc.id} className="px-3 py-2 flex items-center justify-between gap-2">
                              <div>
                                <div className="font-semibold text-slate-900">{doc.title}</div>
                                <div className="text-[11px] text-slate-500">{doc.documentType} • {doc.fileName}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (() => {
                  const isIsoDateStr = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z)?$/.test(v.trim());
                  const fmtDateOrDateTime = (v) => {
                    if (!v) return '—';
                    const s = String(v).trim();
                    const d = new Date(s);
                    if (Number.isNaN(d.getTime())) return s;
                    if (/^\d{4}-\d{2}-\d{2}$/.test(s) || s.endsWith('T00:00:00.000Z') || s.endsWith('T00:00:00Z')) {
                      return d.toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        timeZone: 'Asia/Kolkata',
                      });
                    }
                    return d.toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                      timeZone: 'Asia/Kolkata',
                    });
                  };
                  const formatFieldLabel = (k) =>
                    k
                      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
                      .replace(/_/g, ' ')
                      .replace(/\bId\b/g, 'ID')
                      .trim();

                  const entries = Object.entries(snap).filter(([, val]) => val !== null && val !== undefined && val !== '');
                  const followUpsEntry = entries.find(([key]) => key.toLowerCase() === 'followups');
                  const otherEntries = entries.filter(([key]) => key.toLowerCase() !== 'followups');
                  const followUpsList = Array.isArray(followUpsEntry?.[1]) ? followUpsEntry[1] : [];

                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {otherEntries.map(([key, val]) => (
                          <div key={key} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                            <div className="text-[10px] font-bold uppercase text-slate-500">{formatFieldLabel(key)}</div>
                            <div className="text-slate-900 mt-0.5 break-words font-medium">
                              {isIsoDateStr(val)
                                ? fmtDateOrDateTime(val)
                                : typeof val === 'object'
                                ? JSON.stringify(val, null, 2)
                                : String(val)}
                            </div>
                          </div>
                        ))}
                      </div>

                      {followUpsList.length > 0 && (
                        <div>
                          <h4 className="font-bold text-slate-800 uppercase text-[11px] mb-2">
                            Follow-Ups ({followUpsList.length})
                          </h4>
                          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
                            {followUpsList.map((fu, idx) => (
                              <div key={fu.id || idx} className="p-3 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-slate-900">
                                      {fu.date ? fmtDateOrDateTime(fu.date) : '—'}
                                    </span>
                                    {fu.status && (
                                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                        String(fu.status).toUpperCase() === 'HOT'
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : String(fu.status).toUpperCase() === 'WARM'
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : String(fu.status).toUpperCase() === 'LOST'
                                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                                          : 'bg-slate-100 text-slate-700 border-slate-200'
                                      }`}>
                                        {fu.status}
                                      </span>
                                    )}
                                    {fu.expectedDateOfCloser && (
                                      <span className="text-[11px] text-slate-600">
                                        EDC: <strong>{fmtDateOrDateTime(fu.expectedDateOfCloser)}</strong>
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {fu.addedByName ? `By ${fu.addedByName}` : ''}
                                    {fu.addedAt ? ` • ${fmtDateOrDateTime(fu.addedAt)}` : ''}
                                  </div>
                                </div>
                                {fu.remarks && (
                                  <div className="text-slate-700 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                                    {fu.remarks}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* -------------------- ADD / EDIT EMPLOYEE MODAL -------------------- */}
      {memberModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-lg w-full shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-100">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingMember ? 'Edit Employee Details' : 'Add New Team Member'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {editingMember
                      ? `Updating records for ${editingMember.fullName}`
                      : 'Create new BDM credentials & configure reporting'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMemberModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {memberError && (
              <div className="p-3 mb-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {memberError}
              </div>
            )}

            <form onSubmit={handleSaveMember} className="space-y-4 text-xs">
              {/* Full Name & CRM Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={memberFormData.fullName}
                    onChange={(e) => setMemberFormData({ ...memberFormData, fullName: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:border-indigo-600 font-medium"
                  />
                </div>
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">CRM Email *</label>
                  <input
                    type="email"
                    required
                    value={memberFormData.email}
                    onChange={(e) => setMemberFormData({ ...memberFormData, email: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:border-indigo-600 font-medium"
                  />
                </div>
              </div>

              {/* Work Email */}
              <div>
                <label className="text-slate-700 font-semibold block mb-1">Work Email</label>
                <input
                  type="email"
                  value={memberFormData.workEmail}
                  onChange={(e) => setMemberFormData({ ...memberFormData, workEmail: e.target.value })}
                  placeholder="name@corporate-mart.com"
                  className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:border-indigo-600 font-medium"
                />
              </div>

              {/* Mobile Phone & Monthly Sales Target */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Mobile Phone</label>
                  <CountryCodePhoneInput
                    value={memberFormData.phone}
                    onChange={(val) => setMemberFormData({ ...memberFormData, phone: val })}
                    placeholder="98765 43210"
                    className="w-full bg-white border border-slate-300 rounded-lg text-slate-900 focus-within:border-indigo-600 h-[42px] font-medium shadow-2xs"
                  />
                </div>
                {editingMember?.role !== 'OPERATIONS' && (
                  <div>
                    <label className="text-slate-700 font-semibold block mb-1">Monthly Sales Target (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={memberFormData.salesTarget}
                      onChange={(e) => setMemberFormData({ ...memberFormData, salesTarget: e.target.value })}
                      onWheel={(e) => e.target.blur()}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:border-indigo-600 font-semibold"
                    />
                  </div>
                )}
              </div>

              {/* Branch & Fixed Salary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-700 font-semibold block mb-1">Company Branch</label>
                  <select
                    value={memberFormData.branch || 'Ahmedabad'}
                    onChange={(e) => setMemberFormData({ ...memberFormData, branch: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:border-indigo-600 font-medium"
                  >
                    <option value="Ahmedabad">Ahmedabad</option>
                    <option value="Chennai">Chennai</option>
                  </select>
                </div>
                {editingMember?.role !== 'OPERATIONS' && (
                  <div>
                    <label className="text-slate-700 font-semibold block mb-1">
                      Fixed Salary (₹) <span className="text-[10px] text-slate-400 font-normal">(or Target ÷ 4)</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      placeholder="Auto (Target ÷ 4)"
                      value={memberFormData.salary}
                      onChange={(e) => setMemberFormData({ ...memberFormData, salary: e.target.value })}
                      onWheel={(e) => e.target.blur()}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:border-indigo-600 font-semibold"
                    />
                  </div>
                )}
              </div>

              {/* Password */}
              <div>
                <label className="text-slate-700 font-semibold block mb-1">
                  Password {editingMember ? '(Leave blank to keep current)' : '*'}
                </label>
                <div className="relative">
                  <input
                    type={showMemberPassword ? 'text' : 'password'}
                    required={!editingMember}
                    value={memberFormData.password}
                    onChange={(e) => setMemberFormData({ ...memberFormData, password: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2.5 pr-16 text-slate-900 focus:outline-none focus:border-indigo-600 font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMemberPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-indigo-600 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showMemberPassword ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {editingMember?.role !== 'OPERATIONS' && (
                <>
                  {/* Role Option: Member vs Leader */}
                  <div>
                <label className="text-slate-700 font-semibold block mb-1.5">
                  Hierarchy Position
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setMemberFormData({ ...memberFormData, isLeader: false })}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                      !memberFormData.isLeader
                        ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 text-slate-500" />
                    <span>Member (Default)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemberFormData({ ...memberFormData, isLeader: true })}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                      memberFormData.isLeader
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Crown className="w-3.5 h-3.5 text-amber-300" />
                    <span>Team Leader</span>
                  </button>
                </div>
              </div>

              {/* DYNAMIC HIERARCHY SECTION */}
              {!memberFormData.isLeader ? (
                /* IF MEMBER: Show Reporting Leader & can edit */
                <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-indigo-600" />
                    Reporting Team Leader:
                  </label>
                  <select
                    value={memberFormData.leaderName}
                    onChange={(e) => setMemberFormData({ ...memberFormData, leaderName: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-indigo-600"
                  >
                    {activeLeaders.map((ldr) => (
                      <option key={ldr} value={ldr}>
                        {ldr === 'Management' ? 'Management (Direct / No Team Leader)' : `${ldr} (Team Leader)`}
                      </option>
                    ))}
                    {!activeLeaders.includes('Management') && (
                      <option value="Management">Management (Direct / No Team Leader)</option>
                    )}
                  </select>
                  <p className="text-[11px] text-slate-500">
                    This member's leads, meetings, and conversion metrics will be supervised by the selected leader.
                  </p>
                </div>
              ) : (
                /* IF LEADER: Show Assigned Members & can edit */
                <div className="p-3.5 bg-indigo-50/60 rounded-xl border border-indigo-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-indigo-600" />
                      Assigned Team Members:
                    </label>
                    <span className="text-[11px] font-bold text-indigo-700 bg-white px-2 py-0.5 rounded-md border border-indigo-200">
                      {memberFormData.memberIds.length} Selected
                    </span>
                  </div>
                  <p className="text-[11px] text-indigo-800">
                    Select team members who report to this leader. Members belonging to other leaders cannot be selected:
                  </p>
                  <div className="max-h-48 overflow-y-auto space-y-1 bg-white p-2.5 rounded-lg border border-indigo-100">
                    {assignableMembers.length === 0 ? (
                      <p className="text-xs text-slate-400 py-3 text-center">No unassigned BDM members available to add.</p>
                    ) : (
                      assignableMembers.map((m) => {
                        const isChecked = memberFormData.memberIds.includes(m.id);
                        return (
                          <label
                            key={m.id}
                            className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition text-xs ${
                              isChecked
                                ? 'bg-indigo-50 border border-indigo-200 text-indigo-950 font-semibold'
                                : 'hover:bg-slate-50 text-slate-700 border border-transparent'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleMemberSelection(m.id)}
                                className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5 cursor-pointer"
                              />
                              <div>
                                <span className="block leading-tight">{m.fullName}</span>
                                <span className="text-[10px] text-slate-400 block font-normal">{m.email}</span>
                              </div>
                            </div>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-normal ${
                              isChecked ? 'text-indigo-700 bg-indigo-100 font-semibold' : 'text-slate-500 bg-slate-100'
                            }`}>
                              {isChecked ? 'In This Team' : 'Unassigned'}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
                </>
              )}

              {/* Form Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setMemberModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={memberSaving}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold transition shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                >
                  {memberSaving ? (
                    <span>Saving...</span>
                  ) : (
                    <span>{editingMember ? 'Update Employee' : 'Add Employee'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* -------------------- DELETE CONFIRMATION MODAL -------------------- */}
      {deletingMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-sm w-full shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mb-4 mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 text-center mb-1">Remove Employee?</h3>
            <p className="text-xs text-slate-500 text-center mb-6">
              Are you sure you want to remove <strong className="text-slate-800">{deletingMember.fullName}</strong>?
              {deletingMember.leaderName === deletingMember.fullName && (
                <span className="block mt-1 text-amber-600 font-medium">
                  Team members under this leader will be safely reassigned to Management.
                </span>
              )}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeletingMember(null)}
                className="flex-1 py-2 px-3 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingLoading}
                onClick={handleDeleteMember}
                className="flex-1 py-2 px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold transition disabled:opacity-50"
              >
                {deletingLoading ? 'Removing...' : 'Yes, Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {passwordModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Change Password</h3>
                  <p className="text-[11px] text-slate-500">
                    {passwordModalUser.fullName} ({passwordModalUser.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalUser(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewPassword} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Current Password</label>
                {passwordInfoLoading ? (
                  <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                    Checking current password...
                  </div>
                ) : passwordInfo.isEncrypted ? (
                  <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-center justify-between">
                    <span className="font-mono">••••••••••••</span>
                    <span className="text-[10px] font-semibold bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                      Encrypted (bcrypt)
                    </span>
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type={showCurrentPwd ? 'text' : 'password'}
                      readOnly
                      value={passwordInfo.currentPassword || ''}
                      className="w-full px-3 py-2 pr-9 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPwd((p) => !p)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      title={showCurrentPwd ? 'Hide password' : 'Show password'}
                    >
                      {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
                <div className="relative">
                  <input
                    type={showNewPwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder="Enter new password (min 6 characters)"
                    className="w-full px-3 py-2 pr-9 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title={showNewPwd ? 'Hide password' : 'Show password'}
                  >
                    {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingPassword}
                  onClick={() => setPasswordModalUser(null)}
                  className="flex-1 py-2 px-3 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPassword || !newPasswordInput || newPasswordInput.trim().length < 6}
                  className="flex-1 py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
                >
                  {savingPassword ? 'Saving...' : 'Save New Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
