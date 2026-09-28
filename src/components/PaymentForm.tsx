import React, { useState, useEffect } from 'react';
import { PaymentMode, Student, Payment } from '../types';
import { Search, Calendar } from 'lucide-react';
import { sortStudentsByRoom } from '../utils/roomSort';
import { calculateStudentDues } from '../utils/feeBreakdown';

interface PaymentFormProps {
  students: Student[];
  payments?: Payment[];
  onSubmit: (data: { 
    studentId: number; 
    amount: number; 
    mode: PaymentMode; 
    month: string; 
    date?: string;
    note: string; 
    paymentType: 'Monthly' | 'Installment' | 'Security'; 
    installmentNo?: string;
    isSecurityDeposit?: boolean;
  }) => void;
  onCancel: () => void;
  onShowToast?: (msg: string, isError?: boolean) => void;
  paymentToEdit?: Payment;
  upiId?: string;
}

const getTodayDateYYYYMMDD = () => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const parseDateToYYYYMMDD = (dateStr?: string) => {
  if (!dateStr) return getTodayDateYYYYMMDD();
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const dd = parts[0].padStart(2, '0');
      const mm = parts[1].padStart(2, '0');
      const yyyy = parts[2];
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  if (dateStr.includes('-') && dateStr.split('-')[0].length === 4) {
    return dateStr;
  }
  return getTodayDateYYYYMMDD();
};

const formatYYYYMMDDToDDMMYYYY = (dateStr: string) => {
  if (!dateStr) return new Date().toLocaleDateString('en-IN');
  if (dateStr.includes('-')) {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const yyyy = parts[0];
      const mm = parts[1].padStart(2, '0');
      const dd = parts[2].padStart(2, '0');
      return `${dd}/${mm}/${yyyy}`;
    }
  }
  return dateStr;
};

