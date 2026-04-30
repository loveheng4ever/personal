import { message } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// ================= 类型定义 =================
export interface QuickRangeItem {
  label: string;
  amount: number;
  unit: 'minute' | 'hour' | 'day' | 'week' | 'month';
  live?: boolean;
  kind?: 'recent' | 'to-date';
}

type DayjsInputValue = string | number | Date | Dayjs | null | undefined;

export interface LiveTimeRangePickerProps {
  defaultQuickRangeLabel?: string;
  maxRange?: { value: number; unit: 'minute' | 'hour' | 'day' | 'week' };
  polling?: { enabled?: boolean; ms?: number };
  pollingOptions?: number[];
  defaultCollapsed?: boolean;
  onDataRangeChange?: (range: [Dayjs, Dayjs] | null) => void;
  quickRanges?: QuickRangeItem[];
  allowAbsolute?: boolean;
  className?: string;
  style?: React.CSSProperties;
  collapsedMaxWidth?: number;
  /** 右侧快捷查询列表的最大高度，超出出现滚动条 */
  quickListMaxHeight?: number;
  /** 禁用所有交互，仅展示当前区间 */
  disabled?: boolean;
  /** 当传入时，组件会强制展示该绝对区间并禁止切换 */
  lockedAbsoluteRange?: { start?: DayjsInputValue; end?: DayjsInputValue } | null;
  /**
   * 当传入时，时间选择将被限制在该范围内（但不会锁死交互）。
   * 常用于“快照模式”：可在快照时间窗内自由选择子范围。
   */
  allowedAbsoluteRange?: { start?: DayjsInputValue; end?: DayjsInputValue } | null;
  /** 快照模式：UI 显示“快照”模式并隐藏快捷能力；配合 allowedAbsoluteRange 使用 */
  snapshotMode?: boolean;
}

export const DEFAULT_QUICK_RANGES: QuickRangeItem[] = [
  { label: '最近5分钟', amount: 5, unit: 'minute', live: true, kind: 'recent' },
  { label: '最近15分钟', amount: 15, unit: 'minute', live: true, kind: 'recent' },
  { label: '最近30分钟', amount: 30, unit: 'minute', live: true, kind: 'recent' },
  { label: '最近1小时', amount: 1, unit: 'hour', live: true, kind: 'recent' },
  { label: '最近3小时', amount: 3, unit: 'hour', live: true, kind: 'recent' },
  { label: '最近6小时', amount: 6, unit: 'hour', live: true, kind: 'recent' },
  { label: '最近12小时', amount: 12, unit: 'hour', live: true, kind: 'recent' },
  { label: '最近1天', amount: 1, unit: 'day', live: true, kind: 'recent' },
  { label: '最近7天', amount: 7, unit: 'day', live: true, kind: 'recent' },
  { label: '最近15天', amount: 15, unit: 'day', live: true, kind: 'recent' },
  { label: '最近30天', amount: 30, unit: 'day', live: true, kind: 'recent' },
  { label: '今天到目前为止', amount: 0, unit: 'day', live: true, kind: 'to-date' },
  { label: '本周到目前为止', amount: 0, unit: 'week', live: true, kind: 'to-date' },
  { label: '本月到目前为止', amount: 0, unit: 'month', live: true, kind: 'to-date' },
];

export function computeRelativeRange(item: QuickRangeItem, baseEnd?: Dayjs): [Dayjs, Dayjs] {
  const end = baseEnd ?? dayjs();
  if (item.kind === 'to-date') {
    let start: Dayjs;
    if (item.unit === 'day') start = end.startOf('day');
    else if (item.unit === 'month') start = end.startOf('month');
    else if (item.unit === 'week') {
      // 固定按周一起算，避免首屏阶段受 locale 初始化时机影响，
      const weekdayFromMonday = (end.day() + 6) % 7;
      start = end.startOf('day').subtract(weekdayFromMonday, 'day');
    } else start = end.startOf('day');
    return [start, end];
  }
  const start = end.add(-item.amount, item.unit);
  return [start, end];
}

