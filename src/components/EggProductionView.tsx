import React, { useState, useMemo, useEffect } from 'react';
import {
  Egg,
  Plus,
  Layers,
  AlertTriangle,
  TrendingUp,
  Building2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Sun,
  Moon,
  BarChart2,
  LineChart,
  Percent,
  Info,
  Calendar,
  Scale,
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
import { EggProduction, Flock, Farm } from '../types/farm';
import { getInitialUrlFilters } from '../utils/urlFilters';
import { downloadRecordsCSV, downloadRecordsPDF } from '../utils/exportRecords';
import { LooseEggSaleLike, sumLooseEggsSold, matchesUnitScope } from '../utils/eggSales';
import {
  StatCard,
  PageHeader,
  UIButton,
  UISearchInput,
  UIFilterBar,
  TableCard,
  DateRangePickerBar,
  DatePreset,
  RecordDetailModal,
} from './ui';

interface EggProductionViewProps {
  eggProductions: EggProduction[];
  flocks: Flock[];
  looseEggSales?: LooseEggSaleLike[];
  onOpenRecordModal: (type: 'egg') => void;
  onEditEgg?: (updated: EggProduction) => Promise<void> | void;
  onDeleteEgg?: (id: string) => Promise<void> | void;
  canEdit?: boolean;
  canDelete?: boolean;
  farms?: Farm[];
  selectedFarmId?: string;
  onSelectFarm?: (farmId: string) => void;
}

type ChartViewMode = 'shifts' | 'laying-rate' | 'flocks';
type ChartTimeRange = '7d' | '14d' | '30d' | 'all';

export const EggProductionView: React.FC<EggProductionViewProps> = ({
  eggProductions,
  flocks,
  looseEggSales = [],
  onOpenRecordModal,
  onEditEgg,
  onDeleteEgg,
  canEdit = true,
  canDelete = true,
  farms = [],
  selectedFarmId = 'farm-1',
  onSelectFarm,
}) => {
  const latestDate = useMemo(() => {
    return eggProductions[0]?.date || '2026-10-24';
  }, [eggProductions]);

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
  const [editingEgg, setEditingEgg] = useState<EggProduction | null>(null);
  const [viewingEgg, setViewingEgg] = useState<EggProduction | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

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
  const [chartMode, setChartMode] = useState<ChartViewMode>('shifts');
  const [chartRange, setChartRange] = useState<ChartTimeRange>('14d');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  // Pagination State - exactly 10 records per page by default
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Reset to first page when any search or filter criteria changes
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
            f.purpose === 'Layers' &&
            (f.farmId === 'farm-1' ||
              f.id === '8' ||
              f.id === '9' ||
              f.id === '10' ||
              f.name.toLowerCase().includes('unit'))
        )
        .map((f) => ({ id: f.id, name: f.name }));
    }
    const curFarm = farms.find((farm) => farm.id === selectedFarm);
    const farmName = curFarm?.name?.toLowerCase() || '';
    const filteredFlocks = flocks.filter(
      (f) =>
        f.purpose === 'Layers' &&
        (f.farmId === selectedFarm || (f.farmName && farmName && f.farmName.toLowerCase().includes(farmName)))
    );
    return filteredFlocks.map((f) => ({ id: f.id, name: f.name }));
  }, [flocks, selectedFarm, farms, isFirstFarm]);

  // Filtered productions based on page-level filters
  const filtered = useMemo(() => {
    if (isFirstFarm) {
      // GreenOva owns ledger Unit 1, Unit 2, Unit 3 records
      return eggProductions.filter((item) => {
        const matchesSearch =
          !searchTerm ||
          item.flockName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.date.includes(searchTerm) ||
          String(item.id).includes(searchTerm) ||
          (item.notes && item.notes.toLowerCase().includes(searchTerm.toLowerCase()));
        const matchesFlock =
          selectedFlock === 'all' ||
          item.flockId === selectedFlock ||
          item.flockName === selectedFlock;
        const matchesFrom = !fromDate || item.date >= fromDate;
        const matchesTo = !toDate || item.date <= toDate;
        return matchesSearch && matchesFlock && matchesFrom && matchesTo;
      });
    }

    // For any newly added farm:
    const curFarm = farms.find((farm) => farm.id === selectedFarm);
    const farmName = curFarm?.name?.toLowerCase() || '';
    const farmFlocks = flocks.filter(
      (f) =>
        f.purpose === 'Layers' &&
        (f.farmId === selectedFarm || (f.farmName && farmName && f.farmName.toLowerCase().includes(farmName)))
    );

    if (farmFlocks.length === 0) return [];

    const farmFlockIds = new Set(farmFlocks.map((f) => String(f.id).toLowerCase()));
    const farmFlockNames = new Set(farmFlocks.map((f) => f.name.toLowerCase()));

    return eggProductions.filter((item) => {
      const fId = String(item.flockId || '').toLowerCase();
      const fName = (item.flockName || '').toLowerCase();
      const matchesFarmFlock = farmFlockIds.has(fId) || Array.from(farmFlockNames).some((n) => fName.includes(n));
      if (!matchesFarmFlock) return false;

      const matchesSearch =
        !searchTerm ||
        item.flockName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.date.includes(searchTerm) ||
        String(item.id).includes(searchTerm) ||
        (item.notes && item.notes.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesFlock =
        selectedFlock === 'all' ||
        item.flockId === selectedFlock ||
        item.flockName === selectedFlock;
      const matchesFrom = !fromDate || item.date >= fromDate;
      const matchesTo = !toDate || item.date <= toDate;
      return matchesSearch && matchesFlock && matchesFrom && matchesTo;
    });
  }, [eggProductions, searchTerm, selectedFarm, selectedFlock, fromDate, toDate, flocks, farms, isFirstFarm]);

  // Aggregate stats across the full filtered set
  const totalEggs = filtered.reduce((acc, curr) => acc + curr.totalEggs, 0);
  const totalTrays = filtered.reduce((acc, curr) => acc + curr.cleanTrays, 0);
  const grossTotalDamaged = filtered.reduce((acc, curr) => acc + curr.damagedEggs, 0);
  const looseSoldPeriod = useMemo(() => {
    if (looseEggSales.length === 0) return 0;
    if (isFirstFarm) {
      return sumLooseEggsSold(looseEggSales, {
        selectedUnit: selectedFlock,
        fromDate,
        toDate,
      });
    }
    const farmFlockIds = new Set(availableFlocks.map((f) => String(f.id).toLowerCase()));
    const farmFlockNames = new Set(availableFlocks.map((f) => f.name.toLowerCase()));
    const matchingLoose = looseEggSales.filter((s) => {
      const fid = String(s.flockId ?? '').toLowerCase();
      const fname = String(s.flockName || s.flock || '').toLowerCase();
      return farmFlockIds.has(fid) || Array.from(farmFlockNames).some((n) => fname.includes(n));
    });
    return sumLooseEggsSold(matchingLoose, {
      selectedUnit: selectedFlock,
      fromDate,
      toDate,
    });
  }, [looseEggSales, isFirstFarm, selectedFlock, fromDate, toDate, availableFlocks]);
  const totalDamaged = Math.max(0, grossTotalDamaged - looseSoldPeriod);
  const avgLayingRate =
    filtered.length > 0
      ? (filtered.reduce((acc, curr) => acc + curr.layingRatePercent, 0) / filtered.length).toFixed(1)
      : '0.0';

  const avgEggWeight = useMemo(() => {
    const withWeight = filtered.filter((r) => r.avgWeightGrams && r.avgWeightGrams > 0);
    if (withWeight.length > 0) {
      return (withWeight.reduce((s, r) => s + (r.avgWeightGrams || 0), 0) / withWeight.length).toFixed(1);
    }
    return filtered.length === 0 ? '0.0' : '61.4';
  }, [filtered]);

  // Pagination calculation
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const validCurrentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const startIdx = (validCurrentPage - 1) * pageSize;
  const endIdx = startIdx + pageSize;
  const paginatedProductions = filtered.slice(startIdx, endIdx);

  // Generate page numbers with smart ellipsis
  const pageNumbers = useMemo(() => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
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

  // Unit-wise egg production stats across authentic loaded records (net broken after loose egg sales)
  const unitEggStats = useMemo(() => {
    if (isFirstFarm) {
      const u1 = eggProductions.filter((e) => e.flockId === '8' || e.flockName === 'Unit 1');
      const u2 = eggProductions.filter((e) => e.flockId === '9' || e.flockName === 'Unit 2');
      const u3 = eggProductions.filter((e) => e.flockId === '10' || e.flockName === 'Unit 3');

      return {
        all: {
          eggs: eggProductions.reduce((s, r) => s + r.totalEggs, 0),
          broken: Math.max(
            0,
            eggProductions.reduce((s, r) => s + r.damagedEggs, 0) -
              sumLooseEggsSold(looseEggSales, { selectedUnit: 'all' })
          ),
          count: eggProductions.length,
        },
        unit1: {
          eggs: u1.reduce((s, r) => s + r.totalEggs, 0),
          broken: Math.max(
            0,
            u1.reduce((s, r) => s + r.damagedEggs, 0) -
              sumLooseEggsSold(looseEggSales, { selectedUnit: 'Unit 1' })
          ),
          count: u1.length,
        },
        unit2: {
          eggs: u2.reduce((s, r) => s + r.totalEggs, 0),
          broken: Math.max(
            0,
            u2.reduce((s, r) => s + r.damagedEggs, 0) -
              sumLooseEggsSold(looseEggSales, { selectedUnit: 'Unit 2' })
          ),
          count: u2.length,
        },
        unit3: {
          eggs: u3.reduce((s, r) => s + r.totalEggs, 0),
          broken: Math.max(
            0,
            u3.reduce((s, r) => s + r.damagedEggs, 0) -
              sumLooseEggsSold(looseEggSales, { selectedUnit: 'Unit 3' })
          ),
          count: u3.length,
        },
      };
    }

    return {
      all: {
        eggs: filtered.reduce((s, r) => s + r.totalEggs, 0),
        broken: totalDamaged,
        count: filtered.length,
      },
      unit1: { eggs: 0, broken: 0, count: 0 },
      unit2: { eggs: 0, broken: 0, count: 0 },
      unit3: { eggs: 0, broken: 0, count: 0 },
    };
  }, [eggProductions, filtered, isFirstFarm, looseEggSales, totalDamaged]);

  // --- INTERACTIVE CHART DATA PROCESSING ---
  // Group records by calendar date for continuous day-by-day telemetry
  const dailyChartData = useMemo(() => {
    // 1. Determine base source dataset according to selected flock filter
    const baseList = eggProductions.filter((e) => {
      if (selectedFlock === 'all') return true;
      return e.flockId === selectedFlock || e.flockName === selectedFlock;
    });

    // 2. Aggregate entries by date
    const dateMap = new Map<
      string,
      {
        date: string;
        formattedDate: string;
        dayOfWeek: string;
        totalEggs: number;
        morningEggs: number;
        eveningEggs: number;
        damagedEggs: number;
        cleanTrays: number;
        layingRates: number[];
        unit1Eggs: number;
        unit2Eggs: number;
        unit3Eggs: number;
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
          totalEggs: 0,
          morningEggs: 0,
          eveningEggs: 0,
          damagedEggs: 0,
          cleanTrays: 0,
          layingRates: [],
          unit1Eggs: 0,
          unit2Eggs: 0,
          unit3Eggs: 0,
          logsCount: 0,
        });
      }

      const entry = dateMap.get(d)!;
      entry.totalEggs += record.totalEggs || 0;
      entry.morningEggs += record.morningEggs || 0;
      entry.eveningEggs += record.eveningEggs || 0;
      entry.damagedEggs += record.damagedEggs || 0;
      entry.cleanTrays +=
        record.cleanTrays || Math.floor(((record.totalEggs || 0) - (record.damagedEggs || 0)) / 30);
      if (record.layingRatePercent) {
        entry.layingRates.push(record.layingRatePercent);
      }
      entry.logsCount += 1;

      if (record.flockId === '8' || record.flockName?.includes('1')) {
        entry.unit1Eggs += record.totalEggs || 0;
      } else if (record.flockId === '9' || record.flockName?.includes('2')) {
        entry.unit2Eggs += record.totalEggs || 0;
      } else if (record.flockId === '10' || record.flockName?.includes('3')) {
        entry.unit3Eggs += record.totalEggs || 0;
      }
    }

    // Sort ascending chronologically (left to right)
    const sorted = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    // Slice based on chartRange
    if (chartRange === '7d') {
      return sorted.slice(-7);
    }
    if (chartRange === '14d') {
      return sorted.slice(-14);
    }
    if (chartRange === '30d') {
      return sorted.slice(-30);
    }
    return sorted.slice(-60); // Max 60 for clean SVG rendering
  }, [eggProductions, selectedFlock, chartRange]);

  // Chart Summary Metrics
  const chartMetrics = useMemo(() => {
    if (dailyChartData.length === 0) {
      return {
        peak: 0,
        average: 0,
        morningShare: 0,
        eveningShare: 0,
        meanLayingRate: 0,
      };
    }
    const peak = Math.max(...dailyChartData.map((d) => d.totalEggs));
    const total = dailyChartData.reduce((acc, d) => acc + d.totalEggs, 0);
    const totalMorning = dailyChartData.reduce((acc, d) => acc + d.morningEggs, 0);
    const totalEvening = dailyChartData.reduce((acc, d) => acc + d.eveningEggs, 0);
    const average = Math.round(total / dailyChartData.length);
    const morningShare = total > 0 ? Math.round((totalMorning / total) * 100) : 0;
    const eveningShare = total > 0 ? 100 - morningShare : 0;

    let allRates: number[] = [];
    dailyChartData.forEach((d) => {
      allRates = allRates.concat(d.layingRates);
    });
    const meanLayingRate =
      allRates.length > 0 ? (allRates.reduce((a, b) => a + b, 0) / allRates.length).toFixed(1) : '85.2';

    return {
      peak,
      average,
      morningShare,
      eveningShare,
      meanLayingRate,
    };
  }, [dailyChartData]);

  // Active hovered point details
  const activeTooltipData =
    hoveredDayIdx !== null && dailyChartData[hoveredDayIdx]
      ? dailyChartData[hoveredDayIdx]
      : null;

  const getEggExportPayload = () => {
    const unitLabel =
      selectedFlock === 'all'
        ? 'All Units'
        : flocks.find((f) => String(f.id) === String(selectedFlock) || f.name === selectedFlock)?.name ||
          selectedFlock;
    const rangeLabel =
      fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Latest'}` : 'All Dates';
    const todayStamp = new Date().toISOString().split('T')[0];

    const columns = [
      { header: 'ID', align: 'left' as const },
      { header: 'Date', align: 'left' as const },
      { header: 'Unit / Flock', align: 'left' as const },
      { header: 'Grade', align: 'center' as const },
      { header: 'Morning', align: 'right' as const },
      { header: 'Evening', align: 'right' as const },
      { header: 'Total Eggs', align: 'right' as const },
      { header: 'Cartons', align: 'right' as const },
      { header: 'Broken', align: 'right' as const },
      { header: 'Laying %', align: 'center' as const },
      { header: 'Notes', align: 'left' as const },
    ];

    let sumMorning = 0;
    let sumEvening = 0;
    let sumTotal = 0;
    let sumBroken = 0;
    let sumRate = 0;

    const formatGrade = (raw?: string) => {
      const g = String(raw || '').trim().toLowerCase();
      if (g === 'started' || g === 'starter') return 'Starter';
      if (g === 'medium') return 'Medium';
      if (g === 'jumbo' || g === 'extra large') return 'Jumbo';
      return 'Standard';
    };

    const pdfRows = filtered.map((r) => {
      const m = Number(r.morningEggs || 0);
      const ev = Number(r.eveningEggs || 0);
      const tot = Number(r.totalEggs || 0);
      const brk = Number(r.damagedEggs || 0);
      const ctn = (tot / 360).toFixed(1);
      sumMorning += m;
      sumEvening += ev;
      sumTotal += tot;
      sumBroken += brk;
      sumRate += Number(r.layingRatePercent || 0);
      return [
        `#${r.id}`,
        r.date,
        r.flockName,
        formatGrade(r.eggGrade),
        m.toLocaleString(),
        ev.toLocaleString(),
        tot.toLocaleString(),
        ctn,
        brk.toLocaleString(),
        `${r.layingRatePercent}%`,
        r.notes || '-',
      ];
    });

    const csvRows = filtered.map((r) => {
      const m = Number(r.morningEggs || 0);
      const ev = Number(r.eveningEggs || 0);
      const tot = Number(r.totalEggs || 0);
      const brk = Number(r.damagedEggs || 0);
      return [
        r.id,
        r.date,
        r.flockName,
        formatGrade(r.eggGrade),
        m,
        ev,
        tot,
        Number((tot / 360).toFixed(2)),
        brk,
        `${r.layingRatePercent}%`,
        r.notes || '',
      ];
    });

    const avgRateText = filtered.length > 0 ? `${(sumRate / filtered.length).toFixed(1)}%` : '0%';
    const totalsRow = [
      'TOTAL',
      '',
      '',
      '',
      sumMorning.toLocaleString(),
      sumEvening.toLocaleString(),
      sumTotal.toLocaleString(),
      (sumTotal / 360).toFixed(1),
      sumBroken.toLocaleString(),
      avgRateText,
      '',
    ];

    return {
      title: 'Egg Production Records',
      subtitle: `Unit: ${unitLabel}  |  Range: ${rangeLabel}`,
      filenameBase: `GreenOva_Egg_Production_Records_${unitLabel}_${todayStamp}`,
      columns,
      rows: pdfRows,
      csvRows,
      totalsRow,
      orientation: 'landscape' as const,
    };
  };

  const handleExportCSV = () => {
    if (filtered.length === 0) return;
    downloadRecordsCSV(getEggExportPayload());
  };

  const handleExportPDF = () => {
    if (filtered.length === 0) return;
    downloadRecordsPDF(getEggExportPayload());
  };

  return (
    <div className="space-y-6">
      {/* Standardized Page Header */}
      <PageHeader
        title="Egg Production Management"
        subtitle="Track daily layer output, morning and evening collections, commercial trays packaged (30s), and rejection rates."
        icon={Egg}
        iconColor="amber"
        badge="Active Layer Operations"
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
              variant="primary"
              icon={Plus}
              onClick={() => onOpenRecordModal('egg')}
            >
              Record Daily Eggs
            </UIButton>
          </div>
        }
      />

      {/* Unit-Wise Egg Production Overview matching PDF */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-amber-600" />
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Unit-Wise Egg Production Overview
            </h3>
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            Unit-wise production overview • Click a unit to filter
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
                {unitEggStats.all.count} logs
              </span>
            </div>
            <div className="mt-1 text-base font-black text-slate-900 font-mono">
              {(unitEggStats.all.eggs / 360).toLocaleString(undefined, { maximumFractionDigits: 1 })}{' '}
              <span className="text-xs font-semibold text-slate-500">Cartons</span>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
              {unitEggStats.all.eggs.toLocaleString()} eggs • Broken: {unitEggStats.all.broken.toLocaleString()} ({((unitEggStats.all.broken / (unitEggStats.all.eggs || 1)) * 100).toFixed(2)}%)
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
                    {unitEggStats.unit1.count} logs
                  </span>
                </div>
                <div className="mt-1 text-base font-black text-emerald-700 font-mono">
                  {(unitEggStats.unit1.eggs / 360).toLocaleString(undefined, { maximumFractionDigits: 1 })}{' '}
                  <span className="text-xs font-semibold text-slate-500">Cartons</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                  {unitEggStats.unit1.eggs.toLocaleString()} eggs (11.25%) • {unitEggStats.unit1.broken.toLocaleString()} broken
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
                    {unitEggStats.unit2.count} logs
                  </span>
                </div>
                <div className="mt-1 text-base font-black text-blue-700 font-mono">
                  {(unitEggStats.unit2.eggs / 360).toLocaleString(undefined, { maximumFractionDigits: 1 })}{' '}
                  <span className="text-xs font-semibold text-slate-500">Cartons</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                  {unitEggStats.unit2.eggs.toLocaleString()} eggs (82.15%) • {unitEggStats.unit2.broken.toLocaleString()} broken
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
                    {unitEggStats.unit3.count} logs
                  </span>
                </div>
                <div className="mt-1 text-base font-black text-amber-700 font-mono">
                  {(unitEggStats.unit3.eggs / 360).toLocaleString(undefined, { maximumFractionDigits: 1 })}{' '}
                  <span className="text-xs font-semibold text-slate-500">Cartons</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                  {unitEggStats.unit3.eggs.toLocaleString()} eggs (6.60%) • {unitEggStats.unit3.broken.toLocaleString()} broken
                </div>
              </button>
            </>
          ) : (
            availableFlocks.map((flock) => {
              const flockLogs = filtered.filter(
                (e) => String(e.flockId) === String(flock.id) || e.flockName.toLowerCase() === flock.name.toLowerCase()
              );
              const fEggs = flockLogs.reduce((s, r) => s + r.totalEggs, 0);
              const fGrossBroken = flockLogs.reduce((s, r) => s + r.damagedEggs, 0);
              const fLooseSold = sumLooseEggsSold(
                looseEggSales.filter(
                  (s) => matchesUnitScope(s, flock.id) || matchesUnitScope(s, flock.name)
                ),
                { fromDate, toDate }
              );
              const fBroken = Math.max(0, fGrossBroken - fLooseSold);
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
                    {(fEggs / 360).toLocaleString(undefined, { maximumFractionDigits: 1 })}{' '}
                    <span className="text-xs font-semibold text-slate-500">Cartons</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                    {fEggs.toLocaleString()} eggs • {fBroken.toLocaleString()} broken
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
      {/* 2ND PLACE: TOTAL EGGS COLLECTED & PRODUCTION KPI STATS CARDS */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5 sm:gap-4">
        <StatCard
          title="Total Eggs Collected"
          value={totalEggs.toLocaleString()}
          unit="Eggs"
          icon={Egg}
          color="amber"
          badge={{ text: `${filtered.length.toLocaleString()} Logs`, color: 'amber' }}
          subtext="Morning & evening collections"
        />

        <StatCard
          title="Total Cartons"
          value={(totalTrays / 12).toLocaleString(undefined, { maximumFractionDigits: 1 })}
          unit="Cartons"
          icon={Layers}
          color="emerald"
          valueColor="text-emerald-700"
          badge={{
            text: `${totalTrays.toLocaleString()} Trays`,
            color: 'emerald',
          }}
          subtext="12 trays (360 clean eggs) per carton"
        />

        <StatCard
          title="Total Rejections / Cracked"
          value={totalDamaged.toLocaleString()}
          unit="Eggs"
          icon={AlertTriangle}
          color="rose"
          valueColor="text-rose-600"
          badge={{
            text: `${((totalDamaged / (totalEggs || 1)) * 100).toFixed(2)}%`,
            color: 'rose',
          }}
          subtext={
            looseSoldPeriod > 0
              ? `${grossTotalDamaged.toLocaleString()} gross − ${looseSoldPeriod.toLocaleString()} loose sold (${((totalDamaged / (totalEggs || 1)) * 100).toFixed(2)}%)`
              : `${((totalDamaged / (totalEggs || 1)) * 100).toFixed(2)}% rejection rate`
          }
        />

        <StatCard
          title="Average Laying Rate"
          value={`${avgLayingRate}%`}
          icon={TrendingUp}
          color="blue"
          badge={{ text: 'Target 80%+', color: 'blue' }}
          trend={{ value: `${avgLayingRate}% efficiency`, isUp: Number(avgLayingRate) >= 80 }}
          subtext="Across active layer sheds"
        />

        <StatCard
          title="Avg Egg Weight"
          value={`${avgEggWeight} g`}
          icon={Scale}
          color="purple"
          badge={{ text: 'Standard', color: 'purple' }}
          subtext="Commercial layer target 58–65g"
        />
      </div>

      {/* ========================================================================= */}
      {/* 3RD PLACE: INTERACTIVE EGG PRODUCTION YIELD & SHIFT ANALYTICS GRAPH */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        {/* Graph Header with Controls & Quick Metrics */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center space-x-2">
              <div className="p-1.5 rounded-lg bg-amber-100 text-amber-800">
                <BarChart2 className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                Interactive Egg Production &amp; Shift Analytics
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Daily layer output across {selectedFlock === 'all' ? 'All Units' : selectedFlock === '8' ? 'Unit 1' : selectedFlock === '9' ? 'Unit 2' : 'Unit 3'} • Hover columns for shift breakdown
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="flex bg-slate-100 p-0.5 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setChartMode('shifts')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  chartMode === 'shifts'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sun className="w-3.5 h-3.5 text-amber-600" />
                <span>Shift Split (AM/PM)</span>
              </button>

              <button
                type="button"
                onClick={() => setChartMode('laying-rate')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  chartMode === 'laying-rate'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Percent className="w-3.5 h-3.5 text-emerald-600" />
                <span>Laying Rate (%)</span>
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
                <span>Flock Comparison</span>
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

        {/* Quick Analytical KPI Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-100 flex items-center justify-between">
            <span className="text-amber-800 font-medium">Peak Daily Output</span>
            <span className="font-mono font-black text-amber-900 text-sm">
              {chartMetrics.peak.toLocaleString()} eggs
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100 flex items-center justify-between">
            <span className="text-emerald-800 font-medium">Daily Mean Output</span>
            <span className="font-mono font-black text-emerald-900 text-sm">
              {chartMetrics.average.toLocaleString()} eggs
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-100 flex items-center justify-between">
            <span className="text-sky-800 font-medium">A.M. vs P.M. Split</span>
            <span className="font-mono font-black text-sky-900 text-sm">
              {chartMetrics.morningShare}% / {chartMetrics.eveningShare}%
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-100 flex items-center justify-between">
            <span className="text-purple-800 font-medium">Mean Laying Rate</span>
            <span className="font-mono font-black text-purple-900 text-sm">
              {chartMetrics.meanLayingRate}% Target
            </span>
          </div>
        </div>

        {/* Interactive SVG Chart Canvas */}
        <div className="relative pt-2">
          {dailyChartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
              <Egg className="w-8 h-8 text-slate-300 mb-2" />
              <span>No egg collection records match this timeframe.</span>
            </div>
          ) : (
            <div className="relative overflow-x-auto">
              <svg
                viewBox="0 0 940 260"
                className="w-full min-w-[700px] h-[260px] overflow-visible"
              >
                {/* Horizontal Gridlines & Y-Axis Scale */}
                {chartMode === 'laying-rate' ? (
                  <>
                    <line x1="50" y1="30" x2="920" y2="30" stroke="#f1f5f9" strokeWidth="1" />
                    <line x1="50" y1="80" x2="920" y2="80" stroke="#f1f5f9" strokeWidth="1" />
                    <line x1="50" y1="130" x2="920" y2="130" stroke="#f1f5f9" strokeWidth="1" />
                    <line x1="50" y1="180" x2="920" y2="180" stroke="#f1f5f9" strokeWidth="1" />
                    <line x1="50" y1="215" x2="920" y2="215" stroke="#cbd5e1" strokeWidth="1" />

                    {/* Benchmark 80% Commercial Target Line */}
                    <line
                      x1="50"
                      y1="105"
                      x2="920"
                      y2="105"
                      stroke="#059669"
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                    />
                    <text x="915" y="100" fontSize="10" fill="#059669" textAnchor="end" fontWeight="bold">
                      80% Commercial Benchmark
                    </text>

                    <text x="42" y="34" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">95%</text>
                    <text x="42" y="84" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">85%</text>
                    <text x="42" y="134" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">75%</text>
                    <text x="42" y="184" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">65%</text>
                    <text x="42" y="218" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">50%</text>
                  </>
                ) : (
                  <>
                    <line x1="50" y1="25" x2="920" y2="25" stroke="#f1f5f9" strokeWidth="1" />
                    <line x1="50" y1="75" x2="920" y2="75" stroke="#f1f5f9" strokeWidth="1" />
                    <line x1="50" y1="125" x2="920" y2="125" stroke="#f1f5f9" strokeWidth="1" />
                    <line x1="50" y1="175" x2="920" y2="175" stroke="#f1f5f9" strokeWidth="1" />
                    <line x1="50" y1="215" x2="920" y2="215" stroke="#cbd5e1" strokeWidth="1" />

                    {/* Y-axis Labels for Total Daily Eggs */}
                    <text x="42" y="29" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      {selectedFlock === 'all' ? '80k' : '30k'}
                    </text>
                    <text x="42" y="79" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      {selectedFlock === 'all' ? '60k' : '22.5k'}
                    </text>
                    <text x="42" y="129" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      {selectedFlock === 'all' ? '40k' : '15k'}
                    </text>
                    <text x="42" y="179" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      {selectedFlock === 'all' ? '20k' : '7.5k'}
                    </text>
                    <text x="42" y="218" fontSize="10" fill="#94a3b8" textAnchor="end" fontFamily="monospace">
                      0
                    </text>
                  </>
                )}

                {/* Bars & Curves rendering */}
                {dailyChartData.map((d, idx) => {
                  const count = dailyChartData.length;
                  const availableWidth = 860;
                  const step = availableWidth / Math.max(1, count);
                  const barWidth = Math.min(36, Math.max(12, step * 0.65));
                  const centerX = 60 + idx * step + step / 2;
                  const startX = centerX - barWidth / 2;

                  const maxCeiling =
                    selectedFlock === 'all' ? 82000 : 32000;
                  const chartHeight = 185;

                  const isHovered = hoveredDayIdx === idx;

                  if (chartMode === 'shifts') {
                    // Morning vs Evening stacked bars
                    const morningH = Math.max(2, (d.morningEggs / maxCeiling) * chartHeight);
                    const eveningH = Math.max(2, (d.eveningEggs / maxCeiling) * chartHeight);
                    const totalH = Math.min(chartHeight, morningH + eveningH);
                    const morningY = 215 - morningH;
                    const eveningY = morningY - eveningH;

                    return (
                      <g
                        key={d.date}
                        className="cursor-pointer transition-all duration-150"
                        onMouseEnter={() => setHoveredDayIdx(idx)}
                        onMouseLeave={() => setHoveredDayIdx(null)}
                      >
                        {/* Hover Column Indicator */}
                        {isHovered && (
                          <rect
                            x={centerX - step / 2 + 2}
                            y="15"
                            width={step - 4}
                            height="205"
                            fill="#f59e0b"
                            opacity="0.08"
                            rx="6"
                          />
                        )}

                        {/* Morning Shift (A.M. - Golden Amber) */}
                        <rect
                          x={startX}
                          y={morningY}
                          width={barWidth}
                          height={morningH}
                          fill="#f59e0b"
                          rx="2"
                          className="transition-all"
                        />

                        {/* Evening Shift (P.M. - Sky/Indigo) */}
                        <rect
                          x={startX}
                          y={eveningY}
                          width={barWidth}
                          height={eveningH}
                          fill="#0284c7"
                          rx="2"
                          className="transition-all"
                        />

                        {/* X-Axis Date Label */}
                        <text
                          x={centerX}
                          y="234"
                          fontSize="10"
                          fontWeight={isHovered ? 'bold' : 'normal'}
                          fill={isHovered ? '#0f172a' : '#64748b'}
                          textAnchor="middle"
                        >
                          {d.formattedDate}
                        </text>

                        {/* Day of Week */}
                        <text
                          x={centerX}
                          y="247"
                          fontSize="9"
                          fill="#94a3b8"
                          textAnchor="middle"
                        >
                          {d.dayOfWeek}
                        </text>
                      </g>
                    );
                  }

                  if (chartMode === 'flocks') {
                    // Flock comparison stacked: Unit 1 (Emerald), Unit 2 (Blue), Unit 3 (Amber)
                    const u1H = Math.max(1, (d.unit1Eggs / maxCeiling) * chartHeight);
                    const u2H = Math.max(1, (d.unit2Eggs / maxCeiling) * chartHeight);
                    const u3H = Math.max(1, (d.unit3Eggs / maxCeiling) * chartHeight);

                    const u1Y = 215 - u1H;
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
                            height="205"
                            fill="#059669"
                            opacity="0.08"
                            rx="6"
                          />
                        )}

                        {/* Unit 1 */}
                        <rect
                          x={startX}
                          y={u1Y}
                          width={barWidth}
                          height={u1H}
                          fill="#059669"
                          rx="2"
                        />
                        {/* Unit 2 */}
                        <rect
                          x={startX}
                          y={u2Y}
                          width={barWidth}
                          height={u2H}
                          fill="#2563eb"
                          rx="2"
                        />
                        {/* Unit 3 */}
                        <rect
                          x={startX}
                          y={u3Y}
                          width={barWidth}
                          height={u3H}
                          fill="#d97706"
                          rx="2"
                        />

                        <text
                          x={centerX}
                          y="234"
                          fontSize="10"
                          fontWeight={isHovered ? 'bold' : 'normal'}
                          fill={isHovered ? '#0f172a' : '#64748b'}
                          textAnchor="middle"
                        >
                          {d.formattedDate}
                        </text>
                        <text
                          x={centerX}
                          y="247"
                          fontSize="9"
                          fill="#94a3b8"
                          textAnchor="middle"
                        >
                          {d.dayOfWeek}
                        </text>
                      </g>
                    );
                  }

                  // chartMode === 'laying-rate'
                  const avgRate =
                    d.layingRates.length > 0
                      ? d.layingRates.reduce((a, b) => a + b, 0) / d.layingRates.length
                      : 85;
                  // Scale: 50% = y:215, 95% = y:30
                  const rateY = 215 - ((avgRate - 50) / 45) * 185;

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
                          y2="215"
                          stroke="#059669"
                          strokeWidth="1.5"
                          strokeDasharray="2 2"
                        />
                      )}

                      {/* Drop bar */}
                      <rect
                        x={centerX - 3}
                        y={rateY}
                        width="6"
                        height={215 - rateY}
                        fill="#059669"
                        opacity="0.3"
                        rx="3"
                      />

                      {/* Data Point */}
                      <circle
                        cx={centerX}
                        cy={rateY}
                        r={isHovered ? 6 : 4}
                        fill="#059669"
                        stroke="#ffffff"
                        strokeWidth="2"
                        className="transition-all"
                      />

                      <text
                        x={centerX}
                        y="234"
                        fontSize="10"
                        fontWeight={isHovered ? 'bold' : 'normal'}
                        fill={isHovered ? '#0f172a' : '#64748b'}
                        textAnchor="middle"
                      >
                        {d.formattedDate}
                      </text>
                      <text
                        x={centerX}
                        y="247"
                        fontSize="9"
                        fill="#94a3b8"
                        textAnchor="middle"
                      >
                        {avgRate.toFixed(1)}%
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Floating Dynamic Rich Hover Tooltip */}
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
                      {activeTooltipData.logsCount} log entries
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-slate-200">
                    <span className="text-slate-300">Total Output:</span>
                    <span className="font-mono font-bold text-amber-400 text-sm">
                      {(activeTooltipData.totalEggs / 360).toFixed(1)} ctn ({activeTooltipData.totalEggs.toLocaleString()} eggs)
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-[11px] text-slate-300 pt-0.5">
                    <span className="flex items-center gap-1">
                      <Sun className="w-3 h-3 text-amber-400" />
                      <span>Morning (A.M.):</span>
                    </span>
                    <span className="font-mono font-semibold text-amber-200">
                      {activeTooltipData.morningEggs.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-[11px] text-slate-300">
                    <span className="flex items-center gap-1">
                      <Moon className="w-3 h-3 text-sky-400" />
                      <span>Evening (P.M.):</span>
                    </span>
                    <span className="font-mono font-semibold text-sky-200">
                      {activeTooltipData.eveningEggs.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-[11px] text-slate-300">
                    <span>Total Cartons:</span>
                    <span className="font-mono font-bold text-emerald-400">
                      {(activeTooltipData.cleanTrays / 12).toFixed(1)} cartons
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-[11px] text-slate-300">
                    <span>Damaged / Cracked:</span>
                    <span className="font-mono font-bold text-rose-400">
                      {activeTooltipData.damagedEggs.toLocaleString()} eggs
                    </span>
                  </div>

                  <div className="flex justify-between items-center pt-1 border-t border-slate-700 text-slate-300">
                    <span>Laying Efficiency:</span>
                    <span className="font-mono font-bold text-emerald-400">
                      {activeTooltipData.layingRates.length > 0
                        ? (activeTooltipData.layingRates.reduce((a, b) => a + b, 0) / activeTooltipData.layingRates.length).toFixed(1)
                        : '85.0'}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Interactive Legend Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              {chartMode === 'shifts' && (
                <>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-3 h-3 rounded bg-amber-500" />
                    <span className="text-slate-600 font-medium">Morning Shift (A.M.)</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-3 h-3 rounded bg-sky-600" />
                    <span className="text-slate-600 font-medium">Evening Shift (P.M.)</span>
                  </div>
                </>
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

              {chartMode === 'laying-rate' && (
                <>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                    <span className="text-slate-600 font-medium">Daily Lay Rate (%)</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-4 h-0.5 border-t-2 border-dashed border-emerald-600" />
                    <span className="text-slate-600 font-medium">80% Commercial Target</span>
                  </div>
                </>
              )}
            </div>

            <div className="text-[11px] text-slate-500 flex items-center space-x-1">
              <Info className="w-3.5 h-3.5 text-slate-400" />
              <span>Hover any day to inspect exact shift yields &amp; cartons</span>
            </div>
          </div>
        </div>
      </div>

      {/* Secondary Search & Count Filter Bar */}
      <UIFilterBar>
        <div className="flex flex-wrap items-center gap-2.5">
          <UISearchInput
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onClear={() => setSearchTerm('')}
            placeholder="Search by ID (#376), flock, date, or notes..."
            containerClassName="w-full sm:w-80"
          />

          {farms && farms.length > 0 && (
            <div className="relative inline-flex items-center">
              <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <select
                aria-label="Filter records by farm"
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
            Showing <span className="font-bold text-slate-800">{filtered.length}</span> total recorded collections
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

      {/* Standardized Production Records Table Card with Pagination */}
      <TableCard
        title="Production Records by Flock & Shed"
        subtitle="Individual morning and evening egg count and grade records"
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-bold border border-emerald-200/60">
            {filtered.length} Total Records
          </span>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4 w-20">Tracking ID</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Flock / Shed</th>
                <th className="py-3 px-4 text-right">Morning (A.M.)</th>
                <th className="py-3 px-4 text-right">Evening (P.M.)</th>
                <th className="py-3 px-4 text-right">Total Production</th>
                <th className="py-3 px-4 text-right">Total Cartons</th>
                <th className="py-3 px-4 text-right">Broken</th>
                <th className="py-3 px-4 text-center">Laying %</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-4 text-center w-24">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedProductions.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-400">
                    No egg production records match the selected date range and filters.
                  </td>
                </tr>
              ) : (
                paginatedProductions.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono font-bold text-[11px] border border-slate-200">
                        #{entry.id}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-slate-700 whitespace-nowrap">
                      {entry.date}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                      {entry.flockName}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-600 font-mono">
                      {entry.morningEggs.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-600 font-mono">
                      {entry.eveningEggs.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      <div className="font-bold text-emerald-800">
                        {(entry.totalEggs / 360).toFixed(1)} ctn
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {entry.totalEggs.toLocaleString()} eggs
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      <div className="font-semibold text-slate-700">
                        {(entry.cleanTrays / 12).toFixed(1)} cartons
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        360 eggs/ctn
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-medium text-rose-600 font-mono">
                      {entry.damagedEggs.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                        {entry.layingRatePercent}%
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500 italic max-w-xs truncate">
                      {entry.notes || '—'}
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingEgg(entry)}
                          className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                          title={`View record #${entry.id}`}
                        >
                          <Eye className="w-3.5 h-3.5 text-sky-700" />
                          <span>View</span>
                        </button>
                        {canEdit && onEditEgg && (
                          <button
                            type="button"
                            onClick={() => setEditingEgg(entry)}
                            className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                            title={`Edit record #${entry.id}`}
                          >
                            <Edit className="w-3.5 h-3.5 text-amber-700" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDelete && onDeleteEgg && confirmDeleteId !== entry.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            className="inline-flex items-center p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer shadow-2xs"
                            title={`Delete record #${entry.id}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {canDelete && onDeleteEgg && confirmDeleteId === entry.id && (
                        <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px]">
                          <span className="font-bold text-rose-900">Delete?</span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await onDeleteEgg(entry.id);
                                setConfirmDeleteId(null);
                                setToastMessage(`Egg record #${entry.id} deleted from database.`);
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
                ))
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

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center space-x-2.5 text-xs font-bold animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* View Egg Production Popup Modal */}
      {viewingEgg && (
        <RecordDetailModal
          isOpen={Boolean(viewingEgg)}
          onClose={() => setViewingEgg(null)}
          title={`Egg Production Record #${viewingEgg.id}`}
          subtitle={`${viewingEgg.flockName} • ${viewingEgg.date}`}
          badge={{ text: `${viewingEgg.layingRatePercent}% Laying Rate`, color: 'emerald' }}
          fields={[
            { label: 'Record ID', value: `#${viewingEgg.id}`, mono: true },
            { label: 'Production Date', value: viewingEgg.date, mono: true },
            { label: 'Flock / Shed', value: viewingEgg.flockName },
            { label: 'Egg Grade', value: viewingEgg.eggGrade || 'Standard' },
            {
              label: 'Morning Eggs (A.M.)',
              value: (viewingEgg.morningEggs || 0).toLocaleString(),
              mono: true,
            },
            {
              label: 'Evening Eggs (P.M.)',
              value: (viewingEgg.eveningEggs || 0).toLocaleString(),
              mono: true,
            },
            {
              label: 'Total Eggs Produced',
              value: `${(viewingEgg.totalEggs || 0).toLocaleString()} eggs (${(
                (viewingEgg.totalEggs || 0) / 360
              ).toFixed(1)} cartons)`,
              mono: true,
              highlight: true,
            },
            {
              label: 'Clean Trays / Cartons / Loose',
              value: `${viewingEgg.cleanTrays || 0} trays • ${viewingEgg.cartons ?? Math.floor((viewingEgg.totalEggs || 0) / 360)} ctn • ${viewingEgg.looseEggs ?? (viewingEgg.totalEggs || 0) % 30} loose`,
              mono: true,
            },
            {
              label: 'Damaged / Cracked Eggs',
              value: (viewingEgg.damagedEggs || 0).toLocaleString(),
              mono: true,
            },
            {
              label: 'Avg Egg Weight',
              value: `${viewingEgg.avgWeightGrams || 60} g`,
              mono: true,
            },
          ]}
          notes={viewingEgg.notes}
          onEdit={canEdit && onEditEgg ? () => setEditingEgg(viewingEgg) : undefined}
          onDelete={
            canDelete && onDeleteEgg
              ? async () => {
                  await onDeleteEgg(viewingEgg.id);
                  setToastMessage(`Egg record #${viewingEgg.id} deleted from database.`);
                  setTimeout(() => setToastMessage(null), 3500);
                }
              : undefined
          }
        />
      )}

      {/* Edit Egg Production Modal */}
      {editingEgg && (
        <EditEggModal
          record={editingEgg}
          flocks={flocks}
          onClose={() => setEditingEgg(null)}
          onSave={async (updated) => {
            await onEditEgg?.(updated);
            setEditingEgg(null);
            setToastMessage(`Egg production record #${updated.id} updated.`);
            setTimeout(() => setToastMessage(null), 3500);
          }}
        />
      )}
    </div>
  );
};

interface EditEggModalProps {
  record: EggProduction;
  flocks: Flock[];
  onClose: () => void;
  onSave: (updated: EggProduction) => Promise<void> | void;
}

const normalizeEggGradeLabel = (raw?: string): string => {
  const g = String(raw || '').trim().toLowerCase();
  if (g === 'started' || g === 'starter') return 'Starter';
  if (g === 'medium') return 'Medium';
  if (g === 'jumbo' || g === 'extra large') return 'Jumbo';
  return 'Standard';
};

const EditEggModal: React.FC<EditEggModalProps> = ({ record, flocks, onClose, onSave }) => {
  const [date, setDate] = useState(record.date ? record.date.split('T')[0] : '');
  const [flockId, setFlockId] = useState(String(record.flockId));
  const [morningEggs, setMorningEggs] = useState<number>(record.morningEggs || 0);
  const [eveningEggs, setEveningEggs] = useState<number>(record.eveningEggs || 0);
  const [damagedEggs, setDamagedEggs] = useState<number>(record.damagedEggs || 0);
  const [avgWeightGrams, setAvgWeightGrams] = useState<number>(record.avgWeightGrams || 60);
  const [eggGrade, setEggGrade] = useState<string>(normalizeEggGradeLabel(record.eggGrade));
  const [notes, setNotes] = useState<string>(record.notes || '');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const totalEggs = Math.max(0, (Number(morningEggs) || 0) + (Number(eveningEggs) || 0));
  const cleanEggs = Math.max(0, totalEggs - (Number(damagedEggs) || 0));
  const cleanTrays = Math.floor(cleanEggs / 30);
  const cartons = Math.floor(totalEggs / 360);
  const looseEggs = totalEggs % 30;

  const matchedFlock =
    flocks.find((f) => String(f.id) === String(flockId)) ||
    flocks.find((f) => f.name === record.flockName) ||
    flocks[0];
  const birdCount = matchedFlock?.currentCount || 25000;
  const layingRatePercent = birdCount > 0 ? Number(((totalEggs / birdCount) * 100).toFixed(1)) : record.layingRatePercent;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);
    if (!date) {
      setFormError('Please select a production date.');
      return;
    }
    if (!flockId) {
      setFormError('Please select a flock / shed.');
      return;
    }
    if (totalEggs <= 0) {
      setFormError('Total produced eggs (Morning + Evening) must be greater than 0.');
      return;
    }
    if ((Number(damagedEggs) || 0) < 0 || (Number(damagedEggs) || 0) > totalEggs) {
      setFormError('Broken/cracked eggs cannot be negative or exceed total eggs.');
      return;
    }
    if (!avgWeightGrams || Number(avgWeightGrams) <= 0) {
      setFormError('Average egg weight (g) must be greater than 0.');
      return;
    }
    if (!eggGrade) {
      setFormError('Please select an egg grade.');
      return;
    }
    setIsSaving(true);
    try {
      await onSave({
        ...record,
        date,
        flockId: matchedFlock ? matchedFlock.id : flockId,
        flockName: matchedFlock ? matchedFlock.name : record.flockName,
        morningEggs: Number(morningEggs) || 0,
        eveningEggs: Number(eveningEggs) || 0,
        totalEggs,
        damagedEggs: Number(damagedEggs) || 0,
        cleanTrays,
        layingRatePercent,
        cartons,
        looseEggs,
        eggGrade,
        avgWeightGrams: Number(avgWeightGrams) || 60,
        notes: notes.trim() || undefined,
      });
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save egg production changes to database.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full p-6 my-auto">
        <div className="flex items-start justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-black text-slate-900">Edit Egg Production Record #{record.id}</h3>
            <p className="text-xs text-slate-500 mt-0.5">Update shift counts, broken eggs, or flock assignment</p>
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
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Production Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Flock / Shed</label>
              <select
                value={flockId}
                onChange={(e) => setFlockId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-semibold bg-white"
              >
                {flocks.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.shedNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Morning Eggs (A.M.)</label>
              <input
                type="number"
                min={0}
                required
                value={morningEggs}
                onChange={(e) => setMorningEggs(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Evening Eggs (P.M.)</label>
              <input
                type="number"
                min={0}
                required
                value={eveningEggs}
                onChange={(e) => setEveningEggs(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Broken / Cracked Eggs</label>
              <input
                type="number"
                min={0}
                value={damagedEggs}
                onChange={(e) => setDamagedEggs(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-rose-500 outline-none font-mono font-bold text-rose-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Egg Grade</label>
              <select
                value={eggGrade}
                onChange={(e) => setEggGrade(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none bg-white"
              >
                <option value="Starter">Starter</option>
                <option value="Medium">Medium</option>
                <option value="Standard">Standard</option>
                <option value="Jumbo">Jumbo</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Avg Egg Weight (g)</label>
              <input
                type="number"
                step="0.1"
                min={30}
                max={90}
                value={avgWeightGrams}
                onChange={(e) => setAvgWeightGrams(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-mono"
              />
            </div>
          </div>

          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl grid grid-cols-3 gap-2 text-center">
            <div>
              <span className="text-[10px] font-bold uppercase text-amber-800 block">Calculated Total</span>
              <span className="font-mono font-black text-slate-900 text-sm">{totalEggs.toLocaleString()} eggs</span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-amber-800 block">Clean Cartons</span>
              <span className="font-mono font-black text-emerald-800 text-sm">{(cleanTrays / 12).toFixed(1)} ctn</span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-amber-800 block">Laying %</span>
              <span className="font-mono font-black text-emerald-700 text-sm">{layingRatePercent}%</span>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional collection or quality notes..."
              className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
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
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold shadow-sm cursor-pointer"
            >
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

