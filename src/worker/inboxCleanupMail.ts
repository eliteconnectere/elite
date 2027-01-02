import { connect, type TLSSocket } from "node:tls";

type MailboxCounts = { folder: string; messages: number | null; unseen: number | null };
export type ProfessionalMail = { uid: number; folder: string; from: string; replyTo: string; to: string; subject: string; date: string; messageId: string; references: string; snippet: string; body: string; unread: boolean; isBounce: boolean };

function openTls(host: string, port: number) {
  return new Promise<TLSSocket>((resolve, reject) => {
    const socket = connect({ host, port, servername: host, rejectUnauthorized: true }, () => resolve(socket));
    socket.setTimeout(45_000, () => socket.destroy(new Error("Mailbox connection timed out.")));
    socket.once("error", reject);
  });
}

function waitFor(socket: TLSSocket, predicate: (buffer: string) => boolean, timeoutMs = 30_000): Promise<string> {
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

function waitForBytes(socket: TLSSocket, predicate: (buffer: Buffer) => boolean, timeoutMs = 45_000): Promise<Buffer> {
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
    const trashFolder = resolveMailboxFolder("Trash", listing, folders);
    const candidates = ["INBOX", trashFolder, ...folders.filter((name) => /spam|junk/i.test(name)).slice(0, 2)];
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

function decodeMimeText(raw: string, inheritedHeaders: Record<string, string> = {}): string {
  const separator = raw.search(/\r?\n\r?\n/);
  // Only treat the prefix as MIME headers when it actually begins with
  // a header field. A top-level text/html body can contain blank lines too;
  // stripping everything before its first blank line corrupts the message.
  const prefix = separator >= 0 ? raw.slice(0, separator) : "";
  const hasPartHeaders = separator >= 0 && /^[A-Za-z0-9-]+:\s*/m.test(prefix) && !/^\s*</.test(raw);
  const ownHeaders = hasPartHeaders ? parseHeaders(prefix) : {};
  const headers = { ...inheritedHeaders, ...ownHeaders };
  const content = hasPartHeaders ? raw.slice(separator).replace(/^\r?\n\r?\n/, "") : raw;
  const contentType = headers["content-type"] ?? "text/plain; charset=UTF-8";
  const encoding = (headers["content-transfer-encoding"] ?? "").trim().toLowerCase();
  const charset = contentType.match(/charset="?([^";\s]+)"?/i)?.[1] ?? "utf-8";

  if (/multipart\//i.test(contentType)) {
    const boundary = contentType.match(/boundary="?([^";\r\n]+)"?/i)?.[1];
    if (!boundary) return "";
    const parts = content.split("--" + boundary)
      .map((part) => part.replace(/^\r?\n/, "").replace(/\r?\n$/, ""))
      .filter((part) => part && part !== "--");
    const decoded = parts.map((part) => decodeMimeText(part)).filter((part) => part.trim());
    // Prefer the human-readable plain-text alternative; use HTML only when no plain part exists.
    const plainPart = parts.find((part) => /^content-type:\s*text\/plain\b/im.test(part));
    const htmlPart = parts.find((part) => /^content-type:\s*text\/html\b/im.test(part));
    if (plainPart) return decodeMimeText(plainPart);
    if (htmlPart) return decodeMimeText(htmlPart);
    return decoded[0] ?? "";
  }

  let decoded = content;
  if (encoding === "base64") {
    try { decoded = new TextDecoder(charset).decode(Buffer.from(content.replace(/\s/g, ""), "base64")); }
    catch { decoded = Buffer.from(content.replace(/\s/g, ""), "base64").toString("utf8"); }
  } else if (encoding === "quoted-printable") {
    const normalized = content.replace(/=\r?\n/g, "");
    const bytes: number[] = [];
    for (let i = 0; i < normalized.length; i++) {
      if (normalized[i] === "=" && /^[0-9a-f]{2}$/i.test(normalized.slice(i + 1, i + 3))) {
        bytes.push(parseInt(normalized.slice(i + 1, i + 3), 16)); i += 2;
      } else {
        const encoded = Buffer.from(normalized[i]!, "utf8");
        bytes.push(...encoded);
      }
    }
    try { decoded = new TextDecoder(charset).decode(Uint8Array.from(bytes)); }
    catch { decoded = Buffer.from(bytes).toString("utf8"); }
  }

  if (/text\/html/i.test(contentType)) {
    return decoded
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
      .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
      .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  return decoded.trim();
}
function decodeHeader(value: string): string {
  return value.replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_whole, charset: string, kind: string, data: string) => {
    try {
      const bytes = kind.toLowerCase() === "b" ? Buffer.from(data, "base64") : Buffer.from(data.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))), "binary");
      return new TextDecoder(charset).decode(bytes);
    } catch { return data; }
  });
}

