import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Clock,
  Search,
  RefreshCw,
  Download,
  RotateCcw,
  CheckCircle2,
  UserCheck,
  Loader2,
  X,
  Building2,
  Phone,
  Mail,
} from 'lucide-react';
import api from '../lib/api';
import { toast } from '../context/ToastContext';

function formatDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function escapeCsvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export default function OverdueLeadsPoolTab({ bdmList = [], onCountsChange }) {
  const [leads, setLeads] = useState([]);
  const [counts, setCounts] = useState({ total: 0, available: 0, resurfaced: 0, qualifiedProspects: 0 });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [resurfaceTarget, setResurfaceTarget] = useState(null);
  const [assignBdmId, setAssignBdmId] = useState('');
  const [nextFollowUpDate, setNextFollowUpDate] = useState(() => {
    const t = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return t.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  });
  const [resurfacing, setResurfacing] = useState(false);

  const fetchPool = useCallback(
    async ({ refresh = false } = {}) => {
      try {
        if (refresh) setSyncing(true);
        else setLoading(true);
        const res = await api.get('/leads/overdue-pool', {
          params: refresh ? { refresh: '1' } : {},
        });
        const list = res.data?.leads || [];
        const cnts = res.data?.counts || { total: 0, available: 0, resurfaced: 0, qualifiedProspects: 0 };
        setLeads(list);
        setCounts(cnts);
        onCountsChange?.(cnts);
      } catch (err) {
        toast.error(err.response?.data?.error || 'Failed to load Overdue Leads Pool.');
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [onCountsChange]
  );

  useEffect(() => {
    fetchPool();
  }, [fetchPool]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (statusFilter !== 'ALL' && String(l.status || '').toUpperCase() !== statusFilter) return false;
      if (q) {
        const hay = [
          l.companyName,
          l.contactPerson,
          l.mobileNo,
          l.emailId,
          l.sourceBdmName,
          l.sourceLeaderName,
          l.serviceName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, search, statusFilter]);

  const handleExportCsv = () => {
    if (filteredLeads.length === 0) {
      toast.info('No overdue pool leads to export.');
      return;
    }
    const headers = [
      'Company Name',
      'Contact Person',
      'Mobile No',
      'Email ID',
      'City',
      'State',
      'Service Name',
      'Deal Value',
      'Original BDM',
      'Co-BDM',
      'Leader',
      'Client Status',
      'Last Follow-Up Date',
      'Days Overdue',
      'Qualified Prospect',
      'Pool Status',
      'Removal Reason',
      'Original Created At',
      'Removed At',
      'Resurfaced At',
    ];
    const rows = filteredLeads.map((l) => [
      l.companyName || '',
      l.contactPerson || '',
      l.mobileNo || '',
      l.emailId || '',
      l.city || '',
      l.state || '',
      l.serviceName || '',
      l.dealValue ?? '',
      l.sourceBdmName || '',
      l.sourceBdmName2 || '',
      l.sourceLeaderName || '',
      l.clientStatus || '',
      l.lastFollowUpDate || '',
      l.daysOverdueAtRemoval ?? '',
      l.isQualifiedProspect ? 'Yes' : 'No',
      l.status || 'AVAILABLE',
      l.removalReason === 'HOT_EXPIRED_5D'
        ? 'Hot (5d Expired)'
        : l.removalReason === 'WARM_EXPIRED_11D'
          ? 'Warm (11d Expired)'
          : 'Follow-Up Overdue',
      formatDate(l.originalCreatedAt),
      formatDate(l.removedAt),
      formatDate(l.resurfacedAt),
    ]);
    const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `overdue_leads_pool_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredLeads.length} overdue pool lead(s).`);
  };

  const handleOpenResurface = (lead) => {
    setResurfaceTarget(lead);
    setAssignBdmId('');
    const t = new Date(Date.now() + 24 * 60 * 60 * 1000);
    setNextFollowUpDate(t.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
  };

  const handleConfirmResurface = async () => {
    if (!resurfaceTarget) return;
    try {
      setResurfacing(true);
      const selectedBdm = bdmList.find((b) => b.id === assignBdmId);
      const res = await api.post(`/leads/overdue-pool/${resurfaceTarget.id}/resurface`, {
        assignToBdmId: assignBdmId || undefined,
        assignToBdmName: selectedBdm?.fullName || undefined,
        nextFollowUpDate: nextFollowUpDate || undefined,
      });
      toast.success(`Lead resurfaced to ${res.data?.assignedTo || 'BDM'}!`);
      setResurfaceTarget(null);
      await fetchPool();
      window.dispatchEvent(new Event('lms_leads_changed'));
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to resurface lead.');
    } finally {
      setResurfacing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-600" />
            <h2 className="text-base font-extrabold text-slate-900">Overdue Leads Pool (Released Leads)</h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Hot leads (5 days) and Warm leads (11 days) are automatically released from BDM lists so their phone &amp; company name can be reused, while preserving original BDM attribution and qualified prospect counts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fetchPool({ refresh: true })}
            disabled={syncing || loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Overdue'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLeads.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({filteredLeads.length})</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Released</div>
          <div className="text-2xl font-extrabold text-slate-900 font-mono mt-1">{counts.total}</div>
        </div>
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Available to Resurface</div>
          <div className="text-2xl font-extrabold text-amber-900 font-mono mt-1">{counts.available}</div>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Resurfaced</div>
          <div className="text-2xl font-extrabold text-emerald-900 font-mono mt-1">{counts.resurfaced}</div>
        </div>
        <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-800">Prospects Preserved</div>
          <div className="text-2xl font-extrabold text-blue-900 font-mono mt-1">{counts.qualifiedProspects}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, contact, phone, email, or original BDM..."
            className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 focus:bg-white focus:border-blue-500 focus:outline-none cursor-pointer"
        >
          <option value="ALL">All Status ({counts.total})</option>
          <option value="AVAILABLE">Available ({counts.available})</option>
          <option value="RESURFACED">Resurfaced ({counts.resurfaced})</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading overdue leads pool...</span>
          </div>
        ) : filteredLeads.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No released overdue leads found matching your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-bold">Company / Contact</th>
                  <th className="px-4 py-3 font-bold">Phone &amp; Email</th>
                  <th className="px-4 py-3 font-bold">Original BDM</th>
                  <th className="px-4 py-3 font-bold">Last Follow-Up</th>
                  <th className="px-4 py-3 font-bold">Prospect</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  <th className="px-4 py-3 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{lead.companyName || '—'}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{lead.contactPerson || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-slate-800 flex items-center gap-1">
                        <Phone className="w-3 h-3 text-slate-400" />
                        <span>{lead.mobileNo || '—'}</span>
                      </div>
                      {lead.emailId && (
                        <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                          <Mail className="w-3 h-3 text-slate-400" />
                          <span>{lead.emailId}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{lead.sourceBdmName || '—'}</div>
                      <div className="text-[11px] text-slate-500">{lead.sourceLeaderName || 'Management'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-rose-700">{lead.lastFollowUpDate || '—'}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                        {lead.removalReason === 'HOT_EXPIRED_5D' ? (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[9px] font-bold">
                            Hot • {lead.daysOverdueAtRemoval || 5}d
                          </span>
                        ) : lead.removalReason === 'WARM_EXPIRED_11D' ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-bold">
                            Warm • {lead.daysOverdueAtRemoval || 11}d
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">
                            Follow-up • {lead.daysOverdueAtRemoval || 1}d overdue
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {lead.isQualifiedProspect ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                          <UserCheck className="w-3 h-3" /> Counted
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">No</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {lead.status === 'RESURFACED' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Resurfaced
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          <Clock className="w-3 h-3" /> Available
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {lead.status === 'AVAILABLE' ? (
                        <button
                          type="button"
                          onClick={() => handleOpenResurface(lead)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Resurface
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {formatDate(lead.resurfacedAt)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Resurface Modal */}
      {resurfaceTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Resurface Overdue Lead</h3>
              <button
                type="button"
                onClick={() => setResurfaceTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-bold text-slate-900">{resurfaceTarget.companyName}</div>
              <div className="text-slate-600">
                {resurfaceTarget.contactPerson} • <span className="font-mono">{resurfaceTarget.mobileNo}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                Originally from: <strong>{resurfaceTarget.sourceBdmName || 'Unknown BDM'}</strong>
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Assign to BDM (leave blank to restore to original BDM)
                </label>
                <select
                  value={assignBdmId}
                  onChange={(e) => setAssignBdmId(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">Original BDM ({resurfaceTarget.sourceBdmName || 'Unassigned'})</option>
                  {bdmList.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  New Next Follow-Up Date
                </label>
                <input
                  type="date"
                  value={nextFollowUpDate}
                  onChange={(e) => setNextFollowUpDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResurfaceTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResurface}
                disabled={resurfacing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {resurfacing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Resurface Lead</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
