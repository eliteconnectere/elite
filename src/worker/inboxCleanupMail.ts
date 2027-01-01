import { connect, type TLSSocket } from "node:tls";

type MailboxCounts = { folder: string; messages: number | null; unseen: number | null };

function openTls(host: string, port: number) {
  return new Promise<TLSSocket>((resolve, reject) => {
    const socket = connect({ host, port, servername: host, rejectUnauthorized: true }, () => resolve(socket));
    socket.setTimeout(12_000, () => socket.destroy(new Error("Mailbox connection timed out.")));
    socket.once("error", reject);
  });
}

function waitFor(socket: TLSSocket, predicate: (buffer: string) => boolean, timeoutMs = 12_000): Promise<string> {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const cleanup = () => { clearTimeout(timer); socket.off("data", onData); socket.off("error", onError); };
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      if (predicate(buffer)) { cleanup(); resolve(buffer); }
    };
    const onError = (error: Error) => { cleanup(); reject(error); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("Mail server response timed out.")); }, timeoutMs);
    socket.on("data", onData);
    socket.once("error", onError);
  });
}

async function imapCommand(socket: TLSSocket, tag: string, command: string): Promise<string> {
  socket.write(`${tag} ${command}\r\n`);
  const response = await waitFor(socket, (value) => new RegExp(`(?:^|\\r?\\n)${tag} (OK|NO|BAD)\\b`, "i").test(value));
  const result = response.match(new RegExp(`(?:^|\\\\r?\\\\n)${tag} (OK|NO|BAD)\\\\b([^\\\\r\\\\n]*)`, "i"));
  if (!result || result[1]!.toUpperCase() !== "OK") {
    const serverText = result?.[2]?.trim() || "No additional details returned by Google.";
    throw new Error(`Google IMAP ${result?.[1]?.toUpperCase() ?? "ERROR"}: ${serverText.slice(0, 160)}`);
  }
  return response;
}

function quote(value: string) { return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`; }

export async function inspectGmailMailbox(email: string, appPassword: string): Promise<{ folders: MailboxCounts[] }> {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "A001", `LOGIN ${quote(email)} ${quote(appPassword)}`);
    const listing = await imapCommand(socket, "A002", 'LIST "" "*"');
    const folders: string[] = [];
    for (const line of listing.split(/\r?\n/)) {
      const match = line.match(/^\* LIST .*? (?:\"([^\"]+)\"|([^\s]+))\s*$/i);
      if (match) folders.push(match[1] ?? match[2]!);
    }
    const candidates = ["INBOX", ...folders.filter((name) => /spam|junk/i.test(name)).slice(0, 2)];
    const counts: MailboxCounts[] = [];
    for (const folder of [...new Set(candidates)]) {
      const status = await imapCommand(socket, `A${String(counts.length + 3).padStart(3, "0")}`, `STATUS ${quote(folder)} (MESSAGES UNSEEN)`);
      const values = status.match(/\(MESSAGES (\d+) UNSEEN (\d+)\)/i);
      counts.push({ folder, messages: values ? Number(values[1]) : null, unseen: values ? Number(values[2]) : null });
    }
    await imapCommand(socket, "A099", "LOGOUT").catch(() => "");
    return { folders: counts };
  } finally {
    socket.end();
  }
}

async function smtpReply(socket: TLSSocket): Promise<string> {
  let text = "";
  let expectedCode = "";
  while (true) {
    const chunk = await waitFor(socket, (value) => {
      const lines = value.split(/\\r?\\n/).filter(Boolean);
      if (!lines.length) return false;
      // A multiline response ends only on its final matching "XYZ " line.
      const firstCode = lines[0]?.slice(0, 3) ?? "";
      const last = lines[lines.length - 1]!;
      return /^\\d{3} /.test(last) && last.startsWith(`${firstCode} `);
    });
    text += chunk;
    const lines = text.split(/\r?\n/).filter(Boolean);
    const first = lines[0]?.slice(0, 3) ?? "";
    expectedCode = first;
    const last = lines[lines.length - 1] ?? "";
    if (last.startsWith(`${expectedCode} `)) return text;
  }
}

export async function verifyGmailSmtpLogin(email: string, appPassword: string): Promise<void> {
  const socket = await openTls("smtp.gmail.com", 465);
  try {
    const greeting = await smtpReply(socket);
    if (!greeting.startsWith("220")) throw new Error("SMTP server did not accept the secure connection.");
    socket.write("EHLO eliteconnectere.site\r\n");
    const hello = await smtpReply(socket);
    if (!hello.startsWith("250")) throw new Error("SMTP server did not accept EHLO.");
    socket.write("AUTH LOGIN\r\n");
    if (!(await smtpReply(socket)).startsWith("334")) throw new Error("SMTP authentication is unavailable.");
    socket.write(Buffer.from(email).toString("base64") + "\r\n");
    if (!(await smtpReply(socket)).startsWith("334")) throw new Error("SMTP username was rejected.");
    socket.write(Buffer.from(appPassword).toString("base64") + "\r\n");
    if (!(await smtpReply(socket)).startsWith("235")) throw new Error("SMTP App Password authentication failed.");
    socket.write("QUIT\r\n");
    await smtpReply(socket).catch(() => "");
  } finally {
    socket.end();
  }
}
