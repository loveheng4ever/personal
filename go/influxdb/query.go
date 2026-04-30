// Package influxdb 提供可复用的 Flux 查询拼装工具。
package influxdb

import (
	"fmt"
	"sort"
	"strings"
	"time"
)

// PivotQueryOptions 定义拼装 Flux pivot 查询所需的参数。
type PivotQueryOptions struct {
	Bucket      string
	StartAt     time.Time
	EndAt       time.Time
	Measurement string
	TagFilters  map[string]string
	Fields      []string
}

// BuildPivotQuery 生成带字段过滤、pivot、排序和 keep 的 Flux 查询。
func BuildPivotQuery(opts PivotQueryOptions) string {
	fields := uniqueCleanStrings(opts.Fields)
	fieldExpr := make([]string, 0, len(fields))
	for _, field := range fields {
		fieldExpr = append(fieldExpr, fmt.Sprintf(`r["_field"] == %q`, field))
	}

	keepColumns := make([]string, 0, len(fields)+1)
	keepColumns = append(keepColumns, `"_time"`)
	for _, field := range fields {
		keepColumns = append(keepColumns, fmt.Sprintf(`%q`, field))
	}

	filters := []string{}
	if strings.TrimSpace(opts.Measurement) != "" {
		filters = append(filters, fmt.Sprintf(`r["_measurement"] == %q`, strings.TrimSpace(opts.Measurement)))
	}
	for _, key := range sortedMapKeys(opts.TagFilters) {
		value := strings.TrimSpace(opts.TagFilters[key])
		if key == "" || value == "" {
			continue
		}
		filters = append(filters, fmt.Sprintf(`r[%q] == %q`, key, value))
	}

	queryParts := []string{
		fmt.Sprintf(`from(bucket: %q)`, opts.Bucket),
		fmt.Sprintf(`  |> range(start: %s, stop: %s)`, opts.StartAt.Format(time.RFC3339), opts.EndAt.Format(time.RFC3339)),
	}
	if len(filters) > 0 {
		queryParts = append(queryParts, fmt.Sprintf(`  |> filter(fn: (r) => %s)`, strings.Join(filters, " and ")))
	}
	if len(fieldExpr) > 0 {
		queryParts = append(queryParts, fmt.Sprintf(`  |> filter(fn: (r) => %s)`, strings.Join(fieldExpr, " or ")))
	}
	queryParts = append(queryParts,
		`  |> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value")`,
		`  |> sort(columns: ["_time"])`,
	)
	if len(keepColumns) > 0 {
		queryParts = append(queryParts, fmt.Sprintf(`  |> keep(columns: [%s])`, strings.Join(keepColumns, ", ")))
	}
	return strings.Join(queryParts, "\n")
}

// uniqueCleanStrings 对非空字符串去重并排序。
func uniqueCleanStrings(values []string) []string {
	if len(values) == 0 {
		return nil
	}
	seen := make(map[string]struct{}, len(values))
	out := make([]string, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	sort.Strings(out)
	return out
}

// sortedMapKeys 返回字符串映射中非空且已排序的键。
func sortedMapKeys(values map[string]string) []string {
	if len(values) == 0 {
		return nil
	}
	keys := make([]string, 0, len(values))
	for key := range values {
		key = strings.TrimSpace(key)
		if key == "" {
			continue
		}
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}
