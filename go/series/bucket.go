// Package seriesutil 提供时间序列分桶和时间轴对齐工具。
package seriesutil

import "time"

// EveryDuration 解析分桶间隔，失败时返回兜底值。
func EveryDuration(every string, fallback time.Duration) time.Duration {
	if fallback <= 0 {
		fallback = time.Minute
	}
	duration, err := time.ParseDuration(every)
	if err != nil || duration <= 0 {
		return fallback
	}
	return duration
}

// BucketStart 计算某个时间点相对起始时间所在的桶起点。
func BucketStart(at time.Time, startAt time.Time, every time.Duration) time.Time {
	if every <= 0 {
		return at
	}
	offset := at.Sub(startAt)
	if offset < 0 {
		return startAt
	}
	steps := offset / every
	return startAt.Add(steps * every)
}

// BucketTimeline 生成从开始到结束的连续时间桶时间轴。
func BucketTimeline(startAt time.Time, endAt time.Time, every time.Duration) []time.Time {
	if every <= 0 || endAt.Before(startAt) {
		return nil
	}
	first := BucketStart(startAt, startAt, every)
	out := make([]time.Time, 0)
	for at := first; !at.After(endAt); at = at.Add(every) {
		out = append(out, at)
	}
	return out
}
