import { connect, type TLSSocket } from "node:tls";

type MailboxCounts = { folder: string; messages: number | null; unseen: number | null };
export type ProfessionalMail = { uid: number; gmailMessageId: string; folder: string; from: string; replyTo: string; to: string; subject: string; date: string; messageId: string; references: string; snippet: string; body: string; unread: boolean; isBounce: boolean };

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
    // Never emit an empty stable ID: if Gmail's X-GM-MSGID is missing from a
    // chunk, fall back to the IMAP UID prefixed with "u" so the row still
    // has a unique, openable identity instead of "" (which the server then
    // rejected with "Choose a valid message first" on tap).
    uid, gmailMessageId: parseGmailMessageIds(response.toString("latin1"))[0] ?? `u${uid}`, folder, from, replyTo: decodeHeader(headers["reply-to"] ?? ""), to: decodeHeader(headers["to"] ?? ""), subject,
    date: headers["date"] ?? "", messageId: headers["message-id"] ?? "",
    references: headers["references"] ?? "", body, snippet: body.replace(/\s+/g, " ").slice(0, 220),
    unread: !/\\Seen/i.test(flags),
    // Conservative classification: a sender name alone is not enough. Prefer
    // machine-readable delivery reports or delivery-failure language in the body.
    isBounce: /multipart\/report|message\/delivery-status/i.test(headers["content-type"] ?? "")
      || Boolean(headers["x-failed-recipients"])
      || (/mailer-daemon|postmaster|mail delivery subsystem|undelivered mail returned to sender/i.test(from + " " + subject)
        && /delivery status|delivery failure|undeliverable|could not be delivered|returned mail|recipient address rejected|diagnostic-code|final-recipient|status: [245]\.\d/i.test(subject + " " + body)),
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

// Gmail-style search without the API: honour from:/subject:/to: operators and
// fall back to a header+body text search for plain words, instead of only
// searching message bodies like the old TEXT criteria did.
function imapSearchCriteria(search: string): string {
  const raw = search.trim().replace(/\s+/g, " ");
  if (!raw) return "ALL";
  const operator = (name: string, field: string) => {
    const match = raw.match(new RegExp(`${name}:\\s*"?([^"\\s]+)"?`, "i"));
    return match ? `${field} ${quote(match[1]!)}` : "";
  };
  const from = operator("from", "FROM");
  const subject = operator("subject", "SUBJECT");
  const to = operator("to", "TO");
  const parts = [from, subject, to].filter(Boolean);
  if (parts.length) return parts.join(" ");
  return `OR HEADER Subject ${quote(raw)} TEXT ${quote(raw)}`;
}

// Split one IMAP FETCH response into per-message chunks by untagged FETCH
// lines so a whole page can be fetched in a single round trip instead of
// 100 sequential request/response pairs (the main cause of slow loads and
// serverless timeouts).
function splitFetchResponses(response: Buffer): Buffer[] {
  const text = response.toString("latin1");
  const starts: number[] = [];
  const marker = /\* \d+ FETCH /g;
  let match: RegExpExecArray | null;
  while ((match = marker.exec(text))) starts.push(match.index);
  if (!starts.length) return response.length ? [response] : [];
  return starts.map((start, index) => response.subarray(start, starts[index + 1] ?? response.length));
}

function uidFromFetchChunk(chunk: Buffer): number | null {
  const match = chunk.toString("latin1").match(/\* \d+ FETCH[\s\S]*?\bUID\s+(\d+)/i);
  return match ? Number(match[1]) : null;
}

