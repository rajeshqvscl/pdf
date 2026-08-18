import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, GraduationCap, ShieldCheck } from "lucide-react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import EducationVerificationForm from "@/components/verify/EducationVerificationForm";

export const metadata: Metadata = {
  title: "Verify Education Status — AI Document Studio",
  description:
    "Students and educators can verify their education status to get a full year of Premium for free. Submit your institution details and proof of enrollment.",
};

const PERKS = [
  { title: "Free year of Premium", desc: "Unlimited tasks, larger files, full AI suite." },
  { title: "1–2 business days", desc: "Quick review against the institution record." },
  { title: "Private & secure", desc: "Documents encrypted and deleted after review." },
];

export default function VerifyEducationPage() {
  return (
    <main className="bg-mesh min-h-screen">
      <Navbar />

      {/* Hero */}
      <section className="px-4 pb-10 pt-36 text-center sm:pt-40">
        <div className="mx-auto max-w-2xl">
          <div className="glass animate-fade-up mx-auto mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-cyan-200">
            <GraduationCap className="h-3.5 w-3.5" />
            Students &amp; educators go free
          </div>
          <h1 className="animate-fade-up text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl" style={{ animationDelay: "80ms" }}>
            Verify your <span className="grad-text">education status</span>
          </h1>
          <p className="animate-fade-up mx-auto mt-5 max-w-lg text-base leading-relaxed text-slate-400" style={{ animationDelay: "160ms" }}>
            Are you a student, educator or alumni? Verify your status below and get{" "}
            <span className="font-medium text-slate-200">one full year of Premium — free.</span>
          </p>

          {/* Perks strip */}
          <div className="animate-fade-up mt-8 grid gap-3 text-left sm:grid-cols-3" style={{ animationDelay: "240ms" }}>
            {PERKS.map((p) => (
              <div key={p.title} className="glass rounded-2xl p-4">
                <p className="text-[13px] font-semibold text-white">{p.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Form */}
      <section className="px-4 pb-20">
        <EducationVerificationForm />
      </section>

      {/* Trust strip */}
      <section className="mx-auto max-w-3xl px-4 pb-16">
        <div className="glass flex flex-col items-center justify-center gap-4 rounded-2xl p-6 text-center sm:flex-row sm:text-left">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
          </div>
          <p className="text-xs leading-relaxed text-slate-500">
            <span className="font-medium text-slate-300">No sign-up needed to start.</span> Your details are
            encrypted in transit, used only for this verification, and never sold. Already verified?{" "}
            <Link href="/pricing" className="font-medium text-indigo-300 underline underline-offset-2 hover:text-indigo-200">
              Browse plans
            </Link>
            .
          </p>
          <BadgeCheck className="hidden h-8 w-8 shrink-0 text-indigo-400/60 sm:block" />
        </div>
      </section>

      <Footer />
    </main>
  );
}
