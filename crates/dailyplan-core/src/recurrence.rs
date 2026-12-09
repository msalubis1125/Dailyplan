use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult};

const MS_PER_DAY: i64 = 86_400_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecurrenceRule {
    /// Allowed values: "daily" | "weekly" | "monthly"
    pub frequency: String,
    /// Step size >= 1 (e.g. every 1 day, every 2 weeks)
    pub interval: u32,
    /// Optional inclusive UTC ms cutoff after which no new instance is generated
    pub end_date_ms: Option<i64>,
}

impl RecurrenceRule {
    pub fn validate(&self) -> CoreResult<()> {
        match self.frequency.as_str() {
            "daily" | "weekly" | "monthly" => {}
            other => {
                return Err(CoreError::InvalidInput(format!(
                    "invalid recurrence frequency: {other}"
                )));
            }
        }
        if self.interval == 0 || self.interval > 365 {
            return Err(CoreError::InvalidInput(
                "recurrence interval must be between 1 and 365".to_string(),
            ));
        }
        Ok(())
    }

    pub fn from_json_str(raw: &str) -> CoreResult<Self> {
        let rule: RecurrenceRule = serde_json::from_str(raw)
            .map_err(|e| CoreError::InvalidInput(format!("invalid recurrenceRule JSON: {e}")))?;
        rule.validate()?;
        Ok(rule)
    }

    pub fn to_json_string(&self) -> CoreResult<String> {
        self.validate()?;
        serde_json::to_string(self)
            .map_err(|e| CoreError::InvalidInput(format!("serialize recurrenceRule failed: {e}")))
    }
}

/// Computes the next UTC occurrence in milliseconds from `current_ms` using pure
/// proleptic Gregorian calendar arithmetic (leap-year and month-end safe).
pub fn next_occurrence_ms(current_ms: i64, rule: &RecurrenceRule) -> CoreResult<Option<i64>> {
    rule.validate()?;
    let interval = i64::from(rule.interval);

    let next_ms = match rule.frequency.as_str() {
        "daily" => current_ms + interval * MS_PER_DAY,
        "weekly" => current_ms + interval * 7 * MS_PER_DAY,
        "monthly" => add_months_utc_ms(current_ms, rule.interval as i32),
        _ => unreachable!(),
    };

    if let Some(end_ms) = rule.end_date_ms {
        if next_ms > end_ms {
            return Ok(None);
        }
    }
    Ok(Some(next_ms))
}

fn add_months_utc_ms(utc_ms: i64, months_to_add: i32) -> i64 {
    let days = utc_ms.div_euclid(MS_PER_DAY);
    let time_of_day_ms = utc_ms.rem_euclid(MS_PER_DAY);
    let (year, month, day) = civil_from_days(days);

    let total_months = (year * 12 + (month as i32 - 1)) + months_to_add;
    let target_year = total_months.div_euclid(12);
    let target_month = (total_months.rem_euclid(12) + 1) as u32;
    let max_day = days_in_month(target_year, target_month);
    let target_day = day.min(max_day);

    let next_days = days_from_civil(target_year, target_month, target_day);
    next_days * MS_PER_DAY + time_of_day_ms
}

fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(year) {
                29
            } else {
                28
            }
        }
        _ => 30,
    }
}

/// Howard Hinnant's civil-from-days algorithm (days since 1970-01-01).
fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = (y + if m <= 2 { 1 } else { 0 }) as i32;
    (year, m as u32, d as u32)
}

/// Howard Hinnant's days-from-civil algorithm (days since 1970-01-01).
fn days_from_civil(year: i32, month: u32, day: u32) -> i64 {
    let y = i64::from(year) - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = u64::from(month);
    let d = u64::from(day);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + (doe as i64) - 719_468
}

#[cfg(test)]
mod tests {
    use super::*;

    fn utc_ms(year: i32, month: u32, day: u32, hour: i64, minute: i64) -> i64 {
        days_from_civil(year, month, day) * MS_PER_DAY + (hour * 3600 + minute * 60) * 1000
    }

    #[test]
    fn daily_and_weekly_recurrence_preserve_time() {
        let base = utc_ms(2026, 12, 8, 9, 30);

        let daily = RecurrenceRule {
            frequency: "daily".into(),
            interval: 2,
            end_date_ms: None,
        };
        assert_eq!(
            next_occurrence_ms(base, &daily).unwrap(),
            Some(utc_ms(2026, 12, 10, 9, 30))
        );

        let weekly = RecurrenceRule {
            frequency: "weekly".into(),
            interval: 1,
            end_date_ms: None,
        };
        assert_eq!(
            next_occurrence_ms(base, &weekly).unwrap(),
            Some(utc_ms(2026, 12, 15, 9, 30))
        );
    }

    #[test]
    fn monthly_recurrence_clamps_month_end_and_leap_years() {
        let jan31_2026 = utc_ms(2026, 1, 31, 8, 0);
        let monthly = RecurrenceRule {
            frequency: "monthly".into(),
            interval: 1,
            end_date_ms: None,
        };
        // 2026 is not a leap year -> Feb 28
        assert_eq!(
            next_occurrence_ms(jan31_2026, &monthly).unwrap(),
            Some(utc_ms(2026, 2, 28, 8, 0))
        );

        // 2028 is a leap year -> Feb 29
        let jan31_2028 = utc_ms(2028, 1, 31, 8, 0);
        assert_eq!(
            next_occurrence_ms(jan31_2028, &monthly).unwrap(),
            Some(utc_ms(2028, 2, 29, 8, 0))
        );
    }

    #[test]
    fn recurrence_stops_past_end_date() {
        let base = utc_ms(2026, 12, 8, 9, 0);
        let rule = RecurrenceRule {
            frequency: "daily".into(),
            interval: 1,
            end_date_ms: Some(utc_ms(2026, 12, 8, 23, 59)),
        };
        assert_eq!(next_occurrence_ms(base, &rule).unwrap(), None);
    }
}
