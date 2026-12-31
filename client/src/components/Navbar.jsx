import React, { useState } from 'react';
import {
  Building2,
  LogOut,
  RefreshCw,
  Layers,
  Users,
  Briefcase,
  UserPlus,
  User,
  Bell,
  BellOff,
  LifeBuoy,
} from 'lucide-react';
import api from '../lib/api';
import { toast } from '../context/ToastContext';
import MeetingNotificationDropdown from './MeetingNotificationDropdown';
import UserProfileModal from './UserProfileModal';
import RaiseTicketModal from './RaiseTicketModal';

export default function Navbar({
  currentUser,
  onUserChange,
  onRefresh,
  isRefreshing = false,
  todayMeetings = [],
  onNavigateToLms,
  pushNotificationState,
}) {
  const [switching, setSwitching] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);

  const handleReloadPage = async () => {
    setIsReloading(true);
    try {
      // Clear cache storage if available to ensure freshest code/assets
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((name) => caches.delete(name)));
      }
    } catch (e) {
      // Ignore cache clearing errors
    }

    // In Electron Desktop App, trigger native hard reload (clears session cache and reloads)
    if (window.desktopAPI?.hardReload) {
      window.desktopAPI.hardReload();
      return;
    }

    // In browser web app, trigger hard page reload with timestamp cache buster
    window.location.href = window.location.pathname + '?_t=' + Date.now();
  };

  const handleQuickSwitch = async (roleObj) => {
    try {
      setSwitching(true);
      const res = await api.post('/auth/login', {
        email: roleObj.email,
        password: roleObj.pass,
      });
      localStorage.setItem('cm_crm_token', res.data.token);
      localStorage.setItem('cm_crm_user', JSON.stringify(res.data.user));
      onUserChange(res.data.user);
    } catch (err) {
      toast.error('Failed to switch role: ' + (err.response?.data?.error || err.message));
    } finally {
      setSwitching(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('cm_crm_token');
    localStorage.removeItem('cm_crm_user');
    onUserChange(null);
  };

  // Only Admin has permission to switch across roles
  const isAdmin = currentUser?.role === 'ADMIN';

  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-40 px-4 sm:px-6 h-16 flex items-center shadow-xs">
      <div className="flex items-center justify-between w-full">
        {/* Brand */}
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl bg-slate-900 text-white shadow-xs">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-extrabold text-lg text-slate-900 tracking-tight">CorporateMart</span>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/90 font-bold uppercase tracking-wider">
                CRM
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium">Enterprise Compliance Workflow</p>
          </div>
        </div>

        {/* Right: Active Profile & Sign Out */}
        <div className="flex items-center space-x-2">
          {/* Today's Meetings Notification Button with Indicator Dot (BDM Leaders & Members only - Removed from Admin) */}
          {currentUser?.role === 'BDM' && (
            <MeetingNotificationDropdown
              meetings={todayMeetings}
              onNavigateToLms={onNavigateToLms}
              currentUser={currentUser}
            />
          )}

          {/* Browser / Desktop Push Notification Toggle for Accounts, Legal & Operations */}
          {pushNotificationState?.isEligible && pushNotificationState.permission !== 'unsupported' && (
            <button
              type="button"
              onClick={pushNotificationState.requestPermission}
              title={
                pushNotificationState.permission === 'granted'
                  ? 'Push notifications active for your queue'
                  : pushNotificationState.permission === 'denied'
                    ? 'Push notifications blocked in browser settings'
                    : 'Click to enable desktop/browser push notifications'
              }
              className={`px-2.5 h-9 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                pushNotificationState.permission === 'granted'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : pushNotificationState.permission === 'denied'
                    ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                    : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 animate-pulse'
              }`}
            >
              {pushNotificationState.permission === 'denied' ? (
                <BellOff className="w-3.5 h-3.5" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
              <span className="hidden md:inline">
                {pushNotificationState.permission === 'granted'
                  ? 'Alerts On'
                  : pushNotificationState.permission === 'denied'
                    ? 'Alerts Blocked'
                    : 'Enable Alerts'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsTicketModalOpen(true)}
            title="Raise a CRM / LMS Support Ticket"
            className="px-2.5 h-9 flex items-center justify-center gap-1.5 text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200 text-xs font-semibold transition-all cursor-pointer"
          >
            <LifeBuoy className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Raise a Ticket</span>
          </button>

          <button
            onClick={handleReloadPage}
            onContextMenu={(e) => {
              e.preventDefault();
              handleReloadPage();
            }}
            disabled={isReloading || isRefreshing}
            title={
              window.desktopAPI?.isDesktop
                ? 'Reload & Refresh Page (Desktop App)'
                : 'Reload & Refresh Page'
            }
            className="w-9 h-9 flex items-center justify-center text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${(isReloading || isRefreshing) ? 'animate-spin text-indigo-600' : ''}`} />
          </button>
        </div>
      </div>

      <RaiseTicketModal
        isOpen={isTicketModalOpen}
        onClose={() => setIsTicketModalOpen(false)}
        currentUser={currentUser}
      />
    </header>
  );
}
