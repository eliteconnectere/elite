import { useMemo, useState } from "react";
import { ArrowLeft, Archive, Inbox, Mail, MailOpen, Search, Send, ShieldAlert, Star, Trash2 } from "lucide-react";
import type { GmailProfile } from "@/lib/gmail.functions";

type Folder = "Inbox" | "Sent" | "Drafts" | "Spam" | "All Mail" | "Trash";

const folders: { name: Folder; icon: typeof Inbox }[] = [
  { name: "Inbox", icon: Inbox },
  { name: "Sent", icon: Send },
  { name: "Drafts", icon: Mail },
  { name: "Spam", icon: ShieldAlert },
  { name: "All Mail", icon: Archive },
  { name: "Trash", icon: Trash2 },
];

export function ProfessionalStudio({ profiles, onBack }: { profiles: GmailProfile[]; onBack: () => void }) {
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? "");
  const [folder, setFolder] = useState<Folder>("Inbox");
  const [query, setQuery] = useState("");
  const activeProfile = useMemo(() => profiles.find((profile) => profile.id === profileId), [profiles, profileId]);

  return (
    <div className="fixed inset-0 z-[110] flex min-h-[100dvh] flex-col overflow-hidden bg-background text-ink">
      <header className="flex shrink-0 items-center gap-3 border-b border-line bg-white px-4 py-3 sm:px-6">
        <button type="button" onClick={onBack} aria-label="Back to Feature Controls" className="grid size-10 shrink-0 place-items-center rounded-xl border border-line text-ink hover:bg-soft"><ArrowLeft className="size-4" /></button>
        <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand">Elite Connectere · Feature Controls</p><h1 className="truncate text-[18px] font-bold">Professional</h1></div>
        <span className="rounded-full border border-line bg-soft px-2.5 py-1 text-[10px] font-semibold text-ink-soft">Mailbox workspace</span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="shrink-0 border-b border-line bg-white p-3 lg:w-64 lg:border-b-0 lg:border-r lg:p-4">
          <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-ink-soft">Connected Gmail account</label>
          <select value={profileId} onChange={(event) => setProfileId(event.target.value)} className="h-11 w-full rounded-xl border border-line bg-background px-3 text-[12px] font-semibold text-ink outline-none focus:border-brand">
            {profiles.length === 0 && <option value="">No connected accounts</option>}
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.email}</option>)}
          </select>
          <div className="mt-4 grid grid-cols-3 gap-2 lg:grid-cols-1">
            {folders.map(({ name, icon: Icon }) => <button key={name} type="button" onClick={() => setFolder(name)} className={`flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-[12px] font-semibold transition-colors lg:justify-start ${folder === name ? "bg-brand-soft text-brand" : "text-ink-soft hover:bg-soft"}`}><Icon className="size-4" /><span>{name}</span></button>)}
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-3 border-b border-line bg-white px-4 py-3">
            <div className="min-w-0 flex-1"><h2 className="text-[15px] font-bold">{folder}</h2><p className="truncate text-[11px] text-ink-soft">{activeProfile?.email ?? "Connect a Gmail account to begin"}</p></div>
            <div className="relative w-[min(48%,260px)]"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search mailbox" aria-label="Search mailbox" className="h-10 w-full rounded-xl border border-line bg-background pl-9 pr-3 text-[12px] outline-none focus:border-brand" /></div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto flex min-h-[55vh] max-w-3xl flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-white/60 px-6 py-10 text-center">
              <span className="mb-4 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><MailOpen className="size-6" /></span>
              <h3 className="text-[16px] font-bold text-ink">{profiles.length ? "Mailbox workspace ready" : "No Gmail accounts connected"}</h3>
              <p className="mt-2 max-w-md text-[12px] leading-relaxed text-ink-soft">
                {profiles.length
                  ? `Selected account: ${activeProfile?.email ?? "Choose an account"}. The mailbox reader and reply service must be connected before messages can be loaded or sent from this workspace.`
                  : "Connect a Gmail account first. Your connected accounts will appear here for switching between mailboxes."}
              </p>
              {query.trim() && <p className="mt-3 rounded-lg bg-soft px-3 py-2 text-[11px] text-ink-soft">Search is ready for “{query.trim()}” once mailbox sync is enabled.</p>}
              <div className="mt-5 flex flex-wrap justify-center gap-2 text-[10px] font-semibold text-ink-soft">
                <span className="rounded-full border border-line px-3 py-1.5">Inbox & folders</span>
                <span className="rounded-full border border-line px-3 py-1.5">Message reading</span>
                <span className="rounded-full border border-line px-3 py-1.5">Threaded replies</span>
                <span className="rounded-full border border-line px-3 py-1.5">Bounce details</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
