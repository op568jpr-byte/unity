import { Student, Payment, isSecurityDepositPayment } from '../types';

export interface StudentDueBreakdown {
  totalFeeExpected: number;
  totalSecurityExpected: number;
  feePaid: number;
  securityPaid: number;
  feeDue: number;
  securityDue: number;
  totalDue: number;
  hasSecurity: boolean;
  isSecurityFullyPaid: boolean;
}

/**
 * Calculates a clean, accurate separation between Hostel Fee Due and Security Deposit Due.
 * Prevents security deposit from subtracting twice or showing misleading "Security Slip Issued" labels.
 */
export function calculateStudentDues(student: Student, payments: Payment[] = []): StudentDueBreakdown {
  if (!student) {
    return {
      totalFeeExpected: 0,
      totalSecurityExpected: 0,
      feePaid: 0,
      securityPaid: 0,
      feeDue: 0,
      securityDue: 0,
      totalDue: 0,
      hasSecurity: false,
      isSecurityFullyPaid: false
    };
  }

  const totalSecurityExpected = Math.max(0, Number(student.securityDeposit) || 0);
  const hasSecurity = totalSecurityExpected > 0;

  // Determine total hostel fee contract expected (excluding refundable security deposit)
  let totalFeeExpected = 0;
  if (typeof student.finalPayableAmount === 'number' && student.finalPayableAmount > 0) {
    totalFeeExpected = Math.max(0, student.finalPayableAmount - totalSecurityExpected);
  } else if (typeof student.yearlyTotalFee === 'number' && student.yearlyTotalFee > 0) {
    const disc = Number(student.discount) || 0;
    const elec = Number(student.electricityCharges) || 0;
    const oth = Number(student.otherCharges) || 0;
    totalFeeExpected = Math.max(0, student.yearlyTotalFee - disc + elec + oth);
  } else {
    totalFeeExpected = Math.max(0, Number(student.fee) || 0);
  }

  // Filter payments belonging to this student
  const studentPayments = (payments || []).filter(
    p => Number(p.studentId) === Number(student.id)
  );

  let securityPaid = 0;
  let feePaid = 0;

  if (studentPayments.length > 0) {
    studentPayments.forEach(p => {
      const amt = Number(p.amount) || 0;
      if (isSecurityDepositPayment(p)) {
        securityPaid += amt;
      } else {
        feePaid += amt;
      }
    });
  } else {
    // Fallback if payments collection is empty or student only has aggregate paid amount
    const aggPaid = Math.max(0, Number(student.paid) || 0);
    // If student has an explicit due recorded
    if (typeof student.due === 'number') {
      const remainingTotalDue = Math.max(0, student.due);
      // If remaining total due is less than total expected, determine if security is paid
      const totalContract = totalFeeExpected + totalSecurityExpected;
      const totalPaidCalc = Math.max(aggPaid, totalContract - remainingTotalDue);
      
      // If payment exceeds fee expected, excess covers security
      if (totalPaidCalc >= totalFeeExpected) {
        feePaid = totalFeeExpected;
        securityPaid = Math.min(totalSecurityExpected, totalPaidCalc - totalFeeExpected);
      } else {
        feePaid = totalPaidCalc;
        securityPaid = 0;
      }
    } else {
      feePaid = Math.min(totalFeeExpected, aggPaid);
      securityPaid = Math.min(totalSecurityExpected, Math.max(0, aggPaid - totalFeeExpected));
    }
  }

  const feeDue = Math.max(0, totalFeeExpected - feePaid);
  const securityDue = hasSecurity ? Math.max(0, totalSecurityExpected - securityPaid) : 0;
  const isSecurityFullyPaid = hasSecurity && securityPaid >= totalSecurityExpected;
  const totalDue = feeDue + securityDue;

  return {
    totalFeeExpected,
    totalSecurityExpected,
    feePaid,
    securityPaid,
    feeDue,
    securityDue,
    totalDue,
    hasSecurity,
    isSecurityFullyPaid
  };
}
