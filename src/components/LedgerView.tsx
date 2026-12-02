import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Wheat,
  Users,
  Plus,
  Search,
  Download,
  FileText,
  Edit3,
  Trash2,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Truck,
  CheckCircle2,
  AlertCircle,
  ArrowUpDown,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import {
  BankAccount,
  FeedDistributor,
  FeedLedgerEntry,
  FeedLedgerEntryType,
  FeedPaymentBasis,
  Flock,
  PartnerLedgerEntry,
  PartnerLedgerEntryType,
  PartnerProfile,
} from '../types/farm';
import { downloadRecordsCSV, downloadRecordsPDF } from '../utils/exportRecords';

interface LedgerViewProps {
  flocks: Flock[];
  bankAccounts: BankAccount[];
  distributors: FeedDistributor[];
  feedLedger: FeedLedgerEntry[];
  partners: PartnerProfile[];
  partnerLedger: PartnerLedgerEntry[];
  onAddDistributor: (d: Omit<FeedDistributor, 'id'> & { id?: string }) => Promise<void>;
  onEditDistributor?: (d: FeedDistributor) => Promise<void>;
  onDeleteDistributor?: (id: string) => Promise<void>;
  onAddFeedLedgerEntry: (e: Omit<FeedLedgerEntry, 'id'> & { id?: string }) => Promise<void>;
  onEditFeedLedgerEntry?: (e: FeedLedgerEntry) => Promise<void>;
  onDeleteFeedLedgerEntry?: (id: string) => Promise<void>;
  onAddPartner: (p: Omit<PartnerProfile, 'id'> & { id?: string }) => Promise<void>;
  onEditPartner?: (p: PartnerProfile) => Promise<void>;
  onDeletePartner?: (id: string) => Promise<void>;
  onAddPartnerLedgerEntry: (e: Omit<PartnerLedgerEntry, 'id'> & { id?: string }) => Promise<void>;
  onEditPartnerLedgerEntry?: (e: PartnerLedgerEntry) => Promise<void>;
  onDeletePartnerLedgerEntry?: (id: string) => Promise<void>;
  canEdit?: boolean;
  canDelete?: boolean;
}

const fmtNum = (n: number) => Math.round(Number(n) || 0).toLocaleString('en-PK');

const fmtDrCr = (bal: number) => {
  const rounded = Math.round(bal);
  if (rounded === 0) return '0 Dr';
  return rounded > 0 ? `${Math.abs(rounded).toLocaleString('en-PK')} Dr` : `${Math.abs(rounded).toLocaleString('en-PK')} Cr`;
};

const fmtDateDisplay = (iso: string) => {
  if (!iso) return '—';
  const parts = iso.split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return iso;
};

