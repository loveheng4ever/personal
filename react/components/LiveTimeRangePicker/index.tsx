// LiveTimeRangePicker: 支持“最近 N 分钟”实时滚动窗口 + 绝对时间选择 + 快捷搜索列表
import {
  CopyOutlined,
  DownOutlined,
  InfoCircleOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  UpOutlined,
} from '@ant-design/icons';
import { Button, DatePicker, Input, Radio, Select, Space, Tag, Tooltip } from 'antd';
import classNames from 'classnames';
import dayjs from 'dayjs';
import React from 'react';
import { createPortal } from 'react-dom';
import { formatDateTime } from '@/utils/transformDate';
import type { LiveTimeRangePickerProps } from './hooks/useLiveTimeRangePicker';
import { DEFAULT_QUICK_RANGES, useLiveTimeRangePicker } from './hooks/useLiveTimeRangePicker';

const { RangePicker } = DatePicker;
const formatPickerDateTime = (value: dayjs.Dayjs) =>
  formatDateTime(value, 'YYYY-MM-DD HH:mm:ss', '--', { source: 'local' });

const LiveTimeRangePicker: React.FC<LiveTimeRangePickerProps> = (props) => {
  const { className, style, quickRanges = DEFAULT_QUICK_RANGES, quickListMaxHeight = 300 } = props;
  const hook = useLiveTimeRangePicker({ ...props, quickRanges });
  const isSnapshotProp = Boolean(props.snapshotMode);
  const {
    mode,
    setMode,
    quickSearch,
    setQuickSearch,
    currentQuickRange,
    absoluteRange,
    relativeRangeDisplay,
    live,
    effectiveLive,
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
    disabledDate,
    internalDisabledTime,
    propsPass,
  } = hook;

  const {
    collapsedMaxWidth,
    pollingOptions,
    allowAbsolute,
    showFooterTimezone,
    disabled: pickerDisabled,
    lockedRange,
    lockedRangeLabel,
    snapshotOnly,
    allowedMin,
    allowedMax,
  } = propsPass;
  const showPollingOptionControls = pollingOptions.length > 1;
  const singlePollingLabel = `轮询${Math.round((pollingOptions[0] ?? intervalMs) / 1000)}s`;
  const isLockedRange = Boolean(lockedRange);
  const isSnapshotMode = Boolean(snapshotOnly);
  const interactionsDisabled = Boolean(pickerDisabled || isLockedRange);

  const wrapperRef = React.useRef<HTMLDivElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const [panelStyle, setPanelStyle] = React.useState<React.CSSProperties>({
    top: 0,
    left: 0,
    width: 780,
    maxHeight: 'calc(100vh - 24px)',
  });

  const syncExpandedPanelPosition = React.useCallback(() => {
    if (!wrapperRef.current || collapsed || typeof window === 'undefined') {
      return;
    }

    const rect = wrapperRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const horizontalMargin = 12;
    const verticalGap = 8;
    const panelWidth = Math.min(780, Math.max(320, viewportWidth - horizontalMargin * 2));
    const maxLeft = Math.max(horizontalMargin, viewportWidth - panelWidth - horizontalMargin);
    const nextLeft = Math.min(Math.max(rect.left, horizontalMargin), maxLeft);
    const nextTop = Math.min(rect.bottom + verticalGap, viewportHeight - horizontalMargin);
    const nextMaxHeight = Math.max(240, viewportHeight - nextTop - horizontalMargin);

    setPanelStyle({
      top: nextTop,
      left: nextLeft,
      width: panelWidth,
      maxHeight: `${nextMaxHeight}px`,
    });
  }, [collapsed]);

  React.useLayoutEffect(() => {
    if (collapsed) {
      return;
    }

    syncExpandedPanelPosition();
    const rafId = window.requestAnimationFrame(syncExpandedPanelPosition);
    window.addEventListener('resize', syncExpandedPanelPosition);
    window.addEventListener('scroll', syncExpandedPanelPosition, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncExpandedPanelPosition);
      window.removeEventListener('scroll', syncExpandedPanelPosition, true);
    };
  }, [collapsed, syncExpandedPanelPosition]);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (!wrapperRef.current) return;
      // 若点击在日期/选择器弹出层内，忽略收起逻辑 (Antd Portal 渲染导致不在 wrapperRef 内)
      const targetNode = e.target as Node;
      if (!collapsed) {
        const dropdownSelectors = ['.ant-picker-dropdown', '.ant-select-dropdown'];
        const inPortal = dropdownSelectors.some((sel) =>
          Array.from(document.querySelectorAll(sel)).some((el) => el.contains(targetNode)),
        );
        if (inPortal) return; // 点击在浮层内部，不收起
        if (panelRef.current?.contains(targetNode)) return;
        if (!wrapperRef.current.contains(targetNode)) toggleCollapsed();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [collapsed, toggleCollapsed]);
  // 折叠触发条(原 collapsed 分支重构) 仅在 collapsedCompact 为 true 时显示紧凑模式, 否则使用非紧凑版本
  const collapsedBar = (() => {
    // 已不再需要缩写标签 shortLabel，直接使用 currentQuickRange.label 或模式标识

    // 收起显示包含日期，防止只看到时间不知是哪天；绝对范围显示全区间（起-止）缩写
    const timeSnippet = (() => {
      // 统一日期区间文案：绝对与相对均用 起 → 止，不再带其他描述
      if (!isSnapshotMode && mode === 'relative' && relativeRangeDisplay) {
        const [start, end] = relativeRangeDisplay;
        return `${formatPickerDateTime(start)} → ${formatPickerDateTime(end)}`;
      }
      if (absoluteRange) {
        // 快照锁定且只提供单端（如仅 end）：优先显示“截至 … / 至今 …”等更符合快照语义的文案
        if (isLockedRange && lockedRangeLabel) return lockedRangeLabel;
        const [s, e] = absoluteRange;
        return `${formatPickerDateTime(s)} → ${formatPickerDateTime(e)}`;
      }
      return '';
    })();

    // 专业化：使用 Antd Tag/Space ，信息分块：模式、范围、状态、操作
    const rangeForTooltip = (() => {
      if (mode === 'relative' && relativeRangeDisplay) return relativeRangeDisplay;
      if (absoluteRange) return absoluteRange;
      return null;
    })();
    const tooltipText = (() => {
      if (isLockedRange && lockedRangeLabel) return lockedRangeLabel;
      return rangeForTooltip
        ? `${formatPickerDateTime(rangeForTooltip[0])} → ${formatPickerDateTime(rangeForTooltip[1])}`
        : '未选择时间范围';
    })();
    return (
      <Tooltip
        title={tooltipText}
        mouseEnterDelay={0.2}
        classNames={{ root: 'ltrp-collapsed-tooltip' }}
        styles={{ root: { maxWidth: 'none', whiteSpace: 'nowrap' } }}
      >
        <div
          className={classNames(
            'group flex select-none items-stretch rounded border border-neutral-200 bg-white shadow-sm transition-shadow hover:shadow-md',
            collapsed ? '' : 'ring-primary/40 ring-1',
            interactionsDisabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          )}
          aria-disabled={interactionsDisabled}
          style={{ maxWidth: collapsedMaxWidth }}
          onClick={(e) => {
            if (interactionsDisabled) return;
            if ((e.target as HTMLElement).closest('[data-no-collapse]')) return;
            toggleCollapsed();
          }}
        >
          {/* 左侧内容区 */}
          <div className="flex min-w-0 flex-1 items-center gap-8 px-2 py-1">
            <Space size={6} align="center" style={{ minWidth: 0 }}>
              {/* 模式标签 */}
              {isSnapshotMode ? (
                <Tag color="magenta" style={{ margin: 0 }}>
                  快照模式
                </Tag>
              ) : mode === 'absolute' && absoluteRange ? (
                <Tag color="purple" style={{ margin: 0 }}>
                  绝对时间
                </Tag>
              ) : (
                <Tag
                  color={mode === 'relative' ? 'blue' : mode === 'none' ? 'default' : 'purple'}
                  style={{ margin: 0 }}
                >
                  {mode === 'relative' ? '快捷' : mode === 'absolute' ? '绝对' : '未选'}
                </Tag>
              )}
              {isLockedRange && (
                <Tag color="magenta" style={{ margin: 0 }}>
                  快照区间
                </Tag>
              )}
              {/* 快捷模式顺序: 快捷(tag) LIVE(tag) 轮询(tag) 快捷文本; 绝对模式: 区间 */}
              {mode === 'absolute' && timeSnippet && (
                <span
                  className="max-w-[300px] truncate font-mono text-[11px] text-[rgba(0,0,0,0.88)]"
                  title={timeSnippet}
                >
                  {timeSnippet}
                </span>
              )}
              {!isSnapshotMode && mode === 'relative' && currentQuickRange && (
                <Tag color={effectiveLive ? 'green' : 'orange'} style={{ margin: 0 }}>
                  {effectiveLive ? 'LIVE' : '暂停'}
                </Tag>
              )}
              {!isSnapshotMode && mode === 'relative' && currentQuickRange && (
                <Tag color="geekblue" style={{ margin: 0 }}>
                  {showPollingOptionControls
                    ? intervalMode === 'real-time'
                      ? '轮询1s'
                      : `轮询${Math.round(intervalMs / 1000)}s`
                    : singlePollingLabel}
                </Tag>
              )}
              {!isSnapshotMode && mode === 'relative' && currentQuickRange && (
                <span
                  className="max-w-[160px] truncate font-medium text-[rgba(0,0,0,0.88)]"
                  title={currentQuickRange.label}
                >
                  {currentQuickRange.label}
                </span>
              )}
            </Space>
          </div>
          {/* 右侧操作区 */}
          {/* 快照锁定时：快捷查询不可用，隐藏日期后的按钮区，避免展示一排不可点击按钮 */}
          {!isLockedRange && !isSnapshotMode && (
            <div className="flex items-center gap-0 pr-1" data-no-collapse>
              {mode === 'relative' && currentQuickRange && (
                <Tooltip
                  title={effectiveLive ? '暂停滚动' : live ? '等待恢复轮询' : '继续滚动'}
                  classNames={{ root: undefined }}
                >
                  <Button
                    size="small"
                    type="text"
                    icon={effectiveLive ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (interactionsDisabled) return;
                      toggleLive();
                    }}
                    disabled={interactionsDisabled}
                  />
                </Tooltip>
              )}
              <Tooltip title="复制时间范围" classNames={{ root: undefined }}>
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (interactionsDisabled) return;
                    handleCopyRange();
                  }}
                  disabled={interactionsDisabled}
                />
              </Tooltip>
              <Tooltip title="刷新当前范围" classNames={{ root: undefined }}>
                <Button
                  size="small"
                  type="text"
                  icon={<ReloadOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (interactionsDisabled) return;
                    manualRefresh();
                  }}
                  disabled={interactionsDisabled}
                />
              </Tooltip>
              <Tooltip title={collapsed ? '展开' : '收起'} classNames={{ root: undefined }}>
                <Button
                  size="small"
                  type="text"
                  icon={collapsed ? <DownOutlined /> : <UpOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (interactionsDisabled) return;
                    toggleCollapsed();
                  }}
                  disabled={interactionsDisabled}
                />
              </Tooltip>
            </div>
          )}
        </div>
      </Tooltip>
    );
  })();

  // 展开面板(悬浮) 原本的主 return 内容移入此 overlay; 仅在 !collapsed 时渲染
  const expandedPanelNode = (
    <div
      ref={panelRef}
      className="rounded-lg border border-gray-200 bg-white/95 shadow-[0_4px_24px_-4px_rgba(0,0,0,0.12),0_2px_8px_-2px_rgba(0,0,0,0.06)] ring-1 ring-black/5 backdrop-blur-sm"
      style={{
        position: 'fixed',
        zIndex: 1080,
        overflow: 'auto',
        ...panelStyle,
      }}
    >
      {interactionsDisabled && (
        <div className="pointer-events-auto absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-white/80 px-6 text-center text-xs font-medium text-gray-600">
          {isLockedRange ? '快照模式下仅可查看此时间范围' : '当前时间选择器已禁用'}
        </div>
      )}
      <div className={classNames(interactionsDisabled ? 'pointer-events-none opacity-60' : '')}>
        {/* 顶部一行: 标题 + 模式切换 + 图标按钮 + 清除/应用 */}
        <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 px-4 py-2.5">
          <div className="flex min-w-[220px] items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-wide">
                {isSnapshotMode ? '快照时间范围' : '时间范围'}
              </span>
              {props.maxRange && (
                <span className="inline-flex items-center rounded border border-orange-200 bg-orange-50 px-1.5 py-[2px] text-[10px] leading-none text-orange-600">
                  最大 {maxRangeLabel}
                </span>
              )}
            </div>
            {/* 模式切换 (Radio.Group 替换原自定义按钮) */}
            {!isSnapshotMode && (
              <div className="flex items-center gap-1 rounded border border-gray-200 bg-gray-50 px-2 py-1 shadow-inner">
                <span className="text-[11px] text-gray-500">模式</span>
                <Radio.Group
                  size="small"
                  className="flex items-center"
                  optionType="button"
                  buttonStyle="solid"
                  disabled={interactionsDisabled}
                  value={mode === 'relative' || mode === 'absolute' ? mode : null}
                  onChange={(e) => {
                    const v = e.target.value as 'relative' | 'absolute';
                    if (v === 'relative' && mode !== 'relative') {
                      setMode('relative');
                      setLockRight(false); // 切换到快捷模式时解除右侧锁定
                    }
                    if (v === 'absolute' && mode !== 'absolute') {
                      setMode('absolute');
                    }
                  }}
                >
                  <Radio.Button value="relative">快捷</Radio.Button>
                  <Radio.Button value="absolute">绝对</Radio.Button>
                </Radio.Group>
              </div>
            )}
          </div>
          {/* 图标操作区：快照锁定时隐藏，避免展示不可用操作 */}
          {!isLockedRange && !isSnapshotMode && (
            <div className="ml-auto flex items-center gap-1">
              {mode === 'relative' && currentQuickRange && (
                <Tooltip
                  title={
                    effectiveLive
                      ? `刷新当前窗口(间隔${intervalMode === 'real-time' ? '1' : Math.round(intervalMs / 1000)}s)`
                      : '刷新当前窗口'
                  }
                >
                  <Button
                    size="small"
                    type="text"
                    onClick={manualRefresh}
                    icon={<ReloadOutlined />}
                    disabled={interactionsDisabled}
                  />
                </Tooltip>
              )}
              <Tooltip title="复制当前时间范围">
                <Button
                  size="small"
                  type="text"
                  onClick={handleCopyRange}
                  icon={<CopyOutlined />}
                  disabled={interactionsDisabled}
                />
              </Tooltip>
              <Tooltip title={collapsed ? '展开' : '收起'}>
                <Button
                  size="small"
                  type="text"
                  onClick={toggleCollapsed}
                  icon={<UpOutlined />}
                  disabled={interactionsDisabled}
                />
              </Tooltip>
              <Tooltip
                placement="bottom"
                title={
                  <div className="max-w-[300px] space-y-1 text-[11px] leading-relaxed">
                    <div>
                      <b>使用指南</b>
                    </div>
                    <div>
                      <b>快捷滚动</b>：结束=当前时间，开始随时间前移。
                    </div>
                    <div>
                      <b>绝对固定</b>：手动选择起止后点击应用。
                    </div>
                    <div>
                      <b>刷新</b>：立即触发一次当前窗口查询。
                    </div>
                    {props.maxRange && (
                      <div>
                        <b>最大范围</b>：{maxRangeLabel}，超出将被自动截断。
                      </div>
                    )}
                  </div>
                }
              >
                <Button size="small" type="text" icon={<InfoCircleOutlined />} />
              </Tooltip>
              {/* 清除 & 应用 */}
              {!isSnapshotProp && (
                <Tooltip title="清除当前选择">
                  <Button size="small" onClick={clearAll} disabled={interactionsDisabled}>
                    清除
                  </Button>
                </Tooltip>
              )}
              <Tooltip
                title={
                  mode === 'absolute'
                    ? '应用绝对范围'
                    : mode === 'none'
                      ? '请选择快捷或绝对模式'
                      : '当前已为快捷模式'
                }
              >
                <Button
                  type="primary"
                  size="small"
                  onClick={() => {
                    handleApply();
                    // 应用后自动收起
                    if (!collapsed) toggleCollapsed();
                  }}
                  disabled={
                    interactionsDisabled ||
                    (mode === 'relative' && !!currentQuickRange) ||
                    (mode === 'absolute' && !absoluteRange) ||
                    mode === 'none'
                  }
                >
                  应用
                </Button>
              </Tooltip>
            </div>
          )}
        </div>
        {/* 下方内容区域: 左右 2 栏 */}
        <div className="flex flex-col gap-0 md:flex-row">
          {/* 左: 绝对时间 + 状态说明 */}
          <div className="flex flex-col gap-3 border-b border-gray-200 bg-white p-4 md:w-1/2 md:border-b-0 md:border-r">
            <div className="text-[11px] text-gray-500">
              {isSnapshotMode
                ? '快照模式：仅可在快照时间窗内选择查询范围'
                : mode === 'relative' && currentQuickRange
                  ? '快捷滚动模式：结束时间自动向前推进'
                  : mode === 'absolute' && absoluteRange
                    ? '绝对固定模式：范围不会自动更新'
                    : mode === 'none'
                      ? '未选择模式：请选择快捷或绝对'
                      : mode === 'relative' && !currentQuickRange
                        ? '请选择一个快捷范围'
                        : mode === 'absolute' && !absoluteRange
                          ? '请选择并应用一个绝对范围'
                          : ''}
            </div>
            {mode === 'relative' && currentQuickRange && relativeRangeDisplay && (
              <div className="rounded border border-gray-200 bg-gray-50 px-2 py-1 font-mono text-[11px] text-gray-600">
                当前窗口: {formatPickerDateTime(relativeRangeDisplay[0])} →{' '}
                {formatPickerDateTime(relativeRangeDisplay[1])}
              </div>
            )}
            {mode === 'none' && (
              <div className="rounded border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] text-orange-600">
                尚未选择时间模式与范围：可选择“快捷”或“绝对”
                {!props.maxRange && '；查询全部可直接应用。'}
              </div>
            )}
            <div className="relative">
              <RangePicker
                value={rangePickerValue}
                showTime={{ format: 'HH:mm:ss' }}
                format="YYYY-MM-DD HH:mm:ss"
                onCalendarChange={handleAbsoluteCalendarChange}
                disabledDate={disabledDate as any}
                disabledTime={internalDisabledTime as any}
                disabled={interactionsDisabled || mode === 'relative'}
                allowEmpty={[true, true]}
                allowClear={!isSnapshotProp}
                defaultPickerValue={
                  rangePickerValue ??
                  (allowedMin && allowedMax
                    ? ([allowedMin, allowedMax] as any)
                    : allowedMin
                      ? ([allowedMin, allowedMin] as any)
                      : allowedMax
                        ? ([allowedMax, allowedMax] as any)
                        : undefined)
                }
                style={{ width: '100%' }}
                getPopupContainer={() => panelRef.current ?? document.body}
                className={classNames(
                  mode === 'relative' || interactionsDisabled
                    ? 'cursor-not-allowed bg-gray-50'
                    : 'bg-white',
                )}
              />
              {mode === 'relative' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded bg-white/65 backdrop-blur-[1px]">
                  <span className="text-[11px] text-gray-500">
                    快捷模式下日期不可编辑，切换到“绝对”以自定义
                  </span>
                </div>
              )}
              {absoluteTruncated && mode === 'absolute' && (
                <div className="absolute -bottom-5 left-0 text-[10px] text-orange-600">
                  已截断至最大允许范围
                </div>
              )}
            </div>
            {/* 间隔/滚动控制 */}
            <div className="flex flex-wrap items-center gap-2">
              {!isSnapshotMode &&
                mode === 'relative' &&
                currentQuickRange &&
                showPollingOptionControls && (
                  <Select
                    size="small"
                    value={intervalMs}
                    onChange={(v) => handleIntervalChange(v)}
                    style={{ width: 140 }}
                    disabled={!effectiveLive || interactionsDisabled}
                    getPopupContainer={() => panelRef.current ?? document.body}
                    options={pollingOptions.map((value) => ({
                      label: `${Math.round(value / 1000)}秒`,
                      value,
                    }))}
                  />
                )}
              {!isSnapshotMode &&
                mode === 'relative' &&
                currentQuickRange &&
                !showPollingOptionControls && (
                  <Tag color="geekblue" style={{ margin: 0 }}>
                    {singlePollingLabel}
                  </Tag>
                )}
              {!isSnapshotMode && mode === 'relative' && currentQuickRange && (
                <Tooltip
                  title={effectiveLive ? '暂停实时滚动' : live ? '等待恢复轮询' : '恢复实时滚动'}
                >
                  <Button
                    size="small"
                    type="text"
                    onClick={toggleLive}
                    icon={effectiveLive ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                    disabled={interactionsDisabled}
                  />
                </Tooltip>
              )}
              {lockRight && (
                <Button
                  size="small"
                  type="dashed"
                  onClick={() => {
                    setLockRight(false);
                    setMode('relative');
                  }}
                  disabled={interactionsDisabled}
                >
                  使用快捷范围
                </Button>
              )}
            </div>
            {showFooterTimezone && (
              <div className="flex items-center justify-between border-t border-dashed border-gray-200 pt-1 text-[11px] text-gray-500">
                <span>浏览器: {timezone}</span>
                <span>UTC{dayjs().format('Z')}</span>
              </div>
            )}
          </div>
          {/* 右: 快捷范围列表 */}
          {!isSnapshotMode && (
            <div
              className={classNames(
                'relative flex flex-col gap-3 bg-gray-50/90 p-4 md:w-1/2',
                lockRight ? 'opacity-60' : '',
              )}
            >
              <Input
                placeholder="搜索快捷范围"
                size="small"
                allowClear
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                className="border-gray-300 bg-white focus:border-blue-500 focus:shadow-none"
                disabled={interactionsDisabled || lockRight || mode === 'absolute'}
              />
              <div
                className="overflow-auto"
                style={{ maxHeight: quickListMaxHeight, overscrollBehavior: 'contain' }}
              >
                <ul className="space-y-1">
                  {filteredQuickRanges.map((item) => {
                    const active = currentQuickRange?.label === item.label && mode === 'relative';
                    const over = isQuickOverLimit(item);
                    return (
                      <li key={item.label}>
                        <Tooltip title={over ? `超过最大范围限制 (${maxRangeLabel})` : item.label}>
                          <button
                            type="button"
                            onClick={() => !over && handleSelectQuick(item)}
                            className={classNames(
                              'group flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left text-[13px] transition-all duration-150',
                              active
                                ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                                : 'border-gray-200 bg-white text-gray-700 hover:border-blue-300 hover:bg-blue-50/70',
                              lockRight || mode === 'absolute' || over || interactionsDisabled
                                ? 'cursor-not-allowed opacity-40'
                                : '',
                            )}
                            disabled={
                              lockRight || mode === 'absolute' || over || interactionsDisabled
                            }
                            aria-pressed={active}
                          >
                            <span className="truncate" title={item.label}>
                              {item.label}
                            </span>
                            {active && (
                              <span
                                className={classNames(
                                  'ml-2 flex items-center gap-1 rounded px-1 py-[1px] text-[10px] tracking-wide',
                                  effectiveLive ? 'bg-blue-400/30' : 'bg-gray-400/30',
                                )}
                              >
                                {effectiveLive ? 'LIVE' : 'PAUSE'}
                              </span>
                            )}
                          </button>
                        </Tooltip>
                      </li>
                    );
                  })}
                  {filteredQuickRanges.length === 0 && (
                    <li className="text-xs opacity-60">无匹配快捷范围</li>
                  )}
                </ul>
              </div>
              {allowAbsolute && (
                <div className="text-right text-xs opacity-60">或在左侧选择绝对时间范围</div>
              )}
              {lockRight && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded border border-gray-200 bg-white/80 text-sm font-medium text-gray-700 backdrop-blur-[2px]">
                  <div>已应用绝对模式窗口</div>
                  <div className="max-w-[240px] px-2 text-center text-[11px] text-gray-500">
                    切换回“快捷”模式即可使用滚动窗口；或在左侧调整绝对区间后再次应用。
                  </div>
                  <Button
                    size="small"
                    type="primary"
                    onClick={() => {
                      setLockRight(false);
                      setMode('relative');
                    }}
                    disabled={interactionsDisabled}
                  >
                    切换到快捷模式
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  const expandedPanel =
    !collapsed && typeof document !== 'undefined'
      ? createPortal(expandedPanelNode, document.body)
      : expandedPanelNode;

  // 主返回: 触发条 + (可选)悬浮面板
  return (
    <div ref={wrapperRef} className={classNames('relative inline-block', className)} style={style}>
      {collapsedBar}
      {!collapsed && expandedPanel}
    </div>
  );
};

export default LiveTimeRangePicker;
