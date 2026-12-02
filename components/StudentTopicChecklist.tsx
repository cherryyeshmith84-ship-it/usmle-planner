"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { STEP1_SUBJECTS, STEP1_SYSTEMS } from "@/lib/qbankTypes";

export type ChecklistResource = "uworld" | "boards_and_beyond" | "amboss" | "mehlman";
type StoredResource = ChecklistResource | "self_assessments";
type Category = "system" | "subject" | "assessment";

export interface TopicChecklistRow {
  resource: StoredResource;
  category: Category;
  topic: string;
  completed: boolean;
}

const RESOURCES: { id: ChecklistResource; label: string }[] = [
  { id: "uworld", label: "UWorld" },
  { id: "boards_and_beyond", label: "Boards and Beyond" },
  { id: "amboss", label: "Amboss" },
  { id: "mehlman", label: "Mehlman" },
];

// Extra systems that are in the question-bank sheets but not in the main
// STEP1_SYSTEMS list. They are shown after the normal systems on every tab.
// (Kept here, not in lib/qbankTypes, so the score-report AI prompt - which
// refers to systems by list position - is not affected.)
const EXTRA_SYSTEMS = ["Ophthalmology", "ENT", "Poisoning & Toxicology", "Human Development"] as const;

// Number of questions each resource has per system / discipline, copied from
// the "Mehlman" sheet (UWorld = UWorld column, Amboss = Amboss-2838 column,
// Mehlman = "MM questions" column). A missing entry means there is no number
// for it, so nothing is shown. Boards and Beyond has no numbers yet.
type Counts = Record<string, number>;
const SYSTEM_COUNTS: Record<ChecklistResource, Counts> = {
  uworld: {
    "Nervous System & Special Senses": 402,
    "Biostatistics & Epidemiology/Population Health": 120,
    "Blood & Lymphoreticular System": 231,
    "Cardiovascular System": 418,
    "Endocrine System": 199,
    "Female Reproductive System & Breast": 190,
    "Gastrointestinal System": 306,
    "Male Reproductive System": 190,
    "Multisystem Processes & Disorders": 24,
    "Musculoskeletal, Skin & Subcutaneous Tissue": 268, // msk 168 + dermat 100
    "Renal & Urinary System": 225,
    "Respiratory System": 264,
    "Social Sciences (Ethics/Legal/Communication)": 108,
    Psychiatry: 180,
    Ophthalmology: 31,
    ENT: 40,
    "Poisoning & Toxicology": 32,
  },
  amboss: {
    "Nervous System & Special Senses": 358,
    "Biostatistics & Epidemiology/Population Health": 104,
    "Blood & Lymphoreticular System": 193,
    "Cardiovascular System": 274,
    "Endocrine System": 171,
    "Female Reproductive System & Breast": 204,
    "Gastrointestinal System": 264,
    "Male Reproductive System": 204,
    "Multisystem Processes & Disorders": 283,
    "Musculoskeletal, Skin & Subcutaneous Tissue": 282, // msk 154 + dermat 128
    "Renal & Urinary System": 160,
    "Respiratory System": 200,
    "Social Sciences (Ethics/Legal/Communication)": 65,
    Psychiatry: 102,
    "Human Development": 22,
  },
  mehlman: {
    "Nervous System & Special Senses": 370,
    "Biostatistics & Epidemiology/Population Health": 179,
    "Blood & Lymphoreticular System": 259,
    "Cardiovascular System": 344,
    "Endocrine System": 349,
    "Female Reproductive System & Breast": 255,
    "Gastrointestinal System": 231,
    "Male Reproductive System": 255,
    "Musculoskeletal, Skin & Subcutaneous Tissue": 404, // msk 271 + dermat 133
    "Renal & Urinary System": 218,
    "Respiratory System": 264,
    "Social Sciences (Ethics/Legal/Communication)": 55,
    Psychiatry: 186,
    Ophthalmology: 88,
    ENT: 66,
    "Poisoning & Toxicology": 47,
  },
  boards_and_beyond: {},
};

