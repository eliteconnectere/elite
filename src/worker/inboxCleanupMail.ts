import { connect, type TLSSocket } from "node:tls";

type MailboxCounts = { folder: string; messages: number | null; unseen: number | null };
export type ProfessionalMail = { uid: number; folder: string; from: string; to: string; subject: string; date: string; messageId: string; references: string; snippet: string; body: string; unread: boolean; isBounce: boolean };

function openTls(host: string, port: number) {
  return new Promise<TLSSocket>((resolve, reject) => {
    const socket = connect({ host, port, servername: host, rejectUnauthorized: true }, () => resolve(socket));
    socket.setTimeout(20_000, () => socket.destroy(new Error("Mailbox connection timed out.")));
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

function waitForBytes(socket: TLSSocket, predicate: (buffer: Buffer) => boolean, timeoutMs = 20_000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const cleanup = () => { clearTimeout(timer); socket.off("data", onData); socket.off("error", onError); };
    const onData = (chunk: Buffer) => {
      chunks.push(chunk); size += chunk.length;
      const buffer = Buffer.concat(chunks, size);
      if (predicate(buffer)) { cleanup(); resolve(buffer); }
    };
    const onError = (error: Error) => { cleanup(); reject(error); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("Mail server response timed out.")); }, timeoutMs);
    socket.on("data", onData);
    socket.once("error", onError);
  });
}

async function imapCommand(socket: TLSSocket, tag: string, command: string): Promise<string> {
  const responsePromise = waitFor(socket, (value) =>
    value.split(/\r?\n/).some((line) => new RegExp(`^${tag} (OK|NO|BAD)\\b`, "i").test(line))
  );
  socket.write(`${tag} ${command}\r\n`);
  const response = await responsePromise;
  const resultLine = response.split(/\r?\n/).find((line) => new RegExp(`^${tag} (OK|NO|BAD)\\b`, "i").test(line));
  const result = resultLine?.match(new RegExp(`^${tag} (OK|NO|BAD)\\b(.*)$`, "i"));
  if (!result || result[1]!.toUpperCase() !== "OK") throw new Error(`Google IMAP ${result?.[1]?.toUpperCase() ?? "ERROR"}: ${(result?.[2]?.trim() || "Request rejected.").slice(0, 160)}`);
  return response;
}

async function imapCommandBytes(socket: TLSSocket, tag: string, command: string): Promise<Buffer> {
  const responsePromise = waitForBytes(socket, (buffer) => new RegExp(`(?:^|\\r\\n)${tag} (?:OK|NO|BAD)\\b`, "i").test(buffer.toString("latin1")));
  socket.write(`${tag} ${command}\r\n`);
  const response = await responsePromise;
  const text = response.toString("latin1");
  const result = text.match(new RegExp(`(?:^|\\r\\n)${tag} (OK|NO|BAD)\\b(.*)`, "i"));
  if (!result || result[1]!.toUpperCase() !== "OK") throw new Error(`Google IMAP ${result?.[1]?.toUpperCase() ?? "ERROR"}: ${(result?.[2]?.trim() || "Request rejected.").slice(0, 160)}`);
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
      const match = line.match(/"((?:[^"\\]|\\.)*)"\s*$/);
      if (match) folders.push(match[1]!.replace(/\\([\\"])/g, "$1"));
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
  } finally { socket.end(); }
}

function parseLiterals(response: Buffer): Buffer[] {
  const text = response.toString("latin1");
  const values: Buffer[] = [];
  const marker = /\{(\d+)\}\r\n/g;
  let match: RegExpExecArray | null;
  while ((match = marker.exec(text))) {
    const length = Number(match[1]);
    const start = match.index + match[0].length;
    if (Number.isSafeInteger(length) && length >= 0 && start + length <= response.length) {
      values.push(response.subarray(start, start + length));
      marker.lastIndex = start + length;
    }
  }
  return values;
}

function parseHeaders(raw: string): Record<string, string> {
  const unfolded = raw.replace(/\r?\n[ \t]+/g, " ");
  const result: Record<string, string> = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index > 0) result[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim();
  }
  return result;
}

function decodeMimeText(raw: string): string {
  const headEnd = raw.search(/\r?\n\r?\n/);
  const head = headEnd >= 0 ? raw.slice(0, headEnd) : "";
  const content = headEnd >= 0 ? raw.slice(headEnd).replace(/^\r?\n\r?\n/, "") : raw;
  const headers = parseHeaders(head);
  const contentType = headers["content-type"] ?? "";
  const encoding = (headers["content-transfer-encoding"] ?? "").toLowerCase();
  if (/multipart\//i.test(contentType)) {
    const boundary = contentType.match(/boundary="?([^";]+)"?/i)?.[1];
    if (boundary) {
      const parts = content.split("--" + boundary);
      const plain = parts.find((part) => /content-type:\s*text\/plain/i.test(part));
      const html = parts.find((part) => /content-type:\s*text\/html/i.test(part));
      if (plain) return decodeMimeText(plain.replace(/^\r?\n/, "").replace(/\r?\n--?\s*$/, ""));
      if (html) return decodeMimeText(html.replace(/^\r?\n/, "").replace(/\r?\n--?\s*$/, "").replace(/<[^>]*>/g, " "));
    }
  }
  if (encoding === "base64") {
    try { return Buffer.from(content.replace(/\s/g, ""), "base64").toString("utf8"); } catch { return content; }
  }
  if (encoding === "quoted-printable") {
    return content.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  }
  if (/text\/html/i.test(contentType)) return content.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  return content;
}

