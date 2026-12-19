import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Plus,
  Trash2,
  X,
  Printer,
  Edit2,
  Calculator,
} from 'lucide-react';
import { CORPORATEMART_SERVICES_CATALOG } from '../constants/servicesCatalog';

export function computeQuotationTotals(form) {
  const services = Array.isArray(form?.services) ? form.services : [];
  const subtotal = services.reduce((sum, s) => {
    const qty = Math.max(1, Number(s.quantity) || 1);
    const price = Number(s.price) || 0;
    return sum + qty * price;
  }, 0);

  const gstAmount = services.reduce((sum, s) => sum + (Number(s.gst) || 0), 0);
  const roundOff = Number(form?.roundOff) || 0;
  const grandTotal = subtotal + gstAmount + roundOff;

  return {
    subtotal,
    gstAmount,
    roundOff,
    grandTotal,
  };
}

export function QuotationDocumentPreview({ quotation, compact = false }) {
  if (!quotation) return null;
  const { subtotal, gstAmount, roundOff, grandTotal } = computeQuotationTotals(quotation);
  const formatINR = (val) =>
    Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const serviceRows = Array.isArray(quotation.services) ? quotation.services : [];

  return (
    <div className={`bg-white border border-slate-400 text-slate-900 ${compact ? 'p-4 text-[11px] space-y-2' : 'p-8 text-[13px] min-h-[820px] flex flex-col justify-between'} shadow-sm`}>
      <div className={compact ? 'space-y-2' : 'space-y-4'}>
        {/* Row 1: Centered Quotation Title */}
        <div className="text-center pb-1">
          <div className={`${compact ? 'text-xl' : 'text-2xl'} font-bold tracking-wide text-black`}>
            Quotation
          </div>
        </div>

        {/* Row 2-3: Logo Left & Date Right */}
        <div className="flex items-end justify-between pb-2">
          <img
            src="/quotation-logo.png"
            alt="Corporate Mart Logo"
            className={`${compact ? 'h-11' : 'h-14'} object-contain`}
          />
          <div className="flex items-center border border-slate-300 text-xs">
            <span className="px-3.5 py-1.5 font-semibold text-slate-800 border-r border-slate-300 bg-slate-50">
              Date
            </span>
            <span className="px-3.5 py-1.5 font-mono font-bold text-slate-900">
              {quotation.date}
            </span>
          </div>
        </div>

        {/* Row 6-11: BILL TO Section */}
        <div className="border border-slate-300">
          <div className="bg-[#215967] text-white font-bold px-3 py-1.5 text-xs">
            BILL TO : {quotation.companyName}
          </div>
          <div className="px-3 py-2 space-y-1 leading-relaxed bg-white">
            {(quotation.address || quotation.city) && (
              <div className="text-slate-800">
                {[quotation.address, quotation.city].filter(Boolean).join(', ')}
              </div>
            )}
            <div className="text-slate-800">
              State  :   {quotation.state || ''}
            </div>
            <div className="text-slate-800">
              GST :  {quotation.gstApplicable && quotation.gstNumber ? quotation.gstNumber : 'N/A'}
            </div>
          </div>
        </div>

        {/* Row 12-23: Services & Totals Table (Dynamic Rows) */}
        <div className="overflow-x-auto border border-slate-300">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#215967] text-white text-xs font-bold uppercase">
                <th className="py-2 px-3 w-24 text-center border-r border-white/25">QUANTITY</th>
                <th className="py-2 px-3 border-r border-white/25">DESCRIPTION</th>
                <th className="py-2 px-3 w-36 text-right">AMOUNT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {serviceRows.map((svc, idx) => {
                const qty = Math.max(1, Number(svc.quantity) || 1);
                const lineAmt = qty * (Number(svc.price) || 0);
                return (
                  <tr key={idx}>
                    <td className="py-2 px-3 text-center font-mono border-r border-slate-200">{qty}</td>
                    <td className="py-2 px-3 font-medium border-r border-slate-200">{svc.serviceName}</td>
                    <td className="py-2 px-3 text-right font-mono">₹{formatINR(lineAmt)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#215967] text-white font-bold">
                <td className="py-2 px-3 border-r border-white/25" />
                <td className="py-2 px-3 border-r border-white/25">TOTAL</td>
                <td className="py-2 px-3 text-right font-mono">₹{formatINR(subtotal)}</td>
              </tr>
              <tr className="border-b border-slate-200 bg-white">
                <td colSpan={2} className="py-2 px-3 font-medium text-slate-800 border-r border-slate-200">
                  &nbsp;&nbsp;&nbsp;&nbsp;GST
                </td>
                <td className="py-2 px-3 text-right font-mono">₹{formatINR(gstAmount)}</td>
              </tr>
              <tr className="border-b border-slate-200 bg-white">
                <td colSpan={2} className="py-2 px-3 font-medium text-slate-800 border-r border-slate-200">
                  &nbsp;Round off
                </td>
                <td className="py-2 px-3 text-right font-mono">
                  {roundOff >= 0 ? '' : '-'}₹{formatINR(Math.abs(roundOff))}
                </td>
              </tr>
              <tr className="bg-[#215967] text-white font-bold">
                <td colSpan={2} className="py-2 px-3 uppercase tracking-wide border-r border-white/25">
                  GRAND TOTAL
                </td>
                <td className="py-2 px-3 text-right font-mono">
                  ₹{formatINR(grandTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Row 25-38: Company Details, Bank Details & Stamp */}
      <div className="pt-6 mt-6 border-t border-slate-200 text-xs leading-relaxed text-slate-900 space-y-0.5">
        <div className="font-bold text-sm">CORPORATEMART PRIVATE LIMITED</div>
        <div>Office No. 405, Shivalik Abaise, Near Shivalik Square-01, Anand Nagar, Ahmedabad - 380051</div>
        <div className="pt-2">GST : 24AANCC2934R1Z3</div>
        <div>Account No :50200119641366</div>
        <div>IFSC CODE : HDFC0001678</div>
        <div>Branch Name : Navrangpura Branch</div>
        <div>Bank name : HDFC BANK LTD</div>
        <div>UPI - corporatemartprivate.82229585@hdfcbank</div>
        <div className="pt-3">
          <img
            src="/quotation-stamp.png"
            alt="Corporate Mart Stamp"
            className="h-20 object-contain"
          />
        </div>
        <div className="font-bold">For,    CORPORATEMART PRIVATE LIMITED</div>
        <div className="pt-2 text-[11px] text-slate-600">
          This is a system-generated quotation and does not require a signature.
        </div>
      </div>
    </div>
  );
}

export function printQuotationDocument(quotation) {
  if (!quotation) return;
  const { subtotal, gstAmount, roundOff, grandTotal } = computeQuotationTotals(quotation);
  const formatINR = (val) =>
    Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const rowsHtml = (quotation.services || [])
    .map((svc) => {
      const qty = Math.max(1, Number(svc.quantity) || 1);
      const lineAmt = qty * (Number(svc.price) || 0);
      return `
        <tr>
          <td style="text-align:center; padding:8px; border:1px solid #cbd5e1;">${qty}</td>
          <td style="padding:8px; border:1px solid #cbd5e1;">${svc.serviceName || ''}</td>
          <td style="text-align:right; padding:8px; border:1px solid #cbd5e1;">₹${formatINR(lineAmt)}</td>
        </tr>
      `;
    })
    .join('');

  const origin = window.location.origin;
  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Quotation - ${quotation.companyName}</title>
  <style>
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
    @page { size: A4 portrait; margin: 12mm; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      font-family: Arial, Helvetica, sans-serif;
      color: #0f172a;
      font-size: 13px;
    }
    .a4-page {
      width: 100%;
      min-height: 270mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border: 1px solid #94a3b8;
      padding: 18px 20px;
    }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; }
  </style>
</head>
<body>
  <div class="a4-page">
    <div>
      <div style="text-align:center; padding-bottom:10px;">
        <h1 style="margin:0; font-size:24px; font-weight:700; color:#000000; letter-spacing:0.5px;">Quotation</h1>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-bottom:16px;">
        <img src="${origin}/quotation-logo.png" alt="Corporate Mart Logo" style="height:56px; object-fit:contain;" />
        <div style="border:1px solid #cbd5e1; display:inline-flex; font-size:13px;">
          <span style="padding:6px 14px; background:#f8fafc; border-right:1px solid #cbd5e1; font-weight:600;">Date</span>
          <span style="padding:6px 14px; font-weight:700;">${quotation.date}</span>
        </div>
      </div>

      <div style="border:1px solid #cbd5e1;">
        <div style="background:#215967; color:#ffffff; font-weight:700; padding:8px 12px; font-size:13px;">
          BILL TO : ${quotation.companyName}
        </div>
        <div style="padding:10px 12px; line-height:1.75; font-size:13px;">
          ${quotation.address || quotation.city ? `<div>${[quotation.address, quotation.city].filter(Boolean).join(', ')}</div>` : ''}
          <div>State  :   ${quotation.state || ''}</div>
          <div>GST :  ${quotation.gstApplicable && quotation.gstNumber ? quotation.gstNumber : 'N/A'}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr style="background:#215967; color:#ffffff;">
            <th style="padding:10px 12px; border:1px solid #cbd5e1; width:100px; text-align:center; font-size:12px;">QUANTITY</th>
            <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:left; font-size:12px;">DESCRIPTION</th>
            <th style="padding:10px 12px; border:1px solid #cbd5e1; width:150px; text-align:right; font-size:12px;">AMOUNT</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr style="background:#215967; color:#ffffff; font-weight:700;">
            <td style="padding:9px 12px; border:1px solid #cbd5e1;"></td>
            <td style="padding:9px 12px; border:1px solid #cbd5e1;">TOTAL</td>
            <td style="padding:9px 12px; border:1px solid #cbd5e1; text-align:right;">₹${formatINR(subtotal)}</td>
          </tr>
          <tr>
            <td colspan="2" style="padding:9px 12px; border:1px solid #cbd5e1;">&nbsp;&nbsp;&nbsp;&nbsp;GST</td>
            <td style="padding:9px 12px; border:1px solid #cbd5e1; text-align:right;">₹${formatINR(gstAmount)}</td>
          </tr>
          <tr>
            <td colspan="2" style="padding:9px 12px; border:1px solid #cbd5e1;">&nbsp;Round off</td>
            <td style="padding:9px 12px; border:1px solid #cbd5e1; text-align:right;">${roundOff >= 0 ? '' : '-'}₹${formatINR(Math.abs(roundOff))}</td>
          </tr>
          <tr style="background:#215967; color:#ffffff; font-weight:700;">
            <td colspan="2" style="padding:10px 12px; border:1px solid #cbd5e1;">GRAND TOTAL</td>
            <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:right;">₹${formatINR(grandTotal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div style="margin-top:24px; padding-top:16px; border-top:1px solid #cbd5e1; font-size:12.5px; line-height:1.7;">
      <div style="font-weight:700; font-size:14px;">CORPORATEMART PRIVATE LIMITED</div>
      <div>Office No. 405, Shivalik Abaise, Near Shivalik Square-01, Anand Nagar, Ahmedabad - 380051</div>
      <div style="margin-top:8px;">GST : 24AANCC2934R1Z3</div>
      <div>Account No :50200119641366</div>
      <div>IFSC CODE : HDFC0001678</div>
      <div>Branch Name : Navrangpura Branch</div>
      <div>Bank name : HDFC BANK LTD</div>
      <div>UPI - corporatemartprivate.82229585@hdfcbank</div>
      <div style="margin-top:14px;">
        <img src="${origin}/quotation-stamp.png" alt="Corporate Mart Stamp" style="height:78px; object-fit:contain;" />
      </div>
      <div style="font-weight:700;">For,    CORPORATEMART PRIVATE LIMITED</div>
      <div style="margin-top:8px; font-size:11px; color:#475569;">This is a system-generated quotation and does not require a signature.</div>
    </div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=750');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 250);
}

export default function QuotationGeneratorModal({
  lead,
  existingQuotation,
  onClose,
  onSaveQuotation,
}) {
  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const [form, setForm] = useState({
    date: todayFormatted,
    companyName: lead?.companyName || '',
    address: '',
    city: '',
    state: '',
    gstApplicable: true,
    gstNumber: '',
    roundOff: '0',
    services: [{ quantity: 1, serviceName: '', price: '', gst: '' }],
  });

  useEffect(() => {
    if (!lead) return;
    if (existingQuotation) {
      setForm({
        ...existingQuotation,
        date: todayFormatted,
        companyName: existingQuotation.companyName || lead.companyName || '',
        services: (existingQuotation.services || [{ quantity: 1, serviceName: '', price: '', gst: '' }]).map((s) => ({
          quantity: s.quantity ?? 1,
          serviceName: s.serviceName || '',
          price: s.price ?? '',
          gst: s.gst ?? '',
        })),
      });
    } else {
      setForm({
        date: todayFormatted,
        companyName: lead.companyName || '',
        address: '',
        city: '',
        state: '',
        gstApplicable: true,
        gstNumber: '',
        roundOff: '0',
        services: [{ quantity: 1, serviceName: '', price: '', gst: '' }],
      });
    }
  }, [lead, existingQuotation]);

  const totals = useMemo(() => computeQuotationTotals(form), [form]);

  if (!lead) return null;

  const handleAddService = () => {
    setForm((prev) => ({
      ...prev,
      services: [...prev.services, { quantity: 1, serviceName: '', price: '', gst: '' }],
    }));
  };

  const handleRemoveService = (idx) => {
    if (form.services.length <= 1) return;
    setForm((prev) => ({
      ...prev,
      services: prev.services.filter((_, i) => i !== idx),
    }));
  };

  const handleServiceChange = (idx, field, value) => {
    setForm((prev) => {
      const updated = prev.services.map((s, i) => (i === idx ? { ...s, [field]: value } : s));
      return { ...prev, services: updated };
    });
  };

  const handleAutoRoundOff = () => {
    const rawTotal = totals.subtotal + totals.gstAmount;
    const rounded = Math.round(rawTotal);
    const diff = (rounded - rawTotal).toFixed(2);
    setForm((prev) => ({ ...prev, roundOff: diff }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const validServices = form.services.filter((s) => s.serviceName.trim());
    if (validServices.length === 0) return;

    onSaveQuotation(lead.id, {
      ...form,
      date: todayFormatted,
      services: validServices.map((s) => ({
        quantity: Math.max(1, Number(s.quantity) || 1),
        serviceName: s.serviceName.trim(),
        price: Number(s.price) || 0,
        gst: Number(s.gst) || 0,
      })),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Generate Quotation</h3>
              <p className="text-[11px] text-slate-500">
                Bill To: <strong className="text-slate-700">{lead.companyName}</strong> • Date: {todayFormatted}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Bill To Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700 block mb-1">
                Bill To (Company Name) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="w-full h-9 bg-slate-100 border border-slate-300 rounded-lg px-3 text-slate-900 font-semibold focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700 block mb-1">
                Address <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Building, Street, Area..."
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full h-9 bg-slate-50 border border-slate-300 rounded-lg px-3 text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                City <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Ahmedabad"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full h-9 bg-slate-50 border border-slate-300 rounded-lg px-3 text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                State <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Gujarat"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="w-full h-9 bg-slate-50 border border-slate-300 rounded-lg px-3 text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          {/* GST Applicable */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.gstApplicable}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    gstApplicable: e.target.checked,
                  }))
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>GST Applicable</span>
            </label>

            {form.gstApplicable && (
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Client GSTIN (if available)</label>
                <input
                  type="text"
                  placeholder="e.g. 24AAAAA0000A1Z5"
                  value={form.gstNumber}
                  onChange={(e) => setForm({ ...form, gstNumber: e.target.value.toUpperCase() })}
                  className="w-full h-9 bg-white border border-slate-300 rounded-lg px-3 font-mono text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Services List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                Services &amp; Pricing
              </label>
              <button
                type="button"
                onClick={handleAddService}
                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold flex items-center gap-1 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Service
              </button>
            </div>

            <datalist id="quotation-services-catalog">
              {CORPORATEMART_SERVICES_CATALOG.map((item) => (
                <option key={item.name} value={item.name} />
              ))}
            </datalist>

            <div className="space-y-2">
              {form.services.map((svc, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-200">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="text-[10px] text-slate-500 block mb-0.5">Qty</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={svc.quantity}
                      onChange={(e) => handleServiceChange(idx, 'quantity', e.target.value)}
                      className="w-full h-8 bg-white border border-slate-300 rounded px-1.5 text-center font-mono"
                    />
                  </div>
                  <div className="col-span-10 sm:col-span-5">
                    <label className="text-[10px] text-slate-500 block mb-0.5">Service Name</label>
                    <input
                      type="text"
                      list="quotation-services-catalog"
                      required
                      placeholder="Select or enter service..."
                      value={svc.serviceName}
                      onChange={(e) => handleServiceChange(idx, 'serviceName', e.target.value)}
                      className="w-full h-8 bg-white border border-slate-300 rounded px-2.5"
                    />
                  </div>
                  <div className="col-span-5 sm:col-span-3">
                    <label className="text-[10px] text-slate-500 block mb-0.5">Price (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={svc.price}
                      onChange={(e) => handleServiceChange(idx, 'price', e.target.value)}
                      className="w-full h-8 bg-white border border-slate-300 rounded px-2.5 text-right font-mono"
                    />
                  </div>
                  <div className="col-span-5 sm:col-span-2">
                    <label className="text-[10px] text-slate-500 block mb-0.5">GST (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={svc.gst}
                      onChange={(e) => handleServiceChange(idx, 'gst', e.target.value)}
                      className="w-full h-8 bg-white border border-slate-300 rounded px-2 text-right font-mono"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex justify-end pt-4">
                    <button
                      type="button"
                      disabled={form.services.length <= 1}
                      onClick={() => handleRemoveService(idx)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 rounded transition"
                      title="Remove service"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Round Off & Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Round Off (₹)</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={form.roundOff}
                  onChange={(e) => setForm({ ...form, roundOff: e.target.value })}
                  className="flex-1 h-9 bg-slate-50 border border-slate-300 rounded-lg px-3 font-mono text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAutoRoundOff}
                  className="h-9 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-semibold flex items-center gap-1"
                  title="Auto-calculate round off to nearest rupee"
                >
                  <Calculator className="w-3.5 h-3.5" /> Auto
                </button>
              </div>
            </div>

            <div className="bg-slate-900 text-white rounded-xl p-3 space-y-1 font-mono text-[11px]">
              <div className="flex justify-between text-slate-300">
                <span>TOTAL:</span>
                <span>₹{totals.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>GST:</span>
                <span>₹{totals.gstAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Round off:</span>
                <span>₹{totals.roundOff.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-extrabold text-sm border-t border-slate-700 pt-1">
                <span>GRAND TOTAL:</span>
                <span>₹{totals.grandTotal.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs transition cursor-pointer"
            >
              Generate &amp; Preview Quotation
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