export function enforceMaxRange(
  range: [Dayjs, Dayjs],
  maxRange?: { value: number; unit: 'minute' | 'hour' | 'day' | 'week' },
): [Dayjs, Dayjs] {
  if (!maxRange) return range;
  const [start, end] = range;
  const diff = end.diff(start, maxRange.unit);
  if (diff > maxRange.value) {
    const adjustedEnd = start.add(maxRange.value, maxRange.unit);
    return [start, adjustedEnd];
  }
  return range;
}

function useLiveRelative(
  active: boolean,
  quickRange: QuickRangeItem | null,
  intervalMs: number,
  onTick: (range: [Dayjs, Dayjs]) => void,
  immediate: boolean,
  skipFirstTickRef: React.MutableRefObject<boolean>,
) {
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const tickIndexRef = useRef<number>(0);
  const activeRef = useRef<boolean>(active);
  const nextTargetRef = useRef<number>(0);
  const visibilityListenerRef = useRef<(() => void) | null>(null);
  activeRef.current = active;
  const baseInterval = Math.max(1000, intervalMs);

  const computeAlignedStart = useCallback(() => {
    const now = Date.now();
    return Math.floor(now / baseInterval) * baseInterval + baseInterval;
  }, [baseInterval]);

  const internalTick = useCallback(() => {
    if (!activeRef.current || !quickRange) return;
    const range = computeRelativeRange(quickRange);
    onTick(range);
  }, [quickRange, onTick]);

  const scheduleNext = useCallback(() => {
    if (!activeRef.current || !quickRange) return;
    const now = Date.now();
    while (nextTargetRef.current <= now) {
      tickIndexRef.current += 1;
      nextTargetRef.current = startTimeRef.current + tickIndexRef.current * baseInterval;
    }
    const delay = Math.max(0, nextTargetRef.current - now);
    timerRef.current = window.setTimeout(() => {
      if (skipFirstTickRef.current) {
        skipFirstTickRef.current = false;
      } else {
        internalTick();
      }
      tickIndexRef.current += 1;
      nextTargetRef.current = startTimeRef.current + tickIndexRef.current * baseInterval;
      scheduleNext();
    }, delay);
  }, [quickRange, baseInterval, internalTick]);

  const reAlign = useCallback(() => {
    startTimeRef.current = computeAlignedStart();
    tickIndexRef.current = 0;
    nextTargetRef.current = startTimeRef.current;
  }, [computeAlignedStart]);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!active || !quickRange) return;
    reAlign();
    if (immediate) {
      if (skipFirstTickRef.current) {
        skipFirstTickRef.current = false;
      } else internalTick();
    }
    scheduleNext();
    const handler = () => {
      if (document.visibilityState === 'visible') {
        if (timerRef.current) clearTimeout(timerRef.current);
        reAlign();
        internalTick();
        scheduleNext();
      }
    };
    document.addEventListener('visibilitychange', handler);
    visibilityListenerRef.current = () => document.removeEventListener('visibilitychange', handler);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      visibilityListenerRef.current?.();
    };
  }, [active, quickRange, immediate, internalTick, scheduleNext, reAlign]);
}

const tzFormat = () => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz || '本地时区';
  } catch {
    return '本地时区';
  }
};

