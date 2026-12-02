import React, { useState, useMemo, useEffect } from 'react';
import {
  Wheat,
  Droplets,
  Plus,
  Scale,
  TrendingUp,
  Building2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  BarChart2,
  Layers,
  Info,
  Calendar,
  Users,
  AlertTriangle,
  ChevronDown,
  Eye,
  Edit,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Download,
  FileText,
} from 'lucide-react';
import { FeedConsumption, Flock, MortalityLog, Farm } from '../types/farm';
import { getInitialUrlFilters } from '../utils/urlFilters';
import { downloadRecordsCSV, downloadRecordsPDF } from '../utils/exportRecords';
import {
  StatCard,
  PageHeader,
  UIButton,
  UISearchInput,
  UIFilterBar,
  TableCard,
  DateRangePickerBar,
  DatePreset,
  UIInput,
  UISelect,
  UITextarea,
  RecordDetailModal,
} from './ui';

interface ConsumptionViewProps {
  consumptionLogs: FeedConsumption[];
  flocks: Flock[];
  mortalityLogs?: MortalityLog[];
  onOpenRecordModal: (type: 'feed') => void;
  onEditConsumption?: (log: FeedConsumption) => Promise<void> | void;
  onDeleteConsumption?: (log: FeedConsumption) => Promise<void> | void;
  canEdit?: boolean;
  canDelete?: boolean;
  farms?: Farm[];
  selectedFarmId?: string;
  onSelectFarm?: (farmId: string) => void;
}

type ChartViewMode = 'volume' | 'grams' | 'flocks';
type ChartTimeRange = '7d' | '14d' | '30d' | 'all';

