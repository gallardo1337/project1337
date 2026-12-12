import PostalMime from "postal-mime";
import { notificationThreadId } from "../../lib/planetSuzyMail.mjs";

// Keep only unquoted tokens outside RFC 8601 comments. A result written inside
// a reason string or nested comment must never count as a method result.
function cloudflareDmarcPass(header) {
  let tokens = "";
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < header.length; i++) {
    const c = header[i];
    if ((quoted || depth) && c === "\\") { i++; continue; }
    if (!quoted && c === "(") { depth++; tokens += " "; continue; }
    if (!quoted && c === ")") { if (!depth) return false; depth--; continue; }
    if (depth) continue;
    if (c === '"') { quoted = !quoted; tokens += "_"; continue; }
    if (!quoted) tokens += c;
  }
  if (depth || quoted) return false;
  const [authority, ...results] = tokens.split(";").map(s => s.trim().toLowerCase());
  const dmarc = results.filter(result => /^dmarc\s*=/.test(result));
  return /^mx\.cloudflare\.net(?:\s+1)?$/.test(authority) &&
    dmarc.length === 1 && /^dmarc\s*=\s*pass(?:\s|$)/.test(dmarc[0]);
}

export async function receiveMail(message, env, request = fetch) {
  if (message.to.toLowerCase() !== env.INBOUND_ADDRESS || message.rawSize > 4 * 1024 * 1024) {
    return message.setReject("Unsupported recipient or message size.");
  }
  const mail = await PostalMime.parse(message.raw);
  const auth = mail.headers.find(h => h.key === "authentication-results");
  const sender = mail.from?.address?.toLowerCase();
  if (mail.headers.filter(h => h.key === "from").length !== 1 || !auth ||
      !cloudflareDmarcPass(auth.value) || !sender ||
      (sender !== "webmaster@planetsuzy.org" && sender !== env.OUTLOOK_MAILBOX?.toLowerCase())) {
    return message.setReject("Unrecognized sender.");
  }
  // Outlook normally includes text/plain. Some forwards contain only HTML
  // with the thread URL as the visible link text.
  const threadId = notificationThreadId(mail.text) ||
    notificationThreadId(mail.html?.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " "));
  if (!threadId) return;
  const identity = mail.messageId || [mail.date, mail.subject, mail.text || mail.html].join("\n");
  const digest = await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode([env.INBOUND_ADDRESS, sender, threadId, identity].join("\n")));
  const messageHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const response = await request(env.IMPORT_URL, {
    // Workerd supports manual redirects. Reject 3xx below without forwarding the key.
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + env.PLANET_MAIL_IMPORT_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ threadId, messageHash, receivedAt: new Date().toISOString() }),
  });
  if (!response.ok) throw new Error("My1337 import failed (HTTP " + response.status + ").");
}

export default { email: (message, env) => receiveMail(message, env) };
