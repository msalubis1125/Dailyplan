import { useEffect, useState } from "react";

export interface WeekDayRingSummary {
  dateStr: string;
  dayLabel: string;
  isToday: boolean;
  tasksPct: number;
  eventsPct: number;
  hasNote: boolean;
}

interface RingMetric {
  label: string;
  detail: string;
  percent: number;
  color: string;
  radius: number;
}

interface DailyProgressRingsProps {
  completedToday: number;
  remainingToday: number;
  projectDone: number;
  projectTotal: number;
  hasTodayNote: boolean;
  todayEventsCount: number;
  weekDays: WeekDayRingSummary[];
  onSelectWeekDay: (dateStr: string) => void;
}

const TICK_COUNT = 48;

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function useAnimatedNumber(target: number): number {
  const [display, setDisplay] = useState<number>(target);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof requestAnimationFrame !== "function") {
      setDisplay(target);
      return;
    }

    const startVal = display;
    const diff = target - startVal;
    if (diff === 0) return;

    let rafId = 0;
    const startTime = performance.now();
    const duration = 380;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + diff * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  return display;
}

/**
 * Pure-SVG concentric segmented activity rings + 7-day mini ring strip (Mon-Sun)
 * inspired by Arc Components. GPU composite-only CSS tick reveal, zero heavy libraries.
 */
export function DailyProgressRings({
  completedToday,
  remainingToday,
  projectDone,
  projectTotal,
  hasTodayNote,
  todayEventsCount,
  weekDays,
  onSelectWeekDay,
}: DailyProgressRingsProps) {
  const totalToday = completedToday + remainingToday;
  const tasksPct = totalToday > 0 ? clampPct((completedToday / totalToday) * 100) : 0;
  const projectsPct = projectTotal > 0 ? clampPct((projectDone / projectTotal) * 100) : 0;
  const routineScore =
    (hasTodayNote ? 50 : 0) + (todayEventsCount > 0 || completedToday > 0 ? 50 : 0);
  const overallPct = clampPct((tasksPct + projectsPct + routineScore) / 3);
  const animatedOverall = useAnimatedNumber(overallPct);

  const rings: RingMetric[] = [
    {
      label: "Daily tasks",
      detail: `${completedToday} / ${totalToday} completed`,
      percent: tasksPct,
      color: "var(--ring-indigo)",
      radius: 74,
    },
    {
      label: "Active projects",
      detail: `${projectDone} / ${projectTotal} tasks done`,
      percent: projectsPct,
      color: "var(--ring-amber)",
      radius: 59,
    },
    {
      label: "Daily journal",
      detail: hasTodayNote
        ? `Note active · ${todayEventsCount} event${todayEventsCount === 1 ? "" : "s"}`
        : `No note yet · ${todayEventsCount} event${todayEventsCount === 1 ? "" : "s"}`,
      percent: routineScore,
      color: "var(--ring-emerald)",
      radius: 44,
    },
  ];

  return (
    <section className="card arc-ring-shell" aria-label="Daily progress summary">
      <div className="arc-ring-top">
        <div className="arc-ring-visual">
          <svg
            viewBox="0 0 180 180"
            className="arc-ring-svg"
            role="img"
            aria-label={`${overallPct}% of daily goals`}
          >
            {rings.map((ring) => {
              const activeTicks = Math.round((ring.percent / 100) * TICK_COUNT);
              return Array.from({ length: TICK_COUNT }, (_, idx) => {
                const angleDeg = (idx / TICK_COUNT) * 360 - 90;
                const rad = (angleDeg * Math.PI) / 180;
                const inner = ring.radius - 4.5;
                const outer = ring.radius + 4.5;
                const x1 = 90 + inner * Math.cos(rad);
                const y1 = 90 + inner * Math.sin(rad);
                const x2 = 90 + outer * Math.cos(rad);
                const y2 = 90 + outer * Math.sin(rad);
                const filled = idx < activeTicks;
                return (
                  <line
                    key={`${ring.label}-${idx}`}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={filled ? ring.color : "var(--ring-track)"}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    className={filled ? "ring-tick-active" : undefined}
                    style={
                      filled ? { animationDelay: `${Math.min(idx * 7, 320)}ms` } : undefined
                    }
                  />
                );
              });
            })}
          </svg>
          <div className="arc-ring-center">
            <div className="arc-ring-pct tabular">
              {animatedOverall}
              <span className="arc-ring-pct-sign">%</span>
            </div>
            <div className="arc-ring-sub">of daily goals</div>
          </div>
        </div>

        <div className="arc-ring-breakdown">
          {rings.map((ring) => (
            <div key={ring.label} className="arc-metric-row">
              <span className="arc-metric-bar" style={{ backgroundColor: ring.color }} />
              <div className="arc-metric-copy">
                <div className="arc-metric-label">{ring.label}</div>
                <div className="arc-metric-detail tabular">{ring.detail}</div>
              </div>
              <div className="arc-metric-pct tabular">{ring.percent}%</div>
            </div>
          ))}
        </div>
      </div>

      {/* 7-Day Mini Activity Rings Strip (Mon - Sun) */}
      {weekDays.length > 0 && (
        <div className="week-rings-strip" role="group" aria-label="Weekly activity overview">
          {weekDays.map((day) => (
            <button
              key={day.dateStr}
              type="button"
              className={`week-ring-btn ${day.isToday ? "today" : ""}`}
              title={`Open note for ${day.dateStr}`}
              onClick={() => onSelectWeekDay(day.dateStr)}
            >
              <MiniConcentricRing
                tasksPct={day.tasksPct}
                eventsPct={day.eventsPct}
                hasNote={day.hasNote}
              />
              <span className="week-ring-label">{day.dayLabel}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function MiniConcentricRing({
  tasksPct,
  eventsPct,
  hasNote,
}: {
  tasksPct: number;
  eventsPct: number;
  hasNote: boolean;
}) {
  const mkArc = (r: number, pct: number, color: string) => {
    const c = 2 * Math.PI * r;
    const offset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return (
      <>
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--ring-track)" strokeWidth="2.4" />
        {pct > 0 && (
          <circle
            cx="18"
            cy="18"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            transform="rotate(-90 18 18)"
          />
        )}
      </>
    );
  };

  return (
    <svg viewBox="0 0 36 36" className="mini-ring-svg" aria-hidden="true">
      {mkArc(14.5, tasksPct, "var(--ring-indigo)")}
      {mkArc(10.5, eventsPct, "var(--ring-amber)")}
      {mkArc(6.5, hasNote ? 100 : 0, "var(--ring-emerald)")}
    </svg>
  );
}
