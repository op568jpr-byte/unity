import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { 
  Building2, Users, IndianRupee, MapPin, 
  Phone, Globe, Info, Compass, ShieldAlert, Sparkles, Check, FileText, Download, Printer, PenSquare
} from 'lucide-react';
import { downloadBase64File, printBase64File } from './utils/download';
import { 
  setupCollectionSync, 
  setupSettingsSync, 
  saveDocument, 
  deleteDocument,
  fetchCollectionDocuments,
  batchSaveDocuments,
  checkIsQuotaExceeded,
  tryReenableNetwork
} from './lib/firebase';

// Core types & fallback startup data
import { Student, Payment, Complaint, Visitor, HostelSettings, UserSession, RoomSharing, StudentStatus, PartnerWithdrawal, HostelExpense, ExpenseCategory, PaymentMode } from './types';
import { 
  INITIAL_STUDENTS, INITIAL_PAYMENTS, INITIAL_COMPLAINTS, 
  INITIAL_VISITORS, DEFAULT_SETTINGS, INITIAL_PARTNER_WITHDRAWALS, INITIAL_HOSTEL_EXPENSES
} from './mockData';

// Landing Website Components
import Header from './components/Header';
import NoticeBar from './components/NoticeBar';
import Hero from './components/Hero';
import About from './components/About';
import RoomsSection from './components/RoomsSection';
import Facilities from './components/Facilities';
import MessMenuSection from './components/MessMenuSection';
import Contact from './components/Contact';
import Footer from './components/Footer';

// Warden Portal Entry
import AdminLogin from './components/AdminLogin';

// Warden Panel Dashboard Layout & Sub-Views
import DashboardLayout from './components/DashboardLayout';
import DashboardHome from './components/DashboardHome';
import StudentManagement from './components/StudentManagement';
import PaymentManagement from './components/PaymentManagement';
import DuePayments from './components/DuePayments';
import RoomManagement from './components/RoomManagement';
import ComplaintManagement from './components/ComplaintManagement';
import VisitorManagement from './components/VisitorManagement';
import ReportsPanel from './components/ReportsPanel';
import SettingsPanel from './components/SettingsPanel';
import ElectricityManagement from './components/ElectricityManagement';
import PartnerManagement from './components/PartnerManagement';

// Generic widgets
import Modal from './components/Modal';
import ReceiptPrinter from './components/ReceiptPrinter';

// Sub-Modal Forms
import StudentForm from './components/StudentForm';
import PaymentForm from './components/PaymentForm';
import ComplaintForm from './components/ComplaintForm';
import VisitorForm from './components/VisitorForm';
import StudentSelfRegistration from './components/StudentSelfRegistration';
import StudentFeeDuesLookup from './components/StudentFeeDuesLookup';
import MessMenuManagement from './components/MessMenuManagement';
import DocumentViewer from './components/DocumentViewer';
import { calculateStudentDues } from './utils/feeBreakdown';

// --- SAFE STORAGE HELPERS ---
const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== 'undefined') {
        const localVal = localStorage.getItem(key);
        if (localVal !== null && localVal !== 'undefined') {
          return localVal;
        }
        if ((window as any).MEMORY_STORE && (window as any).MEMORY_STORE[key] !== undefined) {
          const val = (window as any).MEMORY_STORE[key];
          return typeof val === 'object' ? JSON.stringify(val) : String(val);
        }
      }
      return null;
    } catch (e) {
      console.warn(`localStorage.getItem failed for key ${key}:`, e);
      if (typeof window !== 'undefined') {
        const store = (window as any).MEMORY_STORE || {};
        return store[key] !== undefined ? (typeof store[key] === 'object' ? JSON.stringify(store[key]) : String(store[key])) : null;
      }
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      localStorage.setItem(key, value);
      if (typeof window !== 'undefined') {
        if (!(window as any).MEMORY_STORE) (window as any).MEMORY_STORE = {};
        (window as any).MEMORY_STORE[key] = value;
      }
    } catch (e) {
      console.warn(`localStorage.setItem failed for key ${key}:`, e);
      if (typeof window !== 'undefined') {
        if (!(window as any).MEMORY_STORE) (window as any).MEMORY_STORE = {};
        (window as any).MEMORY_STORE[key] = value;
      }
    }
  },
  removeItem: (key: string): void => {
    try {
      localStorage.removeItem(key);
      if (typeof window !== 'undefined' && (window as any).MEMORY_STORE) {
        delete (window as any).MEMORY_STORE[key];
      }
    } catch (e) {
      console.warn(`localStorage.removeItem failed for key ${key}:`, e);
      if (typeof window !== 'undefined' && (window as any).MEMORY_STORE) {
        delete (window as any).MEMORY_STORE[key];
      }
    }
  }
};

