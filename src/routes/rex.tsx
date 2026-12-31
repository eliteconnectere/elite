import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/rex")({
  head: () => ({
    meta: [
      { title: "Rex AI — Elite Connectere Workspace Agent" },
      {
        name: "description",
        content:
          "Meet Rex AI, Elite Connectere's workspace agent. Learn how Rex assists with campaigns and connected workspace tools, and how cloud campaign execution works.",
      },
      { property: "og:title", content: "Rex AI — Elite Connectere" },
      { property: "og:description", content: "Rex AI helps you work across Elite Connectere. The Background Worker executes eligible campaigns in the cloud." },
      { property: "og:url", content: "https://eliteconnectere.site/rex" },
    ],
    links: [{ rel: "canonical", href: "https://eliteconnectere.site/rex" }],
  }),
  component: RexAgentPage,
});

function RexAgentPage() {
  return (
    <div className="min-h-screen bg-background text-ink">
      <header className="border-b border-line px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <Link to="/" className="text-sm font-semibold text-brand">Elite Connectere</Link>
          <nav className="flex flex-wrap gap-3 text-[12px] font-semibold text-ink-soft">
            <Link to="/learn-more" className="hover:text-brand">Full product and safety guide</Link>
            <Link to="/privacy" className="hover:text-brand">Privacy</Link>
            <Link to="/terms" className="hover:text-brand">Terms</Link>
            <Link to="/auth" className="text-brand">Sign in</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-8 px-4 py-10 pb-20">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-brand">Meet your AI Workspace Agent</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Rex AI — your intelligent partner inside Elite Connectere</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">
            Rex is Elite Connectere's built-in AI Workspace Agent. You can speak naturally, explain what
            you want to accomplish, and ask Rex to help you understand your workspace, prepare
            campaign content, inspect relevant information, navigate supported features, and
            operate connected app functions. Rex is designed to work with the tools available in
            your signed-in Elite Connectere account—not as a separate mailing service or a generic chatbot.
          </p>
          <p className="mt-2 text-[12px] text-ink-soft">Product guide · Updated 5 December 2026</p>
        </div>

        <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
          <h2 className="text-[15px] font-bold">What Rex helps you do</h2>
          <ul className="list-disc space-y-2 pl-5 text-[13px] leading-relaxed text-ink-soft">
            <li>Understand your own workspace information and ask questions about the work in progress.</li>
            <li>Prepare and refine campaign messages, recipient personalisation, and other supported content.</li>
            <li>Review available campaign details, validation results, sending readiness, and progress.</li>
            <li>Navigate to supported workspace areas and use connected features through natural-language instructions.</li>
            <li>Use registered campaign controls, subject to account permissions, feature availability, and the current campaign state.</li>
            <li>Explain how Elite Connectere features work and help you decide what to do next.</li>
          </ul>
          <p className="text-[12px] leading-relaxed text-ink-soft">
            Rex's capabilities depend on the tools actually connected to the application. If a
            function is unavailable, Rex should tell you rather than claim it has completed the
            action.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
          <h2 className="text-[15px] font-bold">Rex AI and the Background Worker are different</h2>
          <p className="text-[13px] leading-relaxed text-ink-soft">
            Rex is the assistant that helps you plan, prepare, understand, and manage supported
            tasks. The Background Worker is Elite Connectere's cloud execution service that processes an
            eligible campaign after the app has successfully handed it off. Rex does not need to
            stay open for the worker to run, and the worker does not need Rex to send each message.
          </p>
          <p className="text-[13px] leading-relaxed text-ink-soft">
            When Background Worker is enabled and handoff is confirmed, the cloud service continues
            the same campaign using the campaign and recipient records already saved for your
            account. Your browser is the control and monitoring interface; it is not the cloud
            execution host. You can return to the workspace to view progress and use available
            pause, resume, or stop controls.
          </p>
          <p className="text-[13px] leading-relaxed text-ink-soft">
            Turning the setting on is not, by itself, proof that a campaign is running in the
            cloud. Account eligibility, successful handoff, saved campaign data, connected Gmail
            authorisation, and worker availability all matter. Confirm the execution status shown
            in the workspace before relying on background processing.
          </p>
          <Link to="/learn-more" hash="cloud-background-worker" className="inline-flex text-[12px] font-semibold text-brand underline">
            Read how cloud execution works
          </Link>
        </section>

        <section className="space-y-3 rounded-2xl border border-brand/30 bg-brand/5 p-4">
          <h2 className="text-[15px] font-bold text-ink">Approvals and user control</h2>
          <p className="text-[13px] leading-relaxed text-ink-soft">
            Rex can provide analysis, drafts, explanations, and routine assistance without asking
            you to approve every step. Before supported consequential actions—such as sending an
            email campaign or delivering a Private Chat message—the app presents the action for
            your explicit approval. Approval applies only to the exact action and details shown.
            Account permissions, plan eligibility, sending limits, and platform protections remain
            in force.
          </p>
          <p className="text-[13px] leading-relaxed text-ink-soft">
            The AI model does not independently gain access to your Gmail inbox or another user's
            private workspace. Application functions enforce authentication, ownership, and
            permissions. Do not share passwords, OAuth tokens, payment credentials, or other
            secrets in an AI conversation.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/40 dark:bg-amber-950/30">
          <h2 className="text-[15px] font-bold text-ink">Important notes</h2>
          <ul className="list-disc space-y-2 pl-5 text-[13px] leading-relaxed text-ink-soft">
            <li>AI responses can be incomplete or incorrect. Review important content and actions.</li>
            <li>Google and other service providers may apply their own limits and policies to connected services.</li>
            <li>Cloud processing depends on successful handoff and service availability; do not assume a campaign is running in the cloud unless the workspace confirms it.</li>
            <li>You remain responsible for the recipients, message content, permissions, and campaign you authorise.</li>
          </ul>
        </section>

        <section className="space-y-2 text-[13px] text-ink-soft">
          <p>
            Learn more about the{" "}
            <Link to="/learn-more" hash="cloud-background-worker" className="font-semibold text-brand underline">Background Worker</Link>
            {" "}and the full{" "}
            <Link to="/learn-more" className="font-semibold text-brand underline">Elite Connectere guide</Link>.
            Legal:{" "}
            <Link to="/privacy" className="font-semibold text-brand underline">Privacy Policy</Link>
            {" "}·{" "}
            <Link to="/terms" className="font-semibold text-brand underline">Terms of Service</Link>.
          </p>
        </section>

        <Link to="/auth" className="inline-flex rounded-full bg-brand px-5 py-2.5 text-[13px] font-semibold text-white">
          Open workspace
        </Link>
      </main>
    </div>
  );
}