export const LedgerView: React.FC<LedgerViewProps> = ({
  flocks,
  bankAccounts,
  distributors,
  feedLedger,
  partners,
  partnerLedger,
  onAddDistributor,
  onEditDistributor,
  onDeleteDistributor,
  onAddFeedLedgerEntry,
  onEditFeedLedgerEntry,
  onDeleteFeedLedgerEntry,
  onAddPartner,
  onEditPartner,
  onDeletePartner,
  onAddPartnerLedgerEntry,
  onEditPartnerLedgerEntry,
  onDeletePartnerLedgerEntry,
  canEdit = false,
  canDelete = false,
}) => {
  const [activeTab, setActiveTab] = useState<'feed' | 'partners'>('feed');

  // ---------- FEED LEDGER STATE ----------
  const [selectedUnit, setSelectedUnit] = useState<string>('all');
  const [selectedDistributorId, setSelectedDistributorId] = useState<string>('all');
  const [basisFilter, setBasisFilter] = useState<'all' | FeedPaymentBasis>('all');
  const [feedSearch, setFeedSearch] = useState('');
  const [feedStartDate, setFeedStartDate] = useState('');
  const [feedEndDate, setFeedEndDate] = useState('');
  const [feedSortDesc, setFeedSortDesc] = useState(false);
  const [feedPage, setFeedPage] = useState(1);
  const [feedPageSize, setFeedPageSize] = useState(10);
  const [viewingFeedRow, setViewingFeedRow] = useState<
    (FeedLedgerEntry & { displaySr: number; runningBalance: number }) | null
  >(null);
  const [viewingPartnerRow, setViewingPartnerRow] = useState<
    (PartnerLedgerEntry & { cashIn: number; cashOut: number; runningBalance: number }) | null
  >(null);

  // Feed Modals
  const [showDistributorModal, setShowDistributorModal] = useState(false);
  const [editingDistributor, setEditingDistributor] = useState<FeedDistributor | null>(null);
  const [distForm, setDistForm] = useState({
    name: '',
    accountCode: '',
    accountTitle: 'A & A P/F MULTAN',
    contactPerson: '',
    phone: '',
    address: '',
    flockId: '10',
    openingBalance: '0',
    notes: '',
  });

  const [showFeedEntryModal, setShowFeedEntryModal] = useState(false);
  const [editingFeedEntry, setEditingFeedEntry] = useState<FeedLedgerEntry | null>(null);
  const [feedForm, setFeedForm] = useState<{
    entryType: FeedLedgerEntryType;
    distributorId: string;
    flockId: string;
    date: string;
    voucherNo: string;
    vehicleNo: string;
    description: string;
    subParty: string;
    qty: string;
    rate: string;
    amount: string;
    discount: string;
    freight: string;
    addition: string;
    debit: string;
    credit: string;
    notes: string;
  }>({
    entryType: 'credit_purchase',
    distributorId: distributors[0]?.id || 'dist-mukhtar-feeds',
    flockId: '10',
    date: new Date().toISOString().slice(0, 10),
    voucherNo: '',
    vehicleNo: '',
    description: 'Sale MF-13-C-LAYER CAGES',
    subParty: 'A&A PF MANGA PULL DUNYAPUR ROAD MULTAN',
    qty: '250',
    rate: '6365',
    amount: String(250 * 6365),
    discount: '0',
    freight: '0',
    addition: '0',
    debit: String(250 * 6365),
    credit: '0',
    notes: '',
  });
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // ---------- PARTNER LEDGER STATE ----------
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('all');
  const [partnerTypeFilter, setPartnerTypeFilter] = useState<'all' | PartnerLedgerEntryType>('all');
  const [partnerSearch, setPartnerSearch] = useState('');
  const [partnerStartDate, setPartnerStartDate] = useState('');
  const [partnerEndDate, setPartnerEndDate] = useState('');
  const [partnerPage, setPartnerPage] = useState(1);
  const [partnerPageSize, setPartnerPageSize] = useState(10);

  // Partner Modals
  const [showPartnerModal, setShowPartnerModal] = useState(false);
  const [editingPartner, setEditingPartner] = useState<PartnerProfile | null>(null);
  const [partnerForm, setPartnerForm] = useState({
    name: '',
    phone: '',
    email: '',
    sharePercent: '',
    initialInvestment: '0',
    openingDate: new Date().toISOString().slice(0, 10),
    status: 'Active' as 'Active' | 'Inactive',
    notes: '',
  });

  const [showPartnerEntryModal, setShowPartnerEntryModal] = useState(false);
  const [editingPartnerEntry, setEditingPartnerEntry] = useState<PartnerLedgerEntry | null>(null);
  const [partnerEntryForm, setPartnerEntryForm] = useState<{
    partnerId: string;
    entryType: PartnerLedgerEntryType;
    date: string;
    amount: string;
    paymentMode: string;
    bankName: string;
    voucherNo: string;
    description: string;
    notes: string;
  }>({
    partnerId: partners[0]?.id || '',
    entryType: 'cash_in',
    date: new Date().toISOString().slice(0, 10),
    amount: '',
    paymentMode: 'Cash',
    bankName: '',
    voucherNo: '',
    description: '',
    notes: '',
  });

  const unitOptions = useMemo(() => {
    const base = [
      { id: '8', name: 'Unit 1' },
      { id: '9', name: 'Unit 2' },
      { id: '10', name: 'Unit 3' },
    ];
    flocks.forEach((f) => {
      if (!base.some((b) => b.id === String(f.id))) {
        base.push({ id: String(f.id), name: f.name });
      }
    });
    return base;
  }, [flocks]);

  const getFlockName = (fid: string) =>
    unitOptions.find((u) => u.id === String(fid))?.name ||
    (String(fid) === '9' ? 'Unit 2' : String(fid) === '10' ? 'Unit 3' : 'Unit 1');

  // ---------- FEED LEDGER CALCULATIONS ----------
  const distributorSummaries = useMemo(() => {
    return distributors.map((d) => {
      const entries = feedLedger.filter((e) => e.distributorId === d.id);
      const totalDebit = entries.reduce((s, e) => s + (Number(e.debit) || 0), 0);
      const totalCredit = entries.reduce((s, e) => s + (Number(e.credit) || 0), 0);
      const totalBags = entries.reduce((s, e) => s + (Number(e.qty) || 0), 0);
      const balance = (Number(d.openingBalance) || 0) + totalDebit - totalCredit;
      return {
        distributor: d,
        entriesCount: entries.length,
        totalDebit,
        totalCredit,
        totalBags,
        balance,
      };
    });
  }, [distributors, feedLedger]);

  // Compute running balance chronologically per distributor (or overall filtered scope)
  const feedRowsWithRunningBalance = useMemo(() => {
    const matchingDistIds = new Set(
      distributors
        .filter((d) => selectedDistributorId === 'all' || d.id === selectedDistributorId)
        .map((d) => d.id)
    );

    const baseOpening = distributors
      .filter((d) => matchingDistIds.has(d.id) && (selectedUnit === 'all' || String(d.flockId) === selectedUnit))
      .reduce((s, d) => s + (Number(d.openingBalance) || 0), 0);

    // Chronological sort (oldest to newest) before computing running balance
    const chronological = [...feedLedger]
      .filter((e) => {
        if (selectedDistributorId !== 'all' && e.distributorId !== selectedDistributorId) return false;
        if (selectedUnit !== 'all' && String(e.flockId) !== selectedUnit) return false;
        if (basisFilter !== 'all' && e.paymentBasis !== basisFilter) return false;
        if (feedStartDate && e.date < feedStartDate) return false;
        if (feedEndDate && e.date > feedEndDate) return false;
        if (feedSearch.trim()) {
          const q = feedSearch.trim().toLowerCase();
          const hay = [
            e.voucherNo,
            e.vehicleNo,
            e.description,
            e.subParty,
            e.distributorName,
            e.flockName,
            e.notes,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = a.date.localeCompare(b.date);
        if (cmp !== 0) return cmp;
        const srA = a.srNo ?? a.trackingId ?? 0;
        const srB = b.srNo ?? b.trackingId ?? 0;
        return srA - srB;
      });

    let running = baseOpening;
    const withBalance = chronological.map((row, index) => {
      running = running + (Number(row.debit) || 0) - (Number(row.credit) || 0);
      return {
        ...row,
        displaySr: row.srNo ?? index + 1,
        runningBalance: running,
      };
    });

    return {
      openingBalance: baseOpening,
      closingBalance: running,
      rows: feedSortDesc ? [...withBalance].reverse() : withBalance,
      totals: chronological.reduce(
        (acc, r) => ({
          qty: acc.qty + (Number(r.qty) || 0),
          amount: acc.amount + (Number(r.amount) || 0),
          discount: acc.discount + (Number(r.discount) || 0),
          freight: acc.freight + (Number(r.freight) || 0),
          addition: acc.addition + (Number(r.addition) || 0),
          debit: acc.debit + (Number(r.debit) || 0),
          credit: acc.credit + (Number(r.credit) || 0),
        }),
        { qty: 0, amount: 0, discount: 0, freight: 0, addition: 0, debit: 0, credit: 0 }
      ),
    };
  }, [
    distributors,
    feedLedger,
    selectedDistributorId,
    selectedUnit,
    basisFilter,
    feedStartDate,
    feedEndDate,
    feedSearch,
    feedSortDesc,
  ]);

  // ---------- PARTNER LEDGER CALCULATIONS ----------
  const partnerSummaries = useMemo(() => {
    return partners.map((p) => {
      const entries = partnerLedger.filter((e) => e.partnerId === p.id);
      const totalCashIn = entries
        .filter((e) => e.entryType === 'cash_in')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const totalCashOut = entries
        .filter((e) => e.entryType === 'cash_out')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const initialInv = Number(p.initialInvestment) || 0;
      const netBalance = initialInv + totalCashIn - totalCashOut;
      return {
        partner: p,
        initialInvestment: initialInv,
        totalCashIn,
        totalCashOut,
        netBalance,
        txCount: entries.length,
      };
    });
  }, [partners, partnerLedger]);

  const partnerLedgerComputed = useMemo(() => {
    const activePartners = partners.filter(
      (p) => selectedPartnerId === 'all' || p.id === selectedPartnerId
    );
    const totalInitial = activePartners.reduce((s, p) => s + (Number(p.initialInvestment) || 0), 0);

    const chronological = [...partnerLedger]
      .filter((e) => {
        if (selectedPartnerId !== 'all' && e.partnerId !== selectedPartnerId) return false;
        if (partnerTypeFilter !== 'all' && e.entryType !== partnerTypeFilter) return false;
        if (partnerStartDate && e.date < partnerStartDate) return false;
        if (partnerEndDate && e.date > partnerEndDate) return false;
        if (partnerSearch.trim()) {
          const q = partnerSearch.trim().toLowerCase();
          const hay = [
            e.partnerName,
            e.voucherNo,
            e.description,
            e.paymentMode,
            e.bankName,
            e.notes,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = a.date.localeCompare(b.date);
        if (cmp !== 0) return cmp;
        return (a.trackingId ?? 0) - (b.trackingId ?? 0);
      });

    let running = totalInitial;
    const rows = chronological.map((row) => {
      const cashIn = row.entryType === 'cash_in' ? Number(row.amount) || 0 : 0;
      const cashOut = row.entryType === 'cash_out' ? Number(row.amount) || 0 : 0;
      running = running + cashIn - cashOut;
      return {
        ...row,
        cashIn,
        cashOut,
        runningBalance: running,
      };
    });

    const totalCashIn = rows.reduce((s, r) => s + r.cashIn, 0);
    const totalCashOut = rows.reduce((s, r) => s + r.cashOut, 0);

    return {
      totalInitial,
      totalCashIn,
      totalCashOut,
      closingBalance: running,
      rows,
    };
  }, [partners, partnerLedger, selectedPartnerId, partnerTypeFilter, partnerSearch, partnerStartDate, partnerEndDate]);

  useEffect(() => {
    setFeedPage(1);
  }, [selectedUnit, selectedDistributorId, basisFilter, feedSearch, feedStartDate, feedEndDate, feedSortDesc, feedPageSize]);

  useEffect(() => {
    setPartnerPage(1);
  }, [selectedPartnerId, partnerTypeFilter, partnerSearch, partnerStartDate, partnerEndDate, partnerPageSize]);

  const feedTotalPages = Math.max(1, Math.ceil(feedRowsWithRunningBalance.rows.length / feedPageSize));
  const safeFeedPage = Math.min(feedPage, feedTotalPages);
  const feedStartIdx = (safeFeedPage - 1) * feedPageSize;
  const paginatedFeedRows = useMemo(
    () => feedRowsWithRunningBalance.rows.slice(feedStartIdx, feedStartIdx + feedPageSize),
    [feedRowsWithRunningBalance.rows, feedStartIdx, feedPageSize]
  );

  const partnerTotalPages = Math.max(1, Math.ceil(partnerLedgerComputed.rows.length / partnerPageSize));
  const safePartnerPage = Math.min(partnerPage, partnerTotalPages);
  const partnerStartIdx = (safePartnerPage - 1) * partnerPageSize;
  const paginatedPartnerRows = useMemo(
    () => partnerLedgerComputed.rows.slice(partnerStartIdx, partnerStartIdx + partnerPageSize),
    [partnerLedgerComputed.rows, partnerStartIdx, partnerPageSize]
  );

  // ---------- HANDLERS: FEED DISTRIBUTOR ----------
  const openAddDistributorModal = () => {
    setEditingDistributor(null);
    setFormError(null);
    setDistForm({
      name: '',
      accountCode: '',
      accountTitle: 'A & A P/F MULTAN',
      contactPerson: '',
      phone: '',
      address: '',
      flockId: selectedUnit !== 'all' ? selectedUnit : '10',
      openingBalance: '0',
      notes: '',
    });
    setShowDistributorModal(true);
  };

  const openEditDistributorModal = (d: FeedDistributor) => {
    setEditingDistributor(d);
    setFormError(null);
    setDistForm({
      name: d.name,
      accountCode: d.accountCode || '',
      accountTitle: d.accountTitle || '',
      contactPerson: d.contactPerson || '',
      phone: d.phone || '',
      address: d.address || '',
      flockId: String(d.flockId || '10'),
      openingBalance: String(d.openingBalance ?? 0),
      notes: d.notes || '',
    });
    setShowDistributorModal(true);
  };

  const handleSaveDistributor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!distForm.name.trim()) {
      setFormError('Distributor name is required.');
      return;
    }
    setFormSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: distForm.name.trim(),
        accountCode: distForm.accountCode.trim(),
        accountTitle: distForm.accountTitle.trim(),
        contactPerson: distForm.contactPerson.trim(),
        phone: distForm.phone.trim(),
        address: distForm.address.trim(),
        flockId: distForm.flockId,
        flockName: getFlockName(distForm.flockId),
        openingBalance: Number(distForm.openingBalance) || 0,
        notes: distForm.notes.trim(),
      };
      if (editingDistributor && onEditDistributor) {
        await onEditDistributor({ ...editingDistributor, ...payload });
      } else {
        await onAddDistributor(payload);
      }
      setShowDistributorModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save distributor.');
    } finally {
      setFormSaving(false);
    }
  };

  // ---------- HANDLERS: FEED LEDGER ENTRY ----------
  const recalculateFeedAmounts = (
    next: typeof feedForm,
    changedField?: 'qty' | 'rate' | 'discount' | 'freight' | 'addition' | 'entryType'
  ) => {
    const qty = Math.max(0, Number(next.qty) || 0);
    const rate = Math.max(0, Number(next.rate) || 0);
    const discount = Math.max(0, Number(next.discount) || 0);
    const freight = Math.max(0, Number(next.freight) || 0);
    const addition = Math.max(0, Number(next.addition) || 0);

    if (next.entryType === 'credit_purchase' || next.entryType === 'cash_purchase') {
      const amount =
        changedField === 'qty' || changedField === 'rate' || changedField === 'entryType'
          ? Math.round(qty * rate)
          : Math.max(0, Number(next.amount) || 0);
      const netDebit = Math.max(0, Math.round(amount - discount - freight + addition));
      return {
        ...next,
        amount: String(amount),
        debit: String(netDebit),
        credit: next.entryType === 'cash_purchase' ? String(netDebit) : '0',
      };
    }
    if (next.entryType === 'payment') {
      return {
        ...next,
        qty: '0',
        rate: '0',
        amount: '0',
        discount: '0',
        freight: '0',
        addition: '0',
        debit: '0',
      };
    }
    if (next.entryType === 'freight') {
      return {
        ...next,
        qty: '0',
        rate: '0',
        amount: '0',
        discount: '0',
        freight: '0',
        addition: '0',
        credit: '0',
      };
    }
    return next;
  };

  const openAddFeedEntryModal = () => {
    const defaultDistId =
      selectedDistributorId !== 'all'
        ? selectedDistributorId
        : distributors[0]?.id || 'dist-mukhtar-feeds';
    const matchedDist = distributors.find((d) => d.id === defaultDistId);
    const defaultFid = selectedUnit !== 'all' ? selectedUnit : matchedDist?.flockId || '10';
    setEditingFeedEntry(null);
    setFormError(null);
    const qty = 250;
    const rate = 6365;
    const amt = qty * rate;
    setFeedForm({
      entryType: 'credit_purchase',
      distributorId: defaultDistId,
      flockId: defaultFid,
      date: new Date().toISOString().slice(0, 10),
      voucherNo: '',
      vehicleNo: '',
      description: 'Sale MF-13-C-LAYER CAGES(20th-76th WEEK)',
      subParty: 'A&A PF MANGA PULL DUNYAPUR ROAD MULTAN',
      qty: String(qty),
      rate: String(rate),
      amount: String(amt),
      discount: '0',
      freight: '0',
      addition: '0',
      debit: String(amt),
      credit: '0',
      notes: '',
    });
    setShowFeedEntryModal(true);
  };

  const openEditFeedEntryModal = (entry: FeedLedgerEntry) => {
    setEditingFeedEntry(entry);
    setFormError(null);
    setFeedForm({
      entryType: entry.entryType,
      distributorId: entry.distributorId,
      flockId: String(entry.flockId),
      date: entry.date,
      voucherNo: entry.voucherNo || '',
      vehicleNo: entry.vehicleNo || '',
      description: entry.description || '',
      subParty: entry.subParty || '',
      qty: String(entry.qty || 0),
      rate: String(entry.rate || 0),
      amount: String(entry.amount || 0),
      discount: String(entry.discount || 0),
      freight: String(entry.freight || 0),
      addition: String(entry.addition || 0),
      debit: String(entry.debit || 0),
      credit: String(entry.credit || 0),
      notes: entry.notes || '',
    });
    setShowFeedEntryModal(true);
  };

  const handleSaveFeedEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const dist = distributors.find((d) => d.id === feedForm.distributorId);
    if (!dist) {
      setFormError('Please select a feed distributor.');
      return;
    }
    if (!feedForm.description.trim()) {
      setFormError('Please enter a description.');
      return;
    }
    const debit = Math.max(0, Number(feedForm.debit) || 0);
    const credit = Math.max(0, Number(feedForm.credit) || 0);
    if (debit === 0 && credit === 0 && feedForm.entryType !== 'adjustment') {
      setFormError('Either Debit or Credit amount must be greater than 0.');
      return;
    }

    const paymentBasis: FeedPaymentBasis =
      feedForm.entryType === 'payment'
        ? 'Payment'
        : feedForm.entryType === 'cash_purchase' || feedForm.entryType === 'freight'
        ? 'Cash'
        : 'Credit';

    setFormSaving(true);
    setFormError(null);
    try {
      const payload = {
        distributorId: dist.id,
        distributorName: dist.name,
        flockId: feedForm.flockId,
        flockName: getFlockName(feedForm.flockId),
        date: feedForm.date,
        voucherNo: feedForm.voucherNo.trim(),
        vehicleNo: feedForm.vehicleNo.trim(),
        entryType: feedForm.entryType,
        paymentBasis,
        description: feedForm.description.trim(),
        subParty: feedForm.subParty.trim(),
        qty: Math.max(0, Number(feedForm.qty) || 0),
        rate: Math.max(0, Number(feedForm.rate) || 0),
        amount: Math.max(0, Number(feedForm.amount) || 0),
        discount: Math.max(0, Number(feedForm.discount) || 0),
        freight: Math.max(0, Number(feedForm.freight) || 0),
        addition: Math.max(0, Number(feedForm.addition) || 0),
        debit,
        credit,
        notes: feedForm.notes.trim(),
      };
      if (editingFeedEntry && onEditFeedLedgerEntry) {
        await onEditFeedLedgerEntry({ ...editingFeedEntry, ...payload });
      } else {
        await onAddFeedLedgerEntry(payload);
      }
      setShowFeedEntryModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save feed ledger entry.');
    } finally {
      setFormSaving(false);
    }
  };

  // ---------- HANDLERS: PARTNERS ----------
  const openAddPartnerModal = () => {
    setEditingPartner(null);
    setFormError(null);
    setPartnerForm({
      name: '',
      phone: '',
      email: '',
      sharePercent: '',
      initialInvestment: '0',
      openingDate: new Date().toISOString().slice(0, 10),
      status: 'Active',
      notes: '',
    });
    setShowPartnerModal(true);
  };

  const openEditPartnerModal = (p: PartnerProfile) => {
    setEditingPartner(p);
    setFormError(null);
    setPartnerForm({
      name: p.name,
      phone: p.phone || '',
      email: p.email || '',
      sharePercent: String(p.sharePercent ?? ''),
      initialInvestment: String(p.initialInvestment ?? 0),
      openingDate: p.openingDate || new Date().toISOString().slice(0, 10),
      status: p.status || 'Active',
      notes: p.notes || '',
    });
    setShowPartnerModal(true);
  };

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerForm.name.trim()) {
      setFormError('Partner name is required.');
      return;
    }
    const initInv = Number(partnerForm.initialInvestment);
    if (!Number.isFinite(initInv) || initInv < 0) {
      setFormError('Initial investment must be 0 or greater.');
      return;
    }
    setFormSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: partnerForm.name.trim(),
        phone: partnerForm.phone.trim(),
        email: partnerForm.email.trim(),
        sharePercent: Math.max(0, Number(partnerForm.sharePercent) || 0),
        initialInvestment: initInv,
        openingDate: partnerForm.openingDate || new Date().toISOString().slice(0, 10),
        status: partnerForm.status,
        notes: partnerForm.notes.trim(),
      };
      if (editingPartner && onEditPartner) {
        await onEditPartner({ ...editingPartner, ...payload });
      } else {
        await onAddPartner(payload);
      }
      setShowPartnerModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save partner.');
    } finally {
      setFormSaving(false);
    }
  };

  const openAddPartnerEntryModal = (defaultType: PartnerLedgerEntryType = 'cash_in') => {
    const defaultPid =
      selectedPartnerId !== 'all' ? selectedPartnerId : partners[0]?.id || '';
    setEditingPartnerEntry(null);
    setFormError(null);
    setPartnerEntryForm({
      partnerId: defaultPid,
      entryType: defaultType,
      date: new Date().toISOString().slice(0, 10),
      amount: '',
      paymentMode: 'Cash',
      bankName: bankAccounts[0]?.bankName || '',
      voucherNo: '',
      description:
        defaultType === 'cash_in'
          ? 'Cash paid to business by partner'
          : 'Cash received by partner from business',
      notes: '',
    });
    setShowPartnerEntryModal(true);
  };

  const openEditPartnerEntryModal = (entry: PartnerLedgerEntry) => {
    setEditingPartnerEntry(entry);
    setFormError(null);
    setPartnerEntryForm({
      partnerId: entry.partnerId,
      entryType: entry.entryType,
      date: entry.date,
      amount: String(entry.amount),
      paymentMode: entry.paymentMode || 'Cash',
      bankName: entry.bankName || '',
      voucherNo: entry.voucherNo || '',
      description: entry.description || '',
      notes: entry.notes || '',
    });
    setShowPartnerEntryModal(true);
  };

  const handleSavePartnerEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const partner = partners.find((p) => p.id === partnerEntryForm.partnerId);
    if (!partner) {
      setFormError('Please select a partner.');
      return;
    }
    const amt = Number(partnerEntryForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Amount must be greater than 0.');
      return;
    }
    if (!partnerEntryForm.description.trim()) {
      setFormError('Please enter a description.');
      return;
    }
    setFormSaving(true);
    setFormError(null);
    try {
      const payload = {
        partnerId: partner.id,
        partnerName: partner.name,
        date: partnerEntryForm.date,
        entryType: partnerEntryForm.entryType,
        amount: amt,
        paymentMode: partnerEntryForm.paymentMode,
        bankName: partnerEntryForm.bankName.trim(),
        voucherNo: partnerEntryForm.voucherNo.trim(),
        description: partnerEntryForm.description.trim(),
        notes: partnerEntryForm.notes.trim(),
      };
      if (editingPartnerEntry && onEditPartnerLedgerEntry) {
        await onEditPartnerLedgerEntry({ ...editingPartnerEntry, ...payload });
      } else {
        await onAddPartnerLedgerEntry(payload);
      }
      setShowPartnerEntryModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save partner ledger entry.');
    } finally {
      setFormSaving(false);
    }
  };

  // ---------- EXPORTS ----------
  const handleExportFeed = (format: 'csv' | 'pdf') => {
    const distLabel =
      selectedDistributorId === 'all'
        ? 'All Feed Distributors'
        : distributors.find((d) => d.id === selectedDistributorId)?.name || 'Distributor';
    const unitLabel = selectedUnit === 'all' ? 'All Units' : getFlockName(selectedUnit);
    const cols = [
      { header: 'Sr#', align: 'right' as const },
      { header: 'Date', align: 'left' as const },
      { header: 'Voucher', align: 'left' as const },
      { header: 'VehicleNo', align: 'left' as const },
      { header: 'Unit', align: 'left' as const },
      { header: 'Description', align: 'left' as const },
      { header: 'Basis', align: 'left' as const },
      { header: 'Qty', align: 'right' as const },
      { header: 'Rate', align: 'right' as const },
      { header: 'Amount', align: 'right' as const },
      { header: 'Discount', align: 'right' as const },
      { header: 'Freight', align: 'right' as const },
      { header: 'Addition', align: 'right' as const },
      { header: 'Debit', align: 'right' as const },
      { header: 'Credit', align: 'right' as const },
      { header: 'Balance', align: 'right' as const },
    ];
    const rows = feedRowsWithRunningBalance.rows.map((r) => [
      r.displaySr,
      fmtDateDisplay(r.date),
      r.voucherNo,
      r.vehicleNo || '',
      r.flockName,
      r.description,
      r.paymentBasis,
      r.qty !== 0 ? fmtNum(r.qty) : '0',
      r.rate ? fmtNum(r.rate) : '0',
      fmtNum(r.amount),
      fmtNum(r.discount),
      fmtNum(r.freight),
      fmtNum(r.addition),
      r.debit < 0 ? `(${fmtNum(Math.abs(r.debit))})` : fmtNum(r.debit),
      fmtNum(r.credit),
      fmtDrCr(r.runningBalance),
    ]);
    const t = feedRowsWithRunningBalance.totals;
    const totalsRow = [
      'Total',
      '',
      '',
      '',
      '',
      '',
      '',
      fmtNum(t.qty),
      '',
      fmtNum(t.amount),
      fmtNum(t.discount),
      fmtNum(t.freight),
      fmtNum(t.addition),
      fmtNum(t.debit),
      fmtNum(t.credit),
      fmtDrCr(feedRowsWithRunningBalance.closingBalance),
    ];

    if (format === 'csv') {
      downloadRecordsCSV({
        filenameBase: `feed_ledger_${distLabel}_${unitLabel}`,
        columns: cols,
        rows: [...rows, totalsRow],
      });
    } else {
      downloadRecordsPDF({
        title: `Feed Ledger Statement — ${distLabel}`,
        subtitle: `${unitLabel} • Credit & Cash Feed Supply Ledger`,
        filenameBase: `feed_ledger_${distLabel}_${unitLabel}`,
        columns: cols,
        rows,
        totalsRow,
        orientation: 'landscape',
      });
    }
  };

  const handleExportPartner = (format: 'csv' | 'pdf') => {
    const partnerLabel =
      selectedPartnerId === 'all'
        ? 'All Partners'
        : partners.find((p) => p.id === selectedPartnerId)?.name || 'Partner';
    const cols = [
      { header: 'Date', align: 'left' as const },
      { header: 'Voucher', align: 'left' as const },
      { header: 'Partner', align: 'left' as const },
      { header: 'Type', align: 'left' as const },
      { header: 'Mode / Bank', align: 'left' as const },
      { header: 'Description', align: 'left' as const },
      { header: 'Cash In (+)', align: 'right' as const },
      { header: 'Cash Out (-)', align: 'right' as const },
      { header: 'Balance', align: 'right' as const },
    ];
    const rows = partnerLedgerComputed.rows.map((r) => [
      fmtDateDisplay(r.date),
      r.voucherNo || '—',
      r.partnerName,
      r.entryType === 'cash_in' ? 'Cash In (Paid to Business)' : 'Cash Out (Received by Partner)',
      r.bankName ? `${r.paymentMode} • ${r.bankName}` : r.paymentMode,
      r.description,
      fmtNum(r.cashIn),
      fmtNum(r.cashOut),
      `Rs. ${fmtNum(r.runningBalance)}`,
    ]);
    const totalsRow = [
      'Totals',
      '',
      '',
      `Initial Inv: Rs. ${fmtNum(partnerLedgerComputed.totalInitial)}`,
      '',
      '',
      fmtNum(partnerLedgerComputed.totalCashIn),
      fmtNum(partnerLedgerComputed.totalCashOut),
      `Rs. ${fmtNum(partnerLedgerComputed.closingBalance)}`,
    ];

    if (format === 'csv') {
      downloadRecordsCSV({
        filenameBase: `partner_ledger_${partnerLabel}`,
        columns: cols,
        rows: [...rows, totalsRow],
      });
    } else {
      downloadRecordsPDF({
        title: `Partners Capital & Cash Ledger — ${partnerLabel}`,
        subtitle: `Initial Investment + Cash Paid In - Cash Received Out`,
        filenameBase: `partner_ledger_${partnerLabel}`,
        columns: cols,
        rows,
        totalsRow,
        orientation: 'landscape',
      });
    }
  };

  const activeDistributorObj = distributors.find((d) => d.id === selectedDistributorId);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-5 h-5 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Ledgers &amp; Partner Accounts
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Feed distributor credit/cash statements and partner capital cash-in / cash-out ledgers
            </p>
          </div>
        </div>

        {/* Section Switcher */}
        <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'feed'
                ? 'bg-white text-emerald-800 shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wheat className="w-4 h-4" />
            <span>Feed Ledger</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('partners')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'partners'
                ? 'bg-white text-emerald-800 shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Partners Ledger</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: FEED LEDGER (DISTRIBUTORS — CREDIT, CASH & PAYMENTS)           */}
      {/* ===================================================================== */}
      {activeTab === 'feed' && (
        <div className="space-y-5">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total Debit (Feed &amp; Freight)
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                Rs. {fmtNum(feedRowsWithRunningBalance.totals.debit)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                Gross Amt: Rs. {fmtNum(feedRowsWithRunningBalance.totals.amount)} • Disc: Rs. {fmtNum(feedRowsWithRunningBalance.totals.discount)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total Credit (Paid / Cash)
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-700">
                Rs. {fmtNum(feedRowsWithRunningBalance.totals.credit)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Bank receipts &amp; cash payments to distributor
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Closing Ledger Balance
              </div>
              <div
                className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
                  feedRowsWithRunningBalance.closingBalance > 0
                    ? 'text-rose-700'
                    : 'text-emerald-700'
                }`}
              >
                Rs. {fmtDrCr(feedRowsWithRunningBalance.closingBalance)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {feedRowsWithRunningBalance.closingBalance > 0
                  ? 'Payable balance (Dr)'
                  : feedRowsWithRunningBalance.closingBalance < 0
                  ? 'Advance credit balance (Cr)'
                  : 'Account settled'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Feed Volume &amp; Charges
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                {fmtNum(feedRowsWithRunningBalance.totals.qty)} Bags
              </div>
              <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                Freight: Rs. {fmtNum(feedRowsWithRunningBalance.totals.freight)} • Add: Rs. {fmtNum(feedRowsWithRunningBalance.totals.addition)}
              </div>
            </div>
          </div>

          {/* Distributor Accounts Strip */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Feed Distributor Accounts</h2>
                <p className="text-xs text-slate-500">
                  Select a distributor to inspect their credit/cash ledger or record a new supply/payment
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openAddDistributorModal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap"
                >
                  <Building2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>+ Add Distributor</span>
                </button>
                <button
                  type="button"
                  onClick={openAddFeedEntryModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Feed / Payment</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setSelectedDistributorId('all')}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  selectedDistributorId === 'all'
                    ? 'border-emerald-600 bg-emerald-50/50'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">All Distributors Combined</span>
                  <span className="text-[11px] font-mono text-slate-500">{feedLedger.length} entries</span>
                </div>
                <div className="mt-2 text-base font-bold font-mono tabular-nums text-slate-900">
                  Rs. {fmtDrCr(
                    distributorSummaries.reduce((s, d) => s + d.balance, 0)
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {distributors.length} registered supplier{distributors.length === 1 ? '' : 's'}
                </div>
              </button>

              {distributorSummaries.map(({ distributor, entriesCount, totalBags, balance }) => {
                const isSelected = selectedDistributorId === distributor.id;
                return (
                  <div
                    key={distributor.id}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDistributorId(distributor.id);
                          if (selectedUnit !== 'all' && String(distributor.flockId) !== selectedUnit) {
                            setSelectedUnit('all');
                          }
                        }}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {distributor.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          {distributor.accountCode
                            ? `Code: ${distributor.accountCode} • ${distributor.flockName}`
                            : distributor.flockName}
                        </div>
                      </button>
                      {(canEdit || canDelete) && (
                        <div className="flex items-center gap-1 shrink-0">
                          {canEdit && onEditDistributor && (
                            <button
                              type="button"
                              onClick={() => openEditDistributorModal(distributor)}
                              className="p-1 text-slate-400 hover:text-emerald-700 cursor-pointer"
                              title="Edit distributor"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete &&
                            onDeleteDistributor &&
                            distributor.id !== 'dist-mukhtar-feeds' &&
                            distributor.id !== 'dist-crystal-feed-unit2' &&
                            distributor.id !== 'dist-crystal-feed-unit1' && (
                            <button
                              type="button"
                              onClick={() => onDeleteDistributor(distributor.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete distributor"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDistributorId(distributor.id);
                        if (selectedUnit !== 'all' && String(distributor.flockId) !== selectedUnit) {
                          setSelectedUnit('all');
                        }
                      }}
                      className="w-full text-left mt-2 cursor-pointer"
                    >
                      <div
                        className={`text-base font-bold font-mono tabular-nums ${
                          balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        Rs. {fmtDrCr(balance)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        {fmtNum(totalBags)} bags • {entriesCount} entries
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Filters & Actions Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Search Ledger
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={feedSearch}
                    onChange={(e) => setFeedSearch(e.target.value)}
                    placeholder="Voucher, vehicle no, feed grade, bank..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Unit</label>
                <select
                  value={selectedUnit}
                  onChange={(e) => {
                    const nextUnit = e.target.value;
                    setSelectedUnit(nextUnit);
                    if (nextUnit !== 'all' && selectedDistributorId !== 'all') {
                      const activeDist = distributors.find((d) => d.id === selectedDistributorId);
                      if (activeDist && String(activeDist.flockId) !== nextUnit) {
                        setSelectedDistributorId('all');
                      }
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">All Units</option>
                  {unitOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Basis</label>
                <select
                  value={basisFilter}
                  onChange={(e) => setBasisFilter(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">All (Credit, Cash, Payment)</option>
                  <option value="Credit">Credit Supply</option>
                  <option value="Cash">Cash / Freight</option>
                  <option value="Payment">Bank / Cash Payment</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">From Date</label>
                <input
                  type="date"
                  value={feedStartDate}
                  onChange={(e) => setFeedStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 font-mono focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">To Date</label>
                <input
                  type="date"
                  value={feedEndDate}
                  onChange={(e) => setFeedEndDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 font-mono focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="text-xs text-slate-600">
                {activeDistributorObj ? (
                  <span>
                    <strong className="text-slate-900">{activeDistributorObj.name}</strong>
                    {activeDistributorObj.accountCode && (
                      <span className="ml-2 font-mono text-slate-500">
                        Account Code: {activeDistributorObj.accountCode}
                      </span>
                    )}
                    {activeDistributorObj.accountTitle && (
                      <span className="ml-2 text-slate-500">
                        • Title: {activeDistributorObj.accountTitle}
                      </span>
                    )}
                  </span>
                ) : (
                  <span>Showing {feedRowsWithRunningBalance.rows.length} feed ledger rows</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-medium mr-1">
                  <span>Page Size:</span>
                  <select
                    value={feedPageSize}
                    onChange={(e) => {
                      setFeedPageSize(Number(e.target.value));
                      setFeedPage(1);
                    }}
                    className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    <option value={10}>10 per page</option>
                    <option value={20}>20 per page</option>
                    <option value={50}>50 per page</option>
                    <option value={100}>100 per page</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setFeedSortDesc((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>{feedSortDesc ? 'Newest First' : 'Oldest First'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportFeed('csv')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportFeed('pdf')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            {/* Feed Ledger Statement Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Voucher</th>
                    <th className="py-2.5 px-3 text-left font-bold">Description</th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Bags</th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Debit</th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Credit</th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Balance</th>
                    <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {feedRowsWithRunningBalance.rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        <div className="font-semibold text-slate-700">
                          No feed ledger entries match the current filters
                        </div>
                        <p className="text-[11px] mt-1">
                          Adjust your filters or add a new feed supply or distributor payment.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    paginatedFeedRows.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setViewingFeedRow(row)}
                        className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {fmtDateDisplay(row.date)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                          {row.voucherNo || '—'}
                        </td>
                        <td className="py-2.5 px-3 min-w-[220px] max-w-[380px]">
                          <div className="font-semibold text-slate-900 truncate" title={row.description}>
                            {row.description}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {row.distributorName} · {row.flockName} · {row.paymentBasis}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {row.qty !== 0 ? fmtNum(row.qty) : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            row.debit < 0 ? 'text-emerald-700' : 'text-slate-900'
                          }`}
                        >
                          {row.debit < 0
                            ? `(${fmtNum(Math.abs(row.debit))})`
                            : row.debit > 0
                            ? fmtNum(row.debit)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                          {row.credit > 0 ? fmtNum(row.credit) : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            row.runningBalance > 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {fmtDrCr(row.runningBalance)}
                        </td>
                        <td
                          className="py-2.5 px-3 text-center whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingFeedRow(row)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                              title="View full entry columns"
                            >
                              <Eye className="w-3.5 h-3.5 text-emerald-700" />
                              <span>View</span>
                            </button>
                            {canEdit && onEditFeedLedgerEntry && (
                              <button
                                type="button"
                                onClick={() => openEditFeedEntryModal(row)}
                                className="p-1 text-slate-400 hover:text-emerald-700 cursor-pointer"
                                title="Edit entry"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && onDeleteFeedLedgerEntry && (
                              <button
                                type="button"
                                onClick={() => onDeleteFeedLedgerEntry(row.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Delete entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {feedRowsWithRunningBalance.rows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                      <td colSpan={3} className="py-2.5 px-3 text-left">
                        Closing Total ({feedRowsWithRunningBalance.rows.length} entries)
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {fmtNum(feedRowsWithRunningBalance.totals.qty)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {fmtNum(feedRowsWithRunningBalance.totals.debit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800 whitespace-nowrap">
                        {fmtNum(feedRowsWithRunningBalance.totals.credit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                        {fmtDrCr(feedRowsWithRunningBalance.closingBalance)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {feedRowsWithRunningBalance.rows.length > 0 && (
              <div className="px-4 py-3 border border-slate-200 rounded-xl bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                <div className="text-slate-600">
                  Showing <span className="font-bold">{feedStartIdx + 1}</span> to{' '}
                  <span className="font-bold">
                    {Math.min(feedStartIdx + feedPageSize, feedRowsWithRunningBalance.rows.length)}
                  </span>{' '}
                  of <span className="font-bold">{feedRowsWithRunningBalance.rows.length}</span> entries ({feedPageSize} per page)
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setFeedPage(1)}
                    disabled={safeFeedPage === 1}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                    title="First Page"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedPage((p) => Math.max(1, p - 1))}
                    disabled={safeFeedPage === 1}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                    title="Previous Page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="px-3 py-1 font-bold bg-white border border-slate-200 rounded-lg">
                    Page {safeFeedPage} of {feedTotalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFeedPage((p) => Math.min(feedTotalPages, p + 1))}
                    disabled={safeFeedPage >= feedTotalPages}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                    title="Next Page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedPage(feedTotalPages)}
                    disabled={safeFeedPage >= feedTotalPages}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                    title="Last Page"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: PARTNERS LEDGER (INITIAL INVESTMENT, CASH IN & CASH OUT)       */}
      {/* ===================================================================== */}
      {activeTab === 'partners' && (
        <div className="space-y-5">
          {/* Partner KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Initial Investment
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                Rs. {fmtNum(partnerLedgerComputed.totalInitial)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Opening capital contributed by partners
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Cash Paid to Business (Cash In)
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-700">
                + Rs. {fmtNum(partnerLedgerComputed.totalCashIn)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Additional funds injected into business
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Cash Received by Partners (Cash Out)
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-rose-700">
                - Rs. {fmtNum(partnerLedgerComputed.totalCashOut)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Drawings &amp; cash payouts received by partners
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Net Partner Capital Balance
              </div>
              <div
                className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
                  partnerLedgerComputed.closingBalance >= 0 ? 'text-slate-900' : 'text-rose-700'
                }`}
              >
                Rs. {fmtNum(partnerLedgerComputed.closingBalance)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Initial Investment + Cash In − Cash Out
              </div>
            </div>
          </div>

          {/* Partners Accounts Strip */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Business Partners</h2>
                <p className="text-xs text-slate-500">
                  Track each partner&apos;s initial capital investment, cash paid in, and cash withdrawn
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openAddPartnerModal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5 text-emerald-700" />
                  <span>+ Add Partner</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddPartnerEntryModal('cash_in')}
                  disabled={partners.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Record Cash In / Out</span>
                </button>
              </div>
            </div>

            {partners.length === 0 ? (
              <div className="p-8 border border-dashed border-slate-300 rounded-xl text-center space-y-2.5">
                <div className="text-sm font-bold text-slate-800">No partners added yet</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Add each business partner with their initial investment, then record every cash-in (paid to business) and cash-out (received by partner) transaction.
                </p>
                <button
                  type="button"
                  onClick={openAddPartnerModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add First Partner</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedPartnerId('all')}
                  className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    selectedPartnerId === 'all'
                      ? 'border-emerald-600 bg-emerald-50/50'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">All Partners Combined</span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {partners.length} partner{partners.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="mt-2 text-base font-bold font-mono tabular-nums text-slate-900">
                    Rs. {fmtNum(partnerSummaries.reduce((s, p) => s + p.netBalance, 0))}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Total net capital balance
                  </div>
                </button>

                {partnerSummaries.map(
                  ({ partner, initialInvestment, totalCashIn, totalCashOut, netBalance }) => {
                    const isSelected = selectedPartnerId === partner.id;
                    return (
                      <div
                        key={partner.id}
                        className={`p-3.5 rounded-xl border transition-colors ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50/50'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPartnerId(partner.id)}
                            className="text-left flex-1 min-w-0 cursor-pointer"
                          >
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {partner.name}
                              {partner.sharePercent ? (
                                <span className="ml-1.5 text-[11px] font-mono text-slate-500">
                                  ({partner.sharePercent}%)
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              Init: Rs. {fmtNum(initialInvestment)} • Since {fmtDateDisplay(partner.openingDate)}
                            </div>
                          </button>
                          {(canEdit || canDelete) && (
                            <div className="flex items-center gap-1 shrink-0">
                              {canEdit && onEditPartner && (
                                <button
                                  type="button"
                                  onClick={() => openEditPartnerModal(partner)}
                                  className="p-1 text-slate-400 hover:text-emerald-700 cursor-pointer"
                                  title="Edit partner"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDelete && onDeletePartner && (
                                <button
                                  type="button"
                                  onClick={() => onDeletePartner(partner.id)}
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="Delete partner"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPartnerId(partner.id)}
                          className="w-full text-left mt-2 cursor-pointer"
                        >
                          <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                            Net: Rs. {fmtNum(netBalance)}
                          </div>
                          <div className="mt-1 flex items-center gap-3 text-[11px] font-mono tabular-nums">
                            <span className="text-emerald-700">In: +{fmtNum(totalCashIn)}</span>
                            <span className="text-rose-700">Out: -{fmtNum(totalCashOut)}</span>
                          </div>
                        </button>
                      </div>
                    );
                  }
                )}
              </div>
            )}
          </div>

          {/* Partner Ledger Filters & Statement Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Search Partner Ledger
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={partnerSearch}
                    onChange={(e) => setPartnerSearch(e.target.value)}
                    placeholder="Partner, voucher, bank, description..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Transaction Type
                </label>
                <select
                  value={partnerTypeFilter}
                  onChange={(e) => setPartnerTypeFilter(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">All (Cash In &amp; Cash Out)</option>
                  <option value="cash_in">Cash In (Paid to Business)</option>
                  <option value="cash_out">Cash Out (Received by Partner)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">From Date</label>
                <input
                  type="date"
                  value={partnerStartDate}
                  onChange={(e) => setPartnerStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 font-mono focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">To Date</label>
                <input
                  type="date"
                  value={partnerEndDate}
                  onChange={(e) => setPartnerEndDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 font-mono focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="text-xs text-slate-600">
                Opening / Initial Investment:{' '}
                <strong className="font-mono text-slate-900">
                  Rs. {fmtNum(partnerLedgerComputed.totalInitial)}
                </strong>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-medium mr-1">
                  <span>Page Size:</span>
                  <select
                    value={partnerPageSize}
                    onChange={(e) => {
                      setPartnerPageSize(Number(e.target.value));
                      setPartnerPage(1);
                    }}
                    className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    <option value={10}>10 per page</option>
                    <option value={20}>20 per page</option>
                    <option value={50}>50 per page</option>
                    <option value={100}>100 per page</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => handleExportPartner('csv')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPartner('pdf')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-3 text-left font-bold">Partner</th>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Direction</th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Cash In (+)</th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Cash Out (-)</th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Balance</th>
                    <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {safePartnerPage === 1 && partnerLedgerComputed.totalInitial > 0 && (
                    <tr className="bg-slate-50 font-semibold text-slate-800">
                      <td className="py-2.5 px-3 font-mono text-slate-600">—</td>
                      <td className="py-2.5 px-3">
                        <div>
                          {selectedPartnerId === 'all'
                            ? 'All Partners'
                            : partners.find((p) => p.id === selectedPartnerId)?.name || 'Partner'}
                        </div>
                        <div className="text-[11px] font-normal text-slate-500">
                          Opening Capital Contribution
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        Initial Investment
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        {fmtNum(partnerLedgerComputed.totalInitial)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">—</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                        Rs. {fmtNum(partnerLedgerComputed.totalInitial)}
                      </td>
                      <td />
                    </tr>
                  )}

                  {partnerLedgerComputed.rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        <div className="font-semibold text-slate-700">
                          No partner cash-in or cash-out transactions yet
                        </div>
                        <p className="text-[11px] mt-1">
                          Use &quot;Record Cash In / Out&quot; to log partner contributions or cash payouts.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    paginatedPartnerRows.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setViewingPartnerRow(row)}
                        className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {fmtDateDisplay(row.date)}
                        </td>
                        <td className="py-2.5 px-3 min-w-[180px] max-w-[300px]">
                          <div className="font-semibold text-slate-900 truncate">{row.partnerName}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {row.description}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {row.entryType === 'cash_in' ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                              Cash In (Paid)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              Cash Out (Received)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                          {row.cashIn > 0 ? `+${fmtNum(row.cashIn)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                          {row.cashOut > 0 ? `-${fmtNum(row.cashOut)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          Rs. {fmtNum(row.runningBalance)}
                        </td>
                        <td
                          className="py-2.5 px-3 text-center whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingPartnerRow(row)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                              title="View full transaction details"
                            >
                              <Eye className="w-3.5 h-3.5 text-emerald-700" />
                              <span>View</span>
                            </button>
                            {canEdit && onEditPartnerLedgerEntry && (
                              <button
                                type="button"
                                onClick={() => openEditPartnerEntryModal(row)}
                                className="p-1 text-slate-400 hover:text-emerald-700 cursor-pointer"
                                title="Edit entry"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && onDeletePartnerLedgerEntry && (
                              <button
                                type="button"
                                onClick={() => onDeletePartnerLedgerEntry(row.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Delete entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {partnerLedgerComputed.rows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                      <td colSpan={3} className="py-2.5 px-3">
                        Closing Summary ({partnerLedgerComputed.rows.length} transactions)
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800 whitespace-nowrap">
                        +{fmtNum(partnerLedgerComputed.totalCashIn)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                        -{fmtNum(partnerLedgerComputed.totalCashOut)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        Rs. {fmtNum(partnerLedgerComputed.closingBalance)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {partnerLedgerComputed.rows.length > 0 && (
              <div className="px-4 py-3 border border-slate-200 rounded-xl bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                <div className="text-slate-600">
                  Showing <span className="font-bold">{partnerStartIdx + 1}</span> to{' '}
                  <span className="font-bold">
                    {Math.min(partnerStartIdx + partnerPageSize, partnerLedgerComputed.rows.length)}
                  </span>{' '}
                  of <span className="font-bold">{partnerLedgerComputed.rows.length}</span> transactions ({partnerPageSize} per page)
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setPartnerPage(1)}
                    disabled={safePartnerPage === 1}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                    title="First Page"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPartnerPage((p) => Math.max(1, p - 1))}
                    disabled={safePartnerPage === 1}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                    title="Previous Page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="px-3 py-1 font-bold bg-white border border-slate-200 rounded-lg">
                    Page {safePartnerPage} of {partnerTotalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPartnerPage((p) => Math.min(partnerTotalPages, p + 1))}
                    disabled={safePartnerPage >= partnerTotalPages}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                    title="Next Page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPartnerPage(partnerTotalPages)}
                    disabled={safePartnerPage >= partnerTotalPages}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                    title="Last Page"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: ADD / EDIT FEED DISTRIBUTOR                                  */}
      {/* ===================================================================== */}
      {showDistributorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                <Building2 className="w-4 h-4 text-emerald-700" />
                <span>{editingDistributor ? 'Edit Feed Distributor' : 'Add Feed Distributor'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowDistributorModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveDistributor} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Distributor Name *</label>
                  <input
                    type="text"
                    required
                    value={distForm.name}
                    onChange={(e) => setDistForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Mukhtar Feeds"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Account Code</label>
                  <input
                    type="text"
                    value={distForm.accountCode}
                    onChange={(e) => setDistForm((p) => ({ ...p, accountCode: e.target.value }))}
                    placeholder="e.g. 30200500101142"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Account Title</label>
                  <input
                    type="text"
                    value={distForm.accountTitle}
                    onChange={(e) => setDistForm((p) => ({ ...p, accountTitle: e.target.value }))}
                    placeholder="e.g. A & A P/F MULTAN"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Default Farm Unit</label>
                  <select
                    value={distForm.flockId}
                    onChange={(e) => setDistForm((p) => ({ ...p, flockId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  >
                    {unitOptions.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Opening Balance (Rs.)</label>
                  <input
                    type="number"
                    value={distForm.openingBalance}
                    onChange={(e) => setDistForm((p) => ({ ...p, openingBalance: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={distForm.contactPerson}
                    onChange={(e) => setDistForm((p) => ({ ...p, contactPerson: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={distForm.phone}
                    onChange={(e) => setDistForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Address / Notes</label>
                <input
                  type="text"
                  value={distForm.address}
                  onChange={(e) => setDistForm((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Mill / depot location"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowDistributorModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {formSaving ? 'Saving...' : 'Save Distributor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: ADD / EDIT FEED LEDGER ENTRY                                 */}
      {/* ===================================================================== */}
      {showFeedEntryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 space-y-4 text-xs max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                <Truck className="w-4 h-4 text-emerald-700" />
                <span>
                  {editingFeedEntry ? 'Edit Feed Ledger Entry' : 'Record Feed Supply or Payment'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowFeedEntryModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveFeedEntry} className="space-y-3.5">
              {/* Entry Kind Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'credit_purchase', label: 'Credit Feed Supply' },
                    { id: 'cash_purchase', label: 'Cash Feed Purchase' },
                    { id: 'payment', label: 'Payment to Distributor' },
                    { id: 'freight', label: 'Cash Freight Paid' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setFeedForm((prev) =>
                        recalculateFeedAmounts(
                          {
                            ...prev,
                            entryType: opt.id,
                            description:
                              opt.id === 'payment'
                                ? 'REC IN MBL, A & A P/F MULTAN'
                                : opt.id === 'freight'
                                ? 'CASH PAID; FREIGHT OF FEED'
                                : 'Sale MF-13-C-LAYER CAGES(20th-76th WEEK)',
                          },
                          'entryType'
                        )
                      )
                    }
                    className={`px-3 py-2 rounded-lg border text-center font-bold cursor-pointer transition-colors ${
                      feedForm.entryType === opt.id
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Distributor *</label>
                  <select
                    value={feedForm.distributorId}
                    onChange={(e) => {
                      const d = distributors.find((x) => x.id === e.target.value);
                      setFeedForm((p) => ({
                        ...p,
                        distributorId: e.target.value,
                        flockId: d?.flockId || p.flockId,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  >
                    {distributors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Farm Unit</label>
                  <select
                    value={feedForm.flockId}
                    onChange={(e) => setFeedForm((p) => ({ ...p, flockId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  >
                    {unitOptions.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={feedForm.date}
                    onChange={(e) => setFeedForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Voucher No</label>
                  <input
                    type="text"
                    value={feedForm.voucherNo}
                    onChange={(e) => setFeedForm((p) => ({ ...p, voucherNo: e.target.value }))}
                    placeholder="e.g. SPU1-8630 or BRHO-5853"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Vehicle No</label>
                  <input
                    type="text"
                    value={feedForm.vehicleNo}
                    onChange={(e) => setFeedForm((p) => ({ ...p, vehicleNo: e.target.value }))}
                    placeholder="e.g. FS-5585"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Sub Party</label>
                  <input
                    type="text"
                    value={feedForm.subParty}
                    onChange={(e) => setFeedForm((p) => ({ ...p, subParty: e.target.value }))}
                    placeholder="Farm address / sub party"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Description *</label>
                <input
                  type="text"
                  required
                  value={feedForm.description}
                  onChange={(e) => setFeedForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Feed product or payment description"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                />
              </div>

              {(feedForm.entryType === 'credit_purchase' ||
                feedForm.entryType === 'cash_purchase') && (
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Qty (Bags)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={feedForm.qty}
                      onChange={(e) =>
                        setFeedForm((p) =>
                          recalculateFeedAmounts({ ...p, qty: e.target.value }, 'qty')
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Rate / Bag
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={feedForm.rate}
                      onChange={(e) =>
                        setFeedForm((p) =>
                          recalculateFeedAmounts({ ...p, rate: e.target.value }, 'rate')
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Gross Amt
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={feedForm.amount}
                      onChange={(e) =>
                        setFeedForm((p) =>
                          recalculateFeedAmounts({ ...p, amount: e.target.value })
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Discount
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={feedForm.discount}
                      onChange={(e) =>
                        setFeedForm((p) =>
                          recalculateFeedAmounts({ ...p, discount: e.target.value }, 'discount')
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Freight
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={feedForm.freight}
                      onChange={(e) =>
                        setFeedForm((p) =>
                          recalculateFeedAmounts({ ...p, freight: e.target.value }, 'freight')
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Addition
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={feedForm.addition}
                      onChange={(e) =>
                        setFeedForm((p) =>
                          recalculateFeedAmounts({ ...p, addition: e.target.value }, 'addition')
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Debit (Payable / Invoice Amount Rs.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={feedForm.debit}
                    onChange={(e) => setFeedForm((p) => ({ ...p, debit: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Credit (Cash / Bank Paid Rs.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={feedForm.credit}
                    onChange={(e) => setFeedForm((p) => ({ ...p, credit: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono font-bold text-emerald-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowFeedEntryModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{formSaving ? 'Saving...' : 'Save Ledger Entry'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: ADD / EDIT PARTNER                                           */}
      {/* ===================================================================== */}
      {showPartnerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                <Users className="w-4 h-4 text-emerald-700" />
                <span>{editingPartner ? 'Edit Business Partner' : 'Add Business Partner'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPartnerModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSavePartner} className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Partner Full Name *</label>
                <input
                  type="text"
                  required
                  value={partnerForm.name}
                  onChange={(e) => setPartnerForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Ch. Ahsan Nawaz"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Initial Investment (Rs.) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={partnerForm.initialInvestment}
                    onChange={(e) =>
                      setPartnerForm((p) => ({ ...p, initialInvestment: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Share (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={partnerForm.sharePercent}
                    onChange={(e) =>
                      setPartnerForm((p) => ({ ...p, sharePercent: e.target.value }))
                    }
                    placeholder="e.g. 50"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Opening Date</label>
                  <input
                    type="date"
                    value={partnerForm.openingDate}
                    onChange={(e) =>
                      setPartnerForm((p) => ({ ...p, openingDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={partnerForm.phone}
                    onChange={(e) => setPartnerForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+92 300 ..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={partnerForm.notes}
                  onChange={(e) => setPartnerForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Optional agreement details"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPartnerModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {formSaving ? 'Saving...' : 'Save Partner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: RECORD / EDIT PARTNER CASH IN / CASH OUT                     */}
      {/* ===================================================================== */}
      {showPartnerEntryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                <Users className="w-4 h-4 text-emerald-700" />
                <span>
                  {editingPartnerEntry
                    ? 'Edit Partner Cash Transaction'
                    : 'Record Partner Cash In / Cash Out'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowPartnerEntryModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSavePartnerEntry} className="space-y-3.5">
              {/* Direction Toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPartnerEntryForm((p) => ({
                      ...p,
                      entryType: 'cash_in',
                      description:
                        p.description === 'Cash received by partner from business' || !p.description
                          ? 'Cash paid to business by partner'
                          : p.description,
                    }))
                  }
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border font-bold cursor-pointer ${
                    partnerEntryForm.entryType === 'cash_in'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>Cash In (Paid to Business)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPartnerEntryForm((p) => ({
                      ...p,
                      entryType: 'cash_out',
                      description:
                        p.description === 'Cash paid to business by partner' || !p.description
                          ? 'Cash received by partner from business'
                          : p.description,
                    }))
                  }
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border font-bold cursor-pointer ${
                    partnerEntryForm.entryType === 'cash_out'
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>Cash Out (Received by Partner)</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Partner *</label>
                  <select
                    required
                    value={partnerEntryForm.partnerId}
                    onChange={(e) =>
                      setPartnerEntryForm((p) => ({ ...p, partnerId: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  >
                    <option value="">Select partner...</option>
                    {partners.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={partnerEntryForm.date}
                    onChange={(e) =>
                      setPartnerEntryForm((p) => ({ ...p, date: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Amount (Rs.) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={partnerEntryForm.amount}
                    onChange={(e) =>
                      setPartnerEntryForm((p) => ({ ...p, amount: e.target.value }))
                    }
                    placeholder="e.g. 500000"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={partnerEntryForm.paymentMode}
                    onChange={(e) =>
                      setPartnerEntryForm((p) => ({ ...p, paymentMode: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Online">Online</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bank / Account</label>
                  <input
                    type="text"
                    value={partnerEntryForm.bankName}
                    onChange={(e) =>
                      setPartnerEntryForm((p) => ({ ...p, bankName: e.target.value }))
                    }
                    placeholder="e.g. MBL / MCB / Counter"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Voucher / Ref No</label>
                  <input
                    type="text"
                    value={partnerEntryForm.voucherNo}
                    onChange={(e) =>
                      setPartnerEntryForm((p) => ({ ...p, voucherNo: e.target.value }))
                    }
                    placeholder="Optional receipt/voucher no"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Description *</label>
                <input
                  type="text"
                  required
                  value={partnerEntryForm.description}
                  onChange={(e) =>
                    setPartnerEntryForm((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Purpose or cash movement detail"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPartnerEntryModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{formSaving ? 'Saving...' : 'Save Transaction'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: VIEW FULL FEED LEDGER ENTRY COLUMNS                          */}
      {/* ===================================================================== */}
      {viewingFeedRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setViewingFeedRow(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 space-y-5 text-xs max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Feed Ledger Entry Details</h3>
                <div className="mt-1 text-xs text-slate-500">
                  <span>Sr #{viewingFeedRow.displaySr}</span>
                  <span className="mx-1.5">·</span>
                  <span className="font-mono">{fmtDateDisplay(viewingFeedRow.date)}</span>
                  <span className="mx-1.5">·</span>
                  <span>{viewingFeedRow.distributorName}</span>
                  <span className="mx-1.5">·</span>
                  <span>{viewingFeedRow.flockName}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingFeedRow(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Description
              </div>
              <div className="text-sm font-semibold text-slate-900 leading-relaxed">
                {viewingFeedRow.description}
              </div>
              {viewingFeedRow.subParty && (
                <div className="text-xs text-slate-500">
                  Sub-Party / Account: <span className="text-slate-700 font-medium">{viewingFeedRow.subParty}</span>
                </div>
              )}
              {viewingFeedRow.notes && (
                <div className="text-xs text-slate-500">
                  Notes: <span className="text-slate-700">{viewingFeedRow.notes}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 border-t border-b border-slate-200 py-4">
              <div>
                <div className="text-[11px] text-slate-500">Sr #</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                  {viewingFeedRow.displaySr}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Voucher / DO #</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900">
                  {viewingFeedRow.voucherNo || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Vehicle No</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900">
                  {viewingFeedRow.vehicleNo || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Payment Basis</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {viewingFeedRow.paymentBasis}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500">Qty (Bags)</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                  {viewingFeedRow.qty !== 0 ? fmtNum(viewingFeedRow.qty) : '0'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Rate / Bag</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                  {viewingFeedRow.rate > 0 ? `Rs. ${fmtNum(viewingFeedRow.rate)}` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Gross Amount</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                  Rs. {fmtNum(viewingFeedRow.amount)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Discount (-)</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                  Rs. {fmtNum(viewingFeedRow.discount)}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500">Freight (-)</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                  Rs. {fmtNum(viewingFeedRow.freight)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Addition / Sales Tax (+)</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                  Rs. {fmtNum(viewingFeedRow.addition)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Debit</div>
                <div
                  className={`mt-0.5 font-mono tabular-nums font-bold ${
                    viewingFeedRow.debit < 0 ? 'text-emerald-700' : 'text-slate-900'
                  }`}
                >
                  {viewingFeedRow.debit < 0
                    ? `(Rs. ${fmtNum(Math.abs(viewingFeedRow.debit))})`
                    : `Rs. ${fmtNum(viewingFeedRow.debit)}`}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Credit</div>
                <div className="mt-0.5 font-mono tabular-nums font-bold text-emerald-700">
                  Rs. {fmtNum(viewingFeedRow.credit)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] text-slate-500">Running Ledger Balance</div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums ${
                    viewingFeedRow.runningBalance > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  Rs. {fmtDrCr(viewingFeedRow.runningBalance)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {canEdit && onEditFeedLedgerEntry && (
                  <button
                    type="button"
                    onClick={() => {
                      const row = viewingFeedRow;
                      setViewingFeedRow(null);
                      openEditFeedEntryModal(row);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-700 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Entry</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingFeedRow(null)}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 6: VIEW FULL PARTNER LEDGER TRANSACTION DETAILS                 */}
      {/* ===================================================================== */}
      {viewingPartnerRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setViewingPartnerRow(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-5 text-xs max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Partner Transaction Details</h3>
                <div className="mt-1 text-xs text-slate-500">
                  <span>{viewingPartnerRow.partnerName}</span>
                  <span className="mx-1.5">·</span>
                  <span className="font-mono">{fmtDateDisplay(viewingPartnerRow.date)}</span>
                  <span className="mx-1.5">·</span>
                  <span>
                    {viewingPartnerRow.entryType === 'cash_in'
                      ? 'Cash In (Paid to Business)'
                      : 'Cash Out (Received by Partner)'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingPartnerRow(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Description
              </div>
              <div className="text-sm font-semibold text-slate-900 leading-relaxed">
                {viewingPartnerRow.description}
              </div>
              {viewingPartnerRow.notes && (
                <div className="text-xs text-slate-500">{viewingPartnerRow.notes}</div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 border-t border-b border-slate-200 py-4">
              <div>
                <div className="text-[11px] text-slate-500">Voucher / Ref No</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900">
                  {viewingPartnerRow.voucherNo || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Payment Mode</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {viewingPartnerRow.paymentMode || 'Cash'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Bank / Account</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {viewingPartnerRow.bankName || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Cash In (+)</div>
                <div className="mt-0.5 font-mono tabular-nums font-bold text-emerald-700">
                  {viewingPartnerRow.cashIn > 0 ? `+Rs. ${fmtNum(viewingPartnerRow.cashIn)}` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Cash Out (-)</div>
                <div className="mt-0.5 font-mono tabular-nums font-bold text-rose-700">
                  {viewingPartnerRow.cashOut > 0 ? `-Rs. ${fmtNum(viewingPartnerRow.cashOut)}` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Running Balance</div>
                <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900">
                  Rs. {fmtNum(viewingPartnerRow.runningBalance)}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              {canEdit && onEditPartnerLedgerEntry && (
                <button
                  type="button"
                  onClick={() => {
                    const row = viewingPartnerRow;
                    setViewingPartnerRow(null);
                    openEditPartnerEntryModal(row);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-700 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Entry</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingPartnerRow(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
