import React, { useState, useEffect, useRef } from 'react';
import {
  Scale,
  CheckCircle2,
  AlertTriangle,
  Eye,
  FileCheck,
  FileText,
  User,
  RotateCcw,
  Check,
  ShieldCheck,
  UserCheck,
  Building,
  CreditCard,
  Briefcase,
  MapPin,
  Clock,
  Phone,
  Mail,
  Users,
  Percent,
  FileBox,
  AlertCircle,
  MessageSquare,
  UploadCloud,
  Send,
  FileCheck2,
  X,
  Search,
  Download,
  Calendar,
  Trash2,
} from 'lucide-react';
import api from '../lib/api';
import { uploadFileDirect } from '../lib/upload';
import { toast } from '../context/ToastContext';
import DealFinancialMetrics from './DealFinancialMetrics';
import { exportLegalDealsToExcel } from '../lib/exportCsv';
import PortalLoader from './PortalLoader';
import CoiExtractedCard from './CoiExtractedCard';

const COMMON_LEGAL_DEFICIENCIES = [
  'Director name spelling mismatch between PAN card and Aadhaar',
  'Electricity bill / Address proof is older than 2 months (MCA requires < 60 days)',
  'Digital Signature Certificate (DSC) not active or unverified on MCA portal',
  'Company object clause requires regulatory approval / RBI / SEBI NOC',
  'Registered office NOC not signed by property owner',
  'Director passport photo is blurry / does not meet white background spec',
  'Company PAN Card image is illegible or does not match entered PAN number',
];

const getLocalDateKey = (dateValue) => {
  if (!dateValue) return '';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-CA');
};

const getLegalRequestDateKey = (deal) =>
  getLocalDateKey(deal?.accountsVerifiedAt || deal?.bdmHandoverAt || deal?.createdAt);

const getLegalForwardedDateKey = (deal) =>
  getLocalDateKey(
    deal?.legalVerifiedAt ||
      deal?.operationsStartedAt ||
      deal?.updatedAt ||
      deal?.accountsVerifiedAt ||
      deal?.createdAt
  );

const isSignedAgreementDoc = (doc) =>
  Boolean(
    doc?.title?.toLowerCase().includes('signed document') ||
      doc?.title?.toLowerCase().includes('signed agreement')
  );

const getLegalSignedDateKey = (deal) => {
  const signedDocs = (deal?.documents || []).filter(isSignedAgreementDoc);
  if (signedDocs.length === 0) return getLegalForwardedDateKey(deal);
  const latestSignedDoc = [...signedDocs].sort(
    (a, b) => new Date(b.createdAt || b.updatedAt || 0) - new Date(a.createdAt || a.updatedAt || 0)
  )[0];
  return getLocalDateKey(
    latestSignedDoc?.createdAt || latestSignedDoc?.updatedAt || deal?.legalVerifiedAt || deal?.updatedAt
  );
};