export default function App() {
  // --- DATABASE LOCAL STATE ENGINE ---
  const [deletedStudentIds, setDeletedStudentIds] = useState<Set<string>>(() => {
    try {
      const cachedDeleted = safeStorage.getItem('ubh_deleted_student_ids');
      if (cachedDeleted) {
        const arr = JSON.parse(cachedDeleted);
        if (Array.isArray(arr)) return new Set(arr.map(String));
      }
    } catch (e) {}
    return new Set<string>();
  });

  const isStudentDeleted = (id: string | number, mobile?: string, activeSet?: Set<string>): boolean => {
    const sId = String(id);
    const delSet = activeSet || deletedStudentIds;
    if (delSet.has(sId)) return true;
    try {
      const cached = safeStorage.getItem('ubh_deleted_student_ids');
      if (cached) {
        const arr: string[] = JSON.parse(cached);
        if (arr.includes(sId)) return true;
        if (mobile) {
          const clean = String(mobile).replace(/\D/g, '');
          if (clean.length >= 10 && arr.some(item => item === `mob:${clean}`)) return true;
        }
      }
    } catch (e) {}
    return false;
  };

  const [students, setStudents] = useState<Student[]>(() => {
    try {
      const cachedDeleted = safeStorage.getItem('ubh_deleted_student_ids');
      const delList: string[] = cachedDeleted ? JSON.parse(cachedDeleted) : [];
      const delSet = new Set(delList.map(String));
      const cached = safeStorage.getItem('ubh_students');
      const list: Student[] = cached ? JSON.parse(cached) : INITIAL_STUDENTS;
      return list.filter(s => {
        const sId = String(s.id);
        const sMob = s.mobile ? String(s.mobile).replace(/\D/g, '') : '';
        return !delSet.has(sId) && !(sMob.length >= 10 && delSet.has(`mob:${sMob}`));
      });
    } catch (e) {
      return INITIAL_STUDENTS;
    }
  });
  const [payments, setPayments] = useState<Payment[]>(() => {
    try {
      const cached = safeStorage.getItem('ubh_payments');
      return cached ? JSON.parse(cached) : INITIAL_PAYMENTS;
    } catch (e) {
      return INITIAL_PAYMENTS;
    }
  });
  const [complaints, setComplaints] = useState<Complaint[]>(() => {
    try {
      const cached = safeStorage.getItem('ubh_complaints');
      return cached ? JSON.parse(cached) : INITIAL_COMPLAINTS;
    } catch (e) {
      return INITIAL_COMPLAINTS;
    }
  });
  const [visitors, setVisitors] = useState<Visitor[]>(() => {
    try {
      const cached = safeStorage.getItem('ubh_visitors');
      return cached ? JSON.parse(cached) : INITIAL_VISITORS;
    } catch (e) {
      return INITIAL_VISITORS;
    }
  });
  const [partnerWithdrawals, setPartnerWithdrawals] = useState<PartnerWithdrawal[]>(() => {
    try {
      const cached = safeStorage.getItem('ubh_partner_withdrawals');
      return cached ? JSON.parse(cached) : INITIAL_PARTNER_WITHDRAWALS;
    } catch (e) {
      return INITIAL_PARTNER_WITHDRAWALS;
    }
  });
  const [expenses, setExpenses] = useState<HostelExpense[]>(() => {
    try {
      const cached = safeStorage.getItem('ubh_hostel_expenses');
      return cached ? JSON.parse(cached) : INITIAL_HOSTEL_EXPENSES;
    } catch (e) {
      return INITIAL_HOSTEL_EXPENSES;
    }
  });
  const [settings, setSettings] = useState<HostelSettings>(() => {
    try {
      const cached = safeStorage.getItem('ubh_settings');
      return cached ? JSON.parse(cached) : DEFAULT_SETTINGS;
    } catch (e) {
      return DEFAULT_SETTINGS;
    }
  });
  const [session, setSession] = useState<UserSession | null>(null);
  const [isFirebaseConnected, setIsFirebaseConnected] = useState(false);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(() => checkIsQuotaExceeded());
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');

  // --- NAVIGATION STATE ROUTER ---
  // curView: 'website' | 'login' | 'dashboard' | 'student-registration' | 'student-dues-lookup'
  const [curView, setCurView] = useState<'website' | 'login' | 'dashboard' | 'student-registration' | 'student-dues-lookup'>('website');
  const [curTab, setCurTab] = useState<string>('dashboard');

  // --- SUB-MODAL WINDOW CONTROLLERS ---
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isComplaintModalOpen, setIsComplaintModalOpen] = useState(false);
  const [isVisitorModalOpen, setIsVisitorModalOpen] = useState(false);

  // --- DETAILS PROFILE POPUP & RECEIPT PRINTER ---
  const [selectedPrintPayment, setSelectedPrintPayment] = useState<Payment | null>(null);
  const [selectedViewStudent, setSelectedViewStudent] = useState<Student | null>(null);
  const [studentToEdit, setStudentToEdit] = useState<Student | null>(null);
  const [docViewerOpen, setDocViewerOpen] = useState(false);
  const [docViewerData, setDocViewerData] = useState('');
  const [docViewerTitle, setDocViewerTitle] = useState('');
  const [paymentToEdit, setPaymentToEdit] = useState<Payment | null>(null);

  // --- TOAST NOTIFICATIONS MANAGER ---
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastError, setToastError] = useState(false);

  // --- PERIODIC & ON-DEMAND SERVER SUBMISSIONS SYNC (DUAL STORAGE) ---
  const syncServerSubmissions = async () => {
    try {
      const res = await fetch('/api/submissions');
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && Array.isArray(json.submissions) && json.submissions.length > 0) {
        // Read the latest deleted student IDs
        const cachedDel = safeStorage.getItem('ubh_deleted_student_ids');
        const delSet = new Set<string>(cachedDel ? JSON.parse(cachedDel).map(String) : Array.from(deletedStudentIds));

        // Proactively purge any server submissions that have been marked deleted!
        for (const sub of json.submissions) {
          const subId = String(sub.id);
          const subMob = sub.mobile ? String(sub.mobile).replace(/\D/g, '') : '';
          const isMarked = delSet.has(subId) || (subMob.length >= 10 && delSet.has(`mob:${subMob}`));
          if (isMarked) {
            fetch(`/api/submissions/${sub.id}?mobile=${encodeURIComponent(sub.mobile || '')}`, { method: 'DELETE' }).catch(() => {});
            deleteDocument('students', sub.id).catch(() => {});
          }
        }

        const validSubmissions = json.submissions.filter(sub => {
          const subId = String(sub.id);
          const subMob = sub.mobile ? String(sub.mobile).replace(/\D/g, '') : '';
          return !delSet.has(subId) && !(subMob.length >= 10 && delSet.has(`mob:${subMob}`));
        });

        if (validSubmissions.length === 0) return;

        setStudents(prev => {
          let hasNew = false;
          const merged = [...prev];
          for (const sub of validSubmissions) {
            const subId = String(sub.id);
            const subMob = sub.mobile ? String(sub.mobile).replace(/\D/g, '') : '';
            if (delSet.has(subId) || (subMob.length >= 10 && delSet.has(`mob:${subMob}`))) {
              continue;
            }
            const existsIndex = merged.findIndex(s => s.id === sub.id || (s.mobile && s.mobile === sub.mobile && s.name === sub.name));
            if (existsIndex === -1) {
              merged.unshift(sub);
              hasNew = true;
              // Proactively write to Firestore so it never relies solely on container disk
              saveDocument('students', sub.id, sub).catch(console.warn);
            }
          }
          if (hasNew) {
            safeStorage.setItem('ubh_students', JSON.stringify(merged));
            showToast(`Received online admission records! 📋⚡`);
          }
          return merged;
        });
      }
    } catch (e) {
      console.warn('Server sync check notice:', e);
    }
  };

  // Whenever deleted IDs change, purge any lingering deleted student from memory and local storage
  useEffect(() => {
    if (deletedStudentIds.size > 0) {
      setStudents(prev => {
        const filtered = prev.filter(s => {
          const sId = String(s.id);
          const sMob = s.mobile ? String(s.mobile).replace(/\D/g, '') : '';
          return !deletedStudentIds.has(sId) && !(sMob.length >= 10 && deletedStudentIds.has(`mob:${sMob}`));
        });
        if (filtered.length !== prev.length) {
          safeStorage.setItem('ubh_students', JSON.stringify(filtered));
          return filtered;
        }
        return prev;
      });
    }
  }, [deletedStudentIds]);

  // --- DATABASE INITIALIZATION ON MOUNT ---
  useEffect(() => {
    if (checkIsQuotaExceeded()) {
      setIsQuotaExceeded(true);
    }

    // Sync any submissions stored on server filesystem
    syncServerSubmissions();
    const serverSyncTimer = setInterval(syncServerSubmissions, 12000);

    // Set up real-time sync for permanently deleted student IDs
    const unsubDeletedStudentIds = setupCollectionSync<{ id: string | number; studentId?: number; mobile?: string }>(
      'deletedStudentIds',
      (data) => {
        if (data && data.length > 0) {
          setDeletedStudentIds(prev => {
            const next = new Set(prev);
            data.forEach(item => {
              if (item.id) next.add(String(item.id));
              if (item.studentId) next.add(String(item.studentId));
              if (item.mobile) {
                const clean = String(item.mobile).replace(/\D/g, '');
                if (clean.length >= 10) next.add(`mob:${clean}`);
              }
            });
            safeStorage.setItem('ubh_deleted_student_ids', JSON.stringify(Array.from(next)));
            return next;
          });
        }
      },
      []
    );

    // Also sync past records from deletedStudentsHistory collection
    const unsubDeletedHistory = setupCollectionSync<{ studentId?: number; mobile?: string }>(
      'deletedStudentsHistory',
      (data) => {
        if (data && data.length > 0) {
          setDeletedStudentIds(prev => {
            const next = new Set(prev);
            data.forEach(item => {
              if (item.studentId) next.add(String(item.studentId));
              if (item.mobile) {
                const clean = String(item.mobile).replace(/\D/g, '');
                if (clean.length >= 10) next.add(`mob:${clean}`);
              }
            });
            safeStorage.setItem('ubh_deleted_student_ids', JSON.stringify(Array.from(next)));
            return next;
          });
        }
      },
      []
    );

    // Set up real-time sync for students
    const unsubStudents = setupCollectionSync<Student>(
      'students',
      (data) => {
        const cachedDel = safeStorage.getItem('ubh_deleted_student_ids');
        const delSet = new Set<string>(cachedDel ? JSON.parse(cachedDel).map(String) : Array.from(deletedStudentIds));

        // Filter out any student that has been deleted
        const activeData = (data || []).filter(d => {
          const dId = String(d.id);
          const dMob = d.mobile ? String(d.mobile).replace(/\D/g, '') : '';
          return !delSet.has(dId) && !(dMob.length >= 10 && delSet.has(`mob:${dMob}`));
        });

        if (activeData.length > 0) {
          const cached = safeStorage.getItem('ubh_students');
          let combined = activeData;
          if (cached) {
            try {
              const parsed: Student[] = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                const activeParsed = parsed.filter(p => {
                  const pId = String(p.id);
                  const pMob = p.mobile ? String(p.mobile).replace(/\D/g, '') : '';
                  return !delSet.has(pId) && !(pMob.length >= 10 && delSet.has(`mob:${pMob}`));
                });

                // Smart merge: Never overwrite a local room allotment with cloud "Unassigned"
                combined = activeData.map(d => {
                  const local = activeParsed.find(p => p.id === d.id);
                  if (!local) return d;

                  const localHasRoom = local.room && local.room !== 'Unassigned' && local.room !== 'Pending';
                  const cloudHasNoRoom = !d.room || d.room === 'Unassigned' || d.room === 'Pending';

                  if (localHasRoom && cloudHasNoRoom) {
                    // Proactively push the room allotment to cloud to keep Firestore in sync
                    const preserved = {
                      ...d,
                      room: local.room,
                      floor: local.floor || d.floor || '',
                      bedNumber: local.bedNumber || d.bedNumber || 'A',
                      updatedAt: Date.now()
                    };
                    saveDocument('students', local.id, preserved).catch(console.error);
                    return preserved;
                  }

                  // If local has newer timestamp, keep local
                  if ((local as any).updatedAt && (d as any).updatedAt && (local as any).updatedAt > (d as any).updatedAt) {
                    return local;
                  }

                  return d;
                });
              }
            } catch (e) {}
          }
          setStudents(combined);
          safeStorage.setItem('ubh_students', JSON.stringify(combined));
        } else {
          const cached = safeStorage.getItem('ubh_students');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                const activeParsed = parsed.filter(p => !delSet.has(String(p.id)));
                setStudents(activeParsed);
                setIsFirebaseConnected(true);
                return;
              }
            } catch (e) {}
          }
          setStudents(activeData);
        }
        setIsFirebaseConnected(true);
      },
      INITIAL_STUDENTS
    );

    // Set up real-time sync for payments
    const unsubPayments = setupCollectionSync<Payment>(
      'payments',
      (data) => {
        if (data && data.length > 0) {
          setPayments(data);
          safeStorage.setItem('ubh_payments', JSON.stringify(data));
        } else {
          const cached = safeStorage.getItem('ubh_payments');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setPayments(parsed);
                return;
              }
            } catch (e) {}
          }
          setPayments(data);
        }
      },
      INITIAL_PAYMENTS
    );

    // Set up real-time sync for complaints
    const unsubComplaints = setupCollectionSync<Complaint>(
      'complaints',
      (data) => {
        if (data && data.length > 0) {
          setComplaints(data);
          safeStorage.setItem('ubh_complaints', JSON.stringify(data));
        } else {
          const cached = safeStorage.getItem('ubh_complaints');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setComplaints(parsed);
                return;
              }
            } catch (e) {}
          }
          setComplaints(data);
        }
      },
      INITIAL_COMPLAINTS
    );

    // Set up real-time sync for visitors
    const unsubVisitors = setupCollectionSync<Visitor>(
      'visitors',
      (data) => {
        if (data && data.length > 0) {
          setVisitors(data);
          safeStorage.setItem('ubh_visitors', JSON.stringify(data));
        } else {
          const cached = safeStorage.getItem('ubh_visitors');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setVisitors(parsed);
                return;
              }
            } catch (e) {}
          }
          setVisitors(data);
        }
      },
      INITIAL_VISITORS
    );

    // Set up real-time sync for partner withdrawals
    const unsubWithdrawals = setupCollectionSync<PartnerWithdrawal>(
      'partnerWithdrawals',
      (data) => {
        if (data && data.length > 0) {
          setPartnerWithdrawals(data);
          safeStorage.setItem('ubh_partner_withdrawals', JSON.stringify(data));
        } else {
          const cached = safeStorage.getItem('ubh_partner_withdrawals');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setPartnerWithdrawals(parsed);
                return;
              }
            } catch (e) {}
          }
          setPartnerWithdrawals(data);
        }
      },
      INITIAL_PARTNER_WITHDRAWALS
    );

    // Set up real-time sync for expenses
    const unsubExpenses = setupCollectionSync<HostelExpense>(
      'expenses',
      (data) => {
        if (data && data.length > 0) {
          setExpenses(data);
          safeStorage.setItem('ubh_hostel_expenses', JSON.stringify(data));
        } else {
          const cached = safeStorage.getItem('ubh_hostel_expenses');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setExpenses(parsed);
                return;
              }
            } catch (e) {}
          }
          setExpenses(data);
        }
      },
      INITIAL_HOSTEL_EXPENSES
    );

    // Set up real-time sync for settings
    const unsubSettings = setupSettingsSync(
      (data) => {
        const cachedSettingsStr = safeStorage.getItem('ubh_settings');
        let cachedObj: Partial<HostelSettings> = {};
        if (cachedSettingsStr) {
          try { cachedObj = JSON.parse(cachedSettingsStr); } catch (e) {}
        }

        const masterU = safeStorage.getItem('ubh_creds_master_u');
        const masterP = safeStorage.getItem('ubh_creds_master_p');
        const staffU = safeStorage.getItem('ubh_creds_staff_u');
        const staffP = safeStorage.getItem('ubh_creds_staff_p');
        const recKey = safeStorage.getItem('ubh_creds_recovery_key');

        const effectiveTotalBeds = (typeof data?.totalBeds === 'number' && data.totalBeds > 0)
          ? data.totalBeds
          : ((typeof cachedObj.totalBeds === 'number' && cachedObj.totalBeds > 0) ? cachedObj.totalBeds : 93);

        const merged: HostelSettings = {
          ...DEFAULT_SETTINGS,
          ...cachedObj,
          ...data,
          totalBeds: effectiveTotalBeds,
          masterUsername: data?.masterUsername || cachedObj.masterUsername || masterU || 'admin',
          masterPassword: data?.masterPassword || cachedObj.masterPassword || masterP || 'admin2024',
          staffUsername: data?.staffUsername || cachedObj.staffUsername || staffU || 'staff',
          staffPassword: data?.staffPassword || cachedObj.staffPassword || staffP || 'staff123',
          recoveryKey: data?.recoveryKey || cachedObj.recoveryKey || recKey || 'A040619932024Z',
        };

        setSettings(merged);
        safeStorage.setItem('ubh_settings', JSON.stringify(merged));
        if (merged.masterUsername) safeStorage.setItem('ubh_creds_master_u', merged.masterUsername);
        if (merged.masterPassword) safeStorage.setItem('ubh_creds_master_p', merged.masterPassword);
        if (merged.staffUsername) safeStorage.setItem('ubh_creds_staff_u', merged.staffUsername);
        if (merged.staffPassword) safeStorage.setItem('ubh_creds_staff_p', merged.staffPassword);
        if (merged.recoveryKey) safeStorage.setItem('ubh_creds_recovery_key', merged.recoveryKey);
      },
      DEFAULT_SETTINGS
    );

    // Synchronize central credentials from server (only fallback if not already loaded from cloud)
    fetch('/api/credentials')
      .then(r => r.json())
      .then(res => {
        if (res && res.success && res.credentials) {
          const c = res.credentials;
          setSettings(prev => ({
            ...prev,
            masterUsername: prev.masterUsername || c.masterUsername || 'admin',
            masterPassword: prev.masterPassword || c.masterPassword || 'admin2024',
            staffUsername: prev.staffUsername || c.staffUsername || 'staff',
            staffPassword: prev.staffPassword || c.staffPassword || 'staff123',
            recoveryKey: prev.recoveryKey || c.recoveryKey || 'A040619932024Z'
          }));
        }
      })
      .catch(() => {});

    // Sessions
    try {
      const cachedSession = safeStorage.getItem('ubh_session');
      if (cachedSession) {
        const parsedS = JSON.parse(cachedSession);
        const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 1024;
        let isExpired = false;
        
        if (!isMobile && parsedS.lastActivity) {
          const INACTIVITY_TIMEOUT = 15 * 60 * 1000; // 15 minutes
          if (Date.now() - parsedS.lastActivity > INACTIVITY_TIMEOUT) {
            isExpired = true;
          }
        }

        if (isExpired) {
          safeStorage.removeItem('ubh_session');
        } else {
          if (!isMobile && !parsedS.lastActivity) {
            parsedS.lastActivity = Date.now();
            safeStorage.setItem('ubh_session', JSON.stringify(parsedS));
          }
          setSession(parsedS);
          setCurView('dashboard');
        }
      }
    } catch (e) {
      console.error('Error loading cached session:', e);
    }

    // Check for self registration form or dues lookup requests from URL
    const checkUrlRoute = () => {
      const uParams = new URLSearchParams(window.location.search);
      const mode = (uParams.get('mode') || uParams.get('action') || uParams.get('view') || '').toLowerCase();
      const hash = (window.location.hash || '').toLowerCase();
      const path = (window.location.pathname || '').toLowerCase();

      if (
        mode === 'student-form' ||
        mode === 'student_form' ||
        mode === 'studentform' ||
        mode === 'register' ||
        mode === 'admission' ||
        hash === '#student-form' ||
        hash === '#student_form' ||
        hash === '#register' ||
        hash === '#admission' ||
        path.endsWith('/student-form') ||
        path.endsWith('/register')
      ) {
        setCurView('student-registration');
      } else if (
        mode === 'check-dues' ||
        mode === 'check_dues' ||
        mode === 'dues' ||
        hash === '#check-dues' ||
        hash === '#dues'
      ) {
        setCurView('student-dues-lookup');
      }
    };

    checkUrlRoute();
    window.addEventListener('popstate', checkUrlRoute);
    window.addEventListener('hashchange', checkUrlRoute);

    const handleQuotaExceeded = () => {
      setIsQuotaExceeded(true);
    };
    window.addEventListener('firestore-quota-exceeded', handleQuotaExceeded);

    return () => {
      if (typeof unsubDeletedStudentIds === 'function') unsubDeletedStudentIds();
      if (typeof unsubDeletedHistory === 'function') unsubDeletedHistory();
      unsubStudents();
      unsubPayments();
      unsubComplaints();
      unsubVisitors();
      unsubWithdrawals();
      unsubExpenses();
      unsubSettings();
      clearInterval(serverSyncTimer);
      window.removeEventListener('popstate', checkUrlRoute);
      window.removeEventListener('hashchange', checkUrlRoute);
      window.removeEventListener('firestore-quota-exceeded', handleQuotaExceeded);
    };
  }, []);

  // Session inactivity check for desktop
  useEffect(() => {
    if (!session) return;

    // Check if mobile or desktop
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 1024;
    if (isMobile) return; // Do not expire on mobile

    const INACTIVITY_TIMEOUT = 15 * 60 * 1000; // 15 minutes of inactivity
    let timeoutId: any;

    const resetTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        handleSessionLogout();
        showToast('Session expired due to inactivity! Please login again. 🔐', true);
      }, INACTIVITY_TIMEOUT);

      // Also update stored session with last activity time to preserve across page refreshes
      try {
        const cached = safeStorage.getItem('ubh_session');
        if (cached) {
          const parsed = JSON.parse(cached);
          parsed.lastActivity = Date.now();
          safeStorage.setItem('ubh_session', JSON.stringify(parsed));
        }
      } catch (e) {
        console.error(e);
      }
    };

    // Track user interaction events
    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];
    events.forEach(event => {
      window.addEventListener(event, resetTimer, { passive: true });
    });

    // Run once at start to set the initial timeout
    resetTimer();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      events.forEach(event => {
        window.removeEventListener(event, resetTimer);
      });
    };
  }, [session]);

  // --- ALERT SENDER UTILITY ---
  const showToast = (msg: string, isError = false) => {
    setToastMessage(msg);
    setToastError(isError);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // --- CLOUD SYNC & RECONCILIATION ENGINE ---
  const handleForceSyncCloud = async () => {
    setIsSyncingCloud(true);
    // 1. First sync any submissions received directly by hostel server
    await syncServerSubmissions();

    try {
      if (isQuotaExceeded || checkIsQuotaExceeded()) {
        const networkReconnected = await tryReenableNetwork();
        if (!networkReconnected) {
          setIsQuotaExceeded(true);
          showToast('Firebase free daily quota is currently reached. Your data is safely saved on this device and fully available offline. 🛡️');
          setIsSyncingCloud(false);
          return;
        }
      }

      showToast('Connecting to Firebase Cloud and syncing all records... ⏳');
      const [fStudents, fPayments, fComplaints, fVisitors, fWithdrawals, fExpenses] = await Promise.all([
        fetchCollectionDocuments<Student>('students'),
        fetchCollectionDocuments<Payment>('payments'),
        fetchCollectionDocuments<Complaint>('complaints'),
        fetchCollectionDocuments<Visitor>('visitors'),
        fetchCollectionDocuments<PartnerWithdrawal>('partnerWithdrawals'),
        fetchCollectionDocuments<HostelExpense>('expenses'),
      ]);

      // 1. Reconcile students (strictly excluding any deleted student)
      const cachedDel = safeStorage.getItem('ubh_deleted_student_ids');
      const delSet = new Set<string>(cachedDel ? JSON.parse(cachedDel).map(String) : Array.from(deletedStudentIds));

      const activeFirestoreStudents = fStudents.filter(s => {
        const sId = String(s.id);
        const sMob = s.mobile ? String(s.mobile).replace(/\D/g, '') : '';
        return !delSet.has(sId) && !(sMob.length >= 10 && delSet.has(`mob:${sMob}`));
      });

      let finalStudents = activeFirestoreStudents;
      if (activeFirestoreStudents.length > 0) {
        // Active Firestore documents are the primary source of truth
        finalStudents = activeFirestoreStudents;
      } else if (students.length > 0) {
        const activeLocal = students.filter(s => {
          const sId = String(s.id);
          const sMob = s.mobile ? String(s.mobile).replace(/\D/g, '') : '';
          return !delSet.has(sId) && !(sMob.length >= 10 && delSet.has(`mob:${sMob}`));
        });
        if (activeLocal.length > 0) {
          await batchSaveDocuments('students', activeLocal);
          finalStudents = activeLocal;
        }
      }
      setStudents(finalStudents);
      safeStorage.setItem('ubh_students', JSON.stringify(finalStudents));

      // 2. Reconcile payments
      let finalPayments = fPayments;
      if (fPayments.length > 0) {
        const localOnlyPay = payments.filter(p => !fPayments.some(fp => fp.id === p.id));
        if (localOnlyPay.length > 0) {
          await batchSaveDocuments('payments', localOnlyPay);
          finalPayments = [...fPayments, ...localOnlyPay];
        }
      } else if (payments.length > 0) {
        await batchSaveDocuments('payments', payments);
        finalPayments = payments;
      }
      setPayments(finalPayments);
      safeStorage.setItem('ubh_payments', JSON.stringify(finalPayments));

      // 3. Reconcile complaints
      if (fComplaints.length > 0) {
        setComplaints(fComplaints);
        safeStorage.setItem('ubh_complaints', JSON.stringify(fComplaints));
      } else if (complaints.length > 0) {
        await batchSaveDocuments('complaints', complaints);
      }

      // 4. Reconcile visitors
      if (fVisitors.length > 0) {
        setVisitors(fVisitors);
        safeStorage.setItem('ubh_visitors', JSON.stringify(fVisitors));
      } else if (visitors.length > 0) {
        await batchSaveDocuments('visitors', visitors);
      }

      // 5. Reconcile withdrawals
      if (fWithdrawals.length > 0) {
        setPartnerWithdrawals(fWithdrawals);
        safeStorage.setItem('ubh_partner_withdrawals', JSON.stringify(fWithdrawals));
      } else if (partnerWithdrawals.length > 0) {
        await batchSaveDocuments('partnerWithdrawals', partnerWithdrawals);
      }

      // 6. Reconcile expenses
      if (fExpenses.length > 0) {
        setExpenses(fExpenses);
        safeStorage.setItem('ubh_hostel_expenses', JSON.stringify(fExpenses));
      } else if (expenses.length > 0) {
        await batchSaveDocuments('expenses', expenses);
      }

      setIsFirebaseConnected(true);
      setIsQuotaExceeded(false);
      const nowStr = new Date().toLocaleTimeString('en-IN');
      setLastSyncTime(nowStr);
      showToast(`Cloud Sync Complete! (${finalStudents.length} Students & ${finalPayments.length} Payments live) 🔄☁️`);
    } catch (err: any) {
      if (isQuotaExceeded || checkIsQuotaExceeded()) {
        showToast('Firestore daily quota limit reached. Data is securely preserved locally. 🛡️');
      } else {
        console.warn('Notice during cloud sync:', err?.message || err);
        showToast(`Sync notification: ${err?.message || 'Using local database'}`, true);
      }
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handlePushAllLocalToCloud = async () => {
    setIsSyncingCloud(true);
    try {
      if (isQuotaExceeded || checkIsQuotaExceeded()) {
        showToast('Firestore daily quota limit reached. Your records are safely maintained locally on this device. 🛡️');
        setIsSyncingCloud(false);
        return;
      }
      showToast('Uploading all local data to Firebase Cloud... ⏳');
      await Promise.all([
        batchSaveDocuments('students', students),
        batchSaveDocuments('payments', payments),
        batchSaveDocuments('complaints', complaints),
        batchSaveDocuments('visitors', visitors),
        batchSaveDocuments('partnerWithdrawals', partnerWithdrawals),
        batchSaveDocuments('expenses', expenses),
        saveDocument('settings', 'hostel_settings', settings)
      ]);
      const nowStr = new Date().toLocaleTimeString('en-IN');
      setLastSyncTime(nowStr);
      showToast('All local data uploaded to Firebase Cloud! Desktop & Mobile now share identical data. 🎉☁️');
    } catch (err: any) {
      if (isQuotaExceeded || checkIsQuotaExceeded()) {
        showToast('Firestore daily quota limit reached. Local cache remains active. 🛡️');
      } else {
        console.warn('Notice uploading local data to cloud:', err?.message || err);
        showToast(`Upload status: ${err?.message || 'Saved locally'}`, true);
      }
    } finally {
      setIsSyncingCloud(false);
    }
  };

  // --- DATABASE PERSIST SHIELD ---
  const handleStudentsUpdate = async (updated: Student[]) => {
    setStudents(updated);
    safeStorage.setItem('ubh_students', JSON.stringify(updated));
    try {
      // ONLY save new or updated students. NEVER automatically delete missing students here!
      // This prevents accidental deletion of students caused by race conditions or partial lists.
      const addedOrUpdated = updated.filter(u => {
        const existing = students.find(s => s.id === u.id);
        return !existing || JSON.stringify(existing) !== JSON.stringify(u);
      });

      for (const s of addedOrUpdated) {
        await saveDocument('students', s.id, { ...s, updatedAt: s.updatedAt || Date.now() });
      }
    } catch (e) {
      console.error('Error syncing students with Firebase:', e);
    }
  };

  const handlePaymentsUpdate = async (updated: Payment[]) => {
    setPayments(updated);
    safeStorage.setItem('ubh_payments', JSON.stringify(updated));
    try {
      const deleted = payments.filter(p => !updated.some(u => u.id === p.id));
      const addedOrUpdated = updated.filter(u => {
        const existing = payments.find(p => p.id === u.id);
        return !existing || JSON.stringify(existing) !== JSON.stringify(u);
      });

      for (const p of deleted) {
        await deleteDocument('payments', p.id);
      }
      for (const p of addedOrUpdated) {
        await saveDocument('payments', p.id, p);
      }
    } catch (e) {
      console.error('Error syncing payments with Firebase:', e);
    }
  };

  const handleComplaintsUpdate = async (updated: Complaint[]) => {
    setComplaints(updated);
    safeStorage.setItem('ubh_complaints', JSON.stringify(updated));
    try {
      const deleted = complaints.filter(c => !updated.some(u => u.id === c.id));
      const addedOrUpdated = updated.filter(u => {
        const existing = complaints.find(c => c.id === u.id);
        return !existing || JSON.stringify(existing) !== JSON.stringify(u);
      });

      for (const c of deleted) {
        await deleteDocument('complaints', c.id);
      }
      for (const c of addedOrUpdated) {
        await saveDocument('complaints', c.id, c);
      }
    } catch (e) {
      console.error('Error syncing complaints with Firebase:', e);
    }
  };

  const handleVisitorsUpdate = async (updated: Visitor[]) => {
    setVisitors(updated);
    safeStorage.setItem('ubh_visitors', JSON.stringify(updated));
    try {
      const deleted = visitors.filter(v => !updated.some(u => u.id === v.id));
      const addedOrUpdated = updated.filter(u => {
        const existing = visitors.find(v => v.id === u.id);
        return !existing || JSON.stringify(existing) !== JSON.stringify(u);
      });

      for (const v of deleted) {
        await deleteDocument('visitors', v.id);
      }
      for (const v of addedOrUpdated) {
        await saveDocument('visitors', v.id, v);
      }
    } catch (e) {
      console.error('Error syncing visitors with Firebase:', e);
    }
  };

  const handlePartnerWithdrawalsUpdate = async (updated: PartnerWithdrawal[]) => {
    setPartnerWithdrawals(updated);
    safeStorage.setItem('ubh_partner_withdrawals', JSON.stringify(updated));
    try {
      const deleted = partnerWithdrawals.filter(w => !updated.some(u => u.id === w.id));
      const addedOrUpdated = updated.filter(u => {
        const existing = partnerWithdrawals.find(w => w.id === u.id);
        return !existing || JSON.stringify(existing) !== JSON.stringify(u);
      });

      for (const w of deleted) {
        await deleteDocument('partnerWithdrawals', w.id);
      }
      for (const w of addedOrUpdated) {
        await saveDocument('partnerWithdrawals', w.id, w);
      }
    } catch (e) {
      console.error('Error syncing partner withdrawals with Firebase:', e);
    }
  };

  const handleAddPartnerWithdrawal = (partner: 'Shiv' | 'Sunny', amount: number, date: string, purpose: string) => {
    const newW: PartnerWithdrawal = {
      id: Date.now(),
      partner,
      amount,
      date,
      purpose,
      recordedBy: session?.name || 'Master Admin'
    };
    handlePartnerWithdrawalsUpdate([...partnerWithdrawals, newW]);
  };

  const handleDeletePartnerWithdrawal = (id: number) => {
    const updated = partnerWithdrawals.filter(w => w.id !== id);
    handlePartnerWithdrawalsUpdate(updated);
  };

  const handleEditPartnerWithdrawal = (id: number, updatedFields: { partner: 'Shiv' | 'Sunny'; amount: number; date: string; purpose: string }) => {
    const updated = partnerWithdrawals.map(w => {
      if (w.id === id) {
        const historyEntry = {
          date: w.date,
          amount: w.amount,
          purpose: w.purpose,
          editedAt: new Date().toLocaleString('en-IN')
        };
        const currentHistory = w.history || [];
        return {
          ...w,
          ...updatedFields,
          isEdited: true,
          history: [...currentHistory, historyEntry]
        };
      }
      return w;
    });
    handlePartnerWithdrawalsUpdate(updated);
  };

  const handleExpensesUpdate = async (updated: HostelExpense[]) => {
    setExpenses(updated);
    safeStorage.setItem('ubh_hostel_expenses', JSON.stringify(updated));
    try {
      const deleted = expenses.filter(ex => !updated.some(u => u.id === ex.id));
      const addedOrUpdated = updated.filter(u => {
        const existing = expenses.find(ex => ex.id === u.id);
        return !existing || JSON.stringify(existing) !== JSON.stringify(u);
      });

      for (const ex of deleted) {
        await deleteDocument('expenses', ex.id);
      }
      for (const ex of addedOrUpdated) {
        await saveDocument('expenses', ex.id, ex);
      }
    } catch (e) {
      console.error('Error syncing expenses with Firebase:', e);
    }
  };

  const handleAddExpense = (category: ExpenseCategory, amount: number, date: string, purpose: string, mode: PaymentMode = 'Cash') => {
    const newE: HostelExpense = {
      id: Date.now(),
      category,
      amount,
      date,
      purpose,
      mode,
      recordedBy: session?.name || 'Master Admin'
    };
    handleExpensesUpdate([...expenses, newE]);
  };

  const handleDeleteExpense = (id: number) => {
    const updated = expenses.filter(e => e.id !== id);
    handleExpensesUpdate(updated);
  };

  const handleEditExpense = (id: number, updatedFields: { category: ExpenseCategory; amount: number; date: string; purpose: string; mode?: PaymentMode }) => {
    const updated = expenses.map(e => {
      if (e.id === id) {
        const historyEntry = {
          date: e.date,
          amount: e.amount,
          purpose: e.purpose,
          mode: e.mode || 'Cash',
          editedAt: new Date().toLocaleString('en-IN')
        };
        const currentHistory = e.history || [];
        return {
          ...e,
          ...updatedFields,
          isEdited: true,
          history: [...currentHistory, historyEntry]
        };
      }
      return e;
    });
    handleExpensesUpdate(updated);
  };

  // --- UTILITY TO SCROLL SMOOTHLY ---
  const handleScrollTo = (id: string) => {
    setCurView('website');
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  };

  const handleSessionLogin = (sessionData: UserSession) => {
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 1024;
    const dataToSave = {
      ...sessionData,
      lastActivity: !isMobile ? Date.now() : undefined
    };
    setSession(dataToSave);
    safeStorage.setItem('ubh_session', JSON.stringify(dataToSave));
    setCurView('dashboard');
    setCurTab('dashboard');
  };

  const handleSessionLogout = () => {
    setSession(null);
    safeStorage.removeItem('ubh_session');
    setCurView('website');
  };

  // --- CRUD BUSINESS HANDLERS ---

  // Registering fresh students or editing existing ones
  const handleAddStudent = async (fields: Omit<Student, 'id' | 'paid' | 'due' | 'joinDate'> & { id?: number; paid?: number; due?: number; joinDate?: string }) => {
    const existing = fields.id ? students.find(s => s.id === fields.id) : undefined;
    if (fields.id && existing) {
      // Edit mode!
      const finalPayable = fields.finalPayableAmount !== undefined ? fields.finalPayableAmount : fields.fee;
      const updatedStudent: Student = {
        ...existing,
        ...fields,
        due: Math.max(0, finalPayable - (existing.paid || fields.paid || 0))
      } as Student;

      const updated = students.map(s => s.id === fields.id ? updatedStudent : s);
      setStudents(updated);
      safeStorage.setItem('ubh_students', JSON.stringify(updated));
      setIsStudentModalOpen(false);
      setStudentToEdit(null);
      showToast(`Updated student profile for "${fields.name}" successfully! ✏️`);
      try {
        await saveDocument('students', updatedStudent.id, updatedStudent);
      } catch (e: any) {
        console.error('Error saving updated student to Firebase:', e);
        showToast(`Saved locally! (Firebase sync pending: ${e?.message || 'network'}) ⚠️`, true);
      }
    } else {
      // Add mode! (Handles both Warden manual entry and Student online self-registration)
      const defaultDue = fields.due !== undefined 
        ? fields.due 
        : (fields.finalPayableAmount !== undefined ? fields.finalPayableAmount : fields.fee);
      const freshStudent: Student = {
        ...fields,
        id: fields.id || Date.now(),
        paid: fields.paid || 0,
        due: defaultDue,
        joinDate: fields.joinDate || new Date().toLocaleDateString('en-IN')
      } as Student;

      const newArr = [freshStudent, ...students.filter(s => s.id !== freshStudent.id)];
      setStudents(newArr);
      safeStorage.setItem('ubh_students', JSON.stringify(newArr));
      setIsStudentModalOpen(false);
      showToast(`Registered lodger: "${fields.name}" in Room ${fields.room}! 🏠`);
      try {
        await saveDocument('students', freshStudent.id, freshStudent);
      } catch (e: any) {
        console.error('Error saving fresh student to Firebase:', e);
        showToast(`Saved locally! (Firebase sync pending: ${e?.message || 'network'}) ⚠️`, true);
      }
    }
  };

  // --- DIRECT ROOM ALLOTMENT FROM MASTER PANEL ROOMS MAP ---
  const handleAssignStudentToRoom = async (studentId: number, roomNum: string, floor: string, bedNumber?: string) => {
    const student = students.find(s => s.id === studentId);
    if (!student) return;

    const updatedStudent: Student = {
      ...student,
      room: roomNum,
      floor: floor || student.floor || (roomNum.startsWith('1') ? 'Ground' : roomNum.startsWith('2') ? 'First' : 'Second'),
      bedNumber: bedNumber || student.bedNumber || 'A',
      status: 'Active',
      updatedAt: Date.now()
    };

    const updated = students.map(s => s.id === studentId ? updatedStudent : s);
    setStudents(updated);
    safeStorage.setItem('ubh_students', JSON.stringify(updated));
    showToast(`Room ${roomNum} (Bed ${updatedStudent.bedNumber}) successfully allotted to ${student.name}! 🛏️✅`);

    try {
      await saveDocument('students', updatedStudent.id, updatedStudent);
    } catch (e: any) {
      console.error('Error saving allotted student to Firebase:', e);
    }
  };

  const handleOpenAddStudentWithRoom = (roomNum: string, floor: string) => {
    setStudentToEdit({
      room: roomNum,
      floor: floor || (roomNum.startsWith('1') ? 'Ground' : roomNum.startsWith('2') ? 'First' : 'Second'),
      status: 'Active'
    } as any);
    setIsStudentModalOpen(true);
  };

  // --- ELECTRICITY METER READING AGENT ---
  const handleUpdateStudentElectricity = (
    studentId: number, 
    newReading: number, 
    readingDate: string, 
    billAmount: number, 
    addToDues: boolean,
    historyJsonStr: string
  ) => {
    const updatedStudents = students.map(s => {
      if (s.id === studentId) {
        const nextDue = addToDues ? (s.due + billAmount) : s.due;
        return {
          ...s,
          elecLastReading: newReading,
          elecLastReadingDate: readingDate,
          elecHistoryJson: historyJsonStr,
          due: nextDue
        };
      }
      return s;
    });

    handleStudentsUpdate(updatedStudents);
    showToast(`Saved meter reading. ${addToDues ? `₹${billAmount.toLocaleString('en-IN')} added to student dues. ⚡` : 'Reading successfully logged! ⚡'}`);
  };

  // Deleting records
  const handleDeleteStudent = async (id: number, reason: string) => {
    if (!session) {
      showToast('कृपया पहले एडमिन लॉगिन करें! ⚠️', true);
      return;
    }

    const studentObj = students.find(s => s.id === id);
    if (!studentObj) return;

    const studentName = studentObj.name || 'Student';
    const studentMobile = studentObj.mobile ? String(studentObj.mobile).replace(/\D/g, '') : '';
    const strId = String(id);
    const normName = studentName.trim().toLowerCase();

    // 1. Identify all duplicate or matching IDs for this student (same ID, same mobile, or identical name)
    const matchingIds = new Set<string>([strId]);
    const updatedDelSet = new Set(deletedStudentIds);
    updatedDelSet.add(strId);
    if (studentMobile.length >= 10) {
      updatedDelSet.add(`mob:${studentMobile}`);
    }

    students.forEach(s => {
      const sId = String(s.id);
      const sMob = s.mobile ? String(s.mobile).replace(/\D/g, '') : '';
      const sNorm = (s.name || '').trim().toLowerCase();
      if (
        sId === strId ||
        (studentMobile.length >= 10 && sMob === studentMobile) ||
        (sNorm.length > 2 && sNorm === normName && (s.room === studentObj.room || s.father === studentObj.father))
      ) {
        matchingIds.add(sId);
        updatedDelSet.add(sId);
        if (sMob.length >= 10) updatedDelSet.add(`mob:${sMob}`);
      }
    });

    // 2. Immediately register in persistent deleted blacklist
    setDeletedStudentIds(updatedDelSet);
    safeStorage.setItem('ubh_deleted_student_ids', JSON.stringify(Array.from(updatedDelSet)));

    // 3. Remove all matching from React state and localStorage immediately
    const newArr = students.filter(s => !matchingIds.has(String(s.id)));
    setStudents(newArr);
    safeStorage.setItem('ubh_students', JSON.stringify(newArr));

    // 4. Delete all matching from Server Submissions JSON (data/student_submissions.json)
    for (const mId of matchingIds) {
      try {
        await fetch(`/api/submissions/${mId}?mobile=${encodeURIComponent(studentObj.mobile || '')}`, {
          method: 'DELETE'
        });
      } catch (err) {
        console.warn('Error deleting student submission from server file:', err);
      }
    }

    // 5. Delete all matching from Firestore students collection
    for (const mId of matchingIds) {
      try {
        await deleteDocument('students', mId);
      } catch (err) {
        console.error('Error deleting student from Firestore:', err);
      }
    }

    // 6. Store in Firestore deletedStudentIds for persistent tombstones across all devices
    for (const mId of matchingIds) {
      try {
        await saveDocument('deletedStudentIds', mId, {
          id: mId,
          studentId: mId,
          studentName,
          mobile: studentObj.mobile || '',
          room: studentObj.room || '',
          deletedAt: new Date().toISOString(),
          deletedBy: session.name || 'Admin',
          reason: reason || 'Permanent removal'
        });
      } catch (err) {
        console.error('Error saving deleted student log in Firestore:', err);
      }
    }

    // 7. Store audit history
    try {
      await saveDocument('deletedStudentsHistory', `${id}-${Date.now()}`, {
        studentId: id,
        studentName,
        room: studentObj.room,
        mobile: studentObj.mobile || '',
        deletedAt: new Date().toISOString(),
        deletedBy: session.name || 'Admin',
        reason: reason || 'Permanent removal'
      });
    } catch (err) {
      console.error('Error saving deleted student audit log in Firestore:', err);
    }

    showToast(`विद्यार्थी ${studentName} का रिकॉर्ड पूरी तरह हटा दिया गया है। 🗑️`);
  };

  // Registering or Correcting payment collections
  const handleRecordPayment = (fields: { 
    studentId: number; 
    amount: number; 
    mode: any; 
    month: string; 
    date?: string; 
    note: string; 
    paymentType?: 'Monthly' | 'Installment' | 'Security'; 
    installmentNo?: string;
    isSecurityDeposit?: boolean;
  }) => {
    const matchingStudentObj = students.find(s => s.id === fields.studentId);
    if (!matchingStudentObj) {
      showToast('Lodger not mapped in dataset! ⚠️', true);
      return;
    }

    const isSecurity = fields.isSecurityDeposit === true || 
                       fields.paymentType === 'Security' || 
                       fields.installmentNo === 'Security Deposit';

    if (paymentToEdit) {
      // Revert old payment balances off the previous student
      const undoneStudents = students.map(s => {
        if (s.id === paymentToEdit.studentId) {
          const nextPaidSum = Math.max(0, s.paid - paymentToEdit.amount);
          const totalExpected = s.finalPayableAmount !== undefined && s.finalPayableAmount > 0 
            ? s.finalPayableAmount 
            : ((s.yearlyTotalFee !== undefined && s.yearlyTotalFee > 0 ? s.yearlyTotalFee : (s.fee || 0)) + (s.securityDeposit || 0));
          return {
            ...s,
            paid: nextPaidSum,
            due: Math.max(0, totalExpected - nextPaidSum)
          };
        }
        return s;
      });

      // Apply new payment balances to current selected student
      const updatedStudents = undoneStudents.map(s => {
        if (s.id === fields.studentId) {
          const nextPaidSum = s.paid + fields.amount;
          const totalExpected = s.finalPayableAmount !== undefined && s.finalPayableAmount > 0 
            ? s.finalPayableAmount 
            : ((s.yearlyTotalFee !== undefined && s.yearlyTotalFee > 0 ? s.yearlyTotalFee : (s.fee || 0)) + (s.securityDeposit || 0));
          return {
            ...s,
            paid: nextPaidSum,
            due: Math.max(0, totalExpected - nextPaidSum)
          };
        }
        return s;
      });

      // Update payment array, preserving internal ID and Receipt code, updating date if specified
      const updatedPayments = payments.map(p => {
        if (p.id === paymentToEdit.id) {
          return {
            ...p,
            studentId: fields.studentId,
            studentName: matchingStudentObj.name,
            room: matchingStudentObj.room,
            amount: fields.amount,
            mode: fields.mode,
            month: fields.month,
            date: fields.date || p.date,
            note: fields.note,
            paymentType: fields.paymentType || (isSecurity ? 'Security' : 'Monthly'),
            installmentNo: fields.installmentNo || (isSecurity ? 'Security Deposit' : undefined),
            fatherName: matchingStudentObj.father,
            isSecurityDeposit: isSecurity
          };
        }
        return p;
      });

      handleStudentsUpdate(updatedStudents);
      handlePaymentsUpdate(updatedPayments);
      setIsPaymentModalOpen(false);
      setPaymentToEdit(null);
      showToast(`Receipt #${paymentToEdit.receipt} corrected successfully. 🧾`);
      return;
    }

    // New payment flow
    const pay: Payment = {
      id: Date.now(),
      receipt: 'UBH' + Date.now().toString().slice(-6),
      studentId: fields.studentId,
      studentName: matchingStudentObj.name,
      room: matchingStudentObj.room,
      amount: fields.amount,
      mode: fields.mode,
      month: fields.month,
      date: fields.date || new Date().toLocaleDateString('en-IN'),
      note: fields.note,
      paymentType: fields.paymentType || (isSecurity ? 'Security' : 'Monthly'),
      installmentNo: fields.installmentNo || (isSecurity ? 'Security Deposit' : undefined),
      fatherName: matchingStudentObj.father,
      isSecurityDeposit: isSecurity
    };

    // Update balances of student in registration register
    const updatedStudents = students.map(s => {
      if (s.id === fields.studentId) {
        const nextPaidSum = s.paid + fields.amount;
        const totalExpected = s.finalPayableAmount !== undefined && s.finalPayableAmount > 0 
          ? s.finalPayableAmount 
          : ((s.yearlyTotalFee !== undefined && s.yearlyTotalFee > 0 ? s.yearlyTotalFee : (s.fee || 0)) + (s.securityDeposit || 0));
        return {
          ...s,
          paid: nextPaidSum,
          due: Math.max(0, totalExpected - nextPaidSum)
        };
      }
      return s;
    });

    handleStudentsUpdate(updatedStudents);
    handlePaymentsUpdate([...payments, pay]);
    setIsPaymentModalOpen(false);
    showToast(`Fee logs registered for Room ${matchingStudentObj.room}. Receipt: #${pay.receipt} 🧾`);
    
    // Auto launch receipt print window on completion
    setTimeout(() => {
      setSelectedPrintPayment(pay);
    }, 400);
  };

  // Voiding / Deleting a specific recorded payment completely
  const handleDeletePayment = async (paymentId: number, reason?: string) => {
    if (!session) {
      showToast('कृपया पहले एडमिन लॉगिन करें! ⚠️', true);
      return;
    }

    const pay = payments.find(p => p.id === paymentId);
    if (!pay) return;

    // Reset customer dues and collections
    const revertedStudents = students.map(s => {
      if (s.id === pay.studentId) {
        const nextPaidSum = Math.max(0, s.paid - pay.amount);
        const totalExpected = s.finalPayableAmount !== undefined && s.finalPayableAmount > 0 
          ? s.finalPayableAmount 
          : ((s.yearlyTotalFee !== undefined && s.yearlyTotalFee > 0 ? s.yearlyTotalFee : (s.fee || 0)) + (s.securityDeposit || 0));
        return {
          ...s,
          paid: nextPaidSum,
          due: Math.max(0, totalExpected - nextPaidSum)
        };
      }
      return s;
    });

    const filteredPayments = payments.filter(p => p.id !== paymentId);
    await handleStudentsUpdate(revertedStudents);
    await handlePaymentsUpdate(filteredPayments);

    // Save audit log of deleted payment with reason
    try {
      const deleteRecord = {
        id: Date.now(),
        paymentId: pay.id,
        receipt: pay.receipt,
        studentName: pay.studentName,
        studentId: pay.studentId,
        room: pay.room,
        amount: pay.amount,
        paymentDate: pay.date,
        deletedAt: new Date().toISOString(),
        deletedDateFormatted: new Date().toLocaleString('en-IN'),
        deletedBy: session?.username || session?.role || 'Admin',
        reason: reason || 'कारण दर्ज नहीं किया गया'
      };
      await saveDocument('voided_payments', `${pay.id}_${Date.now()}`, deleteRecord);
    } catch (e) {
      console.warn('Could not save voided payment record to cloud:', e);
    }

    // Direct deletion from Firestore payments collection by ID & receipt
    try {
      await deleteDocument('payments', pay.id);
      if (pay.receipt) {
        await deleteDocument('payments', pay.receipt);
      }
    } catch (e) {}

    // Update server state JSON as well
    try {
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payments: filteredPayments, students: revertedStudents })
      }).catch(() => {});
    } catch (e) {}

    showToast(`पेमेंट रसीद #${pay.receipt} डिलीट कर दी गई। (कारण: ${reason || 'हटाया गया'}) 🗑️`);
  };

  // Filing active complaints
  const handleRegisterComplaint = (fields: { studentId: number; type: any; priority: any; description: string }) => {
    const matchingStudentObj = students.find(s => s.id === fields.studentId);
    if (!matchingStudentObj) {
      showToast('Lodger not matched! ⚠️', true);
      return;
    }

    const comp: Complaint = {
      id: Date.now(),
      ticket: 'T' + Date.now().toString().slice(-5),
      studentId: fields.studentId,
      studentName: matchingStudentObj.name,
      room: matchingStudentObj.room,
      type: fields.type,
      priority: fields.priority,
      description: fields.description,
      status: 'Pending',
      date: new Date().toLocaleDateString('en-IN')
    };

    handleComplaintsUpdate([...complaints, comp]);
    setIsComplaintModalOpen(false);
    showToast(`Maintenance Ticket filed: #${comp.ticket}! 🛠️`);
  };

  // Resolving complaint tickets
  const handleResolveComplaint = (id: number) => {
    const updated = complaints.map(c => {
      if (c.id === id) return { ...c, status: 'Resolved' as const };
      return c;
    });
    handleComplaintsUpdate(updated);
    showToast('Complaint ticket cleared & resolved! ✓');
  };

  const handleDeleteComplaint = (id: number) => {
    const updated = complaints.filter(c => c.id !== id);
    handleComplaintsUpdate(updated);
    showToast('Complaint ticket deleted successfully! 🗑️');
  };

  // Check-in guest logs
  const handleRegisterVisitor = (fields: { name: string; contact: string; studentId: number; purpose: string; relation: string }) => {
    const matchingStudentObj = students.find(s => s.id === fields.studentId);
    if (!matchingStudentObj) {
      showToast('Student missing! ⚠️', true);
      return;
    }

    const vis: Visitor = {
      id: Date.now(),
      name: fields.name,
      contact: fields.contact,
      studentId: fields.studentId,
      studentName: matchingStudentObj.name,
      room: matchingStudentObj.room,
      purpose: fields.purpose,
      relation: fields.relation,
      date: new Date().toLocaleDateString('en-IN'),
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    };

    handleVisitorsUpdate([...visitors, vis]);
    setIsVisitorModalOpen(false);
    showToast(`Warden visitor register logged for "${fields.name}"! 🚪`);
  };

  const handleDeleteVisitor = (id: number) => {
    const updated = visitors.filter(v => v.id !== id);
    handleVisitorsUpdate(updated);
    showToast('Visitor record deleted successfully! 🗑️');
  };

  // Saving settings
  const handleSaveSettings = async (updated: HostelSettings) => {
    const finalSettings: HostelSettings = {
      ...settings,
      ...updated,
      totalBeds: typeof updated.totalBeds === 'number' && updated.totalBeds > 0 ? updated.totalBeds : (settings.totalBeds || 93),
      masterUsername: updated.masterUsername || settings.masterUsername || safeStorage.getItem('ubh_creds_master_u') || 'admin',
      masterPassword: updated.masterPassword || settings.masterPassword || safeStorage.getItem('ubh_creds_master_p') || 'admin2024',
      staffUsername: updated.staffUsername || settings.staffUsername || safeStorage.getItem('ubh_creds_staff_u') || 'staff',
      staffPassword: updated.staffPassword || settings.staffPassword || safeStorage.getItem('ubh_creds_staff_p') || 'staff123',
      recoveryKey: updated.recoveryKey || settings.recoveryKey || safeStorage.getItem('ubh_creds_recovery_key') || 'A040619932024Z',
    };

    setSettings(finalSettings);
    safeStorage.setItem('ubh_settings', JSON.stringify(finalSettings));
    if (finalSettings.masterUsername) safeStorage.setItem('ubh_creds_master_u', finalSettings.masterUsername);
    if (finalSettings.masterPassword) safeStorage.setItem('ubh_creds_master_p', finalSettings.masterPassword);
    if (finalSettings.staffUsername) safeStorage.setItem('ubh_creds_staff_u', finalSettings.staffUsername);
    if (finalSettings.staffPassword) safeStorage.setItem('ubh_creds_staff_p', finalSettings.staffPassword);
    if (finalSettings.recoveryKey) safeStorage.setItem('ubh_creds_recovery_key', finalSettings.recoveryKey);

    // Synchronize credentials and state to central server so mobile and desktop never desync
    try {
      fetch('/api/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          masterUsername: finalSettings.masterUsername,
          masterPassword: finalSettings.masterPassword,
          staffUsername: finalSettings.staffUsername,
          staffPassword: finalSettings.staffPassword,
          recoveryKey: finalSettings.recoveryKey
        })
      }).catch(() => {});

      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: finalSettings })
      }).catch(() => {});
    } catch (e) {}

    try {
      await saveDocument('settings', 'hostel_settings', finalSettings);
      showToast('Hostel configurations & capacity saved successfully! ⚙️');
    } catch (e) {
      console.error('Error syncing settings with Firebase:', e);
      showToast('Saved locally in browser memory! ⚙️');
    }
  };

  // Clearing all records (Flush system DB)
  const handleClearAllData = async () => {
    if (confirm('⚠️ WARNING: This will completely delete all registered students, payments, complaints, partner withdrawals, expenses, and visitors logs! Click OK to format.')) {
      await handleStudentsUpdate([]);
      await handlePaymentsUpdate([]);
      await handleComplaintsUpdate([]);
      await handleVisitorsUpdate([]);
      await handlePartnerWithdrawalsUpdate([]);
      await handleExpensesUpdate([]);
      await handleSaveSettings(DEFAULT_SETTINGS);
      showToast('Database wiped out successfully!');
    }
  };

  // Backup dataset download
  const handleBackupAllData = () => {
    try {
      const fullDB = {
        students,
        payments,
        complaints,
        visitors,
        partnerWithdrawals,
        expenses,
        settings
      };
      const rawText = JSON.stringify(fullDB, null, 2);
      const blob = new Blob([rawText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ubh-hostel-backup-${Date.now()}.json`;
      link.click();
      showToast('Hostel JSON backup downloaded successfully! 📥');
    } catch (e) {
      showToast('Failed to download database backup! ❌', true);
    }
  };

  // Restoring backup
  const handleRestoreAllData = async (importedDB: any) => {
    try {
      if (importedDB.students) {
        await handleStudentsUpdate(importedDB.students);
      }
      if (importedDB.payments) {
        await handlePaymentsUpdate(importedDB.payments);
      }
      if (importedDB.complaints) {
        await handleComplaintsUpdate(importedDB.complaints);
      }
      if (importedDB.visitors) {
        await handleVisitorsUpdate(importedDB.visitors);
      }
      if (importedDB.partnerWithdrawals) {
        await handlePartnerWithdrawalsUpdate(importedDB.partnerWithdrawals);
      }
      if (importedDB.expenses) {
        await handleExpensesUpdate(importedDB.expenses);
      }
      if (importedDB.settings) {
        await handleSaveSettings(importedDB.settings);
      }
      showToast('Hostel backup restored successfully! Database synchronized. ✅');
    } catch (e) {
      showToast('Failed to parse database backup template! ❌', true);
    }
  };

  const openQuickActionModal = (type: string) => {
    if (type === 'student') {
      setStudentToEdit(null);
      setIsStudentModalOpen(true);
    }
    else if (type === 'payment') setIsPaymentModalOpen(true);
    else if (type === 'complaint') setIsComplaintModalOpen(true);
    else if (type === 'visitor') setIsVisitorModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-white select-none selection:bg-[#FF6B35]/20 text-gray-800 antialiased font-sans">
      
      {/* ==================== 1. PUBLIC WEBSITE PERSPECTIVE ==================== */}
      {curView === 'website' && (
        <div className="flex flex-col min-h-screen font-sans">
          <Header 
            onOpenLogin={() => setCurView('login')} 
            onScrollTo={handleScrollTo} 
            onOpenSelfRegistration={() => setCurView('student-registration')}
            onOpenDuesLookup={() => setCurView('student-dues-lookup')}
          />
          <main className="flex-1">
            <Hero 
              onScrollTo={handleScrollTo} 
              onOpenLogin={() => setCurView('login')} 
              onOpenDuesLookup={() => setCurView('student-dues-lookup')}
              onOpenSelfRegistration={() => setCurView('student-registration')}
              settings={settings}
            />
            <NoticeBar />
            <About />
            <RoomsSection onScrollTo={handleScrollTo} />
            <Facilities />
            <Contact onShowToast={showToast} />
          </main>
          <Footer 
            onScrollTo={handleScrollTo} 
            onOpenLogin={() => setCurView('login')} 
          />
          
          {/* Floating WhatsApp chat */}
          <a
            href="https://wa.me/918209696820?text=I%20am%20interested%20in%20booking%20hostel%20accommodation!"
            target="_blank"
            rel="noreferrer"
            className="fixed bottom-6 right-6 z-40 bg-[#25D366] text-white flex items-center gap-2 px-5 py-3 rounded-full hover:shadow-lg hover:shadow-emerald-500/35 hover:-translate-y-0.5 transition duration-200 cursor-pointer font-bold text-xs"
          >
            <MessageSquareChat className="w-5 h-5 fill-current" />
            Chat with
          </a>
        </div>
      )}

      {/* ==================== 1B. STUDENT SELF-REGISTRATION PORTAL ==================== */}
      {curView === 'student-registration' && (
        <StudentSelfRegistration
          students={students}
          settings={settings}
          onAddStudent={async (newLodger) => {
            await handleAddStudent(newLodger);
          }}
          onGoBack={() => {
            setCurView('website');
            // Flush url search query state clean safely
            try {
              window.history.pushState({}, '', window.location.origin || '/');
            } catch (e) {
              console.warn('History pushState is not available in this environment:', e);
            }
          }}
          onShowToast={showToast}
        />
      )}

      {/* ==================== 1C. STUDENT DUES LOOKUP & UPI PORTAL ==================== */}
      {curView === 'student-dues-lookup' && (
        <StudentFeeDuesLookup
          students={students}
          payments={payments}
          complaints={complaints}
          settings={settings}
          onAddComplaint={handleRegisterComplaint}
          onUpdateStudent={(updatedStudent: Student) => {
            const updatedList = students.map(s => s.id === updatedStudent.id ? updatedStudent : s);
            handleStudentsUpdate(updatedList);
          }}
          onShowToast={showToast}
          onGoBack={() => {
            setCurView('website');
            try {
              window.history.pushState({}, '', window.location.origin || '/');
            } catch (e) {
              console.warn('History pushState is not available in this environment:', e);
            }
          }}
        />
      )}

      {/* ==================== 2. ADMIN LOGIN GATEWAY ==================== */}
      {curView === 'login' && (
        <AdminLogin
          onClose={() => setCurView('website')}
          onLoginSuccess={handleSessionLogin}
          onShowToast={showToast}
          settings={settings}
          onSaveSettings={handleSaveSettings}
        />
      )}

      {/* ==================== 3. WARDEN PANEL DASHBOARD SYSTEM ==================== */}
      {curView === 'dashboard' && session && (
        <DashboardLayout
          session={session}
          students={students}
          payments={payments}
          complaints={complaints}
          visitors={visitors}
          settings={settings}
          onLogout={handleSessionLogout}
          onGoToWebsite={() => setCurView('website')}
          currentTab={curTab}
          onChangeTab={setCurTab}
          onOpenQuickModal={(type) => openQuickActionModal(type)}
          isFirebaseConnected={isFirebaseConnected}
          isQuotaExceeded={isQuotaExceeded}
          onForceSyncCloud={handleForceSyncCloud}
          isSyncingCloud={isSyncingCloud}
          lastSyncTime={lastSyncTime}
        >
          {/* Dashboard router Tab rendering */}
          {curTab === 'dashboard' && (
            <DashboardHome
              session={session}
              students={students}
              payments={payments}
              complaints={complaints}
              visitors={visitors}
              settings={settings}
              expenses={expenses}
              partnerWithdrawals={partnerWithdrawals}
              onSaveSettings={handleSaveSettings}
              onNavigateTab={setCurTab}
              onOpenQuickModal={(type) => openQuickActionModal(type)}
              onShowToast={showToast}
              onEditStudent={(s) => {
                setStudentToEdit(s);
                setIsStudentModalOpen(true);
              }}
            />
          )}

          {curTab === 'students' && (
            <StudentManagement
              students={students}
              payments={payments}
              onDeleteStudent={handleDeleteStudent}
              onOpenAddStudent={() => {
                setStudentToEdit(null);
                setIsStudentModalOpen(true);
              }}
              onViewDetails={(s) => setSelectedViewStudent(s)}
              onShowToast={showToast}
              onEditStudent={(s) => {
                setStudentToEdit(s);
                setIsStudentModalOpen(true);
              }}
              sessionRole={session?.role}
            />
          )}

          {curTab === 'payments' && (
            <PaymentManagement
              payments={payments}
              students={students}
              onOpenReceivePayment={() => {
                setPaymentToEdit(null);
                setIsPaymentModalOpen(true);
              }}
              onPrintReceipt={(p) => setSelectedPrintPayment(p)}
              onEditPayment={(p) => {
                setPaymentToEdit(p);
                setIsPaymentModalOpen(true);
              }}
              onDeletePayment={handleDeletePayment}
              settings={settings}
            />
          )}

          {curTab === 'electricity' && (
            <ElectricityManagement
              students={students}
              onUpdateStudentElectricity={handleUpdateStudentElectricity}
              onShowToast={showToast}
            />
          )}

          {curTab === 'rooms' && (
            <RoomManagement
              students={students}
              onAssignStudentToRoom={handleAssignStudentToRoom}
              onOpenAddStudentWithRoom={handleOpenAddStudentWithRoom}
              onEditStudent={(s) => {
                setStudentToEdit(s);
                setIsStudentModalOpen(true);
              }}
            />
          )}

          {curTab === 'complaints' && (
            <ComplaintManagement
              complaints={complaints}
              onResolveComplaint={handleResolveComplaint}
              onDeleteComplaint={handleDeleteComplaint}
              onOpenAddComplaint={() => setIsComplaintModalOpen(true)}
            />
          )}

          {curTab === 'visitors' && (
            <VisitorManagement
              visitors={visitors}
              onDeleteVisitor={handleDeleteVisitor}
              onOpenAddVisitor={() => setIsVisitorModalOpen(true)}
            />
          )}

          {curTab === 'mess' && (
            <MessMenuManagement
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onShowToast={showToast}
            />
          )}

          {curTab === 'partners' && (
            <PartnerManagement
              partnerWithdrawals={partnerWithdrawals}
              payments={payments}
              onAddWithdrawal={handleAddPartnerWithdrawal}
              onDeleteWithdrawal={handleDeletePartnerWithdrawal}
              onEditWithdrawal={handleEditPartnerWithdrawal}
              expenses={expenses}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              onEditExpense={handleEditExpense}
              onShowToast={showToast}
            />
          )}

          {curTab === 'reports' && (
            <ReportsPanel
              students={students}
              payments={payments}
              complaints={complaints}
              visitors={visitors}
              onShowToast={showToast}
            />
          )}

          {curTab === 'settings' && (
            <SettingsPanel
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onClearAllData={handleClearAllData}
              onBackupAllData={handleBackupAllData}
              onRestoreAllData={handleRestoreAllData}
              onShowToast={showToast}
              students={students}
              payments={payments}
              complaints={complaints}
              visitors={visitors}
              partnerWithdrawals={partnerWithdrawals}
              expenses={expenses}
              onForceSyncCloud={handleForceSyncCloud}
              onPushAllToCloud={handlePushAllLocalToCloud}
              isSyncingCloud={isSyncingCloud}
              lastSyncTime={lastSyncTime}
            />
          )}
        </DashboardLayout>
      )}

      {/* ==================== 4. GENERAL WINDOW TOASTS ALERTER ==================== */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, x: 80, y: 0 }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={{ opacity: 0, x: 40 }}
            className={`fixed top-24 right-5 sm:right-8 z-50 px-6 py-4 rounded-xl shadow-xl font-bold flex items-center gap-3 text-xs sm:text-sm text-white ${
              toastError 
                ? 'bg-rose-600 shadow-rose-600/20' 
                : 'bg-emerald-600 shadow-emerald-600/20'
            }`}
          >
            {!toastError && <Check className="w-5 h-5 flex-shrink-0" />}
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================== 5. MODAL POPUP WINDOW WRAPPERS ==================== */}
      
      {/* Student Form Modal */}
      <Modal
        isOpen={isStudentModalOpen}
        onClose={() => {
          setIsStudentModalOpen(false);
          setStudentToEdit(null);
        }}
        title={studentToEdit ? "Edit Student Profile Details" : "Check-In Student Registration"}
      >
        <StudentForm
          onSubmit={handleAddStudent}
          onCancel={() => {
            setIsStudentModalOpen(false);
            setStudentToEdit(null);
          }}
          onShowToast={showToast}
          studentToEdit={studentToEdit || undefined}
        />
      </Modal>

      {/* Fee Payment Form Modal */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPaymentToEdit(null);
        }}
        title={paymentToEdit ? `Correct Fee Payment Receipt #${paymentToEdit.receipt}` : "Log Received Ledger Fee Payment"}
      >
        <PaymentForm
          students={students}
          payments={payments}
          onSubmit={handleRecordPayment}
          onCancel={() => {
            setIsPaymentModalOpen(false);
            setPaymentToEdit(null);
          }}
          onShowToast={showToast}
          paymentToEdit={paymentToEdit || undefined}
          upiId={settings.upi}
        />
      </Modal>

      {/* Complaint Form Modal */}
      <Modal
        isOpen={isComplaintModalOpen}
        onClose={() => setIsComplaintModalOpen(false)}
        title="File Maintenance Issue Ticket"
      >
        <ComplaintForm
          students={students}
          onSubmit={handleRegisterComplaint}
          onCancel={() => setIsComplaintModalOpen(false)}
          onShowToast={showToast}
        />
      </Modal>

      {/* Visitor Form Modal */}
      <Modal
        isOpen={isVisitorModalOpen}
        onClose={() => setIsVisitorModalOpen(false)}
        title="Log Guest Visitors Entry"
      >
        <VisitorForm
          students={students}
          onSubmit={handleRegisterVisitor}
          onCancel={() => setIsVisitorModalOpen(false)}
          onShowToast={showToast}
        />
      </Modal>

      {/* Voucher Printer Modal */}
      <ReceiptPrinter
        payment={selectedPrintPayment}
        settings={settings}
        onClose={() => setSelectedPrintPayment(null)}
      />

      {/* Student Profile details card popup */}
      <Modal
        isOpen={selectedViewStudent !== null}
        onClose={() => setSelectedViewStudent(null)}
        title="Lodger Profile Sheet Summary"
      >
        {selectedViewStudent && (
          <div className="space-y-4 font-sans text-xs sm:text-sm max-h-[80vh] overflow-y-auto pr-1">
            {/* Header info */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100 sticky top-0 bg-white z-10">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl overflow-hidden flex-shrink-0 border border-gray-105 shadow-md shadow-[#FF6B35]/15">
                  {selectedViewStudent.profilePic ? (
                    <img src={selectedViewStudent.profilePic} alt={selectedViewStudent.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-tr from-[#1A1A2E] to-[#FF6B35] flex items-center justify-center font-black text-xl text-white">
                      {selectedViewStudent.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div>
                  <h5 className="text-base sm:text-lg font-black text-gray-800 leading-tight">{selectedViewStudent.name}</h5>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    <span className="text-[10px] sm:text-xs font-bold text-white bg-[#FF6B35] px-2.5 py-0.5 rounded-full">Room {selectedViewStudent.room}</span>
                    <span className="text-[10px] sm:text-xs font-bold bg-gray-100 text-gray-600 px-2.5 py-0.5 rounded-full">{selectedViewStudent.sharing} sharing</span>
                    {selectedViewStudent.acType && (
                      <span className="text-[10px] sm:text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-0.5 rounded-full">{selectedViewStudent.acType}</span>
                    )}
                    {selectedViewStudent.status && (
                      <span className={`text-[10px] sm:text-xs font-bold px-2.5 py-0.5 rounded-full ${selectedViewStudent.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                        {selectedViewStudent.status}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* HIGH FIDELITY PRINT BUTTON */}
              <button
                onClick={() => {
                  const win = window.open('', '_blank');
                  if (!win) return;
                  const viewDues = calculateStudentDues(selectedViewStudent, payments);
                  const profileHtml = `
                    <html>
                      <head>
                        <title>Admission Form - ${selectedViewStudent.name}</title>
                        <style>
                          body { font-family: 'Inter', sans-serif; color: #333; margin: 0; padding: 25px; line-height: 1.5; }
                          .header { border-bottom: 2.5px solid #FF6B35; padding-bottom: 12px; margin-bottom: 18px; display: flex; align-items: center; justify-content: space-between; }
                          .logo-text { font-size: 22px; font-weight: 900; color: #1A1A2E; letter-spacing: -0.5px; }
                          .logo-sub { font-size: 9px; text-transform: uppercase; color: #666; font-weight: 800; letter-spacing: 1.2px; margin-top: 2px; }
                          .form-title { font-size: 14px; font-weight: 900; text-align: center; background: #FFF5F2; border: 1.5px solid #FFD6C9; padding: 8px; margin: 15px 0; border-radius: 10px; color: #FF6B35; text-transform: uppercase; letter-spacing: 0.5px; }
                          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
                          .section { padding: 12px 14px; background: #FAF9F6; border: 1px solid #EAE6DF; border-radius: 12px; }
                          .section-title { font-size: 11px; font-weight: 900; color: #1A1A2E; border-bottom: 1px dashed #D1CFC7; padding-bottom: 5px; margin: 0 0 8px 0; text-transform: uppercase; letter-spacing: 0.5px; }
                          .row { display: flex; justify-content: space-between; margin-bottom: 5px; font-size: 12px; }
                          .label { color: #6B7280; font-weight: 600; }
                          .value { color: #111827; font-weight: 700; }
                          .pic-container { text-align: center; margin-bottom: 12px; }
                          .profile-pic { width: 100px; height: 100px; border-radius: 14px; object-fit: cover; border: 2.5px solid #FF6B35; box-shadow: 0 3px 6px rgba(255,107,53,0.15); }
                          .footer { margin-top: 25px; text-align: center; font-size: 9px; color: #9CA3AF; border-top: 1px solid #E5E7EB; padding-top: 12px; }
                          .signatures { display: flex; justify-content: space-between; margin-top: 35px; padding: 0 15px; }
                          .sig-line { width: 160px; border-top: 1px solid #444; text-align: center; padding-top: 5px; font-size: 11px; font-weight: 700; color: #4B5563; }
                          .annexure { page-break-before: always; margin-top: 20px; text-align: center; }
                          .annexure-title { font-size: 13px; font-weight: 950; color: #1A1A2E; border-bottom: 1.5px solid #FF6B35; padding-bottom: 6px; text-transform: uppercase; margin-bottom: 15px; }
                          .annexure-img { max-width: 90%; max-height: 80vh; border-radius: 12px; border: 2px solid #D1CFC7; margin-top: 10px; box-shadow: 0 4px 12px rgba(0,0,0,0.08); }
                          @media print {
                            body { padding: 0; }
                            .no-print { display: none; }
                          }
                        </style>
                        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;900&display=swap" rel="stylesheet">
                      </head>
                      <body>
                        <div class="header">
                          <div>
                            <div class="logo-text">UNITY BOYS HOSTEL</div>
                            <div class="logo-sub">Premium Lodging Premises • Sanganer Jaipur Campus</div>
                          </div>
                          <div style="text-align: right; font-size: 9px; color: #666; font-weight: 750; line-height: 1.3;">
                            Warden Registry No: #${selectedViewStudent.id || 'N/A'}<br/>
                            Report Date: ${new Date().toLocaleDateString('en-IN')}
                          </div>
                        </div>

                        <div class="pic-container">
                          ${selectedViewStudent.profilePic ? `<img src="${selectedViewStudent.profilePic}" class="profile-pic" referrerPolicy="no-referrer" />` : `<div style="width:100px; height:100px; margin:auto; background:#F3F4F6; border:2.5px solid #FF6B35; border-radius:14px; display:flex; align-items:center; justify-content:center; font-weight:900; color:#FF6B35; font-size:24px;">${selectedViewStudent.name.charAt(0).toUpperCase()}</div>`}
                          <div style="font-size:18px; font-weight:900; color:#1A1A2E; margin-top:6px;">${selectedViewStudent.name}</div>
                          <div style="font-size:10px; font-weight:800; color:#FF6B35; margin-top:1px; text-transform:uppercase; letter-spacing:0.8px;">Provisional Student Roll (प्रवेश पंजीयन)</div>
                        </div>

                        <div class="form-title">Student Admission Record Summary</div>

                        <div class="grid">
                          <div class="section">
                            <div class="section-title">👤 Basic Lodger Details</div>
                            <div class="row"><span class="label">Full Name:</span><span class="value">${selectedViewStudent.name}</span></div>
                            <div class="row"><span class="label">Mobile Number:</span><span class="value">${selectedViewStudent.mobile}</span></div>
                            <div class="row"><span class="label">Aadhaar Card:</span><span class="value">${selectedViewStudent.aadhaar || 'Pending'}</span></div>
                            <div class="row"><span class="label">Date of Birth:</span><span class="value">${selectedViewStudent.dob || 'Pending'}</span></div>
                            <div class="row"><span class="label">Blood Group / Sex:</span><span class="value">${selectedViewStudent.bloodGroup || 'N/A'} / ${selectedViewStudent.gender || 'Male'}</span></div>
                            <div class="row"><span class="label">Email Address:</span><span class="value">${selectedViewStudent.email || 'N/A'}</span></div>
                          </div>

                          <div class="section">
                            <div class="section-title">👨‍👩‍👦 FAMILY & SOS GUARDIANS</div>
                            <div class="row"><span class="label">Father Name:</span><span class="value">${selectedViewStudent.father || 'N/A'}</span></div>
                            <div class="row"><span class="label">Father Mobile:</span><span class="value">${selectedViewStudent.fatherMob || 'N/A'}</span></div>
                            <div class="row"><span class="label">Father Job:</span><span class="value">${selectedViewStudent.fatherOccupation || 'N/A'}</span></div>
                            <div class="row"><span class="label">Mother Name:</span><span class="value">${selectedViewStudent.motherName || 'N/A'}</span></div>
                            <div class="row"><span class="label">Mother Mobile:</span><span class="value">${selectedViewStudent.motherMobile || 'N/A'}</span></div>
                            <div class="row" style="color:#FF6B35;"><span class="label" style="color:#FF6B35;">Emergency contact:</span><span class="value">${selectedViewStudent.emergencyMobile || 'N/A'}</span></div>
                          </div>
                        </div>

                        <div class="grid">
                          <div class="section">
                            <div class="section-title">🏠 ROOM & ACCOMMODATION</div>
                            <div class="row"><span class="label">Room Number:</span><span class="value">Room ${selectedViewStudent.room}</span></div>
                            <div class="row"><span class="label">Sharing Type:</span><span class="value">${selectedViewStudent.sharing} sharing</span></div>
                            <div class="row"><span class="label">AC Specification:</span><span class="value">${selectedViewStudent.acType || 'Non AC'}</span></div>
                            <div class="row"><span class="label">Washroom Type:</span><span class="value">${selectedViewStudent.washroomType || 'Common'}</span></div>
                            <div class="row"><span class="label">Allotment Date:</span><span class="value">${selectedViewStudent.joinDate}</span></div>
                          </div>

                          <div class="section">
                            <div class="section-title">💰 FINANCIALS STATEMENTS</div>
                            <div class="row"><span class="label">Standard Month Rent:</span><span class="value">₹${selectedViewStudent.fee.toLocaleString('en-IN')}</span></div>
                            <div class="row"><span class="label">Total Paid Till Date:</span><span class="value" style="color:green;">₹${(selectedViewStudent.paid || 0).toLocaleString('en-IN')}</span></div>
                            <div class="row"><span class="label">Hostel Fee Due:</span><span class="value" ${viewDues.feeDue > 0 ? 'style="color:red;"' : ''}>₹${viewDues.feeDue.toLocaleString('en-IN')}</span></div>
                            <div class="row"><span class="label">Security Deposit:</span><span class="value" ${viewDues.securityDue > 0 ? 'style="color:#d97706;"' : 'style="color:green;"'}>₹${viewDues.totalSecurityExpected.toLocaleString('en-IN')} (${viewDues.securityDue > 0 ? `₹${viewDues.securityDue.toLocaleString('en-IN')} Due` : 'Paid ✓'})</span></div>
                            <div class="row"><span class="label">Billing Scheme:</span><span class="value">${selectedViewStudent.feePlan || 'Monthly Plan'}</span></div>
                          </div>
                        </div>

                        <div class="section" style="margin-bottom:16px;">
                          <div class="section-title">🗺️ PERMANENT ADDRESS DETAILS</div>
                          <div style="font-size:12px; font-weight:700; line-height:1.5;">${selectedViewStudent.address || 'N/A'}</div>
                        </div>

                        <div class="section">
                          <div class="section-title">📑 PHYSICAL & DIGITAL DOCUMENTS CHECKLIST</div>
                          <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; font-size:10px; text-transform:uppercase; font-weight:800; text-align:center;">
                            <div style="padding:5px; border:1px solid #CCC; border-radius:5px; background:${selectedViewStudent.policeVerification && selectedViewStudent.policeVerification.startsWith('data:') ? '#EEFBF7' : '#F9FAFB'}; color:${selectedViewStudent.policeVerification && selectedViewStudent.policeVerification.startsWith('data:') ? 'green' : '#666'};">Police Verification: ${selectedViewStudent.policeVerification && selectedViewStudent.policeVerification.startsWith('data:') ? '✓ Uploaded' : '✗ Pending'}</div>
                            <div style="padding:5px; border:1px solid #CCC; border-radius:5px; background:${selectedViewStudent.hostelForm && selectedViewStudent.hostelForm.startsWith('data:') ? '#EEFBF7' : '#F9FAFB'}; color:${selectedViewStudent.hostelForm && selectedViewStudent.hostelForm.startsWith('data:') ? 'green' : '#666'};">Hostel Registration: ${selectedViewStudent.hostelForm && selectedViewStudent.hostelForm.startsWith('data:') ? '✓ Uploaded' : '✗ Pending'}</div>
                            <div style="padding:5px; border:1px solid #CCC; border-radius:5px; background:${selectedViewStudent.agreementDoc && selectedViewStudent.agreementDoc.startsWith('data:') ? '#EEFBF7' : '#F9FAFB'}; color:${selectedViewStudent.agreementDoc && selectedViewStudent.agreementDoc.startsWith('data:') ? 'green' : '#666'};">Lease Agreement: ${selectedViewStudent.agreementDoc && selectedViewStudent.agreementDoc.startsWith('data:') ? '✓ Uploaded' : '✗ Pending'}</div>
                            <div style="padding:5px; border:1px solid #CCC; border-radius:5px; background:${((selectedViewStudent.studentAadhaarDocFront && selectedViewStudent.studentAadhaarDocFront.startsWith('data:')) || (selectedViewStudent.studentAadhaarDoc && selectedViewStudent.studentAadhaarDoc.startsWith('data:'))) ? '#EEFBF7' : '#F9FAFB'}; color:${((selectedViewStudent.studentAadhaarDocFront && selectedViewStudent.studentAadhaarDocFront.startsWith('data:')) || (selectedViewStudent.studentAadhaarDoc && selectedViewStudent.studentAadhaarDoc.startsWith('data:'))) ? 'green' : '#666'};">Student Aadhaar (Front): ${((selectedViewStudent.studentAadhaarDocFront && selectedViewStudent.studentAadhaarDocFront.startsWith('data:')) || (selectedViewStudent.studentAadhaarDoc && selectedViewStudent.studentAadhaarDoc.startsWith('data:'))) ? '✓ Uploaded' : '✗ Pending'}</div>
                            <div style="padding:5px; border:1px solid #CCC; border-radius:5px; background:${selectedViewStudent.studentAadhaarDocBack && selectedViewStudent.studentAadhaarDocBack.startsWith('data:') ? '#EEFBF7' : '#F9FAFB'}; color:${selectedViewStudent.studentAadhaarDocBack && selectedViewStudent.studentAadhaarDocBack.startsWith('data:') ? 'green' : '#B91C1C'};">Student Aadhaar (Back) *: ${selectedViewStudent.studentAadhaarDocBack && selectedViewStudent.studentAadhaarDocBack.startsWith('data:') ? '✓ Uploaded' : '✗ Mandatory / Pending'}</div>
                            <div style="padding:5px; border:1px solid #CCC; border-radius:5px; background:${selectedViewStudent.fatherAadhaarDoc && selectedViewStudent.fatherAadhaarDoc.startsWith('data:') ? '#EEFBF7' : '#F9FAFB'}; color:${selectedViewStudent.fatherAadhaarDoc && selectedViewStudent.fatherAadhaarDoc.startsWith('data:') ? 'green' : '#666'};">Parent Aadhaar Card: ${selectedViewStudent.fatherAadhaarDoc && selectedViewStudent.fatherAadhaarDoc.startsWith('data:') ? '✓ Uploaded' : '✗ Pending'}</div>
                          </div>
                        </div>

                        <div class="signatures">
                          <div class="sig-line">Resident Signature</div>
                          <div class="sig-line">Hostel Officer / Warden</div>
                        </div>

                        <div class="footer">
                          Unity Boys Hostel • Near JECRC College, Pratap Nagar, Sanganer, Jaipur • +91 82096 96820 • official registry copy
                        </div>

                        <!-- ANNEXURE COPIES FOR ALL HIGH-RES UPLOADS -->
                        ${[
                          { label: 'Police Verification Proof Document', key: 'policeVerification' },
                          { label: 'Hostel Registration Form', key: 'hostelForm' },
                          { label: 'Rent Lease agreement Contract', key: 'agreementDoc' },
                          { label: 'Student Aadhaar Card (Front Side)', key: 'studentAadhaarDocFront', fallbackKey: 'studentAadhaarDoc' },
                          { label: 'Student Aadhaar Card (Back Side)', key: 'studentAadhaarDocBack' },
                          { label: 'Father / Parent Identity Aadhaar Card', key: 'fatherAadhaarDoc' },
                        ].map(doc => {
                          const rawDoc = (selectedViewStudent as any)[doc.key] || (doc.fallbackKey ? (selectedViewStudent as any)[doc.fallbackKey] : undefined);
                          if (rawDoc && rawDoc.startsWith('data:')) {
                            return `
                              <div class="annexure">
                                <div class="annexure-title">Annexure Attachment: - ${doc.label}</div>
                                <img src="${rawDoc}" class="annexure-img" />
                              </div>
                            `;
                          }
                          return '';
                        }).join('')}

                        ${'<' + 'script' + '>'}
                          window.onload = function() {
                            setTimeout(function() {
                              window.print();
                            }, 500);
                          }
                        ${'<' + '/' + 'script' + '>'}
                      </body>
                    </html>
                  `;
                  win.document.open();
                  win.document.write(profileHtml);
                  win.document.close();
                }}
                className="px-4 py-2 bg-gradient-to-r from-[#FF6B35] to-[#e55a24] text-white font-extrabold text-xs rounded-xl shadow-md shadow-[#FF6B35]/20 hover:shadow-[#FF6B35]/40 hover:-translate-y-0.5 transition duration-150 flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print Details + Docs
              </button>

              <button
                onClick={() => {
                  const studentToEditCopy = { ...selectedViewStudent };
                  setSelectedViewStudent(null);
                  setStudentToEdit(studentToEditCopy);
                  setIsStudentModalOpen(true);
                }}
                className="px-4 py-2 bg-gradient-to-r from-[#1A1A2E] to-[#0F3460] text-white font-extrabold text-xs rounded-xl shadow-md hover:-translate-y-0.5 transition duration-150 flex items-center gap-2 cursor-pointer"
              >
                <PenSquare className="w-4 h-4" />
                Edit / Assign Room
              </button>
            </div>

            {/* Financial Status Summary Widget */}
            <div className="grid grid-cols-3 gap-2.5 p-3.5 bg-gray-50 border border-gray-150 rounded-2xl">
              <div className="text-center">
                <span className="text-[9px] text-[#FF6B35] font-black block uppercase tracking-wider">Assigned Rent</span>
                <span className="font-extrabold text-gray-700 text-sm sm:text-base mt-0.5 block">₹{selectedViewStudent.fee.toLocaleString('en-IN')}</span>
              </div>
              <div className="text-center border-x border-gray-200">
                <span className="text-[9px] text-emerald-600 font-black block uppercase tracking-wider">Total Paid</span>
                <span className="font-extrabold text-emerald-600 text-sm sm:text-base mt-0.5 block">₹{selectedViewStudent.paid.toLocaleString('en-IN')}</span>
              </div>
              <div className="text-center">
                <span className="text-[9px] text-rose-600 font-black block uppercase tracking-wider">Fee Due</span>
                {(() => {
                  const viewDues = calculateStudentDues(selectedViewStudent, payments);
                  return (
                    <>
                      <span className="font-extrabold text-rose-600 text-sm sm:text-base mt-0.5 block">₹{viewDues.feeDue.toLocaleString('en-IN')}</span>
                      {viewDues.hasSecurity ? (
                        viewDues.securityDue > 0 ? (
                          <span className="text-[9px] text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded font-black inline-block mt-1">
                            🛡️ ₹{viewDues.securityDue.toLocaleString('en-IN')} S Due
                          </span>
                        ) : (
                          <span className="text-[9px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-bold inline-block mt-1">
                            ✓ ₹{viewDues.totalSecurityExpected.toLocaleString('en-IN')} Sec Paid
                          </span>
                        )
                      ) : null}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Accordion / Segmented Sections */}
            <div className="space-y-4">
              
              {/* SECTION 1: PERSONAL & CONTACT */}
              <div className="border border-gray-100 rounded-xl p-3.5 bg-white">
                <h6 className="font-black text-[11px] text-[#1A1A2E] uppercase tracking-wider mb-2.5 pb-1 border-b border-gray-50">
                  1. Lodger Basic Info & Contacts
                </h6>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-gray-400 font-semibold block text-[10px]">Mobile Contact</span>
                    <span className="font-bold text-gray-800 font-mono text-xs">{selectedViewStudent.mobile}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 font-semibold block text-[10px]">WhatsApp</span>
                    <span className="font-bold text-gray-800 font-mono text-xs">{selectedViewStudent.whatsapp || 'Same' }</span>
                  </div>
                  <div>
                    <span className="text-gray-400 font-semibold block text-[10px]">Date of Birth</span>
                    <span className="font-bold text-gray-850">{selectedViewStudent.dob || 'Not logged'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 font-semibold block text-[10px]">Blood Group</span>
                    <span className="font-bold text-gray-800">{selectedViewStudent.bloodGroup || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 font-semibold block text-[10px]">Aadhaar Identification</span>
                    <span className="font-bold text-gray-800 font-mono text-xs">{selectedViewStudent.aadhaar ? selectedViewStudent.aadhaar.match(/.{1,4}/g)?.join(' ') : 'Not logged'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 font-semibold block text-[10px]">Checked-In Date Detail</span>
                    <span className="font-bold text-gray-850">{selectedViewStudent.joinDate}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-gray-400 font-semibold block text-[10px]">Email ID</span>
                    <span className="font-bold text-gray-850 font-mono text-xs">{selectedViewStudent.email || 'N/A'}</span>
                  </div>
                </div>
              </div>

              {/* SECTION 2: ADMISSION FAMILY & EMERGENCY CONTACTS */}
              <div className="border border-gray-100 rounded-xl p-3.5 bg-white">
                <h6 className="font-black text-[11px] text-[#1A1A2E] uppercase tracking-wider mb-2.5 pb-1 border-b border-gray-50">
                  2. Parent & Emergency Information
                </h6>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-gray-400 font-semibold block text-[10px]">Father / Guardian Name</span>
                    <span className="font-bold text-gray-800">{selectedViewStudent.father || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 font-semibold block text-[10px]">Father Contact</span>
                    <span className="font-bold text-gray-800 font-mono text-xs">{selectedViewStudent.fatherMob || 'N/A'}</span>
                  </div>
                  {selectedViewStudent.fatherOccupation && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[10px]">Father Occupation</span>
                      <span className="font-bold text-gray-800">{selectedViewStudent.fatherOccupation}</span>
                    </div>
                  )}
                  {selectedViewStudent.motherName && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[10px]">Mother Name</span>
                      <span className="font-bold text-gray-800">{selectedViewStudent.motherName}</span>
                    </div>
                  )}
                  {selectedViewStudent.motherMobile && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[10px]">Mother Contact</span>
                      <span className="font-bold text-gray-800 font-mono text-xs">{selectedViewStudent.motherMobile}</span>
                    </div>
                  )}
                  {selectedViewStudent.guardianName && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[10px]">Local Guardian</span>
                      <span className="font-bold text-gray-800">{selectedViewStudent.guardianName}</span>
                    </div>
                  )}
                  {selectedViewStudent.guardianMobile && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[10px]">Guardian Contact</span>
                      <span className="font-bold text-gray-850 font-mono text-xs">{selectedViewStudent.guardianMobile}</span>
                    </div>
                  )}
                  
                  {/* Emergency box */}
                  <div className="col-span-2 pt-2 border-t border-dashed border-gray-100">
                    <span className="text-rose-500 font-bold block text-[10px] uppercase">⚠️ SOS / Emergency Contact Address</span>
                    <div className="flex justify-between items-center mt-1">
                      <div>
                        <span className="font-bold text-gray-800 block text-xs">{selectedViewStudent.emergencyName || 'N/A'}</span>
                        <span className="text-[10px] text-gray-400 block">Relation: {selectedViewStudent.emergencyRelation || 'N/A'}</span>
                      </div>
                      <span className="font-black text-rose-600 font-mono text-xs bg-rose-50 border border-rose-100 px-2.5 py-1 rounded-lg">
                        {selectedViewStudent.emergencyMobile || 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 3: CORE EDUCATION & DETAILED ALLOCATION */}
              <div className="border border-gray-100 rounded-xl p-3.5 bg-white">
                <h6 className="font-black text-[11px] text-[#1A1A2E] uppercase tracking-wider mb-2.5 pb-1 border-b border-gray-50 flex items-center justify-between">
                  <span>3. Academic Details & Room Allocations</span>
                  <span className="text-[9px] font-black uppercase text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                    🏢 Room Allotment Highlight
                  </span>
                </h6>
                <div className="grid grid-cols-2 gap-3">
                  {/* Highlighted Room Number in its place */}
                  <div className="p-2.5 bg-amber-50/90 border-2 border-amber-300 rounded-xl">
                    <span className="text-amber-800 font-extrabold block text-[10px] uppercase">🏢 Assigned Room Number</span>
                    <span className={`text-base font-black font-mono block mt-0.5 ${selectedViewStudent.room && selectedViewStudent.room !== 'Unassigned' && selectedViewStudent.room !== 'Pending' ? 'text-gray-900' : 'text-amber-700'}`}>
                      {selectedViewStudent.room && selectedViewStudent.room !== 'Unassigned' && selectedViewStudent.room !== 'Pending' ? `Room ${selectedViewStudent.room}` : '⚠️ Unassigned'}
                    </span>
                    <span className="text-[9px] text-amber-700 font-bold block mt-0.5">कमरा संख्या आवंटन</span>
                  </div>

                  {/* Bed and Sharing */}
                  <div className="p-2.5 bg-amber-50/50 border border-amber-200 rounded-xl">
                    <span className="text-amber-800 font-extrabold block text-[10px] uppercase">🛏️ Bed & Sharing</span>
                    <span className="text-sm font-black text-gray-900 font-mono block mt-0.5">
                      {selectedViewStudent.bedNumber ? `Bed ${selectedViewStudent.bedNumber}` : 'Bed: Standard'} ({selectedViewStudent.sharing} Sharing)
                    </span>
                    <span className="text-[9px] text-gray-500 block mt-0.5">{selectedViewStudent.floor ? `${selectedViewStudent.floor} Floor` : 'Floor Assigned'}</span>
                  </div>

                  {selectedViewStudent.washroomType && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[10px]">Washroom Type</span>
                      <span className="font-bold text-gray-800">{selectedViewStudent.washroomType}</span>
                    </div>
                  )}
                  {selectedViewStudent.acType && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[10px]">Room Cooling</span>
                      <span className="font-bold text-gray-800">{selectedViewStudent.acType}</span>
                    </div>
                  )}
                  {selectedViewStudent.collegeName && (
                    <div className="col-span-2 pt-2 border-t border-dashed border-gray-100">
                      <span className="text-gray-400 font-semibold block text-[10px]">College Name & Course</span>
                      <p className="font-bold text-gray-850 text-xs mt-0.5">{selectedViewStudent.collegeName} ({selectedViewStudent.courseName || 'N/A'})</p>
                      <span className="text-[10px] text-gray-500 block">Sem: {selectedViewStudent.semesterYear || 'N/A'} | ID: {selectedViewStudent.collegeId || 'N/A'}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 4: STAY & FINANCIAL BREAKDOWN ADMISSION DETAILS */}
              <div className="border border-gray-100 rounded-xl p-3.5 bg-white">
                <h6 className="font-black text-[11px] text-[#1A1A2E] uppercase tracking-wider mb-2.5 pb-1 border-b border-gray-50 flex items-center justify-between">
                  <span>4. Stay Terms & Billing Calculations</span>
                  <span className="text-[9px] font-black uppercase text-indigo-800 bg-indigo-100 px-2 py-0.5 rounded border border-indigo-300">
                    📅 Agreement & Security Highlights
                  </span>
                </h6>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {/* Highlighted Agreement Period in its place */}
                  <div className="col-span-2 sm:col-span-1 p-2.5 bg-indigo-50/80 border-2 border-indigo-300 rounded-xl">
                    <span className="text-indigo-800 font-extrabold block text-[10px] uppercase">📅 Agreement Period (अनुबंध तारीख)</span>
                    <div className="text-xs font-black text-gray-900 font-mono mt-0.5">
                      {selectedViewStudent.agreementStartDate ? selectedViewStudent.agreementStartDate : '⚠️ Start Date Pending'}
                    </div>
                    <span className="text-[9px] text-gray-500 block mt-0.5">
                      End: {selectedViewStudent.agreementEndDate || 'Not set'}
                    </span>
                  </div>

                  {/* Highlighted Security Deposit in its place */}
                  <div className="col-span-2 sm:col-span-1 p-2.5 bg-orange-50/90 border-2 border-orange-400 rounded-xl">
                    <span className="text-[#FF6B35] font-extrabold block text-[10px] uppercase">🛡️ Security Amount (धरोहर राशि)</span>
                    <span className="text-sm sm:text-base font-black text-gray-900 font-mono block mt-0.5">
                      ₹{(selectedViewStudent.securityDeposit || 0).toLocaleString('en-IN')}
                    </span>
                    <span className="text-[9px] text-orange-700 block mt-0.5">धरोहर राशि (Refundable)</span>
                  </div>

                  {/* Highlighted Registration Status in its place */}
                  <div className="col-span-2 sm:col-span-1 p-2.5 bg-emerald-50/80 border-2 border-emerald-300 rounded-xl">
                    <span className="text-emerald-800 font-extrabold block text-[10px] uppercase">🏷️ Registration Status (एडमिशन स्थिति)</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-black uppercase ${
                        selectedViewStudent.status === 'Active' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                        selectedViewStudent.status === 'Notice' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                        'bg-rose-100 text-rose-800 border border-rose-300'
                      }`}>
                        {selectedViewStudent.status || 'Active'}
                      </span>
                    </div>
                    <span className="text-[9px] text-emerald-700 block mt-0.5">प्रवेश स्थिति (Current Status)</span>
                  </div>

                  {selectedViewStudent.noticePeriod && (
                    <div className="col-span-2 sm:col-span-1 p-2.5 bg-gray-50 border border-gray-200 rounded-xl">
                      <span className="text-gray-400 font-semibold block text-[9px] uppercase">Notice Period</span>
                      <span className="font-bold text-gray-800">{selectedViewStudent.noticePeriod}</span>
                    </div>
                  )}
                  {selectedViewStudent.feePlan && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[9px] uppercase">Assigned Plan Term</span>
                      <span className="font-bold text-[#FF6B35] font-mono">{selectedViewStudent.feePlan} ({selectedViewStudent.monthsCount || 1} mo)</span>
                    </div>
                  )}
                  {selectedViewStudent.paymentMode && (
                    <div>
                      <span className="text-gray-400 font-semibold block text-[9px] uppercase">Payment Mode</span>
                      <span className="font-bold text-gray-800">{selectedViewStudent.paymentMode} ({selectedViewStudent.installmentType || 'One-Time'})</span>
                    </div>
                  )}
                  {selectedViewStudent.transactionId && (
                    <div className="col-span-2">
                      <span className="text-gray-400 font-semibold block text-[9px] uppercase">Txn ID / Ref</span>
                      <span className="font-bold text-gray-700 font-mono text-[11px] bg-gray-50 border border-gray-100 px-2 py-0.5 rounded-lg">{selectedViewStudent.transactionId}</span>
                    </div>
                  )}

                  {/* Complete Billing Breakdown */}
                  <div className="col-span-2 bg-gray-50/70 p-3 rounded-xl border border-gray-150 text-[11px] space-y-1 mt-1">
                    <span className="font-black uppercase text-[9px] tracking-wider text-gray-400 block mb-1">Fee Charges Breakdown</span>
                    <div className="flex justify-between">
                      <span>Monthly Base Rent:</span>
                      <span className="font-bold">₹{selectedViewStudent.fee.toLocaleString('en-IN')}</span>
                    </div>
                    {selectedViewStudent.monthsCount && selectedViewStudent.monthsCount > 1 && (
                      <div className="flex justify-between">
                        <span>Total months calculated ({selectedViewStudent.monthsCount} mo):</span>
                        <span className="font-bold">₹{((selectedViewStudent.totalRent || (selectedViewStudent.fee * selectedViewStudent.monthsCount))).toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    {selectedViewStudent.discount ? (
                      <div className="flex justify-between text-rose-500">
                        <span>Less: Promotional Discount Offered:</span>
                        <span className="font-bold">-₹{selectedViewStudent.discount.toLocaleString('en-IN')}</span>
                      </div>
                    ) : null}
                    {selectedViewStudent.securityDeposit ? (
                      <div className="flex justify-between">
                        <span>Add: Security Deposit (Refundable):</span>
                        <span className="font-bold">₹{selectedViewStudent.securityDeposit.toLocaleString('en-IN')}</span>
                      </div>
                    ) : null}
                    {selectedViewStudent.electricityCharges ? (
                      <div className="flex justify-between">
                        <span>Add: Electricity Security Advance:</span>
                        <span className="font-bold">₹{selectedViewStudent.electricityCharges.toLocaleString('en-IN')}</span>
                      </div>
                    ) : null}
                    {selectedViewStudent.otherCharges ? (
                      <div className="flex justify-between">
                        <span>Add: Allied Services Charges:</span>
                        <span className="font-bold">₹{selectedViewStudent.otherCharges.toLocaleString('en-IN')}</span>
                      </div>
                    ) : null}
                    <div className="flex justify-between pt-1.5 border-t border-dashed border-gray-250 font-bold text-gray-800 text-xs balance-line">
                      <span>Final Net Billing Amount:</span>
                      <span className="font-extrabold text-[#FF6B35]">₹{(selectedViewStudent.finalPayableAmount || selectedViewStudent.fee).toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Complete Address Details */}
              {selectedViewStudent.address && (
                <div className="border border-gray-100 rounded-xl p-3.5 bg-white">
                  <h6 className="font-black text-[11px] text-[#1A1A2E] uppercase tracking-wider mb-2.5 pb-1 border-b border-gray-50">
                    5. Full Address Sheet
                  </h6>
                  <p className="text-[11px] sm:text-xs text-gray-600 leading-relaxed whitespace-pre-line">{selectedViewStudent.address}</p>
                </div>
              )}

              {/* Hostel Inventory & Amenities Issued (सामान वितरण रिकॉर्ड) */}
              <div className="border border-gray-100 rounded-xl p-3.5 bg-white shadow-xs">
                <h6 className="font-black text-[11px] text-[#FF6B35] uppercase tracking-wider mb-2.5 pb-1 border-b border-gray-50 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" /> Distributed Amenities Records (वितरित हॉस्टल सामान सूची)
                </h6>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                  <div className={`p-2.5 rounded-lg border flex items-center justify-between ${selectedViewStudent.itemThali ? 'bg-emerald-50/60 border-emerald-200 text-emerald-800' : 'bg-gray-55 border-gray-100 text-gray-400 bg-gray-50'}`}>
                    <span className="font-bold">Steel Plate (थाली)</span>
                    <span className="font-black text-[10px] uppercase">{selectedViewStudent.itemThali ? '✓ Issued' : '✗ Pending'}</span>
                  </div>
                  <div className={`p-2.5 rounded-lg border flex items-center justify-between ${selectedViewStudent.itemNasteKiPalet ? 'bg-emerald-50/60 border-emerald-200 text-emerald-800' : 'bg-gray-55 border-gray-100 text-gray-400 bg-gray-50'}`}>
                    <span className="font-bold">Snack Plate (नाश्ता प्लेट)</span>
                    <span className="font-black text-[10px] uppercase">{selectedViewStudent.itemNasteKiPalet ? '✓ Issued' : '✗ Pending'}</span>
                  </div>
                  <div className={`p-2.5 rounded-lg border flex items-center justify-between ${selectedViewStudent.itemChayeKaGilas ? 'bg-emerald-50/60 border-emerald-200 text-emerald-800' : 'bg-gray-55 border-gray-100 text-gray-400 bg-gray-50'}`}>
                    <span className="font-bold">Tea Glass (चाय गिलास)</span>
                    <span className="font-black text-[10px] uppercase">{selectedViewStudent.itemChayeKaGilas ? '✓ Issued' : '✗ Pending'}</span>
                  </div>
                  <div className={`p-2.5 rounded-lg border flex items-center justify-between ${selectedViewStudent.itemBdaGilas ? 'bg-emerald-50/60 border-emerald-200 text-emerald-800' : 'bg-gray-55 border-gray-100 text-gray-400 bg-gray-50'}`}>
                    <span className="font-bold">Water Glass (बड़ा गिलास)</span>
                    <span className="font-black text-[10px] uppercase">{selectedViewStudent.itemBdaGilas ? '✓ Issued' : '✗ Pending'}</span>
                  </div>
                  <div className={`p-2.5 rounded-lg border flex items-center justify-between ${selectedViewStudent.itemChamch ? 'bg-emerald-50/60 border-emerald-200 text-emerald-800' : 'bg-gray-55 border-gray-100 text-gray-400 bg-gray-50'}`}>
                    <span className="font-bold">Spoon (चम्मच)</span>
                    <span className="font-black text-[10px] uppercase">{selectedViewStudent.itemChamch ? '✓ Issued' : '✗ Pending'}</span>
                  </div>
                  <div className={`p-2.5 rounded-lg border flex items-center justify-between ${selectedViewStudent.itemBedsheet ? 'bg-emerald-50/60 border-emerald-200 text-emerald-800' : 'bg-gray-55 border-gray-100 text-gray-400 bg-gray-50'}`}>
                    <span className="font-bold">Bedsheet (बेडशीट)</span>
                    <span className="font-black text-[10px] uppercase">{selectedViewStudent.itemBedsheet ? '✓ Issued' : '✗ Pending'}</span>
                  </div>
                </div>
              </div>

              {/* Uploaded Digital Documents & Verification Actions (दस्तावेज़ और सत्यापन) */}
              <div className="border border-gray-100 rounded-xl p-3.5 bg-white shadow-xs">
                <h6 className="font-black text-[11px] text-[#1A1A2E] uppercase tracking-wider mb-2.5 pb-1 border-b border-gray-50 flex items-center gap-1.5 justify-between">
                  <span className="flex items-center gap-1.5">📁 Uploaded Digital Documents (दस्तावेज़)</span>
                  <span className="text-[9px] text-[#FF6B35] lowercase font-normal">click thumbnail to see fullscreen / click to download</span>
                </h6>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'Police Verification Form', key: 'policeVerification', file: 'police_verification' },
                    { label: 'Hostel Registration Form', key: 'hostelForm', file: 'hostel_form' },
                    { label: 'Agreement Contract Doc', key: 'agreementDoc', file: 'agreement_contract' },
                    { label: 'Student Aadhaar (Front Side) *', key: 'studentAadhaarDocFront', fallbackKey: 'studentAadhaarDoc', file: 'student_aadhaar_front' },
                    { label: 'Student Aadhaar (Back Side) * [अनिवार्य]', key: 'studentAadhaarDocBack', file: 'student_aadhaar_back' },
                    { label: 'Father / Parent Aadhaar Card', key: 'fatherAadhaarDoc', file: 'father_aadhaar' },
                  ].map(doc => {
                    const rawDoc = (selectedViewStudent as any)[doc.key] || (doc.fallbackKey ? (selectedViewStudent as any)[doc.fallbackKey] : undefined);
                    const hasDoc = rawDoc && rawDoc.startsWith('data:');
                    return (
                      <div key={doc.key} className="p-3 bg-gray-50/70 border border-gray-150 rounded-xl flex items-center justify-between gap-3">
                        <div className="flex gap-2 items-center flex-1 min-w-0">
                          {hasDoc ? (
                            <div className="w-10 h-10 rounded-lg overflow-hidden border border-gray-200 flex-shrink-0 bg-white">
                              <img src={rawDoc} alt={doc.label} className="w-full h-full object-cover cursor-pointer hover:scale-110 transition duration-150" onClick={() => {
                                setDocViewerData(rawDoc);
                                setDocViewerTitle(`${selectedViewStudent.name}'s ${doc.label}`);
                                setDocViewerOpen(true);
                              }} referrerPolicy="no-referrer" />
                            </div>
                          ) : (
                            <div className="w-10 h-10 bg-gray-200 text-gray-400 rounded-lg flex items-center justify-center text-[9px] font-black flex-shrink-0">
                              N/A
                            </div>
                          )}
                          <div className="truncate">
                            <span className="font-bold text-gray-700 block text-[10px] truncate">{doc.label}</span>
                            <span className={`text-[8px] font-extrabold uppercase ${hasDoc ? 'text-emerald-600' : 'text-amber-600'}`}>
                              {hasDoc ? 'Digital Copy Received' : 'Pending Submission'}
                            </span>
                          </div>
                        </div>
                        {hasDoc && (
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => {
                                const matches = rawDoc.match(/^data:(image\/[a-z]+|pdf|application\/[a-z\-]+);base64,/);
                                const ext = matches ? matches[1].split('/')[1] || 'png' : 'png';
                                const filename = `${selectedViewStudent.name.replace(/\s+/g, '_')}_${doc.file}.${ext}`;
                                downloadBase64File(rawDoc, filename);
                              }}
                              className="p-1.5 bg-white border border-gray-250 text-gray-650 rounded-lg hover:bg-gray-100 hover:text-black transition cursor-pointer"
                              title="Download Doc Proof"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                             <button
                              onClick={() => {
                                setDocViewerData(rawDoc);
                                setDocViewerTitle(`${selectedViewStudent.name}'s ${doc.label}`);
                                setDocViewerOpen(true);
                              }}
                              className="p-1.5 bg-white border border-gray-250 text-gray-650 rounded-lg hover:bg-gray-100 hover:text-black transition cursor-pointer"
                              title="See Doc Fullscreen"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                printBase64File(rawDoc, `${selectedViewStudent.name || 'Student'}'s ${doc.label}`);
                              }}
                              className="p-1.5 bg-[#FF6B35] text-white rounded-lg hover:bg-orange-600 transition cursor-pointer"
                              title="Print Document Proof"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-gray-100 flex items-center justify-end sticky bottom-0 bg-white z-10 pb-1">
              <button
                onClick={() => setSelectedViewStudent(null)}
                className="px-5 py-2.5 bg-gradient-to-r from-[#1A1A2E] to-[#0F3460] text-white font-bold rounded-xl text-xs sm:text-sm cursor-pointer hover:shadow-lg transition active:scale-95"
              >
                Close Profile Card
              </button>
            </div>
          </div>
        )}
      </Modal>

      <DocumentViewer
        isOpen={docViewerOpen}
        onClose={() => setDocViewerOpen(false)}
        documentData={docViewerData}
        title={docViewerTitle}
      />

    </div>
  );
}

// Compact WhatsApp SVG icon wrapper because of standard lucide limits
function MessageSquareChat(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" {...props}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.593-.487-.51-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.458 5.705 1.459h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}
