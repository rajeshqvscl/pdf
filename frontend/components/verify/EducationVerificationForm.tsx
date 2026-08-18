"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileCheck2,
  GraduationCap,
  Hash,
  Loader2,
  Mail,
  MailCheck,
  ShieldCheck,
  UploadCloud,
  User,
  X,
} from "lucide-react";

type Role = "student" | "educator" | "alumni";

const ROLES: { value: Role; label: string }[] = [
  { value: "student", label: "Student" },
  { value: "educator", label: "Educator / Faculty" },
  { value: "alumni", label: "Alumni" },
];

const YEAR_OPTIONS = ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year", "Graduated"];

type Status = "idle" | "submitting" | "submitted";

interface FormData {
  fullName: string;
  email: string;
  phone: string;
  role: Role;
  institution: string;
  program: string;
  enrollmentNo: string;
  year: string;
  proof: File | null;
  consent: boolean;
}

const INITIAL: FormData = {
  fullName: "",
  email: "",
  phone: "",
  role: "student",
  institution: "",
  program: "",
  enrollmentNo: "",
  year: YEAR_OPTIONS[0],
  proof: null,
  consent: false,
};

function inputCls(hasError: boolean) {
  return `w-full rounded-xl border bg-white/[0.03] px-3.5 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:bg-indigo-500/5 ${
    hasError
      ? "border-rose-500/50 focus:border-rose-400/70"
      : "border-white/10 focus:border-indigo-400/60"
  }`;
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return <p className="mt-1.5 text-[11px] font-medium text-rose-400">{msg}</p>;
}

function SectionHeading({
  icon: Icon,
  step,
  title,
  desc,
}: {
  icon: typeof User;
  step: string;
  title: string;
  desc: string;
}) {
  return (
    <div className="mb-6 flex items-start gap-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 to-cyan-400/20 text-indigo-300">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-indigo-400">Step {step}</p>
        <h2 className="mt-0.5 text-[15px] font-semibold text-white">{title}</h2>
        <p className="mt-0.5 text-xs text-slate-500">{desc}</p>
      </div>
    </div>
  );
}

