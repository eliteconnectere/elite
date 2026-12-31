import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Mail, MessageSquare, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
const SUPPORT_EMAIL = "eliteconnectere@gmail.com";

const URL = "https://eliteconnectere.site/support";
const TITLE = "Support · Elite Connectere";
const DESC = "Contact Elite Connectere support for help with Rex AI, cloud Background Worker campaigns, billing, privacy, or shared access.";

export const Route = createFileRoute("/support")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:url", content: URL },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: URL }],
  }),
  component: SupportPage,
});

function SupportPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const senderEmail = email.trim();
    if (!name.trim() || !senderEmail || !message.trim()) {
      toast.error("Please fill in name, email, and message.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
      toast.error("Enter a valid email address.");
      return;
    }
    const subject = encodeURIComponent("Elite Connectere support request");
    const body = encodeURIComponent(`Name: ${name.trim()}\nReply email: ${senderEmail}\n\n${message.trim()}`);
    window.location.assign(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`);
    toast.success("Your email app is opening with the support request ready to send.");
  };

  return (
    <main className="min-h-screen bg-canvas text-ink antialiased">
      <header className="sticky top-0 z-20 border-b border-line bg-card/60 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-3">
          <Link to="/" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
            <ArrowLeft className="size-4" /> Home
          </Link>
          <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-ink">Support</span>
        </div>
      </header>

      <section className="mx-auto max-w-2xl px-5 py-10">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Support</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Questions about Elite Engine, Rex AI, cloud Background Worker campaigns, billing, or connection sharing? Reach us below.
        </p>

        <section className="mt-6 rounded-2xl border border-line bg-card p-4">
          <h2 className="text-[15px] font-bold text-ink">Get help faster</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
            Tell us which part of Elite Connectere you were using, what you expected to happen, and what happened instead.
            Include the page name, approximate time, device/browser, and the exact error message if one appeared.
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[12px] leading-relaxed text-ink-soft">
            <li>For Gmail connection issues, tell us whether Google sign-in completed and which connection status the workspace displayed.</li>
            <li>For list validation or campaign issues, include the campaign status and approximate recipient count—not the recipient addresses.</li>
            <li>For billing or account access, describe the screen and transaction status without sending passwords, verification codes, OAuth tokens, or card details.</li>
          </ul>
        </section>
        <div className="mt-6 rounded-2xl border border-line bg-card p-4">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Mail className="size-4 text-brand" /> Direct email
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">Email the Elite Connectere support team at <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-brand underline">{SUPPORT_EMAIL}</a>. The inquiry form prepares an email in your device’s mail app so you can review and send it.</p>
        </div>

        <form onSubmit={submit} className="mt-6 space-y-3 rounded-2xl border border-line bg-card p-4">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <MessageSquare className="size-4 text-brand" /> Inquiry form
          </p>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className="w-full rounded-xl border border-line px-3 py-2.5 text-[13px] outline-none focus:border-ink/30"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setEmail((value) => value.trim())}
            placeholder="Your email address"
            className="w-full rounded-xl border border-line px-3 py-2.5 text-[13px] outline-none focus:border-ink/30"
          />
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="How can we help?"
            rows={5}
            className="w-full resize-none rounded-xl border border-line px-3 py-2.5 text-[13px] outline-none focus:border-ink/30"
          />
          <button
            type="submit"
            className="w-full rounded-full bg-brand py-2.5 text-[13px] font-semibold text-white"
          >
            Send inquiry
          </button>
          <p className="text-center text-[11px] text-ink-soft">
            Review and send the prepared message from your email app. No message is sent automatically.
          </p>
        </form>

        <nav className="mt-10 grid gap-6 text-[12px] sm:grid-cols-3">
          <div>
            <p className="font-bold uppercase tracking-wider text-ink-soft">Public & info</p>
            <ul className="mt-2 space-y-1.5 font-semibold text-ink">
              <li><Link to="/" className="hover:text-brand">Homepage</Link></li>
              <li><Link to="/rex" className="hover:text-brand">Rex AI & campaign guide</Link></li>
              <li><Link to="/learn-more" className="hover:text-brand">Full product guide, safety and rules</Link></li>
              <li><Link to="/learn-more" hash="cloud-background-worker" className="hover:text-brand">Cloud Background Worker</Link></li>
              <li><Link to="/support" className="hover:text-brand">Support</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-bold uppercase tracking-wider text-ink-soft">App & auth</p>
            <ul className="mt-2 space-y-1.5 font-semibold text-ink">
              <li><Link to="/app" className="hover:text-brand">Workspace</Link></li>
              <li><Link to="/auth" className="hover:text-brand">Sign in</Link></li>
              <li><Link to="/reset-password" className="hover:text-brand">Password reset</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-bold uppercase tracking-wider text-ink-soft">Legal & compliance</p>
            <ul className="mt-2 space-y-1.5 font-semibold text-ink">
              <li><Link to="/privacy" className="hover:text-brand">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-brand">Terms of Service</Link></li>
              <li><Link to="/unsubscribe" className="hover:text-brand">Unsubscribe</Link></li>
            </ul>
          </div>
        </nav>
      </section>
    </main>
  );
}
