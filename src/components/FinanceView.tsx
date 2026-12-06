import React, { useState, useMemo, useEffect } from 'react';
import {
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
  Plus,
  CheckCircle,
  TrendingUp,
  X,
  CreditCard,
  Building2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Tag,
  Layers,
  Layers2,
  Filter,
  Paperclip,
  FileText,
  UploadCloud,
  Download,
  Trash2,
  BarChart2,
  Calendar,
  Info,
  Wheat,
  Edit,
  Eye,
  CheckCircle2,
  Landmark,
  Package,
  AlertTriangle,
  Boxes,
  Gift,
  Egg,
} from 'lucide-react';
import { FinancialRecord, BankAccount, Flock, EggProduction } from '../types/farm.ts';
import { BankFormModal } from './BankFormModal.tsx';
import {
  EXPENSE_HEADS_21,
  unitWiseExpenseSummary,
  liveExpenseBreakdown,
} from '../data/liveExpenses.ts';
import {
  SALES_SUMMARY,
  liveSalesBreakdown,
  unitWiseSalesSummary,
} from '../data/liveSales.ts';
import { getInitialUrlFilters } from '../utils/urlFilters.ts';
import {
  isGiftSaleRecord,
  isLooseEggSaleRecord,
  sumLooseEggsSold,
  matchesUnitScope,
} from '../utils/eggSales.ts';
import { downloadRecordsCSV, downloadRecordsPDF } from '../utils/exportRecords.ts';
import { readAttachmentWithCompression } from '../utils/imageCompress.ts';
import {
  StatCard,
  PageHeader,
  UIButton,
  UIInput,
  UISelect,
  UITextarea,
  UISearchInput,
  UIFilterBar,
  TableCard,
  DateRangePickerBar,
  DatePreset,
  RecordDetailModal,
} from './ui';

interface FinanceViewProps {
  financials: FinancialRecord[];
  flocks?: Flock[];
  eggProductions?: EggProduction[];
  onAddTransaction: (record: FinancialRecord) => Promise<void> | void;
  onEditTransaction?: (updated: FinancialRecord) => Promise<void> | void;
  onDeleteTransaction?: (record: FinancialRecord) => Promise<void> | void;
  canEdit?: boolean;
  canDelete?: boolean;
  defaultType?: 'all' | 'Income' | 'Expense';
  bankAccounts?: BankAccount[];
  onAddBank?: (bank: BankAccount) => Promise<void> | void;
  onNavigateToStocks?: (head?: string, unit?: string) => void;
}

const ALL_EXPENSE_HEADS = Array.from(new Set([...EXPENSE_HEADS_21, 'EQUIPMENT']));

