// Package influxdb 提供 Influx 风格字段值的轻量解析工具。
package influxdb

import (
	"math"
	"strings"
)

// Int64FromValue 尝试把任意值转换为 int64。
func Int64FromValue(value interface{}) (int64, bool) {
	switch v := value.(type) {
	case int:
		return int64(v), true
	case int8:
		return int64(v), true
	case int16:
		return int64(v), true
	case int32:
		return int64(v), true
	case int64:
		return v, true
	case uint:
		return int64(v), true
	case uint8:
		return int64(v), true
	case uint16:
		return int64(v), true
	case uint32:
		return int64(v), true
	case uint64:
		if v > math.MaxInt64 {
			return 0, false
		}
		return int64(v), true
	case float32:
		return int64FromFloat(float64(v))
	case float64:
		return int64FromFloat(v)
	default:
		return 0, false
	}
}

// Float64FromValue 尝试把任意值转换为 float64。
func Float64FromValue(value interface{}) (float64, bool) {
	switch v := value.(type) {
	case int:
		return float64(v), true
	case int8:
		return float64(v), true
	case int16:
		return float64(v), true
	case int32:
		return float64(v), true
	case int64:
		return float64(v), true
	case uint:
		return float64(v), true
	case uint8:
		return float64(v), true
	case uint16:
		return float64(v), true
	case uint32:
		return float64(v), true
	case uint64:
		return float64(v), true
	case float32:
		return float64(v), true
	case float64:
		return v, true
	default:
		return 0, false
	}
}

// StringFromValue 尝试提取并返回去除首尾空格后的字符串。
func StringFromValue(value interface{}) (string, bool) {
	text, ok := value.(string)
	if !ok {
		return "", false
	}
	return strings.TrimSpace(text), true
}

// Int64FromFields 从字段映射中读取并转换 int64 值。
func Int64FromFields(fields map[string]interface{}, key string) (int64, bool) {
	if fields == nil {
		return 0, false
	}
	return Int64FromValue(fields[key])
}

// Float64FromFields 从字段映射中读取并转换 float64 值。
func Float64FromFields(fields map[string]interface{}, key string) (float64, bool) {
	if fields == nil {
		return 0, false
	}
	return Float64FromValue(fields[key])
}

// StringFromFields 从字段映射中读取并转换字符串值。
func StringFromFields(fields map[string]interface{}, key string) (string, bool) {
	if fields == nil {
		return "", false
	}
	return StringFromValue(fields[key])
}

// int64FromFloat 把没有小数部分的浮点数转换为 int64。
func int64FromFloat(value float64) (int64, bool) {
	intValue := int64(value)
	if float64(intValue) != value {
		return 0, false
	}
	return intValue, true
}