export default function EducationVerificationForm() {
  const [form, setForm] = useState<FormData>(INITIAL);
  const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [referenceId] = useState(() =>
    `EDU-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
  );

  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const proofSizeOk = useMemo(() => (form.proof ? form.proof.size <= 10 * 1024 * 1024 : true), [form.proof]);

  function validate(): boolean {
    const next: Partial<Record<keyof FormData, string>> = {};
    if (form.fullName.trim().length < 3) next.fullName = "Please enter your full name";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = "Enter a valid email address";
    if (form.phone.trim() && !/^[+\d][\d\s-]{7,14}$/.test(form.phone.trim()))
      next.phone = "Enter a valid phone number";
    if (form.institution.trim().length < 3) next.institution = "Enter your institution name";
    if (form.program.trim().length < 2) next.program = "Enter your degree / program";
    if (form.enrollmentNo.trim().length < 3) next.enrollmentNo = "Enter your enrollment / roll number";
    if (!form.proof) next.proof = "Please upload a proof of enrollment";
    else if (!proofSizeOk) next.proof = "Proof must be under 10 MB";
    if (!form.consent) next.consent = "Consent is required to process your request";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setStatus("submitting");
    window.setTimeout(() => setStatus("submitted"), 1200);
  }

  function reset() {
    setForm(INITIAL);
    setErrors({});
    setStatus("idle");
  }

  /* ---------- success state ---------- */
  if (status === "submitted") {
    return (
      <div className="mx-auto w-full max-w-xl">
        <div className="glass rounded-3xl p-8 text-center sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-400/10">
            <CheckCircle2 className="h-8 w-8 text-emerald-400" />
          </div>
          <h2 className="mt-6 text-2xl font-bold tracking-tight text-white">
            Verification request received
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
            Thanks, <span className="font-medium text-slate-200">{form.fullName}</span>! We&apos;ve
            queued your education status verification. You&apos;ll get a confirmation email at{" "}
            <span className="font-medium text-indigo-300">{form.email}</span>.
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <div className="glass rounded-xl px-5 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Reference ID</p>
              <p className="mt-1 font-mono text-sm font-semibold tracking-wide text-cyan-300">{referenceId}</p>
            </div>
            <div className="glass rounded-xl px-5 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Status</p>
              <p className="mt-1 flex items-center justify-center gap-1.5 text-sm font-semibold text-amber-300">
                <Clock className="h-3.5 w-3.5" /> Pending review
              </p>
            </div>
          </div>

          <div className="mt-8 space-y-3 text-left">
            {[
              {
                icon: MailCheck,
                title: "Confirmation email",
                desc: "We'll email you a tracking link for this request within minutes.",
              },
              {
                icon: FileCheck2,
                title: "Credential check",
                desc: "Our team verifies your enrollment / ID proof against the institution record — usually within 1–2 business days.",
              },
              {
                icon: BadgeCheck,
                title: "Premium unlocked",
                desc: "Once verified, you'll get one full year of Premium — free.",
              },
            ].map((s) => (
              <div key={s.title} className="glass flex items-start gap-3 rounded-2xl p-4">
                <s.icon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
                <div>
                  <p className="text-[13px] font-semibold text-slate-200">{s.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/pricing"
              className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:scale-[1.02]"
            >
              Back to pricing
            </Link>
            <button
              onClick={reset}
              className="glass rounded-xl px-6 py-3 text-sm font-semibold text-slate-300 transition hover:border-indigo-400/50"
            >
              Submit another request
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- form state ---------- */
  return (
    <div className="mx-auto w-full max-w-2xl">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="glass space-y-10 rounded-3xl p-6 sm:p-10"
      >
        {/* 1 — applicant */}
        <section>
          <SectionHeading
            icon={User}
            step="1"
            title="Applicant details"
            desc="Who is requesting the verification?"
          />
          <div className="space-y-5">
            <div>
              <label htmlFor="fullName" className="mb-1.5 block text-xs font-medium text-slate-400">
                Full name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                <input
                  id="fullName"
                  type="text"
                  value={form.fullName}
                  onChange={(e) => set("fullName", e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className={`${inputCls(!!errors.fullName)} pl-10`}
                />
              </div>
              <FieldError msg={errors.fullName} />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-slate-400">
                  Email <span className="text-slate-600">(institutional preferred)</span>
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                  <input
                    id="email"
                    type="email"
                    value={form.email}
                    onChange={(e) => set("email", e.target.value)}
                    placeholder="you@college.edu"
                    className={`${inputCls(!!errors.email)} pl-10`}
                  />
                </div>
                <FieldError msg={errors.email} />
              </div>
              <div>
                <label htmlFor="phone" className="mb-1.5 block text-xs font-medium text-slate-400">
                  Phone <span className="text-slate-600">(optional)</span>
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-600">+91</span>
                  <input
                    id="phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => set("phone", e.target.value)}
                    placeholder="98765 43210"
                    className={`${inputCls(!!errors.phone)} pl-12`}
                  />
                </div>
                <FieldError msg={errors.phone} />
              </div>
            </div>

            <div>
              <label htmlFor="role" className="mb-1.5 block text-xs font-medium text-slate-400">
                I am a…
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {ROLES.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => set("role", r.value)}
                    className={`rounded-xl border px-3 py-2.5 text-[13px] font-medium transition ${
                      form.role === r.value
                        ? "border-indigo-400/60 bg-indigo-500/15 text-indigo-200"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-indigo-400/40 hover:text-slate-200"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 2 — education */}
        <section>
          <SectionHeading
            icon={GraduationCap}
            step="2"
            title="Education details"
            desc="The credential we should verify."
          />
          <div className="space-y-5">
            <div>
              <label htmlFor="institution" className="mb-1.5 block text-xs font-medium text-slate-400">
                Institution / University
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                <input
                  id="institution"
                  type="text"
                  value={form.institution}
                  onChange={(e) => set("institution", e.target.value)}
                  placeholder="e.g. IIT Bombay"
                  className={`${inputCls(!!errors.institution)} pl-10`}
                />
              </div>
              <FieldError msg={errors.institution} />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="program" className="mb-1.5 block text-xs font-medium text-slate-400">
                  Degree / Program
                </label>
                <input
                  id="program"
                  type="text"
                  value={form.program}
                  onChange={(e) => set("program", e.target.value)}
                  placeholder="e.g. B.Tech Computer Science"
                  className={inputCls(!!errors.program)}
                />
                <FieldError msg={errors.program} />
              </div>
              <div>
                <label htmlFor="enrollmentNo" className="mb-1.5 block text-xs font-medium text-slate-400">
                  Enrollment / Roll number
                </label>
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                  <input
                    id="enrollmentNo"
                    type="text"
                    value={form.enrollmentNo}
                    onChange={(e) => set("enrollmentNo", e.target.value)}
                    placeholder="e.g. 21CS045"
                    className={`${inputCls(!!errors.enrollmentNo)} pl-10`}
                  />
                </div>
                <FieldError msg={errors.enrollmentNo} />
              </div>
            </div>

            <div>
              <label htmlFor="year" className="mb-1.5 block text-xs font-medium text-slate-400">
                Current year of study
              </label>
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                <select
                  id="year"
                  value={form.year}
                  onChange={(e) => set("year", e.target.value)}
                  className={`${inputCls(false)} appearance-none pl-10 pr-9 [&>option]:bg-[#0c1220]`}
                >
                  {YEAR_OPTIONS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-600">▾</span>
              </div>
            </div>
          </div>
        </section>

        {/* 3 — proof */}
        <section>
          <SectionHeading
            icon={ShieldCheck}
            step="3"
            title="Proof & consent"
            desc="Help us verify your status — your files stay private."
          />
          <div className="space-y-5">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">
                Student ID card / enrollment proof
              </label>
              {form.proof ? (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-400/5 px-4 py-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
                    <FileCheck2 className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-slate-200">{form.proof.name}</p>
                    <p className="text-[11px] text-slate-500">{(form.proof.size / 1024).toFixed(1)} KB · ready to submit</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => set("proof", null)}
                    className="rounded-md p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                    aria-label="Remove proof"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label
                  className={`group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
                    errors.proof
                      ? "border-rose-500/40 bg-rose-500/5"
                      : "border-white/10 bg-white/[0.02] hover:border-indigo-400/50 hover:bg-indigo-500/5"
                  }`}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 to-cyan-400/20 text-indigo-300 transition group-hover:scale-110">
                    <UploadCloud className="h-5 w-5" />
                  </div>
                  <p className="text-[13px] font-medium text-slate-300">
                    Drop your ID card here or <span className="text-indigo-300 underline underline-offset-2">browse</span>
                  </p>
                  <p className="text-[11px] text-slate-600">PDF or image · max 10 MB</p>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) set("proof", f);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
              <FieldError msg={errors.proof} />
            </div>

            <div>
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4 transition hover:border-indigo-400/40">
                <input
                  type="checkbox"
                  checked={form.consent}
                  onChange={(e) => set("consent", e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-500"
                />
                <span className="text-xs leading-relaxed text-slate-400">
                  I confirm the details above are accurate and authorize{" "}
                  <span className="font-medium text-slate-200">AI Document Studio</span> to verify my
                  education status with the institution. My documents are used only for this
                  verification and never shared.
                </span>
              </label>
              <FieldError msg={errors.consent} />
            </div>
          </div>
        </section>

        <div className="flex flex-col-reverse items-center gap-3 border-t border-white/5 pt-7 sm:flex-row sm:justify-between">
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 transition hover:text-slate-300"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to pricing
          </Link>
          <button
            type="submit"
            disabled={status === "submitting"}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-8 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {status === "submitting" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Verifying…
              </>
            ) : (
              <>
                <BadgeCheck className="h-4 w-4" />
                Submit for verification
              </>
            )}
          </button>
        </div>
      </form>

      <p className="mt-6 text-center text-xs leading-relaxed text-slate-600">
        <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-400/70" />
        Your documents are encrypted, used only for this verification and deleted after review.
      </p>
    </div>
  );
}