async function fetchPreviewBatch(socket: TLSSocket, tag: string, uids: number[]): Promise<Map<number, Buffer>> {
  const byUid = new Map<number, Buffer>();
  if (!uids.length) return byUid;
  const response = await imapCommandBytes(socket, tag, `UID FETCH ${uidSet(uids)} (UID X-GM-MSGID FLAGS BODY.PEEK[HEADER] BODY.PEEK[TEXT]<0.8192>)`);
  for (const chunk of splitFetchResponses(response)) {
    const uid = uidFromFetchChunk(chunk);
    if (uid != null) byUid.set(uid, chunk);
  }
  return byUid;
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
    const criteria = imapSearchCriteria(search);
    const found = await imapCommand(socket, "P004", `UID SEARCH ${criteria}`);
    const matchingUids = parseSearchUids(found);
    // Count unread within the same search: search the folder for unseen mail
    // and intersect, or (when searching) search unseen with the same criteria.
    const unseenCriteria = search ? `${criteria} UNSEEN` : "UNSEEN";
    const unseenResponse = await imapCommand(socket, "P005", `UID SEARCH ${unseenCriteria}`);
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
    // Fetch the page in batches of 25 on the same connection: ~4 round trips
    // instead of 100, so a page returns in seconds rather than timing out.
    const batchSize = 25;
    for (let index = 0; index < uids.length; index += batchSize) {
      const batch = uids.slice(index, index + batchSize);
      const tag = `P${String(6 + Math.floor(index / batchSize)).padStart(3, "0")}`;
      const fetched = await fetchPreviewBatch(socket, tag, batch);
      for (const uid of batch) {
        const chunk = fetched.get(uid);
        if (chunk) messages.push(parseFetched(uid, folder, chunk));
      }
    }
    await imapCommand(socket, "P099", "LOGOUT").catch(() => "");
    return { folder, messages, total, unread, loaded: messages.length, searchActive: Boolean(search), hasMore, nextOffset: safeOffset + messages.length };
  } finally { socket.end(); }
}


/**
 * Fast per-folder counts for the Gmail-style sidebar badges. STATUS asks
 * Gmail directly (no SEARCH, no message fetch), so every folder's total +
 * unread can refresh in well under a second — this is what real Gmail shows
 * next to Inbox/Sent/Drafts/Spam/All Mail/Trash.
 */
export async function fetchProfessionalFolderCounts(
  email: string,
  appPassword: string,
  labels: string[],
): Promise<Record<string, { total: number; unread: number }>> {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "C001", `LOGIN ${quote(email)} ${quote(appPassword)}`);
    const listing = await imapCommand(socket, "C002", 'LIST "" "*"');
    const folders = listing.split(/\r?\n/).map((line) => line.match(/"((?:[^"\\]|\\.)*)"\s*$/)?.[1]?.replace(/\\([\\"])/g, "$1")).filter((value): value is string => Boolean(value));
    const result: Record<string, { total: number; unread: number }> = {};
    let step = 3;
    for (const label of labels) {
      const folder = resolveMailboxFolder(label, listing, folders);
      const tag = `C${String(step).padStart(3, "0")}`;
      step += 1;
      try {
        const status = await imapCommand(socket, tag, `STATUS ${quote(folder)} (MESSAGES UNSEEN)`);
        const values = status.match(/\(MESSAGES (\d+) UNSEEN (\d+)\)/i);
        result[label] = values ? { total: Number(values[1]), unread: Number(values[2]) } : { total: 0, unread: 0 };
      } catch {
        result[label] = { total: 0, unread: 0 };
      }
    }
    await imapCommand(socket, "C099", "LOGOUT").catch(() => "");
    return result;
  } finally { socket.end(); }
}

/**
 * Newest Inbox message IDs only (no previews, no bodies) for the arrival
 * watcher: SEARCH ALL for the newest UIDs, then one tiny FETCH for their
 * X-GM-MSGIDs. Cheap enough to run every minute for every connected
 * account, unlike a full 100-message preview page.
 */
export async function fetchInboxHeadIds(email: string, appPassword: string, limit = 30): Promise<string[]> {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "H001", `LOGIN ${quote(email)} ${quote(appPassword)}`);
    await imapCommand(socket, "H002", `EXAMINE ${quote("INBOX")}`);
    const found = await imapCommand(socket, "H003", "UID SEARCH ALL");
    const uids = parseSearchUids(found).slice(-Math.max(1, Math.min(100, limit)));
    if (!uids.length) {
      await imapCommand(socket, "H099", "LOGOUT").catch(() => "");
      return [];
    }
    const response = await imapCommandBytes(socket, "H004", `UID FETCH ${uidSet(uids)} (UID X-GM-MSGID)`);
    await imapCommand(socket, "H099", "LOGOUT").catch(() => "");
    const ids: string[] = [];
    for (const chunk of splitFetchResponses(response)) {
      const uid = uidFromFetchChunk(chunk);
      const gmailId = parseGmailMessageIds(chunk.toString("latin1"))[0];
      if (gmailId) ids.push(gmailId);
      else if (uid != null) ids.push(`u${uid}`);
    }
    return ids;
  } finally { socket.end(); }
}

