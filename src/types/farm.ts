export interface Farm {
  id: string;
  name: string;
  code?: string;
  location: string;
  description?: string;
  capacity: number;
  currentBirds: number;
  shedsCount: number;
  manager: string;
  temperature: number;
  humidity: number;
}

export interface Flock {
  id: string;
  farmId: string;
  farmName?: string;
  name: string;
  shedNumber?: string;
  breed?: string;
  purpose?: 'Layers' | 'Broilers' | 'Breeders';
  initialCount: number;
  currentCount: number;
  ageWeeks: number;
  startDate: string;
  status: 'Active' | 'Culled' | 'Completed' | 'Inactive';
  mortality?: number;
  targetFCR?: number;
  cost?: number;
  notes?: string;
  updatedAt?: string;
}

export interface EggProduction {
  id: string;
  flockId: string;
  flockName: string;
  date: string;
  morningEggs: number;
  eveningEggs: number;
  totalEggs: number;
  damagedEggs: number;
  cleanTrays: number; // 30 eggs per tray
  layingRatePercent: number;
  cartons?: number;
  looseEggs?: number;
  eggGrade?: string;
  avgWeightGrams?: number;
  damageType?: string;
  packagingType?: string;
  notes?: string;
}

export interface MortalityLog {
  id: string;
  flockId: string;
  flockName: string;
  date: string;
  count: number;
  cause: string;
  symptoms?: string;
  recordedBy: string;
}

export interface VaccineLog {
  id: string;
  flockId: string;
  flockName?: string;
  vaccineName: string;
  scheduledWeek: number;
  scheduledDate?: string;
  administeredDate?: string;
  status: 'Scheduled' | 'Completed' | 'Overdue';
  method: 'Drinking Water' | 'Eye Drop' | 'Injection' | 'Spray' | 'Wing Web' | 'Subcutaneous' | string;
  vetNotes?: string;
  dosage?: string;
  batchNumber?: string;
}

export interface FeedConsumption {
  id: string;
  flockId: string;
  flockName: string;
  date: string;
  feedType: string;
  feedQuantityKg: number;
  gramsPerBird: number;
  waterIntakeLiters: number;
  fcrEstimate: number;
  bags?: number;
  challanNo?: string;
  notes?: string;
  trackingId?: number;
  amount?: number;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: 'Feed' | 'Medicine' | 'Vaccine' | 'Packaging' | 'Equipment';
  quantity: number;
  unit: string;
  minAlertThreshold: number;
  costPerUnit: number;
  location: string;
  lastUpdated: string;
}