function decodeHeader(value: string): string {
  return value.replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_whole, charset: string, kind: string, data: string) => {
    try {
      const bytes = kind.toLowerCase() === "b" ? Buffer.from(data, "base64") : Buffer.from(data.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))), "binary");
      return new TextDecoder(charset).decode(bytes);
    } catch { return data; }
  });
}

function parseFetched(uid: number, folder: string, response: Buffer): ProfessionalMail {
  const literals = parseLiterals(response);
  const headers = parseHeaders(literals[0]?.toString("utf8") ?? "");
  const rawBody = literals[1]?.toString("utf8") ?? "";
  const body = decodeMimeText(rawBody).trim();
  const flags = response.toString("latin1").match(/FLAGS \(([^)]*)\)/i)?.[1] ?? "";
  const from = decodeHeader(headers["from"] ?? "");
  const subject = decodeHeader(headers["subject"] ?? "(no subject)");
  return {
    uid, folder, from, to: decodeHeader(headers["to"] ?? ""), subject,
    date: headers["date"] ?? "", messageId: headers["message-id"] ?? "",
    references: headers["references"] ?? "", body, snippet: body.replace(/\s+/g, " ").slice(0, 220),
    unread: !/\\Seen/i.test(flags),
    isBounce: /mailer-daemon|postmaster|delivery status|multipart\\/report/i.test(from + " " + subject + " " + (headers["content-type"] ?? "")),
  };
}

function folderFor(label: string, folders: string[]): string {
  if (label === "Inbox") return "INBOX";
  const needle = label === "Sent" ? "Sent Mail" : label === "Drafts" ? "Drafts" : label === "Spam" ? "Spam" : label === "Trash" ? "Trash" : "All Mail";
  return folders.find((name) => name.toLowerCase().includes(needle.toLowerCase())) ?? (label === "Spam" ? "[Gmail]/Spam" : label === "Trash" ? "[Gmail]/Trash" : label === "Sent" ? "[Gmail]/Sent Mail" : label === "Drafts" ? "[Gmail]/Drafts" : "[Gmail]/All Mail");
}

export async function fetchProfessionalMailbox(email: string, appPassword: string, label: string, search = "") {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "P001", `LOGIN ${quote(email)} ${quote(appPassword)}`);
    const listing = await imapCommand(socket, "P002", 'LIST "" "*"');
    const folders = listing.split(/\r?\n/).map((line) => line.match(/"((?:[^"\\]|\\.)*)"\s*$/)?.[1]?.replace(/\\([\\"])/g, "$1")).filter((value): value is string => Boolean(value));
    const folder = folderFor(label, folders);
    await imapCommand(socket, "P003", `EXAMINE ${quote(folder)}`);
    const criteria = search ? `TEXT ${quote(search)}` : "ALL";
    const found = await imapCommand(socket, "P004", `UID SEARCH ${criteria}`);
    const uidLine = found.split(/\r?\n/).find((line) => /^\* SEARCH/i.test(line)) ?? "";
    const uids = (uidLine.replace(/^\* SEARCH\s*/i, "").trim().split(/\s+/).filter(Boolean).map(Number).filter(Number.isSafeInteger)).slice(-30).reverse();
    const messages: ProfessionalMail[] = [];
    for (const uid of uids) {
      const response = await imapCommandBytes(socket, `P${String(messages.length + 5).padStart(3, "0")}`, `UID FETCH ${uid} (UID FLAGS BODY.PEEK[HEADER] BODY.PEEK[TEXT]<0.8192>)`);
      messages.push(parseFetched(uid, folder, response));
    }
    await imapCommand(socket, "P099", "LOGOUT").catch(() => "");
    return { folder, messages };
  } finally { socket.end(); }
}


