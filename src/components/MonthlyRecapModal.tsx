import { useCallback, useEffect, useMemo, useState } from "react";
import { Filter, Printer, RotateCcw, X } from "lucide-react";

import { formatDateTime, formatIdr, formatMonthYear, toMonthPrefix } from "../lib/dates";
import { DailyPlanApi, FinanceTxType, MonthlyRecap } from "../lib/ipc";
import { BrandLogo } from "./BrandLogo";

interface MonthlyRecapModalProps {
  api: DailyPlanApi;
  initialMonth?: string;
  deviceName?: string;
  onClose: () => void;
}

const MOOD_LABELS: Record<string, string> = {
  great: "Great",
  good: "Good",
  okay: "Okay",
  low: "Low",
  bad: "Bad",
};

export function MonthlyRecapModal({
  api,
  initialMonth,
  deviceName = "Local Device",
  onClose,
}: MonthlyRecapModalProps) {
  const [month, setMonth] = useState<string>(() =>
    initialMonth && /^\d{4}-\d{2}$/.test(initialMonth) ? initialMonth : toMonthPrefix(new Date())
  );
  const [recap, setRecap] = useState<MonthlyRecap | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter states (applied live to preview AND Print / Save PDF)
  const [showFinance, setShowFinance] = useState<boolean>(true);
  const [showPlans, setShowPlans] = useState<boolean>(true);
  const [showProductivity, setShowProductivity] = useState<boolean>(true);
  const [showNotes, setShowNotes] = useState<boolean>(true);
  const [txTypeFilter, setTxTypeFilter] = useState<"" | FinanceTxType>("");
  const [planFilter, setPlanFilter] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getMonthlyRecap(month);
      setRecap(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api, month]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const filteredTransactions = useMemo(() => {
    if (!recap) return [];
    return recap.transactions.filter((tx) => {
      if (txTypeFilter && tx.txType !== txTypeFilter) return false;
      if (planFilter && tx.projectId !== planFilter) return false;
      return true;
    });
  }, [recap, txTypeFilter, planFilter]);

  const filteredPlans = useMemo(() => {
    if (!recap) return [];
    if (!planFilter) return recap.planRecaps;
    return recap.planRecaps.filter((p) => p.projectId === planFilter);
  }, [recap, planFilter]);

  const filteredExpenseCategories = useMemo(() => {
    if (!recap) return [];
    if (!planFilter && !txTypeFilter) return recap.expenseByCategory;
    if (txTypeFilter === "income") return [];
    const map = new Map<string, { totalAmount: number; txCount: number }>();
    for (const tx of filteredTransactions) {
      if (tx.txType !== "expense") continue;
      const cur = map.get(tx.category) ?? { totalAmount: 0, txCount: 0 };
      map.set(tx.category, {
        totalAmount: cur.totalAmount + tx.amount,
        txCount: cur.txCount + 1,
      });
    }
    return Array.from(map.entries())
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.totalAmount - a.totalAmount);
  }, [recap, filteredTransactions, planFilter, txTypeFilter]);

  const filteredIncomeTotal = useMemo(
    () =>
      filteredTransactions
        .filter((t) => t.txType === "income")
        .reduce((sum, t) => sum + t.amount, 0),
    [filteredTransactions]
  );

  const filteredExpenseTotal = useMemo(
    () =>
      filteredTransactions
        .filter((t) => t.txType === "expense")
        .reduce((sum, t) => sum + t.amount, 0),
    [filteredTransactions]
  );

  const hasActiveFilter =
    !showFinance ||
    !showPlans ||
    !showProductivity ||
    !showNotes ||
    txTypeFilter !== "" ||
    planFilter !== "";

  const resetFilters = () => {
    setShowFinance(true);
    setShowPlans(true);
    setShowProductivity(true);
    setShowNotes(true);
    setTxTypeFilter("");
    setPlanFilter("");
  };

  const selectedPlanTitle = useMemo(() => {
    if (!planFilter || !recap) return null;
    return recap.planRecaps.find((p) => p.projectId === planFilter)?.title ?? null;
  }, [planFilter, recap]);

  const filterCaptionParts: string[] = [];
  if (selectedPlanTitle) filterCaptionParts.push(`Plan: ${selectedPlanTitle}`);
  if (txTypeFilter === "income") filterCaptionParts.push("Income only");
  if (txTypeFilter === "expense") filterCaptionParts.push("Expense only");
  if (!showFinance || !showPlans || !showProductivity || !showNotes) {
    const activePillars = [
      showFinance ? "Finance" : null,
      showPlans ? "Plans" : null,
      showProductivity ? "Productivity" : null,
      showNotes ? "Notes" : null,
    ].filter(Boolean);
    filterCaptionParts.push(`Sections: ${activePillars.join(", ") || "None"}`);
  }

  const handlePrint = () => {
    window.print();
  };

  const maxExpenseCat = Math.max(
    1,
    ...filteredExpenseCategories.map((c) => c.totalAmount)
  );

  const displayIncome = planFilter || txTypeFilter ? filteredIncomeTotal : (recap?.monthIncome ?? 0);
  const displayExpense =
    planFilter || txTypeFilter ? filteredExpenseTotal : (recap?.monthExpense ?? 0);
  const displayNet = displayIncome - displayExpense;

  return (
    <div
      className="recap-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Monthly Recap Report"
    >
      <div className="recap-toolbar no-print">
        <div className="recap-toolbar-left">
          <strong>Monthly Recap Preview</strong>
          <input
            aria-label="Recap Month"
            type="month"
            className="text-input compact-select mono"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
        </div>
        <div className="recap-toolbar-right">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handlePrint}
            disabled={loading || !recap}
          >
            <Printer size={14} />
            <span>Print / Save PDF</span>
          </button>
          <button
            type="button"
            className="btn"
            aria-label="Close Monthly Recap"
            onClick={onClose}
          >
            <X size={14} />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Compact Filter Bar (hidden in Print / Save PDF) */}
      <div className="recap-filter-bar no-print" aria-label="Monthly Recap Filters">
        <div className="recap-filter-group">
          <span className="recap-filter-label">
            <Filter size={13} />
            <span>Sections:</span>
          </span>
          <button
            type="button"
            className={`filter-chip ${showFinance ? "active" : ""}`}
            aria-pressed={showFinance}
            onClick={() => setShowFinance((v) => !v)}
          >
            Finance
          </button>
          <button
            type="button"
            className={`filter-chip ${showPlans ? "active" : ""}`}
            aria-pressed={showPlans}
            onClick={() => setShowPlans((v) => !v)}
          >
            Target Plans
          </button>
          <button
            type="button"
            className={`filter-chip ${showProductivity ? "active" : ""}`}
            aria-pressed={showProductivity}
            onClick={() => setShowProductivity((v) => !v)}
          >
            Tasks &amp; Calendar
          </button>
          <button
            type="button"
            className={`filter-chip ${showNotes ? "active" : ""}`}
            aria-pressed={showNotes}
            onClick={() => setShowNotes((v) => !v)}
          >
            Notes &amp; Mood
          </button>
        </div>

        <div className="recap-filter-group">
          <div className="segmented" role="group" aria-label="Recap Transaction Type Filter">
            <button
              type="button"
              className={txTypeFilter === "" ? "active" : ""}
              onClick={() => setTxTypeFilter("")}
            >
              All Tx
            </button>
            <button
              type="button"
              className={txTypeFilter === "income" ? "active" : ""}
              onClick={() => setTxTypeFilter("income")}
            >
              Income
            </button>
            <button
              type="button"
              className={txTypeFilter === "expense" ? "active" : ""}
              onClick={() => setTxTypeFilter("expense")}
            >
              Expense
            </button>
          </div>

          <select
            aria-label="Filter Recap by Target Plan"
            className="text-input compact-select"
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
          >
            <option value="">All Target Plans</option>
            {(recap?.planRecaps ?? []).map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.title}
              </option>
            ))}
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              className="btn btn-compact"
              onClick={resetFilters}
              title="Reset all recap filters"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      <div className="recap-scroll-area">
        {error && (
          <div
            className="notice-error no-print"
            role="alert"
            style={{ maxWidth: 820, margin: "0 auto 12px" }}
          >
            {error}
          </div>
        )}

        <article id="monthly-recap-sheet" className="recap-sheet">
          {/* Brand Report Header */}
          <header className="recap-sheet-header">
            <div className="recap-brand">
              <BrandLogo size={30} className="brand-mark" />
              <div>
                <div className="recap-brand-name">dailyPlan</div>
                <div className="recap-brand-sub">Personal Monthly Recap · Local-First</div>
              </div>
            </div>
            <div className="recap-header-meta">
              <h1 className="recap-sheet-title">{formatMonthYear(month)}</h1>
              <div className="meta-text mono">
                {deviceName} · Generated{" "}
                {recap ? formatDateTime(recap.generatedAtMs) : formatDateTime(Date.now())}
              </div>
              {filterCaptionParts.length > 0 && (
                <div className="recap-active-filter-caption mono">
                  Filtered · {filterCaptionParts.join(" · ")}
                </div>
              )}
            </div>
          </header>

          {loading && !recap ? (
            <p className="page-subtitle">Compiling monthly recap...</p>
          ) : recap ? (
            <>
              {!showFinance && !showPlans && !showProductivity && !showNotes && (
                <div className="empty-state">
                  All sections are hidden. Enable at least one section above to preview or print.
                </div>
              )}

              {/* PILLAR 1: FINANCE */}
              {showFinance && (
                <section className="recap-section">
                  <h2 className="recap-section-title">1. Financial Summary (IDR)</h2>
                  <div className="recap-kpi-row">
                    <div className="recap-kpi-box">
                      <span className="recap-kpi-label">
                        {planFilter ? "Plan Income" : "Monthly Income"}
                      </span>
                      <strong className="mono recap-kpi-num tx-amount-income">
                        {formatIdr(displayIncome)}
                      </strong>
                    </div>
                    <div className="recap-kpi-box">
                      <span className="recap-kpi-label">
                        {planFilter ? "Plan Expense" : "Monthly Expense"}
                      </span>
                      <strong className="mono recap-kpi-num tx-amount-expense">
                        {formatIdr(displayExpense)}
                      </strong>
                    </div>
                    <div className="recap-kpi-box">
                      <span className="recap-kpi-label">Net Cashflow</span>
                      <strong
                        className={`mono recap-kpi-num ${
                          displayNet >= 0 ? "tx-amount-income" : "tx-amount-expense"
                        }`}
                      >
                        {formatIdr(displayNet)}
                      </strong>
                    </div>
                    <div className="recap-kpi-box">
                      <span className="recap-kpi-label">After Target Plans</span>
                      <strong
                        className={`mono recap-kpi-num ${
                          recap.availableAfterPlans >= 0
                            ? "tx-amount-income"
                            : "tx-amount-expense"
                        }`}
                      >
                        {formatIdr(recap.availableAfterPlans)}
                      </strong>
                      <span className="recap-kpi-sub mono">
                        Net {formatIdr(recap.allTimeNetBalance)} − Planned{" "}
                        {formatIdr(recap.plannedTargetCosts)}
                      </span>
                    </div>
                  </div>

                  {filteredExpenseCategories.length > 0 && (
                    <div className="recap-subsection">
                      <h3 className="recap-subheading">Expense Breakdown by Category</h3>
                      <div className="recap-cat-list">
                        {filteredExpenseCategories.map((cat) => {
                          const pct = Math.round((cat.totalAmount / maxExpenseCat) * 100);
                          return (
                            <div key={cat.category} className="recap-cat-row">
                              <span className="recap-cat-name">
                                {cat.category} ({cat.txCount})
                              </span>
                              <div className="progress-track recap-cat-bar">
                                <div className="progress-fill" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="mono recap-cat-amt">
                                {formatIdr(cat.totalAmount)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="recap-subsection">
                    <h3 className="recap-subheading">
                      Transactions ({filteredTransactions.length})
                    </h3>
                    {filteredTransactions.length === 0 ? (
                      <p className="meta-text">
                        No financial transactions match the selected filter in this month.
                      </p>
                    ) : (
                      <table className="recap-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Description</th>
                            <th>Category</th>
                            <th className="num">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredTransactions.map((tx) => (
                            <tr key={tx.id}>
                              <td className="mono">{tx.txDate}</td>
                              <td>
                                {tx.title}
                                {tx.notes ? (
                                  <span className="recap-note-inline"> — {tx.notes}</span>
                                ) : null}
                              </td>
                              <td>{tx.category}</td>
                              <td
                                className={`num mono ${
                                  tx.txType === "income"
                                    ? "tx-amount-income"
                                    : "tx-amount-expense"
                                }`}
                              >
                                {tx.txType === "income" ? "+" : "-"}
                                {formatIdr(tx.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </section>
              )}

              {/* PILLAR 2: TARGET PLANS */}
              {showPlans && (
                <section className="recap-section">
                  <h2 className="recap-section-title">
                    2. Target Plans Progress ({filteredPlans.length})
                  </h2>
                  {filteredPlans.length === 0 ? (
                    <p className="meta-text">No Target Plans match the current filter.</p>
                  ) : (
                    <table className="recap-table">
                      <thead>
                        <tr>
                          <th>Plan</th>
                          <th>Status</th>
                          <th className="num">Tasks</th>
                          <th className="num">Budget Paid</th>
                          <th className="num">Remaining Planned</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPlans.map((p) => {
                          const pct =
                            p.totalTasks > 0
                              ? Math.round((p.completedTasks / p.totalTasks) * 100)
                              : 0;
                          return (
                            <tr key={p.projectId}>
                              <td>
                                <span
                                  className="color-dot"
                                  style={{ backgroundColor: p.colorHex, marginRight: 7 }}
                                />
                                <strong>{p.title}</strong>
                              </td>
                              <td>{p.status}</td>
                              <td className="num mono">
                                {p.completedTasks}/{p.totalTasks} ({pct}%)
                              </td>
                              <td className="num mono">{formatIdr(p.paidBudgetTotal)}</td>
                              <td className="num mono">{formatIdr(p.plannedBudgetTotal)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </section>
              )}

              {/* PILLAR 3 & 4: PRODUCTIVITY, CALENDAR, NOTES & MOOD */}
              {(showProductivity || showNotes) && (
                <div className={showProductivity && showNotes ? "recap-two-col" : ""}>
                  {showProductivity && (
                    <section className="recap-section">
                      <h2 className="recap-section-title">3. Productivity &amp; Calendar</h2>
                      <div className="recap-mini-grid">
                        <div className="recap-kpi-box">
                          <span className="recap-kpi-label">Tasks Completed</span>
                          <strong className="mono recap-kpi-num">
                            {recap.tasksCompletedInMonth}
                          </strong>
                        </div>
                        <div className="recap-kpi-box">
                          <span className="recap-kpi-label">Tasks Due</span>
                          <strong className="mono recap-kpi-num">{recap.tasksDueInMonth}</strong>
                        </div>
                        <div className="recap-kpi-box">
                          <span className="recap-kpi-label">Current Open</span>
                          <strong className="mono recap-kpi-num">{recap.tasksOpenTotal}</strong>
                        </div>
                        <div className="recap-kpi-box">
                          <span className="recap-kpi-label">Calendar Events</span>
                          <strong className="mono recap-kpi-num">{recap.eventsInMonth}</strong>
                        </div>
                      </div>
                    </section>
                  )}

                  {showNotes && (
                    <section className="recap-section">
                      <h2 className="recap-section-title">4. Daily Notes &amp; Mood</h2>
                      <div className="recap-kpi-box" style={{ marginBottom: 10 }}>
                        <span className="recap-kpi-label">Days Journaled in {month}</span>
                        <strong className="mono recap-kpi-num">{recap.notesCount} days</strong>
                      </div>
                      {recap.moodCounts.length === 0 ? (
                        <p className="meta-text">No mood tags recorded in this month.</p>
                      ) : (
                        <div className="recap-mood-row">
                          {recap.moodCounts.map((m) => (
                            <span key={m.mood} className="badge mono">
                              {MOOD_LABELS[m.mood] ?? m.mood}: {m.count}
                            </span>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </div>
              )}
            </>
          ) : null}
        </article>
      </div>
    </div>
  );
}
