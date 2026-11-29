import { requireAdmin } from "@/lib/adminGuard";
import { isMentorProfile, mentorEmailSet } from "@/lib/mentors";
import { easternDateStringNow } from "@/lib/timezone";
import AdminNav from "@/components/AdminNav";
import AttendanceBoard, { type BoardStudent } from "@/components/AttendanceBoard";

export const dynamic = "force-dynamic";

/**
 * Admin -> Attendance: every @martinus.edu STUDENT on one page, with the
 * Mon-Sun strip per student. Mentors, viewers and admins are never listed.
 * Admins can mark Present / Absent (reason required) for any student.
 */
export default async function AdminAttendancePage() {
  const { supabase } = await requireAdmin();

  const [profilesRes, mentorsRes, viewersRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, is_admin")
      .ilike("email", "%@martinus.edu")
      .order("full_name", { ascending: true }),
    supabase.from("mentors").select("email"),
    supabase.from("viewers").select("email"),
  ]);

  const mentorEmails = mentorEmailSet((mentorsRes.data ?? []) as { email: string }[]);
  const viewerEmails = new Set(
    ((viewersRes.data ?? []) as { email: string }[]).map((v) => v.email.trim().toLowerCase())
  );

  const students: BoardStudent[] = ((profilesRes.data ?? []) as (BoardStudent & { is_admin: boolean | null })[])
    .filter(
      (p) =>
        !p.is_admin &&
        !isMentorProfile(p.email, mentorEmails) &&
        !viewerEmails.has((p.email ?? "").trim().toLowerCase())
    )
    .map((p) => ({ id: p.id, full_name: p.full_name, email: p.email }));

  return (
    <div className="min-h-screen flex">
      <AdminNav />
      <main className="flex-1 px-6 py-8 w-full">
        <h1 className="text-xl font-bold mb-1">Attendance</h1>
        <p className="text-sm text-slate-400 mb-6">
          All @martinus.edu students ({students.length}). Mentors and viewers are not included. Students and viewers
          can see their attendance but cannot change it.
        </p>
        <AttendanceBoard students={students} initialDate={easternDateStringNow()} />
      </main>
    </div>
  );
}
