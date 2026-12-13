import PostalMime from "postal-mime";
import { notificationThreadId } from "../../lib/planetSuzyMail.mjs";

// Keep only unquoted tokens outside RFC 8601 comments. A result written inside
// a reason string or nested comment must never count as a method result.
function authenticatedSender(header, forum, envelopeFrom) {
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
  if (!/^mx\.cloudflare\.net(?:\s+1)?$/.test(authority) || dmarc.length > 1) return false;
  if (/^dmarc\s*=\s*pass(?:\s|$)/.test(dmarc[0])) return true;
  // The forum has no DMARC policy. Only accept aligned results from the
  // receiving MX in that case. An explicit DMARC failure is always final.
  if (!forum || (dmarc.length && !/^dmarc\s*=\s*none(?:\s|$)/.test(dmarc[0]))) return false;
  const alignedSPF = /^[^@\s<>]+@planetsuzy\.org$/i.test(envelopeFrom ?? "") &&
    results.some(result => /^spf\s*=\s*pass(?:\s|$)/.test(result));
  const alignedDKIM = results.some(result => /^dkim\s*=\s*pass(?:\s|$)/.test(result) &&
    /\sheader\.d\s*=\s*planetsuzy\.org(?:\s|$)/.test(result));
  return alignedSPF || alignedDKIM;
}

export async function receiveMail(message, env, request = fetch) {
  if (message.to.toLowerCase() !== env.INBOUND_ADDRESS || message.rawSize > 4 * 1024 * 1024) {
    return message.setReject("Unsupported recipient or message size.");
  }
  const mail = await PostalMime.parse(message.raw);
  const auth = mail.headers.find(h => h.key === "authentication-results");
  const sender = mail.from?.address?.toLowerCase();
  const forum = /^[^@\s<>]+@planetsuzy\.org$/.test(sender ?? "");
  const outlook = env.OUTLOOK_MAILBOX?.trim().toLowerCase();
  if (mail.headers.filter(h => h.key === "from").length !== 1 || !auth || !sender ||
      (!forum && sender !== outlook) || !authenticatedSender(auth.value, forum, message.from)) {
    return message.setReject("Unrecognized sender.");
  }
  // Outlook normally includes text/plain. Some forwards contain only HTML
  // with the thread URL as the visible link text.
  const threadId = (!forum || sender === "webmaster@planetsuzy.org") && (
    notificationThreadId(mail.text) ||
    notificationThreadId(mail.html?.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " "))
  );
  if (!threadId) {
    // Account, recovery and unrecognised forum mail must reach the owner.
    // Never reflect Outlook forwards back to their sender.
    if (!forum) return;
    if (!outlook || outlook === env.INBOUND_ADDRESS) throw new Error("Missing mailbox destination.");
    await message.forward(outlook);
    return;
  }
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
