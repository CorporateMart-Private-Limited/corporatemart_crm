import React, { useState, useEffect, useCallback } from 'react';
import { FileSearch, RefreshCw, AlertCircle, CheckCircle2, AlertTriangle } from 'lucide-react';
import api from '../lib/api';

// In-memory + localStorage cache so switching deals or refreshing never re-downloads the same COI PDF
const coiCache = new Map();
const COI_STORAGE_PREFIX = 'cm_coi_extract_v2:';

function readCachedCoi(cacheKey) {
  if (coiCache.has(cacheKey)) return coiCache.get(cacheKey);
  try {
    const raw = localStorage.getItem(COI_STORAGE_PREFIX + cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    coiCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedCoi(cacheKey, data) {
  coiCache.set(cacheKey, data);
  try {
    localStorage.setItem(COI_STORAGE_PREFIX + cacheKey, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export default function CoiExtractedCard({ deal, enteredPan = '' }) {
  const [state, setState] = useState({ loading: false, data: null, error: null });

  const coiDoc = Array.isArray(deal?.documents)
    ? deal.documents.find((d) => {
        const title = String(d.title || '').toLowerCase();
        const fileName = String(d.fileName || '').toLowerCase();
        return (
          d.documentType === 'INCORPORATION_FORM' ||
          title.includes('coi') ||
          title.includes('certificate of incorporation') ||
          fileName.includes('coi')
        );
      })
    : null;

  const dealId = deal?.id;

  const fetchExtract = useCallback(
    async (force = false) => {
      if (!dealId || !coiDoc) return;
      const cacheKey = `${dealId}:${coiDoc.id}`;
      if (!force) {
        const cached = readCachedCoi(cacheKey);
        if (cached) {
          setState({ loading: false, data: cached, error: null });
          return;
        }
      }
      setState({ loading: true, data: null, error: null });
      try {
        const res = await api.get(`/deals/${dealId}/coi-extract`, {
          params: force ? { refresh: 'true' } : undefined,
        });
        writeCachedCoi(cacheKey, res.data);
        setState({ loading: false, data: res.data, error: null });
      } catch (err) {
        setState({
          loading: false,
          data: null,
          error: err.response?.data?.error || 'Could not extract details from COI.',
        });
      }
    },
    [dealId, coiDoc?.id]
  );

  useEffect(() => {
    if (!dealId || !coiDoc) {
      setState({ loading: false, data: null, error: null });
      return;
    }
    fetchExtract(false);
  }, [dealId, coiDoc?.id, fetchExtract]);

  if (!coiDoc) {
    return null;
  }

  const ext = state.data?.extracted || null;
  const normalizedEnteredPan = String(enteredPan || '').trim().toUpperCase();
  const normalizedCoiPan = String(ext?.panNumber || '').trim().toUpperCase();
  const panMatches = Boolean(normalizedEnteredPan && normalizedCoiPan && normalizedEnteredPan === normalizedCoiPan);
  const panMismatches = Boolean(normalizedEnteredPan && normalizedCoiPan && normalizedEnteredPan !== normalizedCoiPan);

  return (
    <div className="p-3.5 bg-white border border-indigo-200 rounded-xl shadow-xs space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
          <FileSearch className="w-3.5 h-3.5 text-indigo-600" />
          Fetched from COI
          <span className="font-normal normal-case text-slate-400 truncate max-w-[200px]">
            ({coiDoc.fileName})
          </span>
        </span>
        <button
          type="button"
          onClick={() => fetchExtract(true)}
          disabled={state.loading}
          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${state.loading ? 'animate-spin' : ''}`} />
          {state.loading ? 'Reading COI...' : 'Re-scan'}
        </button>
      </div>

      {state.loading && (
        <div className="text-[11px] text-slate-500 italic py-1">
          Extracting Company Name, PAN, and Address from COI PDF...
        </div>
      )}

      {!state.loading && state.error && (
        <div className="flex items-center gap-1.5 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      )}

      {!state.loading && state.data && state.data.isImage && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>COI is an image file ({coiDoc.fileName}) — text extraction works on PDF COIs only. Please preview manually.</span>
        </div>
      )}

      {!state.loading && ext && !ext.isTextPdf && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{ext.message || 'This COI PDF appears to be scanned/image-only. Please preview manually.'}</span>
        </div>
      )}

      {!state.loading && ext && ext.isTextPdf && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase text-slate-500">Company Name (COI)</div>
            <div className="font-bold text-slate-900 mt-0.5 break-words">
              {ext.companyName || <span className="text-slate-400 italic font-normal">Not detected</span>}
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-bold uppercase text-slate-500">PAN Number (COI)</span>
              {panMatches && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700">
                  <CheckCircle2 className="w-3 h-3" /> Matches
                </span>
              )}
              {panMismatches && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-700">
                  <AlertTriangle className="w-3 h-3" /> Mismatch
                </span>
              )}
            </div>
            <div className="font-mono font-bold text-slate-900 mt-0.5">
              {ext.panNumber || <span className="text-slate-400 italic font-sans font-normal">Not detected</span>}
            </div>
          </div>

          <div className="sm:col-span-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase text-slate-500">Registered Address (COI)</span>
              {ext.cin && (
                <span className="text-[10px] font-mono font-semibold text-slate-500">
                  CIN: {ext.cin}
                </span>
              )}
            </div>
            <div className="text-slate-800 mt-0.5 break-words">
              {ext.address || <span className="text-slate-400 italic">Not detected</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