const SUBJECT_COUNTS: Record<ChecklistResource, Counts> = {
  uworld: {
    "Biochemistry & Nutrition": 65,
    "Biostatistics & Epidemiology": 120,
    Genetics: 62,
    Immunology: 108,
    Microbiology: 302,
    Pathology: 39,
    Pharmacology: 45,
    "Social Sciences (Ethics/Legal/Communication)": 108,
  },
  amboss: {
    "Biostatistics & Epidemiology": 104,
    Immunology: 156,
    "Social Sciences (Ethics/Legal/Communication)": 65,
  },
  mehlman: {
    "Biochemistry & Nutrition": 289,
    "Biostatistics & Epidemiology": 179,
    Genetics: 255,
    Immunology: 278,
    Microbiology: 269,
    Pathology: 137,
    Pharmacology: 438,
    "Social Sciences (Ethics/Legal/Communication)": 55,
  },
  boards_and_beyond: {},
};

// The sheet has one combined "obg/repro" number, so it is shown on both the
// female and male reproductive rows (marked with *).
const SHARED_REPRO = new Set(["Female Reproductive System & Breast", "Male Reproductive System"]);

// Self-assessment exams to tick off once taken. Independent of the resource
// tabs above (stored under resource "self_assessments", category
// "assessment"). Topic names are saved as-is, so don't rename them casually.
const nbmeForms = Array.from({ length: 14 }, (_, i) => `NBME ${21 + i}`); // NBME 21-34
const ASSESSMENT_GROUPS: { label: string; items: string[] }[] = [
  { label: "NBME", items: nbmeForms },
  { label: "UWorld Self-Assessments (UWSA)", items: ["UWSA 1", "UWSA 2", "UWSA 3"] },
  { label: "Mehlman", items: ["Mehlman 1", "Mehlman 2"] },
  { label: "Amboss", items: ["Amboss Self-Assessment"] },
  { label: "Free 120", items: ["Free 120 - 2021", "Free 120 - 2022", "Free 120 - 2024", "Free 120 - 2026"] },
];

/**
 * "Systems & Disciplines Covered" checklist on a student's Overview tab, plus
 * a "Self Assessments" checklist (NBME 21-34, UWSA 1-3, Mehlman 1-2, Amboss,
 * Free 120 2021/2022/2024/2026). Systems/Disciplines are one checklist per
 * resource tab, with the number of questions that resource has for each one
 * shown beside it; self-assessments are a single list shared across tabs.
 *
 * Each checkbox writes straight to student_topic_checklist on click (upsert
 * on student_id, resource, category, topic). Also rendered read-only on the
 * student's own Analysis page (readOnly=true).
 */
