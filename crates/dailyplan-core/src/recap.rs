use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult, Database};
use crate::finance::{map_transaction_row, FinanceTransactionRecord};
use crate::id::now_utc_ms;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryTotal {
    pub category: String,
    pub total_amount: i64,
    pub tx_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MoodCount {
    pub mood: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlanRecapItem {
    pub project_id: String,
    pub title: String,
    pub color_hex: String,
    pub status: String,
    pub total_tasks: i64,
    pub completed_tasks: i64,
    pub planned_budget_total: i64,
    pub paid_budget_total: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyRecap {
    pub month: String,
    pub generated_at_ms: i64,
    // Pillar 1: Finance (i64 IDR)
    pub month_income: i64,
    pub month_expense: i64,
    pub month_net: i64,
    pub all_time_net_balance: i64,
    pub planned_target_costs: i64,
    pub available_after_plans: i64,
    pub expense_by_category: Vec<CategoryTotal>,
    pub income_by_category: Vec<CategoryTotal>,
    pub transactions: Vec<FinanceTransactionRecord>,
    // Pillar 2: Target Plans
    pub plan_recaps: Vec<PlanRecapItem>,
    // Pillar 3: Productivity & Calendar
    pub tasks_completed_in_month: i64,
    pub tasks_due_in_month: i64,
    pub tasks_open_total: i64,
    pub events_in_month: i64,
    // Pillar 4: Daily Notes & Mood
    pub notes_count: i64,
    pub mood_counts: Vec<MoodCount>,
}

/// Converts a Gregorian UTC date `(year, month 1..=12, day 1..=31)` to days since Unix epoch (1970-01-01).
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = year - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let m = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * m + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// Validates `"YYYY-MM"` and returns `(month_start_utc_ms, next_month_start_utc_ms)`.
pub fn month_utc_bounds_ms(month_str: &str) -> CoreResult<(i64, i64)> {
    let trimmed = month_str.trim();
    let bytes = trimmed.as_bytes();
    if bytes.len() != 7 || bytes[4] != b'-' {
        return Err(CoreError::InvalidInput(
            "month must use YYYY-MM format".to_string(),
        ));
    }
    let year: i64 = trimmed[0..4]
        .parse()
        .map_err(|_| CoreError::InvalidInput("invalid year in month".to_string()))?;
    let month: i64 = trimmed[5..7]
        .parse()
        .map_err(|_| CoreError::InvalidInput("invalid month number".to_string()))?;
    if !(1970..=9999).contains(&year) || !(1..=12).contains(&month) {
        return Err(CoreError::InvalidInput(
            "month out of valid range".to_string(),
        ));
    }
    let (next_year, next_month) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    let start_ms = days_from_civil(year, month, 1) * 86_400_000;
    let end_ms = days_from_civil(next_year, next_month, 1) * 86_400_000;
    Ok((start_ms, end_ms))
}

impl Database {
    pub fn get_monthly_recap(&self, month: &str) -> CoreResult<MonthlyRecap> {
        let trimmed = month.trim().to_string();
        let (start_ms, end_ms) = month_utc_bounds_ms(&trimmed)?;
        let like_prefix = format!("{trimmed}%");

        // Pillar 1: Finance
        let fin_summary = self.get_finance_summary(Some(&trimmed))?;

        let expense_by_category = {
            let mut stmt = self.conn().prepare(
                r#"
                SELECT category, COALESCE(SUM(amount), 0) AS total_amount, COUNT(*) AS tx_count
                FROM finance_transactions
                WHERE deleted_at IS NULL AND tx_type = 'expense' AND tx_date LIKE ?1
                GROUP BY category
                ORDER BY total_amount DESC, category ASC
                "#,
            )?;
            let rows = stmt
                .query_map(params![like_prefix], |r| {
                    Ok(CategoryTotal {
                        category: r.get(0)?,
                        total_amount: r.get(1)?,
                        tx_count: r.get(2)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let income_by_category = {
            let mut stmt = self.conn().prepare(
                r#"
                SELECT category, COALESCE(SUM(amount), 0) AS total_amount, COUNT(*) AS tx_count
                FROM finance_transactions
                WHERE deleted_at IS NULL AND tx_type = 'income' AND tx_date LIKE ?1
                GROUP BY category
                ORDER BY total_amount DESC, category ASC
                "#,
            )?;
            let rows = stmt
                .query_map(params![like_prefix], |r| {
                    Ok(CategoryTotal {
                        category: r.get(0)?,
                        total_amount: r.get(1)?,
                        tx_count: r.get(2)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let transactions = {
            let mut stmt = self.conn().prepare(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       tx_type, amount, category, title, notes, tx_date, project_id, cost_item_id
                FROM finance_transactions
                WHERE deleted_at IS NULL AND tx_date LIKE ?1
                ORDER BY tx_date DESC, created_at DESC
                "#,
            )?;
            let rows = stmt
                .query_map(params![like_prefix], map_transaction_row)?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        // Pillar 2: Target Plans (all active/completed non-deleted plans)
        let plan_recaps = self
            .list_projects_with_stats()?
            .into_iter()
            .filter(|p| p.project.status != "archived")
            .map(|p| PlanRecapItem {
                project_id: p.project.id,
                title: p.project.title,
                color_hex: p.project.color_hex,
                status: p.project.status,
                total_tasks: p.total_tasks,
                completed_tasks: p.completed_tasks,
                planned_budget_total: p.planned_budget_total,
                paid_budget_total: p.paid_budget_total,
            })
            .collect();

        // Pillar 3: Productivity & Calendar
        let tasks_completed_in_month: i64 = self.conn().query_row(
            "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND status = 'done' AND completed_at >= ?1 AND completed_at < ?2",
            params![start_ms, end_ms],
            |r| r.get(0),
        )?;

        let tasks_due_in_month: i64 = self.conn().query_row(
            "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND status != 'archived' AND due_at >= ?1 AND due_at < ?2",
            params![start_ms, end_ms],
            |r| r.get(0),
        )?;

        let tasks_open_total: i64 = self.conn().query_row(
            "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress')",
            [],
            |r| r.get(0),
        )?;

        let events_in_month: i64 = self.conn().query_row(
            "SELECT COUNT(*) FROM calendar_events WHERE deleted_at IS NULL AND end_at >= ?1 AND start_at < ?2",
            params![start_ms, end_ms],
            |r| r.get(0),
        )?;

        // Pillar 4: Daily Notes & Mood
        let notes_count: i64 = self.conn().query_row(
            "SELECT COUNT(*) FROM daily_notes WHERE deleted_at IS NULL AND is_conflict_copy = 0 AND note_date LIKE ?1",
            params![like_prefix],
            |r| r.get(0),
        )?;

        let mood_counts = {
            let mut stmt = self.conn().prepare(
                r#"
                SELECT mood, COUNT(*) AS cnt
                FROM daily_notes
                WHERE deleted_at IS NULL AND is_conflict_copy = 0
                  AND note_date LIKE ?1 AND mood IS NOT NULL AND TRIM(mood) != ''
                GROUP BY mood
                ORDER BY cnt DESC, mood ASC
                "#,
            )?;
            let rows = stmt
                .query_map(params![like_prefix], |r| {
                    Ok(MoodCount {
                        mood: r.get(0)?,
                        count: r.get(1)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        Ok(MonthlyRecap {
            month: trimmed,
            generated_at_ms: now_utc_ms(),
            month_income: fin_summary.month_income,
            month_expense: fin_summary.month_expense,
            month_net: fin_summary.month_income - fin_summary.month_expense,
            all_time_net_balance: fin_summary.net_balance,
            planned_target_costs: fin_summary.planned_target_costs,
            available_after_plans: fin_summary.available_after_plans,
            expense_by_category,
            income_by_category,
            transactions,
            plan_recaps,
            tasks_completed_in_month,
            tasks_due_in_month,
            tasks_open_total,
            events_in_month,
            notes_count,
            mood_counts,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::calendar::CreateEventInput;
    use crate::finance::{CreateCostItemInput, CreateTransactionInput};
    use crate::notes::UpdateNoteInput;
    use crate::tasks::{CreateProjectInput, CreateTaskInput};

    #[test]
    fn monthly_recap_aggregates_all_4_pillars_accurately() {
        let db = Database::open_in_memory().unwrap();
        assert!(db.get_monthly_recap("2026-13").is_err());
        assert!(db.get_monthly_recap("12-2026").is_err());

        let (dec_start, _) = month_utc_bounds_ms("2026-12").unwrap();

        let plan = db
            .create_project(CreateProjectInput {
                title: "Test TOEFL".into(),
                description: None,
                color_hex: Some("#1F6F4A".into()),
                icon_name: None,
                target_date: None,
            })
            .unwrap();

        let cost = db
            .create_cost_item(CreateCostItemInput {
                project_id: plan.id.clone(),
                title: "Biaya TOEFL".into(),
                category: Some("education".into()),
                estimated_amount: 300_000,
                notes: None,
            })
            .unwrap();
        db.mark_cost_item_paid(&cost.id, Some(300_000), "2026-12-05")
            .unwrap();

        db.create_transaction(CreateTransactionInput {
            tx_type: "income".into(),
            amount: 2_000_000,
            category: Some("salary".into()),
            title: "Gaji".into(),
            notes: None,
            tx_date: "2026-12-01".into(),
            project_id: None,
            cost_item_id: None,
        })
        .unwrap();

        let t1 = db
            .create_task(CreateTaskInput {
                project_id: Some(plan.id.clone()),
                title: "Latihan Listening".into(),
                description: None,
                status: None,
                priority: Some(3),
                due_at: Some(dec_start + 86_400_000),
                recurrence_rule: None,
                tags_json: None,
            })
            .unwrap();
        db.set_task_status(&t1.id, "done").unwrap();

        db.create_event(CreateEventInput {
            project_id: Some(plan.id.clone()),
            title: "Simulasi TOEFL".into(),
            description: None,
            start_at: dec_start + 2 * 86_400_000,
            end_at: dec_start + 2 * 86_400_000 + 3_600_000,
            is_all_day: Some(false),
            color_hex: None,
            recurrence_rule: None,
        })
        .unwrap();

        let note = db.get_or_create_note_for_date("2026-12-05").unwrap();
        db.update_note(UpdateNoteInput {
            id: note.note.id,
            title: "Hari 5".into(),
            content: "Skor latihan naik.".into(),
            mood: Some("great".into()),
            tags_json: "[]".into(),
        })
        .unwrap();

        let recap = db.get_monthly_recap("2026-12").unwrap();
        assert_eq!(recap.month, "2026-12");
        assert_eq!(recap.month_income, 2_000_000);
        assert_eq!(recap.month_expense, 300_000);
        assert_eq!(recap.month_net, 1_700_000);
        assert_eq!(recap.expense_by_category.len(), 1);
        assert_eq!(recap.expense_by_category[0].category, "education");
        assert_eq!(recap.transactions.len(), 2);
        assert_eq!(recap.plan_recaps.len(), 1);
        assert_eq!(recap.plan_recaps[0].paid_budget_total, 300_000);
        assert_eq!(recap.tasks_due_in_month, 1);
        assert_eq!(recap.events_in_month, 1);
        assert_eq!(recap.notes_count, 1);
        assert_eq!(recap.mood_counts.len(), 1);
        assert_eq!(recap.mood_counts[0].mood, "great");
    }
}
