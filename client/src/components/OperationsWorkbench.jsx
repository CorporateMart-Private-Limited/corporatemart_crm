import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Cog,
  CheckCircle2,
  FileCheck,
  RotateCcw,
  Check,
  Lock,
  Unlock,
  Layers,
  Eye,
  Send,
  User,
  UserCheck,
  Users,
  Download,
  Search,
  Filter,
  Calendar,
  Clock,
  AlertCircle,
  AlertTriangle,
  Award,
  Presentation,
  Code,
  Building2,
  Landmark,
  Scale,
  FileText,
  ChevronRight,
  ExternalLink,
  Briefcase,
  Plus,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Trash2,
  Paperclip,
  UploadCloud,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  File,
  CreditCard,
  IndianRupee,
  MessageSquare,
} from 'lucide-react';
import api from '../lib/api';
import { uploadDealDocument } from '../lib/upload';
import { toast } from '../context/ToastContext';
import {
  exportOpsServicesToCsv,
  exportOpsTeamWorkloadToCsv,
} from '../lib/exportCsv';
import {
  SECTOR_KEYWORDS,
  dynamicFundingSchemeSet,
  detectSectorId,
} from '../lib/sectorUtils';
import { CORPORATEMART_SERVICES_CATALOG } from '../constants/servicesCatalog';
import PortalLoader from './PortalLoader';
import OverdueServicePopup from './OverdueServicePopup';

// -----------------------------------------------------------------------------
// DOCUMENT CATEGORIES FOR OPERATIONS
// -----------------------------------------------------------------------------
export const OPS_DOCUMENT_TYPES = [
  { value: 'INCORPORATION_FORM', label: 'Govt / MCA Filing Form / Challan Receipt' },
  { value: 'LEGAL_AGREEMENT', label: 'Service / Legal Agreement' },
  { value: 'OTHER', label: 'Working Paper / Objection Reply / Other Document' },
  { value: 'KYC_PAN', label: 'Director PAN Card' },
  { value: 'KYC_AADHAAR', label: 'Director Aadhaar Card' },
  { value: 'ADDRESS_PROOF', label: 'Office / Electricity Address Proof' },
  { value: 'DSC_TOKEN', label: 'DSC / Token Document' },
];

