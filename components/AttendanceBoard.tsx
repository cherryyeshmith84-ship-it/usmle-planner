"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { addDaysIso } from "@/lib/plannerCalendar";

export interface BoardStudent {
  id: string;
  full_name: string | null;
  email: string | null;
}

type Status = "present" | "absent";
type Entry = { status: Status; reason: string | null };
// student id -> date (YYYY-MM-DD) -> entry, for the week being shown
type WeekRecords = Record<string, Record<string, Entry>>;

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

const STYLE = {
  present: { bg: "#bbf7d0", text: "#14532d", border: "#4ade80" },
  absent: { bg: "#fecaca", text: "#7f1d1d", border: "#f87171" },
  none: { bg: "#ffffff", text: "#0f172a", border: "rgba(15, 23, 42, 0.18)" },
};

function usDate(date: string): string {
  const [y, m, d] = date.split("-");
  return y && m && d ? `${m}/${d}/${y}` : date;
}

/** Monday of the week containing the given date. */
function mondayOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0 = Sunday
  dt.setUTCDate(dt.getUTCDate() + (dow === 0 ? -6 : 1 - dow));
  return dt.toISOString().slice(0, 10);
}

/**
 * Mentor / admin attendance dashboard: every @martinus.edu student on one
 * page for the chosen day. Each student's row stays white; only the little
 * Mon-Sun boxes change colour (green = present, red = absent, white = not
 * marked). Absent asks for a reason.
 */
