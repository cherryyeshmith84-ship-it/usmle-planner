"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export interface BoardStudent {
  id: string;
  full_name: string | null;
  email: string | null;
}

type Status = "present" | "absent";
type Entry = { status: Status; reason: string | null };

const STYLE = {
  present: { bg: "#bbf7d0", text: "#14532d", border: "#4ade80" },
  absent: { bg: "#fecaca", text: "#7f1d1d", border: "#f87171" },
  none: { bg: "#ffffff", text: "#0f172a", border: "rgba(15, 23, 42, 0.18)" },
};

function usDate(date: string): string {
  const [y, m, d] = date.split("-");
  return y && m && d ? `${m}/${d}/${y}` : date;
}

/**
 * Mentor / admin attendance dashboard: every @martinus.edu student on one
 * page for the chosen day. Present turns the row green; Absent asks for a
 * reason and turns it red; untouched rows stay white.
 */
export default function AttendanceBoard({
  students,
  initialDate,
}: {
  students: BoardStudent[];
  initialDate: string;
}) {
  const [date, setDate] = useState(initialDate);
  const [records, setRecords] = useState<Record<string, Entry>>({});
  const [loading, setLoading] = useState(true);
  const [asking, setAsking] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setAsking({});
      setError(null);
      const supabase = createClient();
      const ids = students.map((s) => s.id);
      const { data, error: loadError } = ids.length
        ? await supabase
            .from("student_attendance")
            .select("student_id, status, reason")
            .eq("attendance_date", date)
            .in("student_id", ids)
        : { data: [], error: null };
      if (cancelled) return;
      if (loadError) setError(loadError.message);
      const map: Record<string, Entry> = {};
      const nextDrafts: Record<string, string> = {};
      for (const r of (data ?? []) as { student_id: string; status: Status; reason: string | null }[]) {
        map[r.student_id] = { status: r.status, reason: r.reason };
        if (r.reason) nextDrafts[r.student_id] = r.reason;
      }
      setRecords(map);
      setDrafts(nextDrafts);
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [date, students]);

  async function save(studentId: string, status: Status | null, reason: string | null) {
    if (savingId) return;
    const before = records;
    setSavingId(studentId);
    setError(null);
    setRecords((prev) => {
      const copy = { ...prev };
      if (status) copy[studentId] = { status, reason };
      else delete copy[studentId];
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
      setAsking((prev) => ({ ...prev, [studentId]: false }));
    }
    setSavingId(null);
  }

  function saveAbsent(studentId: string) {
    const reason = (drafts[studentId] ?? "").trim();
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
      const e = records[s.id];
      if (e?.status === "present") present++;
      else if (e?.status === "absent") absent++;
    }
    return { present, absent, unmarked: students.length - present - absent };
  }, [students, records]);

  return (
    <div>
      <div className="card mb-4 flex flex-wrap items-end gap-4">
        <div>
          <label className="label">Date</label>
          <input type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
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
        Attendance for <b>{usDate(date)}</b>. Present turns the box green. Absent asks for a reason and turns it red.
      </p>
      {error && <p className="text-sm text-red-400 mb-3">{error}</p>}

      {students.length === 0 ? (
        <div className="card">
          <p className="text-sm text-slate-400">No @martinus.edu students found.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((s) => {
            const entry = records[s.id];
            const style = entry ? STYLE[entry.status] : STYLE.none;
            const showReason = asking[s.id] || entry?.status === "absent";
            return (
              <div
                key={s.id}
                className="rounded-xl px-4 py-3"
                style={{
                  backgroundColor: style.bg,
                  color: style.text,
                  border: `1px solid ${style.border}`,
                  opacity: loading ? 0.6 : 1,
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{s.full_name || "Student"}</p>
                    <p className="text-xs truncate" style={{ opacity: 0.75 }}>{s.email}</p>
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
                        style={{ color: style.text }}
                      >
                        Clear
                      </button>
                    )}
                    <Link
                      href={`/mentorship/student/${s.id}`}
                      className="text-xs font-semibold underline"
                      style={{ color: style.text }}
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
                      value={drafts[s.id] ?? ""}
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
