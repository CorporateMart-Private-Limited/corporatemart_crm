import React, { useState, useEffect } from 'react';
import { X, Upload, Send, CheckCircle2, Clock, AlertCircle, Image as ImageIcon, LifeBuoy } from 'lucide-react';
import api from '../lib/api';
import { toast } from '../context/ToastContext';

const MODULES = ['CRM', 'LMS', 'Accounts', 'Legal', 'Operations', 'RM', 'Other'];

const STATUS_BADGE = {
  OPEN: 'bg-rose-50 text-rose-700 border-rose-200',
  IN_PROGRESS: 'bg-amber-50 text-amber-800 border-amber-200',
  RESOLVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function RaiseTicketModal({ isOpen, onClose, currentUser }) {
  const [tab, setTab] = useState('new'); // 'new' | 'my'
  const [moduleName, setModuleName] = useState('CRM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [myTickets, setMyTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

  const fetchMyTickets = async () => {
    try {
      setLoadingTickets(true);
      const res = await api.get('/tickets');
      setMyTickets(res.data?.tickets || []);
    } catch {
      // silent
    } finally {
      setLoadingTickets(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      const roleMap = {
        BDM: 'CRM',
        ACCOUNTS: 'Accounts',
        LEGAL: 'Legal',
        OPERATIONS: 'Operations',
        RM: 'RM',
      };
      setModuleName(roleMap[currentUser?.role] || 'CRM');
      fetchMyTickets();
    }
  }, [isOpen, currentUser?.role]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim() || subject.trim().length < 3) {
      toast.warning('Please enter a subject (at least 3 characters).');
      return;
    }
    if (!description.trim() || description.trim().length < 5) {
      toast.warning('Please describe your issue or query.');
      return;
    }

    try {
      setSubmitting(true);
      const formData = new FormData();
      formData.append('module', moduleName);
      formData.append('subject', subject.trim());
      formData.append('description', description.trim());
      if (screenshot) {
        formData.append('screenshot', screenshot);
      }

      const res = await api.post('/tickets', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      toast.success(res.data?.message || 'Ticket raised successfully!');
      setSubject('');
      setDescription('');
      setScreenshot(null);
      await fetchMyTickets();
      setTab('my');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to raise ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200">
              <LifeBuoy className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Support & Query Tickets</h3>
              <p className="text-[11px] text-slate-500">Report a CRM/LMS issue or ask Admin for help</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-2 bg-white">
          <button
            type="button"
            onClick={() => setTab('new')}
            className={`px-3 py-2 text-xs font-bold border-b-2 transition cursor-pointer ${
              tab === 'new'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Raise New Ticket
          </button>
          <button
            type="button"
            onClick={() => setTab('my')}
            className={`px-3 py-2 text-xs font-bold border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              tab === 'my'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>My Tickets</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700">
              {myTickets.length}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {tab === 'new' ? (
            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Portal / Module</label>
                <select
                  value={moduleName}
                  onChange={(e) => setModuleName(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-800"
                >
                  {MODULES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Subject / Issue Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Unable to update lead status / Payment proof not opening"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Description / Details <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the issue, deal code, or query in detail..."
                  className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Attach Screenshot <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <label className="flex items-center justify-between gap-2 p-3 border border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer transition">
                  <div className="flex items-center gap-2 min-w-0">
                    <ImageIcon className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="text-xs text-slate-700 truncate">
                      {screenshot ? screenshot.name : 'Click to attach screenshot (PNG, JPG, WEBP)'}
                    </span>
                  </div>
                  <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setScreenshot(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Submitting...' : 'Submit Ticket'}</span>
                </button>
              </div>
            </form>
          ) : loadingTickets ? (
            <div className="py-10 text-center text-xs text-slate-400">Loading your tickets...</div>
          ) : myTickets.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              You have not raised any tickets yet.
            </div>
          ) : (
            <div className="space-y-3">
              {myTickets.map((t) => (
                <div key={t.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {t.ticketCode}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {t.module}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                        STATUS_BADGE[t.status] || STATUS_BADGE.OPEN
                      }`}
                    >
                      {t.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900">{t.subject}</div>
                  <p className="text-slate-600 whitespace-pre-line">{t.description}</p>
                  {t.adminRemark && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
                      <span className="font-bold">Admin Remark:</span> {t.adminRemark}
                    </div>
                  )}
                  <div className="text-[10px] text-slate-400">
                    Raised: {new Date(t.createdAt).toLocaleString('en-IN')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
