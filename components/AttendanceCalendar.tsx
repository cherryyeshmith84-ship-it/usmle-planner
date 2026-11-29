"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { addDaysIso, monthGridStart } from "@/lib/plannerCalendar";

export type AttendanceStatus = "present" | "absent";
export interface AttendanceRecord {
  attendance_date: string;
  status: AttendanceStatus;
  reason?: string | null;
}

type Entry = { status: AttendanceStatus; reason: string | null };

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

function usDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${m}/${d}/${y}`;
}

function percent(present: number, absent: number): string {
  const total = present + absent;
  return total === 0 ? "-" : `${Math.round((present / total) * 100)}%`;
}

/**
 * Attendance calendar. Every day box is white until a mentor/admin marks it:
 * green = present, red = absent (a reason is required for absent). Click a
 * day to open it below: mentors/admins (canEdit) can mark Present, Absent
 * (with reason) or Clear; students and viewers see the status and reason
 * read-only.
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
  const [records, setRecords] = useState<Record<string, Entry>>(() => {
    const map: Record<string, Entry> = {};
    for (const r of initialRecords) map[r.attendance_date] = { status: r.status, reason: r.reason ?? null };
    return map;
  });
  const [anchor, setAnchor] = useState(todayIso);
  const [selected, setSelected] = useState(todayIso);
  const [askReason, setAskReason] = useState(false);
  const [reasonText, setReasonText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Always load the latest records (including the absent reasons) on open.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const supabase = createClient();
      const { data } = await supabase
        .from("student_attendance")
        .select("attendance_date, status, reason")
        .eq("student_id", studentId);
      if (cancelled || !data) return;
      const map: Record<string, Entry> = {};
      for (const r of data as AttendanceRecord[]) map[r.attendance_date] = { status: r.status, reason: r.reason ?? null };
      setRecords(map);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  useEffect(() => {
    setAskReason(false);
    setReasonText(records[selected]?.reason ?? "");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const start = monthGridStart(anchor);
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => addDaysIso(start, i)), [start]);
  const monthPrefix = anchor.slice(0, 7);

  const stats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let monthPresent = 0;
    let monthAbsent = 0;
    for (const [date, entry] of Object.entries(records)) {
      const inMonth = date.startsWith(monthPrefix);
      if (entry.status === "present") {
        present++;
        if (inMonth) monthPresent++;
      } else {
        absent++;
        if (inMonth) monthAbsent++;
      }
    }
    return { present, absent, monthPresent, monthAbsent };
  }, [records, monthPrefix]);

  async function save(status: AttendanceStatus | null, reason: string | null) {
    if (!canEdit || saving) return;
    const date = selected;
    const before = records;
    setSaving(true);
    setError(null);
    setRecords((prev) => {
      const copy = { ...prev };
      if (status) copy[date] = { status, reason };
      else delete copy[date];
      return copy;
    });

    const supabase = createClient();
    let failure: string | null = null;
    if (status) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { error: upsertError } = await supabase.from("student_attendance").upsert(
        {
          student_id: studentId,
          attendance_date: date,
          status,
          reason: status === "absent" ? reason : null,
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
    } else {
      setAskReason(false);
    }
    setSaving(false);
  }

  function saveAbsent() {
    const reason = reasonText.trim();
    if (!reason) {
      setError("Please enter the reason for the absence.");
      return;
    }
    save("absent", reason);
  }

  const selectedEntry = records[selected];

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
        <button
          type="button"
          onClick={() => {
            setAnchor(todayIso);
            setSelected(todayIso);
          }}
          className="btn-secondary text-xs px-2 py-1"
        >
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
          const entry = records[date];
          const style = entry ? STYLE[entry.status] : STYLE.none;
          const inMonth = date.startsWith(monthPrefix);
          const isToday = date === todayIso;
          const isSelected = date === selected;
          return (
            <div
              key={date}
              role="button"
              tabIndex={0}
              onClick={() => setSelected(date)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelected(date);
                }
              }}
              className={`rounded-lg p-1.5 min-h-[56px] sm:min-h-[76px] flex flex-col justify-between cursor-pointer transition ${
                inMonth ? "" : "opacity-40"
              } ${isSelected ? "ring-2 ring-brand-400" : isToday ? "ring-2 ring-brand-500" : ""}`}
              style={{
                backgroundColor: style.bg,
                color: style.text,
                border: `1px solid ${style.border}`,
              }}
              title={`${usDate(date)}${
                entry ? ` - ${entry.status === "present" ? "Present" : `Absent: ${entry.reason ?? ""}`}` : " - Not marked"
              }`}
            >
              <span className="text-xs font-bold leading-none">{Number(date.slice(8, 10))}</span>
              <span className="text-[10px] font-semibold leading-none hidden sm:block">
                {entry ? (entry.status === "present" ? "Present" : "Absent") : ""}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 mb-5">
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

      {/* Selected day */}
      <div className="border-t border-slate-800 pt-4">
        <p className="font-bold mb-1">{usDate(selected)}</p>
        <p className="text-sm mb-3">
          {selectedEntry ? (
            selectedEntry.status === "present" ? (
              <span style={{ color: "#15803d" }} className="font-semibold">Present</span>
            ) : (
              <>
                <span style={{ color: "#b91c1c" }} className="font-semibold">Absent</span>
                <span className="text-slate-400"> - Reason: {selectedEntry.reason || "not given"}</span>
              </>
            )
          ) : (
            <span className="text-slate-500">Not marked</span>
          )}
        </p>

        {canEdit ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => save("present", null)}
                className="text-sm font-semibold rounded-lg px-4 py-2"
                style={{ backgroundColor: "#bbf7d0", color: "#14532d", border: "1px solid #4ade80" }}
              >
                Present
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setAskReason(true);
                  setError(null);
                }}
                className="text-sm font-semibold rounded-lg px-4 py-2"
                style={{ backgroundColor: "#fecaca", color: "#7f1d1d", border: "1px solid #f87171" }}
              >
                Absent
              </button>
              {selectedEntry && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => save(null, null)}
                  className="btn-secondary text-sm"
                >
                  Clear
                </button>
              )}
            </div>
            {(askReason || selectedEntry?.status === "absent") && (
              <div className="space-y-2">
                <label className="label">Reason for absence (required)</label>
                <input
                  className="input"
                  placeholder="e.g. Sick, family emergency, no show"
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                />
                <button type="button" disabled={saving} onClick={saveAbsent} className="btn-primary text-sm">
                  {saving ? "Saving..." : "Save as absent"}
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Your mentor marks attendance. This view is read-only.</p>
        )}
        {error && <p className="text-xs text-red-400 mt-2">{error}</p>}
      </div>
    </div>
  );
}