export async function fetchProfessionalMessage(email: string, appPassword: string, label: string, gmailMessageId: string) {
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "D001", `LOGIN ${quote(email)} ${quote(appPassword)}`);
    const listing = await imapCommand(socket, "D002", 'LIST "" "*"');
    const folders = listing.split(/\r?\n/).map((line) => line.match(/"((?:[^"\\]|\\.)*)"\s*$/)?.[1]?.replace(/\\([\\"])/g, "$1")).filter((value): value is string => Boolean(value));
    const folder = resolveMailboxFolder(label, listing, folders);
    await imapCommand(socket, "D003", `SELECT ${quote(folder)}`);
    // Fallback rows carry a u<uid> identity (see parseFetched): fetch that
    // UID directly instead of searching by X-GM-MSGID.
    const fallbackUid = /^u(\d{1,20})$/.exec(gmailMessageId)?.[1];
    const matches = fallbackUid
      ? [Number(fallbackUid)]
      : parseSearchUids(await imapCommand(socket, "D004", `UID SEARCH X-GM-MSGID ${gmailMessageId}`));
    const uid = matches[0];
    if (!uid) throw new Error("This message is no longer in the selected Gmail folder. Refresh the folder and try again.");
    const response = await imapCommandBytes(socket, "D005", `UID FETCH ${uid} (UID X-GM-MSGID FLAGS BODY.PEEK[])`);
    await imapCommand(socket, "D006", `UID STORE ${uid} +FLAGS.SILENT (\\Seen)`).catch(() => "");
    await imapCommand(socket, "D099", "LOGOUT").catch(() => "");
    return parseFetched(uid, folder, response);
  } finally { socket.end(); }
}


