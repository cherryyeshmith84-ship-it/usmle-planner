import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getContentPublished } from "@/lib/platformSettings";
import { easternDateStringNow } from "@/lib/timezone";
import AppShell from "@/components/AppShell";
import AttendanceCalendar, { type AttendanceRecord } from "@/components/AttendanceCalendar";

export const dynamic = "force-dynamic";

/**
 * Attendance for students with a @martinus.edu email. Read-only for the
 * student: only their mentor or an admin can mark Present / Absent.
 */
export default async function AttendancePage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profileData } = await supabase
    .from("profiles")
    .select("is_admin, full_name, email")
    .eq("id", user.id)
    .single();

  const email = (profileData?.email ?? user.email ?? "").toLowerCase();
  if (!email.endsWith("@martinus.edu")) redirect("/dashboard");

  const contentPublished = profileData?.is_admin ? true : await getContentPublished(supabase);

  const { data } = await supabase
    .from("student_attendance")
    .select("attendance_date, status")
    .eq("student_id", user.id);
  const records = (data ?? []) as AttendanceRecord[];

  return (
    <AppShell isAdmin={profileData?.is_admin} userName={profileData?.full_name} contentPublished={contentPublished}>
      <main className="flex-1 px-6 py-8 w-full">
        <h1 className="text-xl font-bold mb-1">Attendance</h1>
        <p className="text-sm text-slate-400 mb-6">
          Green = present, red = absent, white = not marked yet. Your mentor updates this.
        </p>
        <AttendanceCalendar
          studentId={user.id}
          initialRecords={records}
          canEdit={false}
          todayIso={easternDateStringNow()}
        />
      </main>
    </AppShell>
  );
}