export const FinanceView: React.FC<FinanceViewProps> = ({
  financials,
  flocks = [],
  eggProductions = [],
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
  canEdit = true,
  canDelete = true,
  defaultType = 'all',
  bankAccounts = [],
  onAddBank,
  onNavigateToStocks,
}) => {
  const getTodayDateStr = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const latestDate = useMemo(() => {
    return financials[0]?.date || getTodayDateStr();
  }, [financials]);

  const initialUrlFilters = useMemo(() => getInitialUrlFilters(), []);
  const [showModal, setShowModal] = useState(false);
  const [showGiftDetailsModal, setShowGiftDetailsModal] = useState(false);
  const [giftModalSearch, setGiftModalSearch] = useState('');
  const [editingTx, setEditingTx] = useState<FinancialRecord | null>(null);
  const [viewingTx, setViewingTx] = useState<FinancialRecord | null>(null);
  const [stockGuardModal, setStockGuardModal] = useState<{
    action: 'edit' | 'delete';
    record: FinancialRecord;
  } | null>(null);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | 'Income' | 'Expense'>(defaultType);
  const [selectedUnit, setSelectedUnit] = useState<string>(() => initialUrlFilters.unit);
  const [selectedHead, setSelectedHead] = useState<string>(() => initialUrlFilters.head);
  const [fromDate, setFromDate] = useState(() => initialUrlFilters.from);
  const [toDate, setToDate] = useState(() => initialUrlFilters.to);
  const [preset, setPreset] = useState<DatePreset>(() => (initialUrlFilters.hasDateRange ? 'custom' : 'all'));
  const [showAllHeads, setShowAllHeads] = useState(false);

  // Interactive Revenue Graph States (Monthly vs Weekly)
  const [revenueGraphMode, setRevenueGraphMode] = useState<'monthly' | 'weekly'>('monthly');
  const [hoveredRevenueIndex, setHoveredRevenueIndex] = useState<number | null>(null);

  // Interactive Expense Graph States (Monthly vs Weekly)
  const [expenseGraphMode, setExpenseGraphMode] = useState<'monthly' | 'weekly'>('monthly');
  const [hoveredExpenseIndex, setHoveredExpenseIndex] = useState<number | null>(null);

  // Pagination State - 10 records per page as requested
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [jumpPageInput, setJumpPageInput] = useState('');

  // Synchronize if defaultType changes from navigation
  useEffect(() => {
    setSelectedType(defaultType);
    const nextTxType = defaultType === 'Expense' ? 'Expense' : 'Income';
    setNewRecord((prev) => ({
      ...prev,
      type: nextTxType,
      head: nextTxType === 'Income' ? 'EGG' : 'FEED',
      cartons: 0,
      trays: 0,
      looseEggs: 0,
      unitPrice: 0,
      amount: nextTxType === 'Income' ? 0 : 150000,
      paymentMode: 'Split',
      onlineAmount: 0,
      cashAmount: 0,
    }));
    setPricingDriver('amount');
  }, [defaultType]);

  // Reset to first page whenever any filter or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedType, selectedUnit, selectedHead, fromDate, toDate, preset, pageSize]);

  const handlePresetChange = (selectedPreset: DatePreset) => {
    setPreset(selectedPreset);
    if (selectedPreset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (selectedPreset === 'today') {
      const todayStr = getTodayDateStr();
      setFromDate(todayStr);
      setToDate(todayStr);
    } else if (selectedPreset === '30d') {
      const todayStr = getTodayDateStr();
      const ref = new Date(todayStr);
      const prior = new Date(ref);
      prior.setDate(prior.getDate() - 30);
      setFromDate(prior.toISOString().split('T')[0]);
      setToDate(todayStr);
    }
  };

  const handleReset = () => {
    setFromDate('');
    setToDate('');
    setPreset('all');
    setSearchTerm('');
    setSelectedUnit('all');
    setSelectedHead('all');
    setCurrentPage(1);
  };

  const [showQuickBankModal, setShowQuickBankModal] = useState(false);

  const [pricingDriver, setPricingDriver] = useState<'amount' | 'price'>('amount');
  const [saleMode, setSaleMode] = useState<'actual' | 'loose' | 'gift'>('actual');

  const [newRecord, setNewRecord] = useState<{
    date: string;
    type: 'Income' | 'Expense';
    head: string;
    flockName: string;
    flockId: number;
    cartons: number | '';
    trays: number | '';
    looseEggs: number | '';
    otherQty: number | '';
    unitPrice: number | '';
    amount: number | '';
    partyName: string;
    vehicleNumber: string;
    paymentMode: 'Split' | 'Online' | 'Cash';
    onlineAmount: number | '';
    cashAmount: number | '';
    bankId: string;
    referenceNo: string;
    challanNo: string;
    description: string;
  }>({
    date: getTodayDateStr(),
    type: defaultType === 'Expense' ? 'Expense' : 'Income',
    head: defaultType === 'Expense' ? '' : 'EGG',
    flockName: '',
    flockId: 8,
    cartons: 0,
    trays: 0,
    looseEggs: 0,
    otherQty: 0,
    unitPrice: 0,
    amount: 0,
    partyName: '',
    vehicleNumber: '',
    paymentMode: 'Split',
    onlineAmount: 0,
    cashAmount: 0,
    bankId: '',
    referenceNo: `INV-${Date.now().toString().slice(-4)}`,
    challanNo: '',
    description: '',
  });

  const [attachmentData, setAttachmentData] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingClientId, setPendingClientId] = useState<string>('');
  const [previewRecord, setPreviewRecord] = useState<FinancialRecord | null>(null);

  const openAddModal = () => {
    const nextTxType = selectedType === 'Expense' ? 'Expense' : 'Income';
    setFormError(null);
    setPricingDriver('amount');
    setSaleMode('actual');
    setPendingClientId(`${nextTxType === 'Income' ? 'inc' : 'exp'}-${Date.now()}`);
    setNewRecord({
      date: getTodayDateStr(),
      type: nextTxType,
      head: nextTxType === 'Income' ? 'EGG' : '',
      flockName: '',
      flockId: 8,
      cartons: 0,
      trays: 0,
      looseEggs: 0,
      otherQty: 0,
      unitPrice: 0,
      amount: 0,
      partyName: '',
      vehicleNumber: '',
      paymentMode: 'Split',
      onlineAmount: 0,
      cashAmount: 0,
      bankId: bankAccounts.length > 0 ? bankAccounts[0].id : '',
      referenceNo: `INV-${Date.now().toString().slice(-4)}`,
      challanNo: '',
      description: '',
    });
    handleRemoveAttachment();
    setShowModal(true);
  };

  const handleAttachmentChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const { name, data } = await readAttachmentWithCompression(file, 3);
      setAttachmentName(name);
      setAttachmentData(data);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to read attachment file.');
    }
  };

  const handleRemoveAttachment = () => {
    setAttachmentName('');
    setAttachmentData(null);
  };

  const isStockSyncedExpense = (fin: FinancialRecord): boolean => {
    if (fin.type !== 'Expense') return false;
    return Boolean(
      fin.isStockLinked ||
        fin.linkedStockId ||
        String(fin.id || '').startsWith('exp-stk-')
    );
  };

  const handleAttemptEditTx = (fin: FinancialRecord) => {
    if (isStockSyncedExpense(fin)) {
      setStockGuardModal({ action: 'edit', record: fin });
      return;
    }
    setEditingTx(fin);
  };

  const handleAttemptDeleteTx = (fin: FinancialRecord) => {
    if (isStockSyncedExpense(fin)) {
      setStockGuardModal({ action: 'delete', record: fin });
      return;
    }
    setConfirmDeleteTxId(fin.id);
  };

  // Filtered dataset
  const filtered = useMemo(() => {
    return financials.filter((fin) => {
      // Search match
      const term = searchTerm.toLowerCase();
      const matchesSearch =
        !searchTerm ||
        (fin.referenceNo && fin.referenceNo.toLowerCase().includes(term)) ||
        (fin.category && fin.category.toLowerCase().includes(term)) ||
        (fin.head && fin.head.toLowerCase().includes(term)) ||
        (fin.partyName && fin.partyName.toLowerCase().includes(term)) ||
        (fin.description && fin.description.toLowerCase().includes(term)) ||
        (fin.notes && fin.notes.toLowerCase().includes(term)) ||
        (fin.challanNo && fin.challanNo.toLowerCase().includes(term)) ||
        (fin.flockName && fin.flockName.toLowerCase().includes(term)) ||
        (fin.trackingId && String(fin.trackingId).includes(term)) ||
        fin.date.includes(term);

      // Type match
      const matchesType = selectedType === 'all' || fin.type === selectedType;

      // Unit match
      const finUnit = fin.flockName || (fin.flockId === 8 || fin.flockId === '8' ? 'Unit 1' : fin.flockId === 9 || fin.flockId === '9' ? 'Unit 2' : fin.flockId === 10 || fin.flockId === '10' ? 'Unit 3' : undefined);
      const matchesUnit =
        selectedUnit === 'all' ||
        finUnit === selectedUnit ||
        (selectedUnit === 'Unit 1' && (fin.flockId === 8 || fin.flockId === '8')) ||
        (selectedUnit === 'Unit 2' && (fin.flockId === 9 || fin.flockId === '9')) ||
        (selectedUnit === 'Unit 3' && (fin.flockId === 10 || fin.flockId === '10'));

      // Head match
      const finHead = fin.head || fin.category;
      const matchesHead =
        selectedHead === 'all' ||
        (selectedHead === 'GIFT'
          ? isGiftSaleRecord(fin)
          : selectedHead === 'LOOSE'
          ? isLooseEggSaleRecord(fin)
          : finHead === selectedHead);

      // Date match
      const matchesFrom = !fromDate || fin.date >= fromDate;
      const matchesTo = !toDate || fin.date <= toDate;

      return matchesSearch && matchesType && matchesUnit && matchesHead && matchesFrom && matchesTo;
    });
  }, [financials, searchTerm, selectedType, selectedUnit, selectedHead, fromDate, toDate]);

  // Aggregated totals across full filtered records
  const totalIncome = useMemo(() => {
    return filtered
      .filter((f) => f.type === 'Income')
      .reduce((acc, curr) => acc + curr.amount, 0);
  }, [filtered]);

  const totalExpense = useMemo(() => {
    return filtered
      .filter((f) => f.type === 'Expense')
      .reduce((acc, curr) => acc + curr.amount, 0);
  }, [filtered]);

  const netMargin = totalIncome - totalExpense;
  const marginPercent = (((totalIncome - totalExpense) / (totalIncome || 1)) * 100).toFixed(1);

  // Sales totals across filtered set
  const totalItemsSold = useMemo(() => {
    return filtered
      .filter((f) => f.type === 'Income')
      .reduce((s, r: any) => s + (r.quantity || 0), 0);
  }, [filtered]);

  const totalOnline = useMemo(() => {
    return filtered
      .filter((f) => f.type === 'Income')
      .reduce((s, r: any) => s + (r.onlinePayment || 0), 0);
  }, [filtered]);

  const totalCash = useMemo(() => {
    return filtered
      .filter((f) => f.type === 'Income')
      .reduce((s, r: any) => s + (r.cashPayment || 0), 0);
  }, [filtered]);

  // Split into Eggs Sold (Regular + Loose + Gifted) vs Other Items Sold (Manure, Bags, Culls, Scrap, etc.)
  const eggSalesData = useMemo(() => {
    const saleRecords = filtered.filter((f) => f.type === 'Income');
    const eggRecords = saleRecords.filter((f) => {
      const head = (f.head || f.category || '').toUpperCase();
      return head.includes('EGG');
    });
    const giftEggRecords = eggRecords.filter(isGiftSaleRecord);
    const looseEggRecords = eggRecords.filter(isLooseEggSaleRecord);
    const regularEggRecords = eggRecords.filter(
      (f) => !isGiftSaleRecord(f) && !isLooseEggSaleRecord(f)
    );
    const otherRecords = saleRecords.filter((f) => {
      const head = (f.head || f.category || '').toUpperCase();
      return !head.includes('EGG');
    });

    const regularEggsSold = regularEggRecords.reduce((acc, curr: any) => {
      if (typeof curr.quantity === 'number' && curr.quantity > 0) return acc + curr.quantity;
      return acc + Math.round((curr.amount || 0) / 18.3);
    }, 0);

    const looseEggsSold = looseEggRecords.reduce((acc, curr: any) => {
      return acc + (typeof curr.quantity === 'number' && curr.quantity > 0 ? curr.quantity : 0);
    }, 0);
    const looseEggRevenue = looseEggRecords.reduce((acc, curr) => acc + (curr.amount || 0), 0);

    const giftedEggs = giftEggRecords.reduce((acc, curr: any) => {
      return acc + (typeof curr.quantity === 'number' && curr.quantity > 0 ? curr.quantity : 0);
    }, 0);

    const paidEggsSold = regularEggsSold + looseEggsSold;
    const totalEggsSoldAndGifted = regularEggsSold + giftedEggs;
    const regularEggRevenue = regularEggRecords.reduce((acc, curr) => acc + (curr.amount || 0), 0);
    const eggRevenue = regularEggRevenue + looseEggRevenue;

    const otherItemsSold = otherRecords.reduce((acc, curr: any) => {
      if (typeof curr.quantity === 'number' && curr.quantity > 0) return acc + curr.quantity;
      return acc + 1;
    }, 0);

    const otherRevenue = otherRecords.reduce((acc, curr) => acc + (curr.amount || 0), 0);
    const avgCartonPrice =
      totalEggsSoldAndGifted > 0
        ? Math.round(regularEggRevenue / (totalEggsSoldAndGifted / 360))
        : looseEggsSold > 0
        ? Math.round(looseEggRevenue / (looseEggsSold / 360))
        : 0;
    const avgLooseEggPrice = looseEggsSold > 0 ? Number((looseEggRevenue / looseEggsSold).toFixed(2)) : 0;

    return {
      totalEggsSold: totalEggsSoldAndGifted,
      totalEggsSoldAndGifted,
      regularEggsSold,
      regularEggCartons: Math.round(regularEggsSold / 360),
      regularEggCount: regularEggRecords.length,
      paidEggsSold,
      paidEggCartons: Math.round(regularEggsSold / 360),
      paidEggCount: regularEggRecords.length + looseEggRecords.length,
      looseEggsSold,
      looseEggRevenue,
      looseEggCount: looseEggRecords.length,
      avgLooseEggPrice,
      giftedEggs,
      giftedCartons: Number((giftedEggs / 360).toFixed(1)),
      giftCount: giftEggRecords.length,
      eggRevenue,
      eggCartons: Math.round(totalEggsSoldAndGifted / 360),
      eggCount: eggRecords.length,
      avgCartonPrice,
      otherItemsSold,
      otherRevenue,
      otherCount: otherRecords.length,
    };
  }, [filtered]);

  const remainingBrokenForSelectedFormUnit = useMemo(() => {
    if (eggProductions.length === 0) return null;
    const scope = newRecord.flockName || 'all';
    const grossBroken = eggProductions
      .filter((e) => matchesUnitScope(e, scope))
      .reduce((sum, e) => sum + (Number(e.damagedEggs ?? (e as any).brokenEggs) || 0), 0);
    const looseSold = sumLooseEggsSold(financials, { selectedUnit: scope });
    return {
      grossBroken,
      looseSold,
      remaining: Math.max(0, grossBroken - looseSold),
    };
  }, [eggProductions, financials, newRecord.flockName]);

  // Gift records for the active unit and date range (used by the Gifted Eggs Details modal)
  const giftDetailsRecords = useMemo(() => {
    const q = giftModalSearch.trim().toLowerCase();
    return financials.filter((fin) => {
      if (!isGiftSaleRecord(fin)) return false;
      const finUnit =
        fin.flockName ||
        (fin.flockId === 8 || fin.flockId === '8'
          ? 'Unit 1'
          : fin.flockId === 9 || fin.flockId === '9'
          ? 'Unit 2'
          : fin.flockId === 10 || fin.flockId === '10'
          ? 'Unit 3'
          : undefined);
      const matchesUnit =
        selectedUnit === 'all' ||
        finUnit === selectedUnit ||
        (selectedUnit === 'Unit 1' && (fin.flockId === 8 || fin.flockId === '8')) ||
        (selectedUnit === 'Unit 2' && (fin.flockId === 9 || fin.flockId === '9')) ||
        (selectedUnit === 'Unit 3' && (fin.flockId === 10 || fin.flockId === '10'));
      const matchesFrom = !fromDate || fin.date >= fromDate;
      const matchesTo = !toDate || fin.date <= toDate;
      if (!matchesUnit || !matchesFrom || !matchesTo) return false;
      if (!q) return true;
      return (
        (fin.partyName && fin.partyName.toLowerCase().includes(q)) ||
        (fin.notes && fin.notes.toLowerCase().includes(q)) ||
        (fin.description && fin.description.toLowerCase().includes(q)) ||
        (finUnit && finUnit.toLowerCase().includes(q)) ||
        fin.date.includes(q)
      );
    });
  }, [financials, selectedUnit, fromDate, toDate, giftModalSearch]);

  // Dynamic Active Birds Managed metrics based on selected unit & live flocks
  const activeBirdsStats = useMemo(() => {
    const f1 = flocks.find((f) => String(f.id) === '8' || (f.name || '').toLowerCase().includes('unit 1'));
    const f2 = flocks.find((f) => String(f.id) === '9' || (f.name || '').toLowerCase().includes('unit 2'));
    const f3 = flocks.find((f) => String(f.id) === '10' || (f.name || '').toLowerCase().includes('unit 3'));

    const unit1Count = f1?.currentCount ?? f1?.initialCount ?? 24786;
    const unit2Count = f2?.currentCount ?? f2?.initialCount ?? 31739;
    const unit3Count = f3?.currentCount ?? f3?.initialCount ?? 25189;
    const allCount =
      flocks.length > 0
        ? flocks.reduce((sum, f) => sum + (f.currentCount ?? f.initialCount ?? 0), 0)
        : unit1Count + unit2Count + unit3Count;

    if (selectedUnit === 'Unit 1') {
      return {
        count: unit1Count,
        badgeText: 'Unit 1',
        subtext: 'Shed 1 • Flock ID 8',
        unit1Count,
        unit2Count,
        unit3Count,
        allCount,
      };
    }
    if (selectedUnit === 'Unit 2') {
      return {
        count: unit2Count,
        badgeText: 'Unit 2',
        subtext: 'Shed 2 • Flock ID 9',
        unit1Count,
        unit2Count,
        unit3Count,
        allCount,
      };
    }
    if (selectedUnit === 'Unit 3') {
      return {
        count: unit3Count,
        badgeText: 'Unit 3',
        subtext: 'Shed 3 • Flock ID 10',
        unit1Count,
        unit2Count,
        unit3Count,
        allCount,
      };
    }

    return {
      count: allCount,
      badgeText: `${flocks.length > 0 ? flocks.length : 3} Units`,
      subtext: 'Unit 1, Unit 2, Unit 3',
      unit1Count,
      unit2Count,
      unit3Count,
      allCount,
    };
  }, [flocks, selectedUnit]);

  // Dynamic Per Bird Feed Consumption metrics based on selected unit
  const perBirdFeedConsumption = useMemo(() => {
    if (selectedUnit === 'Unit 1') {
      return {
        intake: '117 g / day',
        fcr: '1.48 FCR',
        subtext: `58 bags/day • 27.8 kg/bird (${activeBirdsStats.unit1Count.toLocaleString()} birds)`,
      };
    }
    if (selectedUnit === 'Unit 2') {
      return {
        intake: '118 g / day',
        fcr: '1.49 FCR',
        subtext: `75 bags/day • 28.5 kg/bird (${activeBirdsStats.unit2Count.toLocaleString()} birds)`,
      };
    }
    if (selectedUnit === 'Unit 3') {
      return {
        intake: '123 g / day',
        fcr: '1.47 FCR',
        subtext: `62 bags/day • 29.1 kg/bird (${activeBirdsStats.unit3Count.toLocaleString()} birds)`,
      };
    }
    return {
      intake: '118 g / day',
      fcr: '1.48 FCR',
      subtext: `195 bags/day • 28.3 kg/bird (${activeBirdsStats.allCount.toLocaleString()} birds)`,
    };
  }, [selectedUnit, activeBirdsStats]);

  // Projected Revenue for next 4 weeks on the basis of last 12 weeks
  const projectionRevenue = useMemo(() => {
    const allSales = financials.filter((f) => f.type === 'Income');
    if (allSales.length === 0) return { projectedAmount: 0, weeklyAvg: 0, last12WeeksTotal: 0 };

    // Respect flock/unit selection if filtered
    const relevantSales = allSales.filter((fin) => {
      if (selectedUnit === 'all') return true;
      const finUnit = fin.flockName || (fin.flockId === 8 || fin.flockId === '8' ? 'Unit 1' : fin.flockId === 9 || fin.flockId === '9' ? 'Unit 2' : fin.flockId === 10 || fin.flockId === '10' ? 'Unit 3' : undefined);
      return (
        finUnit === selectedUnit ||
        (selectedUnit === 'Unit 1' && (fin.flockId === 8 || fin.flockId === '8')) ||
        (selectedUnit === 'Unit 2' && (fin.flockId === 9 || fin.flockId === '9')) ||
        (selectedUnit === 'Unit 3' && (fin.flockId === 10 || fin.flockId === '10'))
      );
    });

    if (relevantSales.length === 0) return { projectedAmount: 0, weeklyAvg: 0, last12WeeksTotal: 0 };

    // Sort descending by date
    const sortedSales = [...relevantSales].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const refDateStr = toDate || sortedSales[0]?.date || getTodayDateStr();
    const refDate = new Date(refDateStr);

    // 12 weeks prior = 12 * 7 = 84 days
    const twelveWeeksAgo = new Date(refDate);
    twelveWeeksAgo.setDate(twelveWeeksAgo.getDate() - 84);
    const twelveWeeksAgoStr = twelveWeeksAgo.toISOString().split('T')[0];

    const last12WeeksSales = relevantSales.filter(
      (s) => s.date && s.date <= refDateStr && s.date >= twelveWeeksAgoStr
    );

    const last12WeeksTotal = last12WeeksSales.reduce((acc, curr) => acc + (curr.amount || 0), 0);

    // Calculate weekly average over 12 weeks
    let weeklyAvg = 0;
    if (last12WeeksTotal > 0) {
      weeklyAvg = last12WeeksTotal / 12;
    } else {
      // Fallback: total relevant revenue spread over available weeks
      const totalRev = relevantSales.reduce((acc, curr) => acc + (curr.amount || 0), 0);
      weeklyAvg = totalRev / 16;
    }

    const projectedAmount = weeklyAvg * 4;

    return {
      projectedAmount,
      weeklyAvg,
      last12WeeksTotal,
    };
  }, [financials, selectedUnit, toDate]);

  // Filtered sales records for the interactive revenue graph
  const chartSales = useMemo(() => {
    return financials.filter((fin) => {
      if (fin.type !== 'Income') return false;
      const finUnit = fin.flockName || (fin.flockId === 8 || fin.flockId === '8' ? 'Unit 1' : fin.flockId === 9 || fin.flockId === '9' ? 'Unit 2' : fin.flockId === 10 || fin.flockId === '10' ? 'Unit 3' : undefined);
      const matchesUnit =
        selectedUnit === 'all' ||
        finUnit === selectedUnit ||
        (selectedUnit === 'Unit 1' && (fin.flockId === 8 || fin.flockId === '8')) ||
        (selectedUnit === 'Unit 2' && (fin.flockId === 9 || fin.flockId === '9')) ||
        (selectedUnit === 'Unit 3' && (fin.flockId === 10 || fin.flockId === '10'));
      return matchesUnit;
    });
  }, [financials, selectedUnit]);

  // Monthly Revenue Chart Data (April – October 2026)
  const monthlyRevenueData = useMemo(() => {
    const monthMap = new Map<
      string,
      {
        key: string;
        monthName: string;
        short: string;
        totalRevenue: number;
        eggRevenue: number;
        otherRevenue: number;
        onlinePayment: number;
        cashPayment: number;
        salesCount: number;
        eggsCount: number;
      }
    >();

    const seededMonths = [
      { key: '2026-04', name: 'Apr 2026', short: 'Apr' },
      { key: '2026-05', name: 'May 2026', short: 'May' },
      { key: '2026-06', name: 'Jun 2026', short: 'Jun' },
      { key: '2026-07', name: 'Jul 2026', short: 'Jul' },
      { key: '2026-08', name: 'Aug 2026', short: 'Aug' },
      { key: '2026-09', name: 'Sep 2026', short: 'Sep' },
      { key: '2026-10', name: 'Oct 2026', short: 'Oct' },
    ];

    for (const m of seededMonths) {
      monthMap.set(m.key, {
        key: m.key,
        monthName: m.name,
        short: m.short,
        totalRevenue: 0,
        eggRevenue: 0,
        otherRevenue: 0,
        onlinePayment: 0,
        cashPayment: 0,
        salesCount: 0,
        eggsCount: 0,
      });
    }

    for (const sale of chartSales) {
      if (!sale.date) continue;
      const mKey = sale.date.slice(0, 7);
      if (!monthMap.has(mKey)) {
        const dObj = new Date(sale.date);
        const mName = isNaN(dObj.getTime())
          ? mKey
          : dObj.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        const shortName = isNaN(dObj.getTime())
          ? mKey.slice(5)
          : dObj.toLocaleDateString('en-US', { month: 'short' });
        monthMap.set(mKey, {
          key: mKey,
          monthName: mName,
          short: shortName,
          totalRevenue: 0,
          eggRevenue: 0,
          otherRevenue: 0,
          onlinePayment: 0,
          cashPayment: 0,
          salesCount: 0,
          eggsCount: 0,
        });
      }

      const item = monthMap.get(mKey)!;
      const amt = Number(sale.amount) || 0;
      const isEgg = (sale.head || sale.category || '').toUpperCase().includes('EGG');
      const online = Number((sale as any).onlinePayment) || 0;
      const cash = Number((sale as any).cashPayment) || (amt - online > 0 ? amt - online : 0);
      const qty = Number((sale as any).quantity) || 0;

      item.totalRevenue += amt;
      if (isEgg) {
        item.eggRevenue += amt;
        item.eggsCount += qty;
      } else {
        item.otherRevenue += amt;
      }
      item.onlinePayment += online;
      item.cashPayment += cash;
      item.salesCount += 1;
    }

    return Array.from(monthMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [chartSales]);

  // Weekly Revenue Chart Data (Last 12 consecutive 7-day buckets)
  const weeklyRevenueData = useMemo(() => {
    const sorted = [...chartSales].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const refDateStr = toDate || sorted[0]?.date || getTodayDateStr();
    const refDate = new Date(refDateStr);

    const weeks: {
      weekIndex: number;
      weekLabel: string;
      short: string;
      dateRange: string;
      startDate: string;
      endDate: string;
      totalRevenue: number;
      eggRevenue: number;
      otherRevenue: number;
      onlinePayment: number;
      cashPayment: number;
      salesCount: number;
      eggsCount: number;
    }[] = [];

    for (let i = 11; i >= 0; i--) {
      const endD = new Date(refDate);
      endD.setDate(endD.getDate() - i * 7);
      const startD = new Date(endD);
      startD.setDate(startD.getDate() - 6);

      const startStr = startD.toISOString().split('T')[0];
      const endStr = endD.toISOString().split('T')[0];

      const startFmt = startD.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const endFmt = endD.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

      weeks.push({
        weekIndex: 12 - i,
        weekLabel: `Wk ${12 - i} (${startFmt} - ${endFmt})`,
        short: `W${12 - i}`,
        dateRange: `${startFmt} – ${endFmt}`,
        startDate: startStr,
        endDate: endStr,
        totalRevenue: 0,
        eggRevenue: 0,
        otherRevenue: 0,
        onlinePayment: 0,
        cashPayment: 0,
        salesCount: 0,
        eggsCount: 0,
      });
    }

    for (const sale of chartSales) {
      if (!sale.date) continue;
      for (const w of weeks) {
        if (sale.date >= w.startDate && sale.date <= w.endDate) {
          const amt = Number(sale.amount) || 0;
          const isEgg = (sale.head || sale.category || '').toUpperCase().includes('EGG');
          const online = Number((sale as any).onlinePayment) || 0;
          const cash = Number((sale as any).cashPayment) || (amt - online > 0 ? amt - online : 0);
          const qty = Number((sale as any).quantity) || 0;

          w.totalRevenue += amt;
          if (isEgg) {
            w.eggRevenue += amt;
            w.eggsCount += qty;
          } else {
            w.otherRevenue += amt;
          }
          w.onlinePayment += online;
          w.cashPayment += cash;
          w.salesCount += 1;
          break;
        }
      }
    }

    return weeks;
  }, [chartSales, toDate]);

  // Derived metrics for the interactive revenue graph
  const currentChartData = revenueGraphMode === 'monthly' ? monthlyRevenueData : weeklyRevenueData;
  const peakRevenue = Math.max(...currentChartData.map((d) => d.totalRevenue), 1);
  const totalChartRevenue = currentChartData.reduce((acc, d) => acc + d.totalRevenue, 0);
  const avgChartRevenue = Math.round(totalChartRevenue / (currentChartData.length || 1));

  // Filtered expense records for the interactive expense graph
  const chartExpenses = useMemo(() => {
    return financials.filter((fin) => {
      if (fin.type !== 'Expense') return false;
      const finUnit =
        fin.flockName ||
        (fin.flockId === 8 || fin.flockId === '8'
          ? 'Unit 1'
          : fin.flockId === 9 || fin.flockId === '9'
          ? 'Unit 2'
          : fin.flockId === 10 || fin.flockId === '10'
          ? 'Unit 3'
          : undefined);
      const matchesUnit =
        selectedUnit === 'all' ||
        finUnit === selectedUnit ||
        (selectedUnit === 'Unit 1' && (fin.flockId === 8 || fin.flockId === '8')) ||
        (selectedUnit === 'Unit 2' && (fin.flockId === 9 || fin.flockId === '9')) ||
        (selectedUnit === 'Unit 3' && (fin.flockId === 10 || fin.flockId === '10'));
      return matchesUnit;
    });
  }, [financials, selectedUnit]);

  // Monthly Expense Chart Data (April – October 2026)
  const monthlyExpenseData = useMemo(() => {
    const monthMap = new Map<
      string,
      {
        key: string;
        monthName: string;
        short: string;
        totalExpense: number;
        feedExpense: number;
        utilitiesExpense: number;
        medicineExpense: number;
        salaryExpense: number;
        otherExpense: number;
        voucherCount: number;
        unit1Expense: number;
        unit2Expense: number;
        unit3Expense: number;
      }
    >();

    const seededMonths = [
      { key: '2026-04', name: 'Apr 2026', short: 'Apr' },
      { key: '2026-05', name: 'May 2026', short: 'May' },
      { key: '2026-06', name: 'Jun 2026', short: 'Jun' },
      { key: '2026-07', name: 'Jul 2026', short: 'Jul' },
      { key: '2026-08', name: 'Aug 2026', short: 'Aug' },
      { key: '2026-09', name: 'Sep 2026', short: 'Sep' },
      { key: '2026-10', name: 'Oct 2026', short: 'Oct' },
    ];

    for (const m of seededMonths) {
      monthMap.set(m.key, {
        key: m.key,
        monthName: m.name,
        short: m.short,
        totalExpense: 0,
        feedExpense: 0,
        utilitiesExpense: 0,
        medicineExpense: 0,
        salaryExpense: 0,
        otherExpense: 0,
        voucherCount: 0,
        unit1Expense: 0,
        unit2Expense: 0,
        unit3Expense: 0,
      });
    }

    for (const exp of chartExpenses) {
      if (!exp.date) continue;
      const mKey = exp.date.slice(0, 7);
      if (!monthMap.has(mKey)) {
        const dObj = new Date(exp.date);
        const mName = isNaN(dObj.getTime())
          ? mKey
          : dObj.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        const shortName = isNaN(dObj.getTime())
          ? mKey.slice(5)
          : dObj.toLocaleDateString('en-US', { month: 'short' });
        monthMap.set(mKey, {
          key: mKey,
          monthName: mName,
          short: shortName,
          totalExpense: 0,
          feedExpense: 0,
          utilitiesExpense: 0,
          medicineExpense: 0,
          salaryExpense: 0,
          otherExpense: 0,
          voucherCount: 0,
          unit1Expense: 0,
          unit2Expense: 0,
          unit3Expense: 0,
        });
      }

      const item = monthMap.get(mKey)!;
      const amt = Number(exp.amount) || 0;
      const head = (exp.head || exp.category || '').toUpperCase();

      item.totalExpense += amt;
      item.voucherCount += 1;

      if (head.includes('FEED')) {
        item.feedExpense += amt;
      } else if (
        head.includes('ELECTRIC') ||
        head.includes('DIESEL') ||
        head.includes('POWER') ||
        head.includes('WAPDA')
      ) {
        item.utilitiesExpense += amt;
      } else if (
        head.includes('MEDIC') ||
        head.includes('VACCIN') ||
        head.includes('DOCTOR') ||
        head.includes('HEALTH')
      ) {
        item.medicineExpense += amt;
      } else if (
        head.includes('SALARY') ||
        head.includes('LABOUR') ||
        head.includes('SECURITY') ||
        head.includes('WAGE')
      ) {
        item.salaryExpense += amt;
      } else {
        item.otherExpense += amt;
      }

      const finUnit =
        exp.flockName ||
        (exp.flockId === 8 || exp.flockId === '8'
          ? 'Unit 1'
          : exp.flockId === 9 || exp.flockId === '9'
          ? 'Unit 2'
          : 'Unit 3');
      if (finUnit === 'Unit 1') item.unit1Expense += amt;
      else if (finUnit === 'Unit 2') item.unit2Expense += amt;
      else item.unit3Expense += amt;
    }

    return Array.from(monthMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [chartExpenses]);

  // Weekly Expense Chart Data (Last 12 consecutive 7-day buckets)
  const weeklyExpenseData = useMemo(() => {
    const sorted = [...chartExpenses].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const refDateStr = toDate || sorted[0]?.date || getTodayDateStr();
    const refDate = new Date(refDateStr);

    const weeks: {
      weekIndex: number;
      weekLabel: string;
      short: string;
      dateRange: string;
      startDate: string;
      endDate: string;
      totalExpense: number;
      feedExpense: number;
      utilitiesExpense: number;
      medicineExpense: number;
      salaryExpense: number;
      otherExpense: number;
      voucherCount: number;
      unit1Expense: number;
      unit2Expense: number;
      unit3Expense: number;
    }[] = [];

    for (let i = 11; i >= 0; i--) {
      const endD = new Date(refDate);
      endD.setDate(endD.getDate() - i * 7);
      const startD = new Date(endD);
      startD.setDate(startD.getDate() - 6);

      const startStr = startD.toISOString().split('T')[0];
      const endStr = endD.toISOString().split('T')[0];

      const startFmt = startD.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const endFmt = endD.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

      weeks.push({
        weekIndex: 12 - i,
        weekLabel: `Wk ${12 - i} (${startFmt} - ${endFmt})`,
        short: `W${12 - i}`,
        dateRange: `${startFmt} – ${endFmt}`,
        startDate: startStr,
        endDate: endStr,
        totalExpense: 0,
        feedExpense: 0,
        utilitiesExpense: 0,
        medicineExpense: 0,
        salaryExpense: 0,
        otherExpense: 0,
        voucherCount: 0,
        unit1Expense: 0,
        unit2Expense: 0,
        unit3Expense: 0,
      });
    }

    for (const exp of chartExpenses) {
      if (!exp.date) continue;
      for (const w of weeks) {
        if (exp.date >= w.startDate && exp.date <= w.endDate) {
          const amt = Number(exp.amount) || 0;
          const head = (exp.head || exp.category || '').toUpperCase();

          w.totalExpense += amt;
          w.voucherCount += 1;

          if (head.includes('FEED')) {
            w.feedExpense += amt;
          } else if (
            head.includes('ELECTRIC') ||
            head.includes('DIESEL') ||
            head.includes('POWER') ||
            head.includes('WAPDA')
          ) {
            w.utilitiesExpense += amt;
          } else if (
            head.includes('MEDIC') ||
            head.includes('VACCIN') ||
            head.includes('DOCTOR') ||
            head.includes('HEALTH')
          ) {
            w.medicineExpense += amt;
          } else if (
            head.includes('SALARY') ||
            head.includes('LABOUR') ||
            head.includes('SECURITY') ||
            head.includes('WAGE')
          ) {
            w.salaryExpense += amt;
          } else {
            w.otherExpense += amt;
          }

          const finUnit =
            exp.flockName ||
            (exp.flockId === 8 || exp.flockId === '8'
              ? 'Unit 1'
              : exp.flockId === 9 || exp.flockId === '9'
              ? 'Unit 2'
              : 'Unit 3');
          if (finUnit === 'Unit 1') w.unit1Expense += amt;
          else if (finUnit === 'Unit 2') w.unit2Expense += amt;
          else w.unit3Expense += amt;
          break;
        }
      }
    }

    return weeks;
  }, [chartExpenses, toDate]);

  // Derived metrics for the interactive expense graph
  const currentExpenseChartData =
    expenseGraphMode === 'monthly' ? monthlyExpenseData : weeklyExpenseData;
  const peakExpense = Math.max(...currentExpenseChartData.map((d) => d.totalExpense), 1);
  const totalChartExpense = currentExpenseChartData.reduce((acc, d) => acc + d.totalExpense, 0);
  const avgChartExpense = Math.round(totalChartExpense / (currentExpenseChartData.length || 1));

  // Dynamic Sales Categories breakdown (EGG, Manure, Feed BAGS, OTHER)
  const currentSalesBreakdown = useMemo(() => {
    const saleRecords = financials.filter((fin) => {
      if (fin.type !== 'Income') return false;
      const finUnit = fin.flockName || (fin.flockId === 8 || fin.flockId === '8' ? 'Unit 1' : fin.flockId === 9 || fin.flockId === '9' ? 'Unit 2' : fin.flockId === 10 || fin.flockId === '10' ? 'Unit 3' : undefined);
      const matchesUnit =
        selectedUnit === 'all' ||
        finUnit === selectedUnit ||
        (selectedUnit === 'Unit 1' && (fin.flockId === 8 || fin.flockId === '8')) ||
        (selectedUnit === 'Unit 2' && (fin.flockId === 9 || fin.flockId === '9')) ||
        (selectedUnit === 'Unit 3' && (fin.flockId === 10 || fin.flockId === '10'));
      const matchesFrom = !fromDate || fin.date >= fromDate;
      const matchesTo = !toDate || fin.date <= toDate;
      return matchesUnit && matchesFrom && matchesTo;
    });

    const totalRev = saleRecords.reduce((s, r) => s + r.amount, 0) || 1;
    const cats = ['EGG', 'Manure', 'Feed BAGS', 'OTHER'];

    return cats.map((head) => {
      const records = saleRecords.filter((r) => {
        const h = r.head || r.category;
        if (head === 'Feed BAGS') return h === 'Feed BAGS' || h === 'Feed_BAGS' || h === 'Feed Bags Sales';
        if (head === 'EGG') return h === 'EGG' || h === 'Egg Sales';
        if (head === 'Manure') return h === 'Manure' || h === 'Manure Sales';
        return h === 'OTHER' || h === 'Other Sales';
      });
      const amount = records.reduce((s, r) => s + r.amount, 0);
      const count = records.length;
      const items = records.reduce((s, r: any) => s + (r.quantity || 0), 0);
      const giftedItems =
        head === 'EGG'
          ? records.filter(isGiftSaleRecord).reduce((s, r: any) => s + (r.quantity || 0), 0)
          : 0;
      const percent = Number(((amount / totalRev) * 100).toFixed(2));
      return { head, amount, count, items, giftedItems, percent };
    }).sort((a, b) => b.amount - a.amount);
  }, [financials, selectedUnit, fromDate, toDate]);

  // Dynamic 21 Heads breakdown computed for current unit / date filters
  const currentExpenseBreakdown = useMemo(() => {
    const expenseRecords = financials.filter((fin) => {
      if (fin.type !== 'Expense') return false;
      const finUnit = fin.flockName || (fin.flockId === 8 || fin.flockId === '8' ? 'Unit 1' : fin.flockId === 9 || fin.flockId === '9' ? 'Unit 2' : fin.flockId === 10 || fin.flockId === '10' ? 'Unit 3' : undefined);
      const matchesUnit =
        selectedUnit === 'all' ||
        finUnit === selectedUnit ||
        (selectedUnit === 'Unit 1' && (fin.flockId === 8 || fin.flockId === '8')) ||
        (selectedUnit === 'Unit 2' && (fin.flockId === 9 || fin.flockId === '9')) ||
        (selectedUnit === 'Unit 3' && (fin.flockId === 10 || fin.flockId === '10'));
      const matchesFrom = !fromDate || fin.date >= fromDate;
      const matchesTo = !toDate || fin.date <= toDate;
      return matchesUnit && matchesFrom && matchesTo;
    });

    const totalExp = expenseRecords.reduce((s, r) => s + r.amount, 0) || 1;

    return ALL_EXPENSE_HEADS.map((head) => {
      const records = expenseRecords.filter((r) => (r.head || r.category) === head);
      const amount = records.reduce((s, r) => s + r.amount, 0);
      const count = records.length;
      const percent = Number(((amount / totalExp) * 100).toFixed(2));
      return { head, amount, count, percent };
    }).sort((a, b) => b.amount - a.amount);
  }, [financials, selectedUnit, fromDate, toDate]);

  const topExpenseCategory = useMemo(() => {
    const top = currentExpenseBreakdown[0];
    if (!top || top.amount <= 0) {
      return {
        head: 'N/A',
        percent: '0.00',
        amount: 0,
        count: 0,
      };
    }
    return {
      head: top.head,
      percent: top.percent.toFixed(2),
      amount: top.amount,
      count: top.count,
    };
  }, [currentExpenseBreakdown]);

  // Unit-wise live stats from currently loaded financials
  const unitStats = useMemo(() => {
    const expOnly = financials.filter((f) => f.type === 'Expense');
    const u1 = expOnly.filter((f) => f.flockName === 'Unit 1' || f.flockId === 8 || f.flockId === '8');
    const u2 = expOnly.filter((f) => f.flockName === 'Unit 2' || f.flockId === 9 || f.flockId === '9');
    const u3 = expOnly.filter((f) => f.flockName === 'Unit 3' || f.flockId === 10 || f.flockId === '10');

    return {
      all: {
        count: expOnly.length,
        amount: expOnly.reduce((s, r) => s + r.amount, 0),
      },
      unit1: {
        count: u1.length,
        amount: u1.reduce((s, r) => s + r.amount, 0),
      },
      unit2: {
        count: u2.length,
        amount: u2.reduce((s, r) => s + r.amount, 0),
      },
      unit3: {
        count: u3.length,
        amount: u3.reduce((s, r) => s + r.amount, 0),
      },
    };
  }, [financials]);

  const salesStats = useMemo(() => {
    const salesOnly = financials.filter((f) => f.type === 'Income');
    const su1 = salesOnly.filter((f) => f.flockName === 'Unit 1' || f.flockId === 8 || f.flockId === '8');
    const su2 = salesOnly.filter((f) => f.flockName === 'Unit 2' || f.flockId === 9 || f.flockId === '9');
    const su3 = salesOnly.filter((f) => f.flockName === 'Unit 3' || f.flockId === 10 || f.flockId === '10');

    const calcStats = (arr: FinancialRecord[]) => {
      const count = arr.length;
      const revenue = arr.reduce((s, r) => s + r.amount, 0);
      const items = arr.reduce((s, r: any) => s + (r.quantity || 0), 0);
      const eggArr = arr.filter((r) => (r.head || r.category || '').toUpperCase().includes('EGG'));
      const regularArr = eggArr.filter((r) => !isLooseEggSaleRecord(r));
      const regularEggRevenue = regularArr.reduce((s, r) => s + r.amount, 0);
      const eggItems = regularArr.reduce((s, r: any) => s + (r.quantity || 0), 0);
      const looseEggs = eggArr
        .filter(isLooseEggSaleRecord)
        .reduce((s, r: any) => s + (r.quantity || 0), 0);
      const giftedEggs = eggArr
        .filter(isGiftSaleRecord)
        .reduce((s, r: any) => s + (r.quantity || 0), 0);
      const cartons = eggItems > 0 ? eggItems / 360 : 0;
      const avgCartonPrice = cartons > 0 ? Math.round(regularEggRevenue / cartons) : 0;
      return { count, revenue, items, eggItems, looseEggs, giftedEggs, cartons, avgCartonPrice };
    };

    return {
      all: calcStats(salesOnly),
      unit1: calcStats(su1),
      unit2: calcStats(su2),
      unit3: calcStats(su3),
    };
  }, [financials]);

  // Pagination calculation
  const totalRecords = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedRecords = useMemo(() => {
    const startIndex = (safePage - 1) * pageSize;
    return filtered.slice(startIndex, startIndex + pageSize);
  }, [filtered, safePage, pageSize]);

  const handleJumpPage = (e: React.FormEvent) => {
    e.preventDefault();
    const p = parseInt(jumpPageInput, 10);
    if (!isNaN(p) && p >= 1 && p <= totalPages) {
      setCurrentPage(p);
      setJumpPageInput('');
    }
  };

  const totalFormEggs = Math.max(
    0,
    (Number(newRecord.cartons) || 0) * 360 +
      (Number(newRecord.trays) || 0) * 30 +
      (Number(newRecord.looseEggs) || 0)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);
    const isSaleEntry = newRecord.type === 'Income';
    const isGiftSale = isSaleEntry && saleMode === 'gift';
    const isLooseSale = isSaleEntry && saleMode === 'loose';

    if (!newRecord.date) {
      setFormError('Please select a date.');
      return;
    }
    if (!newRecord.flockName) {
      setFormError('Please select a flock / unit.');
      return;
    }

    if (isGiftSale) {
      if (totalFormEggs <= 0) {
        setFormError('Please enter gifted egg volume (at least 1 carton, tray, or egg).');
        return;
      }
      if (!newRecord.partyName.trim()) {
        setFormError('Please enter the Person Name (Gift Recipient).');
        return;
      }
    } else if (isSaleEntry) {
      if (!isLooseSale && !newRecord.head) {
        setFormError('Please select a sales category.');
        return;
      }
      if ((newRecord.head === 'EGG' || isLooseSale) && totalFormEggs <= 0) {
        setFormError(
          isLooseSale
            ? 'Please enter loose egg volume (at least 1 carton, tray, or egg).'
            : 'Please enter egg dispatch volume (at least 1 carton, tray, or egg).'
        );
        return;
      }
      if (!isLooseSale && newRecord.head !== 'EGG' && (!newRecord.otherQty || Number(newRecord.otherQty) <= 0)) {
        setFormError('Please enter a valid quantity greater than 0.');
        return;
      }
      if (!newRecord.unitPrice || Number(newRecord.unitPrice) <= 0) {
        setFormError('Please enter a valid unit price greater than 0.');
        return;
      }
      if (!newRecord.amount || Number(newRecord.amount) <= 0) {
        setFormError('Please enter a valid Total Sale Amount (PKR) greater than 0.');
        return;
      }
      if (!newRecord.partyName.trim()) {
        setFormError('Please enter the Party / Buyer Name.');
        return;
      }
      if (
        newRecord.paymentMode === 'Split' &&
        Math.abs((Number(newRecord.onlineAmount) || 0) + (Number(newRecord.cashAmount) || 0) - Number(newRecord.amount)) > 1
      ) {
        setFormError('Online Bank Amount + Cash Counter Amount must equal Total Sale Amount.');
        return;
      }
      if (!newRecord.challanNo.trim()) {
        setFormError('Please enter the Challan / Voucher No.');
        return;
      }
    } else {
      if (!newRecord.head) {
        setFormError('Please select an expense head.');
        return;
      }
      if (!newRecord.amount || Number(newRecord.amount) <= 0) {
        setFormError('Please enter a valid Expense Amount (PKR) greater than 0.');
        return;
      }
      if (!newRecord.challanNo.trim()) {
        setFormError('Please enter the Challan / Voucher No.');
        return;
      }
      if (!newRecord.description.trim()) {
        setFormError('Please enter Description & Notes for this expense voucher.');
        return;
      }
    }

    const fid = newRecord.flockName === 'Unit 1' ? 8 : newRecord.flockName === 'Unit 2' ? 9 : 10;
    const trackingId = Date.now().toString().slice(-4);

    let onlinePayment = 0;
    let cashPayment = 0;
    if (isSaleEntry && !isGiftSale) {
      if (newRecord.paymentMode === 'Online') {
        onlinePayment = Number(newRecord.amount);
        cashPayment = 0;
      } else if (newRecord.paymentMode === 'Cash') {
        onlinePayment = 0;
        cashPayment = Number(newRecord.amount);
      } else {
        onlinePayment = Number(newRecord.onlineAmount) || 0;
        cashPayment =
          Number(newRecord.cashAmount) || Math.max(0, Number(newRecord.amount) - onlinePayment);
      }
    }

    const effectiveBankId =
      isSaleEntry && !isGiftSale && newRecord.paymentMode !== 'Cash'
        ? newRecord.bankId || (bankAccounts.length > 0 ? bankAccounts[0].id : '')
        : '';
    const matchedBank = bankAccounts.find((b) => String(b.id) === String(effectiveBankId));

    const effectiveHead = isGiftSale || isLooseSale ? 'EGG' : newRecord.head;
    const finalQty = isSaleEntry
      ? effectiveHead === 'EGG'
        ? totalFormEggs
        : Number(newRecord.otherQty) || 1
      : undefined;

    const finalAmount = isGiftSale ? 0 : Number(newRecord.amount);
    const computedUnitPrice = isGiftSale
      ? 0
      : isSaleEntry && finalQty && finalQty > 0
      ? Number(newRecord.unitPrice) > 0
        ? Number(newRecord.unitPrice)
        : Number((finalAmount / finalQty).toFixed(2))
      : undefined;

    const txClientId = pendingClientId || `${isSaleEntry ? 'inc' : 'exp'}-${Date.now()}`;
    if (!pendingClientId) setPendingClientId(txClientId);

    const record: FinancialRecord = {
      id: txClientId,
      trackingId: Number(trackingId),
      type: newRecord.type,
      category: effectiveHead,
      head: effectiveHead,
      amount: finalAmount,
      totalAmount: finalAmount,
      isGift: isGiftSale,
      isLooseSale,
      date: newRecord.date || getTodayDateStr(),
      referenceNo: newRecord.referenceNo,
      challanNo: isGiftSale ? 'GIFT' : newRecord.challanNo,
      flockId: fid,
      flockName: newRecord.flockName,
      partyName: newRecord.partyName.trim() || undefined,
      vehicleNumber: isGiftSale ? 'Gift / F.O.C' : newRecord.vehicleNumber.trim() || undefined,
      description:
        newRecord.description.trim() ||
        (isGiftSale
          ? `Gift Eggs (F.O.C) — ${newRecord.partyName.trim()}`
          : isLooseSale
          ? `Loose Eggs Sale — ${newRecord.partyName.trim()}`
          : newRecord.partyName.trim()
          ? `${effectiveHead} Sale — ${newRecord.partyName.trim()}`
          : `${effectiveHead}: Manual entry`),
      notes: newRecord.description.trim(),
      status: 'Paid',
      paymentMethod: isGiftSale
        ? 'Gift'
        : isSaleEntry
        ? newRecord.paymentMode === 'Online'
          ? 'Online / Bank'
          : newRecord.paymentMode === 'Cash'
          ? 'Cash Counter'
          : 'Split (Online/Cash)'
        : 'Bank Transfer',
      onlinePayment,
      cashPayment,
      bankId: matchedBank?.id || undefined,
      bankName: matchedBank?.bankName || undefined,
      quantity: finalQty,
      unitPrice: computedUnitPrice,
      cartons: isSaleEntry && effectiveHead === 'EGG' ? Number(newRecord.cartons) || 0 : undefined,
      trays: isSaleEntry && effectiveHead === 'EGG' ? Number(newRecord.trays) || 0 : undefined,
      looseEggs: isSaleEntry && effectiveHead === 'EGG' ? Number(newRecord.looseEggs) || 0 : undefined,
      attachment: isGiftSale ? null : attachmentData || null,
      attachmentName: isGiftSale ? null : attachmentName || null,
    };

    try {
      setIsSaving(true);
      await onAddTransaction(record);
      setShowModal(false);
      handleRemoveAttachment();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save transaction to database.');
    } finally {
      setIsSaving(false);
    }
  };

  const getFlockBadgeClass = (flockName?: string, flockId?: string | number) => {
    const fname = flockName || (flockId === 8 || flockId === '8' ? 'Unit 1' : flockId === 9 || flockId === '9' ? 'Unit 2' : 'Unit 3');
    if (fname === 'Unit 1') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
    }
    if (fname === 'Unit 2') {
      return 'bg-blue-50 text-blue-700 border-blue-200/80';
    }
    return 'bg-amber-50 text-amber-700 border-amber-200/80';
  };

  const getFinanceExportPayload = () => {
    const unitLabel = selectedUnit === 'all' ? 'All Units' : selectedUnit;
    const rangeLabel =
      fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Latest'}` : 'All Dates';
    const todayStamp = new Date().toISOString().split('T')[0];

    const resolveUnit = (fin: FinancialRecord) =>
      fin.flockName ||
      (fin.flockId === 8 || fin.flockId === '8'
        ? 'Unit 1'
        : fin.flockId === 9 || fin.flockId === '9'
        ? 'Unit 2'
        : fin.flockId === 10 || fin.flockId === '10'
        ? 'Unit 3'
        : '-');

    const resolveTrackId = (fin: FinancialRecord) =>
      fin.trackingId ||
      (fin.id
        ? fin.id.replace('exp-', '').replace('fin-', '').replace('sale-', '').replace('inc-', '')
        : '-');

    if (selectedType === 'Income') {
      const columns = [
        { header: 'ID', align: 'left' as const },
        { header: 'Date', align: 'left' as const },
        { header: 'Unit', align: 'left' as const },
        { header: 'Category', align: 'left' as const },
        { header: 'Qty (Eggs)', align: 'right' as const },
        { header: 'Cartons', align: 'right' as const },
        { header: 'Rate / Ctn', align: 'right' as const },
        { header: 'Online (PKR)', align: 'right' as const },
        { header: 'Cash (PKR)', align: 'right' as const },
        { header: 'Total (PKR)', align: 'right' as const },
        { header: 'Party / Buyer', align: 'left' as const },
        { header: 'Challan / Vehicle', align: 'left' as const },
      ];

      let sumQty = 0;
      let sumOnline = 0;
      let sumCash = 0;
      let sumTotal = 0;

      const pdfRows = filtered.map((fin) => {
        const s = fin as any;
        const qty = Number(s.quantity || 0);
        const ratePerCtn = s.unitPrice ? Math.round(Number(s.unitPrice) * 360) : 0;
        const online = Number(s.onlinePayment || 0);
        const cash = Number(s.cashPayment || 0);
        const amt = Number(fin.amount || 0);
        sumQty += qty;
        sumOnline += online;
        sumCash += cash;
        sumTotal += amt;
        const vehicleChallan = [
          s.vehicleNumber || '',
          s.challanNo ? `#${s.challanNo}` : '',
        ]
          .filter(Boolean)
          .join(' ');
        return [
          `#${resolveTrackId(fin)}`,
          fin.date,
          resolveUnit(fin),
          isGiftSaleRecord(fin)
            ? 'GIFT (EGG)'
            : isLooseEggSaleRecord(fin)
            ? 'LOOSE (EGG)'
            : fin.head || fin.category || 'EGG',
          qty.toLocaleString(),
          (qty / 360).toFixed(1),
          ratePerCtn.toLocaleString(),
          online.toLocaleString(),
          cash.toLocaleString(),
          amt.toLocaleString(undefined, { maximumFractionDigits: 1 }),
          s.partyName || '-',
          vehicleChallan || '-',
        ];
      });

      const csvRows = filtered.map((fin) => {
        const s = fin as any;
        const qty = Number(s.quantity || 0);
        const ratePerCtn = s.unitPrice ? Math.round(Number(s.unitPrice) * 360) : 0;
        const online = Number(s.onlinePayment || 0);
        const cash = Number(s.cashPayment || 0);
        const amt = Number(fin.amount || 0);
        return [
          resolveTrackId(fin),
          fin.date,
          resolveUnit(fin),
          isGiftSaleRecord(fin)
            ? 'GIFT (EGG)'
            : isLooseEggSaleRecord(fin)
            ? 'LOOSE (EGG)'
            : fin.head || fin.category || 'EGG',
          qty,
          Number((qty / 360).toFixed(2)),
          ratePerCtn,
          online,
          cash,
          amt,
          s.partyName || '',
          s.challanNo || s.vehicleNumber || '',
        ];
      });

      const totalsRow = [
        'TOTAL',
        '',
        '',
        '',
        sumQty.toLocaleString(),
        (sumQty / 360).toFixed(1),
        '',
        sumOnline.toLocaleString(),
        sumCash.toLocaleString(),
        sumTotal.toLocaleString(undefined, { maximumFractionDigits: 1 }),
        '',
        '',
      ];

      return {
        title: 'Commercial Sales Records',
        subtitle: `Unit: ${unitLabel}  |  Range: ${rangeLabel}`,
        filenameBase: `GreenOva_Sales_Records_${unitLabel}_${todayStamp}`,
        columns,
        rows: pdfRows,
        csvRows,
        totalsRow,
        orientation: 'landscape' as const,
      };
    }

    if (selectedType === 'Expense') {
      const columns = [
        { header: 'ID', align: 'left' as const },
        { header: 'Date', align: 'left' as const },
        { header: 'Unit', align: 'left' as const },
        { header: 'Expense Head', align: 'left' as const },
        { header: 'Challan No', align: 'left' as const },
        { header: 'Description & Notes', align: 'left' as const },
        { header: 'Amount (PKR)', align: 'right' as const },
        { header: 'Status', align: 'center' as const },
      ];

      let sumAmt = 0;

      const pdfRows = filtered.map((fin) => {
        const amt = Number(fin.amount || 0);
        sumAmt += amt;
        return [
          `#${resolveTrackId(fin)}`,
          fin.date,
          resolveUnit(fin),
          fin.head || fin.category || 'OTHER',
          fin.challanNo ? `#${fin.challanNo}` : fin.referenceNo || '-',
          fin.notes || fin.description || '-',
          amt.toLocaleString(undefined, { maximumFractionDigits: 1 }),
          fin.status || 'Paid',
        ];
      });

      const csvRows = filtered.map((fin) => [
        resolveTrackId(fin),
        fin.date,
        resolveUnit(fin),
        fin.head || fin.category || 'OTHER',
        fin.challanNo || fin.referenceNo || '',
        fin.notes || fin.description || '',
        Number(fin.amount || 0),
        fin.status || 'Paid',
      ]);

      const totalsRow = [
        'TOTAL',
        '',
        '',
        '',
        '',
        '',
        sumAmt.toLocaleString(undefined, { maximumFractionDigits: 1 }),
        '',
      ];

      return {
        title: 'Operational Expense Records',
        subtitle: `Unit: ${unitLabel}  |  Head: ${selectedHead === 'all' ? 'All Heads' : selectedHead}  |  Range: ${rangeLabel}`,
        filenameBase: `GreenOva_Expense_Records_${unitLabel}_${todayStamp}`,
        columns,
        rows: pdfRows,
        csvRows,
        totalsRow,
        orientation: 'landscape' as const,
      };
    }

    // Combined Ledger ('all')
    const columns = [
      { header: 'ID', align: 'left' as const },
      { header: 'Date', align: 'left' as const },
      { header: 'Type', align: 'center' as const },
      { header: 'Unit', align: 'left' as const },
      { header: 'Head / Category', align: 'left' as const },
      { header: 'Challan No', align: 'left' as const },
      { header: 'Description & Notes', align: 'left' as const },
      { header: 'Amount (PKR)', align: 'right' as const },
      { header: 'Status', align: 'center' as const },
    ];

    let sumIncome = 0;
    let sumExpense = 0;

    const pdfRows = filtered.map((fin) => {
      const amt = Number(fin.amount || 0);
      if (fin.type === 'Income') sumIncome += amt;
      else sumExpense += amt;
      return [
        `#${resolveTrackId(fin)}`,
        fin.date,
        fin.type,
        resolveUnit(fin),
        fin.head || fin.category || '-',
        fin.challanNo ? `#${fin.challanNo}` : fin.referenceNo || '-',
        fin.notes || fin.description || '-',
        amt.toLocaleString(undefined, { maximumFractionDigits: 1 }),
        fin.status || 'Paid',
      ];
    });

    const csvRows = filtered.map((fin) => [
      resolveTrackId(fin),
      fin.date,
      fin.type,
      resolveUnit(fin),
      fin.head || fin.category || '',
      fin.challanNo || fin.referenceNo || '',
      fin.notes || fin.description || '',
      Number(fin.amount || 0),
      fin.status || 'Paid',
    ]);

    const totalsRow = [
      'NET',
      '',
      '',
      '',
      '',
      '',
      `In: ${sumIncome.toLocaleString()} | Out: ${sumExpense.toLocaleString()}`,
      (sumIncome - sumExpense).toLocaleString(undefined, { maximumFractionDigits: 1 }),
      '',
    ];

    return {
      title: 'Financial Ledger Records',
      subtitle: `Unit: ${unitLabel}  |  Range: ${rangeLabel}`,
      filenameBase: `GreenOva_Financial_Records_${unitLabel}_${todayStamp}`,
      columns,
      rows: pdfRows,
      csvRows,
      totalsRow,
      orientation: 'landscape' as const,
    };
  };

  const handleExportCSV = () => {
    if (filtered.length === 0) return;
    downloadRecordsCSV(getFinanceExportPayload());
  };

  const handleExportPDF = () => {
    if (filtered.length === 0) return;
    downloadRecordsPDF(getFinanceExportPayload());
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        title={
          selectedType === 'Expense'
            ? 'Operational & Farm Expenses (21 Heads)'
            : selectedType === 'Income'
            ? 'Commercial Egg & Farm Sales'
            : 'Farm Financials, 21 Expense Heads & Ledger'
        }
        subtitle={
          selectedType === 'Expense'
            ? 'Audited unit-wise expenses across 21 expense heads for Unit 1, Unit 2, and Unit 3.'
            : selectedType === 'Income'
            ? 'Track wholesale egg crate sales, cull bird revenues, manure dispatches, and customer receipts.'
            : 'Track commercial egg sales, cull bird revenue, feed expenses, electricity, and unit-wise operating expenses.'
        }
        icon={selectedType === 'Expense' ? ArrowDownRight : DollarSign}
        iconColor={selectedType === 'Expense' ? 'rose' : 'emerald'}
        badge={
          selectedType === 'Expense'
            ? `21 Expense Heads • ${unitStats.all.count.toLocaleString()} Vouchers`
            : selectedType === 'Income'
            ? 'Sales Ledger Active'
            : 'Complete Audited Ledger'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <UIButton
              variant="secondary"
              icon={Download}
              onClick={handleExportCSV}
              disabled={filtered.length === 0}
            >
              Export CSV ({filtered.length.toLocaleString()})
            </UIButton>
            <UIButton
              variant="secondary"
              icon={FileText}
              onClick={handleExportPDF}
              disabled={filtered.length === 0}
            >
              Download PDF ({filtered.length.toLocaleString()})
            </UIButton>
            <UIButton
              variant={selectedType === 'Expense' ? 'danger' : 'primary'}
              icon={Plus}
              onClick={openAddModal}
            >
              {selectedType === 'Expense'
                ? 'Record Expense'
                : selectedType === 'Income'
                ? 'Add Sale'
                : 'Record Transaction'}
            </UIButton>
          </div>
        }
      />

      {/* Unit Selector Cards / Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-emerald-600" />
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              {selectedType === 'Income'
                ? 'Unit-Wise Sales Breakdown'
                : selectedType === 'Expense'
                ? 'Unit-Wise Expense Breakdown & Filter (21 Heads)'
                : 'Unit-Wise Financial Performance & Filter'}
            </h3>
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            {selectedType === 'Income'
              ? 'Select a unit to filter commercial sales and revenue'
              : 'Select a unit to filter KPIs, 21 Heads breakdown, and vouchers'}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3">
          <button
            type="button"
            onClick={() => setSelectedUnit('all')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              selectedUnit === 'all'
                ? 'bg-emerald-500/10 border-emerald-500 ring-2 ring-emerald-500/20'
                : 'bg-slate-50/60 border-slate-200/70 hover:bg-slate-100/70'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <span>All Units</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-200/70 font-semibold text-slate-700">
                {selectedType === 'Income'
                  ? `${salesStats.all.count.toLocaleString()} sales`
                  : `${unitStats.all.count.toLocaleString()} vouchers`}
              </span>
            </div>
            <div className="mt-1 text-base font-black text-slate-900 font-mono">
              Rs. {(selectedType === 'Income' ? salesStats.all.revenue : unitStats.all.amount).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {selectedType === 'Income'
                ? `${Math.round(salesStats.all.eggItems / 360).toLocaleString()} ctn${salesStats.all.looseEggs > 0 ? ` + ${salesStats.all.looseEggs.toLocaleString()} loose` : ''}${salesStats.all.giftedEggs > 0 ? ` (incl. ${(salesStats.all.giftedEggs / 360).toFixed(1)} gift)` : ''} • Avg: Rs. ${salesStats.all.avgCartonPrice.toLocaleString()} / ctn`
                : 'Farm GVF2025 Combined'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSelectedUnit('Unit 1')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              selectedUnit === 'Unit 1'
                ? 'bg-emerald-500/10 border-emerald-500 ring-2 ring-emerald-500/20'
                : 'bg-slate-50/60 border-slate-200/70 hover:bg-slate-100/70'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Unit 1
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 font-semibold">
                {selectedType === 'Income'
                  ? `${salesStats.unit1.count} sales`
                  : `${unitStats.unit1.count} vouchers`}
              </span>
            </div>
            <div className="mt-1 text-base font-black text-emerald-700 font-mono">
              Rs. {(selectedType === 'Income' ? salesStats.unit1.revenue : unitStats.unit1.amount).toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {selectedType === 'Income'
                ? `${Math.round(salesStats.unit1.eggItems / 360).toLocaleString()} ctn${salesStats.unit1.looseEggs > 0 ? ` + ${salesStats.unit1.looseEggs.toLocaleString()} loose` : ''}${salesStats.unit1.giftedEggs > 0 ? ` (incl. ${(salesStats.unit1.giftedEggs / 360).toFixed(1)} gift)` : ''} • Avg: Rs. ${salesStats.unit1.avgCartonPrice.toLocaleString()} / ctn`
                : 'Flock ID 8 (25,000 birds)'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSelectedUnit('Unit 2')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              selectedUnit === 'Unit 2'
                ? 'bg-blue-500/10 border-blue-500 ring-2 ring-blue-500/20'
                : 'bg-slate-50/60 border-slate-200/70 hover:bg-slate-100/70'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                Unit 2
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-100 text-blue-800 font-semibold">
                {selectedType === 'Income'
                  ? `${salesStats.unit2.count} sales`
                  : `${unitStats.unit2.count} vouchers`}
              </span>
            </div>
            <div className="mt-1 text-base font-black text-blue-700 font-mono">
              Rs. {(selectedType === 'Income' ? salesStats.unit2.revenue : unitStats.unit2.amount).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {selectedType === 'Income'
                ? `${Math.round(salesStats.unit2.eggItems / 360).toLocaleString()} ctn${salesStats.unit2.looseEggs > 0 ? ` + ${salesStats.unit2.looseEggs.toLocaleString()} loose` : ''}${salesStats.unit2.giftedEggs > 0 ? ` (incl. ${(salesStats.unit2.giftedEggs / 360).toFixed(1)} gift)` : ''} • Avg: Rs. ${salesStats.unit2.avgCartonPrice.toLocaleString()} / ctn`
                : 'Flock ID 9 (35,000 birds)'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSelectedUnit('Unit 3')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              selectedUnit === 'Unit 3'
                ? 'bg-amber-500/10 border-amber-500 ring-2 ring-amber-500/20'
                : 'bg-slate-50/60 border-slate-200/70 hover:bg-slate-100/70'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Unit 3
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800 font-semibold">
                {selectedType === 'Income'
                  ? `${salesStats.unit3.count} sales`
                  : `${unitStats.unit3.count} vouchers`}
              </span>
            </div>
            <div className="mt-1 text-base font-black text-amber-700 font-mono">
              Rs. {(selectedType === 'Income' ? salesStats.unit3.revenue : unitStats.unit3.amount).toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {selectedType === 'Income'
                ? `${Math.round(salesStats.unit3.eggItems / 360).toLocaleString()} ctn${salesStats.unit3.looseEggs > 0 ? ` + ${salesStats.unit3.looseEggs.toLocaleString()} loose` : ''}${salesStats.unit3.giftedEggs > 0 ? ` (incl. ${(salesStats.unit3.giftedEggs / 360).toFixed(1)} gift)` : ''} • Avg: Rs. ${salesStats.unit3.avgCartonPrice.toLocaleString()} / ctn`
                : 'Flock ID 10 (25,500 birds)'}
            </div>
          </button>
        </div>
      </div>

      {/* Date Range Picker Bar */}
      <DateRangePickerBar
        showFlockSelector={false}
        fromDate={fromDate}
        toDate={toDate}
        onDateChange={(from, to) => {
          setFromDate(from);
          setToDate(to);
        }}
        activePreset={preset}
        onPresetChange={handlePresetChange}
        onReset={handleReset}
      />

      {/* KPI Stats Grid */}
      <div
        className={`grid gap-3.5 sm:gap-4 ${
          selectedType === 'Income'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            : selectedType === 'Expense'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {selectedType === 'Income' ? (
          <>
            <StatCard
              title="Total Sales Revenue"
              value={`Rs. ${totalIncome.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={DollarSign}
              color="emerald"
              valueColor="text-emerald-700"
              badge={{ text: `${filtered.length} Sales`, color: 'emerald' }}
              trend={{ value: selectedUnit !== 'all' ? selectedUnit : 'All 3 Units', isUp: true }}
              subtext="Total Egg & Farm Sales Revenue"
            />

            <StatCard
              title="Total Cartons Sold"
              value={eggSalesData.regularEggCartons.toLocaleString()}
              unit="Cartons"
              icon={Package}
              color="indigo"
              valueColor="text-indigo-700"
              badge={{
                text: `${eggSalesData.regularEggCount.toLocaleString()} Regular Sales`,
                color: 'indigo',
              }}
              subtext={`${eggSalesData.regularEggsSold.toLocaleString()} regular${eggSalesData.looseEggsSold > 0 ? ` + ${eggSalesData.looseEggsSold.toLocaleString()} loose` : ''} + ${eggSalesData.giftedEggs.toLocaleString()} gifted`}
            />

            <StatCard
              title="Total Egg Sold"
              value={`Rs. ${eggSalesData.eggRevenue.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={Layers}
              color="blue"
              valueColor="text-blue-700"
              badge={{
                text: `${eggSalesData.eggCartons.toLocaleString()} Cartons (Sold+Gift)`,
                color: 'blue',
              }}
              subtext={`Avg Regular Carton Price: Rs. ${eggSalesData.avgCartonPrice.toLocaleString()} / carton`}
            />

            <StatCard
              title="Loose Eggs Sold"
              value={eggSalesData.looseEggsSold.toLocaleString()}
              unit="Eggs"
              icon={Egg}
              color="amber"
              valueColor="text-amber-700"
              badge={{
                text: `${eggSalesData.looseEggCount.toLocaleString()} Orders • Rs. ${eggSalesData.looseEggRevenue.toLocaleString()}`,
                color: 'amber',
              }}
              subtext={
                eggSalesData.looseEggsSold > 0
                  ? `Avg Rs. ${eggSalesData.avgLooseEggPrice}/egg • Deducted from broken eggs`
                  : 'Low-price loose eggs • Deducts from broken eggs'
              }
            />

            <StatCard
              title="Gifted Eggs (F.O.C)"
              value={eggSalesData.giftedEggs.toLocaleString()}
              unit="Eggs"
              icon={Gift}
              color="purple"
              valueColor="text-purple-700"
              badge={{
                text: `${eggSalesData.giftCount.toLocaleString()} Gifts • ${eggSalesData.giftedCartons} Ctn`,
                color: 'purple',
              }}
              subtext={`Rs. 0 Gift • Total Sold+Gifted: ${eggSalesData.totalEggsSoldAndGifted.toLocaleString()} eggs`}
              linkLabel="Click to view gift details"
              onClick={() => {
                setGiftModalSearch('');
                setShowGiftDetailsModal(true);
              }}
              className="border-purple-200 hover:border-purple-400"
            />

            <StatCard
              title="Othere Items Sold"
              value={`Rs. ${eggSalesData.otherRevenue.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={Tag}
              color="amber"
              valueColor="text-amber-700"
              badge={{
                text: `${eggSalesData.otherItemsSold.toLocaleString()} Items`,
                color: 'amber',
              }}
              subtext={`${eggSalesData.otherCount} orders (manure, sacks & culls)`}
            />

            <StatCard
              title="Online Banking Payments"
              value={`Rs. ${totalOnline.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={CreditCard}
              color="teal"
              valueColor="text-teal-700"
              badge={{
                text: `${((totalOnline / (totalIncome || 1)) * 100).toFixed(1)}% Online`,
                color: 'teal',
              }}
              subtext="Direct bank transfers received"
            />

            <StatCard
              title="Direct Cash Collections"
              value={`Rs. ${totalCash.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={ArrowUpRight}
              color="emerald"
              valueColor="text-emerald-800"
              badge={{
                text: `${((totalCash / (totalIncome || 1)) * 100).toFixed(1)}% Cash`,
                color: 'emerald',
              }}
              subtext="Direct cash counter collections"
            />

            <StatCard
              title="Projection Revenu"
              value={`Rs. ${projectionRevenue.projectedAmount.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              unit="4 Weeks"
              icon={TrendingUp}
              color="purple"
              valueColor="text-purple-700"
              badge={{
                text: `Rs. ${projectionRevenue.weeklyAvg.toLocaleString(undefined, { maximumFractionDigits: 0 })}/wk`,
                color: 'purple',
              }}
              trend={{
                value: 'Next 4 Wks',
                isUp: true,
              }}
              subtext="Calculated next 4 wks based on last 12 wks"
            />
          </>
        ) : selectedType === 'Expense' ? (
          <>
            <StatCard
              title="Total Expenses (Period)"
              value={`Rs. ${totalExpense.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={ArrowDownRight}
              color="rose"
              valueColor="text-rose-600"
              badge={{ text: `${filtered.length} Vouchers`, color: 'rose' }}
              trend={{ value: selectedUnit !== 'all' ? selectedUnit : 'All Units', isUp: false }}
              subtext="Audited 21 heads procurement"
            />
            <StatCard
              title="Top Expense Category"
              value={topExpenseCategory.head}
              icon={Tag}
              color="teal"
              badge={{ text: `${topExpenseCategory.percent}% of Expenses`, color: 'teal' }}
              subtext={`Rs. ${topExpenseCategory.amount.toLocaleString(undefined, { maximumFractionDigits: 1 })} (${topExpenseCategory.count.toLocaleString()} ${topExpenseCategory.count === 1 ? 'voucher' : 'vouchers'})`}
            />
            <StatCard
              title="Per Bird Feed consumption"
              value={perBirdFeedConsumption.intake}
              icon={Wheat}
              color="amber"
              valueColor="text-amber-800"
              badge={{ text: perBirdFeedConsumption.fcr, color: 'amber' }}
              subtext={perBirdFeedConsumption.subtext}
            />
            <StatCard
              title="Average Voucher Amount"
              value={`Rs. ${filtered.length > 0 ? Math.round(totalExpense / filtered.length).toLocaleString() : '0'}`}
              icon={CreditCard}
              color="blue"
              badge={{ text: 'Mean Size', color: 'blue' }}
              subtext="Per recorded voucher in filter"
            />
            <StatCard
              title="Active Birds Managed"
              value={`${activeBirdsStats.count.toLocaleString()} Birds`}
              icon={Building2}
              color="amber"
              badge={{ text: activeBirdsStats.badgeText, color: 'amber' }}
              subtext={activeBirdsStats.subtext}
            />
          </>
        ) : (
          <>
            <StatCard
              title="Total Sales Revenue"
              value={`Rs. ${totalIncome.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={DollarSign}
              color="emerald"
              valueColor="text-emerald-700"
              badge={{ text: `${salesStats.all.count.toLocaleString()} Sales`, color: 'emerald' }}
              trend={{ value: `${(((eggSalesData.totalEggsSold + eggSalesData.otherItemsSold) || salesStats.all.items || 17961559) / 1000000).toFixed(2)}M Items`, isUp: true }}
              subtext="Total revenue generated"
            />
            <StatCard
              title="Operational Expenses"
              value={`Rs. ${totalExpense.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={ArrowDownRight}
              color="rose"
              valueColor="text-rose-600"
              badge={{ text: '21 Heads', color: 'rose' }}
              trend={{ value: 'Feed & Utilities', isUp: false }}
              subtext="Unit 1, 2, & 3 total spend"
            />
            <StatCard
              title="Net Operating Margin"
              value={`Rs. ${netMargin.toLocaleString(undefined, { maximumFractionDigits: 1 })}`}
              icon={TrendingUp}
              color="blue"
              valueColor="text-slate-900"
              badge={{ text: `${marginPercent}% Margin`, color: 'blue' }}
              subtext="Revenue vs 21 expense heads"
            />
            <StatCard
              title="Average Transaction"
              value={`Rs. ${filtered.length > 0 ? Math.round((totalIncome + totalExpense) / filtered.length).toLocaleString() : '0'}`}
              icon={CreditCard}
              color="teal"
              badge={{ text: `${filtered.length} Total`, color: 'teal' }}
              subtext="Ledger vouchers & sales"
            />
          </>
        )}
      </div>

      {/* ========================================================================= */}
      {/* INTERACTIVE REVENUE GRAPHS (MONTHLY & WEEKLY SELECTION) */}
      {/* ========================================================================= */}
      {selectedType === 'Income' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          {/* Header & Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center space-x-2">
                <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                  <BarChart2 className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                  Interactive Revenue &amp; Turnover Analytics
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {revenueGraphMode === 'monthly'
                  ? `Monthly commercial revenue timeline (April – October 2026) across ${selectedUnit !== 'all' ? selectedUnit : 'All Units'}`
                  : `Weekly revenue trends across the last 12 weeks across ${selectedUnit !== 'all' ? selectedUnit : 'All Units'}`}
              </p>
            </div>

            {/* Toggle Monthly vs Weekly */}
            <div className="flex items-center gap-2">
              <div className="flex bg-slate-100 p-0.5 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setRevenueGraphMode('monthly');
                    setHoveredRevenueIndex(null);
                  }}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    revenueGraphMode === 'monthly'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Monthly View</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRevenueGraphMode('weekly');
                    setHoveredRevenueIndex(null);
                  }}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    revenueGraphMode === 'weekly'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                  <span>Weekly View (Last 12 Wks)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick Analytical Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100 flex items-center justify-between">
              <span className="text-emerald-800 font-medium">
                {revenueGraphMode === 'monthly' ? 'Peak Month Turnover' : 'Peak Week Turnover'}
              </span>
              <span className="font-mono font-black text-emerald-900 text-sm">
                Rs. {peakRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 flex items-center justify-between">
              <span className="text-blue-800 font-medium">
                {revenueGraphMode === 'monthly' ? 'Monthly Average' : 'Weekly Average'}
              </span>
              <span className="font-mono font-black text-blue-900 text-sm">
                Rs. {avgChartRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-teal-50/70 border border-teal-100 flex items-center justify-between">
              <span className="text-teal-800 font-medium">Period Total Revenue</span>
              <span className="font-mono font-black text-teal-900 text-sm">
                Rs. {totalChartRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-100 flex items-center justify-between">
              <span className="text-purple-800 font-medium">4-Week Projection</span>
              <span className="font-mono font-black text-purple-900 text-sm">
                Rs. {projectionRevenue.projectedAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </span>
            </div>
          </div>

          {/* Interactive SVG Bar Chart Canvas */}
          <div className="relative pt-2">
            <div className="relative overflow-x-auto">
              <svg
                viewBox="0 0 940 240"
                className="w-full min-w-[700px] h-[240px] overflow-visible"
              >
                {/* Horizontal Gridlines */}
                <line x1="60" y1="20" x2="920" y2="20" stroke="#f1f5f9" strokeWidth="1" />
                <line x1="60" y1="70" x2="920" y2="70" stroke="#f1f5f9" strokeWidth="1" />
                <line x1="60" y1="120" x2="920" y2="120" stroke="#f1f5f9" strokeWidth="1" />
                <line x1="60" y1="170" x2="920" y2="170" stroke="#f1f5f9" strokeWidth="1" />
                <line x1="60" y1="200" x2="920" y2="200" stroke="#cbd5e1" strokeWidth="1.5" />

                {/* Y-axis Labels */}
                <text x="52" y="24" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                  Rs.{(peakRevenue / 1000000).toFixed(0)}M
                </text>
                <text x="52" y="74" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                  Rs.{((peakRevenue * 0.75) / 1000000).toFixed(0)}M
                </text>
                <text x="52" y="124" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                  Rs.{((peakRevenue * 0.5) / 1000000).toFixed(0)}M
                </text>
                <text x="52" y="174" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                  Rs.{((peakRevenue * 0.25) / 1000000).toFixed(0)}M
                </text>
                <text x="52" y="203" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                  0
                </text>

                {/* Bars */}
                {currentChartData.map((d: any, idx) => {
                  const count = currentChartData.length;
                  const availableWidth = 840;
                  const step = availableWidth / Math.max(1, count);
                  const barWidth = Math.min(48, Math.max(18, step * 0.6));
                  const centerX = 80 + idx * step + step / 2;
                  const startX = centerX - barWidth / 2;

                  const chartHeight = 180;
                  const ceiling = peakRevenue > 0 ? peakRevenue * 1.08 : 1;
                  const barHeight = Math.max(4, (d.totalRevenue / ceiling) * chartHeight);
                  const barY = 200 - barHeight;

                  const eggRatio = d.totalRevenue > 0 ? d.eggRevenue / d.totalRevenue : 1;
                  const eggBarHeight = barHeight * eggRatio;
                  const otherBarHeight = barHeight - eggBarHeight;
                  const isHovered = hoveredRevenueIndex === idx;

                  return (
                    <g
                      key={d.key || d.weekIndex || idx}
                      className="cursor-pointer transition-all duration-150"
                      onMouseEnter={() => setHoveredRevenueIndex(idx)}
                      onMouseLeave={() => setHoveredRevenueIndex(null)}
                    >
                      {isHovered && (
                        <rect
                          x={centerX - step / 2 + 2}
                          y="15"
                          width={step - 4}
                          height="190"
                          fill="#059669"
                          opacity="0.08"
                          rx="6"
                        />
                      )}

                      {/* Main Egg Revenue Bar (Emerald) */}
                      <rect
                        x={startX}
                        y={barY + otherBarHeight}
                        width={barWidth}
                        height={eggBarHeight}
                        fill="#059669"
                        rx="3"
                        className="transition-all hover:opacity-95"
                      />

                      {/* Other Items Revenue Stack (Amber) */}
                      {otherBarHeight > 0 && (
                        <rect
                          x={startX}
                          y={barY}
                          width={barWidth}
                          height={otherBarHeight}
                          fill="#d97706"
                          rx="2"
                          className="transition-all hover:opacity-95"
                        />
                      )}

                      {/* X-axis Label */}
                      <text
                        x={centerX}
                        y="218"
                        fontSize="10"
                        fontWeight={isHovered ? 'bold' : 'normal'}
                        fill={isHovered ? '#0f172a' : '#64748b'}
                        textAnchor="middle"
                      >
                        {d.short || d.monthName}
                      </text>
                      <text
                        x={centerX}
                        y="231"
                        fontSize="9"
                        fill="#94a3b8"
                        textAnchor="middle"
                      >
                        {revenueGraphMode === 'monthly' ? '2026' : (d.dateRange?.split('–')[0]?.trim() || '')}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Floating Hover Tooltip */}
              {hoveredRevenueIndex !== null && currentChartData[hoveredRevenueIndex] && (
                (() => {
                  const item = currentChartData[hoveredRevenueIndex] as any;
                  return (
                    <div
                      className="absolute z-30 pointer-events-none bg-slate-900/95 text-white p-3.5 rounded-xl shadow-xl text-xs space-y-1.5 border border-slate-700 min-w-[240px]"
                      style={{
                        left: `${Math.min(74, Math.max(5, ((hoveredRevenueIndex || 0) / Math.max(1, currentChartData.length)) * 86))}%`,
                        top: '15px',
                      }}
                    >
                      <div className="flex items-center justify-between border-b border-slate-700 pb-1">
                        <span className="font-bold text-emerald-300">
                          {item.monthName || item.weekLabel}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {item.salesCount} Sales
                        </span>
                      </div>

                      <div className="flex justify-between items-center text-slate-200">
                        <span className="text-slate-300">Total Turnover:</span>
                        <span className="font-mono font-black text-emerald-400 text-sm">
                          Rs. {item.totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                        </span>
                      </div>

                      <div className="flex justify-between items-center text-[11px] text-slate-300">
                        <span className="flex items-center gap-1">
                          <span className="w-2 h-2 rounded bg-emerald-500" />
                          <span>Egg Sales Revenue:</span>
                        </span>
                        <span className="font-mono font-bold text-white">
                          Rs. {item.eggRevenue.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                        </span>
                      </div>

                      {item.otherRevenue > 0 && (
                        <div className="flex justify-between items-center text-[11px] text-slate-300">
                          <span className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded bg-amber-500" />
                            <span>Other Items Sold:</span>
                          </span>
                          <span className="font-mono font-bold text-amber-300">
                            Rs. {item.otherRevenue.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                          </span>
                        </div>
                      )}

                      <div className="pt-1.5 border-t border-slate-700 text-[10px] space-y-0.5 text-slate-300">
                        <div className="flex justify-between">
                          <span className="text-teal-400">Online Banking:</span>
                          <span className="font-mono font-medium">Rs. {item.onlinePayment.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-emerald-400">Cash Collections:</span>
                          <span className="font-mono font-medium">Rs. {item.cashPayment.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>

            {/* Chart Legend Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-600" />
                  <span className="text-slate-600 font-medium">Egg Sales Revenue</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-amber-600" />
                  <span className="text-slate-600 font-medium">Other Items (Manure, Bags, Culls)</span>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 flex items-center space-x-1">
                <Info className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  {revenueGraphMode === 'monthly'
                    ? 'Showing monthly ledger breakdown • Hover columns for receipts & payment split'
                    : 'Showing 12 consecutive 7-day buckets • Hover columns for weekly performance'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* INTERACTIVE EXPENSE GRAPHS (MONTHLY & WEEKLY SELECTION) */}
      {/* ========================================================================= */}
      {selectedType === 'Expense' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          {/* Header & Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center space-x-2">
                <div className="p-1.5 rounded-lg bg-rose-100 text-rose-700">
                  <BarChart2 className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                  Interactive Operational Expenses &amp; Outflow Analytics
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {expenseGraphMode === 'monthly'
                  ? `Monthly audited operational expenditure timeline (April – October 2026) across ${selectedUnit !== 'all' ? selectedUnit : 'All Units'}`
                  : `Weekly expense trends across the last 12 weeks across ${selectedUnit !== 'all' ? selectedUnit : 'All Units'}`}
              </p>
            </div>

            {/* Toggle Monthly vs Weekly */}
            <div className="flex items-center gap-2">
              <div className="flex bg-slate-100 p-0.5 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setExpenseGraphMode('monthly');
                    setHoveredExpenseIndex(null);
                  }}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    expenseGraphMode === 'monthly'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 text-rose-600" />
                  <span>Monthly View</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExpenseGraphMode('weekly');
                    setHoveredExpenseIndex(null);
                  }}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    expenseGraphMode === 'weekly'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 text-rose-600" />
                  <span>Weekly View</span>
                </button>
              </div>

              {/* Analytical stats badges */}
              <div className="hidden sm:flex items-center gap-2 text-[11px]">
                <div className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                  Peak: Rs. {peakExpense.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                  Avg: Rs. {avgChartExpense.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* SVG Chart Canvas */}
          <div className="relative pt-2">
            <div className="h-64 sm:h-72 w-full relative">
              <svg
                viewBox="0 0 1000 240"
                className="w-full h-full overflow-visible"
                preserveAspectRatio="none"
              >
                {/* Horizontal Grid lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
                  const y = 20 + (1 - pct) * 185;
                  const val = Math.round(peakExpense * pct);
                  return (
                    <g key={idx}>
                      <line
                        x1="60"
                        y1={y}
                        x2="980"
                        y2={y}
                        stroke="#f1f5f9"
                        strokeWidth="1"
                        strokeDasharray={pct === 0 ? '' : '3 3'}
                      />
                      <text
                        x="52"
                        y={y + 3}
                        fontSize="9"
                        fill="#94a3b8"
                        textAnchor="end"
                        className="font-mono font-medium select-none"
                      >
                        {val >= 1000000
                          ? `Rs. ${(val / 1000000).toFixed(1)}M`
                          : val >= 1000
                          ? `Rs. ${(val / 1000).toFixed(0)}k`
                          : `Rs. ${val}`}
                      </text>
                    </g>
                  );
                })}

                {/* Bars for current dataset */}
                {currentExpenseChartData.map((d: any, idx) => {
                  const count = currentExpenseChartData.length;
                  const usableWidth = 920;
                  const step = usableWidth / count;
                  const barWidth = Math.min(68, Math.max(22, step * 0.62));
                  const centerX = 60 + idx * step + step / 2;
                  const barX = centerX - barWidth / 2;

                  const chartH = 185;
                  const totalRatio = peakExpense > 0 ? d.totalExpense / peakExpense : 0;
                  const barTotalH = Math.max(3, totalRatio * chartH);
                  const barY = 205 - barTotalH;

                  // Segment heights
                  const feedRatio = d.totalExpense > 0 ? d.feedExpense / d.totalExpense : 0.76;
                  const feedH = barTotalH * feedRatio;
                  const utilitiesRatio = d.totalExpense > 0 ? d.utilitiesExpense / d.totalExpense : 0.12;
                  const utilitiesH = barTotalH * utilitiesRatio;
                  const otherH = Math.max(0, barTotalH - feedH - utilitiesH);

                  const feedY = 205 - feedH;
                  const utilitiesY = feedY - utilitiesH;
                  const otherY = utilitiesY - otherH;

                  const isHovered = hoveredExpenseIndex === idx;

                  return (
                    <g
                      key={idx}
                      className="cursor-pointer transition-opacity duration-150"
                      onMouseEnter={() => setHoveredExpenseIndex(idx)}
                      onMouseLeave={() => setHoveredExpenseIndex(null)}
                    >
                      {/* Background hover highlight column */}
                      {isHovered && (
                        <rect
                          x={centerX - step / 2 + 2}
                          y="15"
                          width={step - 4}
                          height="195"
                          fill="#f8fafc"
                          rx="6"
                        />
                      )}

                      {/* Main Bar: Feed Procurements (Red/Rose) */}
                      <rect
                        x={barX}
                        y={feedY}
                        width={barWidth}
                        height={Math.max(2, feedH)}
                        fill={isHovered ? '#be123c' : '#e11d48'}
                        rx={utilitiesH === 0 && otherH === 0 ? 5 : 0}
                      />

                      {/* Utilities & Energy (Amber) */}
                      {utilitiesH > 0 && (
                        <rect
                          x={barX}
                          y={utilitiesY}
                          width={barWidth}
                          height={utilitiesH}
                          fill={isHovered ? '#d97706' : '#f59e0b'}
                          rx={otherH === 0 ? 5 : 0}
                        />
                      )}

                      {/* Other heads & Maintenance (Purple/Slate) */}
                      {otherH > 0 && (
                        <rect
                          x={barX}
                          y={otherY}
                          width={barWidth}
                          height={otherH}
                          fill={isHovered ? '#475569' : '#64748b'}
                          rx="5"
                        />
                      )}

                      {/* Value label on top of peak or hovered bar */}
                      {(isHovered || (idx % (expenseGraphMode === 'monthly' ? 1 : 2) === 0 && d.totalExpense > 0)) && (
                        <text
                          x={centerX}
                          y={barY - 6}
                          fontSize="9.5"
                          fontWeight={isHovered ? 'bold' : '600'}
                          fill={isHovered ? '#e11d48' : '#64748b'}
                          textAnchor="middle"
                          className="font-mono"
                        >
                          {d.totalExpense >= 1000000
                            ? `${(d.totalExpense / 1000000).toFixed(1)}M`
                            : d.totalExpense >= 1000
                            ? `${(d.totalExpense / 1000).toFixed(0)}k`
                            : d.totalExpense}
                        </text>
                      )}

                      {/* X-axis labels */}
                      <text
                        x={centerX}
                        y="220"
                        fontSize="10"
                        fontWeight={isHovered ? 'bold' : '600'}
                        fill={isHovered ? '#0f172a' : '#475569'}
                        textAnchor="middle"
                      >
                        {d.short || d.monthName}
                      </text>
                      <text
                        x={centerX}
                        y="231"
                        fontSize="9"
                        fill="#94a3b8"
                        textAnchor="middle"
                      >
                        {expenseGraphMode === 'monthly' ? '2026' : (d.dateRange?.split('–')[0]?.trim() || '')}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Floating Hover Tooltip */}
              {hoveredExpenseIndex !== null && currentExpenseChartData[hoveredExpenseIndex] && (
                (() => {
                  const item = currentExpenseChartData[hoveredExpenseIndex] as any;
                  return (
                    <div
                      className="absolute z-30 pointer-events-none bg-slate-900/95 text-white p-3.5 rounded-xl shadow-xl text-xs space-y-1.5 border border-slate-700 min-w-[240px]"
                      style={{
                        left: `${Math.min(74, Math.max(5, ((hoveredExpenseIndex || 0) / Math.max(1, currentExpenseChartData.length)) * 86))}%`,
                        top: '15px',
                      }}
                    >
                      <div className="flex items-center justify-between border-b border-slate-700 pb-1">
                        <span className="font-bold text-rose-300">
                          {item.monthName || item.weekLabel}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {item.voucherCount} Vouchers
                        </span>
                      </div>

                      <div className="flex justify-between items-center text-slate-200">
                        <span className="text-slate-300">Total Spend:</span>
                        <span className="font-mono font-black text-rose-400 text-sm">
                          Rs. {item.totalExpense.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                        </span>
                      </div>

                      <div className="flex justify-between items-center text-[11px] text-slate-300">
                        <span className="flex items-center gap-1">
                          <span className="w-2 h-2 rounded bg-rose-500" />
                          <span>Feed Outflow:</span>
                        </span>
                        <span className="font-mono font-bold text-white">
                          Rs. {item.feedExpense.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                        </span>
                      </div>

                      {item.utilitiesExpense > 0 && (
                        <div className="flex justify-between items-center text-[11px] text-slate-300">
                          <span className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded bg-amber-500" />
                            <span>Electricity &amp; Fuel:</span>
                          </span>
                          <span className="font-mono font-bold text-amber-300">
                            Rs. {item.utilitiesExpense.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                          </span>
                        </div>
                      )}

                      {item.otherExpense > 0 && (
                        <div className="flex justify-between items-center text-[11px] text-slate-300">
                          <span className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded bg-slate-400" />
                            <span>Other 19 Heads:</span>
                          </span>
                          <span className="font-mono font-bold text-slate-300">
                            Rs. {item.otherExpense.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                          </span>
                        </div>
                      )}

                      <div className="pt-1.5 border-t border-slate-700 text-[10px] space-y-0.5 text-slate-300">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Unit 1 Spend:</span>
                          <span className="font-mono font-medium">Rs. {item.unit1Expense.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Unit 2 Spend:</span>
                          <span className="font-mono font-medium">Rs. {item.unit2Expense.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Unit 3 Spend:</span>
                          <span className="font-mono font-medium">Rs. {item.unit3Expense.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>

            {/* Chart Legend Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-rose-600" />
                  <span className="text-slate-600 font-medium">Feed Outflow (~76%)</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-amber-500" />
                  <span className="text-slate-600 font-medium">Utilities &amp; Fuel</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-slate-500" />
                  <span className="text-slate-600 font-medium">Other 19 Expense Heads</span>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 flex items-center space-x-1">
                <Info className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  {expenseGraphMode === 'monthly'
                    ? 'Showing monthly audited ledger outflow • Hover columns for expense driver breakdown'
                    : 'Showing 12 consecutive 7-day buckets • Hover columns for weekly performance'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Breakdown Section: Shows Sales Categories for Income, 21 Heads for Expense */}
      {selectedType === 'Income' ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <div className="flex items-center space-x-2">
                <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                  <Tag className="w-4 h-4" />
                </span>
                <h2 className="text-base font-bold text-slate-900">
                  Breakdown by Sales Category
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Click any category to filter sales records below{' '}
                {selectedUnit !== 'all' ? `for ${selectedUnit}` : 'across all units'}.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {selectedHead !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedHead('all')}
                  className="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition-colors cursor-pointer"
                >
                  Filtered: {selectedHead}
                  <X className="w-3.5 h-3.5 ml-1" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4">
            {currentSalesBreakdown.map((b, idx) => {
              const isSelected = selectedHead === b.head;
              return (
                <div
                  key={b.head}
                  onClick={() => setSelectedHead(isSelected ? 'all' : b.head)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer relative ${
                    isSelected
                      ? 'bg-emerald-50/80 border-emerald-500 ring-2 ring-emerald-500/20'
                      : 'bg-slate-50/50 border-slate-200/70 hover:bg-slate-100/80 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                      <span className="text-[10px] font-mono text-slate-400">#{idx + 1}</span>
                      {b.head}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {b.count} {b.count === 1 ? 'sale' : 'sales'}
                    </span>
                  </div>

                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-sm font-black font-mono text-slate-900">
                      Rs. {b.amount.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                    </span>
                    <span className="text-[11px] font-bold text-emerald-600 font-mono">
                      {b.percent}%
                    </span>
                  </div>

                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {b.head === 'EGG'
                      ? `${(b.items / 360).toLocaleString(undefined, { maximumFractionDigits: 1 })} cartons${(b as any).giftedItems > 0 ? ` (incl. ${((b as any).giftedItems / 360).toFixed(1)} gift)` : ''} • Avg Carton Price: Rs. ${Math.round(b.amount / ((b.items || 1) / 360)).toLocaleString()}`
                      : `${b.items.toLocaleString()} ${b.head === 'Feed BAGS' ? 'bags' : 'units'} sold`}
                  </div>

                  {/* Progress bar */}
                  <div className="w-full bg-slate-200/70 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(3, b.percent))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <div className="flex items-center space-x-2">
                <span className="p-1.5 rounded-lg bg-rose-50 text-rose-600">
                  <Tag className="w-4 h-4" />
                </span>
                <h2 className="text-base font-bold text-slate-900">
                  Breakdown by Expense Head (21 Heads)
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Click any head to filter vouchers below{' '}
                {selectedUnit !== 'all' ? `for ${selectedUnit}` : 'across all units'}.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {selectedHead !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedHead('all')}
                  className="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 hover:bg-rose-200 transition-colors cursor-pointer"
                >
                  Filtered: {selectedHead}
                  <X className="w-3.5 h-3.5 ml-1" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAllHeads(!showAllHeads)}
                className="text-xs font-semibold px-3 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {showAllHeads ? 'Show Top 8 Only' : 'Show All 21 Heads'}
              </button>
            </div>
          </div>

          {/* 21 Heads Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-4">
            {(showAllHeads ? currentExpenseBreakdown : currentExpenseBreakdown.slice(0, 8)).map(
              (b, idx) => {
                const isSelected = selectedHead === b.head;
                return (
                  <div
                    key={b.head}
                    onClick={() => setSelectedHead(isSelected ? 'all' : b.head)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer relative ${
                      isSelected
                        ? 'bg-rose-50/80 border-rose-400 ring-2 ring-rose-400/20'
                        : 'bg-slate-50/50 border-slate-200/70 hover:bg-slate-100/80 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                        <span className="text-[10px] font-mono text-slate-400">#{idx + 1}</span>
                        {b.head.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {b.count} {b.count === 1 ? 'voucher' : 'vouchers'}
                      </span>
                    </div>

                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="text-sm font-black font-mono text-slate-900">
                        Rs. {b.amount.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                      </span>
                      <span className="text-[11px] font-bold text-rose-600 font-mono">
                        {b.percent}%
                      </span>
                    </div>

                    {/* Progress bar */}
                    <div className="w-full bg-slate-200/70 h-1.5 rounded-full mt-2 overflow-hidden">
                      <div
                        className="bg-rose-500 h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(3, b.percent))}%` }}
                      />
                    </div>
                  </div>
                );
              }
            )}
          </div>
        </div>
      )}

      {/* Standardized Filters Bar */}
      <UIFilterBar>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
          <UISearchInput
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onClear={() => setSearchTerm('')}
            placeholder="Search tracking ID, challan, head, or notes..."
            containerClassName="w-full sm:w-80"
          />

          <div className="w-full sm:w-40">
            <UISelect
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as any)}
              aria-label="Filter by Type"
            >
              <option value="all">All Types (Income & Exp)</option>
              <option value="Expense">Expense (Outflows)</option>
              <option value="Income">Income (Sales)</option>
            </UISelect>
          </div>

          <div className="w-full sm:w-36">
            <UISelect
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              aria-label="Filter by Unit"
            >
              <option value="all">All Units</option>
              <option value="Unit 1">Unit 1</option>
              <option value="Unit 2">Unit 2</option>
              <option value="Unit 3">Unit 3</option>
            </UISelect>
          </div>

          <div className="w-full sm:w-48">
            <UISelect
              value={selectedHead}
              onChange={(e) => setSelectedHead(e.target.value)}
              aria-label="Filter by Category or Head"
            >
              {selectedType === 'Income' ? (
                <>
                  <option value="all">All Sales Categories</option>
                  <option value="EGG">EGG (All Egg Dispatches)</option>
                  <option value="LOOSE">LOOSE (Loose / Low-Price Eggs Only)</option>
                  <option value="GIFT">GIFT (F.O.C Gifted Eggs Only)</option>
                  <option value="Manure">Manure (Fertilizer)</option>
                  <option value="Feed BAGS">Feed BAGS (Empty Bags)</option>
                  <option value="OTHER">OTHER (Scrap & Misc)</option>
                </>
              ) : selectedType === 'Expense' ? (
                <>
                  <option value="all">All Expense Heads</option>
                  {ALL_EXPENSE_HEADS.map((h) => (
                    <option key={h} value={h}>
                      {h.replace('_', ' ')}
                    </option>
                  ))}
                </>
              ) : (
                <>
                  <option value="all">All Heads & Categories</option>
                  <optgroup label="Sales Categories">
                    <option value="EGG">EGG</option>
                    <option value="LOOSE">LOOSE (Loose Eggs)</option>
                    <option value="GIFT">GIFT (F.O.C Eggs)</option>
                    <option value="Manure">Manure</option>
                    <option value="Feed BAGS">Feed BAGS</option>
                    <option value="OTHER">OTHER</option>
                  </optgroup>
                  <optgroup label="Expense Heads">
                    {ALL_EXPENSE_HEADS.map((h) => (
                      <option key={h} value={h}>
                        {h.replace('_', ' ')}
                      </option>
                    ))}
                  </optgroup>
                </>
              )}
            </UISelect>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
          <span>Page Size:</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 text-xs font-bold"
          >
            <option value={10}>10 per page</option>
            <option value={20}>20 per page</option>
            <option value={50}>50 per page</option>
            <option value={100}>100 per page</option>
          </select>
        </div>
      </UIFilterBar>

      {/* Ledger Table Card with 10-per-page Pagination */}
      <TableCard
        title={
          selectedType === 'Expense'
            ? `Operational Expense Vouchers (${filtered.length.toLocaleString()} records)`
            : selectedType === 'Income'
            ? `Commercial Sales & Revenue Ledger (${filtered.length.toLocaleString()} records)`
            : `Farm Financial Ledger (${filtered.length.toLocaleString()} records)`
        }
        subtitle={`Showing records 10 per page • Page ${safePage} of ${totalPages} (${filtered.length.toLocaleString()} records total)`}
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-bold border border-emerald-200/60">
            {filtered.length.toLocaleString()} {selectedType === 'Income' ? 'Sales' : 'Vouchers'}
          </span>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              {selectedType === 'Income' ? (
                <tr>
                  <th className="py-3 px-3">Tracking ID</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Flock / Unit</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3 text-right">Cartons Sold (Eggs)</th>
                  <th className="py-3 px-3 text-right">Rate / Carton</th>
                  <th className="py-3 px-3 text-right">Total Amount</th>
                  <th className="py-3 px-3">Notes / Remarks</th>
                  <th className="py-3 px-3 text-center">Action</th>
                </tr>
              ) : selectedType === 'Expense' ? (
                <tr>
                  <th className="py-3 px-3">Tracking ID</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Unit / Flock</th>
                  <th className="py-3 px-3">Expense Head</th>
                  <th className="py-3 px-3">Challan No</th>
                  <th className="py-3 px-3">Description & Notes</th>
                  <th className="py-3 px-3 text-right">Amount (PKR)</th>
                  <th className="py-3 px-3 text-center">Attachment</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-center">Action</th>
                </tr>
              ) : (
                <tr>
                  <th className="py-3 px-3">Tracking ID</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Unit / Flock</th>
                  <th className="py-3 px-3">Head / Category</th>
                  <th className="py-3 px-3">Challan No</th>
                  <th className="py-3 px-3">Description & Notes</th>
                  <th className="py-3 px-3 text-right">Amount (PKR)</th>
                  <th className="py-3 px-3 text-center">Attachment</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-center">Action</th>
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedRecords.length === 0 ? (
                <tr>
                  <td colSpan={selectedType === 'Income' ? 9 : selectedType === 'Expense' ? 10 : 11} className="py-12 text-center text-slate-400">
                    No financial records match the selected unit, head, date range, and filters.
                  </td>
                </tr>
              ) : (
                paginatedRecords.map((fin) => {
                  const trackingId = fin.trackingId || (fin.id ? fin.id.replace('exp-', '').replace('fin-', '').replace('sale-', '').replace('inc-', '') : '—');
                  const unitName = fin.flockName || (fin.flockId === 8 || fin.flockId === '8' ? 'Unit 1' : fin.flockId === 9 || fin.flockId === '9' ? 'Unit 2' : fin.flockId === 10 || fin.flockId === '10' ? 'Unit 3' : '—');
                  const headName = fin.head || fin.category;
                  const s = fin as any;

                  if (selectedType === 'Income') {
                    const isGiftRow = isGiftSaleRecord(fin);
                    const isLooseRow = isLooseEggSaleRecord(fin);
                    return (
                      <tr key={fin.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-slate-900">
                          #{trackingId}
                        </td>
                        <td className="py-3 px-3 font-mono font-medium text-slate-700 whitespace-nowrap">
                          {fin.date}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${getFlockBadgeClass(
                              fin.flockName,
                              fin.flockId
                            )}`}
                          >
                            {unitName}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {isGiftRow ? (
                            <span className="inline-flex items-center gap-1 font-bold text-purple-800 bg-purple-50 px-2 py-0.5 rounded text-[11px] border border-purple-200/70">
                              <Gift className="w-3 h-3" />
                              GIFT (EGG)
                            </span>
                          ) : isLooseRow ? (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded text-[11px] border border-amber-300/70">
                              <Egg className="w-3 h-3" />
                              LOOSE (EGG)
                            </span>
                          ) : (
                            <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded text-[11px] border border-emerald-200/60">
                              {headName}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                          {s.quantity !== undefined ? (
                            <div>
                              <div>{(s.quantity / 360).toFixed(1)} <span className="text-[10px] font-normal text-slate-500">ctn</span></div>
                              <div className="text-[10px] font-normal text-slate-400">({s.quantity.toLocaleString()} eggs)</div>
                            </div>
                          ) : (
                            '0'
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-600">
                          {isGiftRow ? (
                            <span className="text-[11px] font-bold text-purple-700">Gift (Rs. 0)</span>
                          ) : isLooseRow && s.unitPrice !== undefined && s.unitPrice > 0 ? (
                            <div>
                              <div className="font-semibold text-amber-800">Rs. {s.unitPrice.toFixed(2)}/egg</div>
                              <div className="text-[10px] text-slate-400 font-normal">Rs. {Math.round(s.unitPrice * 360).toLocaleString()} / ctn</div>
                            </div>
                          ) : s.unitPrice !== undefined && s.unitPrice > 0 ? (
                            <div>
                              <div className="font-semibold text-emerald-800">Rs. {Math.round(s.unitPrice * 360).toLocaleString()}</div>
                              <div className="text-[10px] text-slate-400 font-normal">Rs. {s.unitPrice.toFixed(2)}/egg</div>
                            </div>
                          ) : (
                            'Rs. 0'
                          )}
                        </td>
                        <td className={`py-3 px-3 font-black text-right font-mono ${isGiftRow ? 'text-purple-700' : isLooseRow ? 'text-amber-700' : 'text-emerald-700'}`}>
                          Rs. {fin.amount.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                        </td>
                        <td
                          className="py-3 px-3 text-slate-600 text-[11px] max-w-[220px] truncate"
                          title={
                            isGiftRow && s.partyName
                              ? `To: ${s.partyName}${fin.notes ? ` — ${fin.notes}` : ''}`
                              : fin.notes || fin.description || '—'
                          }
                        >
                          {isGiftRow && s.partyName ? (
                            <span>
                              <span className="font-bold text-purple-800">To: {s.partyName}</span>
                              {fin.notes ? ` — ${fin.notes}` : ''}
                            </span>
                          ) : (
                            fin.notes || fin.description || '—'
                          )}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingTx(fin)}
                              className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                              title={`View Sale #${trackingId}`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>View</span>
                            </button>
                            {canEdit && onEditTransaction && (
                              <button
                                type="button"
                                onClick={() => setEditingTx(fin)}
                                className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                                title={`Edit Sale #${trackingId}`}
                              >
                                <Edit className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                            )}
                            {canDelete && onDeleteTransaction && confirmDeleteTxId !== fin.id && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTxId(fin.id)}
                                className="inline-flex items-center p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer shadow-2xs"
                                title={`Delete Sale #${trackingId}`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          {canDelete && onDeleteTransaction && confirmDeleteTxId === fin.id && (
                            <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px]">
                              <span className="font-bold text-rose-900">Delete?</span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await onDeleteTransaction(fin);
                                    setConfirmDeleteTxId(null);
                                    setToastMessage(`Sale #${trackingId} deleted from database.`);
                                    setTimeout(() => setToastMessage(null), 3500);
                                  } catch {
                                    setConfirmDeleteTxId(null);
                                  }
                                }}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTxId(null)}
                                className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={fin.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">
                        #{trackingId}
                      </td>
                      <td className="py-3 px-3 font-mono font-medium text-slate-700 whitespace-nowrap">
                        {fin.date}
                      </td>
                      {selectedType === 'all' && (
                        <td className="py-3 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              fin.type === 'Income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {fin.type}
                          </span>
                        </td>
                      )}
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${getFlockBadgeClass(
                            fin.flockName,
                            fin.flockId
                          )}`}
                        >
                          {unitName}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="inline-flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                            {headName}
                          </span>
                          {isStockSyncedExpense(fin) && (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold"
                              title="Synchronized from Stocks (edit in Stocks)"
                            >
                              <Boxes className="w-2.5 h-2.5" />
                              Stock
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600">
                        {fin.challanNo ? `#${fin.challanNo}` : fin.referenceNo || '—'}
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-sm truncate" title={fin.notes || fin.description}>
                        {fin.notes || fin.description || '—'}
                      </td>
                      <td
                        className={`py-3 px-3 font-black text-right font-mono ${
                          fin.type === 'Income' ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        Rs. {fin.amount.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {fin.attachment || fin.attachmentName ? (
                          <button
                            type="button"
                            onClick={() => setPreviewRecord(fin)}
                            className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300/80 cursor-pointer transition-colors shadow-xs"
                            title={fin.attachmentName || 'View Attachment'}
                          >
                            <Paperclip className="w-3 h-3 mr-1" />
                            Slip
                          </button>
                        ) : (
                          <span className="text-slate-300 font-mono text-xs">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="inline-flex items-center text-emerald-700 text-[11px] font-medium bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                          <CheckCircle className="w-3 h-3 mr-1 text-emerald-600" />
                          {fin.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingTx(fin)}
                            className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                            title={`View Voucher #${trackingId}`}
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>
                          {canEdit && onEditTransaction && (
                            <button
                              type="button"
                              onClick={() => handleAttemptEditTx(fin)}
                              className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300/80 text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                              title={
                                isStockSyncedExpense(fin)
                                  ? 'Stock-linked record (manage in Stocks)'
                                  : `Edit Voucher #${trackingId}`
                              }
                            >
                              <Edit className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          )}
                          {canDelete && onDeleteTransaction && confirmDeleteTxId !== fin.id && (
                            <button
                              type="button"
                              onClick={() => handleAttemptDeleteTx(fin)}
                              className="inline-flex items-center p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer shadow-2xs"
                              title={
                                isStockSyncedExpense(fin)
                                  ? 'Stock-linked record (manage in Stocks)'
                                  : `Delete Voucher #${trackingId}`
                              }
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {canDelete && onDeleteTransaction && confirmDeleteTxId === fin.id && (
                          <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px]">
                            <span className="font-bold text-rose-900">Delete?</span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await onDeleteTransaction(fin);
                                  setConfirmDeleteTxId(null);
                                  setToastMessage(`Expense voucher #${trackingId} deleted from database.`);
                                  setTimeout(() => setToastMessage(null), 3500);
                                } catch {
                                  setConfirmDeleteTxId(null);
                                }
                              }}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTxId(null)}
                              className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* 10-Records Pagination Controls matching user requirements */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3.5 bg-slate-50 border-t border-slate-200 text-xs">
          <div className="text-slate-600 font-medium">
            Showing{' '}
            <span className="font-bold text-slate-900">
              {totalRecords === 0 ? 0 : (safePage - 1) * pageSize + 1}
            </span>{' '}
            to{' '}
            <span className="font-bold text-slate-900">
              {Math.min(safePage * pageSize, totalRecords)}
            </span>{' '}
            of <span className="font-bold text-slate-900">{totalRecords.toLocaleString()}</span> records
            {' • '}Page <span className="font-bold text-slate-900">{safePage}</span> of{' '}
            <span className="font-bold text-slate-900">{totalPages}</span>
          </div>

          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              onClick={() => setCurrentPage(1)}
              disabled={safePage === 1}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title="First Page"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title="Previous Page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Smart pagination numbers */}
            {(() => {
              const pages: (number | string)[] = [];
              const maxButtons = 5;
              if (totalPages <= maxButtons) {
                for (let i = 1; i <= totalPages; i++) pages.push(i);
              } else {
                let start = Math.max(1, safePage - 2);
                let end = Math.min(totalPages, safePage + 2);
                if (safePage <= 3) {
                  start = 1;
                  end = 5;
                } else if (safePage >= totalPages - 2) {
                  start = totalPages - 4;
                  end = totalPages;
                }
                if (start > 1) {
                  pages.push(1);
                  if (start > 2) pages.push('...');
                }
                for (let i = start; i <= end; i++) pages.push(i);
                if (end < totalPages) {
                  if (end < totalPages - 1) pages.push('...');
                  pages.push(totalPages);
                }
              }

              return pages.map((page, idx) => {
                if (page === '...') {
                  return (
                    <span key={`dots-${idx}`} className="px-2 text-slate-400 font-bold">
                      ...
                    </span>
                  );
                }
                const pageNum = Number(page);
                const isCurrent = pageNum === safePage;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`min-w-8 h-8 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isCurrent
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              });
            })()}

            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title="Next Page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage(totalPages)}
              disabled={safePage === totalPages}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title="Last Page"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>

            {/* Jump to Page */}
            <form onSubmit={handleJumpPage} className="flex items-center ml-2 space-x-1">
              <input
                type="number"
                min="1"
                max={totalPages}
                value={jumpPageInput}
                onChange={(e) => setJumpPageInput(e.target.value)}
                placeholder="Go"
                className="w-12 h-8 px-1.5 text-xs text-center border border-slate-200 rounded-lg bg-white text-slate-800"
              />
              <button
                type="submit"
                className="h-8 px-2 text-xs font-semibold rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
              >
                Jump
              </button>
            </form>
          </div>
        </div>
      </TableCard>

      {/* Record Transaction Modal (Spacious Sales & Expense Form) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto">
          <div
            className={`bg-white rounded-2xl w-full shadow-2xl border border-slate-200/90 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto ${
              newRecord.type === 'Income' ? 'max-w-3xl p-6 sm:p-8' : 'max-w-xl p-6 sm:p-7'
            }`}
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-3">
                <div
                  className={`p-2.5 rounded-xl ${
                    newRecord.type === 'Income'
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-rose-50 text-rose-600'
                  }`}
                >
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900 tracking-tight">
                    {newRecord.type === 'Income'
                      ? 'Record Sales & Receipt'
                      : 'Record Voucher / Expense (21 Heads)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {newRecord.type === 'Income'
                      ? 'Commercial sales invoice, egg cartons/trays volume, party details & payment channel'
                      : 'Log operational expense voucher across 21 audited expense heads'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer p-1.5 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-6 text-xs">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-semibold flex items-center gap-2">
                  <Info className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Actual Sale vs Loose Eggs Sale vs Gift Sale Toggle */}
              {newRecord.type === 'Income' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 bg-slate-100 rounded-2xl border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => {
                      setSaleMode('actual');
                      setFormError(null);
                    }}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      saleMode === 'actual'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <DollarSign className="w-4 h-4" />
                    <span>Actual Sale (Priced)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSaleMode('loose');
                      setFormError(null);
                      setNewRecord((prev) => ({
                        ...prev,
                        head: 'EGG',
                      }));
                    }}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      saleMode === 'loose'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <Egg className="w-4 h-4" />
                    <span>Loose Eggs Sale</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSaleMode('gift');
                      setFormError(null);
                      setNewRecord((prev) => ({
                        ...prev,
                        head: 'EGG',
                        unitPrice: 0,
                        amount: 0,
                        onlineAmount: 0,
                        cashAmount: 0,
                      }));
                    }}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      saleMode === 'gift'
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <Gift className="w-4 h-4" />
                    <span>Gift Sale (Rs. 0 / F.O.C)</span>
                  </button>
                </div>
              )}

              {newRecord.type === 'Income' && saleMode === 'loose' && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <Egg className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Loose Eggs Sale (Low Price) — Sold eggs automatically reduce Rejection / Broken Eggs.
                    </span>
                  </div>
                  {remainingBrokenForSelectedFormUnit && (
                    <span className="font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-amber-900 whitespace-nowrap">
                      Available Broken ({newRecord.flockName || 'All Units'}): {remainingBrokenForSelectedFormUnit.remaining.toLocaleString()} eggs
                    </span>
                  )}
                </div>
              )}

              {/* Primary Details (No Transaction Type field on Sales form — defaults to Income/Sales) */}
              <div
                className={`grid grid-cols-1 ${
                  newRecord.type === 'Income' && saleMode === 'actual'
                    ? 'sm:grid-cols-3'
                    : selectedType === 'all' && newRecord.type !== 'Income'
                    ? 'sm:grid-cols-3'
                    : 'sm:grid-cols-2'
                } gap-4 sm:gap-5`}
              >
                <UIInput
                  label="Date"
                  type="date"
                  required
                  value={newRecord.date}
                  onChange={(e) => {
                    setNewRecord({ ...newRecord, date: e.target.value });
                    setFormError(null);
                  }}
                />

                {selectedType === 'all' && newRecord.type !== 'Income' && (
                  <UISelect
                    label="Transaction Type"
                    value={newRecord.type}
                    onChange={(e) => {
                      const nextType = e.target.value as 'Expense' | 'Income';
                      setSaleMode('actual');
                      setNewRecord({
                        ...newRecord,
                        type: nextType,
                        head: nextType === 'Income' ? 'EGG' : '',
                      });
                      setFormError(null);
                    }}
                  >
                    <option value="Expense">Expense</option>
                    <option value="Income">Income (Sales)</option>
                  </UISelect>
                )}

                <UISelect
                  label="Unit / Flock"
                  required
                  value={newRecord.flockName}
                  onChange={(e) => {
                    setNewRecord({
                      ...newRecord,
                      flockName: e.target.value,
                      flockId:
                        e.target.value === 'Unit 1' ? 8 : e.target.value === 'Unit 2' ? 9 : 10,
                    });
                    setFormError(null);
                  }}
                >
                  <option value="" disabled>
                    Select flock
                  </option>
                  <option value="Unit 1">Unit 1 (Flock 8)</option>
                  <option value="Unit 2">Unit 2 (Flock 9)</option>
                  <option value="Unit 3">Unit 3 (Flock 10)</option>
                </UISelect>

                {newRecord.type === 'Income' && saleMode === 'actual' && (
                  <UISelect
                    label="Sales Category / Head"
                    required
                    value={newRecord.head}
                    onChange={(e) => {
                      const nextHead = e.target.value;
                      const amtNum = Number(newRecord.amount) || 0;
                      const qty = nextHead === 'EGG' ? totalFormEggs : Number(newRecord.otherQty) || 0;
                      const nextPrice =
                        qty > 0 && amtNum > 0 ? Number((amtNum / qty).toFixed(2)) : 0;
                      setNewRecord({
                        ...newRecord,
                        head: nextHead,
                        unitPrice: nextPrice,
                      });
                      setFormError(null);
                    }}
                  >
                    {['EGG', 'Manure', 'Feed BAGS', 'Cull Birds', 'OTHER'].map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </UISelect>
                )}
              </div>

              {/* Dynamic Egg Counter (shown whenever EGG category is selected or Loose/Gift mode is active) */}
              {newRecord.type === 'Income' && (newRecord.head === 'EGG' || saleMode === 'gift' || saleMode === 'loose') && (
                <div className={`p-4 sm:p-5 rounded-2xl border shadow-2xs space-y-3 ${saleMode === 'gift' ? 'bg-purple-50/50 border-purple-200/80' : saleMode === 'loose' ? 'bg-amber-50/50 border-amber-200/80' : 'bg-sky-50/50 border-sky-200/80'}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[11px] font-black uppercase tracking-wider ${saleMode === 'gift' ? 'text-purple-900' : saleMode === 'loose' ? 'text-amber-900' : 'text-sky-900'}`}>
                      {saleMode === 'gift'
                        ? 'Gifted Eggs Dispatch (Zero Price / F.O.C)'
                        : saleMode === 'loose'
                        ? 'Loose / Broken Eggs Dispatch Counter'
                        : 'Egg Dispatch Counter'}
                    </span>
                    <span className="text-[11px] font-semibold text-sky-700">
                      1 Carton = 360 Eggs • 1 Tray = 30 Eggs
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
                    <div>
                      <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                        Cartons (360)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={newRecord.cartons}
                        onFocus={() => {
                          if (Number(newRecord.cartons) === 0) {
                            setNewRecord({ ...newRecord, cartons: '' });
                          }
                        }}
                        onBlur={() => {
                          if (newRecord.cartons === '') {
                            setNewRecord({ ...newRecord, cartons: 0 });
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const cVal: number | '' =
                            raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0);
                          const cNum = Number(cVal) || 0;
                          const eggsSum =
                            cNum * 360 +
                            (Number(newRecord.trays) || 0) * 30 +
                            (Number(newRecord.looseEggs) || 0);
                          const currentAmt = Number(newRecord.amount) || 0;
                          const currentPrice = Number(newRecord.unitPrice) || 0;
                          let nextAmt = currentAmt;
                          let nextPrice: number | '' = newRecord.unitPrice;

                          if (pricingDriver === 'price' && currentPrice > 0) {
                            nextAmt = Math.round(eggsSum * currentPrice);
                          } else if (eggsSum > 0 && currentAmt > 0) {
                            nextPrice = Number((currentAmt / eggsSum).toFixed(2));
                          } else if (eggsSum === 0 && pricingDriver === 'amount') {
                            nextPrice = 0;
                          }

                          setNewRecord({
                            ...newRecord,
                            cartons: cVal,
                            unitPrice: nextPrice,
                            amount: newRecord.amount === '' && nextAmt === 0 ? '' : nextAmt,
                            onlineAmount:
                              newRecord.paymentMode === 'Online'
                                ? nextAmt
                                : newRecord.paymentMode === 'Cash'
                                ? 0
                                : Math.round(nextAmt * 0.8),
                            cashAmount:
                              newRecord.paymentMode === 'Cash'
                                ? nextAmt
                                : newRecord.paymentMode === 'Online'
                                ? 0
                                : Math.max(0, nextAmt - Math.round(nextAmt * 0.8)),
                          });
                        }}
                        className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-mono text-sm font-bold text-slate-900 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 text-center"
                      />
                      <span className="text-[10px] text-slate-500 mt-1 block text-center font-mono">
                        ={((Number(newRecord.cartons) || 0) * 360).toLocaleString()} eggs
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                        Trays (30)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={newRecord.trays}
                        onFocus={() => {
                          if (Number(newRecord.trays) === 0) {
                            setNewRecord({ ...newRecord, trays: '' });
                          }
                        }}
                        onBlur={() => {
                          if (newRecord.trays === '') {
                            setNewRecord({ ...newRecord, trays: 0 });
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const tVal: number | '' =
                            raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0);
                          const tNum = Number(tVal) || 0;
                          const eggsSum =
                            (Number(newRecord.cartons) || 0) * 360 +
                            tNum * 30 +
                            (Number(newRecord.looseEggs) || 0);
                          const currentAmt = Number(newRecord.amount) || 0;
                          const currentPrice = Number(newRecord.unitPrice) || 0;
                          let nextAmt = currentAmt;
                          let nextPrice: number | '' = newRecord.unitPrice;

                          if (pricingDriver === 'price' && currentPrice > 0) {
                            nextAmt = Math.round(eggsSum * currentPrice);
                          } else if (eggsSum > 0 && currentAmt > 0) {
                            nextPrice = Number((currentAmt / eggsSum).toFixed(2));
                          } else if (eggsSum === 0 && pricingDriver === 'amount') {
                            nextPrice = 0;
                          }

                          setNewRecord({
                            ...newRecord,
                            trays: tVal,
                            unitPrice: nextPrice,
                            amount: newRecord.amount === '' && nextAmt === 0 ? '' : nextAmt,
                            onlineAmount:
                              newRecord.paymentMode === 'Online'
                                ? nextAmt
                                : newRecord.paymentMode === 'Cash'
                                ? 0
                                : Math.round(nextAmt * 0.8),
                            cashAmount:
                              newRecord.paymentMode === 'Cash'
                                ? nextAmt
                                : newRecord.paymentMode === 'Online'
                                ? 0
                                : Math.max(0, nextAmt - Math.round(nextAmt * 0.8)),
                          });
                        }}
                        className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-mono text-sm font-bold text-slate-900 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 text-center"
                      />
                      <span className="text-[10px] text-slate-500 mt-1 block text-center font-mono">
                        ={((Number(newRecord.trays) || 0) * 30).toLocaleString()} eggs
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                        Eggs
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={newRecord.looseEggs}
                        onFocus={() => {
                          if (Number(newRecord.looseEggs) === 0) {
                            setNewRecord({ ...newRecord, looseEggs: '' });
                          }
                        }}
                        onBlur={() => {
                          if (newRecord.looseEggs === '') {
                            setNewRecord({ ...newRecord, looseEggs: 0 });
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const lVal: number | '' =
                            raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0);
                          const lNum = Number(lVal) || 0;
                          const eggsSum =
                            (Number(newRecord.cartons) || 0) * 360 +
                            (Number(newRecord.trays) || 0) * 30 +
                            lNum;
                          const currentAmt = Number(newRecord.amount) || 0;
                          const currentPrice = Number(newRecord.unitPrice) || 0;
                          let nextAmt = currentAmt;
                          let nextPrice: number | '' = newRecord.unitPrice;

                          if (pricingDriver === 'price' && currentPrice > 0) {
                            nextAmt = Math.round(eggsSum * currentPrice);
                          } else if (eggsSum > 0 && currentAmt > 0) {
                            nextPrice = Number((currentAmt / eggsSum).toFixed(2));
                          } else if (eggsSum === 0 && pricingDriver === 'amount') {
                            nextPrice = 0;
                          }

                          setNewRecord({
                            ...newRecord,
                            looseEggs: lVal,
                            unitPrice: nextPrice,
                            amount: newRecord.amount === '' && nextAmt === 0 ? '' : nextAmt,
                            onlineAmount:
                              newRecord.paymentMode === 'Online'
                                ? nextAmt
                                : newRecord.paymentMode === 'Cash'
                                ? 0
                                : Math.round(nextAmt * 0.8),
                            cashAmount:
                              newRecord.paymentMode === 'Cash'
                                ? nextAmt
                                : newRecord.paymentMode === 'Online'
                                ? 0
                                : Math.max(0, nextAmt - Math.round(nextAmt * 0.8)),
                          });
                        }}
                        className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-mono text-sm font-bold text-slate-900 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 text-center"
                      />
                      <span className="text-[10px] text-slate-500 mt-1 block text-center font-mono">
                        ={(Number(newRecord.looseEggs) || 0).toLocaleString()} eggs
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-black uppercase tracking-wider text-blue-700 mb-1.5">
                        Total Eggs
                      </label>
                      <div className="w-full px-3 py-2.5 bg-sky-100/80 border border-sky-300 rounded-xl font-mono text-base font-black text-sky-950 text-center flex items-center justify-center shadow-2xs">
                        {totalFormEggs.toLocaleString()}
                      </div>
                      <span className="text-[10px] text-blue-700 font-bold mt-1 block text-center font-mono">
                        {(totalFormEggs / 360).toFixed(1)} Cartons
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Pricing & Amount (hidden for Gift Sale) */}
              {!(newRecord.type === 'Income' && saleMode === 'gift') && (
                newRecord.type === 'Income' ? (
                <div
                  className={`grid grid-cols-1 ${
                    newRecord.head !== 'EGG' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                  } gap-4 sm:gap-5`}
                >
                  {newRecord.head !== 'EGG' && (
                    <UIInput
                      label="Quantity (Bags / Birds / Units)"
                      type="number"
                      min="1"
                      required
                      value={newRecord.otherQty}
                      onFocus={() => {
                        if (Number(newRecord.otherQty) === 0) {
                          setNewRecord({ ...newRecord, otherQty: '' });
                        }
                      }}
                      onBlur={() => {
                        if (newRecord.otherQty === '') {
                          setNewRecord({ ...newRecord, otherQty: 0 });
                        }
                      }}
                      onChange={(e) => {
                        const qty = Math.max(0, Number(e.target.value) || 0);
                        const currentAmt = Number(newRecord.amount) || 0;
                        const currentPrice = Number(newRecord.unitPrice) || 0;
                        let nextAmt = currentAmt;
                        let nextPrice: number | '' = newRecord.unitPrice;
                        if (pricingDriver === 'price' && currentPrice > 0) {
                          nextAmt = Math.round(qty * currentPrice);
                        } else if (qty > 0 && currentAmt > 0) {
                          nextPrice = Number((currentAmt / qty).toFixed(2));
                        }
                        setFormError(null);
                        setNewRecord({
                          ...newRecord,
                          otherQty: e.target.value === '' ? '' : qty,
                          unitPrice: nextPrice,
                          amount: nextAmt,
                          onlineAmount:
                            newRecord.paymentMode === 'Online'
                              ? nextAmt
                              : newRecord.paymentMode === 'Cash'
                              ? 0
                              : Math.round(nextAmt * 0.8),
                          cashAmount:
                            newRecord.paymentMode === 'Cash'
                              ? nextAmt
                              : newRecord.paymentMode === 'Online'
                              ? 0
                              : Math.max(0, nextAmt - Math.round(nextAmt * 0.8)),
                        });
                      }}
                    />
                  )}

                  <div>
                    <UIInput
                      label={
                        saleMode === 'loose'
                          ? 'Loose Price / Egg (PKR — Low Rate)'
                          : newRecord.head === 'EGG'
                          ? 'Price / Egg (PKR)'
                          : 'Unit Price (PKR)'
                      }
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={newRecord.unitPrice}
                      onFocus={() => {
                        if (Number(newRecord.unitPrice) === 0) {
                          setNewRecord({ ...newRecord, unitPrice: '' });
                        }
                      }}
                      onBlur={() => {
                        if (newRecord.unitPrice === '') {
                          setNewRecord({ ...newRecord, unitPrice: 0 });
                        }
                      }}
                      onChange={(e) => {
                        setPricingDriver('price');
                        setFormError(null);
                        const raw = e.target.value;
                        const priceVal: number | '' =
                          raw === '' ? '' : Math.max(0, Number(raw) || 0);
                        const priceNum = Number(priceVal) || 0;
                        const qty =
                          newRecord.head === 'EGG' || saleMode === 'loose'
                            ? totalFormEggs
                            : Number(newRecord.otherQty) || 0;
                        const nextAmt = Math.round(qty * priceNum);
                        setNewRecord({
                          ...newRecord,
                          unitPrice: priceVal,
                          amount: nextAmt,
                          onlineAmount:
                            newRecord.paymentMode === 'Online'
                              ? nextAmt
                              : newRecord.paymentMode === 'Cash'
                              ? 0
                              : Math.round(nextAmt * 0.8),
                          cashAmount:
                            newRecord.paymentMode === 'Cash'
                              ? nextAmt
                              : newRecord.paymentMode === 'Online'
                              ? 0
                              : Math.max(0, nextAmt - Math.round(nextAmt * 0.8)),
                        });
                      }}
                    />
                    {(newRecord.head === 'EGG' || saleMode === 'loose') && (
                      <span className={`text-[10px] font-semibold mt-1 block font-mono ${saleMode === 'loose' ? 'text-amber-700' : 'text-emerald-700'}`}>
                        = Rs. {Math.round((Number(newRecord.unitPrice) || 0) * 360).toLocaleString()} / carton
                      </span>
                    )}
                  </div>

                  <div>
                    <UIInput
                      label="Total Sale Amount (PKR)"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={newRecord.amount}
                      onFocus={() => {
                        if (Number(newRecord.amount) === 0) {
                          setNewRecord({ ...newRecord, amount: '' });
                        }
                      }}
                      onBlur={() => {
                        if (newRecord.amount === '') {
                          setNewRecord({ ...newRecord, amount: 0 });
                        }
                      }}
                      onChange={(e) => {
                        setPricingDriver('amount');
                        setFormError(null);
                        const raw = e.target.value;
                        const amtVal: number | '' =
                          raw === '' ? '' : Math.max(0, Number(raw) || 0);
                        const amtNum = Number(amtVal) || 0;
                        const qty =
                          newRecord.head === 'EGG'
                            ? totalFormEggs
                            : Number(newRecord.otherQty) || 0;
                        const computedPrice =
                          qty > 0 && amtNum > 0 ? Number((amtNum / qty).toFixed(2)) : 0;
                        const splitOnline = Math.round(amtNum * 0.8);
                        setNewRecord({
                          ...newRecord,
                          amount: amtVal,
                          unitPrice: computedPrice,
                          onlineAmount:
                            newRecord.paymentMode === 'Online'
                              ? amtNum
                              : newRecord.paymentMode === 'Cash'
                              ? 0
                              : splitOnline,
                          cashAmount:
                            newRecord.paymentMode === 'Cash'
                              ? amtNum
                              : newRecord.paymentMode === 'Online'
                              ? 0
                              : Math.max(0, amtNum - splitOnline),
                        });
                      }}
                    />
                    {newRecord.head === 'EGG' && totalFormEggs > 0 && Number(newRecord.amount) > 0 && (
                      <span className="text-[10px] text-slate-500 mt-1 block font-mono">
                        Auto Price: Rs. {(Number(newRecord.amount) / totalFormEggs).toFixed(2)}/egg
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                  <UISelect
                    label="Expense Head (21 Heads)"
                    required
                    value={newRecord.head}
                    onChange={(e) => {
                      setNewRecord({ ...newRecord, head: e.target.value });
                      setFormError(null);
                    }}
                  >
                    <option value="" disabled>
                      Select expense head
                    </option>
                    {EXPENSE_HEADS_21.map((h) => (
                      <option key={h} value={h}>
                        {h.replace('_', ' ')}
                      </option>
                    ))}
                  </UISelect>

                  <UIInput
                    label="Amount (PKR)"
                    type="number"
                    min="1"
                    required
                    value={newRecord.amount}
                    onFocus={() => {
                      if (Number(newRecord.amount) === 0) {
                        setNewRecord({ ...newRecord, amount: '' });
                      }
                    }}
                    onBlur={() => {
                      if (newRecord.amount === '') {
                        setNewRecord({ ...newRecord, amount: 0 });
                      }
                    }}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setNewRecord({
                        ...newRecord,
                        amount: raw === '' ? '' : Math.max(0, Number(raw) || 0),
                      });
                      setFormError(null);
                    }}
                  />
                </div>
              )
              )}

              {/* Person / Party Name & Vehicle Number (Sales) */}
              {newRecord.type === 'Income' && (
                <div className={`grid grid-cols-1 ${saleMode === 'gift' ? '' : 'sm:grid-cols-2'} gap-4 sm:gap-5`}>
                  <UIInput
                    label={saleMode === 'gift' ? 'Person Name (Gift Recipient)' : 'Party / Buyer Name'}
                    type="text"
                    required
                    placeholder={saleMode === 'gift' ? 'e.g. Dr. Arafat / Guest Name' : 'e.g. Ahmed Traders / Bismillah Eggs'}
                    value={newRecord.partyName}
                    onChange={(e) => {
                      setNewRecord({ ...newRecord, partyName: e.target.value });
                      setFormError(null);
                    }}
                  />

                  {saleMode !== 'gift' && (
                    <UIInput
                      label="Vehicle Number (Optional)"
                      type="text"
                      placeholder="e.g. MN-1234 or ABC"
                      value={newRecord.vehicleNumber}
                      onChange={(e) =>
                        setNewRecord({ ...newRecord, vehicleNumber: e.target.value })
                      }
                    />
                  )}
                </div>
              )}

              {/* Payment Channel Selector for Sales Receipts */}
              {newRecord.type === 'Income' && saleMode !== 'gift' && (
                <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-3.5">
                  <UISelect
                    label="Payment Channel / Receipt Method"
                    value={newRecord.paymentMode}
                    onChange={(e) => {
                      const mode = e.target.value as 'Split' | 'Online' | 'Cash';
                      const amtNum = Number(newRecord.amount) || 0;
                      const splitOnline = Math.round(amtNum * 0.8);
                      setNewRecord({
                        ...newRecord,
                        paymentMode: mode,
                        onlineAmount:
                          mode === 'Online'
                            ? amtNum
                            : mode === 'Cash'
                            ? 0
                            : splitOnline,
                        cashAmount:
                          mode === 'Cash'
                            ? amtNum
                            : mode === 'Online'
                            ? 0
                            : Math.max(0, amtNum - splitOnline),
                      });
                    }}
                  >
                    <option value="Split">Split Payment (Online Bank + Cash Counter)</option>
                    <option value="Online">Online / Direct Bank Transfer (100% Online)</option>
                    <option value="Cash">Cash Counter / Direct Cash (100% Cash)</option>
                  </UISelect>

                  {newRecord.paymentMode === 'Split' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      <UIInput
                        label="Online Bank Amount (PKR)"
                        type="number"
                        min="0"
                        value={newRecord.onlineAmount}
                        onFocus={() => {
                          if (Number(newRecord.onlineAmount) === 0) {
                            setNewRecord({ ...newRecord, onlineAmount: '' });
                          }
                        }}
                        onBlur={() => {
                          if (newRecord.onlineAmount === '') {
                            setNewRecord({ ...newRecord, onlineAmount: 0 });
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const onlineVal: number | '' =
                            raw === '' ? '' : Math.max(0, Number(raw) || 0);
                          const onlineNum = Number(onlineVal) || 0;
                          const amtNum = Number(newRecord.amount) || 0;
                          setNewRecord({
                            ...newRecord,
                            onlineAmount: onlineVal,
                            cashAmount: Math.max(0, amtNum - onlineNum),
                          });
                        }}
                      />
                      <UIInput
                        label="Cash Counter Amount (PKR)"
                        type="number"
                        min="0"
                        value={newRecord.cashAmount}
                        onFocus={() => {
                          if (Number(newRecord.cashAmount) === 0) {
                            setNewRecord({ ...newRecord, cashAmount: '' });
                          }
                        }}
                        onBlur={() => {
                          if (newRecord.cashAmount === '') {
                            setNewRecord({ ...newRecord, cashAmount: 0 });
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const cashVal: number | '' =
                            raw === '' ? '' : Math.max(0, Number(raw) || 0);
                          const cashNum = Number(cashVal) || 0;
                          const amtNum = Number(newRecord.amount) || 0;
                          setNewRecord({
                            ...newRecord,
                            cashAmount: cashVal,
                            onlineAmount: Math.max(0, amtNum - cashNum),
                          });
                        }}
                      />
                    </div>
                  )}

                  {/* Deposit Bank Selector when Online or Split payment is used */}
                  {newRecord.paymentMode !== 'Cash' && (
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                          <Landmark className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Deposit Bank Account (Auto-updates Bank Balance)</span>
                        </label>
                        {onAddBank && (
                          <button
                            type="button"
                            onClick={() => setShowQuickBankModal(true)}
                            className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            + Add Bank
                          </button>
                        )}
                      </div>
                      <select
                        value={newRecord.bankId || (bankAccounts.length > 0 ? bankAccounts[0].id : '')}
                        onChange={(e) => setNewRecord({ ...newRecord, bankId: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                      >
                        {bankAccounts.length === 0 ? (
                          <option value="">No Bank Accounts Added Yet (Click + Add Bank)</option>
                        ) : (
                          <>
                            <option value="">Unassigned / General Online Pool</option>
                            {bankAccounts.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.bankName} — {b.accountTitle}
                                {b.accountNumber ? ` (${b.accountNumber})` : ''}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {!(newRecord.type === 'Income' && saleMode === 'gift') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                  <UIInput
                    label="Challan / Voucher No"
                    required
                    placeholder="Enter Challan / Voucher No"
                    value={newRecord.challanNo}
                    onChange={(e) => {
                      setNewRecord({ ...newRecord, challanNo: e.target.value });
                      setFormError(null);
                    }}
                  />

                  <UIInput
                    label="Invoice / Ref No (Auto-generated)"
                    value={newRecord.referenceNo}
                    readOnly
                    tabIndex={-1}
                    className="bg-slate-100 focus:bg-slate-100 text-slate-600 font-mono cursor-not-allowed select-none"
                  />
                </div>
              )}

              <UITextarea
                label={
                  newRecord.type === 'Income' && saleMode === 'gift'
                    ? 'Notes / Remarks (Optional)'
                    : newRecord.type === 'Income'
                    ? 'Description & Notes (Optional)'
                    : 'Description & Notes'
                }
                required={newRecord.type !== 'Income'}
                placeholder={
                  newRecord.type === 'Income' && saleMode === 'gift'
                    ? 'e.g. Complimentary gift cartons (F.O.C)'
                    : newRecord.type === 'Income'
                    ? 'e.g. Grade A commercial eggs dispatched via refrigerated van'
                    : 'e.g. Cardboard 16 number 30 bundle, feed bags, generator fuel etc.'
                }
                value={newRecord.description}
                onChange={(e) => {
                  setNewRecord({ ...newRecord, description: e.target.value });
                  setFormError(null);
                }}
              />

              {/* Attachment / Slip Upload Field */}
              {!(newRecord.type === 'Income' && saleMode === 'gift') && (
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Attach Voucher / Receipt / Slip (Image or PDF)
                  </label>
                  {attachmentName ? (
                    <div className="flex items-center justify-between p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                      <div className="flex items-center space-x-2.5 truncate">
                        {attachmentData?.startsWith('data:image') ? (
                          <img
                            src={attachmentData}
                            alt="Slip Preview"
                            className="w-9 h-9 rounded object-cover border border-emerald-200"
                          />
                        ) : (
                          <FileText className="w-6 h-6 text-emerald-600 flex-shrink-0" />
                        )}
                        <div className="truncate">
                          <p className="text-xs font-bold text-emerald-950 truncate">{attachmentName}</p>
                          <p className="text-[10px] text-emerald-600 font-medium">Slip document attached</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveAttachment}
                        className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                        title="Remove attachment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-200 hover:border-emerald-400 rounded-xl cursor-pointer bg-slate-50/70 hover:bg-emerald-50/20 transition-all">
                      <div className="flex items-center space-x-2 text-slate-600">
                        <UploadCloud className="w-4 h-4 text-emerald-600" />
                        <span className="text-xs font-semibold text-slate-700">
                          Upload Challan / Invoice / Bank Slip
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1">
                        JPG, PNG, WEBP or PDF file format
                      </span>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={handleAttachmentChange}
                      />
                    </label>
                  )}
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-4 border-t border-slate-100">
                <UIButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setShowModal(false);
                    handleRemoveAttachment();
                  }}
                >
                  Cancel
                </UIButton>
                <UIButton
                  type="submit"
                  disabled={isSaving}
                  variant={newRecord.type === 'Income' ? 'primary' : 'danger'}
                >
                  {isSaving
                    ? 'Saving...'
                    : newRecord.type === 'Income' && saleMode === 'gift'
                    ? 'Save Gift Egg Record'
                    : newRecord.type === 'Income' && saleMode === 'loose'
                    ? 'Save Loose Eggs Sale'
                    : newRecord.type === 'Income'
                    ? 'Save Sale Record'
                    : 'Save Expense Voucher'}
                </UIButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Attachment Document Preview Modal */}
      {previewRecord && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Document / Slip Attachment
                  </h2>
                  <p className="text-xs text-slate-500">
                    Voucher #{previewRecord.trackingId || previewRecord.id} • {previewRecord.type} • {previewRecord.head || previewRecord.category} • Rs. {previewRecord.amount.toLocaleString()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRecord(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto my-4 bg-slate-50 rounded-xl p-4 flex items-center justify-center border border-slate-200/80 min-h-[300px]">
              {previewRecord.attachment?.startsWith('data:image') ? (
                <img
                  src={previewRecord.attachment}
                  alt={previewRecord.attachmentName || 'Slip'}
                  className="max-h-[58vh] max-w-full rounded-lg object-contain shadow-sm border border-slate-200"
                />
              ) : previewRecord.attachment?.startsWith('data:application/pdf') ? (
                <iframe
                  src={previewRecord.attachment}
                  title={previewRecord.attachmentName || 'PDF Document'}
                  className="w-full h-[480px] rounded-lg border border-slate-200"
                />
              ) : (
                <div className="text-center p-8">
                  <FileText className="w-16 h-16 text-emerald-600 mx-auto mb-3" />
                  <p className="text-sm font-bold text-slate-800">
                    {previewRecord.attachmentName || 'Attached Slip Document'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Challan #{previewRecord.challanNo || 'N/A'} • Reference: {previewRecord.referenceNo || 'N/A'}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {previewRecord.description || previewRecord.notes || 'No extra notes provided.'}
                  </p>
                  {previewRecord.attachment && (
                    <a
                      href={previewRecord.attachment}
                      download={previewRecord.attachmentName || 'attachment'}
                      className="mt-4 inline-flex items-center px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 shadow-sm transition-colors cursor-pointer"
                    >
                      <Download className="w-4 h-4 mr-1.5" />
                      Download Attachment File
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
              <div className="text-slate-500 truncate max-w-xs">
                File: <span className="font-semibold text-slate-800">{previewRecord.attachmentName || 'Slip Attached'}</span>
              </div>
              <div className="flex items-center space-x-2">
                {previewRecord.attachment && (
                  <a
                    href={previewRecord.attachment}
                    download={previewRecord.attachmentName || 'voucher-slip'}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 mr-1 text-slate-500" />
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewRecord(null)}
                  className="px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center space-x-2.5 text-xs font-bold animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* View Sale / Expense Transaction Popup Modal */}
      {viewingTx && (
        <RecordDetailModal
          isOpen={Boolean(viewingTx)}
          onClose={() => setViewingTx(null)}
          title={`${
            viewingTx.type === 'Income'
              ? isGiftSaleRecord(viewingTx)
                ? 'Gift Egg Dispatch (F.O.C)'
                : isLooseEggSaleRecord(viewingTx)
                ? 'Loose Eggs Sale'
                : 'Commercial Sale'
              : 'Expense Voucher'
          } #${viewingTx.trackingId || viewingTx.id}`}
          subtitle={`${viewingTx.flockName || `Unit ${viewingTx.flockId === 9 ? 2 : viewingTx.flockId === 10 ? 3 : 1}`} • ${viewingTx.date}`}
          badge={{
            text:
              viewingTx.type === 'Income' && isGiftSaleRecord(viewingTx)
                ? 'Gift Sale (F.O.C) — EGG'
                : viewingTx.type === 'Income' && isLooseEggSaleRecord(viewingTx)
                ? 'Loose Eggs Sale — EGG'
                : `${viewingTx.type === 'Income' ? 'Sale' : 'Expense'} — ${viewingTx.head || viewingTx.category}`,
            color:
              viewingTx.type === 'Income'
                ? isGiftSaleRecord(viewingTx)
                  ? 'indigo'
                  : isLooseEggSaleRecord(viewingTx)
                  ? 'amber'
                  : 'emerald'
                : 'rose',
          }}
          fields={
            viewingTx.type === 'Income'
              ? isGiftSaleRecord(viewingTx)
                ? [
                    {
                      label: 'Tracking ID',
                      value: `#${viewingTx.trackingId || viewingTx.id}`,
                      mono: true,
                    },
                    { label: 'Dispatch Date', value: viewingTx.date, mono: true },
                    {
                      label: 'Unit / Flock',
                      value:
                        viewingTx.flockName ||
                        (viewingTx.flockId === 9 ? 'Unit 2' : viewingTx.flockId === 10 ? 'Unit 3' : 'Unit 1'),
                    },
                    { label: 'Dispatch Type', value: 'Gift Egg (Zero Price / F.O.C)' },
                    {
                      label: 'Person Name (Recipient)',
                      value: (viewingTx as any).partyName || 'Gift Recipient',
                    },
                    {
                      label: 'Quantity & Cartons',
                      value: `${((viewingTx as any).quantity || 0).toLocaleString()} eggs (${(((viewingTx as any).quantity || 0) / 360).toFixed(1)} cartons)`,
                      mono: true,
                    },
                    {
                      label: 'Total Price',
                      value: 'Rs. 0 (Gift / F.O.C)',
                      mono: true,
                      highlight: true,
                      fullWidth: true,
                    },
                  ]
                : [
                    {
                      label: 'Tracking / Invoice ID',
                      value: `#${viewingTx.trackingId || viewingTx.id}`,
                      mono: true,
                    },
                    { label: 'Sale Date', value: viewingTx.date, mono: true },
                    {
                      label: 'Unit / Flock',
                      value:
                        viewingTx.flockName ||
                        (viewingTx.flockId === 9 ? 'Unit 2' : viewingTx.flockId === 10 ? 'Unit 3' : 'Unit 1'),
                    },
                    {
                      label: 'Category / Head',
                      value: isLooseEggSaleRecord(viewingTx)
                        ? 'LOOSE (EGG) — Deducted from Broken Eggs'
                        : viewingTx.head || viewingTx.category || 'EGG',
                    },
                    { label: 'Party / Buyer', value: (viewingTx as any).partyName || 'Market' },
                    {
                      label: 'Vehicle / Challan #',
                      value: `${(viewingTx as any).vehicleNumber || 'Direct'} ${
                        viewingTx.challanNo ? `(#${viewingTx.challanNo})` : ''
                      }`,
                      mono: true,
                    },
                    {
                      label: 'Quantity & Breakdown',
                      value: `${((viewingTx as any).quantity || 0).toLocaleString()} units${
                        (viewingTx as any).quantity
                          ? ` (${(((viewingTx as any).quantity || 0) / 360).toFixed(1)} cartons)`
                          : ''
                      }`,
                      mono: true,
                    },
                    {
                      label: 'Unit Rate',
                      value: (viewingTx as any).unitPrice
                        ? `Rs. ${(viewingTx as any).unitPrice} / egg`
                        : '—',
                      mono: true,
                    },
                    {
                      label: 'Online Payment',
                      value: `Rs. ${((viewingTx as any).onlinePayment || 0).toLocaleString()}`,
                      mono: true,
                    },
                    {
                      label: 'Cash Payment',
                      value: `Rs. ${((viewingTx as any).cashPayment || 0).toLocaleString()}`,
                      mono: true,
                    },
                    {
                      label: 'Bank Account',
                      value: (viewingTx as any).bankName || viewingTx.paymentMethod || '—',
                    },
                    {
                      label: 'Total Sale Amount',
                      value: `Rs. ${viewingTx.amount.toLocaleString()}`,
                      mono: true,
                      highlight: true,
                      fullWidth: true,
                    },
                  ]
              : [
                  {
                    label: 'Voucher ID',
                    value: `#${viewingTx.trackingId || viewingTx.id}`,
                    mono: true,
                  },
                  { label: 'Expense Date', value: viewingTx.date, mono: true },
                  {
                    label: 'Unit / Flock',
                    value:
                      viewingTx.flockName ||
                      (viewingTx.flockId === 9 ? 'Unit 2' : viewingTx.flockId === 10 ? 'Unit 3' : 'Unit 1'),
                  },
                  { label: 'Expense Head', value: viewingTx.head || viewingTx.category || 'OTHER' },
                  {
                    label: 'Challan / Reference No',
                    value: viewingTx.challanNo ? `#${viewingTx.challanNo}` : viewingTx.referenceNo || '—',
                    mono: true,
                  },
                  { label: 'Payment Status', value: viewingTx.status || 'Paid' },
                  ...(isStockSyncedExpense(viewingTx)
                    ? [
                        {
                          label: 'Inventory Sync Source',
                          value: `Linked Stock Record${viewingTx.linkedStockId ? ` #${viewingTx.linkedStockId}` : ''} (Edit in Stocks)`,
                        },
                      ]
                    : []),
                  {
                    label: 'Total Expense Amount',
                    value: `Rs. ${viewingTx.amount.toLocaleString()}`,
                    mono: true,
                    highlight: true,
                    fullWidth: true,
                  },
                ]
          }
          notes={viewingTx.notes || viewingTx.description}
          attachment={
            viewingTx.attachment || viewingTx.attachmentName
              ? { data: viewingTx.attachment, name: viewingTx.attachmentName }
              : undefined
          }
          showEmptyAttachment
          onPreviewAttachment={() => setPreviewRecord(viewingTx)}
          onEdit={canEdit && onEditTransaction ? () => handleAttemptEditTx(viewingTx) : undefined}
          onDelete={
            canDelete && onDeleteTransaction
              ? async () => {
                  if (isStockSyncedExpense(viewingTx)) {
                    setStockGuardModal({ action: 'delete', record: viewingTx });
                    return;
                  }
                  await onDeleteTransaction(viewingTx);
                  const label = viewingTx.type === 'Income' ? 'Sale record' : 'Expense voucher';
                  setToastMessage(`${label} #${viewingTx.trackingId || viewingTx.id} deleted from database.`);
                  setTimeout(() => setToastMessage(null), 3500);
                }
              : undefined
          }
        />
      )}

      {/* Stock-Linked Expense Guard Popup Modal */}
      {stockGuardModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setStockGuardModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-amber-200 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700 border border-amber-200 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {stockGuardModal.action === 'edit'
                      ? 'Stock Record — Cannot Edit in Expenses'
                      : 'Stock Record — Cannot Delete in Expenses'}
                  </h3>
                  <p className="text-[11px] font-semibold text-amber-700 mt-0.5">
                    Inventory &amp; Expense Synchronization Protection
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStockGuardModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close notice"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <p className="text-xs font-semibold text-slate-700 leading-relaxed bg-amber-50/70 border border-amber-200/80 rounded-xl p-3.5">
                {stockGuardModal.action === 'edit'
                  ? "It's a stock record — you can't edit it in Expenses. You need to go to Stocks to edit it."
                  : "It's a stock record — you can't delete it in Expenses. You need to go to Stocks to manage or delete it."}
              </p>

              <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
                <div>
                  <span className="text-slate-500 font-semibold block">Category / Head</span>
                  <span className="font-bold text-slate-900">
                    {stockGuardModal.record.head || stockGuardModal.record.category}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-semibold block">Unit / Flock</span>
                  <span className="font-bold text-slate-900">
                    {stockGuardModal.record.flockName ||
                      (stockGuardModal.record.flockId === 9
                        ? 'Unit 2'
                        : stockGuardModal.record.flockId === 10
                        ? 'Unit 3'
                        : 'Unit 1')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-semibold block">Date &amp; Challan</span>
                  <span className="font-mono font-bold text-slate-800">
                    {stockGuardModal.record.date}{' '}
                    {stockGuardModal.record.challanNo ? `(#${stockGuardModal.record.challanNo})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-semibold block">Amount</span>
                  <span className="font-mono font-black text-emerald-700">
                    Rs. {Number(stockGuardModal.record.amount || 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setStockGuardModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              {onNavigateToStocks && (
                <button
                  type="button"
                  onClick={() => {
                    const rec = stockGuardModal.record;
                    const unit =
                      rec.flockName ||
                      (rec.flockId === 9 ? 'Unit 2' : rec.flockId === 10 ? 'Unit 3' : 'Unit 1');
                    const head = rec.linkedStockHead || rec.head || rec.category;
                    setStockGuardModal(null);
                    onNavigateToStocks(head, unit);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Boxes className="w-4 h-4" />
                  <span>Go to Stocks</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Gifted Eggs (F.O.C) Details Modal */}
      {showGiftDetailsModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
          onClick={() => setShowGiftDetailsModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-purple-200/90 max-w-4xl w-full p-5 sm:p-6 my-auto max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-purple-100 text-purple-700 border border-purple-200 shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900">
                    Gifted Eggs (F.O.C) — Dispatch Details
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedUnit !== 'all' ? selectedUnit : 'All 3 Units'}
                    {fromDate || toDate
                      ? ` • ${fromDate || 'Start'} to ${toDate || 'Latest'}`
                      : ' • All Dates'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGiftDetailsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close gift details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
              <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 block">
                  Gifted Eggs
                </span>
                <span className="text-lg font-black font-mono text-purple-900">
                  {giftDetailsRecords
                    .reduce((acc, r) => acc + (Number(r.quantity) || 0), 0)
                    .toLocaleString()}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">
                  Gifted Cartons
                </span>
                <span className="text-lg font-black font-mono text-indigo-900">
                  {(
                    giftDetailsRecords.reduce((acc, r) => acc + (Number(r.quantity) || 0), 0) /
                    360
                  ).toFixed(1)}{' '}
                  <span className="text-xs font-semibold text-indigo-600">ctn</span>
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                  Gift Dispatches
                </span>
                <span className="text-lg font-black font-mono text-slate-900">
                  {giftDetailsRecords.length.toLocaleString()}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                  Avg Price (Sold+Gift)
                </span>
                <span className="text-lg font-black font-mono text-emerald-800">
                  Rs. {eggSalesData.avgCartonPrice.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Search & Quick Actions Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 mt-4">
              <UISearchInput
                value={giftModalSearch}
                onChange={(e) => setGiftModalSearch(e.target.value)}
                onClear={() => setGiftModalSearch('')}
                placeholder="Search recipient name, unit, date, or notes..."
                containerClassName="w-full sm:flex-1"
              />
              <div className="flex items-center gap-2 shrink-0">
                <UIButton
                  type="button"
                  variant="secondary"
                  icon={Filter}
                  onClick={() => {
                    setSelectedHead('GIFT');
                    setShowGiftDetailsModal(false);
                  }}
                >
                  Show in Ledger
                </UIButton>
                <UIButton
                  type="button"
                  variant="primary"
                  icon={Gift}
                  onClick={() => {
                    setShowGiftDetailsModal(false);
                    openAddModal();
                    setSaleMode('gift');
                    setNewRecord((prev) => ({
                      ...prev,
                      type: 'Income',
                      head: 'EGG',
                      unitPrice: 0,
                      amount: 0,
                      onlineAmount: 0,
                      cashAmount: 0,
                    }));
                  }}
                >
                  Add Gift Sale
                </UIButton>
              </div>
            </div>

            {/* Gift Records Table */}
            <div className="mt-4 overflow-auto flex-1 rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px] sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Unit</th>
                    <th className="py-2.5 px-3">Person / Recipient</th>
                    <th className="py-2.5 px-3 text-right">Quantity</th>
                    <th className="py-2.5 px-3">Notes / Remarks</th>
                    <th className="py-2.5 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {giftDetailsRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No gifted egg records found for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    giftDetailsRecords.map((g) => {
                      const unitName =
                        g.flockName ||
                        (g.flockId === 9 || g.flockId === '9'
                          ? 'Unit 2'
                          : g.flockId === 10 || g.flockId === '10'
                          ? 'Unit 3'
                          : 'Unit 1');
                      const qty = Number(g.quantity || 0);
                      return (
                        <tr key={g.id} className="hover:bg-purple-50/40 transition-colors">
                          <td className="py-2.5 px-3 font-mono font-medium text-slate-700 whitespace-nowrap">
                            {g.date}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${getFlockBadgeClass(
                                g.flockName,
                                g.flockId
                              )}`}
                            >
                              {unitName}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-purple-900">
                            {g.partyName || 'Gift Recipient'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            <span>{(qty / 360).toFixed(1)} ctn</span>{' '}
                            <span className="text-[10px] font-normal text-slate-500">
                              ({qty.toLocaleString()} eggs)
                            </span>
                          </td>
                          <td
                            className="py-2.5 px-3 text-slate-600 text-[11px] max-w-[220px] truncate"
                            title={g.notes || g.description || '—'}
                          >
                            {g.notes || g.description || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingTx(g)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-bold cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View</span>
                              </button>
                              {canEdit && onEditTransaction && (
                                <button
                                  type="button"
                                  onClick={() => setEditingTx(g)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                                >
                                  <Edit className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              )}
                            </div>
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

      {/* Edit Sale / Expense Transaction Modal */}
      {editingTx && (
        <EditTransactionModal
          record={editingTx}
          bankAccounts={bankAccounts}
          onClose={() => setEditingTx(null)}
          onSave={async (updated) => {
            await onEditTransaction?.(updated);
            setEditingTx(null);
            const label = updated.type === 'Income' ? 'Sale record' : 'Expense voucher';
            setToastMessage(`${label} #${updated.trackingId || updated.id} updated.`);
            setTimeout(() => setToastMessage(null), 3500);
          }}
        />
      )}

      {/* Quick Add Bank Account Modal from Sales Form */}
      {showQuickBankModal && onAddBank && (
        <BankFormModal
          onClose={() => setShowQuickBankModal(false)}
          onSave={(newBank) => {
            onAddBank(newBank);
            setNewRecord((prev) => ({ ...prev, bankId: newBank.id }));
            setShowQuickBankModal(false);
          }}
        />
      )}
    </div>
  );
};

interface EditTransactionModalProps {
  record: FinancialRecord;
  bankAccounts?: BankAccount[];
  onClose: () => void;
  onSave: (updated: FinancialRecord) => Promise<void> | void;
}

const EditTransactionModal: React.FC<EditTransactionModalProps> = ({
  record,
  bankAccounts = [],
  onClose,
  onSave,
}) => {
  const s = record as any;
  const isSale = record.type === 'Income';

  const [date, setDate] = useState(record.date ? record.date.split('T')[0] : '');
  const [flockId, setFlockId] = useState<string>(String(record.flockId || '8'));
  const [head, setHead] = useState<string>(record.head || record.category || (isSale ? 'EGG' : 'FEED'));
  const [saleMode, setSaleMode] = useState<'actual' | 'loose' | 'gift'>(
    isSale && isGiftSaleRecord(record)
      ? 'gift'
      : isSale && isLooseEggSaleRecord(record)
      ? 'loose'
      : 'actual'
  );
  const isGift = isSale && saleMode === 'gift';
  const isLooseSale = isSale && saleMode === 'loose';
  const [challanNo, setChallanNo] = useState<string>(record.challanNo || '');
  const [notes, setNotes] = useState<string>(record.notes || record.description || '');
  const [amount, setAmount] = useState<number>(record.amount || 0);

  // Sale-specific fields
  const [quantity, setQuantity] = useState<number>(s.quantity || 0);
  const [unitPrice, setUnitPrice] = useState<number>(s.unitPrice || (s.quantity > 0 ? Number((record.amount / s.quantity).toFixed(2)) : 0));
  const [onlinePayment, setOnlinePayment] = useState<number>(s.onlinePayment || 0);
  const [cashPayment, setCashPayment] = useState<number>(s.cashPayment || (isSale ? Math.max(0, record.amount - (s.onlinePayment || 0)) : 0));
  const [partyName, setPartyName] = useState<string>(s.partyName || '');
  const [vehicleNumber, setVehicleNumber] = useState<string>(s.vehicleNumber || '');
  const [bankId, setBankId] = useState<string>(s.bankId || '');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const unitLabel =
    flockId === '8' ? 'Unit 1' : flockId === '9' ? 'Unit 2' : flockId === '10' ? 'Unit 3' : (record.flockName || 'Unit 1');

  const handleQtyOrPriceChange = (nextQty: number, nextPrice: number) => {
    setQuantity(nextQty);
    setUnitPrice(nextPrice);
    if (!isGift && nextQty > 0 && nextPrice > 0) {
      const calcTotal = Math.round(nextQty * nextPrice);
      setAmount(calcTotal);
      setCashPayment(Math.max(0, calcTotal - (Number(onlinePayment) || 0)));
    }
  };

  const handlePaymentSplitChange = (nextOnline: number, nextCash: number) => {
    setOnlinePayment(nextOnline);
    setCashPayment(nextCash);
    const sum = (Number(nextOnline) || 0) + (Number(nextCash) || 0);
    if (sum > 0) {
      setAmount(sum);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);
    if (!date) {
      setFormError('Please select a date.');
      return;
    }
    if (!isGift && !isLooseSale && !head.trim()) {
      setFormError('Please enter or select a category / head.');
      return;
    }
    if (isSale && isGift) {
      if (!quantity || Number(quantity) <= 0) {
        setFormError('Please enter gifted egg quantity greater than 0.');
        return;
      }
      if (!partyName.trim()) {
        setFormError('Please enter the Person Name (Gift Recipient).');
        return;
      }
    } else {
      if (!amount || Number(amount) <= 0) {
        setFormError('Please enter a valid Amount (PKR) greater than 0.');
        return;
      }
      if (isSale && (!quantity || Number(quantity) <= 0)) {
        setFormError('Please enter a valid Quantity greater than 0.');
        return;
      }
    }
    const matchedBank = bankAccounts.find((b) => String(b.id) === String(bankId));
    const effectiveHead = isGift || isLooseSale ? 'EGG' : head.trim();
    const updated: any = {
      ...record,
      date,
      flockId: Number(flockId) || flockId,
      flockName: unitLabel,
      head: effectiveHead,
      category: effectiveHead,
      isGift: isSale ? isGift : false,
      isLooseSale: isSale ? isLooseSale : false,
      challanNo: isGift ? challanNo.trim() || 'GIFT' : challanNo.trim() || undefined,
      notes: notes.trim() || '',
      description: notes.trim() || record.description || effectiveHead,
      amount: isGift ? 0 : Number(amount) || 0,
    };

    if (isSale) {
      updated.quantity = Number(quantity) || 0;
      updated.unitPrice = isGift ? 0 : Number(unitPrice) || 0;
      updated.onlinePayment = isGift ? 0 : Number(onlinePayment) || 0;
      updated.cashPayment = isGift ? 0 : Number(cashPayment) || 0;
      updated.totalAmount = isGift ? 0 : Number(amount) || 0;
      updated.paymentMethod = isGift ? 'Gift' : record.paymentMethod;
      updated.partyName = partyName.trim() || undefined;
      updated.vehicleNumber = isGift ? 'Gift / F.O.C' : vehicleNumber.trim() || undefined;
      updated.bankId = isGift ? undefined : matchedBank?.id || undefined;
      updated.bankName = isGift ? undefined : matchedBank?.bankName || undefined;
    }

    setIsSaving(true);
    try {
      await onSave(updated as FinancialRecord);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save transaction changes to database.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full p-6 my-auto">
        <div className="flex items-start justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-black text-slate-900">
              Edit {isSale ? 'Commercial Sale' : 'Expense Voucher'} #{record.trackingId || record.id}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSale ? 'Modify egg volume, rates, payment split, or unit' : 'Modify expense head, challan, description, or amount'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4 text-xs">
          {formError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-semibold flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Unit / Flock</label>
              <select
                value={flockId}
                onChange={(e) => setFlockId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold bg-white"
              >
                <option value="8">Unit 1 (Shed 1)</option>
                <option value="9">Unit 2 (Shed 2)</option>
                <option value="10">Unit 3 (Shed 3)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {isSale ? 'Sale Category / Head' : 'Expense Head'}
              </label>
              {isSale ? (
                <input
                  type="text"
                  required
                  value={head}
                  onChange={(e) => setHead(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold"
                />
              ) : (
                <select
                  value={head}
                  onChange={(e) => setHead(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold bg-white"
                >
                  {EXPENSE_HEADS_21.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Challan / Voucher No</label>
              <input
                type="text"
                value={challanNo}
                onChange={(e) => setChallanNo(e.target.value)}
                placeholder="e.g. 1468"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono"
              />
            </div>
          </div>

          {isSale && (
            <div className="space-y-2">
              <label className="block font-bold text-slate-700">Egg / Sale Mode</label>
              <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSaleMode('actual')}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    saleMode === 'actual'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white/70'
                  }`}
                >
                  Actual Sale
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSaleMode('loose');
                    setHead('EGG');
                  }}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    saleMode === 'loose'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white/70'
                  }`}
                >
                  Loose Eggs Sale
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSaleMode('gift');
                    setHead('EGG');
                    setUnitPrice(0);
                    setAmount(0);
                    setOnlinePayment(0);
                    setCashPayment(0);
                  }}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    saleMode === 'gift'
                      ? 'bg-purple-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white/70'
                  }`}
                >
                  Gift (F.O.C)
                </button>
              </div>
              {isLooseSale && (
                <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  Loose Eggs Sale — Quantity reduces Rejection / Broken Eggs.
                </p>
              )}
            </div>
          )}

          {isSale && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Quantity (Eggs)</label>
                  <input
                    type="number"
                    min={0}
                    value={quantity}
                    onChange={(e) => handleQtyOrPriceChange(Number(e.target.value), unitPrice)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono font-bold"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    {(quantity / 360).toFixed(1)} cartons
                  </span>
                </div>
                {!isGift && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Unit Price (Rs/egg)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={unitPrice}
                      onChange={(e) => handleQtyOrPriceChange(quantity, Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Rs. {Math.round(unitPrice * 360).toLocaleString()} / ctn
                    </span>
                  </div>
                )}
              </div>

              <div className={`grid grid-cols-1 ${isGift ? '' : 'sm:grid-cols-2'} gap-3.5`}>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isGift ? 'Person Name (Gift Recipient)' : 'Party / Buyer Name'}
                  </label>
                  <input
                    type="text"
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder={isGift ? 'e.g. Dr. Arafat / Guest Name' : 'e.g. Ahmed Traders'}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                {!isGift && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Vehicle Number</label>
                    <input
                      type="text"
                      value={vehicleNumber}
                      onChange={(e) => setVehicleNumber(e.target.value)}
                      placeholder="e.g. ABC"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono"
                    />
                  </div>
                )}
              </div>

              {!isGift && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Online / Bank Payment (PKR)</label>
                      <input
                        type="number"
                        min={0}
                        value={onlinePayment}
                        onChange={(e) => handlePaymentSplitChange(Number(e.target.value), cashPayment)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 outline-none font-mono font-semibold text-teal-800"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Cash Payment (PKR)</label>
                      <input
                        type="number"
                        min={0}
                        value={cashPayment}
                        onChange={(e) => handlePaymentSplitChange(onlinePayment, Number(e.target.value))}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono font-semibold text-emerald-800"
                      />
                    </div>
                  </div>

                  {bankAccounts.length > 0 && (
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Deposit Bank Account
                      </label>
                      <select
                        value={bankId}
                        onChange={(e) => setBankId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold bg-white"
                      >
                        <option value="">Unassigned / General Online</option>
                        {bankAccounts.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.bankName} — {b.accountTitle}
                            {b.accountNumber ? ` (${b.accountNumber})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {!isGift && (
            <div>
              <label className="block font-bold text-slate-700 mb-1">Total Amount (PKR)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                value={amount}
                onChange={(e) => {
                  const nextAmt = Number(e.target.value);
                  setAmount(nextAmt);
                  if (isSale && quantity > 0 && nextAmt > 0) {
                    setUnitPrice(Number((nextAmt / quantity).toFixed(2)));
                  }
                }}
                className={`w-full px-3 py-2.5 border border-slate-300 rounded-xl outline-none font-mono font-black text-base ${
                  isSale ? 'text-emerald-800 focus:ring-2 focus:ring-emerald-500' : 'text-rose-700 focus:ring-2 focus:ring-rose-500'
                }`}
              />
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">Description &amp; Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Transaction notes or voucher particulars..."
              className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div className="flex justify-end space-x-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold shadow-sm cursor-pointer"
            >
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