export default function StudentTopicChecklist({
  studentId,
  mentorId,
  initialRows,
  readOnly = false,
}: {
  studentId: string;
  mentorId?: string;
  initialRows: TopicChecklistRow[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [activeResource, setActiveResource] = useState<ChecklistResource>("uworld");
  const [completed, setCompleted] = useState<Set<string>>(
    () =>
      new Set(
        initialRows.filter((r) => r.completed).map((r) => `${r.resource}:${r.category}:${r.topic}`)
      )
  );
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function key(resource: StoredResource, category: Category, topic: string) {
    return `${resource}:${category}:${topic}`;
  }

  async function toggle(resource: StoredResource, category: Category, topic: string) {
    if (readOnly || !mentorId) return;
    const k = key(resource, category, topic);
    const wasCompleted = completed.has(k);
    setCompleted((prev) => {
      const next = new Set(prev);
      if (wasCompleted) next.delete(k);
      else next.add(k);
      return next;
    });
    setSavingKey(k);
    setError(null);
    const supabase = createClient();
    const { error: upsertError } = await supabase.from("student_topic_checklist").upsert(
      {
        student_id: studentId,
        mentor_id: mentorId,
        resource,
        category,
        topic,
        completed: !wasCompleted,
        completed_at: !wasCompleted ? new Date().toISOString() : null,
      },
      { onConflict: "student_id,resource,category,topic" }
    );
    setSavingKey(null);
    if (upsertError) {
      setError(upsertError.message);
      setCompleted((prev) => {
        const next = new Set(prev);
        if (wasCompleted) next.add(k);
        else next.delete(k);
        return next;
      });
      return;
    }
    router.refresh();
  }

  function renderBoxes(
    resource: StoredResource,
    category: Category,
    topics: readonly string[],
    counts?: Counts
  ) {
    return (
      <div className="grid sm:grid-cols-2 gap-1.5">
        {topics.map((topic) => {
          const k = key(resource, category, topic);
          const n = counts?.[topic];
          return (
            <label key={topic} className={`flex items-center gap-2 text-sm ${readOnly ? "" : "cursor-pointer"}`}>
              <input
                type="checkbox"
                checked={completed.has(k)}
                disabled={readOnly || savingKey === k}
                onChange={() => toggle(resource, category, topic)}
                className="w-4 h-4 shrink-0"
              />
              <span className={completed.has(k) ? "text-slate-300" : "text-slate-400"}>{topic}</span>
              {n !== undefined && (
                <span className="ml-auto shrink-0 text-xs font-semibold text-slate-500">
                  {n} Qs{category === "system" && SHARED_REPRO.has(topic) ? "*" : ""}
                </span>
              )}
            </label>
          );
        })}
      </div>
    );
  }

  function renderGroup(label: string, category: "system" | "subject", topics: readonly string[]) {
    const doneCount = topics.filter((t) => completed.has(key(activeResource, category, t))).length;
    const counts = (category === "system" ? SYSTEM_COUNTS : SUBJECT_COUNTS)[activeResource];
    const hasShared = category === "system" && topics.some((t) => SHARED_REPRO.has(t) && counts[t] !== undefined);
    return (
      <div>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
          {label} <span className="normal-case text-slate-600">({doneCount}/{topics.length} covered)</span>
        </p>
        {renderBoxes(activeResource, category, topics, counts)}
        {hasShared && (
          <p className="text-xs text-slate-600 mt-2">* One combined number for male and female reproductive.</p>
        )}
      </div>
    );
  }

  const allSystems: readonly string[] = [...STEP1_SYSTEMS, ...EXTRA_SYSTEMS];
  const noCounts = Object.keys(SYSTEM_COUNTS[activeResource]).length === 0;

  const allAssessments = ASSESSMENT_GROUPS.flatMap((g) => g.items);
  const assessmentsDone = allAssessments.filter((t) => completed.has(key("self_assessments", "assessment", t))).length;

  return (
    <div className="card space-y-5">
      <div>
        <p className="text-sm font-semibold">Systems &amp; Disciplines Covered</p>
        <p className="text-xs text-slate-500 mt-1">
          {readOnly
            ? "Your mentor checks these off as you cover them together, one tab per resource - separate from how well you're scoring (see your performance charts above for that). The number beside each is how many questions that resource has."
            : "Check off each system and discipline as you work through it with this student, one tab per resource - separate from how well they're scoring (see the Analysis tab for that). The number beside each is how many questions that resource has."}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-slate-800 -mb-1 pb-3">
        {RESOURCES.map((r) => {
          const isActive = r.id === activeResource;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setActiveResource(r.id)}
              className={`text-xs font-semibold px-3 py-1.5 rounded-full transition ${
                isActive
                  ? "bg-brand-900/40 text-brand-300"
                  : "bg-slate-900 text-slate-500 hover:text-slate-300"
              }`}
            >
              {r.label}
            </button>
          );
        })}
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}
      {noCounts && <p className="text-xs text-slate-600">No question counts added for this resource yet.</p>}
      {renderGroup("Systems", "system", allSystems)}
      {renderGroup("Disciplines", "subject", STEP1_SUBJECTS)}

      <div className="border-t border-slate-800 pt-5 space-y-4">
        <div>
          <p className="text-sm font-semibold">
            Self Assessments{" "}
            <span className="text-xs font-normal text-slate-600">
              ({assessmentsDone}/{allAssessments.length} taken)
            </span>
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {readOnly
              ? "Self-assessments your mentor has marked as taken."
              : "Tick each self-assessment once the student has taken it."}
          </p>
        </div>
        {ASSESSMENT_GROUPS.map((g) => (
          <div key={g.label}>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{g.label}</p>
            {renderBoxes("self_assessments", "assessment", g.items)}
          </div>
        ))}
      </div>
    </div>
  );
}
