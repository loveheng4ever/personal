// Package timeutil 提供通用的时间范围解析和时间边界处理工具。
package timeutil

import (
	"fmt"
	"time"
)

// Range 表示一个已经解析完成的时间范围。
type Range struct {
	StartAt time.Time
	EndAt   time.Time
}

// StartOfDay 返回指定时间在目标时区中的当天零点。
func StartOfDay(now time.Time, loc *time.Location) time.Time {
	if loc == nil {
		loc = time.Local
	}
	now = now.In(loc)
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
}

// StartOfWeek 返回指定时间在目标时区中的本周起点。
func StartOfWeek(now time.Time, loc *time.Location, weekStart time.Weekday) time.Time {
	if loc == nil {
		loc = time.Local
	}
	now = now.In(loc)
	weekday := int(now.Weekday())
	start := int(weekStart)
	if weekday == 0 {
		weekday = 7
	}
	if start == 0 {
		start = 7
	}
	offset := weekday - start
	if offset < 0 {
		offset += 7
	}
	return StartOfDay(now, loc).AddDate(0, 0, -offset)
}

// ParseRangeInLocation 按指定格式和时区解析并校验开始、结束时间。
func ParseRangeInLocation(layout string, startText string, endText string, loc *time.Location, maxSpan time.Duration) (*Range, error) {
	if layout == "" {
		return nil, fmt.Errorf("time layout is required")
	}
	if loc == nil {
		return nil, fmt.Errorf("time location is required")
	}
	if startText == "" || endText == "" {
		return nil, fmt.Errorf("start time and end time must both be provided")
	}

	startAt, err := time.ParseInLocation(layout, startText, loc)
	if err != nil {
		return nil, fmt.Errorf("parse start time: %w", err)
	}
	endAt, err := time.ParseInLocation(layout, endText, loc)
	if err != nil {
		return nil, fmt.Errorf("parse end time: %w", err)
	}
	if endAt.Before(startAt) {
		return nil, fmt.Errorf("end time cannot be before start time")
	}
	if maxSpan > 0 && endAt.Sub(startAt) > maxSpan {
		return nil, fmt.Errorf("time range cannot exceed %s", maxSpan)
	}

	return &Range{
		StartAt: startAt,
		EndAt:   endAt,
	}, nil
}