const isDscOnlyService = (serviceName) => {
  const normalized = String(serviceName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return (
    normalized === 'dsc' ||
    normalized === 'dsc registration' ||
    normalized === 'digital signature certificate' ||
    normalized === 'digital signature certificate (dsc)'
  );
};

// -----------------------------------------------------------------------------
// EXPERTISE SECTORS CONFIGURATION (Mock Data - Swappable with Real List Later)
// -----------------------------------------------------------------------------
export const EXPERTISE_SECTORS = [
  {
    id: 'CERTIFICATION',
    name: 'Certifications',
    icon: Award,
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'ISO 9001/14001, CE Mark, Halal, GMP, Startup India, MSME/Udyam, Trademark & Compliance',
    keywords: ['iso', 'certification', 'halal', 'ce', 'gmp', 'startup', 'dsc', 'msme', 'udyam', 'gst', 'compliance', 'audit', 'trademark', 'incorporation', 'gem'],
    specialists: ['RONAK DONGA', 'PRUTHVI THAKOR', 'M MahaLakshmi', 'Akash Prajapati (Accounts)', 'Operation Manager'],
  },
  {
    id: 'PITCH_DECK',
    name: 'Pitch Deck',
    icon: Presentation,
    badgeColor: 'bg-purple-50 text-purple-700 border-purple-200',
    description: 'Investor Pitch Decks, Fundraising & Government Grants, Seed Funds, Loans, Financial Modeling, CMA Data, Valuation',
    keywords: [
      'pitch',
      'deck',
      'valuation',
      'financial model',
      'cma',
      'business plan',
      'projection',
      'investor',
      'dpr',
      'fundraising',
      'funding',
      'grant',
      'loan',
      'seed',
      'tide',
      'pmegp',
      'naif',
      'mudra',
      'cgtmse',
      'cgss',
      'credit guarantee',
      'samridh',
      'evolve-tech',
      'greenovation',
      'womenpreneur',
      'svanidhi',
      'chipmat',
      'afbic',
      'rkvy',
      'raabi',
      'bizlabs',
      'accelerator',
      'incubation',
      'innovators',
      'impact fund',
      'avaana',
      'deep tech',
      'startup league',
      'startup scheme',
      'subsidy',
      'angel',
      'venture',
    ],
    specialists: ['Kinjal Pandya', 'Shugufi Khan', 'Mohammad Adil', 'Operation Manager'],
  },
  {
    id: 'DIGITAL',
    name: 'Digital',
    icon: Code,
    badgeColor: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Corporate Websites, E-Commerce Portals, Digital Marketing, SEO, Domain & Hosting, Web Apps',
    keywords: SECTOR_KEYWORDS.DIGITAL,
    specialists: ['Yash Dubey', 'Karmrajsinh Vaghela', 'Operation Manager'],
  },
  {
    id: 'OTHER',
    name: 'Other',
    icon: Layers,
    badgeColor: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Custom, Unlisted & Miscellaneous Advisory Services',
    keywords: [],
    specialists: ['Operation Manager'],
  },
];

// Helper to auto-categorize service into sector by catalog category & keyword
function detectSector(serviceName = '') {
  const sectorId = detectSectorId(serviceName);
  return EXPERTISE_SECTORS.find((s) => s.id === sectorId) || EXPERTISE_SECTORS[EXPERTISE_SECTORS.length - 1];
}

// Team Specialists metadata (merged with actual DB users)
const MOCK_TEAM_SPECIALISTS = [
  {
    id: 'mock-ronak-donga',
    fullName: 'RONAK DONGA',
    email: 'ronak.donga@corporatemart.com',
    phone: '7041728693',
    sectorId: 'CERTIFICATION',
    designation: 'Certifications Specialist',
  },
  {
    id: 'mock-pruthvi-thakor',
    fullName: 'PRUTHVI THAKOR',
    email: 'pruthvi.thakor@corporatemart.com',
    phone: '7041867095',
    sectorId: 'CERTIFICATION',
    designation: 'Certifications Specialist',
  },
  {
    id: 'mock-m-mahalakshmi',
    fullName: 'M MahaLakshmi',
    email: 'm.mahalakshmi@corporatemart.com',
    phone: '',
    sectorId: 'CERTIFICATION',
    designation: 'Certifications Specialist',
  },
  {
    id: 'mock-kinjal-pandya',
    fullName: 'Kinjal Pandya',
    email: 'kinjal.pandya@corporatemart.com',
    phone: '7041583548',
    sectorId: 'PITCH_DECK',
    designation: 'Pitch Deck Specialist',
  },
  {
    id: 'mock-shugufi-khan',
    fullName: 'Shugufi Khan',
    email: 'shugufi.khan@corporatemart.com',
    phone: '9315511684',
    sectorId: 'PITCH_DECK',
    designation: 'Pitch Deck Specialist',
  },
  {
    id: 'mock-mohammad-adil',
    fullName: 'Mohammad Adil',
    email: 'mohammad.adil@corporatemart.com',
    phone: '8595944362',
    sectorId: 'PITCH_DECK',
    designation: 'Pitch Deck Specialist',
  },
  {
    id: 'mock-yash-dubey',
    fullName: 'Yash Dubey',
    email: 'yash.dubey@corporatemart.com',
    phone: '9516449229',
    sectorId: 'DIGITAL',
    designation: 'Digital Specialist',
  },
  {
    id: 'mock-karmrajsinh-vaghela',
    fullName: 'Karmrajsinh Vaghela',
    email: 'karmrajsinh.vaghela@corporatemart.com',
    phone: '9662659793',
    sectorId: 'DIGITAL',
    designation: 'Digital Specialist',
  },
  {
    id: 'mock-kuldeep',
    fullName: 'Kuldeep',
    email: 'kuldeep@internal.corporatemart.com',
    phone: '',
    sectorId: 'OTHER',
    designation: 'Application (Managed by Operation Manager)',
    isManagerHandled: true,
  },
  {
    id: 'mock-rahul',
    fullName: 'Rahul',
    email: 'rahul@internal.corporatemart.com',
    phone: '',
    sectorId: 'OTHER',
    designation: 'Application (Managed by Operation Manager)',
    isManagerHandled: true,
  },
  {
    id: 'mock-nirav',
    fullName: 'Nirav',
    email: 'nirav@internal.corporatemart.com',
    phone: '',
    sectorId: 'OTHER',
    designation: 'Application (Managed by Operation Manager)',
    isManagerHandled: true,
  },
  {
    id: 'mock-sourav',
    fullName: 'Sourav',
    email: 'sourav@internal.corporatemart.com',
    phone: '',
    sectorId: 'OTHER',
    designation: 'Application (Managed by Operation Manager)',
    isManagerHandled: true,
  },
  {
    id: 'mock-shivram',
    fullName: 'Shivram',
    email: 'shivram@internal.corporatemart.com',
    phone: '',
    sectorId: 'OTHER',
    designation: 'Application (Managed by Operation Manager)',
    isManagerHandled: true,
  },
];

// -----------------------------------------------------------------------------
// CATEGORIZED DOSSIER & PAYMENT TRANCHES VIEW COMPONENT
// -----------------------------------------------------------------------------
function DealDossierDocumentsView({ deal, isManager, onPreview, onDelete }) {
  if (!deal) return null;

  const totalAmount = Number(deal.totalAmount || 0);
  const amountReceived = Number(deal.amountReceived || 0);
  const pendingAmount = Math.max(0, totalAmount - amountReceived);

  const docs = deal.documents || [];
  const payments = deal.payments || [];

  // Group documents by category
  const paymentDocs = docs.filter((d) => d.documentType === 'PAYMENT_PROOF');
  const kycDocs = docs.filter(
    (d) =>
      d.documentType?.startsWith('KYC_') ||
      d.documentType === 'INCORPORATION_FORM' ||
      d.documentType === 'DIRECTOR_ID'
  );
  const legalDocs = docs.filter(
    (d) => d.documentType === 'LEGAL_AGREEMENT' || d.documentType === 'SERVICE_AGREEMENT'
  );
  const deliverableDocs = docs.filter(
    (d) =>
      d.documentType === 'FINAL_DELIVERABLE_CERTIFICATE' ||
      d.documentType === 'DELIVERABLE_CERTIFICATE' ||
      d.documentType === 'GOVT_FILING_CHALLAN' ||
      d.documentType === 'MCA_FORM'
  );
  const otherDocs = docs.filter(
    (d) =>
      d.documentType !== 'PAYMENT_PROOF' &&
      !d.documentType?.startsWith('KYC_') &&
      d.documentType !== 'INCORPORATION_FORM' &&
      d.documentType !== 'DIRECTOR_ID' &&
      d.documentType !== 'LEGAL_AGREEMENT' &&
      d.documentType !== 'SERVICE_AGREEMENT' &&
      d.documentType !== 'FINAL_DELIVERABLE_CERTIFICATE' &&
      d.documentType !== 'DELIVERABLE_CERTIFICATE' &&
      d.documentType !== 'GOVT_FILING_CHALLAN' &&
      d.documentType !== 'MCA_FORM'
  );

  const renderDocCard = (doc) => {
    const isPaymentProofVerified = (() => {
      if (doc.documentType !== 'PAYMENT_PROOF') return false;
      const verifiedPayments = payments.filter((p) => p.status === 'VERIFIED');
      if (verifiedPayments.length === 0) return false;
      if (payments.length > 0 && payments.every((p) => p.status === 'VERIFIED')) return true;
      const paymentProofDocs = docs.filter((d) => d.documentType === 'PAYMENT_PROOF');
      const docIdx = paymentProofDocs.findIndex((d) => d.id === doc.id);
      if (docIdx !== -1 && docIdx < verifiedPayments.length) return true;
      return verifiedPayments.some((p) => {
        if (p.paymentProofUrl && p.paymentProofUrl === doc.fileUrl) return true;
        if (p.transactionReference && doc.title && doc.title.toLowerCase().includes(p.transactionReference.toLowerCase())) return true;
        if (!doc.title) return false;
        const tLower = doc.title.toLowerCase();
        const trNum = String(p.trancheNumber || '');
        return (
          (trNum && (
            tLower.includes('tranche #' + trNum) ||
            tLower.includes('tranche ' + trNum) ||
            tLower.includes('tranche-' + trNum) ||
            tLower.includes('tranche_' + trNum) ||
            tLower.includes('tranche' + trNum) ||
            tLower.includes('#' + trNum)
          )) ||
          (p.trancheNumber === 1 && !tLower.includes('tranche'))
        );
      });
    })();
    const isDocVerified = Boolean(doc.isVerified || isPaymentProofVerified);

    return (
      <div
        key={doc.id}
        className="p-3 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs transition shadow-2xs"
      >
        <div className="flex items-center space-x-2.5 truncate mr-2">
          <div className="p-2 bg-slate-50 border border-slate-200 text-slate-700 rounded-lg shadow-2xs flex-shrink-0">
            <FileText className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="truncate">
            <div className="font-semibold text-slate-900 truncate" title={doc.title}>
              {doc.title}
            </div>
            <div className="text-[10px] text-slate-500 font-mono mt-0.5 truncate flex items-center gap-1.5 flex-wrap">
              <span className="px-1.5 py-0.2 rounded font-sans font-bold bg-slate-100 text-slate-700 border border-slate-200">
                {doc.documentType}
              </span>
              {doc.fileSize && <span>{(doc.fileSize / 1024).toFixed(0)} KB</span>}
              {isDocVerified && (
                <span className="text-emerald-700 font-bold font-sans whitespace-nowrap flex items-center gap-0.5">
                  <Check className="w-3 h-3 text-emerald-600" /> Verified
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={() => onPreview(doc.id)}
            className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 rounded-md border border-slate-300 text-xs font-semibold flex items-center gap-1 transition shadow-xs cursor-pointer"
            title="Preview Document"
          >
            <Eye className="w-3.5 h-3.5" /> Preview
          </button>
          {!isManager && (
            <button
              type="button"
              onClick={() => onDelete(doc.id, doc.title)}
              className="p-1 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
              title="Delete Document"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* 1. PAYMENT TRANCHES & FINANCIAL SETTLEMENT */}
      <div className="p-4 bg-slate-50/90 border border-slate-200 rounded-xl space-y-3.5">
        {/* Financial Summary Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-emerald-600" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Payment Tranches & Settlement
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 font-medium text-slate-700 shadow-2xs">
              Total Deal: <strong className="text-slate-900 font-bold">₹{totalAmount.toLocaleString('en-IN')}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 font-medium text-emerald-800 shadow-2xs">
              Received: <strong className="font-bold">₹{amountReceived.toLocaleString('en-IN')}</strong>
            </span>
            <span
              className={`px-2.5 py-1 rounded-md border font-medium shadow-2xs ${pendingAmount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900 font-bold'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
                }`}
            >
              Pending: <strong className={pendingAmount > 0 ? 'text-amber-700' : 'text-slate-700'}>
                ₹{pendingAmount.toLocaleString('en-IN')}
              </strong>
            </span>
          </div>
        </div>

        {/* Tranche Cards */}
        <div className="space-y-2.5">
          {payments.length === 0 ? (
            <div className="p-4 bg-white border border-slate-200 rounded-lg text-center text-xs text-slate-500">
              No payment tranches recorded yet.
            </div>
          ) : (
            payments
              .slice()
              .sort((a, b) => (a.trancheNumber || 1) - (b.trancheNumber || 1))
              .map((p) => {
                const isVerified = p.status === 'VERIFIED';
                const isRejected = p.status === 'REJECTED';
                const matchingDoc = docs.find(
                  (d) =>
                    d.documentType === 'PAYMENT_PROOF' &&
                    ((p.paymentProofUrl && d.fileUrl === p.paymentProofUrl) ||
                      (p.transactionReference && d.title?.toLowerCase().includes(p.transactionReference.toLowerCase())) ||
                      (p.trancheNumber && d.title?.toLowerCase().includes('tranche #' + p.trancheNumber)) ||
                      (p.trancheNumber === 1 && !d.title?.toLowerCase().includes('tranche')))
                );

                return (
                  <div
                    key={p.id}
                    className={`p-3.5 rounded-xl border transition ${isVerified
                        ? 'bg-emerald-50/80 border-emerald-300 shadow-2xs'
                        : isRejected
                          ? 'bg-rose-50/60 border-rose-200'
                          : 'bg-amber-50/60 border-amber-200'
                      }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">
                            Tranche #{p.trancheNumber}: ₹{Number(p.amount || 0).toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {p.paymentMode}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border shadow-xs ${isVerified
                                ? 'bg-emerald-700 text-white border-emerald-800'
                                : isRejected
                                  ? 'bg-rose-700 text-white border-rose-800'
                                  : 'bg-amber-100 text-amber-900 border-amber-300'
                              }`}
                          >
                            {isVerified ? '✓ VERIFIED' : p.status ? p.status.replace(/_/g, ' ') : 'PENDING'}
                          </span>
                        </div>

                        <div className="text-xs text-slate-500 font-mono mt-1 space-y-0.5">
                          <div>
                            {p.transactionReference && (
                              <span>Ref / UTR: <strong className="text-slate-800">{p.transactionReference}</strong> • </span>
                            )}
                            <span>Date: {p.paymentDate ? new Date(p.paymentDate).toLocaleDateString('en-IN') : 'N/A'}</span>
                            {p.accountName && (
                              <span className="ml-2 font-sans font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded text-[11px] border border-slate-200">
                                Bank: {p.accountName}
                              </span>
                            )}
                            {p.paymentMode === 'CASH' && p.cashCollectorName && (
                              <span className="ml-2 font-sans font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded text-[11px] border border-amber-200">
                                Cash Collected By: {p.cashCollectorName}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0 self-start sm:self-auto">
                        {matchingDoc ? (
                          <button
                            type="button"
                            onClick={() => onPreview(matchingDoc.id)}
                            className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 rounded-md border border-slate-300 text-xs font-semibold flex items-center gap-1 transition shadow-xs cursor-pointer"
                            title="Preview Proof Slip"
                          >
                            <Eye className="w-3.5 h-3.5 text-indigo-600" />
                            <span>View Proof Slip</span>
                          </button>
                        ) : p.paymentProofUrl ? (
                          <span className="text-[11px] text-slate-400 italic">Proof on File</span>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">No slip attached</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
          )}

          {/* Pending Balance Tranche Notice */}
          {pendingAmount > 0 ? (
            <div className="p-3 bg-amber-50/90 border border-amber-300 rounded-xl flex items-center justify-between text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <div>
                  <span className="font-bold">Pending Balance Tranche: ₹{pendingAmount.toLocaleString('en-IN')}</span>
                  <p className="text-[11px] text-amber-700 mt-0.5">
                    Remaining balance to be collected and verified before final stage closure.
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white text-amber-800 border border-amber-300">
                Pending
              </span>
            </div>
          ) : (
            <div className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span className="font-semibold">All payment tranches verified — Deal balance is fully cleared (₹0 pending).</span>
            </div>
          )}
        </div>
      </div>

      {/* 2. KYC & CLIENT IDENTIFICATION */}
      <div className="space-y-2">
        <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-indigo-600" /> KYC & Identification Documents ({kycDocs.length})
          </h5>
          <span className="text-[10px] text-slate-500 font-medium">PAN, Aadhaar, DIN & Forms</span>
        </div>
        {kycDocs.length === 0 ? (
          <div className="p-4 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-400">
            No KYC documents attached.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {kycDocs.map(renderDocCard)}
          </div>
        )}
      </div>

      {/* 3. LEGAL AGREEMENTS & MANDATES */}
      <div className="space-y-2">
        <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-sky-600" /> Legal Agreements & Mandates ({legalDocs.length})
          </h5>
          <span className="text-[10px] text-slate-500 font-medium">Service Agreements & POA</span>
        </div>
        {legalDocs.length === 0 ? (
          <div className="p-4 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-400">
            No legal agreements attached.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {legalDocs.map(renderDocCard)}
          </div>
        )}
      </div>

      {/* 5. ADDITIONAL ATTACHMENTS (IF ANY) */}
      {otherDocs.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5 text-slate-500" /> Additional Attachments ({otherDocs.length})
            </h5>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {otherDocs.map(renderDocCard)}
          </div>
        </div>
      )}
    </div>
  );
}

export default function OperationsWorkbench({ currentUser, opsTab, onOpsTabChange, onRefreshParent, onOpenDossier }) {
  // Role Detection: Manager (Vikram Singh / Admin) vs Execution Specialist (Priya, Amit, Rahul, etc.)
  const isManager = Boolean(
    currentUser?.role === 'ADMIN' ||
    currentUser?.email === 'ops@corporatemart.com' ||
    (currentUser?.fullName || '').toLowerCase().includes('manager')
  );

  // Navigation Tabs:
  // Manager: 'allocation' | 'team' | 'dossier'
  // Specialist: 'my_tasks' (Unified Tasks & Dossier) | 'pool'
  const [activeTab, setActiveTab] = useState(
    opsTab || (isManager ? 'allocation' : 'my_tasks')
  );

  useEffect(() => {
    if (opsTab && opsTab !== activeTab) {
      setActiveTab(opsTab);
    }
  }, [opsTab]);

  useEffect(() => {
    if (isManager) {
      if (activeTab === 'pool' || activeTab === 'my_tasks') setActiveTab('allocation');
    } else {
      if (activeTab === 'allocation' || activeTab === 'team' || activeTab === 'dossier') setActiveTab('my_tasks');
    }
  }, [isManager, currentUser?.id, currentUser?.email]);

  const [deals, setDeals] = useState([]);
  const [opsTeam, setOpsTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [deliverableFile, setDeliverableFile] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Specialist Unified Workspace & Files State
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [viewMode, setViewMode] = useState('workspace'); // 'workspace' | 'table'
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [uploadDocType, setUploadDocType] = useState('INCORPORATION_FORM');
  const [uploadDocTitle, setUploadDocTitle] = useState('');
  const [uploadDocFile, setUploadDocFile] = useState(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [isEmailingCerts, setIsEmailingCerts] = useState(false);
  const [rejectModalDeal, setRejectModalDeal] = useState(null);
  const [rejectNotes, setRejectNotes] = useState('');
  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  // Dynamic Deliverable Input Slots (default: 1 slot)
  const [deliverableSlots, setDeliverableSlots] = useState([
    { id: 1, file: null, title: '' },
  ]);

  // Staged Milestone Status Map (tracks milestone set to COMPLETED before deliverable upload & submission)
  const [milestoneStatusMap, setMilestoneStatusMap] = useState({});
  const [overdueReasonMap, setOverdueReasonMap] = useState({}); // serviceId -> reason string
  const [overdueReasonModal, setOverdueReasonModal] = useState(null); // { dealId, serviceId, serviceName, dealCode, deadline }
  const [overdueReasonInput, setOverdueReasonInput] = useState('');
  const [dismissedOverdueReasonIds, setDismissedOverdueReasonIds] = useState(() => {
    try {
      const raw = localStorage.getItem('cm_ops_mgr_seen_overdue_reasons');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const extractOverdueReason = (notes) => {
    const match = String(notes || '').match(/\[OVERDUE COMPLETION REASON\]:\s*([^\n]+)/i);
    return match ? match[1].trim() : '';
  };

  // Filters for Specialist & Manager
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSectorFilter, setSelectedSectorFilter] = useState('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('ACTIVE');
  const [selectedAssigneeFilter, setSelectedAssigneeFilter] = useState('ALL');
  const [selectedUrgencyFilter, setSelectedUrgencyFilter] = useState('ALL'); // 'ALL' | 'OVERDUE' | 'DUE_48H' | 'THIS_WEEK'
  const [selectedAllocationDate, setSelectedAllocationDate] = useState(''); // 'YYYY-MM-DD' allocation arrival date filter
  const [selectedAgeFilter, setSelectedAgeFilter] = useState('ALL'); // 'ALL' | '60_DAYS' | '90_DAYS'

  // Fetch Deals and Operations Users
  const fetchOpsData = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const [dealsRes, opsTeamRes, accountsTeamRes, bdmTeamRes, catalogRes] = await Promise.all([
        api.get('/deals', { params: { roleFilter: 'OPERATIONS', limit: 'all' } }),
        api.get('/users', { params: { role: 'OPERATIONS' } }),
        api.get('/users', { params: { role: 'ACCOUNTS' } }).catch(() => ({ data: { users: [] } })),
        api.get('/users', { params: { role: 'BDM' } }).catch(() => ({ data: { users: [] } })),
        api.get('/deals/services-catalog').catch(() => ({ data: { schemes: [] } })),
      ]);

      const liveSchemes = catalogRes?.data?.schemes || [];
      if (Array.isArray(liveSchemes) && liveSchemes.length > 0) {
        dynamicFundingSchemeSet.clear();
        liveSchemes.forEach((name) => {
          if (name) dynamicFundingSchemeSet.add(String(name).trim().toLowerCase());
        });
      }

      const fetchedDeals = dealsRes.data.deals || [];
      const dualOpsBdmUsers = (bdmTeamRes.data?.users || []).filter(
        (u) =>
          (u.email || '').toLowerCase().trim() === 'm.mahalakshmi@corporatemart.com' ||
          (u.fullName || '').toLowerCase().trim() === 'm mahalakshmi'
      );
      const fetchedTeam = [
        ...(opsTeamRes.data.users || []),
        ...(accountsTeamRes.data?.users || []),
        ...dualOpsBdmUsers,
      ];

      setDeals(fetchedDeals);

      // Merge real users with mock specialist metadata
      const combinedTeam = fetchedTeam.map((u) => {
        const specMeta = MOCK_TEAM_SPECIALISTS.find((s) => s.email === u.email);
        const isAccountsOps = u.role === 'ACCOUNTS';
        return {
          ...u,
          sectorId: specMeta?.sectorId || (isAccountsOps ? 'CERTIFICATION' : undefined),
          designation:
            specMeta?.designation ||
            (isAccountsOps ? 'Accounts & MSME/GST Operations' : u.role === 'OPERATIONS' ? 'Operations Specialist' : u.role),
        };
      });

      // Also map any inactive/manager-handled specialists already assigned on deals to their real DB id
      const assignedByEmail = new Map();
      fetchedDeals.forEach((d) => {
        (d.services || []).forEach((s) => {
          if (s.assignedOpsUser?.email && s.assignedOpsUserId) {
            assignedByEmail.set(s.assignedOpsUser.email.toLowerCase(), s.assignedOpsUser);
          }
        });
      });

      // If any specialist is not yet returned in fetchedTeam, add as fallback
      MOCK_TEAM_SPECIALISTS.forEach((spec) => {
        if (!combinedTeam.some((u) => u.email === spec.email || u.id === spec.id)) {
          const dbAssigned = assignedByEmail.get(spec.email.toLowerCase());
          combinedTeam.push(dbAssigned ? { ...spec, id: dbAssigned.id } : spec);
        }
      });
      setOpsTeam(combinedTeam);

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
      console.error('Failed to load operations data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOpsData();

    const handleGlobalRefresh = () => {
      fetchOpsData();
    };
    window.addEventListener('app_refresh_all', handleGlobalRefresh);
    return () => {
      window.removeEventListener('app_refresh_all', handleGlobalRefresh);
    };
  }, []);

  // ---------------------------------------------------------------------------
  // FLATTEN ALL SERVICES ACROSS ACTIVE DEALS FOR MANAGER ALLOCATION HUB
  // ---------------------------------------------------------------------------
  const allServices = useMemo(() => {
    const list = [];
    deals.forEach((d) => {
      (d.services || []).forEach((s) => {
        const sector = detectSector(s.serviceName);
        const targetDate = s.targetCompletionDate ? new Date(s.targetCompletionDate) : null;
        const now = new Date();
        const isOverdue = targetDate && targetDate < now && s.status !== 'COMPLETED';
        const diffMs = targetDate ? targetDate - now : null;
        const daysLeft = diffMs !== null ? Math.ceil(diffMs / (1000 * 60 * 60 * 24)) : null;

        let deadlineStatus = 'No Deadline';
        if (isOverdue) deadlineStatus = `Overdue by ${Math.abs(daysLeft)}d`;
        else if (daysLeft === 0) deadlineStatus = 'Due Today';
        else if (daysLeft === 1) deadlineStatus = 'Due Tomorrow';
        else if (daysLeft > 1) deadlineStatus = `${daysLeft} days left`;

        const allocationReceivedAt = d.operationsStartedAt || d.legalVerifiedAt || s.createdAt || d.createdAt;
        const allocationDateKey = allocationReceivedAt
          ? new Date(allocationReceivedAt).toLocaleDateString('en-CA')
          : '';
        const systemStartRaw = d.createdAt || d.client?.createdAt || s.createdAt;
        const systemAgeDays = systemStartRaw
          ? Math.max(0, Math.floor((now.getTime() - new Date(systemStartRaw).getTime()) / (1000 * 60 * 60 * 24)))
          : 0;
        const preCrmPayment = Array.isArray(d.payments)
          ? d.payments.find((p) => p.trancheNumber === 0)
          : null;

        list.push({
          ...s,
          dealId: d.id,
          dealCode: d.dealCode,
          dealStage: d.stage,
          isPreCrm: Boolean(preCrmPayment),
          preCrmAmount: Number(preCrmPayment?.amount || 0),
          companyName: d.client?.companyName || 'N/A',
          clientName: d.client?.clientName || 'N/A',
          clientPhone: d.client?.phone || 'N/A',
          sectorId: sector.id,
          sectorName: sector.name,
          sectorBadge: sector.badgeColor,
          isOverdue,
          daysLeft,
          deadlineStatus,
          allocationReceivedAt,
          allocationDateKey,
          systemAgeDays,
          deal: d,
        });
      });
    });
    return list;
  }, [deals]);

  // Detect specialist's core sector
  const specialistSector = useMemo(() => {
    if (isManager) return null;
    const name = currentUser?.fullName || '';
    const email = currentUser?.email || '';
    for (const sector of EXPERTISE_SECTORS) {
      if (
        sector.specialists.some(
          (s) =>
            name.toLowerCase().includes(s.toLowerCase().split(' ')[0]) ||
            email.toLowerCase().includes(s.toLowerCase().split(' ')[0])
        )
      ) {
        return sector;
      }
    }
    return EXPERTISE_SECTORS[0]; // Default to Certifications
  }, [currentUser, isManager]);

  // Helper: Detect whether a service is assigned to the current logged-in user (manager or specialist)
  const isServiceAssignedToManager = useCallback(
    (svc) => {
      if (!svc) return false;
      const managerHandledEmails = new Set(
        MOCK_TEAM_SPECIALISTS.filter((m) => m.isManagerHandled).map((m) => m.email.toLowerCase())
      );
      const isAssignedToManagerHandled =
        isManager &&
        ((svc.assignedOpsUser?.email && managerHandledEmails.has(svc.assignedOpsUser.email.toLowerCase())) ||
          (svc.assignedOpsUserId &&
            (opsTeam || []).some(
              (m) => m.id === svc.assignedOpsUserId && m.isManagerHandled
            )));

      return Boolean(
        isAssignedToManagerHandled ||
        (currentUser?.id && svc.assignedOpsUserId === currentUser.id) ||
        (currentUser?.email && svc.assignedOpsUser?.email === currentUser.email) ||
        (currentUser?.fullName && svc.assignedOpsUser?.fullName === currentUser.fullName) ||
        (svc.assignedOpsUserId && (opsTeam || []).some((m) => m.id === svc.assignedOpsUserId && (
          (currentUser?.email && m.email === currentUser.email) ||
          (currentUser?.fullName && m.fullName === currentUser.fullName) ||
          (isManager && m.email === 'ops@corporatemart.com')
        )))
      );
    },
    [currentUser, opsTeam, isManager]
  );

  const isCurrentUserKinjal = Boolean(
    !isManager &&
    ((currentUser?.email || '').toLowerCase().trim() === 'kinjal.pandya@corporatemart.com' ||
      (currentUser?.fullName || '').toLowerCase().includes('kinjal'))
  );

  // Specialist's / Manager's personal assigned services (plus Kinjal's completed Pitch Deck handovers)
  const myServices = useMemo(() => {
    const assigned = (allServices || []).filter(isServiceAssignedToManager);
    if (!isCurrentUserKinjal) return assigned;

    const assignedIds = new Set(assigned.map((s) => s.id));
    const kinjalCompleted = (allServices || [])
      .filter((s) => {
        if (assignedIds.has(s.id)) return false;
        const hasPitchNote = (s.notes || '').toLowerCase().includes('pitch deck is sent to client');
        const hasUploadedPitch =
          s.sectorId === 'PITCH_DECK' &&
          (s.deal?.documents || []).some(
            (doc) =>
              doc.documentType === 'FINAL_DELIVERABLE_CERTIFICATE' &&
              currentUser?.id &&
              doc.uploadedByUserId === currentUser.id
          );
        return hasPitchNote || hasUploadedPitch;
      })
      .map((s) => ({
        ...s,
        isKinjalCompletedHandover: true,
      }));

    return [...assigned, ...kinjalCompleted];
  }, [allServices, isServiceAssignedToManager, isCurrentUserKinjal, currentUser?.id]);

  const overdueMyServices = useMemo(() => {
    return (myServices || []).filter((s) => s.isOverdue && s.status !== 'COMPLETED' && !s.isKinjalCompletedHandover);
  }, [myServices]);

  const [showOverduePopup, setShowOverduePopup] = useState(false);
  const [dismissedOverdueSig, setDismissedOverdueSig] = useState(null);
  const overdueSignature = useMemo(
    () => overdueMyServices.map((s) => s.id).sort().join(','),
    [overdueMyServices]
  );

  useEffect(() => {
    setDismissedOverdueSig(null);
  }, [currentUser?.id, currentUser?.email]);

  const isDualOpsUser = Boolean(
    currentUser?.role === 'OPERATIONS' ||
    (currentUser?.role === 'BDM' &&
      ((currentUser?.email || '').toLowerCase().trim() === 'm.mahalakshmi@corporatemart.com' ||
        (currentUser?.fullName || '').toLowerCase().trim() === 'm mahalakshmi'))
  );

  useEffect(() => {
    if (isManager || loading || !isDualOpsUser || !overdueSignature) {
      if (isManager || !overdueSignature) setShowOverduePopup(false);
      return;
    }
    if (dismissedOverdueSig !== overdueSignature) {
      setShowOverduePopup(true);
    }
  }, [isManager, loading, isDualOpsUser, overdueSignature, dismissedOverdueSig]);

  const handleDismissOverduePopup = () => {
    setDismissedOverdueSig(overdueSignature);
    setShowOverduePopup(false);
  };

  // Deals containing only the Operations Manager's personal assigned services
  const managerPersonalDeals = useMemo(() => {
    return (deals || []).filter((d) => {
      return (d.services || []).some(isServiceAssignedToManager);
    });
  }, [deals, isServiceAssignedToManager]);

  const activeDossierDeal = useMemo(() => {
    if (managerPersonalDeals.length === 0) return null;
    if (!selectedDeal) return managerPersonalDeals[0] || null;
    return managerPersonalDeals.find((d) => d.id === selectedDeal.id) || managerPersonalDeals[0] || null;
  }, [selectedDeal, managerPersonalDeals]);

  const poolServices = useMemo(() => {
    return allServices.filter((s) => !s.assignedOpsUserId);
  }, [allServices]);

  const isMyServiceDone = (s) => Boolean(s?.status === 'COMPLETED' || s?.isKinjalCompletedHandover);

  // Filtered Services for Specialist Personal View
  const filteredMyServices = useMemo(() => {
    return myServices.filter((s) => {
      const statusUpper = (s.status || '').toUpperCase();
      const isDone = isMyServiceDone(s);

      // Only status === 'COMPLETED' (or Kinjal's completed handover) is completed and cleared.
      // APPROVED is authority approved but not completed, so it remains active.
      if (selectedStatusFilter === 'ACTIVE') {
        if (isDone) return false;
      } else if (selectedStatusFilter === 'COMPLETED') {
        if (!isDone) return false;
      } else if (selectedStatusFilter === 'NOT_STARTED') {
        if (s.isKinjalCompletedHandover) return false;
        if (statusUpper !== 'PENDING' && statusUpper !== 'ASSIGNED' && statusUpper !== 'NOT_STARTED') return false;
      } else if (selectedStatusFilter !== 'ALL' && (s.isKinjalCompletedHandover || statusUpper !== selectedStatusFilter.toUpperCase())) {
        return false;
      }

      if (selectedUrgencyFilter === 'OVERDUE' && !s.isOverdue) return false;
      if (selectedUrgencyFilter === 'DUE_48H') {
        if (s.daysLeft === null || s.daysLeft < 0 || s.daysLeft > 2) return false;
      }
      if (selectedUrgencyFilter === 'THIS_WEEK') {
        if (s.daysLeft === null || s.daysLeft < 0 || s.daysLeft > 7) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchCode = (s.dealCode || '').toLowerCase().includes(q);
        const matchCompany = (s.companyName || '').toLowerCase().includes(q);
        const matchService = (s.serviceName || '').toLowerCase().includes(q);
        const matchSRN = (s.govApplicationNumber || '').toLowerCase().includes(q);
        if (!matchCode && !matchCompany && !matchService && !matchSRN) {
          return false;
        }
      }

      return true;
    });
  }, [myServices, selectedStatusFilter, selectedUrgencyFilter, searchQuery]);

  // Active Selected Task & Deal for the Unified Section
  const activeTask = useMemo(() => {
    if (filteredMyServices.length === 0) return null;
    if (selectedTaskId) {
      const found = filteredMyServices.find((s) => s.id === selectedTaskId);
      if (found) return found;
    }
    return filteredMyServices[0];
  }, [filteredMyServices, selectedTaskId]);

  const activeDeal = useMemo(() => {
    if (activeTask?.dealId) {
      return deals.find((d) => d.id === activeTask.dealId) || activeTask.deal || null;
    }
    return selectedDeal || deals[0] || null;
  }, [activeTask, deals, selectedDeal]);

  // Active Desk Service Milestone & Lock State
  const isServiceLocked = activeTask?.status === 'COMPLETED' || Boolean(activeTask?.isKinjalCompletedHandover);
  const currentMilestone = activeTask
    ? milestoneStatusMap[activeTask.id] || activeTask.status || 'PENDING'
    : 'PENDING';
  const isMilestoneSetToComplete = currentMilestone === 'COMPLETED';

  const isKinjalUser = (u) =>
    Boolean(
      u &&
      ((u.email || '').toLowerCase().trim() === 'kinjal.pandya@corporatemart.com' ||
        (u.fullName || '').toLowerCase().includes('kinjal'))
    );

  const kinjalUserIds = useMemo(() => {
    const ids = new Set();
    (opsTeam || []).forEach((m) => {
      if (isKinjalUser(m) && m.id) ids.add(m.id);
    });
    if (isKinjalUser(currentUser) && currentUser?.id) ids.add(currentUser.id);
    return ids;
  }, [opsTeam, currentUser]);

  const isKinjalHandoverService = (s) => {
    if (!s) return false;
    if ((s.notes || '').toLowerCase().includes('pitch deck is sent to client')) return true;
    if (s.sectorId === 'PITCH_DECK' && kinjalUserIds.size > 0) {
      return (s.deal?.documents || []).some(
        (doc) => doc.documentType === 'FINAL_DELIVERABLE_CERTIFICATE' && kinjalUserIds.has(doc.uploadedByUserId)
      );
    }
    return false;
  };

  // Filtered Services for Manager View
  const filteredServices = useMemo(() => {
    return allServices.filter((s) => {
      if (selectedSectorFilter !== 'ALL' && s.sectorId !== selectedSectorFilter) return false;

      // Status Filter: ACTIVE by default removes completed services from active allocation table,
      // while keeping Kinjal's pitch-deck handovers visible for re-allocation AND in Completed.
      const statusUpper = (s.status || '').toUpperCase();
      if (selectedStatusFilter === 'ACTIVE') {
        if (statusUpper === 'COMPLETED') return false;
      } else if (selectedStatusFilter === 'COMPLETED') {
        if (statusUpper !== 'COMPLETED' && !isKinjalHandoverService(s)) return false;
      } else if (selectedStatusFilter === 'NOT_STARTED') {
        if (statusUpper !== 'PENDING' && statusUpper !== 'ASSIGNED' && statusUpper !== 'NOT_STARTED') return false;
      } else if (selectedStatusFilter !== 'ALL' && statusUpper !== selectedStatusFilter.toUpperCase()) {
        return false;
      }

      // Assignee Filter (in Completed tab, match whoever completed it, including Kinjal's pitch-deck handovers)
      if (selectedAssigneeFilter === 'UNASSIGNED') {
        if (s.assignedOpsUserId) return false;
      } else if (selectedAssigneeFilter === 'MY_TASKS') {
        if (s.assignedOpsUserId !== currentUser?.id) return false;
      } else if (selectedAssigneeFilter !== 'ALL') {
        if (selectedStatusFilter === 'COMPLETED') {
          const selectedMember = (opsTeam || []).find((m) => m.id === selectedAssigneeFilter);
          const isSelectedKinjal = isKinjalUser(selectedMember);
          if (isSelectedKinjal) {
            if (
              !(statusUpper === 'COMPLETED' && s.assignedOpsUserId === selectedAssigneeFilter) &&
              !isKinjalHandoverService(s)
            ) {
              return false;
            }
          } else {
            if (statusUpper !== 'COMPLETED' || s.assignedOpsUserId !== selectedAssigneeFilter) {
              return false;
            }
          }
        } else if (s.assignedOpsUserId !== selectedAssigneeFilter) {
          return false;
        }
      }

      // Urgency Filter
      if (selectedUrgencyFilter === 'OVERDUE' && !s.isOverdue) return false;
      if (selectedUrgencyFilter === 'DUE_48H') {
        if (s.daysLeft === null || s.daysLeft < 0 || s.daysLeft > 2) return false;
      }
      if (selectedUrgencyFilter === 'THIS_WEEK') {
        if (s.daysLeft === null || s.daysLeft < 0 || s.daysLeft > 7) return false;
      }

      // Allocation Arrival Date Filter
      if (selectedAllocationDate && s.allocationDateKey !== selectedAllocationDate) {
        return false;
      }

      // Company System Age Filter (60+ / 90+ Days Old)
      if (selectedAgeFilter === '60_DAYS' && (s.systemAgeDays || 0) < 60) {
        return false;
      }
      if (selectedAgeFilter === '90_DAYS' && (s.systemAgeDays || 0) < 90) {
        return false;
      }

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchCode = (s.dealCode || '').toLowerCase().includes(q);
        const matchCompany = (s.companyName || '').toLowerCase().includes(q);
        const matchService = (s.serviceName || '').toLowerCase().includes(q);
        const matchSRN = (s.govApplicationNumber || '').toLowerCase().includes(q);
        const matchAssignee = (s.assignedOpsUser?.fullName || '').toLowerCase().includes(q);
        if (!matchCode && !matchCompany && !matchService && !matchSRN && !matchAssignee) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      const aUnassigned = !a.assignedOpsUserId ? 0 : 1;
      const bUnassigned = !b.assignedOpsUserId ? 0 : 1;
      return aUnassigned - bUnassigned;
    });
  }, [allServices, opsTeam, selectedSectorFilter, selectedStatusFilter, selectedAssigneeFilter, selectedUrgencyFilter, selectedAllocationDate, selectedAgeFilter, searchQuery, currentUser]);

  // ---------------------------------------------------------------------------
  // TEAM CAPACITY & WORKLOAD METRICS
  // ---------------------------------------------------------------------------
  const teamWorkload = useMemo(() => {
    return opsTeam.map((member) => {
      const assigned = allServices.filter(
        (s) => s.assignedOpsUserId === member.id || (member.email && s.assignedOpsUser?.email === member.email)
      );
      const assignedIds = new Set(assigned.map((s) => s.id));
      const kinjalExtraCompleted = isKinjalUser(member)
        ? allServices.filter((s) => !assignedIds.has(s.id) && isKinjalHandoverService(s))
        : [];
      const inProgress = assigned.filter((s) => ['IN_PROGRESS', 'DRAFT_SHARED', 'GOVT_SUBMITTED', 'QUERY_RAISED', 'APPROVED'].includes(s.status));
      const hold = assigned.filter((s) => s.status === 'HOLD');
      const completed = [
        ...assigned.filter((s) => s.status === 'COMPLETED' || (isKinjalUser(member) && isKinjalHandoverService(s))),
        ...kinjalExtraCompleted,
      ];
      const overdue = assigned.filter((s) => s.isOverdue && s.status !== 'HOLD');
      const totalAssignedCount = assigned.length + kinjalExtraCompleted.length;
      const countableTotalCount = Math.max(0, totalAssignedCount - hold.length);
      const completionRate = countableTotalCount > 0 ? Math.round((completed.length / countableTotalCount) * 100) : 0;

      // Find matching sector for this member
      const matchingSector = EXPERTISE_SECTORS.find((sec) =>
        sec.specialists?.some((name) => (member.fullName || '').includes(name.split(' ')[0]))
      ) || EXPERTISE_SECTORS[0];

      return {
        ...member,
        sectorName: member.isManagerHandled ? 'Application' : matchingSector.name,
        badgeColor: matchingSector.badgeColor,
        totalAssigned: totalAssignedCount,
        inProgress: inProgress.length,
        completed: completed.length,
        overdue: overdue.length,
        completionRate,
        tasks: [...assigned, ...kinjalExtraCompleted],
      };
    });
  }, [opsTeam, allServices, kinjalUserIds]);

  // ---------------------------------------------------------------------------
  // SERVICE & MILESTONE UPDATE HANDLERS
  // ---------------------------------------------------------------------------
  const handleUpdateService = async (dealId, serviceId, updates) => {
    try {
      const svc = allServices.find((s) => s.id === serviceId);

      // Requirement 3: Once a service is completed, it cannot be changed or edited again
      if (svc?.status === 'COMPLETED') {
        toast.warning(
          'This service has already been completed and is permanently locked. It cannot be edited or modified again.',
          'Service Locked'
        );
        setFeedback({
          type: 'warning',
          message: 'This service has already been completed and is locked. Completed services cannot be edited.',
        });
        return;
      }

      // Requirement: When marking a service as COMPLETED
      if (updates.status === 'COMPLETED') {
        const deal = (deals || []).find((d) => d.id === dealId) || activeDeal || selectedDeal;

        const totalAmt = Math.round(Number(deal?.totalAmount || 0));
        const receivedAmt = Math.round(Number(deal?.amountReceived || 0));
        const pendingAmt = Math.max(0, Math.round(Number(deal?.pendingAmount ?? (totalAmt - receivedAmt))));
        const hasUnverified = (deal?.payments || []).some((p) => p.status !== 'VERIFIED');
        if (!isCurrentUserKinjal && (pendingAmt > 0 || hasUnverified || !deal?.isAccountsVerified)) {
          toast.error(
            `Service cannot be marked as COMPLETED until full payment is received and verified by Accounts (Pending: ₹${pendingAmt.toLocaleString('en-IN')}).`,
            'Full Payment Required'
          );
          setFeedback({
            type: 'error',
            message: `Service cannot be marked as COMPLETED until full payment is received and verified by Accounts (Pending: ₹${pendingAmt.toLocaleString('en-IN')}).`,
          });
          return;
        }

        // Requirement: If deliverable not submitted, service cannot complete (except DSC-only services)
        const docs = deal?.documents || [];
        const hasDeliverable = docs.some(
          (d) =>
            d.documentType === 'FINAL_DELIVERABLE_CERTIFICATE' ||
            d.documentType === 'DELIVERABLE_CERTIFICATE' ||
            d.title?.toLowerCase().includes('deliverable') ||
            d.title?.toLowerCase().includes('certificate')
        );

        if (!isDscOnlyService(svc?.serviceName) && !hasDeliverable) {
          toast.error(
            'Service cannot be completed because no deliverable certificate has been submitted yet. Please upload and submit the deliverable certificate first.',
            'Deliverable Required'
          );
          setFeedback({
            type: 'error',
            message: 'Service cannot be completed because no deliverable certificate has been submitted yet. Please upload and submit the filing deliverable certificate first.',
          });
          return;
        }
      }

      setActionLoading(true);
      await api.patch(`/deals/${dealId}/services/${serviceId}`, updates);
      if (updates.status === 'COMPLETED') {
        toast.success('Service marked as COMPLETED and locked! All filings and deliverables finalized.', 'Service Completed');
        setFeedback({
          type: 'success',
          message: 'Service marked as COMPLETED and locked! All filings and deliverables are finalized.',
        });
      } else {
        setFeedback({ type: 'success', message: 'Service task updated successfully.' });
      }
      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      const errMsg = err.response?.data?.error || 'Failed to update service.';
      toast.error(errMsg, 'Update Failed');
      setFeedback({ type: 'error', message: errMsg });
    } finally {
      setActionLoading(false);
    }
  };

  const handleSelfAssignService = async (dealId, serviceId) => {
    if (!currentUser?.id) return;
    await handleUpdateService(dealId, serviceId, {
      assignedOpsUserId: currentUser.id,
      status: 'IN_PROGRESS',
    });
    setFeedback({ type: 'success', message: 'Service task assigned to you.' });
  };

  const handleAssignDealLead = async (targetUserId) => {
    if (!selectedDeal) return;
    try {
      setActionLoading(true);
      const res = await api.patch(`/deals/${selectedDeal.id}/assign`, {
        department: 'OPERATIONS',
        userId: targetUserId || null,
      });
      setFeedback({ type: 'success', message: res.data.message });
      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Assignment failed.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCompleteService = async (dealTarget) => {
    const target = dealTarget || selectedDeal;
    if (!target) return;

    // A deal is not self-completable: all individual services must be completed first
    const incompleteServices = (target.services || []).filter((s) => s.status !== 'COMPLETED');
    if (incompleteServices.length > 0) {
      setFeedback({
        type: 'error',
        message: `Cannot complete deal. All ${target.services?.length || 0} services must be completed by operations first (${incompleteServices.length} still in progress).`,
      });
      return;
    }

    try {
      setActionLoading(true);
      setFeedback(null);

      if (deliverableFile) {
        await uploadDealDocument({
          dealId: target.id,
          documentType: 'FINAL_DELIVERABLE_CERTIFICATE',
          title: `Final Deliverable Certificate - ${deliverableFile.name}`,
          file: deliverableFile,
        });
      }

      await api.post(`/deals/${target.id}/service-complete`, {
        outcomeNotes: 'All filings completed, government certificates generated and verified.',
      });

      setFeedback({ type: 'success', message: `Deal ${target.dealCode} marked as Service Completed (Stage 07)!` });
      setDeliverableFile(null);
      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Failed to complete service.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleEmailCertificatesToClient = async (dealTarget) => {
    const target = dealTarget || selectedDeal;
    if (!target || !target.client?.email) {
      setFeedback({ type: 'warning', message: 'No client email address configured for this deal.' });
      return;
    }
    try {
      setIsEmailingCerts(true);
      setFeedback(null);
      const svcNames = (target.services || []).map((s) => s.serviceName).filter(Boolean).join(', ') || 'Service';
      await api.post(`/deals/${target.id}/send-email-update`, {
        event: 'OPERATIONS_FINAL_DELIVERABLE',
        serviceName: svcNames,
        subject: `${svcNames} deliverables`,
        message: `We are pleased to deliver your official service certificate(s) and completion documents for ${target.client?.companyName || 'your company'}. Please find the official files attached to this notification for your compliance and regulatory records.`,
        stepCompleted: `Completed: ${svcNames}`,
        attachCertificates: true,
        hideNote: true,
      });
      setFeedback({
        type: 'success',
        message: `Service certificate email dispatched with attachment to ${target.client.email}!`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Failed to dispatch email with certificates.' });
    } finally {
      setIsEmailingCerts(false);
    }
  };

  const handleDeliverToClient = async (dealTarget) => {
    const target = dealTarget || selectedDeal;
    if (!target) return;
    try {
      setActionLoading(true);
      setFeedback(null);

      await api.post(`/deals/${target.id}/final-delivery`, {
        deliveryProof: 'Delivered via Email Portal & WhatsApp Notification',
      });

      setFeedback({ type: 'success', message: `Deliverables released to client (Stage 08)! Ready for RM Handover.` });
      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Delivery dispatch failed.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleReturnToBdm = async () => {
    if (!rejectModalDeal) return;
    if (!rejectNotes.trim()) {
      toast.warning('Please enter the discrepancy reason before returning to Legal.', 'Discrepancy Reason Required');
      return;
    }
    setRejectSubmitting(true);
    try {
      const res = await api.post(`/deals/${rejectModalDeal.id}/ops-reject`, {
        notes: rejectNotes.trim(),
      });
      toast.success(res.data?.message || 'File returned to Legal with discrepancy.', 'Returned to Legal');
      setFeedback({
        type: 'success',
        message: `${rejectModalDeal.dealCode} returned to Legal with discrepancy.`,
      });
      setRejectModalDeal(null);
      setRejectNotes('');
      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to return file to Legal.';
      toast.error(msg);
      setFeedback({ type: 'error', message: msg });
    } finally {
      setRejectSubmitting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // DELIVERABLE SLOTS & MULTI-DELIVERABLE HANDLERS
  // ---------------------------------------------------------------------------
  const handleMilestoneStatusChange = async (dealId, serviceId, newStatus) => {
    const svc = allServices.find((s) => s.id === serviceId);
    if (svc?.status === 'COMPLETED') {
      toast.warning(
        'This service has already been completed and is permanently locked. It cannot be edited or modified again.',
        'Service Locked'
      );
      setFeedback({
        type: 'warning',
        message: 'This service has already been completed and is locked. Completed services cannot be edited.',
      });
      return;
    }

    if (newStatus === 'COMPLETED') {
      const deal = (deals || []).find((d) => d.id === dealId) || activeDeal || selectedDeal;
      const totalAmt = Math.round(Number(deal?.totalAmount || 0));
      const receivedAmt = Math.round(Number(deal?.amountReceived || 0));
      const pendingAmt = Math.max(0, Math.round(Number(deal?.pendingAmount ?? (totalAmt - receivedAmt))));
      const hasUnverified = (deal?.payments || []).some((p) => p.status !== 'VERIFIED');
      if (!isCurrentUserKinjal && (pendingAmt > 0 || hasUnverified || !deal?.isAccountsVerified)) {
        toast.error(
          `Cannot select COMPLETED until full payment is received and verified by Accounts (Pending: ₹${pendingAmt.toLocaleString('en-IN')}).`,
          'Full Payment Required'
        );
        setFeedback({
          type: 'error',
          message: `Cannot mark as COMPLETED until full payment is received and verified by Accounts (Pending: ₹${pendingAmt.toLocaleString('en-IN')}).`,
        });
        return;
      }

      const isSvcOverdue = Boolean(
        svc?.targetCompletionDate && new Date(svc.targetCompletionDate) < new Date()
      );
      if (isSvcOverdue && !overdueReasonMap[serviceId]) {
        setOverdueReasonInput('');
        setOverdueReasonModal({
          dealId,
          serviceId,
          serviceName: svc.serviceName,
          dealCode: deal?.dealCode || '',
          deadline: svc.targetCompletionDate,
        });
        return;
      }

      // Unlock deliverable submission gate
      setMilestoneStatusMap((prev) => ({ ...prev, [serviceId]: 'COMPLETED' }));
      toast.info(
        'Milestone status set to COMPLETED! Deliverable upload section is now unlocked. Please attach the deliverable certificate(s) and click "Upload & Submit Deliverable(s)" to finalize.',
        'Deliverables Unlocked'
      );
      setFeedback({
        type: 'success',
        message: 'Milestone set to COMPLETED. Deliverables upload is now open. Attach certificate(s) and click "Upload & Submit Deliverable(s)" to finalize.',
      });
    } else {
      // Revert or switch to another in-progress milestone
      setMilestoneStatusMap((prev) => {
        const next = { ...prev };
        delete next[serviceId];
        return next;
      });
      await handleUpdateService(dealId, serviceId, { status: newStatus });
    }
  };

  const handleAddDeliverableSlot = () => {
    if (activeTask?.status === 'COMPLETED') {
      toast.warning('This service has already been completed and is locked. No further deliverables can be added.', 'Service Locked');
      return;
    }
    setDeliverableSlots((prev) => [
      ...prev,
      { id: Date.now() + Math.random(), file: null, title: '' },
    ]);
  };

  const handleRemoveDeliverableSlot = (id) => {
    setDeliverableSlots((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((slot) => slot.id !== id);
    });
  };

  const handleUpdateDeliverableSlot = (id, field, value) => {
    setDeliverableSlots((prev) =>
      prev.map((slot) => (slot.id === id ? { ...slot, [field]: value } : slot))
    );
  };

  const handleCompleteDscService = async (dealId, serviceId) => {
    if (!dealId || !serviceId) return;

    const svc = allServices.find((s) => s.id === serviceId);
    if (svc?.status === 'COMPLETED') {
      toast.warning(
        'This service has already been completed and is locked.',
        'Service Locked'
      );
      return;
    }

    const currentMilestone = milestoneStatusMap[serviceId] || svc?.status;
    if (currentMilestone !== 'COMPLETED') {
      toast.error(
        'Milestone status must be set to COMPLETED before marking DSC as completed & sent.',
        'Milestone Incomplete'
      );
      return;
    }

    const targetDeal = (deals || []).find((d) => d.id === dealId) || activeDeal;
    const totalAmt = Math.round(Number(targetDeal?.totalAmount || 0));
    const receivedAmt = Math.round(Number(targetDeal?.amountReceived || 0));
    const pendingAmt = Math.max(0, Math.round(Number(targetDeal?.pendingAmount ?? (totalAmt - receivedAmt))));
    const hasUnverified = (targetDeal?.payments || []).some((p) => p.status !== 'VERIFIED');
    if (pendingAmt > 0 || hasUnverified || !targetDeal?.isAccountsVerified) {
      toast.error(
        `Service cannot be marked as COMPLETED until full payment is received and verified by Accounts (Pending: ₹${pendingAmt.toLocaleString('en-IN')}).`,
        'Full Payment Required'
      );
      return;
    }

    try {
      setIsUploadingDoc(true);
      setFeedback(null);

      await api.patch(`/deals/${dealId}/services/${serviceId}`, {
        status: 'COMPLETED',
        completedAt: new Date().toISOString(),
        ...(overdueReasonMap[serviceId] ? { overdueReason: overdueReasonMap[serviceId] } : {}),
      });

      setOverdueReasonMap((prev) => {
        const next = { ...prev };
        delete next[serviceId];
        return next;
      });
      setMilestoneStatusMap((prev) => {
        const next = { ...prev };
        delete next[serviceId];
        return next;
      });

      // Automatically sync deal stage when all services are completed
      let dealAutoDelivered = false;
      try {
        const remainingIncomplete = (targetDeal?.services || []).filter(
          (s) => s.id !== serviceId && s.status !== 'COMPLETED'
        );
        if (remainingIncomplete.length === 0) {
          if (!targetDeal?.stage || targetDeal.stage === 'STAGE_06_OPERATIONS_PROCESSING') {
            await api.post(`/deals/${dealId}/service-complete`, {
              outcomeNotes: 'DSC completed and sent to client.',
              skipEmail: true,
            });
          }
          if (pendingAmt <= 0) {
            await api.post(`/deals/${dealId}/final-delivery`, {
              deliveryProof: 'DSC completed and sent to client.',
              skipEmail: true,
            });
            dealAutoDelivered = true;
          }
        }
      } catch (stageErr) {
        console.warn('Auto stage transition notice:', stageErr.response?.data?.error || stageErr.message);
      }

      toast.success(
        dealAutoDelivered
          ? 'DSC marked as Completed & Sent, and deal moved to Completed & Delivered!'
          : 'DSC marked as Completed & Sent!',
        'Completed & Sent'
      );
      setFeedback({
        type: 'success',
        message: dealAutoDelivered
          ? 'DSC marked as Completed & Sent, and deal moved to Completed & Delivered!'
          : 'DSC marked as Completed & Sent!',
      });

      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();

      setSelectedStatusFilter('COMPLETED');
      setSelectedTaskId(serviceId);
    } catch (err) {
      console.error('Complete DSC service error:', err);
      toast.error(err.response?.data?.error || 'Failed to mark DSC as completed & sent.', 'Completion Error');
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || 'Failed to mark DSC as completed & sent.',
      });
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleSubmitAllDeliverables = async (dealId, serviceId) => {
    if (!dealId || !serviceId) return;

    const svc = allServices.find((s) => s.id === serviceId);

    // Requirement 3: Once a service is completed, it cannot be changed or edited
    if (svc?.status === 'COMPLETED') {
      toast.warning(
        'This service has already been completed and is locked. Deliverables cannot be modified or re-submitted.',
        'Service Locked'
      );
      setFeedback({
        type: 'error',
        message: 'This service has already been completed and is locked. Deliverables cannot be modified.',
      });
      return;
    }

    const currentMilestone = milestoneStatusMap[serviceId] || svc?.status;
    if (currentMilestone !== 'COMPLETED') {
      toast.error(
        'Milestone status must be set to COMPLETED before submitting deliverables.',
        'Milestone Incomplete'
      );
      return;
    }

    const filesToUpload = deliverableSlots.filter((slot) => Boolean(slot.file));
    if (filesToUpload.length === 0) {
      toast.warning('Please select at least one deliverable file to submit.', 'No Files Selected');
      setFeedback({
        type: 'error',
        message: 'Please choose at least one deliverable file before submitting.',
      });
      return;
    }

    try {
      setIsUploadingDoc(true);
      setFeedback(null);

      // 1. Upload all deliverable files
      for (const slot of filesToUpload) {
        await uploadDealDocument({
          dealId,
          documentType: 'FINAL_DELIVERABLE_CERTIFICATE',
          title: slot.title?.trim() || `Deliverable Certificate - ${slot.file.name}`,
          file: slot.file,
        });
      }

      const isKinjalPandya =
        (currentUser?.email || '').toLowerCase().trim() === 'kinjal.pandya@corporatemart.com' ||
        (currentUser?.fullName || '').toLowerCase().includes('kinjal') ||
        (svc?.assignedOpsUser?.email || '').toLowerCase().trim() === 'kinjal.pandya@corporatemart.com' ||
        (svc?.assignedOpsUser?.fullName || '').toLowerCase().includes('kinjal');

      // 2. Mark service as officially COMPLETED (or return to Operation Manager if Kinjal Pandya)
      if (isKinjalPandya) {
        await api.patch(`/deals/${dealId}/services/${serviceId}`, {
          status: 'PENDING',
          assignedOpsUserId: null,
          notes: 'pitch deck is sent to client, ready for application',
        });
      } else {
        await api.patch(`/deals/${dealId}/services/${serviceId}`, {
          status: 'COMPLETED',
          completedAt: new Date().toISOString(),
          ...(overdueReasonMap[serviceId] ? { overdueReason: overdueReasonMap[serviceId] } : {}),
        });
      }

      setOverdueReasonMap((prev) => {
        const next = { ...prev };
        delete next[serviceId];
        return next;
      });
      // Clear staged milestone
      setMilestoneStatusMap((prev) => {
        const next = { ...prev };
        delete next[serviceId];
        return next;
      });

      // 3. Automatically dispatch deliverable certificate email to client ONLY if full payment is cleared
      const targetDeal = (deals || []).find((d) => d.id === dealId) || activeDeal;
      const pendingBal = Number(targetDeal?.pendingAmount || 0);
      if (pendingBal <= 0) {
        try {
          const clientEmail = targetDeal?.client?.email;
          if (clientEmail) {
            const currentServiceName = svc?.serviceName || 'Service';
            await api.post(`/deals/${dealId}/send-email-update`, {
              event: 'OPERATIONS_FINAL_DELIVERABLE',
              serviceName: currentServiceName,
              subject: `${currentServiceName} deliverables`,
              message: `We are pleased to inform you that your filing for "${currentServiceName}" has been completed, and the official deliverable certificate(s) have been generated. Please find the official deliverable document(s) attached to this email.`,
              stepCompleted: `Completed: ${currentServiceName}`,
              attachCertificates: true,
              hideNote: true,
            });
            toast.success(`Deliverable document(s) sent via email to ${clientEmail}!`, 'Email Sent');
          }
        } catch (emailErr) {
          console.warn('Auto deliverable email send error:', emailErr);
        }
      } else {
        toast.warning(
          `Deliverable uploaded & service completed, but client email delivery is locked until pending balance (₹${pendingBal.toLocaleString('en-IN')}) is cleared by Accounts.`,
          'Part-Payment Hold'
        );
      }

      // 4. Automatically mark deal stage as Completed (Stage 07) and Delivered (Stage 08) when all services are completed
      let dealAutoDelivered = false;
      if (!isKinjalPandya) {
        try {
          const remainingIncomplete = (targetDeal?.services || []).filter(
            (s) => s.id !== serviceId && s.status !== 'COMPLETED'
          );
          if (remainingIncomplete.length === 0) {
            if (!targetDeal?.stage || targetDeal.stage === 'STAGE_06_OPERATIONS_PROCESSING') {
              await api.post(`/deals/${dealId}/service-complete`, {
                outcomeNotes: 'All filings completed and deliverables submitted.',
                skipEmail: true,
              });
            }
            if (Number(targetDeal?.pendingAmount || 0) <= 0) {
              await api.post(`/deals/${dealId}/final-delivery`, {
                deliveryProof: 'Deliverables automatically dispatched via email upon milestone completion.',
                skipEmail: true,
              });
              dealAutoDelivered = true;
            }
          }
        } catch (stageErr) {
          console.warn('Auto stage transition notice:', stageErr.response?.data?.error || stageErr.message);
        }
      }

      if (isKinjalPandya) {
        toast.success(
          'Deliverable sent and application returned to Operation Manager: "pitch deck is sent to client, ready for application"',
          'Sent to Operation Manager'
        );
        setFeedback({
          type: 'success',
          message: 'Deliverable submitted & returned to Operation Manager with note: "pitch deck is sent to client, ready for application".',
        });
      } else {
        toast.success(
          dealAutoDelivered
            ? `Deliverable(s) submitted, delivered to client, and deal marked Completed & Delivered!`
            : `Successfully submitted ${filesToUpload.length} deliverable certificate(s) and completed service!`,
          dealAutoDelivered ? 'Completed & Delivered' : 'Service Completed'
        );
        setFeedback({
          type: 'success',
          message: dealAutoDelivered
            ? `Uploaded ${filesToUpload.length} deliverable certificate(s), emailed client, and marked deal as Completed & Delivered!`
            : `Successfully uploaded ${filesToUpload.length} deliverable certificate(s) and marked service as COMPLETED!`,
        });
      }

      // Reset to 1 default empty deliverable slot
      setDeliverableSlots([{ id: Date.now(), file: null, title: '' }]);
      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();

      // Automatically transition to the Complete section and select this completed filing
      setSelectedStatusFilter('COMPLETED');
      setSelectedTaskId(serviceId);
    } catch (err) {
      console.error('Submit deliverables error:', err);
      toast.error(err.response?.data?.error || 'Failed to submit deliverables.', 'Upload Error');
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || 'Failed to submit deliverables.',
      });
    } finally {
      setIsUploadingDoc(false);
    }
  };

  // ---------------------------------------------------------------------------
  // DOCUMENT VAULT & FILE ATTACHMENT HANDLERS
  // ---------------------------------------------------------------------------
  const handleDirectDeliverableUpload = async (dealId, fileOverride = null) => {
    const fileToUpload = fileOverride || deliverableFile;
    if (!dealId || !fileToUpload) return;
    try {
      setIsUploadingDoc(true);
      setFeedback(null);
      await uploadDealDocument({
        dealId,
        documentType: 'FINAL_DELIVERABLE_CERTIFICATE',
        title: `Final Deliverable Certificate - ${fileToUpload.name}`,
        file: fileToUpload,
      });
      setFeedback({ type: 'success', message: `Deliverable certificate "${fileToUpload.name}" attached successfully!` });
      setDeliverableFile(null);
      const fileInput = document.getElementById('deliverable-file-input');
      if (fileInput) fileInput.value = '';
      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || err.message || 'Failed to upload certificate.' });
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleUploadDocument = async (dealId) => {
    if (!dealId) {
      setFeedback({ type: 'error', message: 'No active deal selected to attach document.' });
      return;
    }
    if (!uploadDocFile) {
      setFeedback({ type: 'error', message: 'Please select a file to attach.' });
      return;
    }

    try {
      setIsUploadingDoc(true);
      setFeedback(null);
      await uploadDealDocument({
        dealId,
        documentType: uploadDocType || 'OTHER',
        title: uploadDocTitle.trim() || uploadDocFile.name,
        file: uploadDocFile,
      });

      setFeedback({ type: 'success', message: `File "${uploadDocFile.name}" attached successfully to deal dossier!` });
      setUploadDocFile(null);
      setUploadDocTitle('');
      const fileInput = document.getElementById('ops-doc-file-input');
      if (fileInput) fileInput.value = '';

      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || err.message || 'Failed to attach document.' });
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handlePreviewDocument = async (docId) => {
    try {
      const res = await api.get(`/documents/${docId}/signed-url`);
      setPreviewDoc(res.data);
    } catch (err) {
      setFeedback({ type: 'error', message: 'Failed to generate document preview link.' });
    }
  };

  const handleDeleteDocument = async (docId, docTitle) => {
    if (!window.confirm(`Are you sure you want to remove document "${docTitle}" from the deal dossier?`)) return;
    try {
      setActionLoading(true);
      await api.delete(`/documents/${docId}`);
      setFeedback({ type: 'success', message: 'Document removed from deal dossier.' });
      await fetchOpsData({ silent: true });
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Failed to delete document.' });
    } finally {
      setActionLoading(false);
    }
  };

  const hasDeliverable = selectedDeal?.documents?.some((d) => d.documentType === 'FINAL_DELIVERABLE_CERTIFICATE');
  const isPartPaymentPending = selectedDeal && Number(selectedDeal.pendingAmount) > 0;

  // Unassigned tasks count
  const unassignedCount = allServices.filter((s) => !s.assignedOpsUserId).length;
  const overdueCount = allServices.filter((s) => s.isOverdue).length;

  if (loading) {
    return (
      <PortalLoader
        title="Loading Operations Desk"
        subtitle="Fetching service filings, specialist assignments, and deadlines..."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. TOP HEADER & WORKBENCH VIEW SWITCHER */}
      <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2.5">
            <span className={`p-2 rounded-xl text-white shadow-xs ${isManager ? 'bg-slate-900' : 'bg-emerald-600'}`}>
              {isManager ? <Cog className="w-5 h-5" /> : <UserCheck className="w-5 h-5" />}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 tracking-tight">
                  {isManager ? 'Operations Command & Allocation Suite' : `Specialist Execution Desk — ${currentUser?.fullName || 'Filing Portal'}`}
                </h2>
                <span
                  className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full border ${isManager
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                >
                  {isManager ? 'Manager Portal' : specialistSector?.name || 'Specialist Desk'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {isManager
                  ? 'Allocate multi-deal services by team expertise, manage deadlines, self-execute filings, and export reports'
                  : `Focused compliance workspace for ${currentUser?.fullName}. Manage your assigned filings, update milestone SRN numbers, and claim pool tasks.`}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-stretch md:self-auto justify-end">
          {/* View Switcher Pills (Only for dual-role non-OPERATIONS users; OPERATIONS tabs live in left sidebar) */}
          {!isManager && currentUser?.role !== 'OPERATIONS' && (
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 self-stretch md:self-auto justify-center">
              <button
                onClick={() => setActiveTab('my_tasks')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${activeTab === 'my_tasks'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <Briefcase className="w-3.5 h-3.5 text-emerald-600" />
                <span>My Assigned Tasks & Deal Dossier</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-emerald-50 text-emerald-700">
                  {myServices.filter((s) => s.status !== 'COMPLETED').length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('pool')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${activeTab === 'pool'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <Layers className="w-3.5 h-3.5 text-amber-600" />
                <span>General Task Pool</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-amber-50 text-amber-700">
                  {poolServices.length}
                </span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const list = activeTab === 'pool'
                ? poolServices
                : isManager
                  ? services
                  : myServices;
              if (!list || list.length === 0) {
                toast.warning('No operations services available to export.');
                return;
              }
              const filename = activeTab === 'pool'
                ? 'Operations_General_Pool.xlsx'
                : isManager
                  ? 'Operations_Services_Allocation_Report.xlsx'
                  : 'My_Operations_Tasks.xlsx';
              exportOpsServicesToCsv(list, filename);
              toast.success('Operations report exported!');
            }}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center justify-between border ${feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
        >
          <span>{feedback.message}</span>
          <button onClick={() => setFeedback(null)} className="font-bold ml-2">✕</button>
        </div>
      )}

      {/* ----------------------------------------------------------------------- */}

      {/* ----------------------------------------------------------------------- */}
      {/* TAB: SPECIALIST MY ASSIGNED TASKS */}
      {/* ----------------------------------------------------------------------- */}
      {activeTab === 'my_tasks' && (
        <div className="space-y-4">
          {/* Top Specialist Personal Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div
              onClick={() => setSelectedStatusFilter('ACTIVE')}
              className={`p-3.5 rounded-xl border shadow-xs cursor-pointer transition ${selectedStatusFilter === 'ACTIVE'
                  ? 'bg-slate-50 border-slate-900 ring-1 ring-slate-900'
                  : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
            >
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                My Active Filings
              </span>
              <div className="text-xl font-extrabold text-slate-900 mt-0.5">
                {myServices.filter((s) => !isMyServiceDone(s)).length}{' '}
                <span className="text-xs font-normal text-slate-500">pending tasks</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Value: ₹{myServices.filter((s) => !isMyServiceDone(s)).reduce((sum, s) => sum + Number(s.serviceFee || 0), 0).toLocaleString('en-IN')}
              </div>
            </div>

            <div
              onClick={() => setSelectedStatusFilter('IN_PROGRESS')}
              className={`p-3.5 rounded-xl border shadow-xs cursor-pointer transition ${selectedStatusFilter === 'IN_PROGRESS'
                  ? 'bg-blue-50/50 border-blue-500 ring-1 ring-blue-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
            >
              <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider block">
                In Progress / Submitted
              </span>
              <div className="text-xl font-extrabold text-blue-600 mt-0.5">
                {myServices.filter((s) => !s.isKinjalCompletedHandover && ['IN_PROGRESS', 'DRAFT_SHARED', 'GOVT_SUBMITTED', 'QUERY_RAISED', 'APPROVED'].includes(s.status)).length}
              </div>
              <div className="text-[11px] text-blue-700/80 mt-1">
                Under active compliance
              </div>
            </div>

            <div
              onClick={() => setSelectedUrgencyFilter(selectedUrgencyFilter === 'OVERDUE' ? 'ALL' : 'OVERDUE')}
              className={`p-3.5 rounded-xl border shadow-xs cursor-pointer transition ${selectedUrgencyFilter === 'OVERDUE'
                  ? 'bg-rose-50/50 border-rose-500 ring-1 ring-rose-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
            >
              <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block">
                Overdue / Urgent
              </span>
              <div className="text-xl font-extrabold text-rose-600 mt-0.5">
                {myServices.filter((s) => s.isOverdue && !isMyServiceDone(s)).length}
              </div>
              <div className="text-[11px] text-rose-700/80 mt-1">
                Immediate Action Required
              </div>
            </div>

            <div
              onClick={() => setSelectedStatusFilter(selectedStatusFilter === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED')}
              className={`p-3.5 rounded-xl border shadow-xs cursor-pointer transition ${selectedStatusFilter === 'COMPLETED'
                  ? 'bg-emerald-50/50 border-emerald-500 ring-1 ring-emerald-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
            >
              <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
                Completed & Cleared
              </span>
              <div className="text-xl font-extrabold text-emerald-600 mt-0.5">
                {myServices.filter((s) => isMyServiceDone(s)).length}
              </div>
              <div className="text-[11px] text-emerald-700/80 mt-1">
                Removed from workspace
              </div>
            </div>
          </div>

          {/* Unified Controls: Search, Filters & View Mode Switcher */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search assigned tasks by deal code, company, or service..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-800 transition-colors"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 self-stretch md:self-auto justify-between sm:justify-end">
              <select
                value={selectedStatusFilter}
                onChange={(e) => setSelectedStatusFilter(e.target.value)}
                className="h-9 bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-xs text-slate-700 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-800 transition-colors"
              >
                <option value="ACTIVE">Active Tasks (In Workspace)</option>
                <option value="PENDING">Pending</option>
                <option value="IN_PROGRESS">Working on it</option>
                <option value="DRAFT_SHARED">Draft shared</option>
                <option value="HOLD">Hold</option>
                <option value="COMPLETED">Completed</option>
                <option value="ALL">All Statuses</option>
              </select>

              <select
                value={selectedUrgencyFilter}
                onChange={(e) => setSelectedUrgencyFilter(e.target.value)}
                className="h-9 bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-xs text-slate-700 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-800 transition-colors"
              >
                <option value="ALL">All Deadlines</option>
                <option value="OVERDUE">Overdue Only</option>
                <option value="DUE_48H">Due Next 48 Hours</option>
                <option value="THIS_WEEK">Due This Week</option>
              </select>

              {/* View Mode Toggle */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setViewMode('workspace')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${viewMode === 'workspace'
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                    }`}
                  title="Workspace View"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Workspace View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                    }`}
                  title="Table View"
                >
                  <List className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Table View</span>
                </button>
              </div>
            </div>
          </div>

          {/* VIEW MODE 1: UNIFIED WORKSPACE (SPLIT DESK) */}
          {viewMode === 'workspace' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[640px]">
              {/* LEFT COLUMN: Assigned Task Queue (4 cols) */}
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                      My Assigned Tasks ({filteredMyServices.length})
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Select a filing to manage dossier, documents, & status
                    </span>
                  </div>
                  <button
                    onClick={fetchOpsData}
                    className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1 font-medium px-2 py-1 rounded hover:bg-slate-200/60 transition"
                    title="Refresh tasks"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1.5 max-h-[750px]">
                  {filteredMyServices.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      No assigned filings found matching filters. Pick up tasks from the General Task Pool!
                    </div>
                  ) : (
                    filteredMyServices.map((svc) => {
                      const isSelected = activeTask?.id === svc.id;
                      const svcDeal = svc.deal || deals.find((d) => d.id === svc.dealId);
                      const docCount = svcDeal?.documents?.length || 0;
                      const isPreCrmSvc = Boolean(svc.isPreCrm || svcDeal?.payments?.some((p) => p.trancheNumber === 0));
                      const preCrmAmt = Number(svc.preCrmAmount || svcDeal?.payments?.find((p) => p.trancheNumber === 0)?.amount || 0);

                      return (
                        <div
                          key={svc.id}
                          onClick={() => setSelectedTaskId(svc.id)}
                          className={`p-3 rounded-xl cursor-pointer transition border text-left ${isPreCrmSvc
                              ? isSelected
                                ? 'bg-amber-50 border-amber-500 border-l-4 shadow-xs ring-1 ring-amber-500/40'
                                : 'bg-amber-50/70 border-amber-300 border-l-4 border-l-amber-500 hover:bg-amber-50'
                              : isSelected
                                ? 'bg-slate-50 border-slate-900 shadow-xs ring-1 ring-slate-900/20'
                                : 'bg-white border-slate-200/70 hover:bg-slate-50 hover:border-slate-300'
                            }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              <span className="font-mono text-[11px] font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                {svc.dealCode}
                              </span>
                              {isPreCrmSvc && (
                                <span
                                  className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                                  title={`Remaining Payment • Already Collected: ₹${Math.round(preCrmAmt).toLocaleString('en-IN')}`}
                                >
                                  Remaining Payment
                                </span>
                              )}
                            </div>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${svc.status === 'COMPLETED' || svc.status === 'APPROVED'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : svc.status === 'HOLD'
                                    ? 'bg-orange-50 text-orange-800 border-orange-200'
                                    : svc.status === 'DRAFT_SHARED'
                                      ? 'bg-sky-50 text-sky-800 border-sky-200'
                                      : svc.status === 'GOVT_SUBMITTED'
                                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                                        : svc.status === 'QUERY_RAISED'
                                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                                          : svc.status === 'IN_PROGRESS'
                                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                            >
                              {svc.status === 'IN_PROGRESS'
                                ? 'Working on it'
                                : svc.status === 'HOLD'
                                  ? 'Hold'
                                  : svc.status === 'DRAFT_SHARED'
                                    ? 'Draft shared'
                                    : svc.status === 'COMPLETED'
                                      ? 'Completed'
                                      : svc.status === 'PENDING'
                                        ? 'Pending'
                                        : svc.status?.replace(/_/g, ' ')}
                            </span>
                          </div>

                          <div className="font-bold text-slate-900 text-xs mt-1.5 truncate">
                            {svc.companyName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {svc.clientName} ({svc.clientPhone})
                          </div>

                          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-800 truncate max-w-[150px]">
                              {svc.serviceName}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold text-[10px] border ${svc.isOverdue
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : svc.daysLeft !== null && svc.daysLeft <= 2
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                            >
                              {svc.deadlineStatus}
                            </span>
                          </div>

                          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                            <span className="font-mono">SRN: {svc.govApplicationNumber || 'Pending'}</span>
                            <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                              <Paperclip className="w-3 h-3 text-slate-400" /> {docCount} {docCount === 1 ? 'file' : 'files'}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* RIGHT COLUMN: Unified Deal Dossier, Files, & Task Status Controls (8 cols) */}
              <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                {activeTask && activeDeal ? (
                  <div className="flex-1 overflow-y-auto p-5 space-y-5">
                    {/* WORKSPACE HEADER */}
                    <div
                      className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                        activeDeal.payments?.some((p) => p.trancheNumber === 0)
                          ? 'p-3.5 rounded-xl bg-amber-50/80 border border-amber-300 border-l-4 border-l-amber-500'
                          : 'pb-3.5 border-b border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-800 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200">
                            {activeDeal.dealCode}
                          </span>
                          {activeDeal.payments?.some((p) => p.trancheNumber === 0) && (
                            <span
                              className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                              title={`Remaining Payment • Already Collected: ₹${Math.round(Number(activeDeal.payments.find((p) => p.trancheNumber === 0)?.amount || 0)).toLocaleString('en-IN')}`}
                            >
                              Remaining Payment
                            </span>
                          )}
                          <h3 className="text-base font-bold text-slate-900">{activeDeal.client?.companyName || activeTask.companyName}</h3>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${activeTask.sectorBadge}`}>
                            {activeTask.sectorName}
                          </span>
                          {activeDeal.disbursementPercentage !== null &&
                            activeDeal.disbursementPercentage !== undefined &&
                            String(activeDeal.disbursementPercentage).trim() !== '' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-indigo-50 text-indigo-800 border-indigo-200">
                              Disbursement: {String(activeDeal.disbursementPercentage).trim()}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          Client: <strong className="text-slate-800">{activeDeal.client?.clientName}</strong> ({activeDeal.client?.phone}) • Email: <span className="font-mono">{activeDeal.client?.email || 'N/A'}</span>
                        </p>
                      </div>

                      <button
                        onClick={() => onOpenDossier(activeDeal.id)}
                        className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md border border-slate-300 flex items-center gap-1.5 transition shadow-xs whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" /> View Full Modal Dossier
                      </button>
                    </div>

                    {/* 1. MY ASSIGNED TASK STATUS & FILING MILESTONE CONTROLS */}
                    <div className="p-4 bg-slate-50/80 border border-slate-200 rounded-xl space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-bold text-slate-900">{activeTask.serviceName}</h4>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${activeTask.sectorBadge}`}>
                              My Assigned Filing
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            Service Fee: <strong className="text-slate-800">₹{Number(activeTask.serviceFee || 0).toLocaleString('en-IN')}</strong>{' '}
                            {activeTask.govtFee && `• GST: ₹${Number(activeTask.govtFee).toLocaleString('en-IN')}`}
                          </div>
                          {activeTask.notes && (
                            <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                              <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>{activeTask.notes}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {activeTask.status === 'COMPLETED' && (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-bold bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                            </span>
                          )}
                        </div>
                      </div>

                      {(() => {
                        const totalDealAmt = Math.round(Number(activeDeal.totalAmount || 0));
                        const receivedDealAmt = Math.round(Number(activeDeal.amountReceived || 0));
                        const pendingDealAmt = Math.max(0, Math.round(Number(activeDeal.pendingAmount ?? (totalDealAmt - receivedDealAmt))));
                        const hasUnverifiedPymts = (activeDeal.payments || []).some((p) => p.status !== 'VERIFIED');
                        const isPaymentPending =
                          !isCurrentUserKinjal &&
                          (pendingDealAmt > 0 || hasUnverifiedPymts || !activeDeal.isAccountsVerified);
                        const activeDealDocs = activeDeal.documents || [];
                        const hasDeliverableUploaded = activeDealDocs.some(
                          (d) =>
                            d.documentType === 'FINAL_DELIVERABLE_CERTIFICATE' ||
                            d.documentType === 'DELIVERABLE_CERTIFICATE' ||
                            (d.title && d.title.toLowerCase().includes('deliverable')) ||
                            (d.title && d.title.toLowerCase().includes('certificate'))
                        );

                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200 text-xs">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-xs text-slate-700 font-semibold block">
                                  Update Milestone Status
                                </label>
                                {isServiceLocked ? (
                                  <span className="text-[10px] text-emerald-800 bg-emerald-100/80 px-1.5 py-0.5 rounded font-bold flex items-center gap-0.5">
                                    <Lock className="w-2.5 h-2.5" /> Locked
                                  </span>
                                ) : isMilestoneSetToComplete ? (
                                  <span className="text-[10px] text-emerald-800 bg-emerald-100/80 px-1.5 py-0.5 rounded font-bold flex items-center gap-0.5">
                                    <Check className="w-2.5 h-2.5" /> Ready for Deliverables
                                  </span>
                                ) : null}
                              </div>
                              <select
                                value={currentMilestone}
                                onChange={(e) =>
                                  handleMilestoneStatusChange(activeTask.dealId, activeTask.id, e.target.value)
                                }
                                disabled={actionLoading || isServiceLocked}
                                className={`w-full text-xs font-bold rounded-lg px-2.5 py-1.5 border focus:outline-none ${isServiceLocked
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 cursor-not-allowed opacity-90'
                                    : currentMilestone === 'COMPLETED'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 ring-2 ring-emerald-400'
                                      : currentMilestone === 'HOLD'
                                        ? 'bg-orange-50 text-orange-800 border-orange-300'
                                        : currentMilestone === 'DRAFT_SHARED'
                                          ? 'bg-sky-50 text-sky-800 border-sky-300'
                                          : currentMilestone === 'APPROVED'
                                          ? 'bg-teal-50 text-teal-800 border-teal-300'
                                          : currentMilestone === 'GOVT_SUBMITTED'
                                            ? 'bg-blue-50 text-blue-800 border-blue-300'
                                            : currentMilestone === 'QUERY_RAISED'
                                              ? 'bg-rose-50 text-rose-800 border-rose-300'
                                              : currentMilestone === 'IN_PROGRESS'
                                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                : 'bg-white text-slate-700 border-slate-300'
                                  }`}
                              >
                                <option value="PENDING">Pending</option>
                                <option value="IN_PROGRESS">Working on it</option>
                                <option value="DRAFT_SHARED">Draft shared</option>
                                <option value="HOLD">Hold</option>
                                <option
                                  value="COMPLETED"
                                  disabled={isPaymentPending && !isServiceLocked}
                                  title={
                                    isPaymentPending && !isServiceLocked
                                      ? 'Full payment must be received and verified before marking Completed'
                                      : 'Set milestone to Completed to unlock deliverable submission below'
                                  }
                                >
                                  Completed {isServiceLocked ? '(Locked)' : isPaymentPending ? '(Full Payment Required)' : '(Unlocks Deliverables)'}
                                </option>
                              </select>
                              {!isServiceLocked && isPaymentPending && (
                                <p className="text-[10px] text-amber-700 mt-1 font-semibold leading-tight">
                                  🔒 Full payment must be received & verified by Accounts before marking Completed.
                                </p>
                              )}
                              {!isServiceLocked && !isMilestoneSetToComplete && !isPaymentPending && (
                                <p className="text-[10px] text-slate-500 mt-1 font-medium leading-tight">
                                  ℹ️ Set Milestone to COMPLETED to open deliverable submission below.
                                </p>
                              )}
                              {!isServiceLocked && isMilestoneSetToComplete && (
                                <p className="text-[10px] text-emerald-700 mt-1 font-bold leading-tight">
                                  ✓ Milestone set to COMPLETED. Attach deliverable file(s) below to finalize.
                                </p>
                              )}
                            </div>

                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-xs text-slate-700 font-semibold block">
                                  Govt Application / SRN Number
                                </label>
                                {isServiceLocked && (
                                  <span className="text-[10px] text-slate-400 font-medium">Read-only</span>
                                )}
                              </div>
                              <input
                                type="text"
                                defaultValue={activeTask.govApplicationNumber || ''}
                                placeholder="e.g. SRN29182371 / Ref"
                                disabled={isServiceLocked}
                                onBlur={(e) => {
                                  if (!isServiceLocked && e.target.value !== (activeTask.govApplicationNumber || '')) {
                                    handleUpdateService(activeTask.dealId, activeTask.id, {
                                      govApplicationNumber: e.target.value.trim() || null,
                                    });
                                  }
                                }}
                                className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none ${isServiceLocked
                                    ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                                    : 'bg-white border-slate-300 text-slate-800 focus:border-slate-800'
                                  }`}
                              />
                            </div>

                        <div>
                          <label className="text-xs text-slate-700 font-semibold block mb-1">
                            Target Deadline <span className="text-[10px] text-slate-400 font-normal">(Set by Manager)</span>
                          </label>
                          <div className="w-full bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 flex items-center justify-between">
                            <span className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-slate-500" />
                              {activeTask.targetCompletionDate
                                ? new Date(activeTask.targetCompletionDate).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })
                                : 'Pending Manager Allocation'}
                            </span>
                            {activeTask.targetCompletionDate && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${new Date(activeTask.targetCompletionDate) < new Date()
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-amber-100 text-amber-800'
                                  }`}
                              >
                                {new Date(activeTask.targetCompletionDate) < new Date()
                                  ? 'Overdue'
                                  : `${Math.ceil((new Date(activeTask.targetCompletionDate) - new Date()) / (1000 * 60 * 60 * 24))}d left`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                    {/* 2. DEAL DOSSIER: COMPANY DETAILS & DIRECTORS */}
                    <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-3.5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                          <Building2 className="w-4 h-4 text-slate-500" /> Deal Dossier & Client Profile
                        </h4>
                        <span className="text-[11px] text-slate-500 font-medium">
                          Stage: <strong className="text-slate-800">{activeDeal.stage?.replace(/_/g, ' ')}</strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                          <span className="text-[10px] text-slate-500 font-medium block">GSTIN</span>
                          <span className="font-mono font-bold text-slate-900 mt-0.5 block truncate">
                            {activeDeal.client?.gstin || (activeDeal.client?.gstStatus ? 'Pending' : 'Non-GST')}
                          </span>
                        </div>

                        <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                          <span className="text-[10px] text-slate-500 font-medium block">Company PAN</span>
                          <span className="font-mono font-bold text-slate-900 mt-0.5 block truncate">
                            {activeDeal.client?.pan || 'Not Provided'}
                          </span>
                        </div>

                        <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                          <span className="text-[10px] text-slate-500 font-medium block">Industry / Sector</span>
                          <span className="font-semibold text-slate-900 mt-0.5 block truncate">
                            {activeDeal.client?.industry || activeDeal.client?.sector || 'General Corporate'}
                          </span>
                        </div>

                        <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                          <span className="text-[10px] text-slate-500 font-medium block">City / State</span>
                          <span className="font-semibold text-slate-900 mt-0.5 block truncate">
                            {[activeDeal.client?.city, activeDeal.client?.state].filter(Boolean).join(', ') || 'N/A'}
                          </span>
                        </div>
                      </div>

                      {activeDeal.client?.billingAddress && (
                        <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70 text-xs">
                          <span className="text-[10px] font-medium text-slate-500 block mb-0.5">Registered / Office Address:</span>
                          <span className="font-medium text-slate-800">{activeDeal.client.billingAddress}</span>
                        </div>
                      )}

                      {/* Company Directors */}
                      {activeDeal.client?.directors && activeDeal.client.directors.length > 0 && (
                        <div className="pt-2">
                          <span className="text-[11px] font-bold text-slate-700 block mb-2">
                            Directors ({activeDeal.client.directors.length}):
                          </span>
                          <div className="border border-slate-200 rounded-lg overflow-x-auto">
                            <table className="w-full text-left text-xs min-w-[450px]">
                              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase font-bold tracking-wider">
                                <tr>
                                  <th className="py-2 px-3">Name</th>
                                  <th className="py-2 px-3">DIN</th>
                                  <th className="py-2 px-3">PAN</th>
                                  <th className="py-2 px-3">Mobile</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                                {activeDeal.client.directors.map((d) => (
                                  <tr key={d.id} className="hover:bg-slate-50/70">
                                    <td className="py-2 px-3 font-bold text-slate-900">{d.name}</td>
                                    <td className="py-2 px-3 font-mono text-[11px]">{d.din || 'N/A'}</td>
                                    <td className="py-2 px-3 font-mono text-[11px]">{d.pan || 'N/A'}</td>
                                    <td className="py-2 px-3 text-slate-600">{d.phone || 'N/A'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 3. DEAL DOSSIER & ATTACHED FILES (CATEGORIZED & TRANCHE-WISE) */}
                    <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-4 shadow-xs">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                          <FolderOpen className="w-4 h-4 text-cyan-600" /> Deal Dossier & Attached Files ({activeDeal.documents?.length || 0})
                        </h4>
                        <span className="text-[11px] text-slate-500 font-medium">
                          Categorized Dossier & Payment Tranches
                        </span>
                      </div>

                      <DealDossierDocumentsView
                        deal={activeDeal}
                        isManager={isManager}
                        onPreview={handlePreviewDocument}
                        onDelete={handleDeleteDocument}
                      />
                    </div>

                    {/* 4. FILING DELIVERABLE(S) SUBMISSION GATE */}
                    <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-3.5 shadow-xs">
                      {isDscOnlyService(activeTask?.serviceName) ? (
                        <>
                          <div>
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                              <FileCheck className="w-4 h-4 text-emerald-600" /> DSC Completion
                            </h4>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              No deliverable upload is required for DSC. Mark it as completed and sent once done.
                            </p>
                          </div>

                          {isServiceLocked ? (
                            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-start gap-2.5">
                              <Lock className="w-4 h-4 text-emerald-700 mt-0.5 flex-shrink-0" />
                              <div className="leading-relaxed">
                                <strong>Service Completed & Locked:</strong> This DSC service has been completed and sent.
                              </div>
                            </div>
                          ) : (
                            <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <span className="text-xs text-slate-500 font-medium">
                                {!isMilestoneSetToComplete
                                  ? 'Set Milestone Status to COMPLETED above to enable the Completed & Sent button.'
                                  : 'Click the button below to mark this DSC service as completed and sent.'}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleCompleteDscService(activeDeal.id, activeTask.id)}
                                disabled={!isMilestoneSetToComplete || isUploadingDoc}
                                className={`w-full sm:w-auto px-5 py-2.5 rounded-lg text-xs font-bold shadow-xs flex items-center justify-center gap-2 transition ${
                                  !isMilestoneSetToComplete || isUploadingDoc
                                    ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed opacity-60'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                }`}
                                title={
                                  !isMilestoneSetToComplete
                                    ? 'Blocked: Set Milestone Status to COMPLETED above to unlock'
                                    : 'Mark DSC service as completed and sent'
                                }
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>
                                  {isUploadingDoc
                                    ? 'Completing...'
                                    : !isMilestoneSetToComplete
                                      ? 'Blocked (Set Milestone to COMPLETED)'
                                      : 'Completed & Sent'}
                                </span>
                              </button>
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                            <FileCheck className="w-4 h-4 text-emerald-600" /> Filing Deliverable(s) & Certificates
                          </h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Upload final certificates (COI, licenses, registration certificates) to conclude this filing.
                          </p>
                        </div>

                        {/* Add Deliverable Button */}
                        {!isServiceLocked && (
                          <button
                            type="button"
                            onClick={handleAddDeliverableSlot}
                            disabled={!isMilestoneSetToComplete}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs transition flex-shrink-0 ${
                              !isMilestoneSetToComplete
                                ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                : 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                            }`}
                            title={
                              !isMilestoneSetToComplete
                                ? 'Set Milestone Status to COMPLETED above to unlock deliverable addition'
                                : 'Add another deliverable file field'
                            }
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Deliverable</span>
                          </button>
                        )}
                      </div>

                      {/* Status Banner (Only when service is finalized & locked) */}
                      {isServiceLocked && (
                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-start gap-2.5">
                          <Lock className="w-4 h-4 text-emerald-700 mt-0.5 flex-shrink-0" />
                          <div className="leading-relaxed">
                            <strong>Service Completed & Locked:</strong> This filing has been completed and verified. Deliverables and milestone settings are permanently archived and read-only.
                          </div>
                        </div>
                      )}

                      {/* Deliverable Upload Fields (Only when service is active) */}
                      {!isServiceLocked && (
                        <div className={`space-y-3 ${!isMilestoneSetToComplete ? 'opacity-40 pointer-events-none select-none' : ''}`}>
                          {deliverableSlots.map((slot, idx) => (
                            <div
                              key={slot.id}
                              className="p-3 rounded-lg space-y-2 text-xs border bg-slate-50/70 border-slate-200"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-700 uppercase text-[10px] tracking-wider">
                                  Deliverable Field #{idx + 1}
                                </span>
                                {deliverableSlots.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDeliverableSlot(slot.id)}
                                    disabled={!isMilestoneSetToComplete}
                                    className="text-slate-400 hover:text-rose-600 text-xs flex items-center gap-1 cursor-pointer"
                                    title="Remove this deliverable field"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Remove
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                                    Deliverable Title / Note
                                  </label>
                                  <input
                                    type="text"
                                    value={slot.title}
                                    disabled={!isMilestoneSetToComplete}
                                    onChange={(e) => handleUpdateDeliverableSlot(slot.id, 'title', e.target.value)}
                                    placeholder="e.g. Certificate of Incorporation / License PDF"
                                    className="w-full bg-white border border-slate-300 text-slate-800 focus:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                                  />
                                </div>

                                <div>
                                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                                    Select Deliverable File
                                  </label>
                                  <input
                                    type="file"
                                    disabled={!isMilestoneSetToComplete}
                                    accept="application/pdf,image/*,.doc,.docx"
                                    onChange={(e) => handleUpdateDeliverableSlot(slot.id, 'file', e.target.files?.[0] || null)}
                                    className="w-full text-xs text-slate-700 file:mr-2.5 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
                                  />
                                </div>
                              </div>

                              {slot.file && (
                                <div className="text-[11px] text-emerald-700 font-medium flex items-center gap-1.5 pt-1">
                                  <Check className="w-3 h-3 text-emerald-600" /> Selected: {slot.file.name} ({(slot.file.size / 1024).toFixed(0)} KB)
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Submit Deliverables Bar (Only when active) */}
                      {!isServiceLocked && (
                        <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <span className="text-xs text-slate-500 font-medium">
                            {!isMilestoneSetToComplete
                              ? 'Milestone status must be set to COMPLETED above to open deliverable upload & submission.'
                              : 'Attach deliverable document(s) and click button to finalize and move service to Complete section.'}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleSubmitAllDeliverables(activeDeal.id, activeTask.id)}
                            disabled={
                              !isMilestoneSetToComplete ||
                              isUploadingDoc ||
                              !deliverableSlots.some((s) => Boolean(s.file))
                            }
                            className={`w-full sm:w-auto px-5 py-2.5 rounded-lg text-xs font-bold shadow-xs flex items-center justify-center gap-2 transition ${
                              !isMilestoneSetToComplete ||
                              isUploadingDoc ||
                              !deliverableSlots.some((s) => Boolean(s.file))
                                ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed opacity-60'
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                            }`}
                            title={
                              !isMilestoneSetToComplete
                                ? 'Blocked: Set Milestone Status to COMPLETED above to unlock'
                                : !deliverableSlots.some((s) => Boolean(s.file))
                                  ? 'Select at least one deliverable file to submit'
                                  : 'Upload deliverable(s) and move service to Complete section'
                            }
                          >
                            <UploadCloud className="w-4 h-4" />
                            <span>
                              {isUploadingDoc
                                ? 'Submitting Deliverables...'
                                : !isMilestoneSetToComplete
                                  ? 'Blocked (Set Milestone to COMPLETED)'
                                  : 'Upload & Submit Deliverable(s)'}
                            </span>
                          </button>
                        </div>
                      )}
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-slate-400">
                    <CheckCircle2 className="w-12 h-12 text-emerald-500 mb-3" />
                    <h3 className="text-base font-bold text-slate-800">Workspace Queue Clear</h3>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm">
                      {selectedStatusFilter === 'ACTIVE'
                        ? 'All your assigned service filings are completed! Pick up new tasks from the General Task Pool matching your sector.'
                        : 'No filings found matching your search and filter criteria.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* VIEW MODE 2: TABLE WITH EXPANDABLE DOSSIER & FILES DRAWER */}
          {viewMode === 'table' && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[900px]">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                      <th className="py-3 px-4">Deal / Company</th>
                      <th className="py-3 px-4">Service Task & Sector</th>
                      <th className="py-3 px-4">My Milestone Status</th>
                      <th className="py-3 px-4">SRN / MCA Reference</th>
                      <th className="py-3 px-4">Target Deadline</th>
                      <th className="py-3 px-4 text-center">Dossier & Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {filteredMyServices.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400 text-xs">
                          {selectedStatusFilter === 'COMPLETED'
                            ? 'No completed filings found in your history.'
                            : selectedStatusFilter === 'ACTIVE'
                              ? 'All your assigned service filings are completed! Pick up new tasks from the General Task Pool.'
                              : 'No service filings matching the selected filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredMyServices.map((svc) => {
                        const isExpanded = expandedTaskId === svc.id;
                        const svcDeal = svc.deal || deals.find((d) => d.id === svc.dealId);
                        const docCount = svcDeal?.documents?.length || 0;
                        const isPreCrmSvc = Boolean(svc.isPreCrm || svcDeal?.payments?.some((p) => p.trancheNumber === 0));
                        const preCrmAmt = Number(svc.preCrmAmount || svcDeal?.payments?.find((p) => p.trancheNumber === 0)?.amount || 0);

                        return (
                          <React.Fragment key={svc.id}>
                            <tr
                              className={`transition ${
                                isPreCrmSvc
                                  ? 'bg-amber-50/70 hover:bg-amber-50 border-l-4 border-l-amber-500'
                                  : isExpanded
                                    ? 'bg-indigo-50/20 hover:bg-slate-50/70'
                                    : 'hover:bg-slate-50/70'
                              }`}
                            >
                              <td className="py-3 px-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                                    {svc.dealCode}
                                  </span>
                                  {isPreCrmSvc && (
                                    <span
                                      className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                                      title={`Remaining Payment • Already Collected: ₹${Math.round(preCrmAmt).toLocaleString('en-IN')}`}
                                    >
                                      Remaining Payment
                                    </span>
                                  )}
                                  <button
                                    onClick={() => onOpenDossier(svc.dealId)}
                                    title="Open Deal Dossier Modal"
                                    className="text-slate-400 hover:text-slate-800"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <div className="font-bold text-slate-900 mt-1 truncate max-w-[200px]">
                                  {svc.companyName}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {svc.clientName} ({svc.clientPhone})
                                </div>
                              </td>

                              <td className="py-3 px-4">
                                <div className="font-bold text-slate-900 text-sm">{svc.serviceName}</div>
                                <div className="flex items-center gap-1.5 mt-1">
                                  <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${svc.sectorBadge}`}>
                                    {svc.sectorName}
                                  </span>
                                  <span className="text-[11px] text-slate-500">Fee: ₹{Number(svc.serviceFee || 0).toLocaleString('en-IN')}</span>
                                </div>
                              </td>

                              <td className="py-3 px-4 min-w-[180px]">
                                {(() => {
                                  const isTableSvcLocked = svc.status === 'COMPLETED';
                                  const svcMilestone = milestoneStatusMap[svc.id] || svc.status || 'NOT_STARTED';
                                  const svcPendingAmt = Math.max(0, Math.round(Number(svcDeal?.pendingAmount ?? (Number(svcDeal?.totalAmount || 0) - Number(svcDeal?.amountReceived || 0)))));
                                  const svcHasUnverifiedPymts = (svcDeal?.payments || []).some((p) => p.status !== 'VERIFIED');
                                  const isSvcPaymentPending =
                                    !isCurrentUserKinjal &&
                                    (svcPendingAmt > 0 || svcHasUnverifiedPymts || !svcDeal?.isAccountsVerified);

                                  return (
                                    <div>
                                      <select
                                        value={svcMilestone}
                                        onChange={(e) =>
                                          handleMilestoneStatusChange(svc.dealId, svc.id, e.target.value)
                                        }
                                        disabled={actionLoading || isTableSvcLocked}
                                        className={`w-full text-xs font-bold rounded-lg px-2.5 py-1.5 border focus:outline-none ${isTableSvcLocked
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 cursor-not-allowed opacity-90'
                                            : svcMilestone === 'COMPLETED'
                                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 ring-2 ring-emerald-400'
                                              : svcMilestone === 'HOLD'
                                                ? 'bg-orange-50 text-orange-800 border-orange-300'
                                                : svcMilestone === 'APPROVED'
                                                  ? 'bg-teal-50 text-teal-800 border-teal-300'
                                                  : svcMilestone === 'GOVT_SUBMITTED'
                                                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                                                    : svcMilestone === 'QUERY_RAISED'
                                                      ? 'bg-rose-50 text-rose-800 border-rose-300'
                                                      : svcMilestone === 'IN_PROGRESS'
                                                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                        : 'bg-slate-50 text-slate-700 border-slate-300'
                                          }`}
                                      >
                                        <option value="PENDING">Pending</option>
                                        <option value="IN_PROGRESS">Working on it</option>
                                        <option value="DRAFT_SHARED">Draft shared</option>
                                        <option value="HOLD">Hold</option>
                                        <option
                                          value="COMPLETED"
                                          disabled={isSvcPaymentPending && !isTableSvcLocked}
                                          title={
                                            isSvcPaymentPending && !isTableSvcLocked
                                              ? 'Full payment must be received and verified before marking Completed'
                                              : 'Set milestone to Completed to open deliverable submission'
                                          }
                                        >
                                          Completed {isTableSvcLocked ? '(Locked)' : isSvcPaymentPending ? '(Payment Pending)' : '(Ready to Complete)'}
                                        </option>
                                      </select>
                                      {isTableSvcLocked && (
                                        <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-0.5 mt-0.5">
                                          <Lock className="w-2.5 h-2.5" /> Locked
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>

                              <td className="py-3 px-4 min-w-[160px]">
                                <input
                                  type="text"
                                  defaultValue={svc.govApplicationNumber || ''}
                                  placeholder="Enter SRN / Ref..."
                                  disabled={svc.status === 'COMPLETED'}
                                  onBlur={(e) => {
                                    if (svc.status !== 'COMPLETED' && e.target.value !== (svc.govApplicationNumber || '')) {
                                      handleUpdateService(svc.dealId, svc.id, {
                                        govApplicationNumber: e.target.value.trim(),
                                      });
                                    }
                                  }}
                                  className={`w-full border rounded px-2.5 py-1 text-xs font-mono focus:outline-none ${svc.status === 'COMPLETED'
                                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                      : 'bg-slate-50 border-slate-200 text-slate-800 focus:border-slate-800'
                                    }`}
                                />
                              </td>

                              <td className="py-3 px-4">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border ${svc.isOverdue
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : svc.daysLeft !== null && svc.daysLeft <= 2
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-slate-50 text-slate-600 border-slate-200'
                                    }`}
                                >
                                  <Clock className="w-3 h-3" />
                                  {svc.deadlineStatus}
                                </span>
                              </td>

                              <td className="py-3 px-4 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedTaskId(isExpanded ? null : svc.id)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition border ${isExpanded
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                                      }`}
                                    title="View Dossier & Files"
                                  >
                                    <Paperclip className="w-3.5 h-3.5" />
                                    <span>{docCount} Files</span>
                                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                  </button>

                                  {svc.status === 'COMPLETED' ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-bold bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200">
                                      <CheckCircle2 className="w-3 h-3" /> Done
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={actionLoading || isSvcPaymentPending}
                                      onClick={() =>
                                        handleUpdateService(svc.dealId, svc.id, {
                                          status: 'COMPLETED',
                                          completedAt: new Date().toISOString(),
                                        })
                                      }
                                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition shadow-xs flex items-center gap-1 ${
                                        isSvcPaymentPending
                                          ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                          : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                      }`}
                                      title={
                                        isSvcPaymentPending
                                          ? 'Full payment must be received and verified before marking completed'
                                          : 'Mark task completed'
                                      }
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>

                            {/* EXPANDABLE ROW: INLINE DOSSIER & FILES DRAWER */}
                            {isExpanded && svcDeal && (
                              <tr className="bg-slate-50/90 border-b border-slate-200">
                                <td colSpan={6} className="p-4">
                                  <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-4 shadow-sm">
                                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                                      <div className="flex items-center gap-2">
                                        <span className="font-mono text-xs font-bold text-slate-800 px-2 py-0.5 rounded bg-slate-100 border border-slate-200">
                                          {svcDeal.dealCode}
                                        </span>
                                        <h4 className="font-bold text-slate-900 text-sm">{svcDeal.client?.companyName}</h4>
                                        <span className="text-xs text-slate-500 font-mono">
                                          • {svcDeal.client?.clientName} ({svcDeal.client?.phone})
                                        </span>
                                      </div>
                                      <button
                                        onClick={() => onOpenDossier(svcDeal.id)}
                                        className="text-xs text-slate-600 hover:text-slate-900 font-semibold flex items-center gap-1"
                                      >
                                        <Eye className="w-3.5 h-3.5" /> Full Modal Dossier
                                      </button>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                                      {/* Col 1: Dossier Details */}
                                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2.5">
                                        <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">
                                          Company & Director Dossier
                                        </span>
                                        <div className="space-y-1">
                                          <div><span className="text-slate-500">GSTIN:</span> <strong className="font-mono text-slate-900">{svcDeal.client?.gstin || 'Pending/Non-GST'}</strong></div>
                                          <div><span className="text-slate-500">PAN:</span> <strong className="font-mono text-slate-900">{svcDeal.client?.pan || 'N/A'}</strong></div>
                                          <div><span className="text-slate-500">Industry:</span> <span className="font-medium text-slate-900">{svcDeal.client?.industry || 'N/A'}</span></div>
                                          <div><span className="text-slate-500">Address:</span> <span className="font-medium text-slate-900">{svcDeal.client?.billingAddress || 'N/A'}</span></div>
                                        </div>

                                        {svcDeal.client?.directors && svcDeal.client.directors.length > 0 && (
                                          <div className="pt-2 border-t border-slate-200/70">
                                            <span className="text-[11px] font-bold text-slate-700 block mb-1">Directors:</span>
                                            <div className="space-y-1">
                                              {svcDeal.client.directors.map((d) => (
                                                <div key={d.id} className="text-[11px] text-slate-800 font-medium">
                                                  • {d.name} {d.din ? `(DIN: ${d.din})` : ''}
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </div>

                                      {/* Col 2: Attached Documents */}
                                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2.5">
                                        <div className="flex items-center justify-between">
                                          <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">
                                            Attached Files ({svcDeal.documents?.length || 0})
                                          </span>
                                        </div>
                                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                          {!svcDeal.documents || svcDeal.documents.length === 0 ? (
                                            <p className="text-[11px] text-slate-400 italic">No files attached yet</p>
                                          ) : (
                                            svcDeal.documents.map((doc) => (
                                              <div
                                                key={doc.id}
                                                className="p-2 bg-white rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                                              >
                                                <div className="truncate mr-2">
                                                  <div className="font-semibold text-slate-900 truncate" title={doc.title}>
                                                    {doc.title}
                                                  </div>
                                                  <div className="text-[10px] text-slate-500 font-mono">
                                                    {doc.documentType} {doc.fileSize && `• ${(doc.fileSize / 1024).toFixed(0)} KB`}
                                                  </div>
                                                </div>
                                                <div className="flex items-center gap-1 flex-shrink-0">
                                                  <button
                                                    type="button"
                                                    onClick={() => handlePreviewDocument(doc.id)}
                                                    className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold"
                                                  >
                                                    Preview
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => handleDeleteDocument(doc.id, doc.title)}
                                                    className="p-0.5 text-slate-400 hover:text-rose-600 rounded"
                                                    title="Delete"
                                                  >
                                                    <Trash2 className="w-3 h-3" />
                                                  </button>
                                                </div>
                                              </div>
                                            ))
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ----------------------------------------------------------------------- */}
      {/* TAB: GENERAL TASK POOL (UNASSIGNED SERVICES) */}
      {/* ----------------------------------------------------------------------- */}
      {activeTab === 'pool' && (
        <div className="space-y-4">
          <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-amber-900">General Unassigned Filing Pool</h3>
              <p className="text-xs text-amber-700 mt-0.5">
                Client services waiting for allocation. Pick up services matching your expertise ({specialistSector?.name || 'All Sectors'}) to add to your queue.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-xs border border-amber-300 whitespace-nowrap">
              {poolServices.length} Available Tasks
            </span>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[850px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Deal / Company</th>
                    <th className="py-3 px-4">Service Task & Sector</th>
                    <th className="py-3 px-4">Service Fee</th>
                    <th className="py-3 px-4">Target Deadline</th>
                    <th className="py-3 px-4 text-center">Claim Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {poolServices.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                        All client services are currently assigned! Check back later.
                      </td>
                    </tr>
                  ) : (
                    poolServices.map((svc) => {
                      const isRecommendedForMe = specialistSector && svc.sectorId === specialistSector.id;
                      const isPreCrmSvc = Boolean(svc.isPreCrm || svc.deal?.payments?.some((p) => p.trancheNumber === 0));
                      return (
                        <tr
                          key={svc.id}
                          className={`transition ${
                            isPreCrmSvc
                              ? 'bg-amber-50/70 hover:bg-amber-50 border-l-4 border-l-amber-500'
                              : isRecommendedForMe
                                ? 'bg-indigo-50/30 hover:bg-slate-50/70'
                                : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                                {svc.dealCode}
                              </span>
                              {isPreCrmSvc && (
                                <span
                                  className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                                  title={`Remaining Payment • Already Collected: ₹${Math.round(Number(svc.preCrmAmount || 0)).toLocaleString('en-IN')}`}
                                >
                                  Remaining Payment
                                </span>
                              )}
                            </div>
                            <div className="font-bold text-slate-900 mt-1 truncate max-w-[200px]">
                              {svc.companyName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {svc.clientName}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                              {svc.serviceName}
                              {isRecommendedForMe && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 border border-indigo-200">
                                  ⭐ Your Sector Match
                                </span>
                              )}
                            </div>
                            <div className="mt-1">
                              <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${svc.sectorBadge}`}>
                                {svc.sectorName}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4 font-bold text-slate-900">
                            ₹{Number(svc.serviceFee || 0).toLocaleString('en-IN')}
                          </td>

                          <td className="py-3 px-4">
                            <span className="inline-flex items-center gap-1 text-slate-600 text-xs">
                              <Clock className="w-3.5 h-3.5 text-slate-400" /> {svc.deadlineStatus}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => handleSelfAssignService(svc.dealId, svc.id)}
                              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition shadow-xs flex items-center gap-1.5 mx-auto"
                            >
                              <Plus className="w-3.5 h-3.5" /> Claim Task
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

      {/* TAB 1: MANAGER SERVICE ALLOCATION HUB */}
      {/* ----------------------------------------------------------------------- */}
      {activeTab === 'allocation' && (
        <div className="space-y-4">
          {/* Top Operational Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div
              onClick={() => {
                setSelectedStatusFilter('ACTIVE');
                setSelectedUrgencyFilter('ALL');
                setSelectedAssigneeFilter('ALL');
              }}
              className={`p-3.5 rounded-xl border shadow-xs cursor-pointer transition ${selectedStatusFilter === 'ACTIVE' && selectedAssigneeFilter === 'ALL' && selectedUrgencyFilter === 'ALL'
                  ? 'bg-slate-50 border-slate-900 ring-1 ring-slate-900'
                  : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
            >
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                Active Services in Filing
              </span>
              <div className="text-xl font-extrabold text-slate-900 mt-0.5">
                {allServices.filter((s) => s.status !== 'COMPLETED').length}{' '}
                <span className="text-xs font-normal text-slate-500">active filings</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Value: ₹{allServices.filter((s) => s.status !== 'COMPLETED').reduce((sum, s) => sum + Number(s.serviceFee || 0), 0).toLocaleString('en-IN')}
              </div>
            </div>

            <div
              onClick={() => {
                setSelectedAssigneeFilter(selectedAssigneeFilter === 'UNASSIGNED' ? 'ALL' : 'UNASSIGNED');
                setSelectedStatusFilter('ACTIVE');
              }}
              className={`p-3.5 rounded-xl border shadow-xs cursor-pointer transition ${selectedAssigneeFilter === 'UNASSIGNED'
                  ? 'bg-amber-50/50 border-amber-500 ring-1 ring-amber-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
            >
              <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">
                Unassigned Tasks
              </span>
              <div className="text-xl font-extrabold text-amber-600 mt-0.5">
                {unassignedCount} <span className="text-xs font-normal text-slate-500">need allocation</span>
              </div>
              <div className="text-[11px] text-amber-700/80 mt-1">
                Open in General Pool
              </div>
            </div>

            <div
              onClick={() => {
                setSelectedUrgencyFilter(selectedUrgencyFilter === 'OVERDUE' ? 'ALL' : 'OVERDUE');
              }}
              className={`p-3.5 rounded-xl border shadow-xs cursor-pointer transition ${selectedUrgencyFilter === 'OVERDUE'
                  ? 'bg-rose-50/50 border-rose-500 ring-1 ring-rose-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
            >
              <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block">
                Overdue / Urgent Tasks
              </span>
              <div className="text-xl font-extrabold text-rose-600 mt-0.5">
                {overdueCount} <span className="text-xs font-normal text-slate-500">past target deadline</span>
              </div>
              <div className="text-[11px] text-rose-700/80 mt-1">
                Immediate Action Required
              </div>
            </div>

            <div
              onClick={() => {
                setSelectedStatusFilter(selectedStatusFilter === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED');
                setSelectedUrgencyFilter('ALL');
                setSelectedAssigneeFilter('ALL');
              }}
              className={`p-3.5 rounded-xl border shadow-xs cursor-pointer transition ${selectedStatusFilter === 'COMPLETED'
                  ? 'bg-emerald-50/50 border-emerald-500 ring-1 ring-emerald-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
            >
              <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
                Completed & Cleared
              </span>
              <div className="text-xl font-extrabold text-emerald-600 mt-0.5">
                {allServices.filter((s) => s.status === 'COMPLETED' || isKinjalHandoverService(s)).length}
              </div>
              <div className="text-[11px] text-emerald-700/80 mt-1">
                Cleared from active queue
              </div>
            </div>
          </div>

          {/* Controls Bar: Search, Sector Filter, Status Filter, Urgency Filter, Assignee Filter, Export */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col lg:flex-row items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2.5 w-full">
              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search service, deal code, client, or SRN..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-800"
                />
              </div>

              {/* Allocation Date Filter */}
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="date"
                  value={selectedAllocationDate}
                  onChange={(e) => setSelectedAllocationDate(e.target.value)}
                  title="Filter by date service came for allocation"
                  className="bg-transparent text-xs text-slate-700 font-medium focus:outline-none"
                />
                {selectedAllocationDate && (
                  <button
                    type="button"
                    onClick={() => setSelectedAllocationDate('')}
                    className="text-[11px] font-bold text-slate-400 hover:text-rose-600 px-1 cursor-pointer"
                    title="Clear date filter"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Status Filter */}
              <select
                value={selectedStatusFilter}
                onChange={(e) => setSelectedStatusFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 font-medium focus:outline-none focus:border-slate-800"
              >
                <option value="ACTIVE">Active Filings (Hide Completed)</option>
                <option value="ALL">All Statuses (Include Completed)</option>
                <option value="PENDING">Pending</option>
                <option value="IN_PROGRESS">Working on it</option>
                <option value="DRAFT_SHARED">Draft shared</option>
                <option value="HOLD">Hold</option>
                <option value="COMPLETED">Completed</option>
              </select>

              {/* Sector Filter */}
              <select
                value={selectedSectorFilter}
                onChange={(e) => setSelectedSectorFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 font-medium focus:outline-none focus:border-slate-800"
              >
                <option value="ALL">All Expertise Sectors</option>
                {EXPERTISE_SECTORS.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>

              {/* Urgency Filter */}
              <select
                value={selectedUrgencyFilter}
                onChange={(e) => setSelectedUrgencyFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 font-medium focus:outline-none focus:border-slate-800"
              >
                <option value="ALL">All Deadlines</option>
                <option value="OVERDUE">Overdue Only</option>
                <option value="DUE_48H">Due in 48 Hours</option>
                <option value="THIS_WEEK">Due This Week</option>
              </select>

              {/* Company Age Filter (60+ / 90+ Days Old) */}
              <select
                value={selectedAgeFilter}
                onChange={(e) => setSelectedAgeFilter(e.target.value)}
                title="Filter companies by how long they have been in the system"
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 font-medium focus:outline-none focus:border-slate-800"
              >
                <option value="ALL">All Company Ages</option>
                <option value="60_DAYS">60+ Days Old</option>
                <option value="90_DAYS">90+ Days Old</option>
              </select>

              {/* Assignee Filter */}
              <select
                value={selectedAssigneeFilter}
                onChange={(e) => setSelectedAssigneeFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 font-medium focus:outline-none focus:border-slate-800"
              >
                <option value="ALL">All Assignees</option>
                <option value="UNASSIGNED">Unassigned (In Pool)</option>
                <option value="MY_TASKS">Assigned to Me (Manager)</option>
                {opsTeam.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Services Allocation Matrix Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[750px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Deal / Client</th>
                    <th className="py-3 px-4">Service Task & Sector</th>
                    <th className="py-3 px-4">
                      Target Deadline <span className="text-rose-500 font-extrabold">*</span>
                    </th>
                    <th className="py-3 px-4">
                      {selectedStatusFilter === 'COMPLETED' ? 'Completed By' : 'Assigned Specialist'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredServices.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-slate-400 text-xs">
                        No service tasks found matching current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredServices.map((svc) => {
                      const isAssignedToMe = svc.assignedOpsUserId === currentUser?.id;
                      const sectorMeta = EXPERTISE_SECTORS.find((s) => s.id === svc.sectorId) || EXPERTISE_SECTORS.find((s) => s.id === 'OTHER') || EXPERTISE_SECTORS[0];
                      const isPreCrmSvc = Boolean(svc.isPreCrm || svc.deal?.payments?.some((p) => p.trancheNumber === 0));

                      return (
                        <tr
                          key={svc.id}
                          className={`transition ${
                            isPreCrmSvc
                              ? 'bg-amber-50/70 hover:bg-amber-50 border-l-4 border-l-amber-500'
                              : 'hover:bg-slate-50/70'
                          }`}
                        >
                          {/* Deal / Client */}
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                                {svc.dealCode}
                              </span>
                              {isPreCrmSvc && (
                                <span
                                  className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                                  title={`Remaining Payment • Already Collected: ₹${Math.round(Number(svc.preCrmAmount || 0)).toLocaleString('en-IN')}`}
                                >
                                  Remaining Payment
                                </span>
                              )}
                              <button
                                onClick={() => onOpenDossier(svc.dealId)}
                                title="Open Deal Dossier Modal"
                                className="text-slate-400 hover:text-slate-800"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="font-bold text-slate-900 mt-1 truncate max-w-[180px]">
                              {svc.companyName}
                            </div>
                            <div className="text-[11px] text-slate-500">{svc.clientName}</div>
                            {svc.allocationReceivedAt && (
                              <div className="text-[10px] text-slate-500 font-mono mt-1">
                                Allocated Queue: {new Date(svc.allocationReceivedAt).toLocaleString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: true,
                                })}
                              </div>
                            )}
                            {isManager && svc.dealStage === 'STAGE_06_OPERATIONS_PROCESSING' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectModalDeal({
                                    id: svc.dealId,
                                    dealCode: svc.dealCode,
                                    companyName: svc.companyName,
                                  });
                                  setRejectNotes('');
                                }}
                                className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-semibold transition cursor-pointer"
                                title="Return this deal to Legal with a discrepancy"
                              >
                                <RotateCcw className="w-3 h-3" /> Back to Legal
                              </button>
                            )}
                          </td>

                          {/* Service Task & Sector */}
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900 text-sm">{svc.serviceName}</div>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${sectorMeta.badgeColor}`}>
                                {sectorMeta.name}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                Fee: ₹{Number(svc.serviceFee || 0).toLocaleString('en-IN')}
                              </span>
                            </div>
                            {svc.notes && (
                              <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                                <MessageSquare className="w-3 h-3 text-amber-600 shrink-0" />
                                <span>{svc.notes}</span>
                              </div>
                            )}
                          </td>

                          {/* Target Deadline */}
                          <td className="py-3.5 px-4 min-w-[150px]">
                            <input
                              id={`deadline-${svc.id}`}
                              type="date"
                              required
                              defaultValue={
                                svc.targetCompletionDate
                                  ? new Date(svc.targetCompletionDate).toISOString().split('T')[0]
                                  : ''
                              }
                              onChange={(e) => {
                                const newDate = e.target.value;
                                if (!newDate) {
                                  toast.warning('Target Deadline is mandatory and cannot be cleared.', 'Target Deadline Required');
                                  return;
                                }
                                handleUpdateService(svc.dealId, svc.id, {
                                  targetCompletionDate: newDate,
                                });
                              }}
                              className={`w-full rounded-lg px-2 py-1 text-xs focus:outline-none ${!svc.targetCompletionDate
                                  ? 'bg-rose-50 border-2 border-rose-300 text-rose-900 font-bold focus:border-rose-500'
                                  : 'bg-slate-50 border border-slate-200 text-slate-800 focus:bg-white focus:border-slate-800'
                                }`}
                            />
                            {!svc.targetCompletionDate ? (
                              <div className="text-[10px] text-rose-600 font-bold mt-1 flex items-center gap-1">
                                <AlertCircle className="w-3 h-3 text-rose-500" /> Deadline Mandatory *
                              </div>
                            ) : (
                              <div className="mt-1">
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${svc.isOverdue
                                      ? 'bg-rose-100 text-rose-800'
                                      : svc.daysLeft <= 2
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                >
                                  {svc.deadlineStatus}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Assigned Specialist / Completed By */}
                          <td className="py-3.5 px-4 min-w-[200px]">
                            {selectedStatusFilter === 'COMPLETED' ? (
                              <div className="space-y-1">
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>
                                    {svc.status === 'COMPLETED'
                                      ? (svc.assignedOpsUser?.fullName || 'Completed')
                                      : 'Kinjal Pandya'}
                                  </span>
                                </div>
                                {svc.status === 'COMPLETED' && svc.completedAt && (
                                  <div className="text-[10px] text-slate-500 font-mono">
                                    {new Date(svc.completedAt).toLocaleString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      hour12: true,
                                    })}
                                  </div>
                                )}
                                {isManager && extractOverdueReason(svc.notes) && (
                                  <div className="text-[10px] text-rose-800 bg-rose-50 border border-rose-200 rounded px-2 py-1">
                                    <span className="font-bold">Overdue Reason:</span> {extractOverdueReason(svc.notes)}
                                  </div>
                                )}
                                {svc.status !== 'COMPLETED' && isKinjalHandoverService(svc) && (
                                  <div className="text-[10px] text-slate-500">
                                    Re-allocated to: <strong className="text-slate-700">{svc.assignedOpsUser?.fullName || 'Unassigned (Pool)'}</strong>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <>
                                <select
                                  value={svc.assignedOpsUserId || ''}
                                  onChange={(e) => {
                                    const newSpecialistId = e.target.value || null;
                                    if (newSpecialistId && !svc.targetCompletionDate) {
                                      toast.warning(
                                        'Target Deadline is mandatory. Please select a deadline date before or when assigning a specialist.',
                                        'Target Deadline Mandatory'
                                      );
                                      setFeedback({
                                        type: 'error',
                                        message: 'Target Deadline is mandatory for this service. Please set a target deadline date.',
                                      });
                                      const dateInput = document.getElementById(`deadline-${svc.id}`);
                                      if (dateInput) {
                                        dateInput.focus();
                                        dateInput.showPicker?.();
                                      }
                                      return;
                                    }
                                    handleUpdateService(svc.dealId, svc.id, {
                                      assignedOpsUserId: newSpecialistId,
                                    });
                                  }}
                                  disabled={actionLoading}
                                  className={`w-full text-xs font-semibold rounded-lg px-2.5 py-1.5 border focus:outline-none ${svc.assignedOpsUserId
                                      ? 'bg-white border-slate-300 text-slate-900'
                                      : 'bg-amber-50/70 border-amber-300 text-amber-800'
                                    }`}
                                >
                                  <option value="">-- Unassigned (Open in Pool) --</option>
                                  <optgroup label="Sector Recommended Specialists">
                                    {(opsTeam || [])
                                      .filter((m) =>
                                        sectorMeta?.specialists?.some((name) => (m.fullName || '').includes(name.split(' ')[0]))
                                      )
                                      .map((m) => (
                                        <option key={m.id} value={m.id}>
                                          ⭐ {m.fullName}
                                        </option>
                                      ))}
                                  </optgroup>
                                  <optgroup label="Other Operations Members">
                                    {(opsTeam || [])
                                      .filter(
                                        (m) =>
                                          !sectorMeta?.specialists?.some((name) => (m.fullName || '').includes(name.split(' ')[0]))
                                      )
                                      .map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.fullName}
                                        </option>
                                      ))}
                                  </optgroup>
                                </select>
                                {isAssignedToMe && (
                                  <div className="text-[10px] text-indigo-700 font-semibold mt-1">
                                    Assigned to You
                                  </div>
                                )}
                              </>
                            )}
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

      {/* ----------------------------------------------------------------------- */}
      {/* TAB 2: TEAM & EXPERTISE CAPACITY */}
      {/* ----------------------------------------------------------------------- */}
      {activeTab === 'team' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Operations Team Capacity & Workload Balance</h3>
              <p className="text-xs text-slate-500">
                Track specialist allocations across Certifications, Pitch Deck, and Digital
              </p>
            </div>
            <button
              onClick={() => exportOpsTeamWorkloadToCsv(teamWorkload)}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Team Capacity</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teamWorkload.map((member) => (
              <div
                key={member.id}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4 hover:shadow-md transition"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{member.fullName}</h4>
                    <p className="text-xs text-slate-500">{member.email}</p>
                    <span className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold border ${member.badgeColor}`}>
                      {member.sectorName}
                    </span>
                  </div>
                  <span className="p-2 rounded-lg bg-slate-100 text-slate-700">
                    <UserCheck className="w-4 h-4" />
                  </span>
                </div>

                {/* Workload Progress Bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Completion Rate</span>
                    <span className="font-bold text-slate-900">{member.completionRate}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200">
                    <div
                      className="bg-slate-900 h-full rounded-full transition-all duration-500"
                      style={{ width: `${member.completionRate}%` }}
                    />
                  </div>
                </div>

                {/* Capacity Counter Grid */}
                <div className="grid grid-cols-4 gap-2 text-center text-xs pt-1">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-500 block uppercase font-bold">Total</span>
                    <span className="font-extrabold text-slate-900">{member.totalAssigned}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-purple-50 border border-purple-100">
                    <span className="text-[10px] text-purple-700 block uppercase font-bold">Active</span>
                    <span className="font-extrabold text-purple-800">{member.inProgress}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-100">
                    <span className="text-[10px] text-emerald-700 block uppercase font-bold">Done</span>
                    <span className="font-extrabold text-emerald-800">{member.completed}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-rose-50 border border-rose-100">
                    <span className="text-[10px] text-rose-700 block uppercase font-bold">Overdue</span>
                    <span className="font-extrabold text-rose-800">{member.overdue}</span>
                  </div>
                </div>

                {/* Quick Task List preview */}
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-[11px] font-bold text-slate-700 block mb-1.5">
                    Assigned Tasks ({member.tasks?.length || 0}):
                  </span>
                  <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                    {member.tasks?.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic">No tasks currently assigned</p>
                    ) : (
                      member.tasks.map((t) => (
                        <div
                          key={t.id}
                          className={`text-[11px] px-2 py-1 rounded border flex items-center justify-between gap-1 ${
                            t.isPreCrm
                              ? 'bg-amber-50/80 border-amber-300 border-l-2 border-l-amber-500'
                              : 'bg-slate-50 border-slate-200/60'
                          }`}
                        >
                          <span className="truncate font-medium text-slate-800">{t.serviceName}</span>
                          <span className="flex items-center gap-1 shrink-0">
                            {t.isPreCrm && (
                              <span className="text-[8px] font-bold uppercase px-1 rounded bg-amber-100 text-amber-800 border border-amber-300">
                                Remaining Payment
                              </span>
                            )}
                            <span className="text-[10px] font-bold text-slate-500 font-mono">{t.dealCode}</span>
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------------- */}
      {/* TAB 3: DEAL DOSSIER & FINAL DISPATCH (Original File Execution) */}
      {/* ----------------------------------------------------------------------- */}
      {activeTab === 'dossier' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[640px]">
          {/* LEFT PANE: Manager's Assigned Personal Deals List (4 cols) */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
            <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <FileCheck className="w-4 h-4 text-indigo-600" />
                My Assigned Dossiers ({managerPersonalDeals.length})
              </span>
              <button
                onClick={fetchOpsData}
                className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1.5 font-medium px-2 py-1 rounded hover:bg-slate-200/60 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2.5 space-y-1.5">
              {managerPersonalDeals.length === 0 ? (
                <div className="p-10 text-center text-slate-400 text-sm space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto mb-1" />
                  <p className="font-semibold text-slate-700">No personal services currently assigned to you.</p>
                  <p className="text-xs text-slate-500 max-w-xs mx-auto">
                    In the Service Allocation Hub, allocate any filing service to yourself to manage its execution and deliverables here.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('allocation');
                      onOpsTabChange?.('allocation');
                    }}
                    className="mt-3 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Briefcase className="w-3.5 h-3.5" /> Go to Service Allocation Hub
                  </button>
                </div>
              ) : (
                managerPersonalDeals.map((d) => {
                  const isSelected = selectedDeal?.id === d.id;
                  const myDealServices = (d.services || []).filter(isServiceAssignedToManager);
                  const allServicesCompleted = (d.services || []).length > 0 && (d.services || []).every((s) => s.status === 'COMPLETED');
                  const allMyServicesCompleted = myDealServices.length > 0 && myDealServices.every((s) => s.status === 'COMPLETED');
                  const isDeliveredStage = ['STAGE_08_FINAL_DOCS_DELIVERED', 'STAGE_09_RM_HANDOVER', 'STAGE_10_CLOSED'].includes(d.stage);
                  const isCompletedAndDelivered = isDeliveredStage || (allServicesCompleted && Number(d.pendingAmount || 0) <= 0);
                  const isCompletedPendingDelivery = !isCompletedAndDelivered && (d.stage === 'STAGE_07_SERVICE_COMPLETED' || allServicesCompleted);

                  const cardStatusLabel = isCompletedAndDelivered
                    ? 'Completed & Delivered'
                    : isCompletedPendingDelivery
                      ? 'Completed (Pending Balance)'
                      : allMyServicesCompleted
                        ? 'My Task Completed'
                        : 'Filing Active';

                  const cardStatusClass = isCompletedAndDelivered
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold'
                    : isCompletedPendingDelivery || allMyServicesCompleted
                      ? 'bg-amber-50 text-amber-700 border-amber-200 font-semibold'
                      : 'bg-sky-50 text-sky-700 border-sky-200 font-semibold';

                  return (
                    <div
                      key={d.id}
                      onClick={() => setSelectedDeal(d)}
                      className={`p-3.5 rounded-lg cursor-pointer transition border text-left ${d.payments?.some((p) => p.trancheNumber === 0)
                          ? isSelected
                            ? 'bg-amber-50 border-amber-500 border-l-4 shadow-xs ring-1 ring-amber-500/40'
                            : 'bg-amber-50/70 border-amber-300 border-l-4 border-l-amber-500 hover:bg-amber-50'
                          : isSelected
                            ? 'bg-slate-50 border-slate-800 shadow-xs ring-1 ring-slate-800/20'
                            : 'bg-white border-slate-200/70 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                            {d.dealCode}
                          </span>
                          {d.payments?.some((p) => p.trancheNumber === 0) && (
                            <span
                              className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                              title={`Remaining Payment • Already Collected: ₹${Math.round(Number(d.payments.find((p) => p.trancheNumber === 0)?.amount || 0)).toLocaleString('en-IN')}`}
                            >
                              Remaining Payment
                            </span>
                          )}
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                            ⭐ My Task ({myDealServices.length})
                          </span>
                        </div>
                        <span className={`text-xs font-medium px-2 py-0.5 rounded border ${cardStatusClass}`}>
                          {cardStatusLabel}
                        </span>
                      </div>

                      <div className="font-semibold text-sm text-slate-900 mt-2 truncate">
                        {d.client?.companyName || 'N/A'}
                      </div>

                      <div className="text-xs text-slate-500 flex items-center justify-between mt-2 pt-1.5 border-t border-slate-100">
                        <span>My Assigned Tasks: <strong className="text-indigo-700 font-bold">{myDealServices.length}</strong></span>
                        <span className="text-slate-600 font-mono font-medium">
                          {d.client?.directors?.length || 0} Directors
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT PANE: Execution & Deliverable Desk (8 cols) */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
            {activeDossierDeal ? (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Header */}
                <div
                  className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                    activeDossierDeal.payments?.some((p) => p.trancheNumber === 0)
                      ? 'p-3.5 rounded-xl bg-amber-50/80 border border-amber-300 border-l-4 border-l-amber-500'
                      : 'pb-3.5 border-b border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-800 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200">
                        {activeDossierDeal.dealCode}
                      </span>
                      {activeDossierDeal.payments?.some((p) => p.trancheNumber === 0) && (
                        <span
                          className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                          title={`Remaining Payment • Already Collected: ₹${Math.round(Number(activeDossierDeal.payments.find((p) => p.trancheNumber === 0)?.amount || 0)).toLocaleString('en-IN')}`}
                        >
                          Remaining Payment
                        </span>
                      )}
                      <h3 className="text-base font-bold text-slate-900">{activeDossierDeal.client?.companyName || 'N/A'}</h3>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Client: <strong className="text-slate-800">{activeDossierDeal.client?.clientName || 'N/A'}</strong> ({activeDossierDeal.client?.phone || 'N/A'}) • Accounts & Legal Verified: <strong className="text-emerald-700">✓ Yes</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isManager && activeDossierDeal.stage === 'STAGE_06_OPERATIONS_PROCESSING' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRejectModalDeal({
                            id: activeDossierDeal.id,
                            dealCode: activeDossierDeal.dealCode,
                            companyName: activeDossierDeal.client?.companyName || 'N/A',
                          });
                          setRejectNotes('');
                        }}
                        className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-md border border-rose-200 flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Back to Legal (Discrepancy)
                      </button>
                    )}
                    <button
                      onClick={() => onOpenDossier(activeDossierDeal.id)}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md border border-slate-300 flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                    >
                      <Eye className="w-4 h-4" /> View Full Dossier
                    </button>
                  </div>
                </div>

                {/* SERVICES IN THIS DEAL (SHOW ONLY MANAGER'S PERSONAL ASSIGNED TASKS) */}
                {(() => {
                  const managerPersonalServices = (activeDossierDeal.services || []).filter(isServiceAssignedToManager);

                  return (
                    <div className="space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                          <Layers className="w-4 h-4 text-indigo-600" /> My Assigned Service Tasks ({managerPersonalServices.length})
                        </div>
                      </div>

                      {managerPersonalServices.length === 0 ? (
                        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
                          <div>
                            <p className="font-semibold text-slate-800">
                              No services in this deal are currently assigned to you.
                            </p>
                            <p className="mt-0.5 text-slate-500">
                              To operate a filing service for this client, assign it to yourself in the Service Allocation Hub.
                            </p>
                          </div>
                        </div>
                      ) : (
                        managerPersonalServices.map((svc) => {
                          const sector = detectSector(svc.serviceName);

                          return (
                            <div
                              key={svc.id}
                              className="p-4 bg-slate-50/70 border border-slate-200 rounded-xl space-y-3.5"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <h4 className="text-sm font-bold text-slate-900">{svc.serviceName}</h4>
                                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${sector.badgeColor}`}>
                                      {sector.name}
                                    </span>
                                  </div>
                                  <div className="text-xs text-slate-600 mt-0.5">
                                    Service Fee: <strong className="text-slate-800">₹{Number(svc.serviceFee).toLocaleString('en-IN')}</strong>{' '}
                                    {svc.govtFee && `• GST: ₹${Number(svc.govtFee).toLocaleString('en-IN')}`}
                                  </div>
                                </div>

                                <span className="text-xs px-2.5 py-1 rounded-md bg-white text-slate-800 border border-slate-300 font-semibold self-start sm:self-auto shadow-xs">
                                  {svc.status}
                                </span>
                              </div>

                              {isManager && extractOverdueReason(svc.notes) && (
                                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                  <div>
                                    <span className="font-bold">Overdue Completion Reason:</span>{' '}
                                    <span>{extractOverdueReason(svc.notes)}</span>
                                  </div>
                                </div>
                              )}

                              {/* Execution Controls Grid */}
                              {(() => {
                                const isModalSvcLocked = svc.status === 'COMPLETED';
                                const dTotal = Math.round(Number(activeDossierDeal?.totalAmount || 0));
                                const dReceived = Math.round(Number(activeDossierDeal?.amountReceived || 0));
                                const dPending = Math.max(0, Math.round(Number(activeDossierDeal?.pendingAmount ?? (dTotal - dReceived))));
                                const dHasUnverified = (activeDossierDeal?.payments || []).some((p) => p.status !== 'VERIFIED');
                                const dIsPaymentPending =
                                  !isCurrentUserKinjal &&
                                  (dPending > 0 || dHasUnverified || !activeDossierDeal?.isAccountsVerified);
                                const dHasDeliverable = (activeDossierDeal?.documents || []).some(
                                  (d) =>
                                    d.documentType === 'FINAL_DELIVERABLE_CERTIFICATE' ||
                                    d.documentType === 'DELIVERABLE_CERTIFICATE' ||
                                    (d.title && d.title.toLowerCase().includes('deliverable')) ||
                                    (d.title && d.title.toLowerCase().includes('certificate'))
                                );

                                return (
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200 text-xs">
                                    <div>
                                      <label className="text-xs text-slate-600 font-medium block mb-1">
                                        Assign Specialist {isModalSvcLocked && <span className="text-[10px] text-slate-400">(Locked)</span>}
                                      </label>
                                      <select
                                        value={svc.assignedOpsUserId || ''}
                                        disabled={isModalSvcLocked}
                                        onChange={(e) =>
                                          handleUpdateService(activeDossierDeal.id, svc.id, {
                                            assignedOpsUserId: e.target.value || null,
                                          })
                                        }
                                        className={`w-full border rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none ${isModalSvcLocked
                                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                            : 'bg-white border-slate-300 focus:border-slate-800'
                                          }`}
                                      >
                                        <option value="">-- Select Specialist --</option>
                                        {opsTeam.map((u) => (
                                          <option key={u.id} value={u.id}>{u.fullName}</option>
                                        ))}
                                      </select>
                                    </div>

                                    <div>
                                      <label className="text-xs text-slate-600 font-medium block mb-1">
                                        Govt Application / SRN Number {isModalSvcLocked && <span className="text-[10px] text-slate-400">(Locked)</span>}
                                      </label>
                                      <input
                                        type="text"
                                        defaultValue={svc.govApplicationNumber || ''}
                                        placeholder="e.g. SRN29182371"
                                        disabled={isModalSvcLocked}
                                        onBlur={(e) => {
                                          if (!isModalSvcLocked) {
                                            handleUpdateService(activeDossierDeal.id, svc.id, {
                                              govApplicationNumber: e.target.value.trim() || null,
                                            });
                                          }
                                        }}
                                        className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-800 focus:outline-none ${isModalSvcLocked
                                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                            : 'bg-white border-slate-300 focus:border-slate-800'
                                          }`}
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between mb-1">
                                        <label className="text-xs text-slate-600 font-medium block">Milestone Stage</label>
                                        {isModalSvcLocked && (
                                          <span className="text-[10px] text-emerald-800 bg-emerald-100/80 px-1.5 py-0.2 rounded font-bold flex items-center gap-0.5">
                                            <Lock className="w-2.5 h-2.5" /> Locked
                                          </span>
                                        )}
                                      </div>
                                      <select
                                        value={milestoneStatusMap[svc.id] || svc.status || 'PENDING'}
                                        disabled={isModalSvcLocked}
                                        onChange={(e) =>
                                          handleMilestoneStatusChange(activeDossierDeal.id, svc.id, e.target.value)
                                        }
                                        className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none ${isModalSvcLocked
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 cursor-not-allowed'
                                            : 'bg-white border-slate-300 text-slate-800 focus:border-slate-800'
                                          }`}
                                      >
                                        <option value="PENDING">Pending</option>
                                        <option value="IN_PROGRESS">Working on it</option>
                                        <option value="DRAFT_SHARED">Draft shared</option>
                                        <option value="HOLD">Hold</option>
                                        <option
                                          value="COMPLETED"
                                          disabled={dIsPaymentPending && !isModalSvcLocked}
                                          title={
                                            dIsPaymentPending && !isModalSvcLocked
                                              ? 'Full payment must be received and verified before marking Completed'
                                              : 'Set milestone to Completed to open deliverable submission'
                                          }
                                        >
                                          Completed {isModalSvcLocked ? '(Locked)' : dIsPaymentPending ? '(Full Payment Required)' : '(Ready to Complete)'}
                                        </option>
                                      </select>
                                    </div>

                                    {milestoneStatusMap[svc.id] === 'COMPLETED' && !isModalSvcLocked && (
                                      isDscOnlyService(svc.serviceName) ? (
                                        <div className="col-span-1 sm:col-span-3 mt-2 p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                          <span className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                                            <FileCheck className="w-4 h-4 text-emerald-600" />
                                            No deliverable upload required for {svc.serviceName}.
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => handleCompleteDscService(activeDossierDeal.id, svc.id)}
                                            disabled={isUploadingDoc}
                                            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold flex items-center gap-1.5 transition shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                                          >
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            <span>{isUploadingDoc ? 'Completing...' : 'Completed & Sent'}</span>
                                          </button>
                                        </div>
                                      ) : (
                                      <div className="col-span-1 sm:col-span-3 mt-2 p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-2.5">
                                        <div className="flex items-center justify-between">
                                          <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                                            <FileCheck className="w-4 h-4 text-emerald-600" />
                                            Attach Deliverable Certificate(s) for {svc.serviceName}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={handleAddDeliverableSlot}
                                            className="px-2 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded text-[11px] font-semibold flex items-center gap-1 shadow-2xs"
                                          >
                                            <Plus className="w-3 h-3" /> Add Slot
                                          </button>
                                        </div>
                                        <div className="space-y-2">
                                          {deliverableSlots.map((slot, idx) => (
                                            <div key={slot.id} className="p-2 bg-white rounded border border-emerald-200/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-xs">
                                              <input
                                                type="text"
                                                value={slot.title}
                                                onChange={(e) => handleUpdateDeliverableSlot(slot.id, 'title', e.target.value)}
                                                placeholder="Certificate Title / Note"
                                                className="flex-1 bg-white border border-slate-300 rounded px-2 py-1 text-xs focus:outline-none focus:border-slate-800"
                                              />
                                              <input
                                                type="file"
                                                accept="application/pdf,image/*,.doc,.docx"
                                                onChange={(e) => handleUpdateDeliverableSlot(slot.id, 'file', e.target.files?.[0] || null)}
                                                className="text-xs file:py-1 file:px-2 file:rounded file:border-0 file:bg-slate-800 file:text-white file:text-xs cursor-pointer"
                                              />
                                              {deliverableSlots.length > 1 && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleRemoveDeliverableSlot(slot.id)}
                                                  className="text-slate-400 hover:text-rose-600 p-1"
                                                  title="Remove Slot"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                        <div className="flex justify-end pt-1">
                                          <button
                                            type="button"
                                            onClick={() => handleSubmitAllDeliverables(activeDossierDeal.id, svc.id)}
                                            disabled={isUploadingDoc || !deliverableSlots.some((s) => Boolean(s.file))}
                                            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold flex items-center gap-1.5 transition shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                                          >
                                            <UploadCloud className="w-3.5 h-3.5" />
                                            <span>{isUploadingDoc ? 'Submitting...' : 'Upload & Submit Deliverable(s)'}</span>
                                          </button>
                                        </div>
                                      </div>
                                      )
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })()}

                {/* DEAL DOSSIER: ATTACHED DOCUMENTS & VAULT (CATEGORIZED & TRANCHE-WISE) */}
                <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <FolderOpen className="w-4 h-4 text-cyan-600" /> Deal Dossier Documents ({activeDossierDeal.documents?.length || 0})
                    </h4>
                    <span className="text-[11px] text-slate-500 font-medium">
                      Categorized Dossier & Payment Tranches
                    </span>
                  </div>

                  <DealDossierDocumentsView
                    deal={activeDossierDeal}
                    isManager={isManager}
                    onPreview={handlePreviewDocument}
                    onDelete={handleDeleteDocument}
                  />
                </div>

                {/* Part-payment lock warning & Stage 08 dispatch when balance is cleared */}
                {isPartPaymentPending && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-amber-700 mt-0.5 flex-shrink-0" />
                    <span className="leading-relaxed">
                      <strong>Part-Payment Hold:</strong> Client has ₹{Number(activeDossierDeal.pendingAmount).toLocaleString('en-IN')} pending balance. Service completion is permitted, but final certificate dispatch (Stage 08) requires balance verification by Accounts Desk.
                    </span>
                  </div>
                )}

                {activeDossierDeal.stage === 'STAGE_07_SERVICE_COMPLETED' && (
                  <div className="flex justify-end pt-2 border-t border-slate-100">
                    <button
                      onClick={handleDeliverToClient}
                      disabled={actionLoading || isPartPaymentPending}
                      className="w-full sm:w-auto px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center justify-center gap-2 transition disabled:opacity-40"
                    >
                      <Send className="w-4 h-4" />
                      <span>Deliver Certificate to Client (Stage 08 Dispatch)</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-400 text-xs">
                Select an operations file to track filings.
              </div>
            )}
          </div>
        </div>
      )}

      {/* RETURN TO LEGAL WITH DISCREPANCY MODAL */}
      {rejectModalDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-slate-200 bg-rose-50 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-900 font-bold text-sm">
                <RotateCcw className="w-4 h-4 text-rose-600" />
                <span>Return to Legal with Discrepancy</span>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalDeal(null)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold px-1.5"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-mono font-bold text-slate-800">{rejectModalDeal.dealCode}</div>
                <div className="font-semibold text-slate-900 mt-0.5">{rejectModalDeal.companyName}</div>
              </div>
              <p className="text-slate-600 leading-relaxed">
                This will send the file back to the Legal desk to review the discrepancy. If BDM corrections are needed, Legal can send it back to the BDM.
              </p>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Discrepancy Reason <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={rejectNotes}
                  onChange={(e) => setRejectNotes(e.target.value)}
                  placeholder="Describe the discrepancy for Legal / BDM (e.g., wrong service, missing KYC, forwarded by mistake)..."
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectModalDeal(null)}
                  disabled={rejectSubmitting}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReturnToBdm}
                  disabled={rejectSubmitting || !rejectNotes.trim()}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{rejectSubmitting ? 'Returning...' : 'Send Back to Legal'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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

      {!isManager && showOverduePopup && (
        <OverdueServicePopup
          services={overdueMyServices}
          isManager={isManager}
          onClose={handleDismissOverduePopup}
          onSelectService={(svc) => {
            if (isManager) {
              setActiveTab('dossier');
              onOpsTabChange?.('dossier');
              if (svc.deal) setSelectedDeal(svc.deal);
            } else {
              setActiveTab('my_tasks');
              onOpsTabChange?.('my_tasks');
              setViewMode('workspace');
              setSelectedStatusFilter('ACTIVE');
              setSelectedTaskId(svc.id);
            }
            handleDismissOverduePopup();
          }}
          onViewAllOverdue={(firstSvc) => {
            if (isManager) {
              setActiveTab('dossier');
              onOpsTabChange?.('dossier');
              if (firstSvc?.deal) setSelectedDeal(firstSvc.deal);
            } else {
              setActiveTab('my_tasks');
              onOpsTabChange?.('my_tasks');
              setSelectedStatusFilter('ACTIVE');
              setSelectedUrgencyFilter('OVERDUE');
              if (firstSvc?.id) setSelectedTaskId(firstSvc.id);
            }
            handleDismissOverduePopup();
          }}
        />
      )}

      {/* OVERDUE COMPLETION REASON MODAL (before selecting COMPLETED on an overdue service) */}
      {overdueReasonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-rose-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <h3 className="text-sm font-bold text-slate-900">Overdue Service Completion Reason</h3>
              </div>
              <button
                type="button"
                onClick={() => setOverdueReasonModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div>
                  <span className="text-slate-500">Deal:</span>{' '}
                  <strong className="font-mono text-slate-900">{overdueReasonModal.dealCode}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Service:</span>{' '}
                  <strong className="text-slate-900">{overdueReasonModal.serviceName}</strong>
                </div>
                {overdueReasonModal.deadline && (
                  <div>
                    <span className="text-slate-500">Deadline Was:</span>{' '}
                    <strong className="text-rose-700">
                      {new Date(overdueReasonModal.deadline).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </strong>
                  </div>
                )}
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Reason for Delay <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={overdueReasonInput}
                  onChange={(e) => setOverdueReasonInput(e.target.value)}
                  placeholder="Explain why this service was completed after the deadline..."
                  className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-slate-800"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverdueReasonModal(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const trimmed = overdueReasonInput.trim();
                  if (!trimmed) {
                    toast.warning('Please enter the reason for overdue completion.');
                    return;
                  }
                  const { serviceId } = overdueReasonModal;
                  setOverdueReasonMap((prev) => ({ ...prev, [serviceId]: trimmed }));
                  setMilestoneStatusMap((prev) => ({ ...prev, [serviceId]: 'COMPLETED' }));
                  setOverdueReasonModal(null);
                  toast.info(
                    'Reason recorded & Milestone set to COMPLETED! Please attach/submit deliverable(s) to finalize.',
                    'Deliverables Unlocked'
                  );
                }}
                className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Submit & Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OPERATION MANAGER SMALL POPUP FOR OVERDUE-COMPLETED SERVICES */}
      {isManager && (() => {
        const overdueCompletedWithReason = (allServices || []).filter(
          (s) =>
            s.status === 'COMPLETED' &&
            extractOverdueReason(s.notes) &&
            !dismissedOverdueReasonIds.includes(s.id)
        );
        if (overdueCompletedWithReason.length === 0) return null;

        const handleDismissReasons = () => {
          const updated = Array.from(
            new Set([...dismissedOverdueReasonIds, ...overdueCompletedWithReason.map((s) => s.id)])
          );
          setDismissedOverdueReasonIds(updated);
          try {
            localStorage.setItem('cm_ops_mgr_seen_overdue_reasons', JSON.stringify(updated));
          } catch {
            // ignore storage errors
          }
        };

        return (
          <div className="fixed bottom-5 right-5 z-50 w-96 max-w-[calc(100vw-2rem)] bg-white border border-rose-300 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Overdue Service Completed ({overdueCompletedWithReason.length})</span>
              </div>
              <button
                type="button"
                onClick={handleDismissReasons}
                className="text-rose-500 hover:text-rose-800 text-xs font-bold px-1 cursor-pointer"
                title="Dismiss notification"
              >
                ✕
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 p-2.5 space-y-2 text-xs">
              {overdueCompletedWithReason.slice(0, 5).map((svc) => (
                <div key={svc.id} className="pt-2 first:pt-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900">{svc.deal?.dealCode}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('dossier');
                        onOpsTabChange?.('dossier');
                        if (svc.deal) setSelectedDeal(svc.deal);
                        handleDismissReasons();
                      }}
                      className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      View Deal →
                    </button>
                  </div>
                  <div className="font-semibold text-slate-800 truncate">{svc.serviceName}</div>
                  <div className="text-[11px] text-slate-500">
                    By: <strong className="text-slate-700">{svc.assignedOpsUser?.fullName || 'Ops Member'}</strong>
                  </div>
                  <div className="text-[11px] text-rose-800 bg-rose-50/70 border border-rose-200 rounded px-2 py-1">
                    <strong>Reason:</strong> {extractOverdueReason(svc.notes)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