export default function LegalWorkbench({ currentUser, queueTab, onQueueTabChange, onRefreshParent, onOpenDossier }) {
  const [deals, setDeals] = useState([]);
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [deficiencyNotes, setDeficiencyNotes] = useState('');
  const [previewDoc, setPreviewDoc] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Legal Agreement & Signed Agreement upload state
  const [agreementFile, setAgreementFile] = useState(null);
  const [uploadingAgreement, setUploadingAgreement] = useState(false);
  const [deletingAgreement, setDeletingAgreement] = useState(false);
  const [isReplacingAgreement, setIsReplacingAgreement] = useState(false);
  const [isEmailingAgreement, setIsEmailingAgreement] = useState(false);
  const [signedAgreementFile, setSignedAgreementFile] = useState(null);
  const [uploadingSignedAgreement, setUploadingSignedAgreement] = useState(false);
  const [deletingSignedDocId, setDeletingSignedDocId] = useState(null);

  // Queue tabs: 'pending' | 'forwarded' | 'signed'
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [activeQueueTab, setActiveQueueTab] = useState(queueTab || 'pending');
  const fetchSeqRef = useRef(0);
  const isFirstSearchRef = useRef(true);

  useEffect(() => {
    if (queueTab && queueTab !== activeQueueTab) {
      setActiveQueueTab(queueTab);
    }
  }, [queueTab]);
  const [forwardedAgreementFilter, setForwardedAgreementFilter] = useState('ALL'); // 'ALL' | 'WITH_AGREEMENT' | 'WITHOUT_AGREEMENT'
  const [queueSearch, setQueueSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [exportingExcel, setExportingExcel] = useState(false);

  const fetchLegalQueue = async ({ selectNextPending = false } = {}) => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      const dealsRes = await api.get('/deals', {
        params: { roleFilter: 'LEGAL', limit: 'all' },
      });
      if (seq !== fetchSeqRef.current) return;

      const fetchedDeals = dealsRes.data.deals || [];
      setDeals(fetchedDeals);
      setPage(1);
      setPagination({ page: 1, limit: fetchedDeals.length || 1, total: fetchedDeals.length, totalPages: 1 });

      const pendingDeals = fetchedDeals.filter(
        (d) => d.stage === 'STAGE_05_LEGAL_VERIFICATION' || d.stage === 'STAGE_05_LEGAL_REJECTED'
      );

      let targetDeal = null;
      if (selectNextPending) {
        targetDeal = pendingDeals[0] || null;
      } else if (activeQueueTab === 'pending') {
        targetDeal = selectedDeal
          ? pendingDeals.find((d) => d.id === selectedDeal.id) || pendingDeals[0] || null
          : pendingDeals[0] || null;
      } else if (fetchedDeals.length > 0) {
        targetDeal = selectedDeal
          ? fetchedDeals.find((d) => d.id === selectedDeal.id) || fetchedDeals[0]
          : fetchedDeals[0];
      }

      if (targetDeal) {
        setSelectedDeal(targetDeal);
        if (selectNextPending) {
          setAgreementFile(null);
          setSignedAgreementFile(null);
          setIsReplacingAgreement(false);
        }
      } else {
        setSelectedDeal(null);
      }
    } catch (err) {
      if (seq === fetchSeqRef.current) {
        console.error('Failed to load legal queue:', err);
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchLegalQueue();

    const handleGlobalRefresh = () => {
      fetchLegalQueue();
    };
    window.addEventListener('app_refresh_all', handleGlobalRefresh);
    return () => {
      window.removeEventListener('app_refresh_all', handleGlobalRefresh);
    };
  }, []);

  const handleSelectDeal = async (dealSummary) => {
    setSelectedDeal(dealSummary);
    setAgreementFile(null);
    setSignedAgreementFile(null);
    setIsReplacingAgreement(false);
    try {
      const res = await api.get(`/deals/${dealSummary.id}`);
      if (res.data?.deal) {
        setSelectedDeal(res.data.deal);
      }
    } catch (err) {
      console.error('Failed to fetch full deal dossier:', err);
    }
  };



  const handleUploadAgreement = async (fileParam = null) => {
    const fileToUpload = (fileParam instanceof File) ? fileParam : agreementFile;
    if (!fileToUpload || !selectedDeal) return;
    try {
      setUploadingAgreement(true);
      setFeedback(null);
      const uploadedMeta = await uploadFileDirect({
        file: fileToUpload,
        dealId: selectedDeal.id,
        documentType: 'LEGAL_AGREEMENT',
        subfolder: 'agreements',
      });
      const res = await api.post(`/deals/${selectedDeal.id}/legal-agreement`, uploadedMeta);
      setFeedback({
        type: 'success',
        message: `Legal Service Agreement "${fileToUpload.name}" uploaded to vault successfully! Document will be automatically dispatched to client upon compliance approval below.`,
      });
      setAgreementFile(null);
      setIsReplacingAgreement(false);
      if (res.data?.deal) {
        setSelectedDeal(res.data.deal);
      }
      await fetchLegalQueue();
      onRefreshParent?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || err.message || 'Failed to upload legal agreement.',
      });
    } finally {
      setUploadingAgreement(false);
    }
  };

  const handleDeleteAgreement = async () => {
    if (!selectedDeal) return;
    try {
      setDeletingAgreement(true);
      setFeedback(null);
      const res = await api.delete(`/deals/${selectedDeal.id}/legal-agreement`);
      setAgreementFile(null);
      setIsReplacingAgreement(false);
      if (res.data?.deal) {
        setSelectedDeal(res.data.deal);
      }
      setFeedback({
        type: 'success',
        message: `Legal Service Agreement removed from ${selectedDeal.dealCode}.`,
      });
      await fetchLegalQueue();
      onRefreshParent?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || err.message || 'Failed to delete legal agreement.',
      });
    } finally {
      setDeletingAgreement(false);
    }
  };

  const handleUploadSignedAgreement = async (fileParam) => {
    const fileToUpload = fileParam instanceof File ? fileParam : null;
    if (!selectedDeal || !fileToUpload) return;
    try {
      setUploadingSignedAgreement(true);
      setFeedback(null);
      const uploadedMeta = await uploadFileDirect({
        file: fileToUpload,
        dealId: selectedDeal.id,
        documentType: 'OTHER',
        subfolder: 'signed-documents',
      });

      const res = await api.post(`/deals/${selectedDeal.id}/signed-agreement`, uploadedMeta);

      if (res.data?.deal) {
        setSelectedDeal(res.data.deal);
      }
      setSignedAgreementFile(null);
      setFeedback({
        type: 'success',
        message: `Signed agreement "${fileToUpload.name}" stored as signed document (no email sent to client).`,
      });
      await fetchLegalQueue();
      onRefreshParent?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || err.message || 'Failed to upload signed agreement.',
      });
    } finally {
      setUploadingSignedAgreement(false);
    }
  };

  const handleDeleteSignedAgreement = async (doc) => {
    if (!selectedDeal || !doc?.id) return;
    if (!window.confirm(`Delete signed agreement "${doc.fileName || doc.title}"?`)) return;
    try {
      setDeletingSignedDocId(doc.id);
      setFeedback(null);
      const res = await api.delete(`/deals/${selectedDeal.id}/signed-agreement/${doc.id}`);
      if (res.data?.deal) {
        setSelectedDeal(res.data.deal);
      }
      setFeedback({
        type: 'success',
        message: `Signed agreement "${doc.fileName || doc.title}" deleted successfully.`,
      });
      await fetchLegalQueue();
      onRefreshParent?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || err.message || 'Failed to delete signed agreement.',
      });
    } finally {
      setDeletingSignedDocId(null);
    }
  };

  const handleEmailAgreementToClient = async () => {
    if (!selectedDeal || !selectedDeal.client?.email) {
      setFeedback({ type: 'warning', message: 'No client email address configured for this deal.' });
      return;
    }
    try {
      setIsEmailingAgreement(true);
      setFeedback(null);
      await api.post(`/deals/${selectedDeal.id}/send-email-update`, {
        subject: `Executed Legal Service Agreement - Deal #${selectedDeal.dealCode} | Corporate Mart`,
        message: `Please find attached your formal executed Legal Service Agreement drafted and scrutinized by the Corporate Mart Legal Department for ${selectedDeal.client?.companyName || 'your company'}. Please retain this official document for your statutory compliance records.`,
        attachAgreement: true,
      });
      setFeedback({
        type: 'success',
        message: `Legal Service Agreement email dispatched with attachment to ${selectedDeal.client.email}!`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Failed to dispatch email with agreement.' });
    } finally {
      setIsEmailingAgreement(false);
    }
  };

  const handleApprove = async () => {
    if (!selectedDeal) return;
    try {
      setActionLoading(true);
      setFeedback(null);

      // If an agreement file is currently selected but not yet uploaded, upload it first
      if (agreementFile) {
        const uploadedMeta = await uploadFileDirect({
          file: agreementFile,
          dealId: selectedDeal.id,
          documentType: 'LEGAL_AGREEMENT',
          subfolder: 'agreements',
        });
        const res = await api.post(`/deals/${selectedDeal.id}/legal-agreement`, uploadedMeta);
        if (res.data?.deal) {
          setSelectedDeal(res.data.deal);
        }
        setAgreementFile(null);
        setIsReplacingAgreement(false);
      }

      const hasAgreement = Boolean(legalAgreementDoc || selectedDeal.legalAgreementUrl || agreementFile);

      const forwardedDealId = selectedDeal.id;
      const forwardedDealCode = selectedDeal.dealCode;
      const forwardedClientEmail = selectedDeal.client?.email || 'client';

      await api.post(`/deals/${forwardedDealId}/legal-verify`, {
        action: 'APPROVE',
        notes: 'Legal scrutiny passed. All KYC, statutory documents, and entity details verified.',
      });

      // Immediately update local queue & select next pending deal without blocking on a full reload
      const nextStageDeal = {
        ...selectedDeal,
        stage: 'STAGE_06_OPERATIONS_PROCESSING',
        isLegalVerified: true,
        legalVerifiedAt: new Date().toISOString(),
      };
      setDeals((prev) => {
        const updatedList = prev.map((d) => (d.id === forwardedDealId ? nextStageDeal : d));
        const remainingPending = updatedList.filter(
          (d) =>
            d.id !== forwardedDealId &&
            (d.stage === 'STAGE_05_LEGAL_VERIFICATION' || d.stage === 'STAGE_05_LEGAL_REJECTED')
        );
        setSelectedDeal(remainingPending[0] || null);
        return updatedList;
      });

      setFeedback({
        type: 'success',
        message: hasAgreement
          ? `Deal ${forwardedDealCode} cleared and forwarded to Operations! Official agreement email dispatched to ${forwardedClientEmail}.`
          : `Deal ${forwardedDealCode} cleared and forwarded to Operations!`,
      });
      onRefreshParent?.();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Clearance failed.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!selectedDeal || !deficiencyNotes.trim()) return;
    try {
      setActionLoading(true);
      setFeedback(null);
      await api.post(`/deals/${selectedDeal.id}/legal-verify`, {
        action: 'REJECT',
        notes: deficiencyNotes.trim(),
      });
      setFeedback({ type: 'warning', message: `Deficiency raised on ${selectedDeal.dealCode}. Returned to BDM/Client.` });
      setDeficiencyNotes('');
      await fetchLegalQueue({ selectNextPending: true });
      onRefreshParent();
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Failed to raise deficiency.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleReturnToAccounts = async () => {
    if (!selectedDeal || !deficiencyNotes.trim()) return;
    try {
      setActionLoading(true);
      setFeedback(null);
      await api.post(`/deals/${selectedDeal.id}/legal-return-accounts`, {
        notes: deficiencyNotes.trim(),
      });
      setFeedback({
        type: 'warning',
        message: `${selectedDeal.dealCode} returned to Accounts for payment/account re-verification.`,
      });
      setDeficiencyNotes('');
      await fetchLegalQueue({ selectNextPending: true });
      onRefreshParent();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || 'Failed to return file to Accounts.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleDocVerify = async (docId, currentStatus) => {
    if (!selectedDeal) return;
    const dealId = selectedDeal.id;
    const nextStatus = !currentStatus;

    const applyDocUpdate = (docPatch) => {
      setSelectedDeal((prev) => {
        if (!prev || prev.id !== dealId) return prev;
        return {
          ...prev,
          documents: (prev.documents || []).map((doc) =>
            doc.id === docId ? { ...doc, ...docPatch } : doc
          ),
        };
      });
      setDeals((prev) =>
        prev.map((d) =>
          d.id !== dealId
            ? d
            : {
                ...d,
                documents: (d.documents || []).map((doc) =>
                  doc.id === docId ? { ...doc, ...docPatch } : doc
                ),
              }
        )
      );
    };

    const previousDoc = (selectedDeal.documents || []).find((doc) => doc.id === docId);

    // 1. Optimistic instant UI toggle (0ms latency)
    applyDocUpdate({
      isVerified: nextStatus,
      verifiedAt: nextStatus ? new Date().toISOString() : null,
      verifiedByUser: nextStatus ? { role: currentUser?.role || 'LEGAL' } : null,
    });

    try {
      const res = await api.patch(`/documents/${docId}/verify`, {
        isVerified: nextStatus,
      });
      if (res.data?.document) {
        applyDocUpdate(res.data.document);
      }
    } catch (err) {
      // Revert on failure
      if (previousDoc) {
        applyDocUpdate(previousDoc);
      } else {
        applyDocUpdate({ isVerified: currentStatus });
      }
      toast.error('Failed to update document status.');
    }
  };

  const handlePreviewDoc = async (docId) => {
    try {
      const res = await api.get(`/documents/${docId}/signed-url`);
      setPreviewDoc(res.data);
    } catch (err) {
      toast.error('Failed to preview document.');
    }
  };

  const handlePreviewLocalFile = (file) => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setPreviewDoc({
      fileName: file.name,
      mimeType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : ''),
      signedUrl: objectUrl,
      isObjectUrl: true,
    });
  };

  // Helper document finders
  const handleExportLegalExcel = async () => {
    if (!deals || deals.length === 0) {
      toast.warning('No legal deals available to export.');
      return;
    }
    try {
      setExportingExcel(true);
      const filePaths = [];
      deals.forEach((d) => {
        if (d.legalAgreementUrl) filePaths.push(d.legalAgreementUrl);
        (d.documents || []).forEach((doc) => {
          const isUnsigned =
            doc.documentType === 'LEGAL_AGREEMENT' ||
            doc.title?.toLowerCase().includes('legal service agreement');
          const isSigned =
            doc.title?.toLowerCase().includes('signed document') ||
            doc.title?.toLowerCase().includes('signed agreement');
          if ((isUnsigned || isSigned) && doc.fileUrl) {
            filePaths.push(doc.fileUrl);
          }
        });
      });

      let signedUrlMap = {};
      if (filePaths.length > 0) {
        const res = await api.post('/documents/signed-urls', {
          filePaths: [...new Set(filePaths)],
          expiresIn: 604800, // 7 days
        });
        signedUrlMap = res.data?.urls || {};
      }

      exportLegalDealsToExcel(deals, signedUrlMap, 'Legal_Compliance_Report.xlsx');
      toast.success('Legal compliance Excel report exported with agreement links!');
    } catch (err) {
      console.error('Export legal Excel error:', err);
      toast.error('Failed to export Legal Excel report.');
    } finally {
      setExportingExcel(false);
    }
  };

  const allDocs = selectedDeal?.documents || [];
  const companyPanDoc = allDocs.find(
    (d) => d.documentType === 'COMPANY_PAN' || (d.documentType === 'KYC_PAN' && d.title?.toLowerCase().includes('pan'))
  );
  const legalAgreementDoc =
    allDocs.find(
      (d) => d.fileUrl && selectedDeal?.legalAgreementUrl && d.fileUrl === selectedDeal.legalAgreementUrl
    ) ||
    [...allDocs]
      .filter(
        (d) =>
          d.documentType === 'LEGAL_AGREEMENT' ||
          d.title?.toLowerCase().includes('legal service agreement')
      )
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0] ||
    null;
  const signedAgreementDocs = allDocs.filter(
    (d) =>
      d.title?.toLowerCase().includes('signed document') ||
      d.title?.toLowerCase().includes('signed agreement')
  );
  const isDealForwarded = Boolean(
    selectedDeal &&
      selectedDeal.stage !== 'STAGE_05_LEGAL_VERIFICATION' &&
      selectedDeal.stage !== 'STAGE_05_LEGAL_REJECTED'
  );
  const isForwardedStage = (d) =>
    d.stage !== 'STAGE_05_LEGAL_VERIFICATION' && d.stage !== 'STAGE_05_LEGAL_REJECTED';
  const dealHasSignedAgreement = (d) => Boolean(d?.documents?.some(isSignedAgreementDoc));
  const matchesSelectedDate = (d) => {
    if (!selectedDate) return true;
    if (!isForwardedStage(d)) {
      return getLegalRequestDateKey(d) === selectedDate;
    }
    if (dealHasSignedAgreement(d)) {
      return getLegalSignedDateKey(d) === selectedDate;
    }
    return getLegalForwardedDateKey(d) === selectedDate;
  };
  const dateFilteredDeals = selectedDate ? deals.filter(matchesSelectedDate) : deals;
  const dealHasAgreement = (d) =>
    Boolean(
      d?.legalAgreementUrl ||
        d?.documents?.some(
          (doc) =>
            doc.documentType === 'LEGAL_AGREEMENT' ||
            doc.title?.toLowerCase().includes('legal service agreement')
        )
    );
  const pendingQueueDeals = dateFilteredDeals.filter((d) => !isForwardedStage(d));
  const forwardedQueueDeals = dateFilteredDeals.filter(
    (d) => isForwardedStage(d) && !dealHasSignedAgreement(d)
  );
  const signedAgreementsQueueDeals = dateFilteredDeals.filter(
    (d) => isForwardedStage(d) && dealHasSignedAgreement(d)
  );
  const normalizedQueueSearch = queueSearch.trim().toLowerCase();
  const matchesQueueSearch = (d) => {
    if (!normalizedQueueSearch) return true;
    return (
      d.client?.companyName?.toLowerCase().includes(normalizedQueueSearch) ||
      d.dealCode?.toLowerCase().includes(normalizedQueueSearch) ||
      d.bdm?.fullName?.toLowerCase().includes(normalizedQueueSearch)
    );
  };
  const visibleQueueDeals = (
    activeQueueTab === 'forwarded'
      ? forwardedQueueDeals.filter((d) => {
          if (forwardedAgreementFilter === 'WITH_AGREEMENT') return dealHasAgreement(d);
          if (forwardedAgreementFilter === 'WITHOUT_AGREEMENT') return !dealHasAgreement(d);
          return true;
        })
      : activeQueueTab === 'signed'
        ? signedAgreementsQueueDeals
        : pendingQueueDeals
  ).filter(matchesQueueSearch);

  useEffect(() => {
    if (loading) return;
    if (visibleQueueDeals.length === 0) {
      if (selectedDeal !== null) {
        setSelectedDeal(null);
      }
      return;
    }
    const stillVisible = selectedDeal && visibleQueueDeals.some((d) => d.id === selectedDeal.id);
    if (!stillVisible) {
      handleSelectDeal(visibleQueueDeals[0]);
    }
  }, [activeQueueTab, loading, visibleQueueDeals.map((d) => d.id).join(','), selectedDeal?.id]);
  const paymentProofDocs = allDocs.filter((d) => d.documentType === 'PAYMENT_PROOF');
  const directorKycDocs = allDocs.filter((d) => ['KYC_PAN', 'KYC_AADHAAR', 'ADDRESS_PROOF'].includes(d.documentType));
  const statutoryDocs = allDocs.filter((d) =>
    ['COMPANY_PAN', 'INCORPORATION_FORM', 'BOARD_RESOLUTION', 'DSC_TOKEN'].includes(d.documentType)
  );
  const otherDocs = allDocs.filter(
    (d) =>
      ![
        'COMPANY_PAN',
        'INCORPORATION_FORM',
        'BOARD_RESOLUTION',
        'DSC_TOKEN',
        'KYC_PAN',
        'KYC_AADHAAR',
        'ADDRESS_PROOF',
        'PAYMENT_PROOF',
        'LEGAL_AGREEMENT',
      ].includes(d.documentType) &&
      d.id !== legalAgreementDoc?.id &&
      !d.title?.toLowerCase().includes('signed document') &&
      !d.title?.toLowerCase().includes('signed agreement')
  );

  const verifiedDocsCount = allDocs.filter((d) => d.isVerified).length;
  const firstPayment = selectedDeal?.payments?.[0];

  if (loading && deals.length === 0) {
    return (
      <PortalLoader
        title="Loading Legal Scrutiny Desk"
        subtitle="Fetching compliance dossiers, KYC documents, and agreements..."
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
              <Scale className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 tracking-tight">Legal Scrutiny & Compliance Desk</h2>
              <p className="text-xs text-slate-500">
                Stage 05: Scrutinize complete BDM deal dossier, upload legal service agreement & verify statutory compliance
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">
            {pendingQueueDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_VERIFICATION').length} Awaiting Scrutiny
          </div>
          {pendingQueueDeals.some((d) => d.stage === 'STAGE_05_LEGAL_REJECTED') && (
            <div className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {pendingQueueDeals.filter((d) => d.stage === 'STAGE_05_LEGAL_REJECTED').length} Deficiencies
            </div>
          )}
          <div className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
            {forwardedQueueDeals.length} Forwarded
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center justify-between border ${
            feedback.type === 'success'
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

      {/* Split Screen Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[640px]">
        {/* LEFT PANE: Queue List (4 cols) */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-sm">
          <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Legal Queue ({visibleQueueDeals.length})
              </span>
              <button
                onClick={fetchLegalQueue}
                className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1.5 font-medium px-2 py-1 rounded hover:bg-slate-200/60 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>

            {/* Horizontal Segmented Tabs: Pending / Forwarded / Signed with Count Badges */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 border border-slate-200">
              {[
                { id: 'pending', label: 'Pending', count: pendingQueueDeals.length, badgeClass: 'bg-amber-100 text-amber-800' },
                { id: 'forwarded', label: 'Forwarded', count: forwardedQueueDeals.length, badgeClass: 'bg-emerald-100 text-emerald-800' },
                { id: 'signed', label: 'Signed', count: signedAgreementsQueueDeals.length, badgeClass: 'bg-indigo-100 text-indigo-800' },
              ].map((tab) => {
                const isActive = activeQueueTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveQueueTab(tab.id)}
                    className={`flex-1 py-1.5 px-2 rounded-md text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none tabular-nums ${
                        isActive ? tab.badgeClass : 'bg-slate-300/70 text-slate-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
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
                  title="Filter legal requests by date"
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

            {/* Sub-filter for Forwarded tab: With Agreement vs Without Agreement */}
            {activeQueueTab === 'forwarded' && (
              <div className="flex items-stretch gap-1 text-[11px]">
                {[
                  { id: 'ALL', label: 'All', count: forwardedQueueDeals.length },
                  { id: 'WITH_AGREEMENT', label: 'With Agreement', count: forwardedQueueDeals.filter(dealHasAgreement).length },
                  { id: 'WITHOUT_AGREEMENT', label: 'Without', count: forwardedQueueDeals.filter((d) => !dealHasAgreement(d)).length },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setForwardedAgreementFilter(opt.id)}
                    className={`flex-1 py-1.5 px-1.5 rounded border font-semibold transition cursor-pointer flex flex-col items-center justify-center leading-tight text-center ${
                      forwardedAgreementFilter === opt.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span className="whitespace-nowrap">{opt.label}</span>
                    <span className={`text-[10px] font-bold mt-0.5 ${forwardedAgreementFilter === opt.id ? 'text-slate-200' : 'text-slate-500'}`}>
                      ({opt.count})
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2.5 space-y-1.5">
            {visibleQueueDeals.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-sm">
                <CheckCircle2 className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                {normalizedQueueSearch
                  ? `No deals match "${queueSearch.trim()}".`
                  : selectedDate
                    ? `No legal requests found for ${selectedDate}.`
                    : activeQueueTab === 'forwarded'
                      ? 'No forwarded deals match this filter.'
                      : activeQueueTab === 'signed'
                        ? 'No deals with signed agreements yet.'
                        : 'Queue is clear. No files awaiting legal scrutiny.'}
              </div>
            ) : (
              visibleQueueDeals.map((d) => {
                const isSelected = selectedDeal?.id === d.id;
                const isRejected = d.stage === 'STAGE_05_LEGAL_REJECTED';
                const isForwarded = d.stage !== 'STAGE_05_LEGAL_VERIFICATION' && d.stage !== 'STAGE_05_LEGAL_REJECTED';
                const hasAgr = dealHasAgreement(d);
                const preCrmPayment = Array.isArray(d.payments)
                  ? d.payments.find((p) => p.trancheNumber === 0)
                  : null;
                const isPreCrmDeal = Boolean(preCrmPayment);

                return (
                  <div
                    key={d.id}
                    onClick={() => handleSelectDeal(d)}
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
                      {isForwarded ? (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            hasAgr
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {hasAgr ? 'With Agreement' : 'Without Agreement'}
                        </span>
                      ) : (
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            isRejected
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          }`}
                        >
                          {isRejected ? 'Deficiency' : 'Verified by Accts'}
                        </span>
                      )}
                    </div>

                    <div className="font-bold text-sm text-slate-900 mt-2 truncate">
                      {d.client.companyName}
                    </div>

                    <div className="text-xs text-slate-500 flex items-center justify-between mt-2 pt-1.5 border-t border-slate-100 font-medium">
                      <span>Services: <strong className="text-slate-800 font-mono tabular-nums">{d.services?.length || 0}</strong></span>
                      <span className="text-slate-600">Docs: <strong className="text-slate-800 font-mono tabular-nums">{d.documents?.length || 0}</strong></span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANE: Scrutiny Checklist & Decision (8 cols) */}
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
                  <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>Client: <strong className="text-slate-800">{selectedDeal.client.clientName}</strong> ({selectedDeal.client.phone})</span>
                    <span>•</span>
                    <span>Lead BDM: <strong className="text-slate-800">{selectedDeal.bdm?.fullName}</strong></span>
                    {selectedDeal.coBdms?.length > 0 && (
                      <>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3 text-slate-500" />
                          Co-BDMs: <strong className="text-slate-800">{selectedDeal.coBdms.map((b) => b.fullName).join(', ')}</strong>
                        </span>
                      </>
                    )}
                    <span>•</span>
                    <span className="text-emerald-700 font-semibold">✓ Accounts Cleared</span>
                    {isSelectedPreCrm && (
                      <>
                        <span>•</span>
                        <span className="font-semibold text-amber-800">
                          Already Collected: ₹{Math.round(Number(selectedPreCrmPayment?.amount || 0)).toLocaleString('en-IN')}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => onOpenDossier(selectedDeal.id)}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md border border-slate-300 flex items-center gap-1.5 transition shadow-sm flex-shrink-0"
                >
                  <Eye className="w-4 h-4" /> View Full Dossier
                </button>
              </div>
                );
              })()}

              {selectedDeal.currentDiscrepancy && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <div className="font-bold">Returned from Operations with Discrepancy:</div>
                    <div className="mt-0.5">{selectedDeal.currentDiscrepancy}</div>
                    <div className="text-[11px] text-rose-700 mt-1">
                      If this requires BDM correction, use &quot;Raise Deficiency / Return to BDM&quot; below.
                    </div>
                  </div>
                </div>
              )}



              {/* 1. COMPLETE CLIENT & ENTITY PROFILE (FILLED BY BDM) */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <Building className="w-4 h-4 text-slate-600" /> 1. Client & Entity Profile (Filled by BDM)
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600 font-mono">
                    Client ID: {selectedDeal.clientId ? selectedDeal.clientId.substring(0, 8) : 'N/A'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  {/* Company Name & Contact Person */}
                  <div className="p-3 bg-white border border-slate-200 rounded-lg shadow-xs space-y-1">
                    <span className="text-slate-500 text-[11px] font-medium block">Company & Primary Contact</span>
                    <div className="font-bold text-sm text-slate-900 truncate">{selectedDeal.client.companyName}</div>
                    <div className="text-slate-700 font-medium flex items-center gap-1.5 mt-0.5">
                      <User className="w-3 h-3 text-slate-400" /> {selectedDeal.client.clientName}
                    </div>
                    <div className="text-slate-500 text-[11px] flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-slate-400" /> {selectedDeal.client.phone}
                    </div>
                    <div className="text-slate-500 text-[11px] flex items-center gap-1.5 truncate">
                      <Mail className="w-3 h-3 text-slate-400" /> {selectedDeal.client.email}
                    </div>
                  </div>

                  {/* Company PAN & CA Consultant */}
                  <div className="p-3 bg-white border border-slate-200 rounded-lg shadow-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 text-[11px] font-medium">Company PAN</span>
                      {companyPanDoc && (
                        <button
                          type="button"
                          onClick={() => handlePreviewDoc(companyPanDoc.id)}
                          className="text-[11px] text-brand-600 hover:text-brand-800 font-semibold flex items-center gap-1 hover:underline"
                        >
                          <Eye className="w-3 h-3" /> Preview PAN Card
                        </button>
                      )}
                    </div>
                    <div className="font-mono font-bold text-sm text-slate-900 bg-slate-50 px-2 py-1 rounded border border-slate-200 flex items-center justify-between">
                      <span>{selectedDeal.client.panNumber || 'Not Provided'}</span>
                      {selectedDeal.client.panNumber && (
                        <span className="text-[10px] text-emerald-700 font-sans font-semibold">Valid Format</span>
                      )}
                    </div>
                    <div className="pt-1">
                      <span className="text-slate-500 text-[11px] font-medium block">CA / Consultant Name:</span>
                      <div className="font-medium text-slate-800 mt-0.5">
                        {selectedDeal.client.consultantName || <span className="text-slate-400 italic">Direct Client (No Consultant)</span>}
                      </div>
                    </div>
                  </div>

                  {/* Industry, Sector & GST */}
                  <div className="p-3 bg-white border border-slate-200 rounded-lg shadow-xs space-y-1.5">
                    <div>
                      <span className="text-slate-500 text-[11px] font-medium block">Business Classification</span>
                      <div className="font-semibold text-slate-800 mt-0.5">
                        {selectedDeal.client.industry || 'Not Specified'} • {selectedDeal.client.sector || 'General'}
                      </div>
                    </div>
                    <div className="pt-1 border-t border-slate-100">
                      <span className="text-slate-500 text-[11px] font-medium block">GST Status & GSTIN</span>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5">
                        {selectedDeal.client.gstStatus ? (
                          <span className="text-emerald-700">GST: {selectedDeal.client.gstin || 'Active'}</span>
                        ) : (
                          <span className="text-slate-500 font-sans">Non-GST Applicable</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Registered / Billing Address */}
                <div className="p-3 bg-white border border-slate-200 rounded-lg shadow-xs text-xs space-y-1">
                  <div className="flex items-center gap-1.5 text-slate-500 font-medium">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span>Registered Address & Location:</span>
                  </div>
                  <div className="text-slate-800 font-medium leading-relaxed">
                    {selectedDeal.client.billingAddress || 'No detailed address provided'}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1 font-mono">
                    <span>City: <strong className="text-slate-800 font-sans">{selectedDeal.client.city || 'N/A'}</strong></span>
                    <span>•</span>
                    <span>State: <strong className="text-slate-800 font-sans">{selectedDeal.client.state || 'N/A'}</strong></span>
                    <span>•</span>
                    <span>Pincode: <strong className="text-slate-800">{selectedDeal.client.pincode || 'N/A'}</strong></span>
                  </div>
                </div>

                <CoiExtractedCard deal={selectedDeal} enteredPan={selectedDeal.client?.panNumber} />
              </div>

              {/* 2. SERVICES & COMMERCIAL DETAILS (FILLED BY BDM) */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-slate-600" /> 2. Services & Commercial Terms (Filled by BDM)
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                    {selectedDeal.services?.length || 0} Service{(selectedDeal.services?.length || 0) === 1 ? '' : 's'} Booked
                  </span>
                </div>

                {/* Services Table */}
                <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto shadow-xs">
                  <table className="w-full text-left text-xs min-w-[500px]">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">Service Name</th>
                        <th className="py-2.5 px-3 font-bold text-right">Professional Fee</th>
                        <th className="py-2.5 px-3 font-bold text-right">GST</th>
                        <th className="py-2.5 px-3 font-bold text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedDeal.services?.map((svc) => (
                        <tr key={svc.id} className="text-slate-800 hover:bg-slate-50/50">
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{svc.serviceName}</td>
                          <td className="py-2.5 px-3 font-mono text-right text-slate-700">
                            ₹{Number(svc.serviceFee).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right text-slate-500">
                            ₹{Number(svc.govtFee).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-right text-slate-900">
                            ₹{(Number(svc.serviceFee) + Number(svc.govtFee)).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Financial Summary (Standard Amount - Deal Amount - Received Amount - Pending Amount with GST) */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Deal Financial Summary
                  </div>
                  <DealFinancialMetrics
                    standardAmount={
                      parseFloat(selectedDeal.standardAmount) > 0
                        ? selectedDeal.standardAmount
                        : selectedDeal.services?.reduce(
                            (sum, s) =>
                              sum + (parseFloat(s.standardAmount) || (parseFloat(s.serviceFee) || 0) + (parseFloat(s.govtFee) || 0)),
                            0
                          ) || selectedDeal.totalAmount
                    }
                    dealAmount={selectedDeal.totalAmount}
                    receivedAmount={selectedDeal.amountReceived}
                    pendingAmount={selectedDeal.pendingAmount}
                    receivingAccount={selectedDeal.receivingAccount}
                    disbursementPercentage={selectedDeal.disbursementPercentage}
                  />
                </div>

                {/* All Payment Tranches & Verification Notes */}
                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center justify-between">
                    <span>Recorded Payment Tranches ({selectedDeal.payments?.length || 0})</span>
                    <span className="text-[11px] text-slate-500 font-normal">
                      {selectedDeal.payments?.filter((p) => p.status === 'VERIFIED').length} of {selectedDeal.payments?.length || 0} Tranches Verified
                    </span>
                  </div>

                  {selectedDeal.payments && selectedDeal.payments.length > 0 ? (
                    selectedDeal.payments.map((p) => {
                      const isVerified = p.status === 'VERIFIED';
                      const isPending = p.status === 'PENDING_VERIFICATION';
                      const isRejected = p.status === 'REJECTED';

                      return (
                        <div
                          key={p.id}
                          className={`p-3.5 border rounded-lg shadow-xs text-xs space-y-2 transition ${
                            isVerified
                              ? 'bg-emerald-50/80 border-emerald-300'
                              : isRejected
                              ? 'border-rose-300 bg-rose-50/20'
                              : 'border-amber-300 bg-amber-50/20'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-semibold text-slate-800 flex items-center gap-2 flex-wrap">
                              <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                              <span className="font-bold text-slate-900 text-sm">
                                Tranche #{p.trancheNumber}: ₹{Number(p.amount).toLocaleString('en-IN')}
                              </span>
                              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-medium">
                                {p.paymentMode}
                              </span>
                              <span
                                className={`text-[10px] px-2.5 py-0.5 rounded font-bold border shadow-xs ${
                                  isVerified
                                    ? 'bg-emerald-700 text-white border-emerald-800'
                                    : isRejected
                                    ? 'bg-rose-700 text-white border-rose-800'
                                    : 'bg-amber-100 text-amber-900 border-amber-300'
                                }`}
                              >
                                {isVerified ? '✓ Verified by Accounts' : isRejected ? '✕ Rejected' : '⏳ Awaiting Accounts Verification'}
                              </span>
                              {p.accountName && (
                                <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
                                  A/c: {p.accountName}
                                </span>
                              )}
                              {p.paymentMode === 'CASH' && p.cashCollectorName && (
                                <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-300">
                                  Cash Collector: {p.cashCollectorName}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-slate-600 text-[11px]">
                              UTR / Ref: <strong className="text-slate-900">{p.transactionReference}</strong> • {new Date(p.paymentDate).toLocaleDateString()}
                            </span>
                          </div>

                          {/* Tranche Payment Remark (BDM) */}
                          <div className="text-slate-700 bg-slate-50 p-2 rounded border border-slate-200 flex items-start gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-slate-500 mt-0.5 flex-shrink-0" />
                            <div>
                              <span className="font-semibold text-slate-900">
                                {p.trancheNumber === 1 ? 'Payment Remark: ' : `Tranche #${p.trancheNumber} Remark: `}
                              </span>
                              <span className={p.remarks ? '' : 'text-slate-400 italic'}>
                                {p.remarks || 'No remark filled'}
                              </span>
                            </div>
                          </div>

                          {/* Accounts Narration */}
                          <div className="text-indigo-900 bg-indigo-50/50 p-2 rounded border border-indigo-200 flex items-start gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-indigo-600 mt-0.5 flex-shrink-0" />
                            <div>
                              <span className="font-semibold">Accounts Narration: </span>
                              <span className={p.narration ? '' : 'text-indigo-700/70 italic'}>
                                {p.narration || 'No narration filled'}
                              </span>
                            </div>
                          </div>

                          {/* Tranche Verification Note */}
                          {p.verificationNotes && (
                            <div className="text-emerald-800 bg-emerald-50/60 p-2 rounded border border-emerald-200 flex items-start gap-1.5">
                              <Check className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                              <div>
                                <span className="font-semibold">Accounts Verification Clearance Note: </span>
                                <span>{p.verificationNotes}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3 text-slate-400 text-center italic bg-slate-50 rounded border border-slate-200">
                      No payment tranches recorded.
                    </div>
                  )}

                  {/* Clearance Notes from Accounts Desk (if recorded on deal level) */}
                  
                </div>
              </div>

              {/* 3. DIRECTORS & GOVERNANCE IDENTITY (FILLED BY BDM) */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <User className="w-4 h-4 text-slate-500" /> 3. Director Information Consistency (Filled by BDM)
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                    {selectedDeal.client.directors?.length || 0} Director{(selectedDeal.client.directors?.length || 0) === 1 ? '' : 's'}
                  </span>
                </div>

                {selectedDeal.client.directors?.length > 0 ? (
                  <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto shadow-xs">
                    <table className="w-full text-left text-xs min-w-[500px]">
                      <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3.5 font-bold">Director Name</th>
                          <th className="py-2.5 px-3.5 font-bold">DIN</th>
                          <th className="py-2.5 px-3.5 font-bold">PAN</th>
                          <th className="py-2.5 px-3.5 font-bold">Email</th>
                          <th className="py-2.5 px-3.5 font-bold">Phone</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedDeal.client.directors?.map((d) => (
                          <tr key={d.id} className="text-slate-800 hover:bg-slate-50/50">
                            <td className="py-2.5 px-3.5 font-bold text-slate-900">{d.name}</td>
                            <td className="py-2.5 px-3.5 font-mono font-medium">{d.din || 'New Allotment'}</td>
                            <td className="py-2.5 px-3.5 font-mono font-medium">{d.pan || 'N/A'}</td>
                            <td className="py-2.5 px-3.5 text-slate-600">{d.email || 'N/A'}</td>
                            <td className="py-2.5 px-3.5 text-slate-600">{d.phone || 'N/A'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 bg-white border border-slate-200 rounded-lg text-slate-500 text-xs italic text-center">
                    No directors were entered by BDM during initial onboarding.
                  </div>
                )}
              </div>

              {/* 4. COMPLETE DOCUMENT SCRUTINY VAULT (ALL DOCUMENTS UPLOADED BY BDM) */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <FileCheck className="w-4 h-4 text-brand-600" /> 4. Complete Document Scrutiny Vault ({allDocs.length} Documents)
                  </div>
                  <div className="flex items-center space-x-2 text-xs">
                    <span className="px-2.5 py-0.5 rounded-full font-semibold border bg-emerald-50 text-emerald-800 border-emerald-200">
                      ✓ {verifiedDocsCount} / {allDocs.length} Verified
                    </span>
                    {allDocs.length - verifiedDocsCount > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full font-semibold border bg-amber-50 text-amber-800 border-amber-200">
                        {allDocs.length - verifiedDocsCount} Pending
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-500">
                  Tick each document to mark legal verification. Click <strong>Preview</strong> to inspect the uploaded original document in high-res view.
                </p>

                {allDocs.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 text-xs bg-white border border-slate-200 rounded-xl">
                    <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    No documents have been uploaded for this deal yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Category: Company & Statutory */}
                    {statutoryDocs.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                          <Building className="w-3.5 h-3.5 text-slate-500" /> Company Statutory & Registration Documents ({statutoryDocs.length})
                        </span>
                        <div className="space-y-1.5">
                          {statutoryDocs.map((doc) => (
                            <DocRow
                              key={doc.id}
                              doc={doc}
                              onToggleVerify={handleToggleDocVerify}
                              onPreview={handlePreviewDoc}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Category: Director KYC */}
                    {directorKycDocs.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-slate-500" /> Director KYC Documents ({directorKycDocs.length})
                        </span>
                        <div className="space-y-1.5">
                          {directorKycDocs.map((doc) => (
                            <DocRow
                              key={doc.id}
                              doc={doc}
                              onToggleVerify={handleToggleDocVerify}
                              onPreview={handlePreviewDoc}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Category: Payment Proofs */}
                    {paymentProofDocs.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5 text-slate-500" /> Payment Proofs & Bank Receipts ({paymentProofDocs.length})
                        </span>
                        <div className="space-y-1.5">
                          {paymentProofDocs.map((doc) => (
                            <DocRow
                              key={doc.id}
                              doc={doc}
                              onToggleVerify={handleToggleDocVerify}
                              onPreview={handlePreviewDoc}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Category: Other Documents */}
                    {otherDocs.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                          <FileBox className="w-3.5 h-3.5 text-slate-500" /> Other Supporting Attachments ({otherDocs.length})
                        </span>
                        <div className="space-y-1.5">
                          {otherDocs.map((doc) => (
                            <DocRow
                              key={doc.id}
                              doc={doc}
                              onToggleVerify={handleToggleDocVerify}
                              onPreview={handlePreviewDoc}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 5. LEGAL SERVICE AGREEMENT (CLIENT HANDOVER DOCUMENT) */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-brand-600" /> 5. Legal Service Agreement (Optional)
                  </div>
                  {legalAgreementDoc || selectedDeal.legalAgreementUrl ? (
                    <span className="px-2.5 py-0.5 rounded-full font-semibold border bg-emerald-50 text-emerald-800 border-emerald-200 text-xs flex items-center gap-1">
                      <Check className="w-3 h-3" /> Agreement Stored in Vault
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full font-semibold border bg-slate-100 text-slate-600 border-slate-200 text-xs flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Optional — Not Uploaded
                    </span>
                  )}
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-1">
                  <div className="flex items-start gap-2 text-slate-600">
                    <FileText className="w-4 h-4 text-brand-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="leading-relaxed">
                        Upload the finalized legal service agreement drafted by the Legal department. This document is saved securely in storage and attached to the deal record (uploaded agreements are automatically dispatched with complete deal details and attached PDF to the client's registered email upon upload and legal approval).
                      </p>
                    </div>
                  </div>
                </div>

                {/* If agreement already uploaded and not in replacing mode */}
                {(legalAgreementDoc || selectedDeal.legalAgreementUrl) && !isReplacingAgreement ? (
                  <div className="p-4 bg-white border-2 border-emerald-200 rounded-xl shadow-xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center space-x-3 truncate">
                        <div className="w-9 h-9 rounded-lg bg-emerald-100 border border-emerald-200 text-emerald-800 flex items-center justify-center flex-shrink-0">
                          <FileCheck2 className="w-5 h-5" />
                        </div>
                        <div className="truncate">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-900 truncate">
                              {legalAgreementDoc?.title || `Legal Service Agreement - ${selectedDeal.client?.companyName}`}
                            </span>
                            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                              LEGAL AGREEMENT
                            </span>
                          </div>
                          <span className="text-xs text-slate-500 font-mono mt-0.5 block truncate">
                            {legalAgreementDoc?.fileName || 'service_agreement.pdf'}
                            {legalAgreementDoc?.fileSize ? ` • ${(legalAgreementDoc.fileSize / 1024).toFixed(0)} KB` : ''}
                            {legalAgreementDoc?.createdAt ? ` • Uploaded ${new Date(legalAgreementDoc.createdAt).toLocaleDateString()}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        {legalAgreementDoc && (
                          <button
                            type="button"
                            onClick={() => handlePreviewDoc(legalAgreementDoc.id)}
                            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Preview
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsReplacingAgreement(true)}
                          disabled={deletingAgreement}
                          className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded-md text-xs font-semibold border border-slate-300 flex items-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Re-upload
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteAgreement}
                          disabled={deletingAgreement}
                          className="px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 rounded-md text-xs font-semibold border border-rose-200 flex items-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
                          title="Delete Legal Service Agreement"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> {deletingAgreement ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </div>

                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Storage Vault: <strong className="text-slate-800">Stored and linked to deal record</strong></span>
                      </span>
                      <span className="font-mono text-emerald-700 font-semibold">Status: Saved & Verified</span>
                    </div>
                  </div>
                ) : (
                  /* Upload form when not uploaded or when replacing */
                  <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <UploadCloud className="w-4 h-4 text-brand-600" />
                        <span>{isReplacingAgreement ? 'Upload Revised Legal Agreement' : 'Upload Legal Agreement File'}</span>
                      </label>
                      {isReplacingAgreement && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsReplacingAgreement(false);
                            setAgreementFile(null);
                          }}
                          className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel Replace
                        </button>
                      )}
                    </div>

                    <div>
                      <input
                        type="file"
                        id="legal-agreement-file-input"
                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*"
                        disabled={uploadingAgreement || actionLoading}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) setAgreementFile(file);
                        }}
                        className="hidden"
                      />
                      <label
                        htmlFor="legal-agreement-file-input"
                        className={`border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center cursor-pointer transition text-center ${
                          uploadingAgreement || actionLoading
                            ? 'border-brand-500 bg-brand-50/40 text-brand-900 cursor-wait'
                            : agreementFile
                              ? 'border-emerald-400 bg-emerald-50/40 text-emerald-900 hover:bg-emerald-50/60'
                              : 'border-slate-300 hover:border-slate-400 bg-slate-50/50 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {uploadingAgreement ? (
                          <div className="space-y-2 py-2">
                            <UploadCloud className="w-8 h-8 text-brand-600 mx-auto animate-bounce" />
                            <div className="text-xs font-bold text-brand-900">Uploading Legal Agreement to Storage Vault...</div>
                            <div className="text-[11px] text-brand-600">Please wait while document is saved to deal record</div>
                          </div>
                        ) : agreementFile ? (
                          <div className="space-y-1.5 py-1">
                            <FileCheck2 className="w-8 h-8 text-emerald-600 mx-auto" />
                            <div className="text-xs font-bold text-slate-900 truncate max-w-xs mx-auto">
                              {agreementFile.name}
                            </div>
                            <div className="text-[11px] text-emerald-700 font-medium">
                              {(agreementFile.size / 1024).toFixed(0)} KB • Ready to upload on forward (click to change)
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5 py-1">
                            <UploadCloud className="w-8 h-8 text-slate-400 mx-auto" />
                            <div className="text-xs font-bold text-slate-800">
                              Click to select or drag & drop client agreement
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Accepted: PDF, DOCX, DOC, Images (Max 50MB) • Saved when forwarded to Operations
                            </div>
                          </div>
                        )}
                      </label>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <span className="text-[11px] text-slate-400">
                        {agreementFile && !isDealForwarded
                          ? `Selected file will be uploaded to storage and saved to DB when you click "Clear Compliance & Forward to Operations".`
                          : `Agreement will be saved to storage vault and automatically emailed to ${selectedDeal.client?.email || 'the client'} upon compliance approval.`}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {agreementFile && (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePreviewLocalFile(agreementFile)}
                              disabled={uploadingAgreement || actionLoading}
                              className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Eye className="w-3 h-3" /> Preview
                            </button>
                            <button
                              type="button"
                              onClick={() => setAgreementFile(null)}
                              disabled={uploadingAgreement || actionLoading}
                              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Remove
                            </button>
                          </>
                        )}
                        {agreementFile && isDealForwarded && (
                          <button
                            type="button"
                            onClick={() => handleUploadAgreement(agreementFile)}
                            disabled={uploadingAgreement}
                            className="px-3 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {uploadingAgreement ? 'Saving...' : 'Save Agreement'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 5B. SIGNED AGREEMENT (ONLY FOR FORWARDED DEALS — NO CLIENT EMAIL) */}
              {isDealForwarded && (
                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-emerald-600" /> Signed Agreement (Signed Documents Vault)
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full font-semibold border bg-slate-100 text-slate-600 border-slate-200 text-[11px]">
                      Internal Record Only • No Client Email
                    </span>
                  </div>

                  {signedAgreementDocs.length > 0 && (
                    <div className="space-y-2">
                      {signedAgreementDocs.map((sDoc) => (
                        <div
                          key={sDoc.id}
                          className="p-3 bg-white border border-emerald-200 rounded-lg flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="truncate">
                            <div className="font-bold text-slate-900 truncate">{sDoc.title}</div>
                            <div className="text-[11px] text-slate-500 font-mono truncate">
                              {sDoc.fileName}
                              {sDoc.createdAt ? ` • Uploaded ${new Date(sDoc.createdAt).toLocaleDateString()}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handlePreviewDoc(sDoc.id)}
                              className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> Preview
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSignedAgreement(sDoc)}
                              disabled={deletingSignedDocId === sDoc.id}
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="Delete wrong signed agreement"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {deletingSignedDocId === sDoc.id ? 'Deleting...' : 'Delete'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <input
                      type="file"
                      id="signed-agreement-file-input"
                      accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*"
                      disabled={uploadingSignedAgreement}
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        setSignedAgreementFile(file);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    <label
                      htmlFor="signed-agreement-file-input"
                      className="flex-1 border-2 border-dashed border-slate-300 hover:border-slate-400 bg-white hover:bg-slate-50 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition text-xs"
                    >
                      <span className="flex items-center gap-2 truncate text-slate-700 font-semibold">
                        <UploadCloud className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="truncate">
                          {signedAgreementFile
                            ? signedAgreementFile.name
                            : 'Choose Signed Agreement file (PDF, DOC, Image)...'}
                        </span>
                      </span>
                      {signedAgreementFile && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setSignedAgreementFile(null);
                          }}
                          className="text-slate-400 hover:text-slate-700 p-0.5 shrink-0"
                          title="Clear selected file"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </label>

                    <button
                      type="button"
                      onClick={() => handleUploadSignedAgreement(signedAgreementFile)}
                      disabled={!signedAgreementFile || uploadingSignedAgreement}
                      className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      <FileCheck2 className="w-4 h-4" />
                      <span>{uploadingSignedAgreement ? 'Submitting...' : 'Submit Signed Agreement'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 6. LEGAL DECISION CONTROLS (ONLY FOR PENDING SCRUTINY / DEFICIENCY DEALS) */}
              {!isDealForwarded && (
                <div className="bg-white border border-slate-200 rounded-xl p-4.5 space-y-3.5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      6. Scrutiny Clearance / Deficiency Action
                    </h4>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="flex items-center gap-1 font-medium text-slate-600">
                        {selectedDeal.client.panNumber ? (
                          <span className="text-emerald-700 font-semibold flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> PAN Present
                          </span>
                        ) : (
                          <span className="text-rose-700 font-semibold flex items-center gap-0.5">
                            <AlertCircle className="w-3 h-3" /> PAN Missing
                          </span>
                        )}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="flex items-center gap-1 font-medium text-slate-600">
                        {legalAgreementDoc || selectedDeal.legalAgreementUrl || agreementFile ? (
                          <span className="text-emerald-700 font-semibold flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> Agreement Attached
                          </span>
                        ) : (
                          <span className="text-slate-500 font-medium flex items-center gap-0.5">
                            <Clock className="w-3 h-3" /> Agreement Optional
                          </span>
                        )}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="flex items-center gap-1 font-medium text-slate-600">
                        {allDocs.length > 0 && verifiedDocsCount === allDocs.length ? (
                          <span className="text-emerald-700 font-semibold flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> All Docs Verified
                          </span>
                        ) : (
                          <span className="text-amber-700 font-semibold flex items-center gap-0.5">
                            <Clock className="w-3 h-3" /> {verifiedDocsCount}/{allDocs.length} Verified
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs text-slate-700 font-medium block">
                      Deficiency Reason (if returning to BDM):
                    </label>
                    <select
                      onChange={(e) => setDeficiencyNotes(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-slate-800"
                    >
                      <option value="">-- Choose standard deficiency reason --</option>
                      {COMMON_LEGAL_DEFICIENCIES.map((r, i) => (
                        <option key={i} value={r}>{r}</option>
                      ))}
                    </select>

                    <textarea
                      rows={2}
                      value={deficiencyNotes}
                      onChange={(e) => setDeficiencyNotes(e.target.value)}
                      placeholder="Describe missing documents, spelling discrepancies, or corrections needed..."
                      className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-slate-800"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <button
                        onClick={handleReject}
                        disabled={!deficiencyNotes.trim() || actionLoading}
                        className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-rose-50 text-rose-700 rounded-lg text-xs font-semibold border border-rose-300 transition disabled:opacity-40 cursor-pointer"
                      >
                        Raise Deficiency (Return to BDM)
                      </button>
                      <button
                        onClick={handleReturnToAccounts}
                        disabled={!deficiencyNotes.trim() || actionLoading}
                        className="w-full sm:w-auto px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-xs font-semibold border border-amber-300 transition disabled:opacity-40 cursor-pointer"
                        title="Return to Accounts if payment/account verification was forwarded in error"
                      >
                        Back to Accounts (Discrepancy)
                      </button>
                    </div>

                    <button
                      onClick={handleApprove}
                      disabled={actionLoading}
                      className="w-full sm:w-auto px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Clear Compliance & Forward to Operations (Stage 05)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
              <CheckCircle2 className="w-10 h-10 text-slate-300 mb-3" />
              <div className="text-sm font-semibold text-slate-600">
                {activeQueueTab === 'pending' && visibleQueueDeals.length === 0
                  ? 'There are no pending deals for now.'
                  : activeQueueTab === 'forwarded' && visibleQueueDeals.length === 0
                    ? 'No forwarded deals match this filter.'
                    : activeQueueTab === 'signed' && visibleQueueDeals.length === 0
                      ? 'No deals with signed agreements yet.'
                      : 'Select a file from the legal queue to review compliance.'}
              </div>
              {activeQueueTab === 'pending' && visibleQueueDeals.length === 0 && (
                <p className="text-xs text-slate-400 mt-1">
                  All accounts-verified deals have been processed or forwarded.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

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
                onClick={() => {
                  if (previewDoc?.isObjectUrl && previewDoc?.signedUrl) {
                    URL.revokeObjectURL(previewDoc.signedUrl);
                  }
                  setPreviewDoc(null);
                }}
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
              ) : previewDoc.mimeType?.startsWith('image/') || !previewDoc.isObjectUrl ? (
                <img
                  src={previewDoc.signedUrl}
                  alt="Preview"
                  className="max-w-full max-h-full object-contain rounded"
                />
              ) : (
                <div className="text-center p-6 space-y-3">
                  <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                  <div className="text-xs font-semibold text-slate-700">
                    Inline preview is not supported for this file type ({previewDoc.fileName}).
                  </div>
                  <a
                    href={previewDoc.signedUrl}
                    download={previewDoc.fileName}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" /> Open / Download File
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent for each document row
function DocRow({ doc, onToggleVerify, onPreview }) {
  return (
    <div
      className={`p-3 rounded-lg border flex items-center justify-between text-xs transition ${
        doc.isVerified
          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
          : 'bg-white border-slate-200 text-slate-800'
      }`}
    >
      <div className="flex items-center space-x-3 truncate">
        <button
          type="button"
          onClick={() => onToggleVerify(doc.id, doc.isVerified)}
          className={`w-5 h-5 rounded flex items-center justify-center transition border flex-shrink-0 ${
            doc.isVerified
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-white border-slate-300 hover:border-slate-500 text-transparent'
          }`}
          title={doc.isVerified ? 'Click to unverify' : 'Click to verify'}
        >
          {doc.isVerified && <Check className="w-3.5 h-3.5" />}
        </button>

        <div className="truncate">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-slate-900 truncate">{doc.title}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-medium bg-slate-100 text-slate-600 border border-slate-200">
              {doc.documentType}
            </span>
          </div>
          <span className="text-xs text-slate-500 font-mono mt-0.5 block truncate">
            {doc.fileName} {doc.fileSize ? `• ${(doc.fileSize / 1024).toFixed(0)} KB` : ''} •{' '}
            {doc.isVerified ? (
              <span className="text-emerald-700 font-sans font-semibold">
                ✓ Verified ({doc.verifiedByRole || 'LEGAL'})
              </span>
            ) : (
              <span className="text-amber-700 font-sans font-medium">Pending Verification</span>
            )}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onPreview(doc.id)}
        className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded-md text-xs font-semibold border border-slate-300 flex items-center gap-1.5 transition shadow-sm flex-shrink-0 ml-2"
      >
        <Eye className="w-3.5 h-3.5" /> Preview
      </button>
    </div>
  );
}