export default function PaymentForm({ students, payments = [], onSubmit, onCancel, onShowToast, paymentToEdit, upiId }: PaymentFormProps) {
  // Load settings for dynamic UPI configuration
  const getSavedHostelSettings = () => {
    const cached = localStorage.getItem('ubh_settings');
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {
        // ignore error
      }
    }
    return {
      upi: 'gpay-12189467181@okbizaxis',
      upiPayeeName: 'Unity Boys Hostel Official'
    };
  };

  const settingsVal = getSavedHostelSettings();
  const dynamicUpiId = settingsVal.upi || 'gpay-12189467181@okbizaxis';
  const dynamicPayeeName = settingsVal.upiPayeeName || 'Unity Boys Hostel Official';
  const customQrUrl = settingsVal.upiQrUrl || '';

  const [studentId, setStudentId] = useState<number>(0);
  const [amount, setAmount] = useState<number>(0);
  const [mode, setMode] = useState<PaymentMode>('UPI');
  const [month, setMonth] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>(getTodayDateYYYYMMDD());
  const [note, setNote] = useState<string>('');
  const [paymentScheme, setPaymentScheme] = useState<string>('Monthly');
  const [customInstallment, setCustomInstallment] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Auto set current year/month and handle pre-fills for updates
  useEffect(() => {
    if (paymentToEdit) {
      setStudentId(paymentToEdit.studentId);
      setAmount(paymentToEdit.amount);
      setMode(paymentToEdit.mode);
      setNote(paymentToEdit.note || '');
      setPaymentDate(parseDateToYYYYMMDD(paymentToEdit.date));
      
      const isSec = paymentToEdit.isSecurityDeposit === true || 
                    paymentToEdit.paymentType === 'Security' || 
                    paymentToEdit.installmentNo === 'Security Deposit';
      const knownSchemes = [
        'Monthly',
        '1st Installment',
        '2nd Installment',
        '3rd Installment',
        '4th Installment',
        '5th Installment',
        '6th Installment',
        'Security Deposit'
      ];
      if (isSec) {
        setPaymentScheme('Security Deposit');
      } else if (paymentToEdit.paymentType === 'Installment') {
        const inst = paymentToEdit.installmentNo || '1st Installment';
        if (knownSchemes.includes(inst)) {
          setPaymentScheme(inst);
        } else {
          setPaymentScheme('Other Installment');
          setCustomInstallment(inst);
        }
      } else {
        setPaymentScheme('Monthly');
      }
      
      if (paymentToEdit.month && paymentToEdit.month !== 'N/A') {
        setMonth(paymentToEdit.month);
      } else {
        const d = new Date();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        setMonth(`${d.getFullYear()}-${mm}`);
      }
    } else {
      const d = new Date();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      setMonth(`${d.getFullYear()}-${mm}`);
      setPaymentDate(getTodayDateYYYYMMDD());
    }
  }, [paymentToEdit]);

  const handleStudentChange = (id: number) => {
    setStudentId(id);
    setErrorMsg(null);
    setAmount(0);
  };

  const handleSchemeChange = (newScheme: string) => {
    setPaymentScheme(newScheme);
    if (newScheme === 'Security Deposit' && studentId > 0 && amount === 0) {
      const selStudent = students.find(s => s.id === studentId);
      if (selStudent) {
        const { securityDue, totalSecurityExpected } = calculateStudentDues(selStudent, payments);
        if (securityDue > 0) {
          setAmount(securityDue);
        } else if (totalSecurityExpected > 0) {
          setAmount(totalSecurityExpected);
        }
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (studentId === 0 || amount <= 0) {
      const msg = 'Please select a student and input a positive collection amount! ⚠️';
      setErrorMsg(msg);
      if (onShowToast) onShowToast(msg, true);
      return;
    }

    const isSecurity = paymentScheme === 'Security Deposit';
    const calculatedPaymentType: 'Monthly' | 'Installment' | 'Security' = isSecurity 
      ? 'Security' 
      : (paymentScheme === 'Monthly' ? 'Monthly' : 'Installment');
    const calculatedInstallmentNo = isSecurity 
      ? 'Security Deposit' 
      : (paymentScheme === 'Monthly' 
          ? undefined 
          : (paymentScheme === 'Other Installment' 
              ? (customInstallment.trim() || 'Custom Installment') 
              : paymentScheme));
    const formattedPaymentDate = formatYYYYMMDDToDDMMYYYY(paymentDate);

    onSubmit({ 
      studentId, 
      amount, 
      mode, 
      month: calculatedPaymentType === 'Monthly' ? month : 'N/A', 
      date: formattedPaymentDate,
      note: note ? note : (isSecurity ? 'Security Deposit (सुरक्षा निधि)' : ''), 
      paymentType: calculatedPaymentType,
      installmentNo: calculatedInstallmentNo,
      isSecurityDeposit: isSecurity
    });
  };

  // Filter students based on search term (name, room, or mobile) and sort by Room Number
  const filteredStudents = sortStudentsByRoom(
    students.filter(s => {
      const term = searchTerm.toLowerCase();
      const matchesName = s.name?.toLowerCase().includes(term);
      const matchesRoom = s.room?.toLowerCase().includes(term);
      const matchesMobile = s.mobile?.toLowerCase().includes(term);
      return matchesName || matchesRoom || matchesMobile;
    })
  );

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4 font-sans text-xs sm:text-sm">
      {paymentToEdit && (
        <div className="p-3 bg-amber-50 border border-amber-200 text-amber-850 rounded-xl font-bold flex flex-col gap-1 text-[11px] font-sans">
          <span className="text-amber-700 flex items-center gap-1.5 uppercase font-black text-[10px] tracking-wider">
            <span>⚙️</span> Receipt Correction Mode (संशोधन मोड)
          </span>
          <p className="text-gray-650 font-medium font-sans">
            You are correcting receipt <strong className="font-mono text-gray-800">#{paymentToEdit.receipt}</strong>. Any changes will adjust outstanding balances of both modified and previously mapped students safely.
          </p>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-bold flex items-center gap-2 text-xs">
          <span>⚠️</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Student Search and Selection Area */}
      <div className="space-y-2 p-3.5 bg-gray-50 rounded-2xl border border-gray-150">
        <label className="block text-xs font-bold text-gray-700 tracking-tight flex items-center gap-1">
          <Search className="w-3.5 h-3.5 text-[#FF6B35]" /> Search & Select Student (छात्र खोजें और चुनें) *
        </label>
        
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Type Name, Room No, or Phone to search..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="flex-1 px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl focus:border-[#FF6B35] focus:ring-1 focus:ring-[#FF6B35] outline-none text-xs font-semibold text-gray-800"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="px-3 py-2 bg-gray-200 hover:bg-gray-300 text-gray-650 font-bold rounded-xl text-xs cursor-pointer transition"
            >
              Clear
            </button>
          )}
        </div>

        <select
          value={studentId}
          required
          onChange={e => handleStudentChange(parseInt(e.target.value) || 0)}
          className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl focus:border-[#FF6B35] bg-white cursor-pointer outline-none font-bold text-gray-800 text-xs"
        >
          <option value="">-- Choose Student From List --</option>
          {filteredStudents.map(s => (
            <option key={s.id} value={s.id}>
              Room {s.room || 'Unassigned'} — {s.name}
            </option>
          ))}
          {filteredStudents.length === 0 && (
            <option disabled value="">No matching students found...</option>
          )}
        </select>
        
        {searchTerm && filteredStudents.length > 0 && (
          <p className="text-[10px] text-[#FF6B35] font-bold">
            Showing {filteredStudents.length} of {students.length} students matching search term.
          </p>
        )}

        {studentId > 0 && (() => {
          const selStudent = students.find(s => s.id === studentId);
          if (!selStudent) return null;
          const { feeDue, securityDue, hasSecurity, totalSecurityExpected } = calculateStudentDues(selStudent, payments);
          return (
            <div className="p-3 bg-white rounded-xl border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shadow-xs">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-gray-900 text-sm">{selStudent.name}</span>
                <span className="text-gray-600 font-bold bg-gray-100 px-2.5 py-1 rounded-lg">कमरा {selStudent.room}</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-rose-50 text-rose-700 border border-rose-200/80 px-2.5 py-1 rounded-lg font-black text-[11px]">
                  Fee Due: ₹{feeDue.toLocaleString('en-IN')}
                </span>
                {hasSecurity && (
                  securityDue > 0 ? (
                    <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-lg font-bold text-[11px]">
                      🛡️ S Due: ₹{securityDue.toLocaleString('en-IN')}
                    </span>
                  ) : (
                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg font-bold text-[11px]">
                      ✓ Security Paid (₹{totalSecurityExpected.toLocaleString('en-IN')})
                    </span>
                  )
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Payment Type Selection */}
      <div className="space-y-1.5 p-3.5 bg-orange-50/40 border border-orange-100 rounded-2xl">
        <label className="block text-xs font-bold text-gray-700 flex items-center gap-1">
          <span>💼</span> Select Payment Category / Scheme (भुगतान प्रकार) *
        </label>
        <select
          value={paymentScheme}
          required
          onChange={e => handleSchemeChange(e.target.value)}
          className="w-full px-3.5 py-3 border border-gray-200 rounded-xl focus:border-[#FF6B35] bg-white cursor-pointer outline-none font-bold text-gray-800 text-xs sm:text-sm"
        >
          <option value="Monthly">Monthly Rent (मासिक किराया)</option>
          <option value="1st Installment">1st Installment (पहली किस्त)</option>
          <option value="2nd Installment">2nd Installment (दूसरी किस्त)</option>
          <option value="3rd Installment">3rd Installment (तीसरी किस्त)</option>
          <option value="4th Installment">4th Installment (चौथी किस्त)</option>
          <option value="5th Installment">5th Installment (पांचवीं किस्त)</option>
          <option value="6th Installment">6th Installment (छठी किस्त / 6वीं किस्त)</option>
          <option value="Security Deposit">🛡️ Security Deposit (सुरक्षा निधि - अलग अमानत खाता)</option>
          <option value="Other Installment">Other / Custom Installment (अन्य किस्त / कस्टम)</option>
        </select>

        {paymentScheme === 'Other Installment' && (
          <div className="pt-2 animate-fadeIn">
            <label className="block text-[11px] font-bold text-gray-700 mb-1">
              Custom Installment / किस्त का विवरण लिखें *
            </label>
            <input
              type="text"
              required
              value={customInstallment}
              onChange={e => setCustomInstallment(e.target.value)}
              placeholder="उदा. 6वीं किस्त, स्पेशल फीस, फाइनल किस्त"
              className="w-full px-3.5 py-2.5 border border-orange-200 focus:border-[#FF6B35] rounded-xl outline-none text-xs font-bold text-gray-800 bg-white"
            />
          </div>
        )}

        {paymentScheme === 'Security Deposit' && (
          <div className="p-3 bg-amber-50 border border-amber-300/80 text-amber-900 rounded-xl flex items-start gap-2 text-xs animate-fadeIn mt-2">
            <span className="text-base leading-none">🛡️</span>
            <div>
              <span className="font-extrabold block text-amber-950">रिफंडेबल धरोहर राशि (Security Deposit)</span>
              <span className="text-[11px] text-amber-850 font-medium">
                यह पैसा <strong>Total Collected (कुल फीस)</strong> में <u>नहीं</u> जुड़ेगा। यह छात्र के धरोहर खाते में अलग सुरक्षित रहेगा ताकि बाद में वापसी (Refund) में कोई परेशानी न हो।
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1.5">Collection Amount (₹) *</label>
          <input
            type="number"
            required
            value={amount === 0 ? '' : amount}
            placeholder="0"
            onFocus={e => e.target.select()}
            onChange={e => {
              const val = e.target.value.trim();
              setAmount(val === '' ? 0 : Math.max(0, parseInt(val, 10) || 0));
            }}
            className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:border-[#FF6B35] outline-none transition bg-white font-bold text-emerald-600 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1.5">Payment Mode *</label>
          <select
            value={mode}
            onChange={e => setMode(e.target.value as PaymentMode)}
            className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:border-[#FF6B35] outline-none bg-white cursor-pointer text-xs sm:text-sm font-semibold"
          >
            <option value="UPI">UPI Transfer (PhonePe/GPay)</option>
            <option value="Cash">Cash Handover</option>
            <option value="Bank Transfer">Direct Bank NEFT/IMPS</option>
          </select>
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-bold text-gray-700 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#FF6B35]" /> Payment Date *
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPaymentDate(getTodayDateYYYYMMDD())}
                className="text-[9px] text-[#FF6B35] hover:underline font-bold cursor-pointer"
                title="Set to today"
              >
                Today
              </button>
              <span className="text-gray-300 text-[9px]">|</span>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  d.setDate(d.getDate() - 1);
                  const yyyy = d.getFullYear();
                  const mm = String(d.getMonth() + 1).padStart(2, '0');
                  const dd = String(d.getDate()).padStart(2, '0');
                  setPaymentDate(`${yyyy}-${mm}-${dd}`);
                }}
                className="text-[9px] text-gray-500 hover:text-gray-800 font-bold cursor-pointer"
                title="Set to yesterday"
              >
                Yesterday
              </button>
            </div>
          </div>
          <input
            type="date"
            required
            value={paymentDate}
            onChange={e => setPaymentDate(e.target.value)}
            className="w-full px-3.5 py-3 border border-gray-200 rounded-xl focus:border-[#FF6B35] outline-none transition bg-white font-bold font-mono text-xs sm:text-sm text-gray-800"
          />
        </div>
      </div>

      {mode === 'UPI' && (
        <div className="p-4 bg-slate-900 border-2 border-[#D4AF37] rounded-2xl text-white flex flex-col items-center gap-3 my-2 relative overflow-hidden shadow-xl font-sans">
          <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-[#FF6B35]/25 to-transparent rounded-full blur-xl"></div>
          
          <div className="flex items-center gap-2">
            <span className="text-[#D4AF37] text-lg">⚡</span>
            <span className="text-[11px] font-black tracking-wider text-amber-400 uppercase">Verified Permanent QR Code</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border-4 border-[#D4AF37]/50 shadow-md flex justify-center items-center">
            <img
              src={customQrUrl || `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(`upi://pay?pa=${dynamicUpiId}&pn=${dynamicPayeeName}${amount > 0 ? `&am=${amount}` : ''}`)}`}
              alt="Scan & Pay QR"
              className="w-[160px] h-[160px] object-contain rounded-lg"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="text-center font-sans">
            <p className="text-xs font-bold text-gray-200">
              UPI ID: <span className="font-mono text-[#D4AF37] select-all underline bg-slate-800 px-2.5 py-1 rounded tracking-wide font-black text-xs">{dynamicUpiId}</span>
            </p>
            {amount > 0 && (
              <p className="text-[10px] text-zinc-300 mt-1 font-mono">
                Amount Pre-filled: <span className="text-amber-300 font-extrabold">₹{amount}</span>
              </p>
            )}
            <p className="text-xs font-semibold text-gray-400 mt-1">
              Payee Name: <span className="text-gray-200 font-bold">{dynamicPayeeName}</span>
            </p>
            <p className="text-[11px] text-emerald-400 mt-2 font-semibold">
              ✓ Scan with any UPI App (GPay / PhonePe / Paytm / BHIM)
            </p>
          </div>

          <div className="flex gap-3 items-center justify-center p-1.5 bg-slate-800/80 border border-slate-700/80 rounded-xl w-full max-w-[260px]">
            <span className="text-[10px] font-bold text-gray-400 font-sans">BHIM</span>
            <span className="text-[10px] font-extrabold text-[#FF6B35] font-sans">Google Pay</span>
            <span className="text-[10px] font-extrabold text-[#5f259f] font-sans">PhonePe</span>
            <span className="text-[10px] font-black text-blue-400 font-sans">Paytm</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {paymentScheme === 'Monthly' ? (
          <div>
            <label className="block text-xs font-extrabold text-[#FF6B35] mb-1.5 font-sans">For Rent Month Period (किराया महीना) *</label>
            <input
              type="month"
              required
              value={month}
              onChange={e => setMonth(e.target.value)}
              className="w-full px-4 py-3 border border-[#FF6B35] rounded-xl focus:border-[#FF6B35] outline-none bg-white font-bold font-mono text-xs sm:text-sm"
            />
          </div>
        ) : null}
        <div className={paymentScheme === 'Monthly' ? '' : 'sm:col-span-2'}>
          <label className="block text-xs font-semibold text-gray-500 mb-1.5">Add Transaction Remarks (टिप्पणी)</label>
          <input
            type="text"
            placeholder="e.g. Paid part, Paytm TxNo"
            value={note}
            onChange={e => setNote(e.target.value)}
            className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:border-[#FF6B35] outline-none transition bg-white"
          />
        </div>
      </div>

      <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-2 text-xs font-bold">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 bg-gray-150 hover:bg-gray-200 text-gray-650 rounded-xl cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          className={`px-5 py-2.5 text-white rounded-xl shadow-md cursor-pointer transition ${
            paymentToEdit 
              ? 'bg-amber-600 hover:bg-amber-700 hover:shadow-amber-600/25' 
              : 'bg-gradient-to-r from-emerald-600 to-emerald-700 hover:shadow-emerald-600/25'
          } hover:shadow-lg`}
        >
          {paymentToEdit ? 'Save Correction (संशोधन सहेजें)' : 'Record Payment'}
        </button>
      </div>
    </form>
  );
}