function makeReadableMessage(value: string): string {
  let text = value.replace(/^\uFEFF/, "").trim();

  // Some mail servers expose the readable text first and append an HTML MIME
  // alternative after a boundary, even when the outer headers are incomplete.
  // In that case, the text before the boundary is the message the user expects.
  const boundaryAt = text.search(/\r?\n--[^\r\n]+/);
  if (boundaryAt > 0) {
    const readablePrefix = text.slice(0, boundaryAt).trim();
    if (readablePrefix && !/^[-=_A-Za-z0-9]{12,}$/.test(readablePrefix)) {
      text = readablePrefix;
    }
  }

  // Never expose MIME part headers or raw HTML as message prose.
  text = text
    .replace(/^Content-(?:Type|Transfer-Encoding|Disposition):[^\r\n]*(?:\r?\n[ \t]+[^\r\n]*)*/gim, "")
    .replace(/<!doctype[^>]*>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9a-f]{2})/gi, (_match, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

function parseFetched(uid: number, folder: string, response: Buffer): ProfessionalMail {
  const literals = parseLiterals(response);
  // Full-message reads contain one RFC822 literal. Preview reads may return
  // header and text literals in different orders, so identify headers by fields.
  const fullMessage = literals.length === 1 ? literals[0]!.toString("utf8") : "";
  const fullSeparator = fullMessage.search(/\r?\n\r?\n/);
  const isFullMessage = Boolean(fullMessage) && fullSeparator >= 0;
  const headerLiteral = literals.find((literal) =>
    /(?:^|\r?\n)(?:from|sender|return-path|reply-to|subject):\s*/im.test(literal.toString("utf8"))
  );
  const headerText = isFullMessage
    ? fullMessage.slice(0, fullSeparator)
    : (headerLiteral ?? literals[0])?.toString("utf8") ?? "";
  const headers = parseHeaders(headerText);
  const bodyLiteral = literals.find((literal) => literal !== headerLiteral);
  const rawBody = isFullMessage
    ? fullMessage.slice(fullSeparator).replace(/^\r?\n\r?\n/, "")
    : bodyLiteral?.toString("utf8") ?? "";
  const decodedBody = decodeMimeText(rawBody, headers).trim();
  const body = makeReadableMessage(decodedBody);
  const flags = response.toString("latin1").match(/FLAGS \(([^)]*)\)/i)?.[1] ?? "";
  const rawFrom = headers["from"] || headers["sender"] || headers["return-path"] ||
    response.toString("utf8").match(/(?:^|\r?\n)From:\s*([^\r\n]+)/i)?.[1] || "";
  const from = decodeHeader(rawFrom);
  const subject = decodeHeader(headers["subject"] ?? "(no subject)");
  return {
    uid, folder, from, replyTo: decodeHeader(headers["reply-to"] ?? ""), to: decodeHeader(headers["to"] ?? ""), subject,
    date: headers["date"] ?? "", messageId: headers["message-id"] ?? "",
    references: headers["references"] ?? "", body, snippet: body.replace(/\s+/g, " ").slice(0, 220),
    unread: !/\\Seen/i.test(flags),
    isBounce: /mailer-daemon|postmaster|delivery status|multipart\/report/i.test(from + " " + subject + " " + (headers["content-type"] ?? "")),
  };
}
function folderFor(label: string, folders: string[]): string {
  if (label === "Inbox") return "INBOX";
  const needle = label === "Sent" ? "Sent Mail" : label === "Drafts" ? "Drafts" : label === "Spam" ? "Spam" : label === "Trash" ? "Trash" : "All Mail";
  return folders.find((name) => name.toLowerCase().includes(needle.toLowerCase())) ?? (label === "Spam" ? "[Gmail]/Spam" : label === "Trash" ? "[Gmail]/Trash" : label === "Sent" ? "[Gmail]/Sent Mail" : label === "Drafts" ? "[Gmail]/Drafts" : "[Gmail]/All Mail");
}

