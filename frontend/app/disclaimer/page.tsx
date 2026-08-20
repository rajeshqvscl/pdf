import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, AlertTriangle } from "lucide-react";

export const metadata: Metadata = {
  title: "Disclaimer — AI Document Studio",
  description:
    "AI Document Studio disclaimer. AI-generated content may contain errors. Read our limitations of liability and accuracy disclaimers.",
};

export default function DisclaimerPage() {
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
          Disclaimer
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Last updated: August 19, 2026
        </p>

        {/* AI Warning Banner */}
        <div className="mt-8 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-6">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold text-amber-300">
                AI May Make Mistakes
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                AI-powered features on this platform (including summarization,
                chat, OCR, and structured data extraction) use artificial
                intelligence models that may produce inaccurate, incomplete, or
                misleading results. Always review and verify AI-generated content
                independently before relying on it for any important decisions.
                AI outputs should be treated as assistive suggestions, not
                authoritative answers.
              </p>
            </div>
          </div>
        </div>

        {/* Sections */}
        <div className="mt-10 space-y-8">
          <section>
            <h2 className="text-lg font-bold text-white">
              1. General Information
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              The information and tools provided on AI Document Studio are for
              general informational and utility purposes only. While we strive to
              keep the Service accurate and up-to-date, we make no representations
              or warranties of any kind about the completeness, accuracy,
              reliability, or availability of the Service or the information,
              products, or related graphics contained on the Service.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              2. AI-Generated Content Disclaimer
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              AI-powered features on this platform use machine learning and
              natural language processing models. Please be aware:
            </p>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-400">
              <li className="flex items-start gap-2">
                <span className="mt-1 text-amber-400">⚠</span>
                <span>
                  <strong className="text-white">Accuracy:</strong> AI outputs
                  may contain errors, hallucinations, or inaccuracies. They
                  should not be treated as factually reliable without independent
                  verification.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 text-amber-400">⚠</span>
                <span>
                  <strong className="text-white">Completeness:</strong> AI-generated
                  summaries, extractions, or analyses may not capture all
                  relevant information from your documents.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 text-amber-400">⚠</span>
                <span>
                  <strong className="text-white">Bias:</strong> AI models may
                  reflect biases present in their training data. Outputs should
                  be evaluated critically.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 text-amber-400">⚠</span>
                <span>
                  <strong className="text-white">No professional advice:</strong>{" "}
                  AI outputs do not constitute legal, financial, medical, or any
                  other form of professional advice. Always consult qualified
                  professionals for important decisions.
                </span>
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              3. Tool Accuracy
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              While our PDF processing tools (merge, split, compress, convert,
              etc.) are built with care, we cannot guarantee that file
              processing will always be error-free. You should always keep
              backups of important files before processing them through any online
              tool. We are not responsible for any data loss, file corruption, or
              unintended changes to your documents.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              4. External Links
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              The Service may contain links to third-party websites or services.
              We have no control over and assume no responsibility for the
              content, privacy policies, or practices of any third-party sites.
              Inclusion of any link does not imply endorsement or recommendation.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              5. Limitation of Liability
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              To the fullest extent permitted by applicable law, AI Document
              Studio shall not be liable for any indirect, incidental, special,
              consequential, or punitive damages, or any loss of profits or
              revenues, whether incurred directly or indirectly, or any loss of
              data, use, goodwill, or other intangible losses resulting from:
            </p>
            <ul className="mt-3 space-y-1 text-sm leading-relaxed text-slate-400">
              <li>• Your use of or inability to use the Service.</li>
              <li>
                • Any errors or omissions in any content, including AI-generated
                output.
              </li>
              <li>
                • Unauthorized access to or alteration of your transmissions or
                data.
              </li>
              <li>
                • Any decisions made or actions taken based on AI-generated content.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              6. User Responsibility
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              You are solely responsible for:
            </p>
            <ul className="mt-3 space-y-1 text-sm leading-relaxed text-slate-400">
              <li>
                • Evaluating the accuracy and completeness of AI-generated
                outputs before relying on them.
              </li>
              <li>
                • Keeping backups of original files before processing.
              </li>
              <li>
                • Ensuring your use of the Service complies with applicable laws.
              </li>
              <li>
                • The content of files you upload and any consequences of sharing
                them through the Service.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              7. No Warranty
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              THE SERVICE IS PROVIDED &quot;AS IS&quot; AND &quot;AS
              AVAILABLE&quot; WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS OR
              IMPLIED, INCLUDING BUT NOT LIMITED TO IMPLIED WARRANTIES OF
              MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND
              NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE SERVICE WILL BE
              UNINTERRUPTED, ERROR-FREE, OR SECURE, OR THAT ANY DEFECTS WILL BE
              CORRECTED.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              8. Contact Us
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              If you have any questions about this Disclaimer, please contact us:
              <br />
              Email: info@qvscl.com
              <br />
              Phone: +91 870 034 5894
            </p>
          </section>
        </div>

        {/* Bottom nav */}
        <div className="mt-16 flex flex-wrap gap-4 border-t border-white/5 pt-8 text-sm">
          <Link
            href="/privacy"
            className="text-indigo-400 transition hover:text-indigo-300"
          >
            Privacy Policy
          </Link>
          <Link
            href="/terms"
            className="text-indigo-400 transition hover:text-indigo-300"
          >
            Terms &amp; Conditions
          </Link>
        </div>
      </div>
    </main>
  );
}
