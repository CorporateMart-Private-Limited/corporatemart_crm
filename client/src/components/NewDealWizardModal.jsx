import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  Building,
  Check,
  AlertCircle,
  UploadCloud,
  FileText,
  Briefcase,
  Users,
  UserPlus,
  IndianRupee,
  Wallet,
  Search,
} from 'lucide-react';
import api from '../lib/api';
import { uploadDealDocument } from '../lib/upload';
import { toast } from '../context/ToastContext';
import DealFinancialMetrics, { RECEIVING_ACCOUNTS, isNonGstAccount, calculateGst } from './DealFinancialMetrics';
import CountryCodePhoneInput from './CountryCodePhoneInput';

import { CORPORATEMART_SERVICES_CATALOG, SERVICES_BY_CATEGORY } from '../constants/servicesCatalog';

export const DEFAULT_SERVICES = CORPORATEMART_SERVICES_CATALOG;

export default function NewDealWizardModal({ isOpen, onClose, onSuccess, initialData, dealToEdit, currentUser }) {
  if (!isOpen) return null;

  const loggedInUser = currentUser || (() => {
    try {
      return JSON.parse(localStorage.getItem('user'));
    } catch (e) {
      return null;
    }
  })();

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [openServiceDropdownIndex, setOpenServiceDropdownIndex] = useState(null);
  const [rowServiceQueries, setRowServiceQueries] = useState({});
  const isEditMode = Boolean(dealToEdit);
  const isRejectedEdit = isEditMode && Boolean(dealToEdit?.stage?.includes('REJECTED'));
  const [existingDocs, setExistingDocs] = useState([]);
  const [deletedDocIds, setDeletedDocIds] = useState([]);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const modalBodyRef = useRef(null);
  const draftStorageKey = `cm_new_deal_draft_${loggedInUser?.id || 'anon'}`;

  const createEmptyForm = () => ({
    companyName: '',
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    coBdmIds: [],
    panNumber: '',
    gstStatus: false,
    gstin: '',
    consultantName: '',
    industry: '',
    sector: '',
    billingAddress: '',
    city: '',
    state: '',
    pincode: '',
    remarks: '',
    accountName: RECEIVING_ACCOUNTS[0],
    cashCollectorName: '',
    directors: [{ name: '', din: '', pan: '', email: '', phone: '' }],
    services: [{ serviceName: '', standardAmount: '', dealAmount: '', gstAmount: 0 }],
    standardAmount: '0',
    totalAmount: '0',
    amountReceived: '',
    paymentType: 'PART_PAYMENT',
    paymentMode: 'UPI',
    transactionReference: '',
    paymentDate: new Date().toISOString().split('T')[0],
    hasDisbursement: '',
    disbursementPercentage: '',
  });

  const handleDiscardDraft = () => {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore storage errors
    }
    setHasRestoredDraft(false);
    setForm(createEmptyForm());
    setStep(1);
    setError(null);
  };

  useEffect(() => {
    if (isOpen && modalBodyRef.current) {
      modalBodyRef.current.scrollTop = 0;
    }
  }, [step, isOpen]);


  useEffect(() => {
    if (isOpen) {
      setExtraTrancheInput('');
      if (dealToEdit) {
        // Pre-fill every detail from dealToEdit
        setForm({
          companyName: dealToEdit.client?.companyName || '',
          clientName: dealToEdit.client?.clientName || '',
          clientEmail: dealToEdit.client?.email || '',
          clientPhone: dealToEdit.client?.phone || '',
          coBdmIds: (dealToEdit.coBdms || []).map((b) => b.id),
          panNumber: dealToEdit.client?.panNumber || '',
          gstStatus: Boolean(dealToEdit.client?.gstStatus),
          gstin: dealToEdit.client?.gstin || '',
          consultantName: dealToEdit.client?.consultantName || '',
          industry: dealToEdit.client?.industry || '',
          sector: dealToEdit.client?.sector || '',
          billingAddress: dealToEdit.client?.billingAddress || '',
          city: dealToEdit.client?.city || '',
          state: dealToEdit.client?.state || '',
          pincode: dealToEdit.client?.pincode || '',
          remarks: dealToEdit.remarks || '',
          accountName:
            RECEIVING_ACCOUNTS.find(
              (acc) =>
                acc.toLowerCase() ===
                (dealToEdit.payments?.[0]?.accountName || dealToEdit.receivingAccount || '').trim().toLowerCase()
            ) || RECEIVING_ACCOUNTS[0],
          cashCollectorName: dealToEdit.payments?.[0]?.cashCollectorName || '',
          directors: (dealToEdit.client?.directors && dealToEdit.client.directors.length > 0)
            ? dealToEdit.client.directors.map((d) => ({
                name: d.name || '',
                din: d.din || '',
                pan: d.pan || '',
                email: d.email || '',
                phone: d.phone || '',
              }))
            : [
                { name: '', din: '', pan: '', email: '', phone: '' },
              ],
          services: (dealToEdit.services && dealToEdit.services.length > 0)
            ? dealToEdit.services.map((s) => ({
                id: s.id,
                serviceName: s.serviceName,
                standardAmount: s.standardAmount || s.serviceFee,
                dealAmount: s.serviceFee,
                serviceFee: s.serviceFee,
                gstAmount: s.govtFee !== undefined && s.govtFee !== null ? s.govtFee : Math.round(parseFloat(s.serviceFee || 0) * 0.18),
              }))
            : [
                {
                  serviceName: '',
                  standardAmount: '',
                  dealAmount: '',
                  gstAmount: 0,
                },
              ],
          standardAmount: String(dealToEdit.standardAmount || ''),
          totalAmount: String(dealToEdit.totalAmount || ''),
          amountReceived: String(
            (dealToEdit.payments?.find((p) => p.trancheNumber === 1) || dealToEdit.payments?.[0])?.amount ||
              dealToEdit.amountReceived ||
              ''
          ),
          hasPriorPayment: Boolean(dealToEdit.payments?.some((p) => p.trancheNumber === 0)),
          priorAmountReceived: (() => {
            const t0 = dealToEdit.payments?.find((p) => p.trancheNumber === 0);
            return t0 ? String(t0.amount || '') : '';
          })(),
          paymentType: dealToEdit.paymentType || 'PART_PAYMENT',
          paymentMode: (dealToEdit.payments?.find((p) => p.trancheNumber === 1) || dealToEdit.payments?.[0])?.paymentMode || 'UPI',
          transactionReference: (dealToEdit.payments?.find((p) => p.trancheNumber === 1) || dealToEdit.payments?.[0])?.transactionReference || '',
          paymentDate: (() => {
            if (dealToEdit.isAccountsVerified) {
              return new Date().toISOString().split('T')[0];
            }
            const t1 = dealToEdit.payments?.find((p) => p.trancheNumber === 1) || dealToEdit.payments?.[0];
            return t1?.paymentDate ? t1.paymentDate.split('T')[0] : new Date().toISOString().split('T')[0];
          })(),
          hasDisbursement:
            dealToEdit.disbursementPercentage !== null && dealToEdit.disbursementPercentage !== undefined
              ? 'YES'
              : 'NO',
          disbursementPercentage:
            dealToEdit.disbursementPercentage !== null && dealToEdit.disbursementPercentage !== undefined
              ? String(dealToEdit.disbursementPercentage)
              : '',
        });
        setExistingDocs(dealToEdit.documents || []);
        setDeletedDocIds([]);
        setCompanyPanFile(null);
        setCoiFile(null);
        setDirectorAadhaarFiles({});
        setDirectorPanFiles({});
        setPaymentProofFiles([]);
        setKycFiles([]);
      } else if (initialData) {
        setForm((prev) => ({
          ...prev,
          companyName: initialData.companyName || '',
          clientName: initialData.clientName || '',
          clientEmail: initialData.clientEmail || '',
          clientPhone: initialData.clientPhone || '',
          remarks: initialData.remarks || '',
          directors: [
            {
              name: initialData.clientName || '',
              email: initialData.clientEmail || '',
              phone: initialData.clientPhone || '',
              din: '',
              pan: '',
            },
          ],
        }));
        setExistingDocs([]);
        setDeletedDocIds([]);
        setCompanyPanFile(null);
        setCoiFile(null);
        setDirectorAadhaarFiles({});
        setDirectorPanFiles({});
        setPaymentProofFiles([]);
        setKycFiles([]);
      } else {
        let restored = false;
        try {
          const rawDraft = localStorage.getItem(draftStorageKey);
          if (rawDraft) {
            const parsed = JSON.parse(rawDraft);
            if (parsed?.form && typeof parsed.form === 'object') {
              setForm({ ...createEmptyForm(), ...parsed.form });
              if ([1, 2, 3].includes(Number(parsed.step))) {
                setStep(Number(parsed.step));
              } else {
                setStep(1);
              }
              setHasRestoredDraft(true);
              restored = true;
            }
          }
        } catch {
          // ignore malformed draft
        }
        if (!restored) {
          setForm(createEmptyForm());
          setStep(1);
          setHasRestoredDraft(false);
        }
        setExistingDocs([]);
        setDeletedDocIds([]);
        setCompanyPanFile(null);
        setCoiFile(null);
        setDirectorAadhaarFiles({});
        setDirectorPanFiles({});
        setPaymentProofFiles([]);
        setKycFiles([]);
        setError(null);
        return;
      }
      setHasRestoredDraft(false);
      setStep(1);
      setError(null);
    }
  }, [dealToEdit, initialData, isOpen]);

  const [activeReceivingAccounts, setActiveReceivingAccounts] = useState(RECEIVING_ACCOUNTS);

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    api
      .get('/dashboard/receiving-accounts')
      .then((res) => {
        if (!mounted) return;
        const rows = Array.isArray(res.data?.accounts) ? res.data.accounts : [];
        if (rows.length > 0) {
          const activeNames = rows.filter((a) => a.isActive).map((a) => a.name);
          if (activeNames.length > 0) {
            setActiveReceivingAccounts(activeNames);
            if (!isEditMode) {
              setForm((prev) => {
                const stillActive = activeNames.some(
                  (name) => name.toLowerCase() === String(prev.accountName || '').toLowerCase()
                );
                return stillActive ? prev : { ...prev, accountName: activeNames[0] };
              });
            }
          }
        }
      })
      .catch(() => {
        // Fallback to static RECEIVING_ACCOUNTS
      });
    return () => {
      mounted = false;
    };
  }, [isOpen, isEditMode]);

  // Form State
  const [extraTrancheInput, setExtraTrancheInput] = useState('');

  const [form, setForm] = useState({
    companyName: '',
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    coBdmIds: [], // Associated BDMs for this deal
    panNumber: '',
    gstStatus: false,
    gstin: '',
    consultantName: '',
    industry: '',
    sector: '',
    billingAddress: '',
    city: '',
    state: '',
    pincode: '',
    remarks: '',

    // Designated account where payment is received
    accountName: RECEIVING_ACCOUNTS[0],
    cashCollectorName: '',
    hasDisbursement: '',
    disbursementPercentage: '',

    directors: [
      { name: '', din: '', pan: '', email: '', phone: '' },
    ],

    services: [
      {
        serviceName: '',
        standardAmount: '',
        dealAmount: '',
        gstAmount: 0,
      },
    ],

    standardAmount: '0',
    totalAmount: '0',
    amountReceived: '',
    hasPriorPayment: false,
    priorAmountReceived: '',
    paymentType: 'PART_PAYMENT',
    paymentMode: 'UPI',
    transactionReference: '',
    paymentDate: new Date().toISOString().split('T')[0],
  });

  // Auto-save New Deal draft to localStorage so filled details are never lost on error/refresh
  useEffect(() => {
    if (!isOpen || isEditMode || initialData) return;
    const hasMeaningfulData = Boolean(
      form.companyName?.trim() ||
      form.clientName?.trim() ||
      form.clientEmail?.trim() ||
      form.clientPhone?.trim() ||
      form.panNumber?.trim() ||
      form.gstin?.trim() ||
      form.transactionReference?.trim() ||
      Number(form.totalAmount) > 0 ||
      Number(form.amountReceived) > 0 ||
      (form.services || []).some((s) => s.serviceName?.trim()) ||
      (form.directors || []).some((d) => d.name?.trim() || d.pan?.trim())
    );
    if (!hasMeaningfulData) return;

    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({ form, step, savedAt: Date.now() })
        );
      } catch {
        // ignore storage quota errors
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [form, step, isOpen, isEditMode, initialData, draftStorageKey]);

  const [companyPanFile, setCompanyPanFile] = useState(null);
  const [coiFile, setCoiFile] = useState(null);
  const [directorAadhaarFiles, setDirectorAadhaarFiles] = useState({});
  const [directorPanFiles, setDirectorPanFiles] = useState({});
  const [paymentProofFiles, setPaymentProofFiles] = useState([]);

  // Repeat / Existing Client Lookup State
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [clientSearchResults, setClientSearchResults] = useState([]);
  const [clientSearchLoading, setClientSearchLoading] = useState(false);
  const [existingClient, setExistingClient] = useState(null);
  const [selectedReusedDocIds, setSelectedReusedDocIds] = useState([]);

  useEffect(() => {
    if (!isOpen || isEditMode) {
      setClientSearchQuery('');
      setClientSearchResults([]);
      setExistingClient(null);
      setSelectedReusedDocIds([]);
    }
  }, [isOpen, isEditMode]);

  useEffect(() => {
    if (!isOpen || isEditMode) return;
    const q = clientSearchQuery.trim();
    if (q.length < 2) {
      setClientSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setClientSearchLoading(true);
        const res = await api.get('/deals/clients/search', { params: { q } });
        if (!cancelled) {
          setClientSearchResults(res.data?.clients || []);
        }
      } catch {
        if (!cancelled) setClientSearchResults([]);
      } finally {
        if (!cancelled) setClientSearchLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [clientSearchQuery, isOpen, isEditMode]);

  const handleSelectExistingClient = (client) => {
    setExistingClient(client);
    const docs = Array.isArray(client.kycDocuments) ? client.kycDocuments : [];
    setSelectedReusedDocIds(docs.map((d) => d.id));
    setClientSearchQuery('');
    setClientSearchResults([]);
    setForm((prev) => ({
      ...prev,
      companyName: client.companyName || prev.companyName,
      clientName: client.clientName || prev.clientName,
      clientEmail: client.email || prev.clientEmail,
      clientPhone: client.phone || prev.clientPhone,
      panNumber: client.panNumber || prev.panNumber,
      gstStatus: Boolean(client.gstStatus),
      gstin: client.gstin || '',
      consultantName: client.consultantName || '',
      industry: client.industry || '',
      sector: client.sector || '',
      billingAddress: client.billingAddress || '',
      city: client.city || '',
      state: client.state || '',
      pincode: client.pincode || '',
      directors:
        Array.isArray(client.directors) && client.directors.length > 0
          ? client.directors.map((d) => ({
              name: d.name || '',
              din: d.din || '',
              pan: d.pan || '',
              email: d.email || '',
              phone: d.phone || '',
            }))
          : prev.directors,
    }));
    toast.success(
      `Auto-filled "${client.companyName}" (${docs.length} reusable KYC doc(s) selected). Existing Client Portal login will be preserved.`,
      'Existing Client Linked'
    );
  };

  const handleClearExistingClient = () => {
    setExistingClient(null);
    setSelectedReusedDocIds([]);
    setClientSearchQuery('');
    setClientSearchResults([]);
  };
  const [kycFiles, setKycFiles] = useState([]);
  const [bdmList, setBdmList] = useState([]);
  const [servicesCatalog, setServicesCatalog] = useState(CORPORATEMART_SERVICES_CATALOG);
  const autoPopulatedLeadRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      api.get('/users?role=BDM')
        .then((res) => {
          const filtered = (res.data.users || []).filter(
            (u) =>
              (u.fullName || '').trim().toLowerCase() !== 'management' &&
              !(u.email || '').trim().toLowerCase().startsWith('management@')
          );
          setBdmList(filtered);
        })
        .catch((err) => {
          console.error('Failed to load BDMs list:', err);
        });

      api.get('/deals/services-catalog')
        .then((res) => {
          const liveSchemes = res.data?.schemes || [];
          if (Array.isArray(liveSchemes) && liveSchemes.length > 0) {
            const nonFunding = CORPORATEMART_SERVICES_CATALOG.filter(
              (item) => item.category !== 'Fundraising & Government Grants'
            );
            const dynamicFunding = liveSchemes.map((name) => ({
              name,
              category: 'Fundraising & Government Grants',
              standardAmount: '0',
              govtFee: '0',
            }));
            setServicesCatalog([...nonFunding, ...dynamicFunding]);
          }
        })
        .catch(() => {});
    } else {
      autoPopulatedLeadRef.current = null;
    }
  }, [isOpen]);

  // Auto-select Co-BDM (bdmName2) and Leader (when Lead Sharing) from LMS lead data
  useEffect(() => {
    if (!isOpen || dealToEdit || !initialData || bdmList.length === 0) return;
    if (autoPopulatedLeadRef.current === initialData) return;

    const findBdmIdByName = (rawName) => {
      const target = (rawName || '').trim().toLowerCase();
      if (!target || target === '-- none (single bdm) --' || target === 'none') return null;
      const exact = bdmList.find((u) => (u.fullName || '').trim().toLowerCase() === target);
      if (exact) return exact.id;
      const partial = bdmList.find((u) => {
        const fn = (u.fullName || '').trim().toLowerCase();
        return fn && (fn.includes(target) || target.includes(fn));
      });
      return partial ? partial.id : null;
    };

    const autoIds = [];
    const coBdmId = findBdmIdByName(initialData.bdmName2);
    if (coBdmId && coBdmId !== loggedInUser?.id) {
      autoIds.push(coBdmId);
    }

    const isLeadSharing = (initialData.closerStatus || '').toUpperCase().includes('LEAD SHARING');
    if (isLeadSharing && initialData.leaderName) {
      const leaderId = findBdmIdByName(initialData.leaderName);
      if (leaderId && leaderId !== loggedInUser?.id && !autoIds.includes(leaderId)) {
        autoIds.push(leaderId);
      }
    }

    autoPopulatedLeadRef.current = initialData;
    if (autoIds.length > 0) {
      setForm((prev) => ({
        ...prev,
        coBdmIds: Array.from(new Set([...(prev.coBdmIds || []), ...autoIds])),
      }));
    }
  }, [isOpen, dealToEdit, initialData, bdmList, loggedInUser?.id]);

  const handleAddCoBdm = (bdmId) => {
    if (!bdmId) return;
    if (form.coBdmIds.includes(bdmId)) return;
    setForm((prev) => ({ ...prev, coBdmIds: [...prev.coBdmIds, bdmId] }));
  };

  const handleRemoveCoBdm = (bdmId) => {
    setForm((prev) => ({ ...prev, coBdmIds: prev.coBdmIds.filter((id) => id !== bdmId) }));
  };

  const standardVal = parseFloat(form.standardAmount) || 0;
  const totalVal = parseFloat(form.totalAmount) || 0;
  const priorVal = form.hasPriorPayment ? Math.max(0, parseFloat(form.priorAmountReceived) || 0) : 0;
  const receivedVal = parseFloat(form.amountReceived) || 0;

  const verifiedPaymentsTotal = useMemo(() => {
    if (!dealToEdit) return 0;
    const payments = dealToEdit.payments || [];
    if (payments.length > 0) {
      return payments
        .filter((p) => p.status === 'VERIFIED' || (p.trancheNumber === 1 && dealToEdit.isAccountsVerified && p.status !== 'REJECTED'))
        .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    }
    return dealToEdit.isAccountsVerified ? (parseFloat(dealToEdit.amountReceived) || 0) : 0;
  }, [dealToEdit]);

  const isVerifiedDealEdit = Boolean(dealToEdit && verifiedPaymentsTotal > 0);
  const maxExtraTranche = isVerifiedDealEdit ? Math.max(0, totalVal - verifiedPaymentsTotal) : 0;
  const extraAmountAdded = isVerifiedDealEdit
    ? Math.min(maxExtraTranche, Math.max(0, parseFloat(extraTrancheInput) || 0))
    : 0;
  const effectiveDisplayReceived = isVerifiedDealEdit ? verifiedPaymentsTotal + extraAmountAdded : receivedVal;
  const pendingVal = isVerifiedDealEdit
    ? Math.max(0, totalVal - effectiveDisplayReceived)
    : Math.max(0, totalVal - priorVal - receivedVal);

  const totalServiceFee = form.services.reduce(
    (sum, s) => sum + (parseFloat(s.dealAmount !== undefined ? s.dealAmount : s.serviceFee) || 0),
    0
  );
  const nonGstAccount = isNonGstAccount(form.accountName);
  const totalGst = nonGstAccount
    ? 0
    : form.services.reduce(
        (sum, s) =>
          sum +
          (parseFloat(
            s.gstAmount !== undefined
              ? s.gstAmount
              : Math.round((parseFloat(s.dealAmount !== undefined ? s.dealAmount : s.serviceFee) || 0) * 0.18)
          ) || 0),
        0
      );

  const handleDirectorChange = (index, field, value) => {
    const updated = [...form.directors];
    updated[index][field] = value;
    setForm({ ...form, directors: updated });
  };

  const addDirector = () => {
    setForm({
      ...form,
      directors: [...form.directors, { name: '', din: '', pan: '', email: '', phone: '' }],
    });
  };

  const removeDirector = (index) => {
    if (form.directors.length <= 1) return;
    const updated = form.directors.filter((_, i) => i !== index);
    setForm({ ...form, directors: updated });
  };

  const calculateTotals = (servicesList, accountName = form.accountName) => {
    let std = 0;
    let totDeal = 0;
    let totGst = 0;
    servicesList.forEach((s) => {
      const stdVal = parseFloat(s.standardAmount) || 0;
      const dealVal = parseFloat(s.dealAmount !== undefined ? s.dealAmount : s.serviceFee) || 0;
      const gstVal = calculateGst(dealVal, accountName);
      std += stdVal;
      totDeal += dealVal;
      totGst += gstVal;
    });
    const tot = totDeal + totGst;
    return { std: String(std), tot: String(tot), totDeal: String(totDeal), totGst: String(totGst) };
  };

  const handleAccountNameChange = (newAccountName) => {
    setForm((prev) => {
      const updatedServices = prev.services.map((s) => {
        const dealVal = parseFloat(s.dealAmount !== undefined ? s.dealAmount : s.serviceFee) || 0;
        return {
          ...s,
          gstAmount: calculateGst(dealVal, newAccountName),
        };
      });
      const { std, tot } = calculateTotals(updatedServices, newAccountName);
      return {
        ...prev,
        accountName: newAccountName,
        services: updatedServices,
        standardAmount: std,
        totalAmount: tot,
        amountReceived: clampAmountReceived(prev.amountReceived, tot),
      };
    });
  };

  const addService = () => {
    const newServices = [
      ...form.services,
      {
        serviceName: '',
        standardAmount: '',
        dealAmount: '',
        gstAmount: 0,
      },
    ];
    const { std, tot } = calculateTotals(newServices, form.accountName);
    setForm({
      ...form,
      services: newServices,
      standardAmount: std,
      totalAmount: tot,
    });
  };

  const clampAmountReceived = (currentAmount, newTotalStr) => {
    const newTotNum = parseFloat(newTotalStr) || 0;
    const curNum = parseFloat(currentAmount);
    if (!isNaN(curNum) && curNum > newTotNum) {
      return String(newTotNum);
    }
    return currentAmount;
  };

  const removeService = (index) => {
    if (form.services.length <= 1) return;
    const updated = form.services.filter((_, i) => i !== index);
    const { std, tot } = calculateTotals(updated);
    setOpenServiceDropdownIndex(null);
    setRowServiceQueries({});
    setForm((prev) => ({
      ...prev,
      services: updated,
      standardAmount: std,
      totalAmount: tot,
      amountReceived: clampAmountReceived(prev.amountReceived, tot),
    }));
  };

  const handleServiceNameChange = (index, serviceName) => {
    const updated = [...form.services];
    updated[index].serviceName = serviceName;
    const trimmed = serviceName.trim().toLowerCase();
    const catalogMatch = servicesCatalog.find(
      (d) => d.name.toLowerCase() === trimmed
    );
    if (catalogMatch) {
      updated[index].standardAmount = catalogMatch.standardAmount;
      // By default the deal amount will be same as standard amount
      updated[index].dealAmount = catalogMatch.standardAmount;
      updated[index].serviceFee = catalogMatch.standardAmount;
      const stdVal = parseFloat(catalogMatch.standardAmount) || 0;
      updated[index].gstAmount = calculateGst(stdVal, form.accountName);
    }
    const { std, tot } = calculateTotals(updated, form.accountName);
    setForm((prev) => ({
      ...prev,
      services: updated,
      standardAmount: std,
      totalAmount: tot,
      amountReceived: clampAmountReceived(prev.amountReceived, tot),
    }));
  };

  const handleDealAmountChange = (index, value) => {
    const updated = [...form.services];
    let numVal = parseFloat(value);
    if (!isNaN(numVal) && numVal < 0) {
      numVal = 0;
    }
    setError(null);

    const finalVal = value === '' || isNaN(numVal) ? value : String(numVal);
    updated[index].dealAmount = finalVal;
    updated[index].serviceFee = finalVal;
    const dealVal = parseFloat(finalVal) || 0;
    updated[index].gstAmount = calculateGst(dealVal, form.accountName);

    const { std: newStd, tot: newTot } = calculateTotals(updated, form.accountName);
    setForm((prev) => ({
      ...prev,
      services: updated,
      standardAmount: newStd,
      totalAmount: newTot,
      amountReceived: clampAmountReceived(prev.amountReceived, newTot),
    }));
  };

  const handleAmountReceivedChange = (value) => {
    if (value === '') {
      setError(null);
      setForm((prev) => ({ ...prev, amountReceived: '' }));
      return;
    }
    let numVal = parseFloat(value);
    if (isNaN(numVal) || numVal < 0) {
      numVal = 0;
    }
    if (totalVal > 0 && numVal > totalVal) {
      numVal = totalVal;
      setError(`Amount received cannot exceed the deal amount of ₹${totalVal.toLocaleString('en-IN')}.`);
    } else {
      setError(null);
    }
    setForm((prev) => ({ ...prev, amountReceived: String(numVal) }));
  };

  const handleKycFileSelect = (e) => {
    if (e.target.files) {
      const filesArray = Array.from(e.target.files);
      setKycFiles((prev) => [...prev, ...filesArray]);
    }
  };

  const removeKycFile = (index) => {
    setKycFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const validateStep1 = () => {
    if (!form.companyName.trim()) {
      const msg = 'Please enter the registered company or business name.';
      setError(msg);
      toast.warning(msg, 'Company Name Required');
      return false;
    }
    if (!form.clientName.trim()) {
      const msg = 'Please enter the primary director or contact person name.';
      setError(msg);
      toast.warning(msg, 'Client Name Required');
      return false;
    }
    if (!form.clientEmail.trim()) {
      const msg = 'Please provide a valid client email for invoicing and documentation.';
      setError(msg);
      toast.warning(msg, 'Client Email Required');
      return false;
    }
    if (!form.clientPhone.trim()) {
      const msg = 'Please provide a 10-digit contact mobile number for the client.';
      setError(msg);
      toast.warning(msg, 'Client Phone Required');
      return false;
    }
    if (!form.panNumber.trim()) {
      const msg = 'Company PAN Number is mandatory for GST & compliance records.';
      setError(msg);
      toast.warning(msg, 'Company PAN Required');
      return false;
    }
    if (!form.billingAddress.trim()) {
      const msg = 'Office / Registered Address is mandatory.';
      setError(msg);
      toast.warning(msg, 'Address Required');
      return false;
    }

    setError(null);
    return true;
  };

  const validateStep2 = () => {
    const hasEmptyService = !form.services.length || form.services.some((s) => !s.serviceName || !s.serviceName.trim());
    if (hasEmptyService) {
      const msg = 'Please select a service for every service line item.';
      setError(msg);
      toast.warning(msg, 'Service Required');
      return false;
    }
    if (totalVal <= 0) {
      const msg = 'Total Deal Amount must be greater than ₹0. Please add services.';
      setError(msg);
      toast.warning(msg, 'Invalid Deal Value');
      return false;
    }
    if (isVerifiedDealEdit) {
      if (totalVal < verifiedPaymentsTotal) {
        const msg = `Total Deal Amount (₹${totalVal.toLocaleString('en-IN')}) cannot be less than already verified amount (₹${verifiedPaymentsTotal.toLocaleString('en-IN')}).`;
        setError(msg);
        toast.warning(msg, 'Invalid Deal Value');
        return false;
      }
    } else {
      if (receivedVal <= 0) {
        const msg = 'Advance amount received from client must be greater than ₹0.';
        setError(msg);
        toast.warning(msg, 'Advance Payment Required');
        return false;
      }
      if (receivedVal > totalVal) {
        const msg = `Amount received (₹${receivedVal.toLocaleString('en-IN')}) cannot exceed the deal amount (₹${totalVal.toLocaleString('en-IN')}).`;
        setError(msg);
        toast.warning(msg, 'Amount Limit Exceeded');
        return false;
      }
    }
    if (form.paymentMode === 'CASH') {
      if (!form.cashCollectorName || !form.cashCollectorName.trim()) {
        const msg = 'Cash Custody: Please enter the name of the representative who collected and verified the cash.';
        setError(msg);
        toast.warning(msg, 'Collector Name Required');
        return false;
      }
    } else {
      const hasProofOnFile = Boolean(paymentProofFiles.length > 0 || (isEditMode && existingDocs.some(d => d.documentType === 'PAYMENT_PROOF' && !deletedDocIds.includes(d.id))));
      if (!hasProofOnFile) {
        const msg = 'Payment Verification: Please attach the bank transfer screenshot or payment receipt for Accounts audit.';
        setError(msg);
        toast.warning(msg, 'Payment Proof Required');
        return false;
      }
    }
    if (!nonGstAccount && !String(form.gstin || '').trim()) {
      const msg = 'GSTIN Number is mandatory for GST receiving accounts. Enter the 15-character GSTIN or type "NA" if not available.';
      setError(msg);
      toast.warning(msg, 'GSTIN Required');
      return false;
    }
    if (!form.hasDisbursement) {
      const msg = 'Disbursement Percentage: Please select Yes or No.';
      setError(msg);
      toast.warning(msg, 'Disbursement Selection Required');
      return false;
    }
    if (form.hasDisbursement === 'YES' && !String(form.disbursementPercentage || '').trim()) {
      const msg = 'Disbursement: Please enter a value.';
      setError(msg);
      toast.warning(msg, 'Disbursement Value Required');
      return false;
    }
    setError(null);
    return true;
  };

  const INCORPORATION_KEYWORDS = [
    'incorporation',
    'private limited company registration',
    'limited liability partnership (llp) registration',
    'llp registration',
    'one person company (opc) registration',
    'opc registration',
    'sole proprietorship registration',
    'partnership firm registration',
    'public limited company registration',
    'section 8 company registration',
    'trust registration',
    'society registration',
  ];

  const isIncorporationDeal = (form.services || []).some((s) => {
    const name = (s.serviceName || '').trim().toLowerCase();
    return Boolean(name) && INCORPORATION_KEYWORDS.some((kw) => name.includes(kw));
  });

  const validateStep3 = () => {
    const activeExistingDocs = existingDocs.filter((d) => !deletedDocIds.includes(d.id));

    const reusedDocs = !isEditMode && existingClient
      ? (existingClient.kycDocuments || []).filter((d) => selectedReusedDocIds.includes(d.id))
      : [];

    if (!isIncorporationDeal) {
      const hasCoi = Boolean(
        coiFile ||
          (isEditMode && activeExistingDocs.some((d) => d.documentType === 'INCORPORATION_FORM')) ||
          reusedDocs.some((d) => d.documentType === 'INCORPORATION_FORM')
      );
      if (!hasCoi) {
        const msg = 'Certificate of Incorporation (COI) is mandatory for non-incorporation services.';
        setError(msg);
        toast.warning(msg, 'COI Required');
        return false;
      }
    }

    const hasCompanyPan = Boolean(
      companyPanFile ||
        (isEditMode && activeExistingDocs.some((d) => d.documentType === 'COMPANY_PAN')) ||
        reusedDocs.some((d) => d.documentType === 'COMPANY_PAN')
    );
    if (!hasCompanyPan) {
      const msg = 'Company PAN Card document is mandatory.';
      setError(msg);
      toast.warning(msg, 'Company PAN Required');
      return false;
    }

    const existingAadhaarDocs = isEditMode
      ? activeExistingDocs.filter((d) => d.documentType === 'KYC_AADHAAR')
      : reusedDocs.filter((d) => d.documentType === 'KYC_AADHAAR');
    const existingPanDocs = isEditMode
      ? activeExistingDocs.filter((d) => d.documentType === 'KYC_PAN')
      : reusedDocs.filter((d) => d.documentType === 'KYC_PAN');

    for (let idx = 0; idx < form.directors.length; idx++) {
      const dirLabel = form.directors[idx]?.name?.trim()
        ? `Director ${idx + 1} (${form.directors[idx].name.trim()})`
        : `Director ${idx + 1}`;

      const hasAadhaar = Boolean(directorAadhaarFiles[idx] || existingAadhaarDocs.length > idx);
      if (!hasAadhaar) {
        const msg = `Aadhaar Card for ${dirLabel} is mandatory.`;
        setError(msg);
        toast.warning(msg, 'Director Aadhaar Required');
        return false;
      }

      const hasPan = Boolean(directorPanFiles[idx] || existingPanDocs.length > idx);
      if (!hasPan) {
        const msg = `PAN Card for ${dirLabel} is mandatory.`;
        setError(msg);
        toast.warning(msg, 'Director PAN Required');
        return false;
      }
    }

    setError(null);
    return true;
  };

  const handleSubmit = async () => {
    setError(null);
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (!validateStep3()) {
      setStep(3);
      return;
    }
    setSubmitting(true);

    let createdNewDealId = null;

    try {
      const payload = {
        ...form,
        standardAmount: standardVal,
        totalAmount: totalVal,
        amountReceived: receivedVal,
        priorAmountReceived: priorVal,
        paymentType: pendingVal > 0 ? 'PART_PAYMENT' : 'FULL_PAYMENT',
        hasDisbursement: form.hasDisbursement,
        disbursementPercentage:
          form.hasDisbursement === 'YES' && String(form.disbursementPercentage || '').trim() !== ''
            ? String(form.disbursementPercentage).trim()
            : null,
        lmsLeadId: !isEditMode && initialData?.lmsLeadId ? initialData.lmsLeadId : undefined,
        existingClientId: !isEditMode && existingClient?.id ? existingClient.id : undefined,
        reusedDocumentIds:
          !isEditMode && existingClient?.id && selectedReusedDocIds.length > 0
            ? selectedReusedDocIds
            : undefined,
        services: form.services.map((s) => {
          const dealFee = parseFloat(s.dealAmount !== undefined ? s.dealAmount : s.serviceFee) || 0;
          const gstFee = calculateGst(dealFee, form.accountName);
          return {
            id: s.id,
            serviceName: s.serviceName,
            standardAmount: parseFloat(s.standardAmount) || 0,
            dealAmount: dealFee,
            serviceFee: dealFee,
            govtFee: gstFee,
            gstAmount: gstFee,
          };
        }),
      };

      let targetDealId = null;
      if (isEditMode) {
        targetDealId = dealToEdit.id;
        await api.put(`/deals/${targetDealId}`, {
          ...payload,
          resubmit: isRejectedEdit,
          isExtraTrancheEdit: isVerifiedDealEdit,
          extraTrancheAmount: extraAmountAdded,
        });

        // Delete any documents marked for removal
        for (const docId of deletedDocIds) {
          try {
            await api.delete(`/documents/${docId}`);
          } catch (e) {
            console.warn('Failed to delete doc:', docId, e);
          }
        }
      } else {
        const dealRes = await api.post('/deals', {
          ...payload,
          deferNotification: true,
        });
        targetDealId = dealRes.data.dealId;
        createdNewDealId = targetDealId;
      }

      const dealId = targetDealId;

      // 1. Upload mandatory COI (when not an incorporation service)
      if (!isIncorporationDeal && coiFile) {
        await uploadDealDocument({
          dealId,
          documentType: 'INCORPORATION_FORM',
          title: `Certificate of Incorporation (COI) - ${form.companyName}`,
          file: coiFile,
        });
      }

      // 2. Upload mandatory Company PAN document
      if (companyPanFile) {
        await uploadDealDocument({
          dealId,
          documentType: 'COMPANY_PAN',
          title: `Company PAN - ${form.companyName}`,
          file: companyPanFile,
        });
      }

      // 3. Upload mandatory Director Aadhaar & PAN documents per director
      for (let idx = 0; idx < form.directors.length; idx++) {
        const dir = form.directors[idx];
        const dirNameSuffix = dir?.name?.trim() ? ` - ${dir.name.trim()}` : '';

        if (directorAadhaarFiles[idx]) {
          await uploadDealDocument({
            dealId,
            documentType: 'KYC_AADHAAR',
            title: `Director ${idx + 1} Aadhaar${dirNameSuffix}`,
            file: directorAadhaarFiles[idx],
          });
        }

        if (directorPanFiles[idx]) {
          await uploadDealDocument({
            dealId,
            documentType: 'KYC_PAN',
            title: `Director ${idx + 1} PAN${dirNameSuffix}`,
            file: directorPanFiles[idx],
          });
        }
      }

      // 4. Upload Payment Proof(s)
      for (let i = 0; i < paymentProofFiles.length; i += 1) {
        const proofFile = paymentProofFiles[i];
        await uploadDealDocument({
          dealId,
          documentType: 'PAYMENT_PROOF',
          title:
            paymentProofFiles.length > 1
              ? `Payment Proof #${i + 1} - ${form.transactionReference || form.paymentMode || 'Proof'}`
              : `Payment Proof - ${form.transactionReference || form.paymentMode || 'Proof'}`,
          file: proofFile,
        });
      }

      // 5. Upload optional additional supporting KYC files
      for (const file of kycFiles) {
        await uploadDealDocument({
          dealId,
          documentType: 'OTHER',
          title: file.name,
          file,
        });
      }

      if (isRejectedEdit) {
        const targetDept = dealToEdit.stage === 'STAGE_05_LEGAL_REJECTED' ? 'Legal' : 'Accounts';
        toast.success(`Deal #${dealToEdit.dealCode} details updated and re-submitted to ${targetDept} for verification!`);
      } else if (isEditMode) {
        toast.success(`Deal #${dealToEdit.dealCode} details updated successfully!`);
      } else {
        try {
          localStorage.removeItem(draftStorageKey);
        } catch {
          // ignore storage errors
        }
        setHasRestoredDraft(false);
        await api.post(`/deals/${dealId}/notify-created`, {
          lmsLeadId: initialData?.lmsLeadId || undefined,
        }).catch(() => {});
        toast.success('New deal created successfully! Dispatched to Accounts Desk.');
        if (initialData?.lmsLeadId) {
          window.dispatchEvent(new CustomEvent('app_refresh_all'));
        }
      }
      onSuccess(dealId);
      onClose();
    } catch (err) {
      console.error('Submit deal error:', err);
      if (createdNewDealId) {
        try {
          await api.delete(`/deals/${createdNewDealId}?rollback=true`);
        } catch (rollbackErr) {
          console.warn('Failed to rollback incomplete deal:', createdNewDealId, rollbackErr);
        }
      }
      const errMsg = typeof err.response?.data?.error === 'string'
        ? err.response.data.error
        : (err.response?.data?.message || err.message || 'Failed to submit deal.');
      const finalMsg = createdNewDealId
        ? `Document upload failed (${errMsg}). The incomplete deal was rolled back—please try submitting again.`
        : String(errMsg);
      setError(finalMsg);
      toast.error(finalMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Building className="w-4 h-4 text-slate-700" />
              {isRejectedEdit
                ? `Edit & Re-Submit Deal Application — ${dealToEdit.dealCode}`
                : isEditMode
                  ? `Edit Deal Details — ${dealToEdit.dealCode}`
                  : 'New Deal & Client Onboarding Wizard'}
            </h2>
            <p className="text-xs text-slate-500">
              {isRejectedEdit
                ? 'Fix discrepancies, re-enter details, replace documents, and re-submit for verification'
                : isEditMode
                  ? 'Update client, directors, services, commercial amounts, or documents'
                  : 'Stages 01 – 03: Sales / BDM File Entry'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Restored Draft Banner */}
        {!isEditMode && hasRestoredDraft && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 flex items-center justify-between gap-3 text-xs text-amber-900">
            <span>
              <strong>Draft restored:</strong> Your previously filled details were preserved. (Please re-attach files if the page was refreshed.)
            </span>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-2.5 py-1 rounded border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 font-semibold text-[11px] shrink-0 cursor-pointer"
            >
              Discard Draft
            </button>
          </div>
        )}

        {/* Rejection Discrepancy Banner if editing rejected deal */}
        {isEditMode && dealToEdit.currentDiscrepancy && (
          <div className="bg-rose-50 border-b border-rose-200 px-6 py-2.5 flex items-center justify-between text-xs text-rose-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>
                <strong>Rejection Reason ({dealToEdit.stage.includes('LEGAL') ? 'Legal Department' : 'Accounts Department'}):</strong> {dealToEdit.currentDiscrepancy}
              </span>
            </div>
            <span className="text-[10px] font-mono font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded border border-rose-200">
              {dealToEdit.stage}
            </span>
          </div>
        )}

        {/* Step Indicator */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-white text-xs text-center font-medium">
          {[
            { num: 1, label: '1. Client & Directors' },
            { num: 2, label: '2. Services & Commercials' },
            { num: 3, label: '3. Documents Checklist' },
          ].map((s) => (
            <button
              key={s.num}
              onClick={() => {
                if (s.num > step) {
                  if (step === 1 && !validateStep1()) return;
                  if (step === 2 && !validateStep2()) return;
                }
                setStep(s.num);
              }}
              className={`py-3.5 border-b-2 text-xs transition ${step === s.num
                ? 'border-slate-900 text-slate-900 font-bold bg-slate-50'
                : step > s.num
                  ? 'border-emerald-600 text-emerald-800 font-semibold'
                  : 'border-transparent text-slate-400'
                }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Body Content */}
        <div ref={modalBodyRef} className="p-6 overflow-y-auto flex-1 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start justify-between gap-3 shadow-xs animate-in fade-in">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold text-rose-950">Action Required:</strong>
                  <span className="leading-relaxed">{error}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-rose-400 hover:text-rose-700 p-0.5 rounded transition cursor-pointer shrink-0"
                title="Dismiss message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 1: Client & Directors */}
          {step === 1 && (
            <div className="space-y-6">
              {/* Repeat / Existing Client Lookup (New Deal mode only) */}
              {!isEditMode && (
                <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-indigo-600" />
                      Returning Client? Lookup Existing Profile & KYC
                    </span>
                    {existingClient && (
                      <button
                        type="button"
                        onClick={handleClearExistingClient}
                        className="text-[11px] font-semibold text-rose-700 hover:text-rose-900 underline cursor-pointer"
                      >
                        Clear / New Client
                      </button>
                    )}
                  </div>

                  {!existingClient ? (
                    <div className="relative">
                      <input
                        type="text"
                        value={clientSearchQuery}
                        onChange={(e) => setClientSearchQuery(e.target.value)}
                        placeholder="Search by company name, phone, email, PAN, or GSTIN..."
                        className="w-full bg-white border border-indigo-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                      {clientSearchLoading && (
                        <span className="absolute right-3 top-2 text-[11px] text-indigo-500 font-medium">
                          Searching...
                        </span>
                      )}
                      {clientSearchResults.length > 0 && (
                        <div className="mt-1.5 max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100">
                          {clientSearchResults.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handleSelectExistingClient(c)}
                              className="w-full text-left px-3 py-2.5 hover:bg-indigo-50/60 transition flex items-start justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {c.companyName}
                                </div>
                                <div className="text-[11px] text-slate-600 truncate">
                                  {c.clientName} • {c.phone} • {c.email}
                                </div>
                                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                                  PAN: {c.panNumber || 'N/A'} {c.gstin ? `• GST: ${c.gstin}` : ''}
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {c.previousDealsCount} Deal{c.previousDealsCount === 1 ? '' : 's'}
                                </span>
                                {c.hasVerifiedKyc && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                    ✓ KYC Verified
                                  </span>
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-3 bg-white border border-emerald-200 rounded-lg space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="font-bold text-emerald-900">
                          Linked: {existingClient.companyName} ({existingClient.previousDealsCount} previous deal{existingClient.previousDealsCount === 1 ? '' : 's'})
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          Existing Client Portal Login Preserved
                        </span>
                      </div>
                      {(existingClient.kycDocuments || []).length > 0 ? (
                        <div className="space-y-1 pt-1 border-t border-slate-100">
                          <div className="text-[11px] font-semibold text-slate-700">
                            Reuse Existing KYC Documents ({selectedReusedDocIds.length}/{existingClient.kycDocuments.length} selected):
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {existingClient.kycDocuments.map((doc) => {
                              const checked = selectedReusedDocIds.includes(doc.id);
                              return (
                                <label
                                  key={doc.id}
                                  className={`flex items-start gap-2 p-2 rounded-md border text-[11px] cursor-pointer ${
                                    checked
                                      ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900'
                                      : 'bg-slate-50 border-slate-200 text-slate-600'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      setSelectedReusedDocIds((prev) =>
                                        e.target.checked
                                          ? [...prev, doc.id]
                                          : prev.filter((id) => id !== doc.id)
                                      );
                                    }}
                                    className="mt-0.5 rounded border-slate-300"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-semibold truncate">{doc.title || doc.fileName}</div>
                                    <div className="text-[10px] text-slate-500">
                                      {doc.sourceDealCode} • {doc.isVerified ? 'Verified' : 'On file'}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          No previous KYC documents found on file — upload fresh documents in Step 3.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Card 1: Company & Primary Contact */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5 text-slate-600" /> Company & Primary Contact Information
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">Company Name *</label>
                    <input
                      type="text"
                      value={form.companyName}
                      onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                      placeholder="e.g. Nexus FinTech Private Limited"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">Primary Client Name *</label>
                    <input
                      type="text"
                      value={form.clientName}
                      onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                      placeholder="e.g. Ramesh Chandra"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">Email ID *</label>
                    <input
                      type="email"
                      value={form.clientEmail}
                      onChange={(e) => setForm({ ...form, clientEmail: e.target.value })}
                      placeholder="client@company.com"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">Mobile Number *</label>
                    <CountryCodePhoneInput
                      value={form.clientPhone}
                      onChange={(val) => setForm({ ...form, clientPhone: val })}
                      required
                      placeholder="98765 43210"
                      className="w-full bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus-within:border-slate-800 h-9 shadow-2xs"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="text-xs text-slate-700 font-semibold block mb-1">CA / Consultant Name</label>
                    <input
                      type="text"
                      value={form.consultantName}
                      onChange={(e) => setForm({ ...form, consultantName: e.target.value })}
                      placeholder="e.g. CA Ramesh & Co. (or Direct Client)"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Card 1B: Associated BDMs / Deal Co-Owners */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-slate-600" /> Associated BDMs / Deal Co-Owners
                  </h3>
                  <span className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2.5 py-0.5 rounded-full">
                    {form.coBdmIds.length} Co-BDM{form.coBdmIds.length === 1 ? '' : 's'} Added
                  </span>
                </div>

                <p className="text-xs text-slate-500">
                  Select additional Business Development Managers (BDMs) who co-own or share this client deal:
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="relative flex-1">
                    <select
                      value=""
                      onChange={(e) => {
                        handleAddCoBdm(e.target.value);
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none cursor-pointer"
                    >
                      <option value="">+ Select BDM from list to add...</option>
                      {bdmList
                        .filter(
                          (b) =>
                            !form.coBdmIds.includes(b.id) &&
                            (b.fullName || '').trim().toLowerCase() !== 'management' &&
                            !(b.email || '').trim().toLowerCase().startsWith('management@')
                        )
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.fullName} ({b.email})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {/* Selected BDMs Chips */}
                {form.coBdmIds.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {form.coBdmIds.map((bId) => {
                      const bdmObj = bdmList.find((b) => b.id === bId);
                      return (
                        <div
                          key={bId}
                          className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 shadow-xs"
                        >
                          <span className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0"></span>
                          <span className="font-semibold text-slate-900">{bdmObj ? bdmObj.fullName : 'BDM'}</span>
                          {bdmObj?.email && (
                            <span className="text-slate-400 text-[11px]">({bdmObj.email})</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveCoBdm(bId)}
                            className="ml-1 p-0.5 text-slate-400 hover:text-rose-600 rounded transition"
                            title="Remove BDM"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Card 2: Company PAN & GST */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-600" /> Company PAN & Tax Registration
                  </h3>
                  <span className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                    PAN Number *
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">
                      Company PAN Number *
                    </label>
                    <input
                      type="text"
                      value={form.panNumber}
                      onChange={(e) => setForm({ ...form, panNumber: e.target.value.toUpperCase() })}
                      placeholder="ABCDE1234F"
                      maxLength={10}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:border-slate-800 focus:outline-none tracking-wider"
                    />
                    <span className="text-[11px] text-slate-500 mt-0.5 block">10-character Permanent Account Number</span>
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">
                      Company PAN Image / Document <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    {isEditMode && existingDocs.some(d => (d.documentType === 'COMPANY_PAN' || d.documentType === 'KYC_PAN') && !deletedDocIds.includes(d.id)) && !companyPanFile && (
                      <div className="mb-2 p-2 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-800">
                        <div className="flex items-center gap-1.5 truncate">
                          <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                          <span className="truncate font-medium">
                            Current File: {existingDocs.find(d => (d.documentType === 'COMPANY_PAN' || d.documentType === 'KYC_PAN') && !deletedDocIds.includes(d.id))?.title}
                          </span>
                        </div>
                        <span className="text-[10px] bg-white text-emerald-700 px-2 py-0.5 rounded border border-emerald-200 font-bold">On File</span>
                      </div>
                    )}
                    <div className="relative">
                      <input
                        type="file"
                        id="company-pan-input"
                        accept="image/*,application/pdf"
                        onChange={(e) => setCompanyPanFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                      <label
                        htmlFor="company-pan-input"
                        className={`flex items-center justify-between w-full px-3 py-2 rounded-lg border cursor-pointer transition text-xs ${companyPanFile
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-medium'
                          : 'bg-white border-slate-300 hover:border-slate-400 text-slate-600'
                          }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          {companyPanFile ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                          ) : (
                            <UploadCloud className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          )}
                          <span className="truncate">
                            {companyPanFile ? companyPanFile.name : 'Upload PAN Card (Image / PDF)...'}
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-1 bg-slate-900 text-white rounded">
                          {companyPanFile ? 'Change' : 'Browse'}
                        </span>
                      </label>
                    </div>
                    {companyPanFile && (
                      <span className="text-[11px] text-emerald-700 mt-0.5 block font-medium">
                        ✓ Selected ({(companyPanFile.size / 1024).toFixed(1)} KB)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center space-x-2.5 pt-2">
                    <input
                      type="checkbox"
                      id="gstStatus"
                      checked={form.gstStatus}
                      onChange={(e) => setForm({ ...form, gstStatus: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-0"
                    />
                    <label htmlFor="gstStatus" className="text-xs text-slate-800 font-semibold cursor-pointer">
                      GST Billing Applicable?
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    GSTIN is captured in <strong>Step 2</strong> after selecting the payment receiving account.
                  </p>
                </div>
              </div>

              {/* Card 3: Business Classification (Industry & Sector) */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-slate-600" /> Business Classification
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">Industry</label>
                    <input
                      type="text"
                      list="industry-datalist"
                      value={form.industry}
                      onChange={(e) => setForm({ ...form, industry: e.target.value })}
                      placeholder="e.g. Information Technology"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                    <datalist id="industry-datalist">
                      <option value="Information Technology" />
                      <option value="Financial Services" />
                      <option value="Healthcare & Pharma" />
                      <option value="E-Commerce & Retail" />
                      <option value="Manufacturing & Engineering" />
                      <option value="Real Estate & Construction" />
                      <option value="Consulting & Advisory" />
                      <option value="Education & Training" />
                      <option value="Hospitality & Tourism" />
                      <option value="Logistics & Transport" />
                    </datalist>
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">Sector</label>
                    <input
                      type="text"
                      value={form.sector}
                      onChange={(e) => setForm({ ...form, sector: e.target.value })}
                      placeholder="e.g. FinTech, SaaS, EdTech"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Card 4: Address Details */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Office / Registered Address
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                  <div className="md:col-span-4">
                    <label className="text-xs text-slate-700 font-semibold block mb-1">
                      Office / Street Address <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={form.billingAddress}
                      onChange={(e) => setForm({ ...form, billingAddress: e.target.value })}
                      placeholder="e.g. Unit 402, 4th Floor, Signature Towers, Sector 62"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="text-xs text-slate-700 font-semibold block mb-1">City</label>
                    <input
                      type="text"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      placeholder="e.g. Gurugram"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">State</label>
                    <input
                      type="text"
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      placeholder="e.g. Haryana"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">Pincode</label>
                    <input
                      type="text"
                      value={form.pincode}
                      onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                      placeholder="e.g. 122002"
                      maxLength={6}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Directors Section */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Company Directors / Promoters (MCA Required)
                  </h3>
                  <button
                    onClick={addDirector}
                    className="text-xs px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md flex items-center gap-1 transition"
                  >
                    <Plus className="w-3 h-3" /> Add Director
                  </button>
                </div>

                <div className="space-y-2.5">
                  {form.directors.map((d, index) => (
                    <div
                      key={index}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
                        <span>Director {index + 1}</span>
                        {form.directors.length > 1 && (
                          <button
                            onClick={() => removeDirector(index)}
                            className="text-rose-600 hover:text-rose-700 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                        <input
                          type="text"
                          placeholder="Full Name (as per PAN)"
                          value={d.name}
                          onChange={(e) => handleDirectorChange(index, 'name', e.target.value)}
                          className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="text"
                          placeholder="DIN (if existing)"
                          value={d.din}
                          onChange={(e) => handleDirectorChange(index, 'din', e.target.value)}
                          className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="text"
                          placeholder="Director PAN"
                          value={d.pan}
                          onChange={(e) => handleDirectorChange(index, 'pan', e.target.value.toUpperCase())}
                          className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs text-slate-900"
                        />
                        <CountryCodePhoneInput
                          value={d.phone || ''}
                          onChange={(val) => handleDirectorChange(index, 'phone', val)}
                          placeholder="Director Mobile"
                          className="w-full bg-white border border-slate-300 rounded text-xs text-slate-900 focus-within:border-slate-800 h-[34px]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Services & Commercials (Unified Services & Payment) */}
          {step === 2 && (
            <div className="space-y-5">
              {/* 1. Account Name At Front */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <Building className="w-4 h-4 text-slate-700" />
                  <label className="text-xs text-slate-800 font-bold uppercase tracking-wider block">
                    Account Name (Payment Receiving Account) *
                  </label>
                </div>
                <p className="text-[11px] text-slate-500">
                  Select the designated company bank account where the payment was received
                </p>
                <select
                  value={form.accountName}
                  onChange={(e) => handleAccountNameChange(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-800"
                >
                  {activeReceivingAccounts.map((acc) => (
                    <option key={acc} value={acc}>
                      {acc}
                    </option>
                  ))}
                  {isEditMode &&
                    form.accountName &&
                    !activeReceivingAccounts.some(
                      (a) => a.toLowerCase() === String(form.accountName || '').toLowerCase()
                    ) && (
                      <option value={form.accountName}>
                        {form.accountName} (Inactive)
                      </option>
                    )}
                </select>
                {nonGstAccount && (
                  <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    Non-GST Account selected: 0% GST applies — Deal Amount equals total payable without GST.
                  </p>
                )}

                {/* GSTIN Number (moved from Step 1 — mandatory for GST accounts, optional for Non-GST) */}
                <div className="pt-2 border-t border-slate-200/80 space-y-1">
                  <label className="text-xs text-slate-700 font-semibold block">
                    GSTIN Number{' '}
                    {nonGstAccount ? (
                      <span className="text-slate-400 font-normal">(Optional for Non-GST account)</span>
                    ) : (
                      <span className="text-rose-500">*</span>
                    )}
                  </label>
                  <input
                    type="text"
                    required={!nonGstAccount}
                    value={form.gstin}
                    onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                    placeholder={nonGstAccount ? 'Optional (leave blank if Non-GST)' : '24ABCDE1234F1Z5 or NA'}
                    maxLength={15}
                    className={`w-full bg-white border rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none ${
                      !nonGstAccount && !form.gstin.trim()
                        ? 'border-amber-300 focus:border-slate-800'
                        : 'border-slate-300 focus:border-slate-800'
                    }`}
                  />
                  {!nonGstAccount && (
                    <p className="text-[11px] text-slate-500">
                      Mandatory for GST account. Enter 15-character GSTIN, or type <strong>NA</strong> if not available (Accounts can update it later).
                    </p>
                  )}
                </div>
              </div>

              {/* 2. Services Scope & Bifurcation */}
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Service Line Items & Commercials
                    </h3>
                    <p className="text-xs text-slate-500">
                      Enter the agreed Deal Amount per service line (18% GST calculated automatically)
                    </p>
                  </div>
                  <button
                    onClick={addService}
                    type="button"
                    className="text-xs px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md flex items-center gap-1 transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Service Line
                  </button>
                </div>

                <div className="space-y-3">
                  {form.services.map((s, index) => {
                    const isDropdownOpen = openServiceDropdownIndex === index;
                    const filterText = (rowServiceQueries[index] || '').trim().toLowerCase();
                    const filteredServices = servicesCatalog.filter((item) =>
                      !filterText ||
                      item.name.toLowerCase().includes(filterText) ||
                      item.category.toLowerCase().includes(filterText)
                    );

                    return (
                    <div
                      key={index}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs relative"
                    >
                      <div className="md:col-span-6 relative">
                        <label className="text-[11px] text-slate-600 font-semibold block mb-1">
                          Service Line Item <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative flex items-center bg-white border border-slate-300 rounded-lg focus-within:border-slate-800 focus-within:ring-1 focus-within:ring-slate-800 transition">
                          <Search className="w-3.5 h-3.5 text-slate-400 ml-2.5 flex-shrink-0" />
                          <input
                            type="text"
                            value={s.serviceName || ''}
                            onFocus={() => {
                              setOpenServiceDropdownIndex(index);
                              setRowServiceQueries((prev) => ({ ...prev, [index]: '' }));
                            }}
                            onBlur={() => {
                              setOpenServiceDropdownIndex((prev) => (prev === index ? null : prev));
                              setRowServiceQueries((prev) => {
                                const next = { ...prev };
                                delete next[index];
                                return next;
                              });
                            }}
                            onChange={(e) => {
                              const val = e.target.value;
                              setOpenServiceDropdownIndex(index);
                              setRowServiceQueries((prev) => ({ ...prev, [index]: val }));
                              handleServiceNameChange(index, val);
                            }}
                            placeholder="Search or type any service / scheme name..."
                            className="w-full bg-transparent px-2 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none font-medium"
                          />
                          {(s.serviceName || isDropdownOpen) && (
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handleServiceNameChange(index, '');
                                setOpenServiceDropdownIndex(index);
                                setRowServiceQueries((prev) => ({ ...prev, [index]: '' }));
                              }}
                              className="p-1 mr-1 text-slate-400 hover:text-slate-600 rounded"
                              title="Clear service"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        {isDropdownOpen && (
                          <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-2xl divide-y divide-slate-100 text-xs">
                            {filteredServices.map((item) => (
                              <div
                                key={item.name}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleServiceNameChange(index, item.name);
                                  setOpenServiceDropdownIndex(null);
                                  setRowServiceQueries((prev) => {
                                    const next = { ...prev };
                                    delete next[index];
                                    return next;
                                  });
                                }}
                                className={`p-2.5 hover:bg-slate-50 cursor-pointer flex items-center justify-between transition group ${
                                  s.serviceName === item.name ? 'bg-indigo-50/70' : ''
                                }`}
                              >
                                <div className="pr-3">
                                  <div className="font-bold text-slate-900 group-hover:text-indigo-700">{item.name}</div>
                                  <div className="text-[10px] text-slate-500">{item.category}</div>
                                </div>
                              </div>
                            ))}
                            {filteredServices.length === 0 && (
                              <div className="p-3 text-center text-slate-600">
                                Not in catalog — <span className="font-semibold text-indigo-700">"{s.serviceName}"</span> will be used as a custom service/scheme.
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="md:col-span-3">
                        <label className="text-[11px] text-slate-600 font-semibold block mb-1">
                          Deal Amount (₹) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={s.dealAmount !== undefined ? s.dealAmount : (s.serviceFee || '')}
                          onChange={(e) => handleDealAmountChange(index, e.target.value)}
                          onWheel={(e) => e.target.blur()}
                          placeholder="Enter deal amount"
                          className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-slate-800 font-mono font-bold"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="text-[11px] text-slate-600 font-semibold block mb-1">
                          {nonGstAccount ? 'GST (Non-GST)' : 'GST (18%) (₹)'}{' '}
                          <span className="text-[10px] text-indigo-600 font-medium">(Auto)</span>
                        </label>
                        <div className="w-full bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-mono font-bold select-none cursor-not-allowed flex items-center justify-between">
                          <span>₹{Number(nonGstAccount ? 0 : (s.gstAmount !== undefined ? s.gstAmount : Math.round((parseFloat(s.dealAmount !== undefined ? s.dealAmount : s.serviceFee) || 0) * 0.18))).toLocaleString('en-IN')}</span>
                          <span className="text-[10px] text-slate-500 font-normal">{nonGstAccount ? '0%' : '18%'}</span>
                        </div>
                      </div>

                      <div className="md:col-span-1 text-right pt-4">
                        {form.services.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeService(index)}
                            className="text-rose-600 hover:text-rose-700 p-1"
                            title="Remove Line Item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Deal Financial Summary (Standard Amount - Deal Amount - Received Amount - Pending Amount) */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <span>Deal Commercial Summary</span>
                  <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                    Deal Amount (₹{totalServiceFee.toLocaleString('en-IN')}) + GST (₹{totalGst.toLocaleString('en-IN')}) = Total Deal Amount (₹{totalVal.toLocaleString('en-IN')})
                  </span>
                </div>
                <DealFinancialMetrics
                  standardAmount={standardVal}
                  dealAmount={totalVal}
                  receivedAmount={effectiveDisplayReceived}
                  pendingAmount={pendingVal}
                  receivingAccount={form.accountName}
                  gstAmount={totalGst}
                  disbursementPercentage={form.hasDisbursement === 'YES' ? form.disbursementPercentage : null}
                />
              </div>

              {/* 4. Payment Tranche & Settlement Information */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-slate-600" /> Initial Payment Tranche & Proof
                </h3>

                <div className="p-3 bg-white border border-indigo-200 rounded-lg space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.hasPriorPayment)}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          hasPriorPayment: e.target.checked,
                          priorAmountReceived: e.target.checked ? prev.priorAmountReceived : '',
                        }))
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Pre-CRM / Prior-Month Deal (Some amount was already collected before CRM)</span>
                  </label>

                  {form.hasPriorPayment && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="text-xs text-slate-700 font-semibold block mb-1">
                          Amount Already Collected Before CRM (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={totalVal}
                          value={form.priorAmountReceived}
                          placeholder="e.g. 20000"
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = Math.min(totalVal, Math.max(0, parseFloat(raw) || 0));
                            setForm((prev) => ({
                              ...prev,
                              priorAmountReceived: raw === '' ? '' : String(num),
                            }));
                          }}
                          onWheel={(e) => e.target.blur()}
                          className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 font-bold font-mono focus:bg-white focus:outline-none focus:border-indigo-600"
                        />
                      </div>
                      <div className="flex items-center text-[11px] text-slate-600 bg-indigo-50/70 border border-indigo-100 rounded-lg px-3 py-2">
                        <span>
                          Only the remaining payment entered in <strong className="text-slate-800">Amount Received (₹)</strong> below will be counted in current month achievement (after GST &amp; Co-BDM split).
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">
                      {isVerifiedDealEdit ? 'Extra Amount / Next Tranche (₹)' : 'Amount Received (₹) *'}{' '}
                      <span className="text-[10px] text-slate-400 font-normal">
                        (Max: ₹{(isVerifiedDealEdit ? maxExtraTranche : totalVal).toLocaleString('en-IN')})
                      </span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={isVerifiedDealEdit ? maxExtraTranche : totalVal}
                      value={isVerifiedDealEdit ? extraTrancheInput : form.amountReceived}
                      placeholder={
                        isVerifiedDealEdit
                          ? `0 (Leave blank if no new payment)`
                          : `Max ₹${totalVal.toLocaleString('en-IN')}`
                      }
                      onChange={(e) => {
                        if (isVerifiedDealEdit) {
                          const raw = e.target.value;
                          if (raw === '') {
                            setExtraTrancheInput('');
                            return;
                          }
                          const num = Math.max(0, parseFloat(raw) || 0);
                          setExtraTrancheInput(String(Math.min(maxExtraTranche, num)));
                        } else {
                          handleAmountReceivedChange(e.target.value);
                        }
                      }}
                      onWheel={(e) => e.target.blur()}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold font-mono text-emerald-700 focus:outline-none focus:border-slate-800"
                    />
                    {isVerifiedDealEdit && (
                      <p className="text-[10px] font-semibold text-indigo-700 mt-1">
                        Already Verified: ₹{verifiedPaymentsTotal.toLocaleString('en-IN')}
                        {extraAmountAdded > 0
                          ? ` • Extra ₹${extraAmountAdded.toLocaleString('en-IN')} will be sent as next tranche`
                          : ' • Leave blank if no new payment was collected'}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">
                      Payment Mode *
                    </label>
                    <select
                      value={form.paymentMode}
                      onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-slate-800"
                    >
                      <option value="UPI">UPI (Google Pay / PhonePe / Paytm)</option>
                      <option value="NEFT_RTGS">Bank Transfer (NEFT / RTGS / IMPS)</option>
                      <option value="NET_BANKING">Net Banking</option>
                      <option value="CREDIT_DEBIT_CARD">Credit / Debit Card</option>
                      <option value="CHEQUE">Cheque</option>
                      <option value="CASH">CASH (Physical Cash Handover)</option>
                      <option value="PAYMENT_GATEWAY">Payment Gateway (Razorpay)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-semibold block mb-1">
                      Payment Date *
                    </label>
                    <input
                      type="date"
                      value={form.paymentDate}
                      onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-slate-800"
                    />
                  </div>

                  {/* Cash Mode: Takes name of person who collected payment */}
                  {form.paymentMode === 'CASH' && (
                    <div className="md:col-span-3 p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
                      <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                        <IndianRupee className="w-4 h-4 text-amber-700" />
                        <span>Cash Payment Mode</span>
                      </div>
                      <p className="text-[11px] text-amber-800">
                        Enter the full name of the representative / executive who received this physical cash payment.
                      </p>
                      <div>
                        <label className="text-xs text-slate-800 font-semibold block mb-1">
                          Cash Collected By (Name) *
                        </label>
                        <input
                          type="text"
                          value={form.cashCollectorName}
                          onChange={(e) => setForm({ ...form, cashCollectorName: e.target.value })}
                          placeholder="e.g. Rahul Sharma (BDM / Executive)"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-800"
                          required
                        />
                      </div>
                    </div>
                  )}

                  {form.paymentMode !== 'CASH' && (
                    <div className="md:col-span-3">
                      <label className="text-xs text-slate-800 font-bold block mb-1">
                        Payment Proof / Screenshots <span className="text-rose-500">*</span>
                        <span className="text-[11px] font-normal text-slate-500 ml-1">(Multiple screenshots allowed)</span>
                      </label>
                      {isEditMode && existingDocs.some(d => d.documentType === 'PAYMENT_PROOF' && !deletedDocIds.includes(d.id)) && (
                        <div className="mb-2 space-y-1">
                          {existingDocs
                            .filter(d => d.documentType === 'PAYMENT_PROOF' && !deletedDocIds.includes(d.id))
                            .map((doc) => (
                              <div key={doc.id} className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-800">
                                <div className="flex items-center gap-1.5 truncate">
                                  <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                                  <span className="truncate font-medium">Current File: {doc.title}</span>
                                </div>
                                <span className="text-[10px] bg-white text-emerald-700 px-2 py-0.5 rounded border border-emerald-200 font-bold">On File</span>
                              </div>
                            ))}
                        </div>
                      )}
                      <input
                        type="file"
                        multiple
                        required={paymentProofFiles.length === 0 && !(isEditMode && existingDocs.some(d => d.documentType === 'PAYMENT_PROOF' && !deletedDocIds.includes(d.id)))}
                        accept="image/*,application/pdf"
                        onChange={(e) => {
                          const selected = Array.from(e.target.files || []);
                          if (selected.length > 0) {
                            setPaymentProofFiles((prev) => [...prev, ...selected]);
                          }
                          e.target.value = '';
                        }}
                        className="text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-900 file:text-white hover:file:bg-slate-800 w-full"
                      />
                      {paymentProofFiles.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {paymentProofFiles.map((file, idx) => (
                            <div key={`${file.name}-${idx}`} className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 truncate">
                                <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                                <span className="truncate font-medium">
                                  {file.name} ({(file.size / 1024).toFixed(1)} KB)
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPaymentProofFiles((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-rose-600 hover:text-rose-800 font-bold text-xs px-1 cursor-pointer"
                                title="Remove screenshot"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="md:col-span-3 space-y-2">
                    <label className="text-xs text-slate-800 font-bold block">
                      Disbursement Percentage <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <select
                        required
                        value={form.hasDisbursement}
                        onChange={(e) => {
                          const val = e.target.value;
                          setForm({
                            ...form,
                            hasDisbursement: val,
                            disbursementPercentage: val === 'YES' ? form.disbursementPercentage : '',
                          });
                        }}
                        className="w-full sm:w-52 bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:border-slate-800 focus:outline-none cursor-pointer"
                      >
                        <option value="">-- Select Yes or No --</option>
                        <option value="YES">Yes</option>
                        <option value="NO">No</option>
                      </select>

                      {form.hasDisbursement === 'YES' && (
                        <div className="relative flex-1 max-w-xs">
                          <input
                            type="text"
                            value={form.disbursementPercentage}
                            onChange={(e) => setForm({ ...form, disbursementPercentage: e.target.value })}
                            placeholder="Enter disbursement value (e.g. 10, 12.5, etc.)"
                            className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 focus:border-slate-800 focus:outline-none"
                            required
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <label className="text-xs text-slate-700 font-semibold block mb-1">
                      Payment Remarks / Commercial Notes
                    </label>
                    <textarea
                      rows={2}
                      value={form.remarks}
                      onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                      placeholder="e.g. Received via client HDFC account; balance tranche due upon incorporation certificate generation."
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-slate-800 focus:outline-none resize-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Documents Checklist */}
          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Required Client Documents Checklist
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Attach Director PAN, Aadhaar, Electricity Bill, MOA/AOA, and DSC documents for verification.
                </p>
              </div>

              {/* Existing documents in edit mode */}
              {isEditMode && existingDocs.filter(d => d.documentType !== 'COMPANY_PAN' && d.documentType !== 'PAYMENT_PROOF' && !deletedDocIds.includes(d.id)).length > 0 && (
                <div className="space-y-2 mb-3">
                  <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
                    <span>Current Dossier Documents ({existingDocs.filter(d => d.documentType !== 'COMPANY_PAN' && d.documentType !== 'PAYMENT_PROOF' && !deletedDocIds.includes(d.id)).length})</span>
                    <span className="text-[11px] text-slate-400 font-normal lowercase">click trash to replace/remove rejected file</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {existingDocs
                      .filter(d => d.documentType !== 'COMPANY_PAN' && d.documentType !== 'PAYMENT_PROOF' && !deletedDocIds.includes(d.id))
                      .map((doc) => (
                        <div
                          key={doc.id}
                          className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2 truncate mr-2">
                            <FileText className="w-4 h-4 text-slate-500 flex-shrink-0" />
                            <span className="text-slate-900 font-medium truncate" title={doc.title}>{doc.title}</span>
                            <span className="text-[10px] text-slate-500 font-mono px-1.5 py-0.2 bg-white border border-slate-200 rounded">{doc.documentType}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeletedDocIds(prev => [...prev, doc.id])}
                            className="text-rose-600 hover:text-rose-800 p-1 rounded hover:bg-rose-50 transition"
                            title="Remove this document from dossier"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Mandatory KYC & Entity Document Upload Fields */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* COI (Hidden for Incorporation services) */}
                  {!isIncorporationDeal && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      <label className="text-xs font-bold text-slate-800 block">
                        Certificate of Incorporation (COI) <span className="text-rose-500">*</span>
                      </label>
                      {isEditMode && existingDocs.some(d => d.documentType === 'INCORPORATION_FORM' && !deletedDocIds.includes(d.id)) && !coiFile && (
                        <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-[11px] text-emerald-800">
                          <span className="truncate font-medium">
                            On File: {existingDocs.find(d => d.documentType === 'INCORPORATION_FORM' && !deletedDocIds.includes(d.id))?.title}
                          </span>
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        </div>
                      )}
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={(e) => setCoiFile(e.target.files?.[0] || null)}
                        className="text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-900 file:text-white hover:file:bg-slate-800 w-full"
                      />
                      {coiFile && (
                        <div className="text-[11px] text-emerald-700 flex items-center gap-1 truncate">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{coiFile.name}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Company PAN Card */}
                  <div className={`p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 ${isIncorporationDeal ? 'md:col-span-2' : ''}`}>
                    <label className="text-xs font-bold text-slate-800 block">
                      Company PAN Card <span className="text-rose-500">*</span>
                    </label>
                    {isEditMode && existingDocs.some(d => d.documentType === 'COMPANY_PAN' && !deletedDocIds.includes(d.id)) && !companyPanFile && (
                      <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-[11px] text-emerald-800">
                        <span className="truncate font-medium">
                          On File: {existingDocs.find(d => d.documentType === 'COMPANY_PAN' && !deletedDocIds.includes(d.id))?.title}
                        </span>
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={(e) => setCompanyPanFile(e.target.files?.[0] || null)}
                      className="text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-900 file:text-white hover:file:bg-slate-800 w-full"
                    />
                    {companyPanFile && (
                      <div className="text-[11px] text-emerald-700 flex items-center gap-1 truncate">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{companyPanFile.name} (Synced)</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Per-Director Aadhaar & PAN Uploads */}
                <div className="space-y-2.5">
                  {form.directors.map((dir, idx) => {
                    const activeExistingAadhaar = existingDocs.filter(d => d.documentType === 'KYC_AADHAAR' && !deletedDocIds.includes(d.id))[idx];
                    const activeExistingPan = existingDocs.filter(d => d.documentType === 'KYC_PAN' && !deletedDocIds.includes(d.id))[idx];

                    return (
                      <div key={idx} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                        <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
                          <span>
                            Director {idx + 1} KYC Documents {dir?.name?.trim() ? `— ${dir.name.trim()}` : ''}
                          </span>
                          <span className="text-[10px] font-semibold text-rose-600">Mandatory *</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold text-slate-700 block">
                              Director {idx + 1} Aadhaar Card <span className="text-rose-500">*</span>
                            </label>
                            {isEditMode && activeExistingAadhaar && !directorAadhaarFiles[idx] && (
                              <div className="p-1.5 bg-emerald-50 border border-emerald-200 rounded text-[11px] text-emerald-800 flex items-center justify-between">
                                <span className="truncate">{activeExistingAadhaar.title}</span>
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              </div>
                            )}
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              onChange={(e) => {
                                const file = e.target.files?.[0] || null;
                                setDirectorAadhaarFiles((prev) => ({ ...prev, [idx]: file }));
                              }}
                              className="text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-900 file:text-white hover:file:bg-slate-800 w-full"
                            />
                            {directorAadhaarFiles[idx] && (
                              <div className="text-[11px] text-emerald-700 flex items-center gap-1 truncate">
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{directorAadhaarFiles[idx].name}</span>
                              </div>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold text-slate-700 block">
                              Director {idx + 1} PAN Card <span className="text-rose-500">*</span>
                            </label>
                            {isEditMode && activeExistingPan && !directorPanFiles[idx] && (
                              <div className="p-1.5 bg-emerald-50 border border-emerald-200 rounded text-[11px] text-emerald-800 flex items-center justify-between">
                                <span className="truncate">{activeExistingPan.title}</span>
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              </div>
                            )}
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              onChange={(e) => {
                                const file = e.target.files?.[0] || null;
                                setDirectorPanFiles((prev) => ({ ...prev, [idx]: file }));
                              }}
                              className="text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-900 file:text-white hover:file:bg-slate-800 w-full"
                            />
                            {directorPanFiles[idx] && (
                              <div className="text-[11px] text-emerald-700 flex items-center gap-1 truncate">
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{directorPanFiles[idx].name}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Optional Additional Supporting Documents */}
              <div className="border-2 border-dashed border-slate-200 hover:border-slate-400 rounded-xl p-4 text-center bg-slate-50/50 transition">
                <UploadCloud className="w-6 h-6 text-slate-400 mx-auto mb-1" />
                <div className="text-xs font-semibold text-slate-700">
                  Additional Supporting Documents (Optional — Electricity Bill, MOA/AOA, DSC)
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Supported formats: PDF, PNG, JPG
                </p>
                <input
                  type="file"
                  multiple
                  onChange={handleKycFileSelect}
                  className="hidden"
                  id="kyc-multi-upload"
                />
                <label
                  htmlFor="kyc-multi-upload"
                  className="mt-3 inline-block px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer transition shadow-sm"
                >
                  Browse Files
                </label>
              </div>

              {kycFiles.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Ready to Upload ({kycFiles.length} files)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {kycFiles.map((file, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <FileText className="w-4 h-4 text-slate-500 flex-shrink-0" />
                          <span className="text-slate-900 font-medium truncate">{file.name}</span>
                          <span className="text-slate-500 text-xs font-mono">({(file.size / 1024).toFixed(0)} KB)</span>
                        </div>
                        <button
                          onClick={() => removeKycFile(idx)}
                          className="text-rose-600 hover:text-rose-700 p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 leading-relaxed">
                <strong>Accounts Queue Forwarding:</strong> Once created, this deal file will be saved under the designated account (<em>{form.accountName}</em>) and forwarded directly to the Accounts Desk for verification.
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-between bg-slate-50/70">
          <button
            onClick={() => setStep(Math.max(1, step - 1))}
            disabled={step === 1 || submitting}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-30 transition"
          >
            Back
          </button>

          <div className="flex items-center space-x-2.5">
            {step < 3 ? (
              <button
                onClick={() => {
                  if (step === 1 && !validateStep1()) return;
                  if (step === 2 && !validateStep2()) return;
                  setStep(step + 1);
                }}
                className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold transition shadow-sm"
              >
                Next Step
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                {submitting
                  ? (isRejectedEdit ? 'Re-submitting...' : isEditMode ? 'Saving...' : 'Creating Deal...')
                  : (isRejectedEdit ? 'Save Changes & Re-Submit Application' : isEditMode ? 'Save Deal Changes' : 'Save & Initialize Deal Record')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
