import React, { useState, useEffect, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import DashboardStats from './components/DashboardStats';
import DealsTable from './components/DealsTable';
import PortalLoader from './components/PortalLoader';
import MeetingTodayPopup from './components/MeetingTodayPopup';
import LeadAlertPopup from './components/LeadAlertPopup';
import UserProfileModal from './components/UserProfileModal';

const lazyWithRetry = (importer) =>
  lazy(() =>
    importer().catch((err) => {
      const msg = String(err?.message || err || '');
      const isChunkError =
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        msg.includes('Loading chunk') ||
        msg.includes('ChunkLoadError');
      if (isChunkError && typeof window !== 'undefined') {
        try {
          const last = Number(sessionStorage.getItem('cm_chunk_reload_at') || 0);
          if (Date.now() - last >= 15000) {
            sessionStorage.setItem('cm_chunk_reload_at', String(Date.now()));
            window.location.reload();
            return new Promise(() => {});
          }
        } catch {
          // ignore storage errors and rethrow
        }
      }
      throw err;
    })
  );

const NewDealWizardModal = lazyWithRetry(() => import('./components/NewDealWizardModal'));
const DealDetailModal = lazyWithRetry(() => import('./components/DealDetailModal'));
const CollectBalanceModal = lazyWithRetry(() => import('./components/CollectBalanceModal'));
const AccountsWorkbench = lazyWithRetry(() => import('./components/AccountsWorkbench'));
const LegalWorkbench = lazyWithRetry(() => import('./components/LegalWorkbench'));
const OperationsWorkbench = lazyWithRetry(() => import('./components/OperationsWorkbench'));
const RmWorkbench = lazyWithRetry(() => import('./components/RmWorkbench'));
const AdminDashboard = lazyWithRetry(() => import('./components/AdminDashboard'));
const LeadManagementWorkbench = lazyWithRetry(() => import('./components/LeadManagementWorkbench'));
const SectorDashboard = lazyWithRetry(() => import('./components/SectorDashboard'));
import { filterTodayMeetings } from './lib/meetingUtils';
import api from './lib/api';
import { toast } from './context/ToastContext';
import { exportDealsToCsv } from './lib/exportCsv';
import { useRolePushNotifications } from './hooks/useRolePushNotifications';
import {
  Plus,
  UserPlus,
  Search,
  Layers,
  CreditCard,
  Scale,
  Cog,
  Send,
  Lock,
  Building2,
  Briefcase,
  ShieldCheck,
  Eye,
  EyeOff,
  Download,
  Calendar,
  X,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  TrendingUp,
  ClipboardList,
  Users,
  LogOut,
  User,
  Trash2,
  LifeBuoy,
  Clock,
} from 'lucide-react';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [stats, setStats] = useState(null);
  const [deals, setDeals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDealId, setSelectedDealId] = useState(null);
  const [isNewDealOpen, setIsNewDealOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [balanceModalDeal, setBalanceModalDeal] = useState(null);
  const [newDealInitialData, setNewDealInitialData] = useState(null);
  const [dealToEdit, setDealToEdit] = useState(null);

  // Today's Meetings State & Notification Alerts
  const [todayMeetings, setTodayMeetings] = useState([]);
  const [showMeetingPopup, setShowMeetingPopup] = useState(false);
  const [highlightLeadId, setHighlightLeadId] = useState(null);

  // Filters for Pipeline tab
  const [activeFilterId, setActiveFilterId] = useState('ALL');
  const [activeStageKey, setActiveStageKey] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [dealFilterYear, setDealFilterYear] = useState(() => String(new Date().getFullYear()));
  const [dealFilterMonth, setDealFilterMonth] = useState(() => String(new Date().getMonth() + 1).padStart(2, '0'));
  const [dealFilterDate, setDealFilterDate] = useState('');
  const [showMonthYearPicker, setShowMonthYearPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Math.max(2026, new Date().getFullYear()));
  const [dealsPage, setDealsPage] = useState(1);
  const [bdmDealsPage, setBdmDealsPage] = useState(1);
  const [dealsLimit, setDealsLimit] = useState(10);
  const [dealsPagination, setDealsPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [previousCrmTab, setPreviousCrmTab] = useState('pipeline');
  const [isLeadAlertShowing, setIsLeadAlertShowing] = useState(false);
  const [openTicketsCount, setOpenTicketsCount] = useState(0);
  const [unseenTicketsPopup, setUnseenTicketsPopup] = useState([]);
  const currentMode = activeTab === 'lms' ? 'LMS' : 'CRM';
  const pushNotificationState = useRolePushNotifications(currentUser);

  // Admin: poll /api/tickets for badge count & new-ticket popup
  useEffect(() => {
    if (currentUser?.role !== 'ADMIN') {
      setOpenTicketsCount(0);
      setUnseenTicketsPopup([]);
      return;
    }

    const fetchAdminTickets = async () => {
      try {
        const res = await api.get('/tickets');
        const list = res.data?.tickets || [];
        const openList = list.filter((t) => t.status === 'OPEN');
        setOpenTicketsCount(openList.length);

        let seenIds = [];
        try {
          const raw = localStorage.getItem('cm_admin_seen_ticket_ids');
          seenIds = raw ? JSON.parse(raw) : [];
          if (!Array.isArray(seenIds)) seenIds = [];
        } catch {
          seenIds = [];
        }
        const unseen = openList.filter((t) => !seenIds.includes(t.id));
        setUnseenTicketsPopup(unseen);
      } catch {
        // silent
      }
    };

    fetchAdminTickets();
    const timer = setInterval(fetchAdminTickets, 30000);
    window.addEventListener('app_refresh_all', fetchAdminTickets);
    return () => {
      clearInterval(timer);
      window.removeEventListener('app_refresh_all', fetchAdminTickets);
    };
  }, [currentUser?.id, currentUser?.role]);

  const handleDismissTicketsPopup = () => {
    try {
      const raw = localStorage.getItem('cm_admin_seen_ticket_ids');
      const existing = raw ? JSON.parse(raw) : [];
      const merged = Array.from(
        new Set([...(Array.isArray(existing) ? existing : []), ...unseenTicketsPopup.map((t) => t.id)])
      );
      localStorage.setItem('cm_admin_seen_ticket_ids', JSON.stringify(merged));
    } catch {
      // ignore
    }
    setUnseenTicketsPopup([]);
  };

  // 350ms Debounce search input to prevent query hammering
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  const handleSwitchMode = (targetMode) => {
    if (targetMode === 'LMS') {
      if (activeTab !== 'lms') {
        setPreviousCrmTab(activeTab);
      }
      setActiveTab('lms');
    } else {
      const fallback = currentUser?.role === 'ADMIN' ? 'deals' : 'pipeline';
      setActiveTab(previousCrmTab && previousCrmTab !== 'lms' ? previousCrmTab : fallback);
    }
  };


  // Login form state (if logged out)
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState(null);
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    const savedUser = localStorage.getItem('cm_crm_user');
    const token = localStorage.getItem('cm_crm_token');

    if (savedUser && token) {
      try {
        const parsed = JSON.parse(savedUser);
        if (parsed && parsed.role) {
          setCurrentUser(parsed);
          setDefaultTabForRole(parsed.role);
          // Refresh user profile from server to keep latest stored leaderName & targets
          api.get('/auth/me').then((res) => {
            if (res.data?.user) {
              setCurrentUser(res.data.user);
              localStorage.setItem('cm_crm_user', JSON.stringify(res.data.user));
            }
          }).catch(() => {});
        } else {
          throw new Error('Invalid user payload');
        }
      } catch {
        localStorage.removeItem('cm_crm_user');
        localStorage.removeItem('cm_crm_token');
        setCurrentUser(null);
      }
    }
  }, []);

  const setDefaultTabForRole = (role) => {
    setActiveTab('dashboard');
  };

  const handleDirectLogin = async (email, password) => {
    try {
      setLoginLoading(true);
      setLoginError(null);
      const res = await api.post('/auth/login', { email, password });
      localStorage.setItem('cm_crm_token', res.data.token);
      localStorage.setItem('cm_crm_user', JSON.stringify(res.data.user));
      setCurrentUser(res.data.user);
      setDefaultTabForRole(res.data.user.role);
    } catch (err) {
      setLoginError(err.response?.data?.error || 'Login failed.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleUserChange = (user) => {
    setCurrentUser(user);
    if (user) {
      setDefaultTabForRole(user.role);
      fetchData();
    } else {
      setStats(null);
      setDeals([]);
    }
  };

  const fetchData = async (page = dealsPage, limit = dealsLimit) => {
    if (!currentUser) return;
    try {
      setLoading(true);

      const isBdmUser = currentUser.role === 'BDM';
      const params = {
        page,
        limit: isBdmUser ? 'all' : limit,
      };
      if (!isBdmUser && activeStageKey) {
        params.stage = activeStageKey;
      }
      if (!isBdmUser && debouncedSearchQuery.trim()) {
        params.search = debouncedSearchQuery.trim();
      }

      const [statsRes, dealsRes] = await Promise.all([
        api.get('/dashboard/stats'),
        api.get('/deals', { params }),
      ]);

      setStats(statsRes.data);
      setDeals(dealsRes.data.deals || []);
      if (dealsRes.data.pagination) {
        setDealsPagination(dealsRes.data.pagination);
      } else {
        setDealsPagination({
          page,
          limit,
          total: dealsRes.data.deals?.length || 0,
          totalPages: 1,
        });
      }
    } catch (err) {
      console.error('Fetch data error:', err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch today's meetings for BDM users (leaders & members only - removed for admin)
  const fetchTodayMeetings = async () => {
    if (!currentUser || currentUser.role !== 'BDM') {
      setTodayMeetings([]);
      setShowMeetingPopup(false);
      return;
    }
    try {
      const res = await api.get('/leads', { params: { todayMeetings: 'true', limit: 100 } });
      const leads = res.data?.leads || [];
      const meetingsToday = filterTodayMeetings(leads);
      setTodayMeetings(meetingsToday);

      // Trigger popup upon login or page refresh if meetings exist today
      if (meetingsToday.length > 0) {
        setShowMeetingPopup(true);
      }
    } catch (err) {
      console.warn('[LMS] Could not fetch today meetings:', err.message);
    }
  };

  // Global app refresh handler - broadcasts refresh to all workbenches & modals
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);

  const handleRefreshAll = async () => {
    try {
      setIsRefreshingAll(true);
      await Promise.allSettled([
        fetchData(),
        fetchTodayMeetings(),
      ]);
      // Broadcast to all mounted workbenches, dashboards, and modals
      window.dispatchEvent(new CustomEvent('app_refresh_all'));
      window.dispatchEvent(new Event('lms_leads_changed'));
      toast.success('All workspace and dashboard data refreshed!', 'System Refreshed');
    } catch (err) {
      console.error('Refresh all error:', err);
    } finally {
      setTimeout(() => setIsRefreshingAll(false), 500);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchData(dealsPage, dealsLimit);
      fetchTodayMeetings();
    }
//added comment 4
    const handleLeadsChanged = () => {
      fetchTodayMeetings();
    };

    window.addEventListener('lms_leads_changed', handleLeadsChanged);
    return () => {
      window.removeEventListener('lms_leads_changed', handleLeadsChanged);
    };
  }, [currentUser?.id, currentUser?.role]);

  // Global desktop hard refresh shortcut handler
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const isModifier = isMac ? e.metaKey : e.ctrlKey;
      const isKeyR = e.key === 'r' || e.key === 'R' || e.code === 'KeyR';
      const isKeyF5 = e.key === 'F5' || e.code === 'F5';

      // Hard reload shortcuts: Ctrl+Shift+R, Cmd+Shift+R, Ctrl+F5, Shift+F5
      if ((isModifier && e.shiftKey && isKeyR) || (isModifier && isKeyF5) || (e.shiftKey && isKeyF5)) {
        e.preventDefault();
        if ('caches' in window) {
          caches.keys().then((names) => {
            names.forEach((name) => caches.delete(name));
          });
        }
        if (window.desktopAPI?.hardReload) {
          toast.info('Initiating hard reload: clearing cache and refreshing...', 'Desktop App');
          window.desktopAPI.hardReload();
        } else {
          // Bypasses browser cache on older desktop wrappers & browsers
          window.location.href = window.location.pathname + '?_t=' + Date.now();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Re-fetch deals when stage filter or debounced search changes
  useEffect(() => {
    setBdmDealsPage(1);
    if (currentUser) {
      setDealsPage(1);
      fetchData(1, dealsLimit);
    }
  }, [activeStageKey, debouncedSearchQuery]);

  const handleNavigateToLms = (lead) => {
    setActiveTab('lms');
    if (lead?.id) {
      setHighlightLeadId(lead.id);
    }
  };

  const handleFilterSelect = (filterId, stageKey) => {
    setActiveFilterId(filterId);
    setActiveStageKey(stageKey || null);
    setDealsPage(1);
  };

  const isBdmRole = currentUser?.role === 'BDM';
  const bdmPersonalDeals = isBdmRole
    ? deals.filter(
        (d) =>
          d.bdmId === currentUser.id ||
          d.coBdms?.some((b) => b.id === currentUser.id) ||
          d.payments?.some((p) => p.coBdmId === currentUser.id)
      )
    : deals;

  const matchesDateFilterValue = (rawDate) => {
    if (!dealFilterDate && !dealFilterYear && !dealFilterMonth) return true;
    if (!rawDate) return false;
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return false;
    const key = parsed.toLocaleDateString('en-CA');
    if (dealFilterDate) return key === dealFilterDate;
    if (dealFilterYear && key.slice(0, 4) !== dealFilterYear) return false;
    if (dealFilterMonth && key.slice(5, 7) !== dealFilterMonth) return false;
    return true;
  };

  const dateFilteredBdmDeals = isBdmRole
    ? bdmPersonalDeals.filter((d) => {
        if (dealFilterDate || dealFilterYear || dealFilterMonth) {
          const verifiedPayments = Array.isArray(d.payments)
            ? d.payments.filter((p) => p.status === 'VERIFIED' && p.trancheNumber !== 0)
            : [];
          if (verifiedPayments.length > 0) {
            return verifiedPayments.some((p) => matchesDateFilterValue(p.paymentDate));
          }
          return matchesDateFilterValue(d.createdAt);
        }
        return true;
      })
    : deals;

  // ---------------------------------------------------------------------------
  // STRICT ROLE-BASED ACCESS CONTROL (RBAC) FOR TABS
  // ---------------------------------------------------------------------------
  const getVisibleTabs = () => {
    if (!currentUser) return [];

    const role = currentUser.role;

        if (role === 'ADMIN') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'lms', label: 'Lead Management (LMS)', icon: UserPlus },
        { id: 'overdue_pool', label: 'Overdue Pool', icon: Clock },
        { id: 'deals', label: 'Deals Monitor', icon: Briefcase, badge: stats?.counts?.totalDeals },
        { id: 'bdm', label: 'BDM Team', icon: TrendingUp },
        { id: 'accounts', label: 'Accounts Desk', icon: CreditCard, badge: stats?.counts?.pendingAccounts },
        { id: 'legal', label: 'Legal Scrutiny', icon: Scale, badge: stats?.counts?.pendingLegal },
        { id: 'operations', label: 'Operations Desk', icon: Cog, badge: stats?.counts?.inOperations },
        { id: 'ops_manager', label: 'Operations Manager', icon: ClipboardList },
        { id: 'rm', label: 'RM & Renewals', icon: Send, badge: stats?.counts?.pendingRmHandover },
        { id: 'clients', label: 'Client Directory', icon: Building2 },
        { id: 'tickets', label: 'Tickets', icon: LifeBuoy, badge: openTicketsCount > 0 ? openTicketsCount : undefined },
        { id: 'deleted', label: 'Deleted Records', icon: Trash2 },
      ];
    }

    const isDualOpsBdm = Boolean(
      role === 'BDM' &&
      ((currentUser?.email || '').toLowerCase().trim() === 'm.mahalakshmi@corporatemart.com' ||
        (currentUser?.fullName || '').toLowerCase().trim() === 'm mahalakshmi')
    );

    if (role === 'BDM') {
      const tabs = [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'lms', label: 'LMS', icon: UserPlus },
        { id: 'pipeline', label: 'CRM', icon: Layers, badge: dateFilteredBdmDeals.length },
      ];
      if (isDualOpsBdm) {
        tabs.push({ id: 'operations', label: 'Operations', icon: Cog, badge: stats?.counts?.myOpsTasks ?? 0 });
      }
      return tabs;
    }

    if (role === 'ACCOUNTS') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'accounts-pending', label: 'Pending', icon: CreditCard, badge: stats?.counts?.pendingAccounts },
        { id: 'accounts-forwarded', label: 'Forwarded', icon: Send },
        { id: 'operations', label: 'Operations', icon: Cog, badge: stats?.counts?.myOpsTasks ?? 0 },
      ];
    }

    if (role === 'LEGAL') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'legal', label: 'Workbench', icon: Scale, badge: stats?.counts?.pendingLegal },
      ];
    }

    if (role === 'OPERATIONS') {
      const isOpsManager =
        currentUser?.email === 'ops@corporatemart.com' ||
        (currentUser?.fullName || '').toLowerCase().includes('manager');
      if (isOpsManager) {
        return [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'operations-allocation', label: 'Service Allocation Hub', icon: Briefcase, badge: stats?.counts?.inOperations },
          { id: 'operations-team', label: 'Team & Expertise Capacity', icon: Users },
          { id: 'operations-dossier', label: 'Deal Dossier & Dispatch', icon: ShieldCheck, badge: stats?.counts?.myOpsTasks ?? 0 },
        ];
      }
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'operations-my_tasks', label: 'My Assigned Tasks & Deal Dossier', icon: Briefcase, badge: stats?.counts?.myOpsTasks ?? 0 },
        { id: 'operations-pool', label: 'General Task Pool', icon: Layers },
      ];
    }

    if (role === 'RM') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'rm', label: 'RM Handover & Renewals', icon: Send, badge: stats?.counts?.pendingRmHandover },
      ];
    }

    return [{ id: 'pipeline', label: 'Pipeline', icon: Layers }];
  };

  const visibleTabs = getVisibleTabs();
  const canCreateDeals = currentUser?.role === 'BDM';

  // LOGIN SCREEN (if user logged out)
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full shadow-lg">
          <div className="flex items-center space-x-2.5 mb-6">
            <div className="p-2 rounded-xl bg-slate-900 text-white">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">CorporateMart CRM</h2>
              <p className="text-xs text-slate-500">Sign in to your departmental portal</p>
            </div>
          </div>

          {loginError && (
            <div className="p-3 mb-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {loginError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDirectLogin(loginForm.email, loginForm.password);
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="text-slate-600 font-medium block mb-1">Corporate Email</label>
              <input
                type="email"
                value={loginForm.email}
                onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                placeholder="name@corporatemart.com"
                className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-800"
                required
              />
            </div>

            <div>
              <label className="text-slate-600 font-medium block mb-1">Password</label>
              <div className="relative">
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  placeholder="Enter password"
                  className="w-full bg-white border border-slate-300 rounded-lg p-2.5 pr-16 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-800"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                >
                  {showLoginPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showLoginPassword ? 'Hide' : 'Show'}</span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold transition disabled:opacity-50"
            >
              {loginLoading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* Top Navbar with Notification Bell & Indicator Dot */}
      <Navbar
        currentUser={currentUser}
        onUserChange={handleUserChange}
        onRefresh={handleRefreshAll}
        isRefreshing={isRefreshingAll}
        todayMeetings={todayMeetings}
        onNavigateToLms={handleNavigateToLms}
        pushNotificationState={pushNotificationState}
      />

      {/* LEAD REVOCATION & ASSIGNMENT POP-UP ALERT (FOR BOTH BDMs) */}
      {currentUser?.role === 'BDM' && (
        <LeadAlertPopup
          currentUser={currentUser}
          onNavigateToLms={handleNavigateToLms}
          onAlertActiveChange={setIsLeadAlertShowing}
        />
      )}

      {/* TODAY'S MEETING ALERT POPUP (3-4 SECONDS ON LOGIN / REFRESH - ONLY WHEN NO URGENT LEAD REVOCATION POPUP IS ACTIVE) */}
      {currentUser?.role === 'BDM' && !isLeadAlertShowing && showMeetingPopup && todayMeetings.length > 0 && (
        <MeetingTodayPopup
          meetings={todayMeetings}
          onClose={() => setShowMeetingPopup(false)}
          onNavigateToLms={handleNavigateToLms}
          durationMs={4000}
        />
      )}

      {/* ADMIN NEW SUPPORT TICKET POPUP */}
      {currentUser?.role === 'ADMIN' && unseenTicketsPopup.length > 0 && (
        <div className="fixed bottom-5 right-5 z-50 w-96 max-w-[calc(100vw-2rem)] bg-white border border-indigo-300 rounded-2xl shadow-2xl overflow-hidden">
          <div className="px-4 py-2.5 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
              <LifeBuoy className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>New Support Ticket ({unseenTicketsPopup.length})</span>
            </div>
            <button
              type="button"
              onClick={handleDismissTicketsPopup}
              className="text-indigo-500 hover:text-indigo-800 text-xs font-bold px-1 cursor-pointer"
              title="Dismiss"
            >
              ✕
            </button>
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 p-3 space-y-2 text-xs">
            {unseenTicketsPopup.slice(0, 4).map((t) => (
              <div key={t.id} className="pt-2 first:pt-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-900">{t.ticketCode}</span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {t.module}
                  </span>
                </div>
                <div className="font-bold text-slate-900 truncate">{t.subject}</div>
                <div className="text-[11px] text-slate-500">
                  From: <strong className="text-slate-700">{t.userName}</strong> ({t.userRole})
                </div>
              </div>
            ))}
          </div>
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleDismissTicketsPopup}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('tickets');
                handleDismissTicketsPopup();
              }}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Open Tickets
            </button>
          </div>
        </div>
      )}

      {/* Left Sidebar + Right Main Workspace Shell (800px–1300px+ Desktop Responsive) */}
      <div className="flex-1 flex min-w-0">
        {/* LEFT SIDEBAR */}
        <aside
          className={`${
            sidebarCollapsed ? 'w-16' : 'w-56 xl:w-60'
          } shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between sticky top-16 h-[calc(100vh-4rem)] transition-all duration-200`}
        >
          <div className="p-2.5 space-y-1.5 flex-1 overflow-y-auto">
            <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between px-2'} pb-2 mb-1 border-b border-slate-100`}>
              {!sidebarCollapsed && (
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  {currentUser?.role} Navigation
                </span>
              )}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
              >
                {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
              </button>
            </div>

            <nav className="space-y-1">
              {visibleTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    title={sidebarCollapsed ? tab.label : undefined}
                    className={`w-full flex items-center ${
                      sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
                    } rounded-xl text-xs transition-all cursor-pointer ${
                      isActive
                        ? 'bg-slate-900 text-white shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{tab.label}</span>}
                    </span>
                    {!sidebarCollapsed && tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold shrink-0 ${
                          isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {canCreateDeals && (
              <div className="pt-3 mt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsNewDealOpen(true)}
                  title={sidebarCollapsed ? 'New Deal Entry (BDM Stage 01-03)' : undefined}
                  className={`w-full ${
                    sidebarCollapsed ? 'h-10 px-0 justify-center' : 'h-10 px-3 justify-center gap-2'
                  } bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center shadow-xs transition-all cursor-pointer`}
                >
                  <Plus className="w-4 h-4 shrink-0" strokeWidth={3} />
                  {!sidebarCollapsed && <span className="truncate">New Deal Entry</span>}
                </button>
              </div>
            )}
          </div>

          {/* Sidebar Bottom: User Profile & Logout (All Portals) */}
          {currentUser && (
            <div className="p-2.5 border-t border-slate-200 bg-slate-50/70 space-y-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsProfileOpen(true)}
                title={sidebarCollapsed ? `${currentUser.fullName} — View Profile` : 'Click to view Profile & Change Password'}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center p-1.5' : 'gap-2.5 px-2.5 py-2'
                } rounded-xl hover:bg-white border border-transparent hover:border-slate-200 transition-all group cursor-pointer text-left`}
              >
                <div className="relative shrink-0">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white font-bold text-xs flex items-center justify-center ring-2 ring-indigo-100 shadow-xs group-hover:ring-indigo-300 transition-all">
                    {currentUser.fullName
                      ? currentUser.fullName
                          .trim()
                          .split(/\s+/)
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()
                      : <User className="w-4 h-4" />}
                  </div>
                  <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full border-2 border-white" title="Active" />
                </div>
                {!sidebarCollapsed && (
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 leading-tight truncate group-hover:text-indigo-600 transition-colors">
                      {currentUser.fullName}
                    </div>
                    <div className="text-[10px] uppercase font-bold tracking-wider text-slate-500 truncate mt-0.5">
                      {currentUser.role} PORTAL
                    </div>
                  </div>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('cm_crm_token');
                  localStorage.removeItem('cm_crm_user');
                  handleUserChange(null);
                }}
                title="Sign out"
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center h-9 px-0' : 'justify-center gap-2 h-9 px-3'
                } rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-600 text-xs font-semibold transition-colors cursor-pointer`}
              >
                <LogOut className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span>Sign Out</span>}
              </button>
            </div>
          )}
        </aside>

        {/* RIGHT MAIN SECTION */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 py-5 overflow-x-hidden space-y-5">
          <Suspense fallback={<PortalLoader label="Loading module..." />}>
          {/* 0. ADMIN PORTAL (Command Center header + dynamic KPIs on every tab) */}
          {currentUser?.role === 'ADMIN' && (
            <AdminDashboard
              currentUser={currentUser}
              onOpenDossier={(id) => setSelectedDealId(id)}
              onRefreshParent={fetchData}
              initialDeals={deals}
              initialStats={stats}
              stats={stats}
              onConvertToDeal={(leadData) => {
                setNewDealInitialData(leadData);
                setIsNewDealOpen(true);
              }}
              onCollectBalance={(deal) => setBalanceModalDeal(deal)}
              onEditDeal={(deal) => setDealToEdit(deal)}
              highlightLeadId={highlightLeadId}
              controlledTab={activeTab}
              onTabChange={(tabId) => setActiveTab(tabId)}
              hideSubTabs={true}
            />
          )}

          {/* SECTOR DASHBOARD (BDM, ACCOUNTS, LEGAL, OPERATIONS, RM) */}
          {currentUser?.role !== 'ADMIN' && activeTab === 'dashboard' && (
            <SectorDashboard
              currentUser={currentUser}
              onNavigateTab={(tabId) => setActiveTab(tabId)}
              onOpenDossier={(id) => setSelectedDealId(id)}
            />
          )}

          {/* LMS: LEAD MANAGEMENT SYSTEM (For BDM) */}
          {currentUser?.role !== 'ADMIN' && activeTab === 'lms' && currentUser?.role === 'BDM' && (
            <LeadManagementWorkbench
              currentUser={currentUser}
              highlightLeadId={highlightLeadId}
              onConvertToDeal={(leadData) => {
                setNewDealInitialData(leadData);
                setIsNewDealOpen(true);
            }}
          />
        )}

        {/* 1. MASTER / MY DEALS PIPELINE VIEW */}
        {activeTab === 'pipeline' && (() => {
          const isBdmUser = isBdmRole;
          const baseDeals = bdmPersonalDeals;

          const bdmFilteredDeals = isBdmUser
            ? dateFilteredBdmDeals.filter((d) => {
                if (activeStageKey) {
                  if (activeStageKey === 'STAGE_04_ACCOUNTS_VERIFICATION') {
                    if (!['STAGE_04_ACCOUNTS_VERIFICATION', 'STAGE_04_ACCOUNTS_REJECTED'].includes(d.stage)) return false;
                  } else if (activeStageKey === 'STAGE_05_LEGAL_VERIFICATION') {
                    if (!['STAGE_05_LEGAL_VERIFICATION', 'STAGE_05_LEGAL_REJECTED'].includes(d.stage)) return false;
                  } else if (activeStageKey === 'STAGE_08_FINAL_DOCS_DELIVERED') {
                    if (d.stage !== 'STAGE_08_FINAL_DOCS_DELIVERED' && d.stage !== 'STAGE_09_RM_HANDOVER') return false;
                  } else if (activeStageKey === 'DEAL_CREATED') {
                    if (!['STAGE_01_PAYMENT_RECEIVED', 'STAGE_02_BDM_ENTRY', 'STAGE_03_HANDOVER'].includes(d.stage)) return false;
                  } else if (activeStageKey === 'PENDING_BALANCE') {
                    if (Number(d.pendingAmount || 0) <= 0) return false;
                  } else if (activeStageKey === 'OPERATION_QUEUE') {
                    const hasUnassigned = (d.services || []).some((s) => !s.assignedOpsUserId);
                    if (d.stage !== 'STAGE_06_OPERATIONS_PROCESSING' || !hasUnassigned) return false;
                  } else if (activeStageKey === 'COMPLETED') {
                    if (!['STAGE_07_SERVICE_COMPLETED', 'CLOSED'].includes(d.stage)) return false;
                  } else if (d.stage !== activeStageKey) {
                    return false;
                  }
                }
                if (searchQuery.trim()) {
                  const q = searchQuery.toLowerCase().trim();
                  const code = (d.dealCode || '').toLowerCase();
                  const company = (d.client?.companyName || '').toLowerCase();
                  const client = (d.client?.clientName || '').toLowerCase();
                  const bdmName = (d.bdm?.fullName || '').toLowerCase();
                  return code.includes(q) || company.includes(q) || client.includes(q) || bdmName.includes(q);
                }
                return true;
              })
            : baseDeals;

          const dynamicBdmStats = isBdmUser
            ? (() => {
                const target = Math.round(
                  Number(stats?.bdmMetrics?.target ?? currentUser?.salesTarget ?? 500000)
                );
                const bdmFinancialTotals = dateFilteredBdmDeals.reduce(
                  (acc, d) => {
                    const splitCount = 1 + (Array.isArray(d.coBdms) ? d.coBdms.length : 0);
                    const splitFactor = 1 / splitCount;

                    const getAccountGstDivisor = (acc) =>
                      ['tendermart private limited', 'cm services', 'corporatemart advisory', 'corporatemart advisory private limited'].includes(String(acc || '').trim().toLowerCase()) ? 1 : 1.18;
                    const gstDivisor = getAccountGstDivisor(d.receivingAccount);
                    const primaryId = d.bdm?.id || d.bdmId;
                    const dealCoIds = (Array.isArray(d.coBdms) ? d.coBdms : [])
                      .map((cb) => (typeof cb === 'string' ? cb : cb.id))
                      .filter(Boolean);
                    const dealParticipants = Array.from(new Set([primaryId, ...dealCoIds].filter(Boolean)));
                    const myId = currentUser?.id;

                    let myCollected = 0;
                    if (Array.isArray(d.payments) && d.payments.length > 0) {
                      d.payments
                        .filter(
                          (p) =>
                            p.status === 'VERIFIED' &&
                            p.trancheNumber !== 0 &&
                            matchesDateFilterValue(p.paymentDate)
                        )
                        .forEach((p) => {
                          const exGst =
                            Number(p.amount || 0) / getAccountGstDivisor(p.accountName || d.receivingAccount);
                          let participants;
                          if (p.splitWithCoBdm === false) {
                            participants = primaryId ? [primaryId] : [];
                          } else if (p.coBdmId) {
                            participants = Array.from(new Set([primaryId, p.coBdmId].filter(Boolean)));
                          } else {
                            participants = dealParticipants;
                          }
                          if (!myId || participants.includes(myId)) {
                            myCollected += exGst / (participants.length || 1);
                          }
                        });
                    } else if (
                      matchesDateFilterValue(d.createdAt) &&
                      (d.isAccountsVerified ||
                        ![
                          'STAGE_01_PAYMENT_RECEIVED',
                          'STAGE_02_DOCUMENTS_COLLECTED',
                          'STAGE_04_ACCOUNTS_VERIFICATION',
                          'STAGE_04_ACCOUNTS_REJECTED',
                        ].includes(d.stage))
                    ) {
                      myCollected = (Number(d.amountReceived || 0) / gstDivisor) * splitFactor;
                    }

                    const baseTotalRevenue = matchesDateFilterValue(d.createdAt)
                      ? Number(d.totalAmount || 0) / gstDivisor
                      : 0;

                    acc.totalDealValue += baseTotalRevenue * splitFactor;
                    acc.totalCollected += myCollected;
                    return acc;
                  },
                  { totalDealValue: 0, totalCollected: 0 }
                );
                const totalCollected = Math.round(bdmFinancialTotals.totalCollected);
                const totalDealValue = Math.round(bdmFinancialTotals.totalDealValue);
                const totalPending = Math.round(Math.max(0, totalDealValue - totalCollected));
                const achievement = totalCollected;
                const pending = Math.round(Math.max(0, target - achievement));
                const progressPercent = target > 0 ? Math.min(100, Math.round((achievement / target) * 100)) : 0;

                return {
                  counts: {
                    totalDeals: dateFilteredBdmDeals.length,
                    pendingBdmHandover: 0,
                    pendingAccounts: dateFilteredBdmDeals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_VERIFICATION').length,
                    accountsRejected: dateFilteredBdmDeals.filter((d) => d.stage === 'STAGE_04_ACCOUNTS_REJECTED').length,
                    pendingLegal: dateFilteredBdmDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_VERIFICATION').length,
                    legalRejected: dateFilteredBdmDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_REJECTED').length,
                    inOperations: dateFilteredBdmDeals.filter((d) => d.stage === 'STAGE_06_OPERATIONS_PROCESSING').length,
                    myOpsTasks: 0,
                    completedServices: dateFilteredBdmDeals.filter((d) => d.stage === 'STAGE_07_SERVICE_COMPLETED').length,
                    pendingRmHandover: dateFilteredBdmDeals.filter(
                      (d) => d.stage === 'STAGE_08_FINAL_DOCS_DELIVERED' || d.stage === 'STAGE_09_RM_HANDOVER'
                    ).length,
                    closedDeals: dateFilteredBdmDeals.filter((d) => d.stage === 'CLOSED').length,
                    pendingBalanceVerifications: 0,
                  },
                  financials: {
                    totalDealValue,
                    totalCollected,
                    totalPending,
                  },
                  bdmMetrics: {
                    target,
                    achievement,
                    pending,
                    received: achievement,
                    progressPercent,
                    totalDeals: dateFilteredBdmDeals.length,
                  },
                };
              })()
            : stats;

          return (
          loading && deals.length === 0 ? (
            <PortalLoader
              title="Loading CRM Deals"
              subtitle="Fetching your deals, payment tranches, and stage pipeline..."
            />
          ) : (
          <div className="space-y-4">
            <DashboardStats
              key={isBdmUser ? `${dealFilterYear}-${dealFilterMonth}-${dealFilterDate}` : 'default'}
              stats={dynamicBdmStats}
              activeFilter={activeFilterId}
              onSelectFilter={handleFilterSelect}
              currentUser={currentUser}
              onRefreshStats={fetchData}
            />

            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search company, client name, or deal code..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-800 transition-colors"
                  />
                </div>

                {isBdmUser && (
                  <>
                    {/* Stage Filter */}
                    <select
                      value={activeStageKey || 'ALL'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setActiveStageKey(val === 'ALL' ? null : val);
                        setActiveFilterId(val === 'ALL' ? 'ALL' : val);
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

                    {/* Month & Year Calendar Popover */}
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
                                  setPickerYear(Math.max(2026, now.getFullYear()));
                                  setDealFilterYear(String(now.getFullYear()));
                                  setDealFilterMonth(String(now.getMonth() + 1).padStart(2, '0'));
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

                    {/* Separate Single Day Date Filter */}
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
                  </>
                )}
              </div>

              <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
                <div className="text-xs sm:text-sm text-slate-500 font-medium">
                  Showing <strong className="text-slate-900 font-bold font-mono tabular-nums">{isBdmUser ? bdmFilteredDeals.length : deals.length}</strong> {isBdmUser ? 'personal deals' : 'active deals'}
                </div>
              </div>
            </div>

            <DealsTable
              deals={
                isBdmUser
                  ? bdmFilteredDeals.slice(
                      (Math.min(bdmDealsPage, Math.max(1, Math.ceil(bdmFilteredDeals.length / 10))) - 1) * 10,
                      Math.min(bdmDealsPage, Math.max(1, Math.ceil(bdmFilteredDeals.length / 10))) * 10
                    )
                  : bdmFilteredDeals
              }
              loading={loading}
              currentUser={currentUser}
              onSelectDeal={(id) => setSelectedDealId(id)}
              onCollectBalance={(deal) => setBalanceModalDeal(deal)}
              onEditDeal={(deal) => setDealToEdit(deal)}
              dateFilter={
                isBdmUser
                  ? { date: dealFilterDate, year: dealFilterYear, month: dealFilterMonth }
                  : null
              }
              pagination={
                isBdmUser
                  ? {
                      page: Math.min(bdmDealsPage, Math.max(1, Math.ceil(bdmFilteredDeals.length / 10))),
                      limit: 10,
                      total: bdmFilteredDeals.length,
                      totalPages: Math.max(1, Math.ceil(bdmFilteredDeals.length / 10)),
                    }
                  : dealsPagination
              }
              onPageChange={(p) => {
                if (isBdmUser) {
                  setBdmDealsPage(p);
                } else {
                  setDealsPage(p);
                  fetchData(p, dealsLimit);
                }
              }}
              onLimitChange={(l) => {
                setDealsLimit(l);
                setDealsPage(1);
                fetchData(1, l);
              }}
            />
          </div>
          )
          );
        })()}

        {/* 2. ACCOUNTS WORKBENCH (Only Accounts) */}
        {currentUser?.role !== 'ADMIN' &&
          (activeTab === 'accounts' || activeTab === 'accounts-pending' || activeTab === 'accounts-forwarded') &&
          currentUser?.role === 'ACCOUNTS' && (
          <AccountsWorkbench
            currentUser={currentUser}
            queueTab={activeTab === 'accounts-forwarded' ? 'forwarded' : 'pending'}
            onQueueTabChange={(nextTab) =>
              setActiveTab(nextTab === 'forwarded' ? 'accounts-forwarded' : 'accounts-pending')
            }
            onRefreshParent={fetchData}
            onOpenDossier={(id) => setSelectedDealId(id)}
          />
        )}

        {/* 3. LEGAL WORKBENCH (Only Legal) */}
        {currentUser?.role !== 'ADMIN' &&
          (activeTab === 'legal' || activeTab === 'legal-pending' || activeTab === 'legal-forwarded' || activeTab === 'legal-signed') &&
          currentUser?.role === 'LEGAL' && (
          <LegalWorkbench
            currentUser={currentUser}
            queueTab={activeTab.startsWith('legal-') ? activeTab.replace('legal-', '') : undefined}
            onRefreshParent={fetchData}
            onOpenDossier={(id) => setSelectedDealId(id)}
          />
        )}

        {/* 4. OPERATIONS WORKBENCH (Operations, Accounts MSME/GST Filing & Dual-Role BDM M MahaLakshmi) */}
        {currentUser?.role !== 'ADMIN' &&
          (activeTab === 'operations' ||
            activeTab === 'operations-allocation' ||
            activeTab === 'operations-team' ||
            activeTab === 'operations-dossier' ||
            activeTab === 'operations-my_tasks' ||
            activeTab === 'operations-pool') &&
          (currentUser?.role === 'OPERATIONS' ||
            currentUser?.role === 'ACCOUNTS' ||
            (currentUser?.role === 'BDM' &&
              ((currentUser?.email || '').toLowerCase().trim() === 'm.mahalakshmi@corporatemart.com' ||
                (currentUser?.fullName || '').toLowerCase().trim() === 'm mahalakshmi'))) && (
          <OperationsWorkbench
            currentUser={currentUser}
            opsTab={activeTab.startsWith('operations-') ? activeTab.replace('operations-', '') : undefined}
            onOpsTabChange={(nextTab) => {
              if (currentUser?.role !== 'OPERATIONS') return;
              const isOpsManager =
                currentUser?.email === 'ops@corporatemart.com' ||
                (currentUser?.fullName || '').toLowerCase().includes('manager');
              if (isOpsManager && ['allocation', 'team', 'dossier'].includes(nextTab)) {
                setActiveTab(`operations-${nextTab}`);
              } else if (!isOpsManager && ['my_tasks', 'pool'].includes(nextTab)) {
                setActiveTab(`operations-${nextTab}`);
              }
            }}
            onRefreshParent={fetchData}
            onOpenDossier={(id) => setSelectedDealId(id)}
          />
        )}

        {/* 5. RM WORKBENCH (Only RM) */}
        {currentUser?.role !== 'ADMIN' && activeTab === 'rm' && currentUser?.role === 'RM' && (
          <RmWorkbench
            currentUser={currentUser}
            onRefreshParent={fetchData}
            onOpenDossier={(id) => setSelectedDealId(id)}
          />
        )}
          </Suspense>
        </main>
      </div>

      {/* MODALS (lazy-loaded only when opened to reduce initial bundle egress) */}
      <Suspense fallback={null}>
      {(isNewDealOpen || Boolean(dealToEdit)) && (
      <NewDealWizardModal
        isOpen={isNewDealOpen || Boolean(dealToEdit)}
        initialData={newDealInitialData}
        dealToEdit={dealToEdit}
        currentUser={currentUser}
        onClose={() => {
          setIsNewDealOpen(false);
          setNewDealInitialData(null);
          setDealToEdit(null);
        }}
        onSuccess={(newDealId) => {
          fetchData();
          setSelectedDealId(newDealId);
          setIsNewDealOpen(false);
          setNewDealInitialData(null);
          setDealToEdit(null);
        }}
      />
      )}

      {Boolean(selectedDealId) && (
      <DealDetailModal
        dealId={selectedDealId}
        isOpen={Boolean(selectedDealId)}
        onClose={() => setSelectedDealId(null)}
        currentUser={currentUser}
        onRefreshParent={fetchData}
        onEditDeal={(deal) => {
          setSelectedDealId(null);
          setDealToEdit(deal);
        }}
      />
      )}

      {Boolean(balanceModalDeal) && (
      <CollectBalanceModal
        deal={balanceModalDeal}
        isOpen={Boolean(balanceModalDeal)}
        onClose={() => setBalanceModalDeal(null)}
        onSuccess={() => {
          fetchData();
          setBalanceModalDeal(null);
        }}
      />
      )}
      </Suspense>

      <UserProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        currentUser={currentUser}
        onUserUpdated={(updatedUser) => {
          handleUserChange(updatedUser);
        }}
      />
    </div>
  );
}