function resolveMailboxFolder(label: string, listing: string, folders: string[]): string {
  // Gmail exposes special-use mailbox attributes independently of the display
  // name. This also finds Trash when the account uses a localized folder name.
  if (label === "Trash") {
    for (const line of listing.split(/\r?\n/)) {
      if (!/\\Trash\b/i.test(line)) continue;
      const names = [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)];
      const rawName = names.at(-1)?.[1];
      if (rawName) return rawName.replace(/\\([\\"])/g, "$1");
    }
  }
  return folderFor(label, folders);
}

function parseSearchUids(response: string): number[] {
  const line = response.split(/\r?\n/).find((item) => /^\* SEARCH/i.test(item)) ?? "";
  const values = line.replace(/^\* SEARCH\s*/i, "").trim();
  if (!values) return [];
  return [...new Set(values.split(/\s+/)
    .filter((value) => /^[1-9]\d*$/.test(value))
    .map(Number)
    .filter((uid) => Number.isSafeInteger(uid) && uid > 0))];
}

function parseGmailMessageIds(response: string): string[] {
  return [...new Set([...response.matchAll(/\bX-GM-MSGID\s+(\d+)\b/gi)].map((match) => match[1]!))];
}

function uidSet(uids: number[]): string {
  return [...new Set(uids.filter((uid) => Number.isSafeInteger(uid) && uid > 0))].join(",");
}

export async function fetchProfessionalMailbox(email: string, appPassword: string, label: string, search = "", offset = 0, limit = 100) {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "P001", `LOGIN ${quote(email)} ${quote(appPassword)}`);
    const listing = await imapCommand(socket, "P002", 'LIST "" "*"');
    const folders = listing.split(/\r?\n/).map((line) => line.match(/"((?:[^"\\]|\\.)*)"\s*$/)?.[1]?.replace(/\\([\\"])/g, "$1")).filter((value): value is string => Boolean(value));
    const folder = resolveMailboxFolder(label, listing, folders);
    await imapCommand(socket, "P003", `EXAMINE ${quote(folder)}`);
    const criteria = search ? `TEXT ${quote(search)}` : "ALL";
    const found = await imapCommand(socket, "P004", `UID SEARCH ${criteria}`);
    const matchingUids = parseSearchUids(found);
    const unseenResponse = await imapCommand(socket, "P005", "UID SEARCH UNSEEN");
    const unseenUids = new Set(parseSearchUids(unseenResponse));
    const total = matchingUids.length;
    const unread = matchingUids.filter((uid) => unseenUids.has(uid)).length;
    const safeOffset = Math.max(0, Math.floor(offset));
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    const end = Math.max(0, matchingUids.length - safeOffset);
    const start = Math.max(0, end - safeLimit);
    const uids = matchingUids.slice(start, end).reverse();
    const hasMore = start > 0;
    const messages: ProfessionalMail[] = [];
    for (const uid of uids) {
      const response = await imapCommandBytes(socket, `P${String(messages.length + 6).padStart(3, "0")}`, `UID FETCH ${uid} (UID FLAGS BODY.PEEK[HEADER] BODY.PEEK[TEXT]<0.8192>)`);
      messages.push(parseFetched(uid, folder, response));
    }
    await imapCommand(socket, "P099", "LOGOUT").catch(() => "");
    return { folder, messages, total, unread, loaded: messages.length, searchActive: Boolean(search), hasMore, nextOffset: safeOffset + messages.length };
  } finally { socket.end(); }
}


export async function fetchProfessionalMessage(email: string, appPassword: string, label: string, uid: number) {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "D001", `LOGIN ${quote(email)} ${quote(appPassword)}`);
    const listing = await imapCommand(socket, "D002", 'LIST "" "*"');
    const folders = listing.split(/\r?\n/).map((line) => line.match(/"((?:[^"\\]|\\.)*)"\s*$/)?.[1]?.replace(/\\([\\"])/g, "$1")).filter((value): value is string => Boolean(value));
    const folder = resolveMailboxFolder(label, listing, folders);
    // Opening a message must use a writable mailbox selection so the Seen flag
    // is persisted to Gmail rather than silently failing under EXAMINE.
    await imapCommand(socket, "D003", `SELECT ${quote(folder)}`);
    const response = await imapCommandBytes(socket, "D004", `UID FETCH ${uid} (UID FLAGS BODY.PEEK[])`);
    await imapCommand(socket, "D005", `UID STORE ${uid} +FLAGS.SILENT (\\Seen)`).catch(() => "");
    await imapCommand(socket, "D099", "LOGOUT").catch(() => "");
    return parseFetched(uid, folder, response);
  } finally { socket.end(); }
}