export default function AttendanceBoard({
  students,
  initialDate,
}: {
  students: BoardStudent[];
  initialDate: string;
}) {
  const [date, setDate] = useState(initialDate);
  const [records, setRecords] = useState<WeekRecords>({});
  const [loading, setLoading] = useState(true);
  const [asking, setAsking] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const weekStart = mondayOf(date);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysIso(weekStart, i)), [weekStart]);

  // Load the whole week for every student (only refetches when the week
  // changes, not when you pick another day inside the same week).
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      const supabase = createClient();
      const ids = students.map((s) => s.id);
      const { data, error: loadError } = ids.length
        ? await supabase
            .from("student_attendance")
            .select("student_id, attendance_date, status, reason")
            .gte("attendance_date", weekStart)
            .lte("attendance_date", addDaysIso(weekStart, 6))
            .in("student_id", ids)
        : { data: [], error: null };
      if (cancelled) return;
      if (loadError) setError(loadError.message);
      const map: WeekRecords = {};
      for (const r of (data ?? []) as {
        student_id: string;
        attendance_date: string;
        status: Status;
        reason: string | null;
      }[]) {
        if (!map[r.student_id]) map[r.student_id] = {};
        map[r.student_id][r.attendance_date] = { status: r.status, reason: r.reason };
      }
      setRecords(map);
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [weekStart, students]);

  // Picking another day clears any half-typed reasons.
  useEffect(() => {
    setAsking({});
    setDrafts({});
    setError(null);
  }, [date]);

  async function save(studentId: string, status: Status | null, reason: string | null) {
    if (savingId) return;
    const before = records;
    setSavingId(studentId);
    setError(null);
    setRecords((prev) => {
      const student = { ...(prev[studentId] ?? {}) };
      if (status) student[date] = { status, reason };
      else delete student[date];
      return { ...prev, [studentId]: student };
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
      setAsking((prev) => ({ ...prev, [studentId]: false }));
    }
    setSavingId(null);
  }

  function saveAbsent(studentId: string) {
    const reason = (drafts[studentId] ?? records[studentId]?.[date]?.reason ?? "").trim();
    if (!reason) {
      setError("Please enter the reason for the absence.");
      return;
    }
    save(studentId, "absent", reason);
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) => (s.full_name ?? "").toLowerCase().includes(q) || (s.email ?? "").toLowerCase().includes(q)
    );
  }, [students, query]);

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    for (const s of students) {
      const e = records[s.id]?.[date];
      if (e?.status === "present") present++;
      else if (e?.status === "absent") absent++;
    }
    return { present, absent, unmarked: students.length - present - absent };
  }, [students, records, date]);

  return (
    <div>
      <div className="card mb-4 flex flex-wrap items-end gap-4">
        <div>
          <label className="label">Date</label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDate(addDaysIso(date, -1))}
              className="btn-secondary text-xs px-2 py-2"
              aria-label="Previous day"
            >
              &larr;
            </button>
            <input type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <button
              type="button"
              onClick={() => setDate(addDaysIso(date, 1))}
              className="btn-secondary text-xs px-2 py-2"
              aria-label="Next day"
            >
              &rarr;
            </button>
            <button type="button" onClick={() => setDate(initialDate)} className="btn-secondary text-xs px-2 py-2">
              Today
            </button>
          </div>
        </div>
        <div className="flex-1 min-w-[180px]">
          <label className="label">Search student</label>
          <input
            className="input"
            placeholder="Name or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-4 text-sm">
          <span><b style={{ color: "#15803d" }}>{counts.present}</b> present</span>
          <span><b style={{ color: "#b91c1c" }}>{counts.absent}</b> absent</span>
          <span><b>{counts.unmarked}</b> not marked</span>
        </div>
      </div>

      <p className="text-sm text-slate-400 mb-3">
        Attendance for <b>{usDate(date)}</b> (week of {usDate(weekStart)}). Mark Present or Absent for the selected
        day and its small box turns green or red. Absent asks for a reason. Click a small day box to jump to that
        day.
      </p>
      {error && <p className="text-sm text-red-400 mb-3">{error}</p>}

      {students.length === 0 ? (
        <div className="card">
          <p className="text-sm text-slate-400">No @martinus.edu students found.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((s) => {
            const week = records[s.id] ?? {};
            const entry = week[date];
            const showReason = asking[s.id] || entry?.status === "absent";
            let weekPresent = 0;
            let weekAbsent = 0;
            for (const day of weekDays) {
              if (week[day]?.status === "present") weekPresent++;
              else if (week[day]?.status === "absent") weekAbsent++;
            }
            return (
              <div
                key={s.id}
                className="rounded-xl px-4 py-3"
                style={{
                  backgroundColor: STYLE.none.bg,
                  color: STYLE.none.text,
                  border: `1px solid ${STYLE.none.border}`,
                  opacity: loading ? 0.6 : 1,
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{s.full_name || "Student"}</p>
                    <p className="text-xs truncate" style={{ opacity: 0.75 }}>{s.email}</p>
                  </div>

                  {/* This week: one little box per day - these are the only
                      parts that change colour. */}
                  <div>
                    <div className="flex items-center gap-1">
                      {weekDays.map((day, i) => {
                        const e = week[day];
                        const boxStyle = e ? STYLE[e.status] : STYLE.none;
                        const isSelected = day === date;
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => setDate(day)}
                            title={`${usDate(day)} - ${
                              e ? (e.status === "present" ? "Present" : `Absent: ${e.reason ?? ""}`) : "Not marked"
                            }`}
                            className="flex flex-col items-center gap-0.5"
                          >
                            <span className="text-[9px] font-semibold leading-none" style={{ opacity: 0.7 }}>
                              {DAY_LETTERS[i]}
                            </span>
                            <span
                              className="block w-6 h-6 rounded-md"
                              style={{
                                backgroundColor: boxStyle.bg,
                                border: `2px solid ${isSelected ? "#0f172a" : boxStyle.border}`,
                              }}
                            />
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10px] mt-1 text-center" style={{ opacity: 0.75 }}>
                      Week: {weekPresent}P / {weekAbsent}A
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingId === s.id}
                      onClick={() => save(s.id, "present", null)}
                      className="text-sm font-semibold rounded-lg px-3 py-1.5"
                      style={{
                        backgroundColor: entry?.status === "present" ? "#15803d" : "#ffffff",
                        color: entry?.status === "present" ? "#ffffff" : "#14532d",
                        border: "1px solid #4ade80",
                      }}
                    >
                      Present
                    </button>
                    <button
                      type="button"
                      disabled={savingId === s.id}
                      onClick={() => {
                        setAsking((prev) => ({ ...prev, [s.id]: true }));
                        setError(null);
                      }}
                      className="text-sm font-semibold rounded-lg px-3 py-1.5"
                      style={{
                        backgroundColor: entry?.status === "absent" ? "#b91c1c" : "#ffffff",
                        color: entry?.status === "absent" ? "#ffffff" : "#7f1d1d",
                        border: "1px solid #f87171",
                      }}
                    >
                      Absent
                    </button>
                    {entry && (
                      <button
                        type="button"
                        disabled={savingId === s.id}
                        onClick={() => save(s.id, null, null)}
                        className="text-xs font-medium underline"
                        style={{ color: STYLE.none.text }}
                      >
                        Clear
                      </button>
                    )}
                    <Link
                      href={`/mentorship/student/${s.id}`}
                      className="text-xs font-semibold underline"
                      style={{ color: STYLE.none.text }}
                    >
                      Open
                    </Link>
                  </div>
                </div>

                {showReason && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      className="input flex-1 min-w-[200px]"
                      placeholder="Reason for absence (required)"
                      value={drafts[s.id] ?? entry?.reason ?? ""}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      disabled={savingId === s.id}
                      onClick={() => saveAbsent(s.id)}
                      className="btn-primary text-sm"
                    >
                      {savingId === s.id ? "Saving..." : "Save absent"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