export function useLiveTimeRangePicker(props: LiveTimeRangePickerProps) {
  const {
    defaultQuickRangeLabel,
    maxRange,
    polling,
    pollingOptions,
    defaultCollapsed = false,
    onDataRangeChange,
    quickRanges = DEFAULT_QUICK_RANGES,
    allowAbsolute = true,
    collapsedMaxWidth,
    disabled = false,
    lockedAbsoluteRange = null,
    allowedAbsoluteRange = null,
    snapshotMode = false,
  } = props;

  const pollingEnabled = polling?.enabled ?? true;
  const normalizedPollingOptions = useMemo(() => {
    const source =
      Array.isArray(pollingOptions) && pollingOptions.length
        ? pollingOptions
        : [5000, 10000, 15000, 30000, 60000];

    return Array.from(
      new Set(source.filter((value) => Number.isFinite(value) && value >= 1000)),
    ).sort((left, right) => left - right);
  }, [pollingOptions]);
  const [mode, setMode] = useState<'relative' | 'absolute' | 'none'>(
    defaultQuickRangeLabel ? 'relative' : 'none',
  );
  const [quickSearch, setQuickSearch] = useState('');
  const [currentQuickRange, setCurrentQuickRange] = useState<QuickRangeItem | null>(null);
  const [absoluteRange, setAbsoluteRange] = useState<[Dayjs, Dayjs] | null>(null);
  const initialIntervalMs = (() => {
    if (polling?.ms && polling.ms >= 1000) return polling.ms;
    return normalizedPollingOptions[0] ?? 10000;
  })();
  const [live, setLive] = useState<boolean>(true);
  const [intervalMs, setIntervalMs] = useState<number>(initialIntervalMs);
  const intervalMode: 'real-time' | 'polling' = intervalMs === 1000 ? 'real-time' : 'polling';
  const [collapsed, setCollapsed] = useState<boolean>(defaultCollapsed);
  const [lockRight, setLockRight] = useState<boolean>(false);
  const [relativeRangeDisplay, setRelativeRangeDisplay] = useState<[Dayjs, Dayjs] | null>(null);
  const [absoluteTruncated, setAbsoluteTruncated] = useState(false);
  const didInitRef = useRef(false);

  // 去重发射
  const lastEmitSigRef = useRef<string | null>(null);
  const lastEmitTsRef = useRef<number>(0);
  const safeEmit = useCallback(
    (range: [Dayjs, Dayjs] | null) => {
      const coarseSig = range ? `${range[0].unix()}-${range[1].unix()}` : 'null';
      const now = Date.now();
      if (coarseSig === lastEmitSigRef.current && now - lastEmitTsRef.current < 800) return;
      lastEmitSigRef.current = coarseSig;
      lastEmitTsRef.current = now;
      onDataRangeChange?.(range);
    },
    [onDataRangeChange],
  );

  const lockedRangeMeta = useMemo(() => {
    const rawStart = lockedAbsoluteRange?.start;
    const rawEnd = lockedAbsoluteRange?.end;
    const hasStart = rawStart !== undefined && rawStart !== null && rawStart !== '';
    const hasEnd = rawEnd !== undefined && rawEnd !== null && rawEnd !== '';
    if (!hasStart && !hasEnd)
      return { range: null as [Dayjs, Dayjs] | null, label: null as string | null };
    const start = hasStart ? dayjs(rawStart as any) : null;
    const end = hasEnd ? dayjs(rawEnd as any) : null;
    const startValid = !!start && start.isValid();
    const endValid = !!end && end.isValid();
    if (!startValid && !endValid)
      return { range: null as [Dayjs, Dayjs] | null, label: null as string | null };
    const fmt = (d: Dayjs) => d.format('YYYY-MM-DD HH:mm:ss');
    // 仅有 end：展示“截至 end”，但内部 range 用 [end, end] 以锁定控件与发射区间
    if (!startValid && endValid) {
      const e = end as Dayjs;
      return { range: [e, e] as [Dayjs, Dayjs], label: `截至 ${fmt(e)}` };
    }
    // 仅有 start：展示“start – 至今”，内部 range 用 [start, start]
    if (startValid && !endValid) {
      const s = start as Dayjs;
      return { range: [s, s] as [Dayjs, Dayjs], label: `${fmt(s)} – 至今` };
    }
    // start + end：正常区间
    const s = start as Dayjs;
    const e = end as Dayjs;
    if (e.isBefore(s))
      return { range: null as [Dayjs, Dayjs] | null, label: null as string | null };
    return { range: [s, e] as [Dayjs, Dayjs], label: null as string | null };
  }, [lockedAbsoluteRange?.start, lockedAbsoluteRange?.end]);
  const lockedRange = lockedRangeMeta.range;

  const allowedRangeMeta = useMemo(() => {
    const rawStart = allowedAbsoluteRange?.start;
    const rawEnd = allowedAbsoluteRange?.end;
    const hasStart = rawStart !== undefined && rawStart !== null && rawStart !== '';
    const hasEnd = rawEnd !== undefined && rawEnd !== null && rawEnd !== '';
    if (!hasStart && !hasEnd) {
      return {
        start: null as Dayjs | null,
        end: null as Dayjs | null,
        hasStart: false,
        hasEnd: false,
      };
    }
    const start = hasStart ? dayjs(rawStart as any) : null;
    const end = hasEnd ? dayjs(rawEnd as any) : null;
    const startValid = !!start && start.isValid();
    const endValid = !!end && end.isValid();
    const normStart = startValid ? (start as Dayjs) : null;
    const normEnd = endValid ? (end as Dayjs) : null;
    // 如果两端都存在但顺序不合法，则忽略该约束，避免把控件锁死
    if (normStart && normEnd && normEnd.isBefore(normStart)) {
      return {
        start: null as Dayjs | null,
        end: null as Dayjs | null,
        hasStart: false,
        hasEnd: false,
      };
    }
    return {
      start: normStart,
      end: normEnd,
      hasStart: Boolean(normStart),
      hasEnd: Boolean(normEnd),
    };
  }, [allowedAbsoluteRange?.start, allowedAbsoluteRange?.end]);

  const allowedMin = allowedRangeMeta.start;
  const computeAllowedMax = useCallback(() => {
    const now = dayjs();
    if (!allowedRangeMeta.end) return now;
    return allowedRangeMeta.end.isBefore(now) ? allowedRangeMeta.end : now;
  }, [allowedRangeMeta.end]);

  const snapshotOnly = Boolean(
    snapshotMode && (allowedRangeMeta.hasStart || allowedRangeMeta.hasEnd),
  );

  const clampToAllowed = useCallback(
    (range: [Dayjs, Dayjs]): [Dayjs, Dayjs] => {
      let [s, e] = range;
      const allowedMax = computeAllowedMax();
      if (allowedMin && s.isBefore(allowedMin)) s = allowedMin;
      if (allowedMax && e.isAfter(allowedMax)) e = allowedMax;
      if (e.isBefore(s)) e = s;
      return [s, e];
    },
    [allowedMin, computeAllowedMax],
  );

  const buildSnapshotInitialAbsolute = useCallback((): [Dayjs, Dayjs] | null => {
    // 有 allowedAbsoluteRange 时，优先把默认区间初始化在允许范围内（并叠加 maxRange）。
    if (!allowedRangeMeta.hasStart && !allowedRangeMeta.hasEnd) return null;
    const end = computeAllowedMax();
    if (!end || !end.isValid()) return null;
    const startBase = allowedMin?.isValid() ? allowedMin : null;
    // 默认选择：
    // - 若快照窗口 > maxRange：默认取 [快照start, 快照start + maxRange]（仍需不超过快照end）
    // - 若快照窗口 <= maxRange：默认取整个快照窗口 [快照start, 快照end]
    // - 若仅有一端：回退为 [end,end] 或 [start,start]，并交由 clamp/maxRange 做进一步收敛
    if (startBase) {
      const s = startBase;
      // 无 maxRange：直接全窗口
      if (!maxRange) return [s, end];
      const windowDiff = end.diff(s, maxRange.unit);
      if (windowDiff > maxRange.value) {
        const candidateEnd = s.add(maxRange.value, maxRange.unit);
        const e = candidateEnd.isAfter(end) ? end : candidateEnd;
        return [s, e];
      }
      return [s, end];
    }
    // 没有 start：只能基于 end 回退
    return [end, end];
  }, [allowedRangeMeta.hasStart, allowedRangeMeta.hasEnd, allowedMin, computeAllowedMax, maxRange]);

  // 快照模式：允许范围（快照窗）可能异步到达；到达/变化时强制切换到“绝对快照默认区间”，避免残留快捷/LIVE 状态
  const snapshotInitSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (!snapshotMode) return;
    if (!allowedRangeMeta.hasStart && !allowedRangeMeta.hasEnd) return;
    const initAllowed = buildSnapshotInitialAbsolute();
    if (!initAllowed) return;
    const enforced = clampToAllowed(enforceMaxRange(initAllowed, maxRange));
    const sig = `${enforced[0].valueOf()}-${enforced[1].valueOf()}-${maxRange?.value ?? ''}-${maxRange?.unit ?? ''}`;
    if (snapshotInitSigRef.current === sig) return;
    snapshotInitSigRef.current = sig;

    didInitRef.current = true;
    setAbsoluteRange(enforced);
    setMode('absolute');
    setCurrentQuickRange(null);
    setRelativeRangeDisplay(null);
    setLive(false);
    setLockRight(false);
    safeEmit(enforced);
  }, [
    snapshotMode,
    allowedRangeMeta.hasStart,
    allowedRangeMeta.hasEnd,
    buildSnapshotInitialAbsolute,
    clampToAllowed,
    maxRange,
    safeEmit,
  ]);

  const applyDefaultQuickRange = useCallback(() => {
    didInitRef.current = true;
    if (snapshotOnly) {
      // 快照模式：不进入快捷模式，直接等待快照初始化绝对范围
      setMode('none');
      setCurrentQuickRange(null);
      setRelativeRangeDisplay(null);
      setAbsoluteRange(null);
      safeEmit(null);
      return;
    }
    if (defaultQuickRangeLabel) {
      const item = quickRanges.find((q) => q.label === defaultQuickRangeLabel);
      if (item) {
        setCurrentQuickRange(item);
        setMode('relative');
        setLive(item.live ?? true);
        const baseEnd = allowedRangeMeta.end ?? dayjs();
        const computed = computeRelativeRange(item, baseEnd);
        const clamped = clampToAllowed(enforceMaxRange(computed, maxRange));
        setRelativeRangeDisplay(clamped);
        safeEmit(clamped);
        return;
      }
    }
    setMode('none');
    setCurrentQuickRange(null);
    setRelativeRangeDisplay(null);
    setAbsoluteRange(null);
    safeEmit(null);
  }, [
    defaultQuickRangeLabel,
    polling,
    quickRanges,
    safeEmit,
    pollingEnabled,
    allowedRangeMeta.end,
    clampToAllowed,
    maxRange,
    snapshotOnly,
  ]);

  // 初始化
  useEffect(() => {
    if (didInitRef.current) return;
    if (lockedRange) {
      didInitRef.current = true;
      setAbsoluteRange(lockedRange);
      setMode('absolute');
      setCurrentQuickRange(null);
      setLive(false);
      setLockRight(true);
      setRelativeRangeDisplay(null);
      safeEmit(lockedRange);
      return;
    }
    const initAllowed = buildSnapshotInitialAbsolute();
    if (initAllowed) {
      didInitRef.current = true;
      const enforced = clampToAllowed(enforceMaxRange(initAllowed, maxRange));
      setAbsoluteRange(enforced);
      setMode('absolute');
      setCurrentQuickRange(null);
      setLive(false);
      setLockRight(false);
      setRelativeRangeDisplay(null);
      safeEmit(enforced);
      return;
    }
    applyDefaultQuickRange();
  }, [
    applyDefaultQuickRange,
    lockedRange,
    safeEmit,
    buildSnapshotInitialAbsolute,
    clampToAllowed,
    maxRange,
  ]);

  const prevLockedSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (!lockedRange) {
      if (prevLockedSigRef.current) {
        prevLockedSigRef.current = null;
        setAbsoluteRange(null);
        setLockRight(false);
        setMode('none');
        setCurrentQuickRange(null);
        setRelativeRangeDisplay(null);
        didInitRef.current = false;
        applyDefaultQuickRange();
      }
      return;
    }
    const sig = `${lockedRange[0].valueOf()}-${lockedRange[1].valueOf()}`;
    if (prevLockedSigRef.current === sig) return;
    prevLockedSigRef.current = sig;
    didInitRef.current = true;
    setAbsoluteRange(lockedRange);
    setMode('absolute');
    setCurrentQuickRange(null);
    setLive(false);
    setLockRight(true);
    setRelativeRangeDisplay(null);
    safeEmit(lockedRange);
  }, [lockedRange, applyDefaultQuickRange, safeEmit]);

  const effectiveInterval = intervalMode === 'real-time' ? 1000 : intervalMs;
  const effectiveLive = live && pollingEnabled;
  const handleLiveTick = useCallback(
    (range: [Dayjs, Dayjs]) => {
      if (mode === 'relative' && live && currentQuickRange) {
        const clamped = clampToAllowed(enforceMaxRange(range, maxRange));
        setRelativeRangeDisplay(clamped);
        safeEmit(clamped);
      }
    },
    [mode, live, currentQuickRange, safeEmit, clampToAllowed, maxRange],
  );
  const skipFirstTickRef = useRef<boolean>(true);
  useLiveRelative(
    effectiveLive && mode === 'relative',
    currentQuickRange,
    effectiveInterval,
    handleLiveTick,
    intervalMode === 'real-time',
    skipFirstTickRef,
  );

  const handleSelectQuick = useCallback(
    (item: QuickRangeItem) => {
      setCurrentQuickRange(item);
      setMode('relative');
      if (item.live !== undefined) setLive(item.live ?? true);
      const baseEnd = allowedRangeMeta.end ?? dayjs();
      const computed = computeRelativeRange(item, baseEnd);
      const clamped = clampToAllowed(enforceMaxRange(computed, maxRange));
      setRelativeRangeDisplay(clamped);
      safeEmit(clamped);
    },
    [safeEmit, allowedRangeMeta.end, clampToAllowed, maxRange],
  );

  const handleAbsoluteCalendarChange = (dates: any) => {
    if (!dates || !dates[0] || !dates[1]) return;
    const raw: [Dayjs, Dayjs] = [dates[0], dates[1]];
    const clampedFirst = clampToAllowed(raw);
    const beforeMs = clampedFirst[1].valueOf() - clampedFirst[0].valueOf();
    const enforced = enforceMaxRange(clampedFirst, maxRange);
    const clamped = clampToAllowed(enforced);
    const afterMs = clamped[1].valueOf() - clamped[0].valueOf();
    setAbsoluteTruncated(!!maxRange && afterMs < beforeMs);
    setAbsoluteRange(clamped);
    if (mode === 'none') {
      setMode('absolute');
      setLive(false);
    }
    // 快照模式：不展示“应用”按钮，因此绝对范围选择完成后自动应用并发射
    if (snapshotMode) {
      setMode('absolute');
      setCurrentQuickRange(null);
      setLive(false);
      setLockRight(false);
      setRelativeRangeDisplay(null);
      safeEmit(clamped);
    }
  };

  const applyAbsoluteRange = () => {
    if (!absoluteRange) {
      message.warning('请选择时间范围');
      return;
    }
    setMode('absolute');
    setCurrentQuickRange(null);
    setLive(false);
    setLockRight(true);
    setRelativeRangeDisplay(null);
    safeEmit(absoluteRange);
  };

  const handleApply = () => {
    if (mode === 'absolute') applyAbsoluteRange();
  };

  const clearAll = () => {
    setAbsoluteRange(null);
    setCurrentQuickRange(null);
    setLockRight(false);
    setRelativeRangeDisplay(null);
    setMode('none');
    safeEmit(null);
    if (maxRange) message.info('已清除时间范围，当前未选择模式');
  };

  const toggleLive = () => {
    if (mode !== 'relative') return;
    setLive((prev) => {
      const next = !prev;
      if (currentQuickRange) {
        const baseEnd = allowedRangeMeta.end ?? dayjs();
        const computed = computeRelativeRange(currentQuickRange, baseEnd);
        const clamped = clampToAllowed(enforceMaxRange(computed, maxRange));
        if (next) setRelativeRangeDisplay(clamped);
        if (next) safeEmit(clamped);
      }
      return next;
    });
  };

  const manualRefresh = () => {
    if (mode === 'relative' && currentQuickRange) {
      const baseEnd = allowedRangeMeta.end ?? dayjs();
      const computed = computeRelativeRange(currentQuickRange, baseEnd);
      const clamped = clampToAllowed(enforceMaxRange(computed, maxRange));
      setRelativeRangeDisplay(clamped);
      safeEmit(clamped);
    } else if (mode === 'absolute' && absoluteRange) safeEmit(absoluteRange);
  };

  const handleIntervalChange = (v: number | string) => {
    if (typeof v === 'number') {
      if (!normalizedPollingOptions.includes(v)) return;
      setIntervalMs(v);
      if (mode === 'relative' && currentQuickRange) {
        const baseEnd = allowedRangeMeta.end ?? dayjs();
        const computed = computeRelativeRange(currentQuickRange, baseEnd);
        const clamped = clampToAllowed(enforceMaxRange(computed, maxRange));
        setRelativeRangeDisplay(clamped);
        safeEmit(clamped);
      }
    }
  };

  const toggleCollapsed = () => setCollapsed((prev) => !prev);

  useEffect(() => {
    if (disabled) setCollapsed(true);
  }, [disabled]);

  const disabledDate = (current: Dayjs, info?: { from?: Dayjs }) => {
    if (!current) return false;
    const allowedMax = computeAllowedMax();
    if (allowedMin && current.isBefore(allowedMin, 'day')) return true;
    if (maxRange && info?.from) {
      const earliestAllowed = info.from.add(-maxRange.value, maxRange.unit).startOf('day');
      const latestAllowed = info.from.add(maxRange.value, maxRange.unit).endOf('day');

      if (current.isBefore(earliestAllowed, 'day')) return true;
      if (current.isAfter(latestAllowed, 'day')) return true;
    }
    return current.isAfter(allowedMax, 'day');
  };
  const internalDisabledTime = (current: Dayjs) => {
    if (!current) return {};
    const allowedMax = computeAllowedMax();
    const sameDayAsMax = allowedMax && current.isSame(allowedMax, 'day');
    const sameDayAsMin = allowedMin && current.isSame(allowedMin, 'day');
    if (!sameDayAsMax && !sameDayAsMin) return {};

    const maxRef = allowedMax;
    const minRef = allowedMin;

    const disabledHours = () => {
      const hours = Array.from({ length: 24 }, (_, h) => h);
      return hours.filter((h) => {
        if (sameDayAsMin && minRef && h < minRef.hour()) return true;
        if (sameDayAsMax && maxRef && h > maxRef.hour()) return true;
        return false;
      });
    };
    const disabledMinutes = (selectedHour?: number) => {
      if (selectedHour === undefined) return [];
      const mins = Array.from({ length: 60 }, (_, i) => i);
      return mins.filter((m) => {
        if (sameDayAsMin && minRef) {
          if (selectedHour < minRef.hour()) return true;
          if (selectedHour === minRef.hour() && m < minRef.minute()) return true;
        }
        if (sameDayAsMax && maxRef) {
          if (selectedHour > maxRef.hour()) return true;
          if (selectedHour === maxRef.hour() && m > maxRef.minute()) return true;
        }
        return false;
      });
    };
    const disabledSeconds = (selectedHour?: number, selectedMinute?: number) => {
      if (selectedHour === undefined || selectedMinute === undefined) return [];
      const secs = Array.from({ length: 60 }, (_, i) => i);
      return secs.filter((s) => {
        if (sameDayAsMin && minRef) {
          if (selectedHour < minRef.hour()) return true;
          if (selectedHour === minRef.hour() && selectedMinute < minRef.minute()) return true;
          if (
            selectedHour === minRef.hour() &&
            selectedMinute === minRef.minute() &&
            s < minRef.second()
          )
            return true;
        }
        if (sameDayAsMax && maxRef) {
          if (selectedHour > maxRef.hour()) return true;
          if (selectedHour === maxRef.hour() && selectedMinute > maxRef.minute()) return true;
          if (
            selectedHour === maxRef.hour() &&
            selectedMinute === maxRef.minute() &&
            s > maxRef.second()
          )
            return true;
        }
        return false;
      });
    };
    return { disabledHours, disabledMinutes, disabledSeconds };
  };

  const timezone = tzFormat();

  const rangePickerValue: [Dayjs, Dayjs] | undefined = (() => {
    if (mode === 'relative') {
      if (currentQuickRange && relativeRangeDisplay) return relativeRangeDisplay;
      return undefined;
    }
    return absoluteRange || undefined;
  })();

  const maxRangeMs = useMemo(() => {
    if (!maxRange) return null;
    const unitMap: Record<string, number> = {
      minute: 60000,
      hour: 3600000,
      day: 86400000,
      week: 604800000,
    };
    return maxRange.value * unitMap[maxRange.unit];
  }, [maxRange]);
  const isQuickOverLimit = (item: QuickRangeItem) => {
    if (!maxRangeMs) return false;
    const baseEnd = allowedRangeMeta.end ?? dayjs();
    const [s, e] = computeRelativeRange(item, baseEnd);
    return e.valueOf() - s.valueOf() > maxRangeMs;
  };
  const filteredQuickRanges = useMemo(() => {
    const visibleQuickRanges = quickRanges.filter((item) => !isQuickOverLimit(item));
    if (!quickSearch.trim()) return visibleQuickRanges;
    return visibleQuickRanges.filter((r) =>
      r.label.toLowerCase().includes(quickSearch.toLowerCase()),
    );
  }, [isQuickOverLimit, quickRanges, quickSearch]);
  const maxRangeLabel = useMemo(() => {
    if (!maxRange) return '';
    const unitZh: Record<string, string> = { minute: '分钟', hour: '小时', day: '天', week: '周' };
    return `不超过 ${maxRange.value}${unitZh[maxRange.unit]}`;
  }, [maxRange]);

  const buildCopyText = (): string | null => {
    let r: [Dayjs, Dayjs] | null = null;
    if (mode === 'relative' && currentQuickRange && relativeRangeDisplay) r = relativeRangeDisplay;
    else if (absoluteRange) r = absoluteRange;
    if (!r) return null;
    return `时间范围：${r[0].format('YYYY-MM-DD HH:mm:ss')} ~ ${r[1].format('YYYY-MM-DD HH:mm:ss')}`;
  };
  const handleCopyRange = () => {
    const text = buildCopyText();
    if (!text) {
      message.warning('暂无可复制的时间范围');
      return;
    }
    navigator.clipboard
      ?.writeText(text)
      .then(() => message.success('时间范围已复制'))
      .catch(() => {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          message.success('时间范围已复制');
        } catch {
          message.error('复制失败');
        }
      });
  };

  return {
    mode,
    setMode,
    quickSearch,
    setQuickSearch,
    currentQuickRange,
    setCurrentQuickRange,
    absoluteRange,
    relativeRangeDisplay,
    live,
    effectiveLive,
    setLive,
    intervalMs,
    intervalMode,
    collapsed,
    lockRight,
    absoluteTruncated,
    filteredQuickRanges,
    timezone,
    rangePickerValue,
    maxRangeLabel,
    isQuickOverLimit,
    handleSelectQuick,
    handleAbsoluteCalendarChange,
    handleApply,
    manualRefresh,
    clearAll,
    toggleLive,
    handleCopyRange,
    handleIntervalChange,
    toggleCollapsed,
    setLockRight,
    intervalControls: { setIntervalMs },
    disabledDate,
    internalDisabledTime,
    propsPass: {
      collapsedMaxWidth: collapsedMaxWidth ?? 420,
      pollingOptions: normalizedPollingOptions,
      allowAbsolute,
      showFooterTimezone: true,
      disabled,
      lockedRange,
      lockedRangeLabel: lockedRangeMeta.label,
      snapshotOnly,
      allowedMin,
      allowedMax: computeAllowedMax(),
    },
  };
}

export default useLiveTimeRangePicker;