export async function updateProfessionalMailboxMessages(
  email: string,
  appPassword: string,
  label: string,
  gmailMessageIds: string[],
  action: "read" | "unread" | "trash" | "restore" | "delete" | "emptyTrash" | "markAllRead" | "trashAll" | "deleteAll",
) {
  const deadline = Date.now() + 90_000;
  const checkDeadline = () => {
    if (Date.now() > deadline) throw new Error("Gmail is taking too long. The action was stopped safely — refresh the folder and try again with fewer messages selected.");
  };
  const batched = (uids: number[], size = 100): number[][] => {
    const chunks: number[][] = [];
    for (let i = 0; i < uids.length; i += size) chunks.push(uids.slice(i, i + size));
    return chunks;
  };
  // Whole-folder actions that move/delete EVERY message currently in the
  // folder (trashAll / deleteAll / emptyTrash). markAllRead is also
  // whole-folder but never removes messages, so it is handled separately.
  const wholeFolderMove = action === "trashAll" || action === "deleteAll" || action === "emptyTrash";
  const socket = await openTls("imap.gmail.com", 993);
  try {
    await waitFor(socket, (value) => /^\* OK/m.test(value));
    await imapCommand(socket, "M001", "LOGIN " + quote(email) + " " + quote(appPassword));
    const listing = await imapCommand(socket, "M002", 'LIST "" "*"');
    const folders = listing.split(/\r?\n/).map((line) => line.match(/"((?:[^"\\]|\\.)*)"\s*$/)?.[1]?.replace(/\\([\\"])/g, "$1")).filter((value): value is string => Boolean(value));
    const sourceLabel = action === "restore" || action === "delete" || action === "emptyTrash" || action === "deleteAll" ? "Trash" : label;
    const sourceFolder = resolveMailboxFolder(sourceLabel, listing, folders);
    const trashFolder = resolveMailboxFolder("Trash", listing, folders);
    await imapCommand(socket, "M003", "SELECT " + quote(sourceFolder));

    // Resolve stable Gmail IDs to UIDs in the selected folder with ONE
    // search per batch of 50 IDs instead of one search per message.
    // IMAP SEARCH syntax: an OR needs exactly two operands, so a flat
    // "OR a OR b OR c" chain is rejected by Gmail ("Could not parse
    // command"). Build a properly nested binary tree instead:
    //   (OR (OR a b) (OR c d)) ... with parentheses around each pair.
    const resolveUids = async (stableIds: string[]): Promise<number[]> => {
      const resolved: number[] = [];
      for (let i = 0; i < stableIds.length; i += 50) {
        checkDeadline();
        const batch = stableIds.slice(i, i + 50);
        const orTree = (terms: string[]): string => {
          if (terms.length === 1) return terms[0]!;
          const mid = Math.floor(terms.length / 2);
          return `(OR ${orTree(terms.slice(0, mid))} ${orTree(terms.slice(mid))})`;
        };
        const criteria = orTree(batch.map((id) => `X-GM-MSGID ${id}`));
        const found = await imapCommand(socket, "M011", `UID SEARCH ${criteria}`);
        resolved.push(...parseSearchUids(found));
      }
      return [...new Set(resolved)];
    };

    let targets: number[] = [];
    let stableIds = [...new Set(gmailMessageIds.filter((id) => /^\d{1,30}$/.test(id)))];
    if (wholeFolderMove || action === "markAllRead") {
      const found = await imapCommand(socket, "M004", "UID SEARCH ALL");
      targets = parseSearchUids(found);
    } else {
      // Idempotent: messages already moved out of this folder (e.g. moved in
      // an earlier batch/action and still selected on screen) are simply
      // skipped — the ones still here are moved. Never fail the whole
      // action because Gmail reports fewer UIDs than were requested.
      targets = await resolveUids(stableIds);
    }
    // Whole-folder moves act in batches of 500 UIDs per STORE/EXPUNGE so a
    // folder with 11,000+ messages never builds one giant IMAP command.
    // The 90s deadline above still stops a single run safely; callers loop
    // this function (fresh SEARCH ALL each time) until the folder is empty.
    const moveBatchSize = wholeFolderMove ? 500 : 100;
    for (const batch of batched(targets, moveBatchSize)) {
      checkDeadline();
      const set = uidSet(batch);
      if (!set) continue;
      if (action === "markAllRead" || action === "read") {
        await imapCommand(socket, "M005", "UID STORE " + set + " +FLAGS.SILENT (\\Seen)");
      } else if (action === "unread") {
        await imapCommand(socket, "M005", "UID STORE " + set + " -FLAGS.SILENT (\\Seen)");
      } else if (action === "trash" || action === "trashAll") {
        await imapCommand(socket, "M005", "UID STORE " + set + " +X-GM-LABELS.SILENT (\\Trash)");
        await imapCommand(socket, "M006", "UID STORE " + set + " -X-GM-LABELS.SILENT (\\Inbox)");
      } else if (action === "restore") {
        await imapCommand(socket, "M005", "UID STORE " + set + " -X-GM-LABELS.SILENT (\\Trash)");
        await imapCommand(socket, "M006", "UID STORE " + set + " +X-GM-LABELS.SILENT (\\Inbox)");
      } else if (action === "delete" || action === "emptyTrash" || action === "deleteAll") {
        const capabilities = await imapCommand(socket, "M007", "CAPABILITY");
        const capabilityLine = capabilities.split(/\r?\n/).find((line) => /^\* CAPABILITY/i.test(line)) ?? "";
        if (!/\bUIDPLUS\b/i.test(capabilityLine)) {
          throw new Error("Gmail's IMAP connection does not advertise UIDPLUS. Permanent deletion was stopped because EXPUNGE could also remove other messages marked for deletion. Trash and Restore can still work; permanent deletion needs the Gmail API permission.");
        }
        await imapCommand(socket, "M005", "UID STORE " + set + " +FLAGS.SILENT (\\Deleted)");
        await imapCommand(socket, "M006", "UID EXPUNGE " + set);
      }
    }

    let remaining = 0;
    let verified = false;
    if (wholeFolderMove) {
      const check = await imapCommand(socket, "M009", "UID SEARCH ALL");
      remaining = parseSearchUids(check).length;
      // For trashAll/deleteAll a 90s run may legitimately leave messages
      // behind for the next loop pass. Progress (updated > 0 with fewer
      // remaining) counts as a successful batch, not a failure — callers
      // loop until remaining hits 0 or progress stalls.
      verified = remaining === 0 || targets.length > 0;
    } else if (action === "delete") {
      const stillThere = await resolveUids(stableIds);
      remaining = stillThere.length;
      verified = remaining === 0;
    } else if (action === "trash" || action === "restore") {
      const destination = action === "trash" ? trashFolder : "INBOX";
      await imapCommand(socket, "M009", "SELECT " + quote(destination));
      const foundInDestination = await resolveUids(stableIds);
      remaining = stableIds.length - foundInDestination.length;
      verified = foundInDestination.length === stableIds.length;
    } else {
      verified = true;
    }
    await imapCommand(socket, "M099", "LOGOUT").catch(() => "");
    return { updated: targets.length, attempted: targets.length, remaining, verified, action, folder: sourceFolder, folderTotal: targets.length + remaining };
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
