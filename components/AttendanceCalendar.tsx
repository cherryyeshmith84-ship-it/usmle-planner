"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { addDaysIso, monthGridStart } from "@/lib/plannerCalendar";

export type AttendanceStatus = "present" | "absent";
export interface AttendanceRecord {
  attendance_date: string;
  status: AttendanceStatus;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// Fixed inline colors on purpose: the site theme remaps the slate/white
// utility classes, so inline colors are the only way to guarantee a pure
// white / green / red box.
const STYLE = {
  present: { bg: "#bbf7d0", text: "#14532d", border: "#4ade80" },
  absent: { bg: "#fecaca", text: "#7f1d1d", border: "#f87171" },
  none: { bg: "#ffffff", text: "#0f172a", border: "rgba(15, 23, 42, 0.18)" },
};

function monthLabel(anyDateInMonth: string): string {
  const [y, m] = anyDateInMonth.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

function percent(present: number, absent: number): string {
  const total = present + absent;
  return total === 0 ? "-" : `${Math.round((present / total) * 100)}%`;
}

/**
 * Attendance calendar. Every day box is white until a mentor/admin marks it:
 * green = present, red = absent. When `canEdit` is true (mentor or admin)
 * clicking a day cycles white -> Present -> Absent -> white. Students and
 * viewers get the same calendar read-only.
 */
export default function AttendanceCalendar({
  studentId,
  initialRecords,
  canEdit,
  todayIso,
}: {
  studentId: string;
  initialRecords: AttendanceRecord[];
  canEdit: boolean;
  todayIso: string;
}) {
  const [records, setRecords] = useState<Record<string, AttendanceStatus>>(() => {
    const map: Record<string, AttendanceStatus> = {};
    for (const r of initialRecords) map[r.attendance_date] = r.status;
    return map;
  });
  const [anchor, setAnchor] = useState(todayIso);
  const [busyDate, setBusyDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = monthGridStart(anchor);
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => addDaysIso(start, i)), [start]);
  const monthPrefix = anchor.slice(0, 7);

  const stats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let monthPresent = 0;
    let monthAbsent = 0;
    for (const [date, status] of Object.entries(records)) {
      const inMonth = date.startsWith(monthPrefix);
      if (status === "present") {
        present++;
        if (inMonth) monthPresent++;
      } else {
        absent++;
        if (inMonth) monthAbsent++;
      }
    }
    return { present, absent, monthPresent, monthAbsent };
  }, [records, monthPrefix]);

  async function cycle(date: string) {
    if (!canEdit || busyDate) return;
    const current = records[date];
    const next: AttendanceStatus | null = !current ? "present" : current === "present" ? "absent" : null;

    const before = records;
    setBusyDate(date);
    setError(null);
    setRecords((prev) => {
      const copy = { ...prev };
      if (next) copy[date] = next;
      else delete copy[date];
      return copy;
    });

    const supabase = createClient();
    let failure: string | null = null;
    if (next) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { error: upsertError } = await supabase.from("student_attendance").upsert(
        {
          student_id: studentId,
          attendance_date: date,
          status: next,
          marked_by: user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "student_id,attendance_date" }
      );
      failure = upsertError ? upsertError.message : null;
    } else {
      const { error: deleteError } = await supabase
        .from("student_attendance")
        .delete()
        .eq("student_id", studentId)
        .eq("attendance_date", date);
      failure = deleteError ? deleteError.message : null;
    }

    if (failure) {
      setRecords(before);
      setError(failure);
    }
    setBusyDate(null);
  }

  return (
    <div className="card">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div>
          <p className="text-xs text-slate-500">Present (all time)</p>
          <p className="text-lg font-bold" style={{ color: "#15803d" }}>{stats.present}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Absent (all time)</p>
          <p className="text-lg font-bold" style={{ color: "#b91c1c" }}>{stats.absent}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Attendance (all time)</p>
          <p className="text-lg font-bold">{percent(stats.present, stats.absent)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">This month</p>
          <p className="text-lg font-bold">
            {percent(stats.monthPresent, stats.monthAbsent)}{" "}
            <span className="text-xs font-normal text-slate-500">
              ({stats.monthPresent}P / {stats.monthAbsent}A)
            </span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <button
          type="button"
          onClick={() => setAnchor(addDaysIso(monthGridStart(anchor), -1))}
          className="btn-secondary text-xs px-2 py-1"
          aria-label="Previous month"
        >
          &larr;
        </button>
        <p className="font-bold">{monthLabel(anchor)}</p>
        <button
          type="button"
          onClick={() => setAnchor(addDaysIso(start, 42))}
          className="btn-secondary text-xs px-2 py-1"
          aria-label="Next month"
        >
          &rarr;
        </button>
        <button type="button" onClick={() => setAnchor(todayIso)} className="btn-secondary text-xs px-2 py-1">
          Today
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-slate-500 mb-1.5">
        {WEEKDAYS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5 mb-4">
        {days.map((date) => {
          const status = records[date];
          const style = status ? STYLE[status] : STYLE.none;
          const inMonth = date.startsWith(monthPrefix);
          const isToday = date === todayIso;
          return (
            <div
              key={date}
              role={canEdit ? "button" : undefined}
              tabIndex={canEdit ? 0 : undefined}
              onClick={canEdit ? () => cycle(date) : undefined}
              onKeyDown={
                canEdit
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        cycle(date);
                      }
                    }
                  : undefined
              }
              className={`rounded-lg p-1.5 min-h-[56px] sm:min-h-[76px] flex flex-col justify-between transition ${
                canEdit ? "cursor-pointer" : ""
              } ${inMonth ? "" : "opacity-40"} ${isToday ? "ring-2 ring-brand-500" : ""}`}
              style={{
                backgroundColor: style.bg,
                color: style.text,
                border: `1px solid ${style.border}`,
              }}
              title={`${date}${status ? ` - ${status === "present" ? "Present" : "Absent"}` : " - Not marked"}`}
            >
              <span className="text-xs font-bold leading-none">{Number(date.slice(8, 10))}</span>
              <span className="text-[10px] font-semibold leading-none hidden sm:block">
                {status === "present" ? "Present" : status === "absent" ? "Absent" : ""}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: STYLE.none.bg, border: `1px solid ${STYLE.none.border}` }} />
          Not marked
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: STYLE.present.bg, border: `1px solid ${STYLE.present.border}` }} />
          Present
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: STYLE.absent.bg, border: `1px solid ${STYLE.absent.border}` }} />
          Absent
        </span>
      </div>

      {canEdit ? (
        <p className="text-xs text-slate-500 mt-3">
          Click a day to mark it: first click = Present (green), second click = Absent (red), third click clears it
          (white).
        </p>
      ) : (
        <p className="text-xs text-slate-500 mt-3">Your mentor marks attendance. This view is read-only.</p>
      )}
      {error && <p className="text-xs text-red-400 mt-2">Couldn&apos;t save: {error}</p>}
    </div>
  );
}
