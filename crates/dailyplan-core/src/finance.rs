use rusqlite::{params, types::Value, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult, Database};
use crate::id::{next_id, now_utc_ms};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlanCostItemRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub project_id: String,
    pub title: String,
    pub category: String,
    pub estimated_amount: i64,
    pub actual_amount: Option<i64>,
    pub status: String,
    pub paid_at: Option<i64>,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCostItemInput {
    pub project_id: String,
    pub title: String,
    pub category: Option<String>,
    pub estimated_amount: i64,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCostItemInput {
    pub id: String,
    pub title: String,
    pub category: String,
    pub estimated_amount: i64,
    pub actual_amount: Option<i64>,
    pub status: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FinanceTransactionRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub tx_type: String,
    pub amount: i64,
    pub category: String,
    pub title: String,
    pub notes: String,
    pub tx_date: String,
    pub project_id: Option<String>,
    pub cost_item_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTransactionInput {
    pub tx_type: String,
    pub amount: i64,
    pub category: Option<String>,
    pub title: String,
    pub notes: Option<String>,
    pub tx_date: String,
    pub project_id: Option<String>,
    pub cost_item_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTransactionInput {
    pub id: String,
    pub tx_type: String,
    pub amount: i64,
    pub category: String,
    pub title: String,
    pub notes: String,
    pub tx_date: String,
    pub project_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TransactionFilter {
    /// Optional "YYYY-MM" prefix
    pub month: Option<String>,
    /// Optional "income" | "expense"
    pub tx_type: Option<String>,
    pub category: Option<String>,
    pub project_id: Option<String>,
    pub search: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MarkCostItemPaidResult {
    pub cost_item: PlanCostItemRecord,
    pub transaction: FinanceTransactionRecord,
    pub created_expense: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectBudgetSummary {
    pub project_id: String,
    pub project_title: String,
    pub color_hex: String,
    pub planned_total: i64,
    pub paid_total: i64,
    pub item_count: i64,
    pub paid_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FinanceSummary {
    pub month: String,
    pub month_income: i64,
    pub month_expense: i64,
    pub total_income: i64,
    pub total_expense: i64,
    pub net_balance: i64,
    pub planned_target_costs: i64,
    pub paid_target_costs: i64,
    pub available_after_plans: i64,
    pub project_budgets: Vec<ProjectBudgetSummary>,
}

fn validate_cost_status(status: &str) -> CoreResult<()> {
    match status {
        "planned" | "paid" => Ok(()),
        other => Err(CoreError::InvalidInput(format!(
            "invalid cost item status: {other}"
        ))),
    }
}

fn validate_tx_type(tx_type: &str) -> CoreResult<()> {
    match tx_type {
        "income" | "expense" => Ok(()),
        other => Err(CoreError::InvalidInput(format!(
            "invalid transaction type: {other}"
        ))),
    }
}

fn validate_tx_date(date: &str) -> CoreResult<String> {
    let trimmed = date.trim();
    let bytes = trimmed.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return Err(CoreError::InvalidInput(
            "txDate must use YYYY-MM-DD format".to_string(),
        ));
    }
    let year: i32 = trimmed[0..4]
        .parse()
        .map_err(|_| CoreError::InvalidInput("invalid year in txDate".to_string()))?;
    let month: u32 = trimmed[5..7]
        .parse()
        .map_err(|_| CoreError::InvalidInput("invalid month in txDate".to_string()))?;
    let day: u32 = trimmed[8..10]
        .parse()
        .map_err(|_| CoreError::InvalidInput("invalid day in txDate".to_string()))?;
    if !(1970..=9999).contains(&year) || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return Err(CoreError::InvalidInput(
            "txDate contains out-of-range calendar values".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn normalize_category(raw: Option<String>, fallback: &str) -> String {
    let val = raw.unwrap_or_default().trim().to_string();
    if val.is_empty() {
        fallback.to_string()
    } else {
        val
    }
}

pub(crate) fn map_cost_item_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<PlanCostItemRecord> {
    Ok(PlanCostItemRecord {
        id: row.get(0)?,
        created_at: row.get(1)?,
        updated_at: row.get(2)?,
        updated_by_device_id: row.get(3)?,
        deleted_at: row.get(4)?,
        project_id: row.get(5)?,
        title: row.get(6)?,
        category: row.get(7)?,
        estimated_amount: row.get(8)?,
        actual_amount: row.get(9)?,
        status: row.get(10)?,
        paid_at: row.get(11)?,
        notes: row.get(12)?,
    })
}

pub(crate) fn map_transaction_row(
    row: &rusqlite::Row<'_>,
) -> rusqlite::Result<FinanceTransactionRecord> {
    Ok(FinanceTransactionRecord {
        id: row.get(0)?,
        created_at: row.get(1)?,
        updated_at: row.get(2)?,
        updated_by_device_id: row.get(3)?,
        deleted_at: row.get(4)?,
        tx_type: row.get(5)?,
        amount: row.get(6)?,
        category: row.get(7)?,
        title: row.get(8)?,
        notes: row.get(9)?,
        tx_date: row.get(10)?,
        project_id: row.get(11)?,
        cost_item_id: row.get(12)?,
    })
}

impl Database {
    pub fn list_cost_items(&self, project_id: Option<&str>) -> CoreResult<Vec<PlanCostItemRecord>> {
        let mut items = Vec::new();
        if let Some(pid) = project_id.filter(|s| !s.trim().is_empty()) {
            let mut stmt = self.conn().prepare(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       project_id, title, category, estimated_amount, actual_amount,
                       status, paid_at, notes
                FROM plan_cost_items
                WHERE deleted_at IS NULL AND project_id = ?1
                ORDER BY CASE status WHEN 'planned' THEN 0 ELSE 1 END ASC, created_at ASC
                "#,
            )?;
            let rows = stmt
                .query_map(params![pid], map_cost_item_row)?
                .collect::<Result<Vec<_>, _>>()?;
            items.extend(rows);
        } else {
            let mut stmt = self.conn().prepare(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       project_id, title, category, estimated_amount, actual_amount,
                       status, paid_at, notes
                FROM plan_cost_items
                WHERE deleted_at IS NULL
                ORDER BY CASE status WHEN 'planned' THEN 0 ELSE 1 END ASC, created_at DESC
                "#,
            )?;
            let rows = stmt
                .query_map([], map_cost_item_row)?
                .collect::<Result<Vec<_>, _>>()?;
            items.extend(rows);
        }
        Ok(items)
    }

    pub fn create_cost_item(&self, input: CreateCostItemInput) -> CoreResult<PlanCostItemRecord> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "cost item title cannot be empty".to_string(),
            ));
        }
        if input.estimated_amount < 0 {
            return Err(CoreError::InvalidInput(
                "estimatedAmount cannot be negative".to_string(),
            ));
        }
        let project_exists = self.get_project_by_id(&input.project_id)?.is_some();
        if !project_exists {
            return Err(CoreError::InvalidInput(format!(
                "project not found: {}",
                input.project_id
            )));
        }

        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let item = PlanCostItemRecord {
            id: next_id(),
            created_at: now,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: None,
            project_id: input.project_id,
            title,
            category: normalize_category(input.category, "general"),
            estimated_amount: input.estimated_amount,
            actual_amount: None,
            status: "planned".to_string(),
            paid_at: None,
            notes: input.notes.unwrap_or_default().trim().to_string(),
        };

        self.conn().execute(
            r#"
            INSERT INTO plan_cost_items (
                id, created_at, updated_at, updated_by_device_id, deleted_at,
                project_id, title, category, estimated_amount, actual_amount,
                status, paid_at, notes
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
            "#,
            params![
                item.id,
                item.created_at,
                item.updated_at,
                item.updated_by_device_id,
                item.deleted_at,
                item.project_id,
                item.title,
                item.category,
                item.estimated_amount,
                item.actual_amount,
                item.status,
                item.paid_at,
                item.notes,
            ],
        )?;
        Ok(item)
    }

    pub fn update_cost_item(&self, input: UpdateCostItemInput) -> CoreResult<PlanCostItemRecord> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "cost item title cannot be empty".to_string(),
            ));
        }
        if input.estimated_amount < 0 {
            return Err(CoreError::InvalidInput(
                "estimatedAmount cannot be negative".to_string(),
            ));
        }
        if let Some(actual) = input.actual_amount {
            if actual < 0 {
                return Err(CoreError::InvalidInput(
                    "actualAmount cannot be negative".to_string(),
                ));
            }
        }
        validate_cost_status(&input.status)?;

        let existing = self
            .conn()
            .query_row(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       project_id, title, category, estimated_amount, actual_amount,
                       status, paid_at, notes
                FROM plan_cost_items
                WHERE id = ?1 AND deleted_at IS NULL
                "#,
                params![input.id],
                map_cost_item_row,
            )
            .optional()?
            .ok_or_else(|| CoreError::InvalidInput(format!("cost item not found: {}", input.id)))?;

        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let paid_at = if input.status == "paid" {
            existing.paid_at.or(Some(now))
        } else {
            None
        };
        let category = normalize_category(Some(input.category), "general");
        let notes = input.notes.trim().to_string();

        self.conn().execute(
            r#"
            UPDATE plan_cost_items
            SET updated_at = ?1,
                updated_by_device_id = ?2,
                title = ?3,
                category = ?4,
                estimated_amount = ?5,
                actual_amount = ?6,
                status = ?7,
                paid_at = ?8,
                notes = ?9
            WHERE id = ?10
            "#,
            params![
                now,
                device_id,
                title,
                category,
                input.estimated_amount,
                input.actual_amount,
                input.status,
                paid_at,
                notes,
                existing.id,
            ],
        )?;

        Ok(PlanCostItemRecord {
            updated_at: now,
            updated_by_device_id: device_id,
            title,
            category,
            estimated_amount: input.estimated_amount,
            actual_amount: input.actual_amount,
            status: input.status,
            paid_at,
            notes,
            ..existing
        })
    }

    pub fn delete_cost_item(&self, id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let tx = self.conn().unchecked_transaction()?;
        tx.execute(
            "UPDATE finance_transactions SET cost_item_id = NULL, updated_at = ?1, updated_by_device_id = ?2 WHERE cost_item_id = ?3 AND deleted_at IS NULL",
            params![now, device_id, id],
        )?;
        tx.execute(
            "UPDATE plan_cost_items SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, id],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// Atomically marks a `plan_cost_items` row as `paid` and creates a linked `expense`
    /// transaction in `finance_transactions`. Idempotent: if an active linked expense
    /// already exists for this cost item, returns it without creating a duplicate.
    pub fn mark_cost_item_paid(
        &self,
        cost_item_id: &str,
        actual_amount: Option<i64>,
        tx_date: &str,
    ) -> CoreResult<MarkCostItemPaidResult> {
        let valid_date = validate_tx_date(tx_date)?;
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;

        let tx = self.conn().unchecked_transaction()?;
        let item = tx
            .query_row(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       project_id, title, category, estimated_amount, actual_amount,
                       status, paid_at, notes
                FROM plan_cost_items
                WHERE id = ?1 AND deleted_at IS NULL
                "#,
                params![cost_item_id],
                map_cost_item_row,
            )
            .optional()?
            .ok_or_else(|| {
                CoreError::InvalidInput(format!("cost item not found: {cost_item_id}"))
            })?;

        let existing_tx = tx
            .query_row(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       tx_type, amount, category, title, notes, tx_date, project_id, cost_item_id
                FROM finance_transactions
                WHERE cost_item_id = ?1 AND deleted_at IS NULL
                ORDER BY created_at DESC LIMIT 1
                "#,
                params![cost_item_id],
                map_transaction_row,
            )
            .optional()?;

        if item.status == "paid" {
            if let Some(linked) = existing_tx {
                tx.commit()?;
                return Ok(MarkCostItemPaidResult {
                    cost_item: item,
                    transaction: linked,
                    created_expense: false,
                });
            }
        }

        let paid_amount = actual_amount
            .or(item.actual_amount)
            .unwrap_or(item.estimated_amount);
        if paid_amount <= 0 {
            return Err(CoreError::InvalidInput(
                "paid amount must be greater than 0".to_string(),
            ));
        }

        tx.execute(
            r#"
            UPDATE plan_cost_items
            SET status = 'paid',
                actual_amount = ?1,
                paid_at = ?2,
                updated_at = ?2,
                updated_by_device_id = ?3
            WHERE id = ?4
            "#,
            params![paid_amount, now, device_id, item.id],
        )?;

        let updated_item = PlanCostItemRecord {
            status: "paid".to_string(),
            actual_amount: Some(paid_amount),
            paid_at: Some(now),
            updated_at: now,
            updated_by_device_id: device_id.clone(),
            ..item
        };

        let (linked_tx, created_expense) = if let Some(linked) = existing_tx {
            (linked, false)
        } else {
            let new_tx = FinanceTransactionRecord {
                id: next_id(),
                created_at: now,
                updated_at: now,
                updated_by_device_id: device_id,
                deleted_at: None,
                tx_type: "expense".to_string(),
                amount: paid_amount,
                category: updated_item.category.clone(),
                title: updated_item.title.clone(),
                notes: updated_item.notes.clone(),
                tx_date: valid_date,
                project_id: Some(updated_item.project_id.clone()),
                cost_item_id: Some(updated_item.id.clone()),
            };
            tx.execute(
                r#"
                INSERT INTO finance_transactions (
                    id, created_at, updated_at, updated_by_device_id, deleted_at,
                    tx_type, amount, category, title, notes, tx_date, project_id, cost_item_id
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                "#,
                params![
                    new_tx.id,
                    new_tx.created_at,
                    new_tx.updated_at,
                    new_tx.updated_by_device_id,
                    new_tx.deleted_at,
                    new_tx.tx_type,
                    new_tx.amount,
                    new_tx.category,
                    new_tx.title,
                    new_tx.notes,
                    new_tx.tx_date,
                    new_tx.project_id,
                    new_tx.cost_item_id,
                ],
            )?;
            (new_tx, true)
        };

        tx.commit()?;
        Ok(MarkCostItemPaidResult {
            cost_item: updated_item,
            transaction: linked_tx,
            created_expense,
        })
    }

    pub fn create_transaction(
        &self,
        input: CreateTransactionInput,
    ) -> CoreResult<FinanceTransactionRecord> {
        validate_tx_type(&input.tx_type)?;
        if input.amount <= 0 {
            return Err(CoreError::InvalidInput(
                "transaction amount must be greater than 0".to_string(),
            ));
        }
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "transaction title cannot be empty".to_string(),
            ));
        }
        let tx_date = validate_tx_date(&input.tx_date)?;
        let project_id = input.project_id.filter(|s| !s.trim().is_empty());
        let cost_item_id = input.cost_item_id.filter(|s| !s.trim().is_empty());

        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let rec = FinanceTransactionRecord {
            id: next_id(),
            created_at: now,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: None,
            tx_type: input.tx_type,
            amount: input.amount,
            category: normalize_category(input.category, "other"),
            title,
            notes: input.notes.unwrap_or_default().trim().to_string(),
            tx_date,
            project_id,
            cost_item_id,
        };

        self.conn().execute(
            r#"
            INSERT INTO finance_transactions (
                id, created_at, updated_at, updated_by_device_id, deleted_at,
                tx_type, amount, category, title, notes, tx_date, project_id, cost_item_id
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
            "#,
            params![
                rec.id,
                rec.created_at,
                rec.updated_at,
                rec.updated_by_device_id,
                rec.deleted_at,
                rec.tx_type,
                rec.amount,
                rec.category,
                rec.title,
                rec.notes,
                rec.tx_date,
                rec.project_id,
                rec.cost_item_id,
            ],
        )?;
        Ok(rec)
    }

    pub fn update_transaction(
        &self,
        input: UpdateTransactionInput,
    ) -> CoreResult<FinanceTransactionRecord> {
        validate_tx_type(&input.tx_type)?;
        if input.amount <= 0 {
            return Err(CoreError::InvalidInput(
                "transaction amount must be greater than 0".to_string(),
            ));
        }
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "transaction title cannot be empty".to_string(),
            ));
        }
        let tx_date = validate_tx_date(&input.tx_date)?;

        let existing = self
            .conn()
            .query_row(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       tx_type, amount, category, title, notes, tx_date, project_id, cost_item_id
                FROM finance_transactions
                WHERE id = ?1 AND deleted_at IS NULL
                "#,
                params![input.id],
                map_transaction_row,
            )
            .optional()?
            .ok_or_else(|| {
                CoreError::InvalidInput(format!("transaction not found: {}", input.id))
            })?;

        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let category = normalize_category(Some(input.category), "other");
        let notes = input.notes.trim().to_string();
        let project_id = input.project_id.filter(|s| !s.trim().is_empty());

        self.conn().execute(
            r#"
            UPDATE finance_transactions
            SET updated_at = ?1,
                updated_by_device_id = ?2,
                tx_type = ?3,
                amount = ?4,
                category = ?5,
                title = ?6,
                notes = ?7,
                tx_date = ?8,
                project_id = ?9
            WHERE id = ?10
            "#,
            params![
                now,
                device_id,
                input.tx_type,
                input.amount,
                category,
                title,
                notes,
                tx_date,
                project_id,
                existing.id,
            ],
        )?;

        Ok(FinanceTransactionRecord {
            updated_at: now,
            updated_by_device_id: device_id,
            tx_type: input.tx_type,
            amount: input.amount,
            category,
            title,
            notes,
            tx_date,
            project_id,
            ..existing
        })
    }

    pub fn delete_transaction(&self, id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        self.conn().execute(
            "UPDATE finance_transactions SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, id],
        )?;
        Ok(())
    }

    pub fn list_transactions(
        &self,
        filter: TransactionFilter,
    ) -> CoreResult<Vec<FinanceTransactionRecord>> {
        let mut sql = String::from(
            "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, tx_type, amount, category, title, notes, tx_date, project_id, cost_item_id FROM finance_transactions WHERE deleted_at IS NULL",
        );
        let mut values: Vec<Value> = Vec::new();

        if let Some(month) = filter.month.filter(|m| !m.trim().is_empty()) {
            sql.push_str(" AND tx_date LIKE ?");
            values.push(Value::Text(format!("{}%", month.trim())));
        }
        if let Some(tx_type) = filter.tx_type.filter(|t| !t.trim().is_empty()) {
            validate_tx_type(&tx_type)?;
            sql.push_str(" AND tx_type = ?");
            values.push(Value::Text(tx_type));
        }
        if let Some(cat) = filter.category.filter(|c| !c.trim().is_empty()) {
            sql.push_str(" AND LOWER(category) = LOWER(?)");
            values.push(Value::Text(cat.trim().to_string()));
        }
        if let Some(pid) = filter.project_id.filter(|p| !p.trim().is_empty()) {
            sql.push_str(" AND project_id = ?");
            values.push(Value::Text(pid));
        }
        if let Some(q) = filter.search.filter(|s| !s.trim().is_empty()) {
            let pattern = format!("%{}%", q.trim().to_lowercase());
            sql.push_str(" AND (LOWER(title) LIKE ? OR LOWER(notes) LIKE ? OR LOWER(category) LIKE ?)");
            values.push(Value::Text(pattern.clone()));
            values.push(Value::Text(pattern.clone()));
            values.push(Value::Text(pattern));
        }

        sql.push_str(" ORDER BY tx_date DESC, created_at DESC");

        let mut stmt = self.conn().prepare(&sql)?;
        let rows = stmt
            .query_map(rusqlite::params_from_iter(values), map_transaction_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_finance_summary(&self, month: Option<&str>) -> CoreResult<FinanceSummary> {
        let month_prefix = month.unwrap_or("").trim().to_string();
        let (total_income, total_expense): (i64, i64) = self.conn().query_row(
            r#"
            SELECT
                COALESCE(SUM(CASE WHEN tx_type = 'income' THEN amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN tx_type = 'expense' THEN amount ELSE 0 END), 0)
            FROM finance_transactions
            WHERE deleted_at IS NULL
            "#,
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;

        let (month_income, month_expense): (i64, i64) = if month_prefix.is_empty() {
            (total_income, total_expense)
        } else {
            let like = format!("{month_prefix}%");
            self.conn().query_row(
                r#"
                SELECT
                    COALESCE(SUM(CASE WHEN tx_type = 'income' THEN amount ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN tx_type = 'expense' THEN amount ELSE 0 END), 0)
                FROM finance_transactions
                WHERE deleted_at IS NULL AND tx_date LIKE ?1
                "#,
                params![like],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?
        };

        let (planned_target_costs, paid_target_costs): (i64, i64) = self.conn().query_row(
            r#"
            SELECT
                COALESCE(SUM(CASE WHEN c.status = 'planned' AND p.status = 'active' THEN c.estimated_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN c.status = 'paid' THEN COALESCE(c.actual_amount, c.estimated_amount) ELSE 0 END), 0)
            FROM plan_cost_items c
            INNER JOIN projects p ON p.id = c.project_id
            WHERE c.deleted_at IS NULL AND p.deleted_at IS NULL
            "#,
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;

        let project_budgets = {
            let mut stmt = self.conn().prepare(
                r#"
                SELECT
                    p.id,
                    p.title,
                    p.color_hex,
                    COALESCE(SUM(CASE WHEN c.id IS NOT NULL AND c.deleted_at IS NULL AND c.status = 'planned' THEN c.estimated_amount ELSE 0 END), 0) AS planned_total,
                    COALESCE(SUM(CASE WHEN c.id IS NOT NULL AND c.deleted_at IS NULL AND c.status = 'paid' THEN COALESCE(c.actual_amount, c.estimated_amount) ELSE 0 END), 0) AS paid_total,
                    COALESCE(SUM(CASE WHEN c.id IS NOT NULL AND c.deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS item_count,
                    COALESCE(SUM(CASE WHEN c.id IS NOT NULL AND c.deleted_at IS NULL AND c.status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_count
                FROM projects p
                LEFT JOIN plan_cost_items c ON c.project_id = p.id
                WHERE p.deleted_at IS NULL AND p.status = 'active'
                GROUP BY p.id
                HAVING item_count > 0
                ORDER BY planned_total DESC, p.created_at DESC
                "#,
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(ProjectBudgetSummary {
                        project_id: r.get(0)?,
                        project_title: r.get(1)?,
                        color_hex: r.get(2)?,
                        planned_total: r.get(3)?,
                        paid_total: r.get(4)?,
                        item_count: r.get(5)?,
                        paid_count: r.get(6)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let net_balance = total_income - total_expense;
        let available_after_plans = net_balance - planned_target_costs;

        Ok(FinanceSummary {
            month: month_prefix,
            month_income,
            month_expense,
            total_income,
            total_expense,
            net_balance,
            planned_target_costs,
            paid_target_costs,
            available_after_plans,
            project_budgets,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::{self, SCHEMA_VERSION};
    use crate::tasks::CreateProjectInput;
    use rusqlite::Connection;

    #[test]
    fn migration_v1_to_v2_preserves_existing_projects() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            r#"
            CREATE TABLE projects (
                id TEXT PRIMARY KEY NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                updated_by_device_id TEXT NOT NULL,
                deleted_at INTEGER,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                color_hex TEXT NOT NULL DEFAULT '#0D9488',
                icon_name TEXT NOT NULL DEFAULT 'folder',
                status TEXT NOT NULL DEFAULT 'active',
                target_date INTEGER
            );
            INSERT INTO projects (id, created_at, updated_at, updated_by_device_id, title)
            VALUES ('p1', 1000, 1000, 'dev1', 'Legacy Project');
            PRAGMA user_version = 1;
            "#,
        )
        .unwrap();

        schema::migrate(&conn).unwrap();

        let version: i32 = conn
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .unwrap();
        assert_eq!(version, SCHEMA_VERSION);
        assert_eq!(version, 2);

        let title: String = conn
            .query_row("SELECT title FROM projects WHERE id = 'p1'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(title, "Legacy Project");

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('plan_cost_items', 'finance_transactions')",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 2);
    }

    #[test]
    fn cost_item_mark_paid_is_atomic_idempotent_and_updates_funding_readiness() {
        let db = Database::open_in_memory().unwrap();

        let toefl = db
            .create_project(CreateProjectInput {
                title: "Test TOEFL".into(),
                description: Some("Target skor 550+".into()),
                color_hex: Some("#4F46E5".into()),
                icon_name: None,
                target_date: None,
            })
            .unwrap();

        let project_sys = db
            .create_project(CreateProjectInput {
                title: "Project Sistem".into(),
                description: None,
                color_hex: Some("#0D9488".into()),
                icon_name: None,
                target_date: None,
            })
            .unwrap();

        // Income Rp 1.000.000
        db.create_transaction(CreateTransactionInput {
            tx_type: "income".into(),
            amount: 1_000_000,
            category: Some("salary".into()),
            title: "Gaji Bulanan".into(),
            notes: None,
            tx_date: "2026-12-01".into(),
            project_id: None,
            cost_item_id: None,
        })
        .unwrap();

        let toefl_fee = db
            .create_cost_item(CreateCostItemInput {
                project_id: toefl.id.clone(),
                title: "Biaya Pendaftaran TOEFL".into(),
                category: Some("education".into()),
                estimated_amount: 300_000,
                notes: Some("ITP Resmi".into()),
            })
            .unwrap();

        let _hosting = db
            .create_cost_item(CreateCostItemInput {
                project_id: project_sys.id.clone(),
                title: "VPS Hosting 1 Tahun".into(),
                category: Some("hosting".into()),
                estimated_amount: 450_000,
                notes: None,
            })
            .unwrap();

        // Before paying: net 1_000_000, planned 750_000, available_after_plans 250_000
        let before = db.get_finance_summary(Some("2026-12")).unwrap();
        assert_eq!(before.net_balance, 1_000_000);
        assert_eq!(before.planned_target_costs, 750_000);
        assert_eq!(before.paid_target_costs, 0);
        assert_eq!(before.available_after_plans, 250_000);
        assert_eq!(before.project_budgets.len(), 2);

        // Mark TOEFL paid with actual Rp 320.000
        let first = db
            .mark_cost_item_paid(&toefl_fee.id, Some(320_000), "2026-12-09")
            .unwrap();
        assert!(first.created_expense);
        assert_eq!(first.cost_item.status, "paid");
        assert_eq!(first.cost_item.actual_amount, Some(320_000));
        assert_eq!(first.transaction.tx_type, "expense");
        assert_eq!(first.transaction.amount, 320_000);
        assert_eq!(first.transaction.cost_item_id.as_deref(), Some(toefl_fee.id.as_str()));

        // Calling mark_cost_item_paid a second time must be idempotent (no duplicate expense)
        let second = db
            .mark_cost_item_paid(&toefl_fee.id, Some(320_000), "2026-12-09")
            .unwrap();
        assert!(!second.created_expense);
        assert_eq!(second.transaction.id, first.transaction.id);

        let all_tx = db.list_transactions(TransactionFilter::default()).unwrap();
        assert_eq!(all_tx.len(), 2);

        // After paying: net 680_000, planned 450_000, paid 320_000, available_after_plans 230_000
        let after = db.get_finance_summary(Some("2026-12")).unwrap();
        assert_eq!(after.month_income, 1_000_000);
        assert_eq!(after.month_expense, 320_000);
        assert_eq!(after.net_balance, 680_000);
        assert_eq!(after.planned_target_costs, 450_000);
        assert_eq!(after.paid_target_costs, 320_000);
        assert_eq!(after.available_after_plans, 230_000);

        // ProjectWithStats reflects dual budget progress
        let stats = db.list_projects_with_stats().unwrap();
        let toefl_stat = stats.iter().find(|p| p.project.id == toefl.id).unwrap();
        assert_eq!(toefl_stat.planned_budget_total, 0);
        assert_eq!(toefl_stat.paid_budget_total, 320_000);

        // Deleting project soft-deletes its cost items but keeps historical expense transaction intact
        db.delete_project(&toefl.id).unwrap();
        assert!(db.list_cost_items(Some(&toefl.id)).unwrap().is_empty());
        let tx_after_del = db.list_transactions(TransactionFilter::default()).unwrap();
        assert_eq!(tx_after_del.len(), 2);
    }

    #[test]
    fn transaction_filters_and_validation_work() {
        let db = Database::open_in_memory().unwrap();
        assert!(db
            .create_transaction(CreateTransactionInput {
                tx_type: "crypto".into(),
                amount: 100_000,
                category: None,
                title: "Invalid".into(),
                notes: None,
                tx_date: "2026-12-09".into(),
                project_id: None,
                cost_item_id: None,
            })
            .is_err());
        assert!(db
            .create_transaction(CreateTransactionInput {
                tx_type: "expense".into(),
                amount: 0,
                category: None,
                title: "Zero".into(),
                notes: None,
                tx_date: "2026-12-09".into(),
                project_id: None,
                cost_item_id: None,
            })
            .is_err());
        assert!(db
            .create_transaction(CreateTransactionInput {
                tx_type: "expense".into(),
                amount: 50_000,
                category: None,
                title: "Bad date".into(),
                notes: None,
                tx_date: "09-12-2026".into(),
                project_id: None,
                cost_item_id: None,
            })
            .is_err());

        let tx1 = db
            .create_transaction(CreateTransactionInput {
                tx_type: "income".into(),
                amount: 50_000_000,
                category: Some("freelance".into()),
                title: "Kontrak Sistem".into(),
                notes: Some("Termin 1".into()),
                tx_date: "2026-11-15".into(),
                project_id: None,
                cost_item_id: None,
            })
            .unwrap();
        let tx2 = db
            .create_transaction(CreateTransactionInput {
                tx_type: "expense".into(),
                amount: 125_000,
                category: Some("food".into()),
                title: "Kopi & Makan".into(),
                notes: None,
                tx_date: "2026-12-09".into(),
                project_id: None,
                cost_item_id: None,
            })
            .unwrap();

        let dec = db
            .list_transactions(TransactionFilter {
                month: Some("2026-12".into()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(dec.len(), 1);
        assert_eq!(dec[0].id, tx2.id);

        let search = db
            .list_transactions(TransactionFilter {
                search: Some("termin".into()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(search.len(), 1);
        assert_eq!(search[0].id, tx1.id);

        db.delete_transaction(&tx2.id).unwrap();
        assert_eq!(
            db.list_transactions(TransactionFilter::default())
                .unwrap()
                .len(),
            1
        );
    }
}
