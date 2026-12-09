import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileSpreadsheet,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";

import { formatIdr, parseIdrInput, toLocalDateStr, toMonthPrefix } from "../lib/dates";
import {
  DailyPlanApi,
  FinanceSummary,
  FinanceTransactionRecord,
  FinanceTxType,
  ProjectWithStats,
} from "../lib/ipc";

interface FinanceViewProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
  onOpenRecap?: (month?: string) => void;
}

const INCOME_CATEGORIES = ["salary", "freelance", "project", "bonus", "other"];
const EXPENSE_CATEGORIES = [
  "education",
  "hosting",
  "development",
  "tools",
  "food",
  "transport",
  "bills",
  "other",
];

export function FinanceView({ api, onDataChanged, onOpenRecap }: FinanceViewProps) {
  const [month, setMonth] = useState<string>(() => toMonthPrefix(new Date()));
  const [typeFilter, setTypeFilter] = useState<"" | FinanceTxType>("");
  const [projectFilter, setProjectFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [transactions, setTransactions] = useState<FinanceTransactionRecord[]>([]);
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Quick Add form state
  const [txType, setTxType] = useState<FinanceTxType>("expense");
  const [title, setTitle] = useState<string>("");
  const [amountInput, setAmountInput] = useState<string>("");
  const [category, setCategory] = useState<string>("other");
  const [txDate, setTxDate] = useState<string>(() => toLocalDateStr(new Date()));
  const [projectId, setProjectId] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  const projectMap = useMemo(() => {
    const m = new Map<string, ProjectWithStats>();
    for (const p of projects) m.set(p.id, p);
    return m;
  }, [projects]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [finSummary, txList, projList] = await Promise.all([
        api.getFinanceSummary(month || null),
        api.listTransactions({
          month: month || null,
          txType: typeFilter || null,
          projectId: projectFilter || null,
          search: searchQuery.trim() || null,
        }),
        api.listProjectsWithStats(),
      ]);
      setSummary(finSummary);
      setTransactions(txList);
      setProjects(projList);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api, month, typeFilter, projectFilter, searchQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSwitchType = (next: FinanceTxType) => {
    setTxType(next);
    setCategory(next === "income" ? "salary" : "other");
  };

  const handleCreateTransaction = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedTitle = title.trim();
    const amount = parseIdrInput(amountInput);
    if (!cleanedTitle) return;
    if (amount <= 0) {
      setError("Amount must be greater than Rp 0.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await api.createTransaction({
        txType,
        amount,
        category,
        title: cleanedTitle,
        notes: notes.trim() || undefined,
        txDate,
        projectId: projectId || null,
      });
      setTitle("");
      setAmountInput("");
      setNotes("");
      setNotice(
        `${txType === "income" ? "Income" : "Expense"} recorded: ${cleanedTitle} (${formatIdr(amount)}).`
      );
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    setError(null);
    try {
      await api.deleteTransaction(id);
      setNotice("Transaction deleted.");
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const categories = txType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const availableAfter = summary?.availableAfterPlans ?? 0;
  const isDeficit = availableAfter < 0;

  return (
    <div className="container bento-wide">
      <div className="page-header">
        <div>
          <span className="editorial-kicker">Personal Cashflow &amp; Target Readiness</span>
          <h1 className="page-title editorial-title">Finance</h1>
          <p className="page-subtitle">
            Track income, expenses, and whether your net balance covers all active Target Plan costs.
          </p>
        </div>
        <div className="header-actions finance-header-actions">
          <input
            aria-label="Filter month"
            type="month"
            className="text-input compact-select mono"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
          {month && (
            <button type="button" className="btn" onClick={() => setMonth("")}>
              All Time
            </button>
          )}
          {onOpenRecap && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onOpenRecap(month || undefined)}
            >
              <FileSpreadsheet size={14} />
              <span>Monthly Recap</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="notice-error" role="alert">
          {error}
        </div>
      )}
      {notice && <div className="notice-banner">{notice}</div>}

      {/* 4 KPI Cards */}
      <div className="finance-kpi-grid">
        <div className="metric-card">
          <div className="metric-header">
            <span className="metric-icon">
              <Wallet size={15} />
            </span>
            <span>Net Balance</span>
          </div>
          <div className="metric-value mono finance-kpi-val">
            {formatIdr(summary?.netBalance ?? 0)}
          </div>
          <span className="meta-text">All-time income minus expenses</span>
        </div>

        <div className="metric-card">
          <div className="metric-header">
            <span className="metric-icon tx-amount-income">
              <ArrowDownLeft size={15} />
            </span>
            <span>{month ? `Income (${month})` : "Total Income"}</span>
          </div>
          <div className="metric-value mono finance-kpi-val tx-amount-income">
            {formatIdr(summary?.monthIncome ?? 0)}
          </div>
          <span className="meta-text">
            All-time: {formatIdr(summary?.totalIncome ?? 0)}
          </span>
        </div>

        <div className="metric-card">
          <div className="metric-header">
            <span className="metric-icon tx-amount-expense">
              <ArrowUpRight size={15} />
            </span>
            <span>{month ? `Expense (${month})` : "Total Expense"}</span>
          </div>
          <div className="metric-value mono finance-kpi-val tx-amount-expense">
            {formatIdr(summary?.monthExpense ?? 0)}
          </div>
          <span className="meta-text">
            All-time: {formatIdr(summary?.totalExpense ?? 0)}
          </span>
        </div>

        <div className="metric-card">
          <div className="metric-header">
            <span className={`metric-icon ${isDeficit ? "tx-amount-expense" : "tx-amount-income"}`}>
              <ShieldCheck size={15} />
            </span>
            <span>After Target Plans</span>
          </div>
          <div
            className={`metric-value mono finance-kpi-val ${
              isDeficit ? "tx-amount-expense" : "tx-amount-income"
            }`}
          >
            {formatIdr(availableAfter)}
          </div>
          <span className="meta-text mono">
            Planned: {formatIdr(summary?.plannedTargetCosts ?? 0)}
          </span>
        </div>
      </div>

      {/* Bento 2-Column Body */}
      <div className="bento-today-grid">
        {/* LEFT COLUMN: Quick Add Transaction + Plan Budgets */}
        <div className="bento-col">
          <section className="card">
            <h2 className="card-title">Quick Add Transaction</h2>
            <form className="form-stack" onSubmit={(e) => void handleCreateTransaction(e)}>
              <div className="segmented" role="group" aria-label="Transaction Type">
                <button
                  type="button"
                  className={txType === "expense" ? "active" : ""}
                  onClick={() => handleSwitchType("expense")}
                >
                  Expense
                </button>
                <button
                  type="button"
                  className={txType === "income" ? "active" : ""}
                  onClick={() => handleSwitchType("income")}
                >
                  Income
                </button>
              </div>

              <label className="field">
                <span>Title</span>
                <input
                  aria-label="Transaction Title"
                  className="text-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    txType === "income"
                      ? "e.g. Gaji Bulanan / Freelance"
                      : "e.g. Domain & Hosting / Makan"
                  }
                  required
                />
              </label>

              <div className="form-grid-2">
                <label className="field">
                  <span>Amount (IDR)</span>
                  <input
                    aria-label="Transaction Amount IDR"
                    className="text-input mono"
                    inputMode="numeric"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="e.g. 300000"
                    required
                  />
                </label>
                <label className="field">
                  <span>Date</span>
                  <input
                    aria-label="Transaction Date"
                    type="date"
                    className="text-input mono"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    required
                  />
                </label>
              </div>

              <div className="form-grid-2">
                <label className="field">
                  <span>Category</span>
                  <select
                    aria-label="Transaction Category"
                    className="text-input"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat[0].toUpperCase() + cat.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Target Plan (Optional)</span>
                  <select
                    aria-label="Transaction Target Plan"
                    className="text-input"
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                  >
                    <option value="">None (Personal)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="field">
                <span>Notes (Optional)</span>
                <input
                  aria-label="Transaction Notes"
                  className="text-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional details"
                />
              </label>

              <div className="form-actions">
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} />
                  <span>{txType === "income" ? "Record Income" : "Record Expense"}</span>
                </button>
              </div>
            </form>
          </section>

          <section className="card">
            <h2 className="card-title">Target Plan Budgets</h2>
            {(summary?.projectBudgets.length ?? 0) === 0 ? (
              <p className="page-subtitle">
                No active Target Plans have cost items yet. Select a Plan in Plans &amp; Tasks to
                add budget items.
              </p>
            ) : (
              <div className="form-stack">
                {summary!.projectBudgets.map((pb) => {
                  const total = pb.plannedTotal + pb.paidTotal;
                  const pct = total > 0 ? Math.round((pb.paidTotal / total) * 100) : 0;
                  return (
                    <div key={pb.projectId} className="project-progress-row">
                      <div className="section-head" style={{ marginBottom: 0 }}>
                        <span className="project-pill-title">
                          <span
                            className="color-dot"
                            style={{ backgroundColor: pb.colorHex, marginRight: 8 }}
                          />
                          {pb.projectTitle}
                        </span>
                        <span className="meta-text mono">
                          {pb.paidCount}/{pb.itemCount} paid · {pct}%
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="plan-budget-mini">
                        <span className="meta-text mono">Paid: {formatIdr(pb.paidTotal)}</span>
                        <span className="meta-text mono">
                          Remaining: {formatIdr(pb.plannedTotal)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Transaction Ledger */}
        <div className="bento-col">
          <section className="card">
            <div className="section-head">
              <h2 className="card-title" style={{ margin: 0 }}>
                Transactions ({transactions.length})
              </h2>
              <div className="segmented" role="group" aria-label="Filter transactions by type">
                <button
                  type="button"
                  className={typeFilter === "" ? "active" : ""}
                  onClick={() => setTypeFilter("")}
                >
                  All
                </button>
                <button
                  type="button"
                  className={typeFilter === "income" ? "active" : ""}
                  onClick={() => setTypeFilter("income")}
                >
                  Income
                </button>
                <button
                  type="button"
                  className={typeFilter === "expense" ? "active" : ""}
                  onClick={() => setTypeFilter("expense")}
                >
                  Expense
                </button>
              </div>
            </div>

            <div className="toolbar" style={{ marginBottom: 12 }}>
              <div className="search-box">
                <Search size={14} className="search-icon" />
                <input
                  aria-label="Search transactions"
                  className="text-input search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, category, notes..."
                />
              </div>
              <select
                aria-label="Filter transactions by plan"
                className="text-input compact-select"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
              >
                <option value="">All Plans</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            {loading && transactions.length === 0 ? (
              <p className="page-subtitle">Loading transactions...</p>
            ) : transactions.length === 0 ? (
              <div className="empty-state">
                No transactions match the current filter. Record an income or expense to begin.
              </div>
            ) : (
              <div className="tx-list">
                {transactions.map((tx) => {
                  const linkedPlan = tx.projectId ? projectMap.get(tx.projectId) : null;
                  const isIncome = tx.txType === "income";
                  return (
                    <div key={tx.id} className="tx-row">
                      <div className="tx-row-main">
                        <div className="cost-item-title-line">
                          <strong>{tx.title}</strong>
                          <span className="badge">{tx.category}</span>
                          {linkedPlan && (
                            <span className="badge">
                              <span
                                className="color-dot"
                                style={{ backgroundColor: linkedPlan.colorHex, marginRight: 5 }}
                              />
                              {linkedPlan.title}
                            </span>
                          )}
                        </div>
                        <span className="meta-text mono">
                          {tx.txDate}
                          {tx.notes ? ` · ${tx.notes}` : ""}
                        </span>
                      </div>
                      <div className="tx-row-right">
                        <span
                          className={`mono tx-amount ${
                            isIncome ? "tx-amount-income" : "tx-amount-expense"
                          }`}
                        >
                          {isIncome ? "+" : "-"}
                          {formatIdr(tx.amount)}
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Delete transaction ${tx.title}`}
                          onClick={() => void handleDeleteTransaction(tx.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