export async function fetchProfessionalMessage(email: string, appPassword: string, label: string, uid: number) {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "D001", `LOGIN ${quote(email)} ${quote(appPassword)}`);
    const listing = await imapCommand(socket, "D002", 'LIST "" "*"');
    const folders = listing.split(/\r?\n/).map((line) => line.match(/"((?:[^"\\]|\\.)*)"\s*$/)?.[1]?.replace(/\\([\\"])/g, "$1")).filter((value): value is string => Boolean(value));
    const folder = folderFor(label, folders);
    await imapCommand(socket, "D003", `EXAMINE ${quote(folder)}`);
    const response = await imapCommandBytes(socket, "D004", `UID FETCH ${uid} (UID FLAGS BODY.PEEK[HEADER] BODY.PEEK[TEXT])`);
    await imapCommand(socket, "D005", `UID STORE ${uid} +FLAGS.SILENT (\\Seen)`).catch(() => "");
    await imapCommand(socket, "D099", "LOGOUT").catch(() => "");
    return parseFetched(uid, folder, response);
  } finally { socket.end(); }
}

async function smtpReply(socket: TLSSocket): Promise<string> {
  return waitFor(socket, (value) => {
    const lines = value.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return false;
    const firstCode = lines[0]?.slice(0, 3) ?? "";
    const last = lines[lines.length - 1]!;
    return /^\d{3} /.test(last) && last.startsWith(`${firstCode} `);
  });
}

async function smtpLogin(socket: TLSSocket, email: string, appPassword: string) {
  const greeting = await smtpReply(socket);
  if (!greeting.startsWith("220")) throw new Error("SMTP server did not accept the secure connection.");
  socket.write("EHLO eliteconnectere.site\r\n");
  if (!(await smtpReply(socket)).startsWith("250")) throw new Error("SMTP server did not accept EHLO.");
  socket.write("AUTH LOGIN\r\n");
  if (!(await smtpReply(socket)).startsWith("334")) throw new Error("SMTP authentication is unavailable.");
  socket.write(Buffer.from(email).toString("base64") + "\r\n");
  if (!(await smtpReply(socket)).startsWith("334")) throw new Error("SMTP username was rejected.");
  socket.write(Buffer.from(appPassword).toString("base64") + "\r\n");
  if (!(await smtpReply(socket)).startsWith("235")) throw new Error("SMTP App Password authentication failed.");
}

export async function verifyGmailSmtpLogin(email: string, appPassword: string): Promise<void> {
  const socket = await openTls("smtp.gmail.com", 465);
  try {
    await smtpLogin(socket, email, appPassword);
    socket.write("QUIT\r\n");
    await smtpReply(socket).catch(() => "");
  } finally { socket.end(); }
}

export async function sendProfessionalSmtpReply(email: string, appPassword: string, to: string, subject: string, body: string, messageId: string, references: string) {
  const socket = await openTls("smtp.gmail.com", 465);
  try {
    await smtpLogin(socket, email, appPassword);
    socket.write(`MAIL FROM:<${email}>\r\n`);
    if (!(await smtpReply(socket)).startsWith("250")) throw new Error("SMTP rejected the sender address.");
    const address = to.match(/<([^>]+)>/)?.[1] ?? to.trim();
    socket.write(`RCPT TO:<${address}>\r\n`);
    if (!(await smtpReply(socket)).startsWith("250")) throw new Error("SMTP rejected the reply recipient.");
    socket.write("DATA\r\n");
    if (!(await smtpReply(socket)).startsWith("354")) throw new Error("SMTP refused the message body.");
    const safe = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
    const headers = [
      `From: ${email}`, `To: ${safe(to)}`, `Subject: ${safe(subject)}`,
      ...(messageId ? [`In-Reply-To: ${safe(messageId)}`] : []),
      ...(references ? [`References: ${safe(references)}`] : []),
      "MIME-Version: 1.0", 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: 8bit", "",
    ];
    const data = [...headers, body.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..")].join("\r\n");
    socket.write(data + "\r\n.\r\n");
    if (!(await smtpReply(socket)).startsWith("250")) throw new Error("SMTP did not confirm the reply.");
    socket.write("QUIT\r\n");
    await smtpReply(socket).catch(() => "");
  } finally { socket.end(); }
}