export interface FinancialRecord {
  id: string;
  type: 'Income' | 'Expense';
  category: string;
  amount: number;
  date: string;
  rawDate?: string;
  referenceNo: string;
  description: string;
  status: 'Paid' | 'Pending';
  trackingId?: number | string;
  flockId?: string | number;
  flockName?: string;
  flock?: string;
  challanNo?: string;
  head?: string;
  notes?: string;
  paymentMethod?: string;
  receiptNumber?: string;
  attachment?: string | null;
  attachmentName?: string | null;
  expenseCost?: number;
  totalAmount?: number;
  quantity?: number;
  unitPrice?: number;
  onlinePayment?: number;
  cashPayment?: number;
  vehicleNumber?: string;
  partyName?: string;
  cartons?: number;
  trays?: number;
  looseEggs?: number;
  bankId?: string;
  bankName?: string;
  isGift?: boolean;
  isLooseSale?: boolean;
  isStockLinked?: boolean;
  linkedStockId?: number | string;
  linkedStockHead?: string;
  linkedStockType?: string;
  linkedStockQuantity?: number;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  openingBalance: number;
  openingDate: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Worker {
  id: string;
  name: string;
  role: string;
  farmAssigned: string;
  flockId?: string;
  flockName?: string;
  monthlySalary: number;
  advanceBalance?: number;
  phone: string;
  status: 'Active' | 'On Leave';
  joinedDate: string;
  notes?: string;
  checkInTime?: string;
  checkOutTime?: string;
  shift?: string;
  shiftHours?: number;
  attendanceStatus?: 'Present' | 'Late' | 'On Leave' | 'Absent';
}

export interface SalaryDisbursal {
  id: string;
  employeeName: string;
  designation: string;
  flockId: string;
  flockName: string;
  basicSalary: number;
  advanceDeducted: number;
  allowanceBonus?: number;
  penaltyDeduction?: number;
  netSalaryPaid: number;
  totalSalary: number; // Gross salary
  paymentDate: string;
  paymentMethod: 'Cash' | 'Bank Transfer' | 'Cheque';
  status: 'Paid' | 'Pending';
  remarks?: string;
  challanNo?: string;
  month?: string;
}

export interface AdvanceSalaryRecord {
  id: string;
  employeeName: string;
  designation: string;
  flockId: string;
  flockName: string;
  advanceAmount: number;
  date: string;
  challanNo?: string;
  repaymentStatus: 'Deducted' | 'Pending' | 'Partially Deducted';
  deductedAmount: number;
  remainingBalance: number;
  remarks?: string;
}

export interface StaffAttendanceLog {
  id: string;
  workerId: string;
  workerName: string;
  role: string;
  flockId: string;
  flockName: string;
  date: string; // YYYY-MM-DD
  shift: string;
  checkInTime: string;
  checkOutTime: string;
  hoursWorked: number;
  overtimeHours?: number;
  status: 'Present' | 'Late' | 'Half Day' | 'On Leave' | 'Absent';
  adminNotes?: string;
  loggedBy?: string;
  updatedAt?: string;
}

export interface PowerConsumptionRecord {
  id: string;
  trackingId?: number;
  flockId: string;
  flockName: string;
  date: string; // YYYY-MM-DD
  solarProducedUnits: number;
  solarConsumedUnits: number;
  gridConsumedUnits: number;
  unitRatePkr: number; // solar unit rate (default Rs. 35)
  solarUnitRatePkr?: number;
  gridUnitRatePkr?: number; // main grid unit rate (default Rs. 60)
  dieselPurchasedLiters: number;
  dieselConsumedLiters: number;
  dieselRatePerLiter: number;
  dieselPurchaseCost: number;
  referenceNo?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface FeedDistributor {
  id: string;
  name: string;
  accountCode?: string;
  accountTitle?: string;
  contactPerson?: string;
  phone?: string;
  address?: string;
  flockId?: string;
  flockName?: string;
  openingBalance: number;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type FeedLedgerEntryType =
  | 'credit_purchase'
  | 'cash_purchase'
  | 'payment'
  | 'freight'
  | 'adjustment';

export type FeedPaymentBasis = 'Credit' | 'Cash' | 'Payment';

export interface FeedLedgerEntry {
  id: string;
  trackingId?: number;
  srNo?: number;
  distributorId: string;
  distributorName: string;
  flockId: string;
  flockName: string;
  date: string; // YYYY-MM-DD
  voucherNo: string;
  vehicleNo?: string;
  entryType: FeedLedgerEntryType;
  paymentBasis: FeedPaymentBasis;
  description: string;
  subParty?: string;
  qty: number;
  rate: number;
  amount: number;
  discount: number;
  freight: number;
  addition: number;
  debit: number;
  credit: number;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PartnerProfile {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  sharePercent?: number;
  initialInvestment: number;
  openingDate: string; // YYYY-MM-DD
  status: 'Active' | 'Inactive';
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PartnerLedgerEntryType = 'cash_in' | 'cash_out';

export interface PartnerLedgerEntry {
  id: string;
  trackingId?: number;
  partnerId: string;
  partnerName: string;
  date: string; // YYYY-MM-DD
  entryType: PartnerLedgerEntryType; // cash_in = partner paid to business, cash_out = cash received by partner
  amount: number;
  paymentMode: 'Cash' | 'Bank Transfer' | 'Cheque' | 'Online' | string;
  bankName?: string;
  voucherNo?: string;
  description: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}


