import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy — AI Document Studio",
  description:
    "AI Document Studio privacy policy. Learn how we collect, use, store and protect your personal data. GDPR-compliant, privacy-first.",
};

const SECTIONS = [
  {
    title: "1. Introduction",
    body: `AI Document Studio ("we", "us", or "our") is committed to protecting your privacy and securing your personal data. This Privacy Policy explains how we collect, use, store, and protect your information when you use our website, tools, and services (collectively, the "Service"). By using the Service, you agree to the practices described in this policy.`,
  },
  {
    title: "2. Data Controller",
    body: `AI Document Studio is the data controller responsible for your personal data. If you have any questions about this Privacy Policy or our data practices, please contact us at info@qvscl.com or call us at +91 870 034 5894.`,
  },
  {
    title: "3. Information We Collect",
    body: `We collect two types of information:\n\na) Information you provide directly — such as your name, email address, and payment details when you create an account, subscribe to a plan, or contact support.\n\nb) Information generated through use of the Service — such as usage logs, device information, browser type, IP address, and cookies analytics.`,
  },
  {
    title: "4. How We Use Your Data",
    body: `We process personal data for the following purposes:\n\n• Service delivery — providing, operating, and maintaining the Service, processing payments, and sending service-related communications.\n• Support — responding to your inquiries, feedback, and support requests.\n• Legal compliance — complying with applicable laws, regulations, and lawful requests from authorities.\n• Analytics — understanding how the Service is used to improve performance and user experience.\n• Marketing — sending newsletters and promotional communications only with your explicit consent. You may opt out at any time.`,
  },
  {
    title: "5. File Processing & Privacy",
    body: `Your privacy is our top priority. Here's how we handle your files:\n\n• Client-side processing — Most PDF tools (merge, split, compress, convert, etc.) run entirely in your browser using WebAssembly. Your files never leave your device.\n• Server-side AI tools — When you use AI-powered features (summarization, chat with citations, OCR), files are processed on our secure servers temporarily. Files are automatically deleted within 2 hours of processing.\n• No AI training — We do NOT use your uploaded content to train, improve, or develop any AI models, whether our own or those of any third party.\n• No content access — We do not access, analyze, review, or index your file contents beyond what is strictly necessary to deliver the requested service.`,
  },
  {
    title: "6. Legal Basis for Processing (GDPR)",
    body: `We process your data under the following legal bases:\n\n• Performance of a contract (Art. 6.1.b) — to provide the Service you've signed up for.\n• Legitimate interest (Art. 6.1.f) — to respond to inquiries, improve the Service, and ensure security.\n• Legal obligation (Art. 6.1.c) — to comply with applicable laws and regulations.\n• Consent (Art. 6.1.a) — for newsletters, marketing, and non-essential cookies.`,
  },
  {
    title: "7. Data Sharing & Third Parties",
    body: `We may share your data only in the following circumstances:\n\n• With service providers (hosting, payment processing, analytics) who are contractually bound to process data only on our instructions and under strict confidentiality.\n• To comply with legal obligations or respond to lawful requests from authorities.\n• In connection with a merger, acquisition, or sale of assets, where data transfer is necessary to complete the transaction.\n\nWe do not sell your personal data to third parties.`,
  },
  {
    title: "8. International Data Transfers",
    body: `As a general rule, data is processed within the European Economic Area (EEA). Where data is transferred outside the EEA, we ensure protection through:\n\n• EU adequacy decisions — prioritizing countries recognized by the EU as providing adequate data protection.\n• Standard Contractual Clauses (SCCs) — using the European Commission's approved clauses to ensure equivalent protection.\n\nYou may request details of the specific safeguards in place by contacting us.`,
  },
  {
    title: "9. Data Retention",
    body: `We retain personal data only as long as necessary:\n\n• Account data — kept for as long as you use the Service and as required by applicable law.\n• Uploaded files (server-side tools) — deleted within 2 hours of processing.\n• Uploaded files (client-side tools) — never leave your device, no retention on our servers.\n• Payment records — retained as required by applicable financial and tax regulations.\n• Support correspondence — kept for a reasonable period to ensure continuity of service.`,
  },
  {
    title: "10. Your Rights",
    body: `Under GDPR and applicable data protection laws, you have the right to:\n\n• Access — request a copy of the personal data we hold about you.\n• Rectification — request correction of inaccurate or incomplete data.\n• Erasure — request deletion of your personal data ("right to be forgotten").\n• Restriction — request limitation of processing in certain circumstances.\n• Portability — request your data in a structured, machine-readable format.\n• Objection — object to processing based on legitimate interest or for marketing purposes.\n• Withdraw consent — revoke any previously given consent at any time.\n\nTo exercise any of these rights, email us at info@qvscl.com or call us at +91 870 034 5894. We will respond within 30 days.`,
  },
  {
    title: "11. Cookies",
    body: `We use cookies and similar technologies to:\n\n• Ensure the Service functions correctly (essential cookies).\n• Analyze usage patterns to improve performance (analytics cookies — only with your consent).\n• Remember your preferences and settings.\n\nNon-essential cookies are only used with your explicit consent. You can manage your cookie preferences through your browser settings or our cookie consent banner.`,
  },
  {
    title: "12. Data Security",
    body: `We implement appropriate technical and organizational measures to protect your data, including:\n\n• AES-256 encryption for data at rest.\n• TLS encryption for data in transit.\n• Regular security audits and penetration testing.\n• Access controls and staff confidentiality obligations.\n• Incident response procedures for prompt breach notification.\n\nIn the event of a data breach, we will notify affected users and relevant supervisory authorities without undue delay as required by law.`,
  },
  {
    title: "13. Children's Privacy",
    body: `Our Service is not specifically directed at children under 16. However, we acknowledge that students and minors may use the Service in educational contexts. Where the Service is used by minors:\n\n• It should occur under the supervision of a parent, guardian, or educational institution.\n• Educational accounts receive enhanced privacy safeguards, including no advertising and limited tracking.\n\nIf we become aware that a minor's data has been collected without proper authorization, we will take steps to delete it promptly.`,
  },
  {
    title: "14. Changes to This Policy",
    body: `We may update this Privacy Policy from time to time to reflect changes in our practices or applicable laws. We will notify you of significant changes through appropriate means (email, website notice). The "Last updated" date at the top indicates when this policy was last revised.`,
  },
  {
    title: "15. Contact Us",
    body: `If you have any questions, concerns, or requests regarding this Privacy Policy or our data practices, please contact us:\n\n• Email: info@qvscl.com\n• Phone: +91 870 034 5894\n• We aim to respond to all inquiries within 30 business days.`,
  },
];

export default function PrivacyPolicy() {
  return (
    <main className="bg-mesh min-h-screen pb-24 pt-32">
      <div className="mx-auto max-w-3xl px-4">
        {/* Back link */}
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-1.5 text-sm text-slate-400 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to home
        </Link>

        {/* Header */}
        <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Last updated: August 19, 2026
        </p>

        {/* Sections */}
        <div className="mt-10 space-y-8">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 className="text-lg font-bold text-white">{s.title}</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-400">
                {s.body}
              </p>
            </section>
          ))}
        </div>

        {/* Bottom nav */}
        <div className="mt-16 flex flex-wrap gap-4 border-t border-white/5 pt-8 text-sm">
          <Link
            href="/terms"
            className="text-indigo-400 transition hover:text-indigo-300"
          >
            Terms &amp; Conditions
          </Link>
          <Link
            href="/disclaimer"
            className="text-indigo-400 transition hover:text-indigo-300"
          >
            Disclaimer
          </Link>
        </div>
      </div>
    </main>
  );
}
