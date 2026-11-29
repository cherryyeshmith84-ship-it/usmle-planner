import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Mentor } from "@/lib/mentors";
import { findMentorByEmail } from "@/lib/mentors";
import { getContentPublished } from "@/lib/platformSettings";
import { easternDateStringNow } from "@/lib/timezone";
import AppShell from "@/components/AppShell";
import AttendanceBoard, { type BoardStudent } from "@/components/AttendanceBoard";

export const dynamic = "force-dynamic";

/**
 * Attendance dashboard for mentors and admins: all @martinus.edu students on
 * one page. A mentor sees their own students (main mentor or co-mentor); an
 * admin sees every @martinus.edu student.
 */
export default async function MentorAttendancePage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profileData } = await supabase
    .from("profiles")
    .select("is_admin, full_name")
    .eq("id", user.id)
    .single();
  const isAdmin = !!profileData?.is_admin;

  const { data: mentorsData } = await supabase.from("mentors").select("*").eq("active", true);
  const myMentor = findMentorByEmail((mentorsData ?? []) as Mentor[], user.email);
  if (!isAdmin && !myMentor) redirect("/mentorship");

  const contentPublished = isAdmin ? true : await getContentPublished(supabase);

  const { data: studentRows } = await supabase
    .from("profiles")
    .select("id, full_name, email, mentor_email")
    .ilike("email", "%@martinus.edu")
    .order("full_name", { ascending: true });
  let students = (studentRows ?? []) as (BoardStudent & { mentor_email: string | null })[];

  if (!isAdmin && myMentor) {
    const { data: coRows } = await supabase
      .from("student_co_mentors")
      .select("student_id")
      .eq("mentor_id", myMentor.id);
    const coIds = new Set(((coRows ?? []) as { student_id: string }[]).map((r) => r.student_id));
    const myEmail = myMentor.email.toLowerCase();
    students = students.filter(
      (s) => (s.mentor_email ?? "").toLowerCase() === myEmail || coIds.has(s.id)
    );
  }

  const board: BoardStudent[] = students.map((s) => ({ id: s.id, full_name: s.full_name, email: s.email }));

  return (
    <AppShell isAdmin={profileData?.is_admin} userName={profileData?.full_name} contentPublished={contentPublished}>
      <main className="flex-1 px-6 py-8 w-full">
        <h1 className="text-xl font-bold mb-1">Attendance</h1>
        <p className="text-sm text-slate-400 mb-6">
          {isAdmin ? "All @martinus.edu students." : "Your @martinus.edu students."} Students and viewers can see
          attendance but cannot change it.
        </p>
        <AttendanceBoard students={board} initialDate={easternDateStringNow()} />
      </main>
    </AppShell>
  );
}
