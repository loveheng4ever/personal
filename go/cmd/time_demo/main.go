// time_demo 是一个可直接运行的示例程序，用于展示 timeutil 的基本使用流程。
package main

import (
	"fmt"
	"time"

	timeutil "personalgo/time"
)

// main 执行 timeutil 示例，并把每一步输出到控制台。
func main() {
	var (
		locName   = "Asia/Shanghai"
		layout    = "2006-01-02 15:04:05"
		nowText   = "2026-04-30 17:30:00"
		startText = "2026-04-28 00:00:00"
		endText   = "2026-04-30 17:30:00"
	)

	fmt.Println("== timeutil demo: StartOfWeek + ParseRangeInLocation ==")
	fmt.Printf("1. load location: %s\n", locName)
	loc, err := time.LoadLocation(locName)
	if err != nil {
		fmt.Printf("failed to load location: %v\n", err)
		return
	}

	fmt.Printf("2. parse current time text: %s\n", nowText)
	now, err := time.ParseInLocation(layout, nowText, loc)
	if err != nil {
		fmt.Printf("failed to parse current time: %v\n", err)
		return
	}
	fmt.Printf("   parsed current time: %s\n", now.Format(layout))

	fmt.Println("3. call timeutil.StartOfWeek with Monday as week start")
	weekStart := timeutil.StartOfWeek(now, loc, time.Monday)
	fmt.Printf("   week start result: %s\n", weekStart.Format(layout))

	fmt.Printf("4. call timeutil.ParseRangeInLocation with range [%s, %s]\n", startText, endText)
	timeRange, err := timeutil.ParseRangeInLocation(layout, startText, endText, loc, 30*24*time.Hour)
	if err != nil {
		fmt.Printf("failed to parse time range: %v\n", err)
		return
	}
	fmt.Printf("   range start: %s\n", timeRange.StartAt.Format(layout))
	fmt.Printf("   range end:   %s\n", timeRange.EndAt.Format(layout))
	fmt.Printf("   range span:  %s\n", timeRange.EndAt.Sub(timeRange.StartAt))

	fmt.Println("5. demo finished")
}