export async function updateProfessionalMailboxMessages(
  email: string,
  appPassword: string,
  label: string,
  uids: number[],
  action: "read" | "unread" | "trash" | "restore" | "delete" | "emptyTrash" | "markAllRead",
) {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "M001", "LOGIN " + quote(email) + " " + quote(appPassword));
    const listing = await imapCommand(socket, "M002", 'LIST "" "*"');
    const folders = listing.split(/\r?\n/).map((line) => line.match(/"((?:[^"\\]|\\.)*)"\s*$/)?.[1]?.replace(/\\([\\"])/g, "$1")).filter((value): value is string => Boolean(value));

    // Trash actions always operate inside Gmail's actual special-use Trash mailbox.
    // Restore moves FROM Trash to Inbox; normal trash moves FROM the selected folder TO Trash.
    const sourceLabel = action === "restore" || action === "delete" || action === "emptyTrash" ? "Trash" : label;
    const sourceFolder = resolveMailboxFolder(sourceLabel, listing, folders);
    const trashFolder = resolveMailboxFolder("Trash", listing, folders);
    const destinationFolder = action === "trash" ? trashFolder : action === "restore" ? "INBOX" : "";
    await imapCommand(socket, "M003", "SELECT " + quote(sourceFolder));

    let targets = [...new Set(uids.filter((uid) => Number.isSafeInteger(uid) && uid > 0))];
    if (action === "emptyTrash" || action === "markAllRead") {
      const found = await imapCommand(socket, "M004", "UID SEARCH ALL");
      targets = parseSearchUids(found);
    }

    const set = uidSet(targets);
    // Gmail UIDs are mailbox-scoped. X-GM-MSGID is the stable identity across labels.
    // Capture it before changing labels so destination verification is not based on old UIDs.
    let gmailMessageIds: string[] = [];
    if (targets.length && (action === "trash" || action === "restore")) {
      // Fetch each selected UID separately. Gmail can return partial FETCH
      // responses for a UID set when cached mailbox UIDs have gone stale; a
      // single bulk response must not be mistaken for a complete identity map.
      for (const uid of targets) {
        const identityResponse = await imapCommand(socket, "M011", "UID FETCH " + uid + " (UID X-GM-MSGID)");
        const ids = parseGmailMessageIds(identityResponse);
        if (ids.length !== 1) {
          throw new Error("One or more selected messages are no longer available in this Gmail folder. Refresh the mailbox and select the current messages again. No messages were moved.");
        }
        gmailMessageIds.push(ids[0]!);
      }
    }

    if (targets.length) {
      if (action === "markAllRead" || action === "read") {
        await imapCommand(socket, "M005", "UID STORE " + set + " +FLAGS.SILENT (\\Seen)");
      } else if (action === "unread") {
        await imapCommand(socket, "M005", "UID STORE " + set + " -FLAGS.SILENT (\\Seen)");
      } else if (action === "trash") {
        // Gmail documents X-GM-LABELS STORE for changing message labels.
        // Adding \Trash and removing \Inbox makes the message appear in Trash, not Inbox.
        await imapCommand(socket, "M005", "UID STORE " + set + " +X-GM-LABELS.SILENT (\\Trash)");
        await imapCommand(socket, "M006", "UID STORE " + set + " -X-GM-LABELS.SILENT (\\Inbox)");
      } else if (action === "restore") {
        await imapCommand(socket, "M005", "UID STORE " + set + " -X-GM-LABELS.SILENT (\\Trash)");
        await imapCommand(socket, "M006", "UID STORE " + set + " +X-GM-LABELS.SILENT (\\Inbox)");
      } else if (action === "delete" || action === "emptyTrash") {
        const capabilities = await imapCommand(socket, "M007", "CAPABILITY");
        const capabilityLine = capabilities.split(/\r?\n/).find((line) => /^\* CAPABILITY/i.test(line)) ?? "";
        if (!/\bUIDPLUS\b/i.test(capabilityLine)) {
          throw new Error("Gmail's IMAP connection does not advertise UIDPLUS. Permanent deletion was stopped because EXPUNGE could also remove other messages marked for deletion. Trash and Restore can still work; permanent deletion needs the Gmail API permission.");
        }
        await imapCommand(socket, "M005", "UID STORE " + set + " +FLAGS.SILENT (\\Deleted)");
        // UID EXPUNGE affects only the UIDs selected above. Never use mailbox-wide EXPUNGE here.
        await imapCommand(socket, "M006", "UID EXPUNGE " + set);
      }
    }

    // Verify against the destination mailbox, not the source. Gmail All Mail can
    // still contain a message after its Inbox label is removed.
    let remaining = 0;
    let verified = false;
    if (action === "emptyTrash") {
      const check = await imapCommand(socket, "M009", "UID SEARCH ALL");
      remaining = parseSearchUids(check).length;
      verified = remaining === 0;
    } else if (action === "delete") {
      const check = await imapCommand(socket, "M009", "UID SEARCH UID " + set);
      remaining = parseSearchUids(check).length;
      verified = remaining === 0;
    } else if (action === "trash" || action === "restore") {
      const destination = action === "trash" ? trashFolder : "INBOX";
      await imapCommand(socket, "M009", "SELECT " + quote(destination));
      let foundCount = 0;
      for (const gmailMessageId of gmailMessageIds) {
        const check = await imapCommand(socket, "M010", "UID SEARCH X-GM-MSGID " + gmailMessageId);
        if (parseSearchUids(check).length > 0) foundCount += 1;
      }
      remaining = targets.length - foundCount;
      verified = foundCount === targets.length;
    } else {
      verified = true;
    }

    await imapCommand(socket, "M099", "LOGOUT").catch(() => "");
    return {
      updated: targets.length,
      attempted: targets.length,
      remaining,
      verified,
      action,
      folder: sourceFolder,
    };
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