export const ConsumptionView: React.FC<ConsumptionViewProps> = ({
  consumptionLogs,
  flocks,
  mortalityLogs = [],
  onOpenRecordModal,
  onEditConsumption,
  onDeleteConsumption,
  canEdit = true,
  canDelete = true,
  farms = [],
  selectedFarmId = 'farm-1',
  onSelectFarm,
}) => {
  const latestDate = useMemo(() => {
    return consumptionLogs[0]?.date || '2026-10-24';
  }, [consumptionLogs]);

  // Edit Consumption Record Modal State
  const [editingLog, setEditingLog] = useState<FeedConsumption | null>(null);
  const [viewingLog, setViewingLog] = useState<FeedConsumption | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editFlockId, setEditFlockId] = useState('8');
  const [editChallanNo, setEditChallanNo] = useState('');
  const [editFeedType, setEditFeedType] = useState('');
  const [editBags, setEditBags] = useState<number>(0);
  const [editFeedKg, setEditFeedKg] = useState<number>(0);
  const [editWaterL, setEditWaterL] = useState<number>(0);
  const [editNotes, setEditNotes] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [editFormError, setEditFormError] = useState<string | null>(null);

  const openEditModal = (log: FeedConsumption) => {
    const bags = log.bags || Math.round((log.feedQuantityKg || 0) / 50);
    setEditFormError(null);
    setEditingLog(log);
    setEditDate(log.date ? log.date.split('T')[0] : getTodayDateStr());
    setEditFlockId(String(log.flockId || '8'));
    setEditChallanNo(log.challanNo || '');
    setEditFeedType(log.feedType || 'Layer Phase-2 Mash (Feed 13)');
    setEditBags(bags);
    setEditFeedKg(log.feedQuantityKg || bags * 50);
    setEditWaterL(log.waterIntakeLiters || 0);
    setEditNotes(log.notes || '');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog) return;
    setEditFormError(null);
    if (!editDate) {
      setEditFormError('Please select a date.');
      return;
    }
    if (!editFlockId) {
      setEditFormError('Please select a flock / shed.');
      return;
    }
    if (!editFeedType.trim()) {
      setEditFormError('Please enter a feed formulation.');
      return;
    }
    if (!editFeedKg || Number(editFeedKg) <= 0) {
      setEditFormError('Total feed weight (Kg) must be greater than 0.');
      return;
    }
    const matchedFlock =
      flocks.find((f) => String(f.id) === String(editFlockId)) ||
      flocks.find((f) => f.name === editingLog.flockName);
    const birdCount = matchedFlock?.currentCount || matchedFlock?.initialCount || 25000;
    const kg = Math.max(0, Number(editFeedKg) || 0);
    const bags = Math.max(0, Number(editBags) || Math.round(kg / 50));
    const grams = birdCount > 0 ? Number(((kg * 1000) / birdCount).toFixed(1)) : editingLog.gramsPerBird;

    const updatedLog: FeedConsumption = {
      ...editingLog,
      date: editDate,
      flockId: matchedFlock ? matchedFlock.id : editFlockId,
      flockName:
        matchedFlock?.name ||
        (editFlockId === '9' ? 'Unit 2' : editFlockId === '10' ? 'Unit 3' : 'Unit 1'),
      challanNo: editChallanNo.trim() || undefined,
      feedType: editFeedType.trim() || 'Layer Phase-2 Mash (Feed 13)',
      bags,
      feedQuantityKg: kg,
      gramsPerBird: isNaN(grams) ? 118 : grams,
      waterIntakeLiters: Math.max(0, Number(editWaterL) || 0),
      notes: editNotes.trim() || undefined,
    };

    try {
      await onEditConsumption?.(updatedLog);
      setEditingLog(null);
      setToastMessage(`Consumption record #${updatedLog.challanNo || updatedLog.trackingId || updatedLog.id.replace('c-', '')} updated.`);
      setTimeout(() => setToastMessage(null), 3500);
    } catch (err: any) {
      setEditFormError(err?.message || 'Failed to update consumption record in database.');
    }
  };

  const initialUrlFilters = useMemo(() => getInitialUrlFilters(), []);
  const defaultFarmId = farms[0]?.id || 'farm-1';
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFarm, setSelectedFarm] = useState(
    selectedFarmId && selectedFarmId !== 'all' ? selectedFarmId : defaultFarmId
  );
  const [selectedFlock, setSelectedFlock] = useState<string>(() => initialUrlFilters.flockId);
  const [fromDate, setFromDate] = useState(() => initialUrlFilters.from);
  const [toDate, setToDate] = useState(() => initialUrlFilters.to);
  const [preset, setPreset] = useState<DatePreset>(() => (initialUrlFilters.hasDateRange ? 'custom' : 'all'));

  // Sync external farm selection if changed
  useEffect(() => {
    if (selectedFarmId && selectedFarmId !== 'all') {
      setSelectedFarm(selectedFarmId);
    } else if (farms.length > 0) {
      setSelectedFarm(farms[0].id);
    }
  }, [selectedFarmId, farms]);

  const handleFarmChange = (fId: string) => {
    setSelectedFarm(fId);
    setSelectedFlock('all');
    onSelectFarm?.(fId);
  };

  // Identify whether selected farm is the first registered farm (GreenOva)
  const isFirstFarm = useMemo(() => {
    const firstId = farms[0]?.id || 'farm-1';
    return selectedFarm === firstId || selectedFarm === 'farm-1';
  }, [selectedFarm, farms]);

  // Chart Interactive Controls
  const [chartMode, setChartMode] = useState<ChartViewMode>('volume');
  const [chartRange, setChartRange] = useState<ChartTimeRange>('14d');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  // Pagination State - 10 records per page by default
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Reset pagination on filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedFlock, fromDate, toDate, preset]);

  const getTodayDateStr = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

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
    setSelectedFlock('all');
    const defFarm = farms[0]?.id || 'farm-1';
    setSelectedFarm(defFarm);
    onSelectFarm?.(defFarm);
    setFromDate('');
    setToDate('');
    setPreset('all');
    setSearchTerm('');
    setCurrentPage(1);
  };

  // Flocks available under the selected farm
  const availableFlocks = useMemo(() => {
    if (isFirstFarm) {
      return flocks
        .filter(
          (f) =>
            f.farmId === 'farm-1' ||
            f.id === '8' ||
            f.id === '9' ||
            f.id === '10' ||
            f.name.toLowerCase().includes('unit')
        )
        .map((f) => ({ id: f.id, name: f.name }));
    }
    const curFarm = farms.find((farm) => farm.id === selectedFarm);
    const farmName = curFarm?.name?.toLowerCase() || '';
    const filteredFlocks = flocks.filter(
      (f) => f.farmId === selectedFarm || (f.farmName && farmName && f.farmName.toLowerCase().includes(farmName))
    );
    return filteredFlocks.map((f) => ({ id: f.id, name: f.name }));
  }, [flocks, selectedFarm, farms, isFirstFarm]);

  // Filtered consumption logs based on page-level filters
  const filtered = useMemo(() => {
    if (isFirstFarm) {
      return consumptionLogs.filter((log) => {
        const q = searchTerm.toLowerCase();
        const matchesSearch =
          !searchTerm ||
          log.flockName.toLowerCase().includes(q) ||
          log.feedType.toLowerCase().includes(q) ||
          log.date.includes(q) ||
          (log.challanNo && log.challanNo.toLowerCase().includes(q)) ||
          (log.notes && log.notes.toLowerCase().includes(q)) ||
          String(log.trackingId || log.id).includes(q);

        const matchesFlock =
          selectedFlock === 'all' ||
          log.flockId === selectedFlock ||
          log.flockName === selectedFlock;

        const matchesFrom = !fromDate || log.date >= fromDate;
        const matchesTo = !toDate || log.date <= toDate;
        return matchesSearch && matchesFlock && matchesFrom && matchesTo;
      });
    }

    // For any newly added farm:
    const curFarm = farms.find((farm) => farm.id === selectedFarm);
    const farmName = curFarm?.name?.toLowerCase() || '';
    const farmFlocks = flocks.filter(
      (f) => f.farmId === selectedFarm || (f.farmName && farmName && f.farmName.toLowerCase().includes(farmName))
    );

    if (farmFlocks.length === 0) return [];

    const farmFlockIds = new Set(farmFlocks.map((f) => String(f.id).toLowerCase()));
    const farmFlockNames = new Set(farmFlocks.map((f) => f.name.toLowerCase()));

    return consumptionLogs.filter((log) => {
      const fId = String(log.flockId || '').toLowerCase();
      const fName = (log.flockName || '').toLowerCase();
      const matchesFarmFlock = farmFlockIds.has(fId) || Array.from(farmFlockNames).some((n) => fName.includes(n));
      if (!matchesFarmFlock) return false;

      const q = searchTerm.toLowerCase();
      const matchesSearch =
        !searchTerm ||
        log.flockName.toLowerCase().includes(q) ||
        log.feedType.toLowerCase().includes(q) ||
        log.date.includes(q) ||
        (log.challanNo && log.challanNo.toLowerCase().includes(q)) ||
        (log.notes && log.notes.toLowerCase().includes(q)) ||
        String(log.trackingId || log.id).includes(q);

      const matchesFlock =
        selectedFlock === 'all' ||
        log.flockId === selectedFlock ||
        log.flockName === selectedFlock;

      const matchesFrom = !fromDate || log.date >= fromDate;
      const matchesTo = !toDate || log.date <= toDate;
      return matchesSearch && matchesFlock && matchesFrom && matchesTo;
    });
  }, [consumptionLogs, flocks, farms, selectedFarm, searchTerm, selectedFlock, fromDate, toDate, isFirstFarm]);

  // Aggregate stats across the full filtered set
  const totalFeedKg = filtered.reduce((acc, curr) => acc + (curr.feedQuantityKg || 0), 0);
  const totalBags = filtered.reduce(
    (acc, curr) => acc + (curr.bags || Math.round((curr.feedQuantityKg || 0) / 50)),
    0
  );
  const totalWaterL = filtered.reduce((acc, curr) => acc + (curr.waterIntakeLiters || 0), 0);

  // Unit-wise feed overview statistics across all authentic loaded records
  const unitFeedStats = useMemo(() => {
    if (isFirstFarm) {
      const u1 = consumptionLogs.filter((c) => c.flockId === '8' || c.flockName?.includes('1'));
      const u2 = consumptionLogs.filter((c) => c.flockId === '9' || c.flockName?.includes('2'));
      const u3 = consumptionLogs.filter((c) => c.flockId === '10' || c.flockName?.includes('3'));

      const getStats = (list: FeedConsumption[]) => ({
        bags: list.reduce((s, r) => s + (r.bags || Math.round((r.feedQuantityKg || 0) / 50)), 0),
        feedKg: list.reduce((s, r) => s + (r.feedQuantityKg || 0), 0),
        waterL: list.reduce((s, r) => s + (r.waterIntakeLiters || 0), 0),
        count: list.length,
      });

      return {
        all: getStats(consumptionLogs),
        unit1: getStats(u1),
        unit2: getStats(u2),
        unit3: getStats(u3),
      };
    }

    const getStats = (list: FeedConsumption[]) => ({
      bags: list.reduce((s, r) => s + (r.bags || Math.round((r.feedQuantityKg || 0) / 50)), 0),
      feedKg: list.reduce((s, r) => s + (r.feedQuantityKg || 0), 0),
      waterL: list.reduce((s, r) => s + (r.waterIntakeLiters || 0), 0),
      count: list.length,
    });

    return {
      all: getStats(filtered),
      unit1: { bags: 0, feedKg: 0, waterL: 0, count: 0 },
      unit2: { bags: 0, feedKg: 0, waterL: 0, count: 0 },
      unit3: { bags: 0, feedKg: 0, waterL: 0, count: 0 },
    };
  }, [consumptionLogs, filtered, isFirstFarm]);

  // Active Birds Count based on selected unit or farm census (dynamically reads flocks state)
  const activeBirdsCount = useMemo(() => {
    if (isFirstFarm) {
      const firstFarmFlocks = flocks.filter(
        (f) => f.farmId === 'farm-1' || f.id === '8' || f.id === '9' || f.id === '10' || f.name.toLowerCase().includes('unit')
      );
      if (firstFarmFlocks.length > 0) {
        if (selectedFlock === 'all') {
          return firstFarmFlocks.reduce((acc, f) => acc + (f.currentCount ?? f.initialCount ?? 0), 0);
        }
        const matched = firstFarmFlocks.find(
          (f) =>
            String(f.id) === selectedFlock ||
            f.name.toLowerCase() === selectedFlock.toLowerCase() ||
            (selectedFlock === '8' && f.name.includes('1')) ||
            (selectedFlock === '9' && f.name.includes('2')) ||
            (selectedFlock === '10' && f.name.includes('3'))
        );
        if (matched) return matched.currentCount ?? matched.initialCount ?? 0;
      }
      if (selectedFlock === 'all') return 81714;
      if (selectedFlock === '8' || selectedFlock === 'Unit 1') return 24786;
      if (selectedFlock === '9' || selectedFlock === 'Unit 2') return 31739;
      if (selectedFlock === '10' || selectedFlock === 'Unit 3') return 25189;
      return 81714;
    }
    const curFarm = farms.find((f) => f.id === selectedFarm);
    const farmName = curFarm?.name?.toLowerCase() || '';
    const farmFlocks = flocks.filter(
      (f) => f.farmId === selectedFarm || (f.farmName && farmName && f.farmName.toLowerCase().includes(farmName))
    );
    if (farmFlocks.length === 0) return 0;
    if (selectedFlock === 'all') {
      return farmFlocks.reduce((acc, f) => acc + (f.currentCount || f.initialCount || 0), 0);
    }
    const matched = farmFlocks.find((f) => String(f.id) === selectedFlock || f.name.toLowerCase() === selectedFlock.toLowerCase());
    return matched?.currentCount || matched?.initialCount || 0;
  }, [flocks, selectedFlock, isFirstFarm, selectedFarm, farms]);

  // Average Feed / Bird calculated directly from consumed feed divided by active birds
  const feedPerBirdKg = activeBirdsCount > 0 && totalFeedKg > 0 ? totalFeedKg / activeBirdsCount : 0;
  const feedPerBirdGrams = feedPerBirdKg * 1000;
  const displayFeedInKg = feedPerBirdGrams >= 1000;
  const avgFeedCardValue =
    activeBirdsCount > 0 && totalFeedKg > 0
      ? displayFeedInKg
        ? feedPerBirdKg.toFixed(2)
        : feedPerBirdGrams.toFixed(1)
      : '0.0';
  const avgFeedCardUnit = displayFeedInKg ? 'kg / bird' : 'g / bird';
  const avgFeedCardBadge =
    activeBirdsCount <= 0 || totalFeedKg <= 0
      ? '0 g / bird'
      : displayFeedInKg
      ? `${Math.round(feedPerBirdGrams).toLocaleString()} g / bird`
      : `${feedPerBirdKg.toFixed(2)} kg / bird`;
  const avgFeedCardSubtext =
    activeBirdsCount > 0 && totalFeedKg > 0
      ? `${totalFeedKg.toLocaleString()} kg ÷ ${activeBirdsCount.toLocaleString()} birds`
      : 'No feed consumption records in selected range';

  // Cull Count based on mortality and cull logs in selected date range and flock
  const totalCullCount = useMemo(() => {
    if (!mortalityLogs || mortalityLogs.length === 0) return 0;
    const filteredMorts = mortalityLogs.filter((m) => {
      const matchFlock =
        selectedFlock === 'all' ||
        m.flockId === selectedFlock ||
        m.flockName === selectedFlock ||
        (selectedFlock === '8' && (m.flockId === '8' || m.flockName?.includes('1'))) ||
        (selectedFlock === '9' && (m.flockId === '9' || m.flockName?.includes('2'))) ||
        (selectedFlock === '10' && (m.flockId === '10' || m.flockName?.includes('3')));
      const matchDate = (!fromDate || m.date >= fromDate) && (!toDate || m.date <= toDate);
      if (!matchFlock || !matchDate) return false;
      const text = `${m.cause || ''} ${m.symptoms || ''}`.toLowerCase();
      return text.includes('cull') || text.includes('defect') || text.includes('non-layer');
    });
    return filteredMorts.reduce((acc, curr) => acc + (curr.count || 0), 0);
  }, [mortalityLogs, selectedFlock, fromDate, toDate]);

  // Pagination calculation
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const validCurrentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const startIdx = (validCurrentPage - 1) * pageSize;
  const endIdx = startIdx + pageSize;
  const paginatedLogs = filtered.slice(startIdx, endIdx);

  // Generate page numbers with smart ellipsis
  const pageNumbers = useMemo(() => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      if (validCurrentPage <= 4) {
        pages.push(1, 2, 3, 4, 5, '...', totalPages);
      } else if (validCurrentPage >= totalPages - 3) {
        pages.push(1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
      } else {
        pages.push(1, '...', validCurrentPage - 1, validCurrentPage, validCurrentPage + 1, '...', totalPages);
      }
    }
    return pages;
  }, [totalPages, validCurrentPage]);

  // --- INTERACTIVE CHART DATA PROCESSING ---
  // Group records by calendar date for continuous day-by-day telemetry
  const dailyChartData = useMemo(() => {
    const baseList = consumptionLogs.filter((c) => {
      if (selectedFlock === 'all') return true;
      return c.flockId === selectedFlock || c.flockName === selectedFlock;
    });

    const dateMap = new Map<
      string,
      {
        date: string;
        formattedDate: string;
        dayOfWeek: string;
        totalBags: number;
        totalFeedKg: number;
        waterLiters: number;
        gramsList: number[];
        unit1Bags: number;
        unit2Bags: number;
        unit3Bags: number;
        logsCount: number;
      }
    >();

    for (const record of baseList) {
      if (!record.date) continue;
      const d = record.date;
      if (!dateMap.has(d)) {
        const dateObj = new Date(d);
        const dayOfWeek = isNaN(dateObj.getTime())
          ? ''
          : dateObj.toLocaleDateString('en-US', { weekday: 'short' });
        const formattedDate = isNaN(dateObj.getTime())
          ? d
          : dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

        dateMap.set(d, {
          date: d,
          formattedDate,
          dayOfWeek,
          totalBags: 0,
          totalFeedKg: 0,
          waterLiters: 0,
          gramsList: [],
          unit1Bags: 0,
          unit2Bags: 0,
          unit3Bags: 0,
          logsCount: 0,
        });
      }

      const entry = dateMap.get(d)!;
      const bags = record.bags || Math.round((record.feedQuantityKg || 0) / 50);
      const feedKg = record.feedQuantityKg || bags * 50;

      entry.totalBags += bags;
      entry.totalFeedKg += feedKg;
      entry.waterLiters += record.waterIntakeLiters || 0;
      if (record.gramsPerBird) {
        entry.gramsList.push(record.gramsPerBird);
      }
      entry.logsCount += 1;

      if (record.flockId === '8' || record.flockName?.includes('1')) {
        entry.unit1Bags += bags;
      } else if (record.flockId === '9' || record.flockName?.includes('2')) {
        entry.unit2Bags += bags;
      } else if (record.flockId === '10' || record.flockName?.includes('3')) {
        entry.unit3Bags += bags;
      }
    }

    // Sort chronologically ascending
    const sorted = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    if (chartRange === '7d') return sorted.slice(-7);
    if (chartRange === '14d') return sorted.slice(-14);
    if (chartRange === '30d') return sorted.slice(-30);
    return sorted.slice(-50);
  }, [consumptionLogs, selectedFlock, chartRange]);

  // Chart Summary Metrics
  const chartMetrics = useMemo(() => {
    if (dailyChartData.length === 0) {
      return {
        peakBags: 0,
        averageBags: 0,
        totalKg: 0,
        meanGrams: '0.0',
      };
    }
    const peakBags = Math.max(...dailyChartData.map((d) => d.totalBags));
    const totalBags = dailyChartData.reduce((acc, d) => acc + d.totalBags, 0);
    const averageBags = Math.round(totalBags / dailyChartData.length);
    const totalKg = dailyChartData.reduce((acc, d) => acc + d.totalFeedKg, 0);
    const meanGrams =
      activeBirdsCount > 0 && dailyChartData.length > 0
        ? (((totalKg / dailyChartData.length) * 1000) / activeBirdsCount).toFixed(1)
        : '0.0';

    return {
      peakBags,
      averageBags,
      totalKg,
      meanGrams,
    };
  }, [dailyChartData, activeBirdsCount]);

  const activeTooltipData =
    hoveredDayIdx !== null && dailyChartData[hoveredDayIdx]
      ? dailyChartData[hoveredDayIdx]
      : null;

  const getConsumptionExportPayload = () => {
    const unitLabel =
      selectedFlock === 'all'
        ? 'All Units'
        : flocks.find((f) => String(f.id) === String(selectedFlock) || f.name === selectedFlock)?.name ||
          selectedFlock;
    const rangeLabel =
      fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Latest'}` : 'All Dates';
    const todayStamp = new Date().toISOString().split('T')[0];

    const columns = [
      { header: 'Challan / ID', align: 'left' as const },
      { header: 'Date', align: 'left' as const },
      { header: 'Unit / Flock', align: 'left' as const },
      { header: 'Feed Formulation', align: 'left' as const },
      { header: 'Bags (50kg)', align: 'right' as const },
      { header: 'Weight (Kg)', align: 'right' as const },
      { header: 'Grams / Bird', align: 'right' as const },
      { header: 'Water (L)', align: 'right' as const },
      { header: 'Notes', align: 'left' as const },
    ];

    let sumBags = 0;
    let sumKg = 0;
    let sumWater = 0;

    const pdfRows = filtered.map((log) => {
      const bags = log.bags || Math.round((log.feedQuantityKg || 0) / 50);
      const kg = log.feedQuantityKg || bags * 50;
      const water = Number(log.waterIntakeLiters || 0);
      sumBags += bags;
      sumKg += kg;
      sumWater += water;
      return [
        `#${log.challanNo || log.trackingId || log.id.replace('c-', '')}`,
        log.date,
        log.flockName,
        log.feedType,
        bags.toLocaleString(),
        kg.toLocaleString(),
        `${log.gramsPerBird || 0} g`,
        water.toLocaleString(),
        log.notes || '-',
      ];
    });

    const csvRows = filtered.map((log) => {
      const bags = log.bags || Math.round((log.feedQuantityKg || 0) / 50);
      const kg = log.feedQuantityKg || bags * 50;
      const water = Number(log.waterIntakeLiters || 0);
      return [
        log.challanNo || log.trackingId || log.id.replace('c-', ''),
        log.date,
        log.flockName,
        log.feedType,
        bags,
        kg,
        log.gramsPerBird || 0,
        water,
        log.notes || '',
      ];
    });

    const totalsRow = [
      'TOTAL',
      '',
      '',
      '',
      sumBags.toLocaleString(),
      sumKg.toLocaleString(),
      '',
      sumWater.toLocaleString(),
      '',
    ];

    return {
      title: 'Daily Feed & Water Consumption Records',
      subtitle: `Unit: ${unitLabel}  |  Range: ${rangeLabel}`,
      filenameBase: `GreenOva_Daily_Consumption_Records_${unitLabel}_${todayStamp}`,
      columns,
      rows: pdfRows,
      csvRows,
      totalsRow,
      orientation: 'landscape' as const,
    };
  };

  const handleExportCSV = () => {
    if (filtered.length === 0) return;
    downloadRecordsCSV(getConsumptionExportPayload());
  };

  const handleExportPDF = () => {
    if (filtered.length === 0) return;
    downloadRecordsPDF(getConsumptionExportPayload());
  };

  return (
    <div className="space-y-6">
      {/* Standardized Page Header */}
      <PageHeader
        title="Daily Feed &amp; Water Intake"
        subtitle="Monitor nutritional feed allocation by shed, grams per bird daily intake, and hydration balance across active layer units."
        icon={Wheat}
        iconColor="amber"
        badge="Active Feed Records"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <UIButton
              variant="secondary"
              icon={Download}
              onClick={handleExportCSV}
              disabled={filtered.length === 0}
            >
              Export CSV ({filtered.length})
            </UIButton>
            <UIButton
              variant="secondary"
              icon={FileText}
              onClick={handleExportPDF}
              disabled={filtered.length === 0}
            >
              Download PDF ({filtered.length})
            </UIButton>
            <UIButton
              variant="amber"
              icon={Plus}
              onClick={() => onOpenRecordModal('feed')}
            >
              Record Feed Intake
            </UIButton>
          </div>
        }
      />

      {/* Unit-Wise Feed Overview matching PDF Feed Records */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-amber-600" />
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Unit-Wise Feed Allocation Overview
            </h3>
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            {consumptionLogs.length} Feed Consumption Records • Unit 3 Mar–Oct Monthly Consumption Reconciled
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3">
          <button
            type="button"
            onClick={() => setSelectedFlock('all')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              selectedFlock === 'all'
                ? 'bg-amber-500/10 border-amber-500 ring-2 ring-amber-500/20'
                : 'bg-slate-50/60 border-slate-200/70 hover:bg-slate-100/70'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <span>All Units</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-200/70 font-semibold text-slate-700">
                {unitFeedStats.all.count} logs
              </span>
            </div>
            <div className="mt-1 text-base font-black text-slate-900 font-mono">
              {unitFeedStats.all.bags.toLocaleString()}{' '}
              <span className="text-xs font-semibold text-slate-500">bags</span>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 flex justify-between">
              <span>{unitFeedStats.all.feedKg.toLocaleString()} kg</span>
              <span className="text-sky-600 font-medium">Water: {unitFeedStats.all.waterL} L</span>
            </div>
          </button>

          {isFirstFarm ? (
            <>
              <button
                type="button"
                onClick={() => setSelectedFlock('8')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  selectedFlock === '8' || selectedFlock === 'Unit 1'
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
                    {unitFeedStats.unit1.count} logs
                  </span>
                </div>
                <div className="mt-1 text-base font-black text-emerald-700 font-mono">
                  {unitFeedStats.unit1.bags.toLocaleString()}{' '}
                  <span className="text-xs font-semibold text-slate-500">bags</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 flex justify-between">
                  <span>{unitFeedStats.unit1.feedKg.toLocaleString()} kg</span>
                  <span className="text-sky-600 font-medium">Water: {unitFeedStats.unit1.waterL} L</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedFlock('9')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  selectedFlock === '9' || selectedFlock === 'Unit 2'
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
                    {unitFeedStats.unit2.count} logs
                  </span>
                </div>
                <div className="mt-1 text-base font-black text-blue-700 font-mono">
                  {unitFeedStats.unit2.bags.toLocaleString()}{' '}
                  <span className="text-xs font-semibold text-slate-500">bags</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 flex justify-between">
                  <span>{unitFeedStats.unit2.feedKg.toLocaleString()} kg</span>
                  <span className="text-sky-600 font-medium">Water: {unitFeedStats.unit2.waterL} L</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedFlock('10')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  selectedFlock === '10' || selectedFlock === 'Unit 3'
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
                    {unitFeedStats.unit3.count} logs
                  </span>
                </div>
                <div className="mt-1 text-base font-black text-amber-700 font-mono">
                  {unitFeedStats.unit3.bags.toLocaleString()}{' '}
                  <span className="text-xs font-semibold text-slate-500">bags</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 flex justify-between">
                  <span>{unitFeedStats.unit3.feedKg.toLocaleString()} kg</span>
                  <span className="text-sky-600 font-medium">Water: {unitFeedStats.unit3.waterL} L</span>
                </div>
              </button>
            </>
          ) : (
            availableFlocks.map((flock) => {
              const flockLogs = filtered.filter(
                (c) => String(c.flockId) === String(flock.id) || c.flockName?.toLowerCase() === flock.name.toLowerCase()
              );
              const fBags = flockLogs.reduce((s, r) => s + (r.bags || Math.round((r.feedQuantityKg || 0) / 50)), 0);
              const fKg = flockLogs.reduce((s, r) => s + (r.feedQuantityKg || 0), 0);
              const fWater = flockLogs.reduce((s, r) => s + (r.waterIntakeLiters || 0), 0);
              const isSelected = selectedFlock === flock.id || selectedFlock === flock.name;

              return (
                <button
                  key={flock.id}
                  type="button"
                  onClick={() => setSelectedFlock(isSelected ? 'all' : flock.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500/10 border-emerald-500 ring-2 ring-emerald-500/20'
                      : 'bg-slate-50/60 border-slate-200/70 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      {flock.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 font-semibold">
                      {flockLogs.length} logs
                    </span>
                  </div>
                  <div className="mt-1 text-base font-black text-emerald-700 font-mono">
                    {fBags.toLocaleString()} <span className="text-xs font-semibold text-slate-500">bags</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 flex justify-between">
                    <span>{fKg.toLocaleString()} kg</span>
                    <span className="text-sky-600 font-medium">Water: {fWater} L</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Date Range Picker Bar */}
      <DateRangePickerBar
        selectedFarm={selectedFarm}
        onSelectFarm={handleFarmChange}
        farms={farms}
        selectedFlock={selectedFlock}
        onSelectFlock={setSelectedFlock}
        flocks={availableFlocks}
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

      {/* ========================================================================= */}
      {/* 2ND PLACE: TOTAL FEED CONSUMED & FLOCK KPI STATS CARDS */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5 sm:gap-4">
        <StatCard
          title="Active Birds"
          value={activeBirdsCount.toLocaleString()}
          unit="Birds"
          icon={Users}
          color="blue"
          badge={{
            text:
              selectedFlock === 'all'
                ? '3 Units'
                : selectedFlock === '8'
                ? 'Unit 1'
                : selectedFlock === '9'
                ? 'Unit 2'
                : 'Unit 3',
            color: 'blue',
          }}
          subtext={
            selectedFlock === 'all'
              ? '85,500 total farm capacity'
              : `${selectedFlock === '8' ? 'Shed 1' : selectedFlock === '9' ? 'Shed 2' : 'Shed 3'} active layers`
          }
        />

        <StatCard
          title="Total Feed Consumed"
          value={totalFeedKg}
          unit="kg"
          icon={Wheat}
          color="amber"
          badge={{ text: `${totalBags.toLocaleString()} Bags`, color: 'amber' }}
          subtext="50kg standard formulation sacks fed"
        />

        <StatCard
          title="Total Water Intake"
          value={totalWaterL}
          unit="Liters"
          icon={Droplets}
          color="sky"
          valueColor="text-sky-700"
          badge={{ text: '0 L (Defaulted)', color: 'blue' }}
          subtext="Water intake not in feed delivery documents"
        />

        <StatCard
          title="Average Feed / Bird"
          value={avgFeedCardValue}
          unit={avgFeedCardUnit}
          icon={Scale}
          color="emerald"
          valueColor="text-emerald-700"
          badge={{ text: avgFeedCardBadge, color: 'emerald' }}
          subtext={avgFeedCardSubtext}
        />

        <StatCard
          title="Estimated FCR Benchmark"
          value="1.95"
          unit="FCR"
          icon={TrendingUp}
          color="purple"
          badge={{ text: 'Optimal', color: 'purple' }}
          subtext="Feed-to-egg conversion efficiency"
        />

        <StatCard
          title="Cull Count"
          value={totalCullCount.toLocaleString()}
          unit="Birds"
          icon={AlertTriangle}
          color="rose"
          valueColor="text-rose-600"
          badge={{
            text: `${totalCullCount} Culled`,
            color: 'rose',
          }}
          subtext="Non-productive / defective layer removals"
        />
      </div>

      {/* ========================================================================= */}
      {/* 3RD PLACE: INTERACTIVE DAILY FEED INTAKE & DISPENSATION ANALYTICS GRAPH */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center space-x-2">
              <div className="p-1.5 rounded-lg bg-amber-100 text-amber-800">
                <BarChart2 className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                Interactive Daily Feed Intake &amp; Dispensation Analytics
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Daily feed issuances across {selectedFlock === 'all' ? 'All Units' : selectedFlock === '8' ? 'Unit 1' : selectedFlock === '9' ? 'Unit 2' : 'Unit 3'} • Real authentic delivery challan records
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="flex bg-slate-100 p-0.5 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setChartMode('volume')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  chartMode === 'volume'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wheat className="w-3.5 h-3.5 text-amber-600" />
                <span>Feed Volume (Bags &amp; Kg)</span>
              </button>

              <button
                type="button"
                onClick={() => setChartMode('grams')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  chartMode === 'grams'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Scale className="w-3.5 h-3.5 text-emerald-600" />
                <span>Grams / Bird (Benchmark)</span>
              </button>

              <button
                type="button"
                onClick={() => setChartMode('flocks')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  chartMode === 'flocks'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-sky-600" />
                <span>Flock Distribution</span>
              </button>
            </div>

            {/* Timeframe Scope Selector */}
            <div className="flex bg-slate-100 p-0.5 rounded-xl text-xs font-bold">
              {(['7d', '14d', '30d', 'all'] as ChartTimeRange[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setChartRange(r)}
                  className={`px-2.5 py-1 rounded-lg uppercase tracking-wider transition-all cursor-pointer ${
                    chartRange === r
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r === 'all' ? 'All Logs' : r}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Quick Analytical Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-100 flex items-center justify-between">
            <span className="text-amber-800 font-medium">Peak Feed Volume</span>
            <span className="font-mono font-black text-amber-900 text-sm">
              {chartMetrics.peakBags.toLocaleString()} bags ({ (chartMetrics.peakBags * 50).toLocaleString()} kg)
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100 flex items-center justify-between">
            <span className="text-emerald-800 font-medium">Daily Mean Volume</span>
            <span className="font-mono font-black text-emerald-900 text-sm">
              {chartMetrics.averageBags.toLocaleString()} bags / day
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-100 flex items-center justify-between">
            <span className="text-sky-800 font-medium">Mean Intake / Bird</span>
            <span className="font-mono font-black text-sky-900 text-sm">
              {chartMetrics.meanGrams} g / bird
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 flex items-center justify-between">
            <span className="text-blue-800 font-medium">Water Intake Status</span>
            <span className="font-mono font-black text-blue-900 text-sm">
              0 L (Not in Challan)
            </span>
          </div>
        </div>

        {/* SVG Interactive Chart Canvas */}
        <div className="relative pt-2">
          {dailyChartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
              <Wheat className="w-8 h-8 text-slate-300 mb-2" />
              <span>No feed records match the selected date range.</span>
            </div>
          ) : (
            <div className="relative overflow-x-auto">
              <svg
                viewBox="0 0 940 250"
                className="w-full min-w-[700px] h-[250px] overflow-visible"
              >
                {/* Horizontal Gridlines */}
                <line x1="50" y1="25" x2="920" y2="25" stroke="#f1f5f9" strokeWidth="1" />
                <line x1="50" y1="75" x2="920" y2="75" stroke="#f1f5f9" strokeWidth="1" />
                <line x1="50" y1="125" x2="920" y2="125" stroke="#f1f5f9" strokeWidth="1" />
                <line x1="50" y1="175" x2="920" y2="175" stroke="#f1f5f9" strokeWidth="1" />
                <line x1="50" y1="210" x2="920" y2="210" stroke="#cbd5e1" strokeWidth="1" />

                {chartMode === 'grams' ? (
                  <>
                    {/* Benchmark line for 118g / bird */}
                    <line
                      x1="50"
                      y1="90"
                      x2="920"
                      y2="90"
                      stroke="#059669"
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                    />
                    <text x="915" y="85" fontSize="10" fill="#059669" textAnchor="end" fontWeight="bold">
                      118g Layer Target
                    </text>
                    <text x="42" y="29" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">130g</text>
                    <text x="42" y="79" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">120g</text>
                    <text x="42" y="129" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">110g</text>
                    <text x="42" y="179" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">100g</text>
                    <text x="42" y="213" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">0</text>
                  </>
                ) : (
                  <>
                    <text x="42" y="29" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      {chartMetrics.peakBags > 300 ? '500b' : '300b'}
                    </text>
                    <text x="42" y="79" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      {chartMetrics.peakBags > 300 ? '375b' : '225b'}
                    </text>
                    <text x="42" y="129" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      {chartMetrics.peakBags > 300 ? '250b' : '150b'}
                    </text>
                    <text x="42" y="179" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      {chartMetrics.peakBags > 300 ? '125b' : '75b'}
                    </text>
                    <text x="42" y="213" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">0</text>
                  </>
                )}

                {/* Bars Rendering */}
                {dailyChartData.map((d, idx) => {
                  const count = dailyChartData.length;
                  const availableWidth = 860;
                  const step = availableWidth / Math.max(1, count);
                  const barWidth = Math.min(36, Math.max(12, step * 0.65));
                  const centerX = 60 + idx * step + step / 2;
                  const startX = centerX - barWidth / 2;

                  const maxCeiling = chartMetrics.peakBags > 300 ? 550 : 350;
                  const chartHeight = 180;
                  const isHovered = hoveredDayIdx === idx;

                  if (chartMode === 'grams') {
                    const avgG =
                      d.gramsList.length > 0
                        ? d.gramsList.reduce((a, b) => a + b, 0) / d.gramsList.length
                        : 118;
                    // Scale: 90g = 180, 130g = 25
                    const gramsY = Math.max(25, 210 - ((avgG - 90) / 40) * chartHeight);

                    return (
                      <g
                        key={d.date}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredDayIdx(idx)}
                        onMouseLeave={() => setHoveredDayIdx(null)}
                      >
                        {isHovered && (
                          <line
                            x1={centerX}
                            y1="25"
                            x2={centerX}
                            y2="210"
                            stroke="#059669"
                            strokeWidth="1.5"
                            strokeDasharray="2 2"
                          />
                        )}
                        <rect
                          x={centerX - 4}
                          y={gramsY}
                          width="8"
                          height={210 - gramsY}
                          fill="#059669"
                          opacity="0.3"
                          rx="3"
                        />
                        <circle
                          cx={centerX}
                          cy={gramsY}
                          r={isHovered ? 6 : 4}
                          fill="#059669"
                          stroke="#ffffff"
                          strokeWidth="2"
                        />
                        <text
                          x={centerX}
                          y="228"
                          fontSize="10"
                          fontWeight={isHovered ? 'bold' : 'normal'}
                          fill={isHovered ? '#0f172a' : '#64748b'}
                          textAnchor="middle"
                        >
                          {d.formattedDate}
                        </text>
                        <text
                          x={centerX}
                          y="241"
                          fontSize="9"
                          fill="#94a3b8"
                          textAnchor="middle"
                        >
                          {avgG.toFixed(1)}g
                        </text>
                      </g>
                    );
                  }

                  if (chartMode === 'flocks') {
                    const u1H = Math.max(1, (d.unit1Bags / maxCeiling) * chartHeight);
                    const u2H = Math.max(1, (d.unit2Bags / maxCeiling) * chartHeight);
                    const u3H = Math.max(1, (d.unit3Bags / maxCeiling) * chartHeight);

                    const u1Y = 210 - u1H;
                    const u2Y = u1Y - u2H;
                    const u3Y = u2Y - u3H;

                    return (
                      <g
                        key={d.date}
                        className="cursor-pointer transition-all duration-150"
                        onMouseEnter={() => setHoveredDayIdx(idx)}
                        onMouseLeave={() => setHoveredDayIdx(null)}
                      >
                        {isHovered && (
                          <rect
                            x={centerX - step / 2 + 2}
                            y="15"
                            width={step - 4}
                            height="200"
                            fill="#059669"
                            opacity="0.08"
                            rx="6"
                          />
                        )}
                        <rect x={startX} y={u1Y} width={barWidth} height={u1H} fill="#059669" rx="2" />
                        <rect x={startX} y={u2Y} width={barWidth} height={u2H} fill="#2563eb" rx="2" />
                        <rect x={startX} y={u3Y} width={barWidth} height={u3H} fill="#d97706" rx="2" />
                        <text
                          x={centerX}
                          y="228"
                          fontSize="10"
                          fontWeight={isHovered ? 'bold' : 'normal'}
                          fill={isHovered ? '#0f172a' : '#64748b'}
                          textAnchor="middle"
                        >
                          {d.formattedDate}
                        </text>
                        <text x={centerX} y="241" fontSize="9" fill="#94a3b8" textAnchor="middle">
                          {d.dayOfWeek}
                        </text>
                      </g>
                    );
                  }

                  // Default 'volume' mode
                  const barHeight = Math.max(4, (d.totalBags / maxCeiling) * chartHeight);
                  const barY = 210 - barHeight;

                  return (
                    <g
                      key={d.date}
                      className="cursor-pointer transition-all duration-150"
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                    >
                      {isHovered && (
                        <rect
                          x={centerX - step / 2 + 2}
                          y="15"
                          width={step - 4}
                          height="200"
                          fill="#f59e0b"
                          opacity="0.08"
                          rx="6"
                        />
                      )}
                      <rect
                        x={startX}
                        y={barY}
                        width={barWidth}
                        height={barHeight}
                        fill="#d97706"
                        rx="3"
                        className="transition-all hover:opacity-90"
                      />
                      <text
                        x={centerX}
                        y="228"
                        fontSize="10"
                        fontWeight={isHovered ? 'bold' : 'normal'}
                        fill={isHovered ? '#0f172a' : '#64748b'}
                        textAnchor="middle"
                      >
                        {d.formattedDate}
                      </text>
                      <text x={centerX} y="241" fontSize="9" fill="#94a3b8" textAnchor="middle">
                        {d.dayOfWeek}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Floating Rich Hover Tooltip */}
              {activeTooltipData && (
                <div
                  className="absolute z-30 pointer-events-none bg-slate-900/95 text-white p-3 rounded-xl shadow-xl text-xs space-y-1.5 border border-slate-700 min-w-[220px]"
                  style={{
                    left: `${Math.min(76, Math.max(4, ((hoveredDayIdx || 0) / Math.max(1, dailyChartData.length)) * 88))}%`,
                    top: '15px',
                  }}
                >
                  <div className="flex items-center justify-between border-b border-slate-700 pb-1">
                    <span className="font-bold text-amber-300">
                      {activeTooltipData.formattedDate} ({activeTooltipData.dayOfWeek})
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {activeTooltipData.logsCount} Challan Logs
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-slate-200">
                    <span className="text-slate-300">Total Feed Consumed:</span>
                    <span className="font-mono font-bold text-amber-400 text-sm">
                      {activeTooltipData.totalBags.toLocaleString()} bags ({activeTooltipData.totalFeedKg.toLocaleString()} kg)
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-[11px] text-slate-300 pt-0.5">
                    <span>Average Intake / Bird:</span>
                    <span className="font-mono font-semibold text-emerald-400">
                      {activeTooltipData.gramsList.length > 0
                        ? (activeTooltipData.gramsList.reduce((a, b) => a + b, 0) / activeTooltipData.gramsList.length).toFixed(1)
                        : '118.0'} g / bird
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-[11px] text-slate-300">
                    <span className="flex items-center gap-1">
                      <Droplets className="w-3 h-3 text-sky-400" />
                      <span>Water Intake:</span>
                    </span>
                    <span className="font-mono font-bold text-sky-300">
                      {activeTooltipData.waterLiters.toLocaleString()} L (Default 0)
                    </span>
                  </div>

                  {chartMode === 'flocks' && (
                    <div className="pt-1 border-t border-slate-700 text-[10px] space-y-0.5 text-slate-300">
                      <div className="flex justify-between">
                        <span className="text-emerald-400">Unit 1:</span>
                        <span>{activeTooltipData.unit1Bags} bags</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-blue-400">Unit 2:</span>
                        <span>{activeTooltipData.unit2Bags} bags</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-amber-400">Unit 3:</span>
                        <span>{activeTooltipData.unit3Bags} bags</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Interactive Legend Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              {chartMode === 'volume' && (
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded bg-amber-600" />
                  <span className="text-slate-600 font-medium">Daily Feed Sacks (50kg Bags)</span>
                </div>
              )}

              {chartMode === 'flocks' && (
                <>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-3 h-3 rounded bg-emerald-600" />
                    <span className="text-slate-600 font-medium">Unit 1</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-3 h-3 rounded bg-blue-600" />
                    <span className="text-slate-600 font-medium">Unit 2</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-3 h-3 rounded bg-amber-600" />
                    <span className="text-slate-600 font-medium">Unit 3</span>
                  </div>
                </>
              )}

              {chartMode === 'grams' && (
                <>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                    <span className="text-slate-600 font-medium">Daily Intake per Bird (g)</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-4 h-0.5 border-t-2 border-dashed border-emerald-600" />
                    <span className="text-slate-600 font-medium">118g Layer Standard Target</span>
                  </div>
                </>
              )}
            </div>

            <div className="text-[11px] text-slate-500 flex items-center space-x-1">
              <Info className="w-3.5 h-3.5 text-slate-400" />
              <span>Hover bars to inspect daily feed formulation &amp; intake weights</span>
            </div>
          </div>
        </div>
      </div>


      {/* Standardized Search & Filter Bar */}
      <UIFilterBar>
        <div className="flex flex-wrap items-center gap-2.5">
          <UISearchInput
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onClear={() => setSearchTerm('')}
            placeholder="Search by Challan #, formulation, flock, date, or notes..."
            containerClassName="w-full sm:w-80"
          />

          {farms && farms.length > 0 && (
            <div className="relative inline-flex items-center">
              <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <select
                aria-label="Filter feeding records by farm"
                value={selectedFarm}
                onChange={(e) => handleFarmChange(e.target.value)}
                className="pl-8 pr-7 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg text-slate-700 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-colors appearance-none cursor-pointer shadow-xs"
              >
                {farms.map((farm) => (
                  <option key={farm.id} value={farm.id}>
                    {farm.name} ({farm.location || 'Active'})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />
            </div>
          )}
        </div>

        <div className="flex items-center space-x-3 text-xs text-slate-500 font-medium">
          <span>
            Showing <span className="font-bold text-slate-800">{filtered.length}</span> feeding records
          </span>
          <div className="flex items-center space-x-1.5">
            <span>Per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs text-slate-800 font-semibold"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>
      </UIFilterBar>

      {/* Standardized Consumption Table Card */}
      <TableCard
        title="Daily Feed Formulation &amp; Dispensation Records"
        subtitle="Feed dispensation and nutritional tracking records with Challan references"
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold border border-amber-200/60">
            {filtered.length} Total Logs
          </span>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4 w-20">Challan / ID</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Flock / Shed</th>
                <th className="py-3 px-4">Feed Formulation</th>
                <th className="py-3 px-4 text-right">Bags (50kg)</th>
                <th className="py-3 px-4 text-right">Total Weight (Kg)</th>
                <th className="py-3 px-4 text-right">Grams / Bird</th>
                <th className="py-3 px-4 text-right">Water Intake (L)</th>
                <th className="py-3 px-4">Dispatch Notes / Remarks</th>
                <th className="py-3 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedLogs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    No feed intake records match the selected date range and filters.
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log) => {
                  const bags = log.bags || Math.round((log.feedQuantityKg || 0) / 50);
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 text-amber-900 font-mono font-bold text-[11px] border border-amber-200">
                          #{log.challanNo || log.trackingId || log.id.replace('c-', '')}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-medium text-slate-700 whitespace-nowrap">
                        {log.date}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            log.flockName?.includes('Unit 2')
                              ? 'bg-blue-100 text-blue-900'
                              : log.flockName?.includes('Unit 1')
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {log.flockName}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-800 font-semibold">
                        {log.feedType}
                      </td>
                      <td className="py-3 px-4 text-right font-black text-amber-800 font-mono">
                        {bags.toLocaleString()} bags
                      </td>
                      <td className="py-3 px-4 text-right font-black text-slate-900 font-mono">
                        {(log.feedQuantityKg || bags * 50).toLocaleString()} kg
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-700 font-mono">
                        {log.gramsPerBird} g
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-500">
                        {log.waterIntakeLiters ? `${log.waterIntakeLiters.toLocaleString()} L` : '0 L'}
                      </td>
                      <td className="py-3 px-4 text-slate-500 italic max-w-xs truncate">
                        {log.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingLog(log)}
                            className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                            title={`View Consumption Record #${log.challanNo || log.trackingId || log.id.replace('c-', '')}`}
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>
                          {canEdit && onEditConsumption && (
                            <button
                              type="button"
                              onClick={() => openEditModal(log)}
                              className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300/80 text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                              title={`Edit Consumption Record #${log.challanNo || log.trackingId || log.id.replace('c-', '')}`}
                            >
                              <Edit className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          )}
                          {canDelete && onDeleteConsumption && confirmDeleteId !== log.id && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(log.id)}
                              className="inline-flex items-center p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer shadow-2xs"
                              title="Delete Consumption Record"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {canDelete && onDeleteConsumption && confirmDeleteId === log.id && (
                          <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px]">
                            <span className="font-bold text-rose-900">Delete?</span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await onDeleteConsumption(log);
                                  setConfirmDeleteId(null);
                                  setToastMessage('Feed consumption record deleted from database.');
                                  setTimeout(() => setToastMessage(null), 3500);
                                } catch {
                                  setConfirmDeleteId(null);
                                }
                              }}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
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

        {/* Standardized Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-3 bg-slate-50/60 border-t border-slate-200/80 gap-3">
            <div className="text-xs text-slate-500">
              Showing{' '}
              <span className="font-bold text-slate-800">{filtered.length === 0 ? 0 : startIdx + 1}</span>{' '}
              to{' '}
              <span className="font-bold text-slate-800">{Math.min(endIdx, filtered.length)}</span>{' '}
              of <span className="font-bold text-slate-800">{filtered.length}</span> records
            </div>

            <div className="flex items-center space-x-1">
              <button
                type="button"
                onClick={() => setCurrentPage(1)}
                disabled={validCurrentPage === 1}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title="First Page"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={validCurrentPage === 1}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title="Previous Page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center space-x-1 px-1">
                {pageNumbers.map((p, i) =>
                  typeof p === 'number' ? (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCurrentPage(p)}
                      className={`min-w-8 h-8 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        validCurrentPage === p
                          ? 'bg-amber-600 text-white'
                          : 'border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {p}
                    </button>
                  ) : (
                    <span key={`ellipsis-${i}`} className="px-1 text-slate-400">
                      ...
                    </span>
                  )
                )}
              </div>

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={validCurrentPage === totalPages}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title="Next Page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage(totalPages)}
                disabled={validCurrentPage === totalPages}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title="Last Page"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </TableCard>

      {/* Edit Daily Consumption Record Modal */}
      {editingLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 my-auto">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  Edit Daily Consumption #{editingLog.challanNo || editingLog.trackingId || editingLog.id.replace('c-', '')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update date, unit, feed formulation, bags, water intake, or dispatch notes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} noValidate className="mt-4 space-y-3.5 text-xs">
              {editFormError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editFormError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <UIInput
                  label="Date"
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                />
                <UISelect
                  label="Flock / Shed"
                  value={editFlockId}
                  onChange={(e) => setEditFlockId(e.target.value)}
                >
                  {flocks.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.shedNumber || `Shed ${f.id}`})
                    </option>
                  ))}
                </UISelect>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <UIInput
                  label="Feed Formulation"
                  type="text"
                  required
                  value={editFeedType}
                  onChange={(e) => setEditFeedType(e.target.value)}
                />
                <UIInput
                  label="Challan / Voucher No."
                  type="text"
                  value={editChallanNo}
                  onChange={(e) => setEditChallanNo(e.target.value)}
                  placeholder="Optional"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <UIInput
                  label="Bags (50kg)"
                  type="number"
                  min="0"
                  required
                  value={editBags}
                  onChange={(e) => {
                    const b = Number(e.target.value) || 0;
                    setEditBags(b);
                    setEditFeedKg(b * 50);
                  }}
                />
                <UIInput
                  label="Total Weight (Kg)"
                  type="number"
                  min="0"
                  required
                  value={editFeedKg}
                  onChange={(e) => {
                    const kg = Number(e.target.value) || 0;
                    setEditFeedKg(kg);
                    setEditBags(Math.round(kg / 50));
                  }}
                />
                <UIInput
                  label="Water Intake (L)"
                  type="number"
                  min="0"
                  value={editWaterL}
                  onChange={(e) => setEditWaterL(Number(e.target.value) || 0)}
                />
              </div>

              <UITextarea
                label="Dispatch Notes / Remarks"
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Feed ration or shed dispensation notes..."
              />

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
                <UIButton type="button" variant="secondary" onClick={() => setEditingLog(null)}>
                  Cancel
                </UIButton>
                <UIButton type="submit" variant="primary">
                  Save Changes
                </UIButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Daily Consumption Popup Modal */}
      {viewingLog && (
        <RecordDetailModal
          isOpen={Boolean(viewingLog)}
          onClose={() => setViewingLog(null)}
          title={`Daily Consumption #${viewingLog.challanNo || viewingLog.trackingId || viewingLog.id.replace('c-', '')}`}
          subtitle={`${viewingLog.flockName} • ${viewingLog.date}`}
          badge={{ text: viewingLog.feedType || 'Layer Feed', color: 'amber' }}
          fields={[
            {
              label: 'Challan / Tracking ID',
              value: `#${viewingLog.challanNo || viewingLog.trackingId || viewingLog.id}`,
              mono: true,
            },
            { label: 'Date', value: viewingLog.date, mono: true },
            { label: 'Flock / Shed', value: viewingLog.flockName },
            { label: 'Feed Formulation', value: viewingLog.feedType },
            {
              label: 'Bags Consumed (50kg)',
              value: `${(viewingLog.bags || Math.round((viewingLog.feedQuantityKg || 0) / 50)).toLocaleString()} bags`,
              mono: true,
              highlight: true,
            },
            {
              label: 'Total Weight',
              value: `${(viewingLog.feedQuantityKg || (viewingLog.bags || 0) * 50).toLocaleString()} kg`,
              mono: true,
            },
            {
              label: 'Grams Per Bird',
              value: `${viewingLog.gramsPerBird || 0} g/bird`,
              mono: true,
            },
            {
              label: 'Water Intake',
              value: `${(viewingLog.waterIntakeLiters || 0).toLocaleString()} L`,
              mono: true,
            },
          ]}
          notes={viewingLog.notes}
          onEdit={canEdit && onEditConsumption ? () => openEditModal(viewingLog) : undefined}
          onDelete={
            canDelete && onDeleteConsumption
              ? async () => {
                  await onDeleteConsumption(viewingLog);
                  setToastMessage('Feed consumption record deleted from database.');
                  setTimeout(() => setToastMessage(null), 3500);
                }
              : undefined
          }
        />
      )}

      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center space-x-2.5 text-xs font-bold animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
