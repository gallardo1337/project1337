import test from "node:test";
import assert from "node:assert/strict";
import { notificationThreadId, planetThreadId, planetUpdateRows } from "../lib/planetSuzyMail.mjs";
import { receiveMail } from "../cloudflare/planet-mail/worker.mjs";

const link = "http://planetsuzy.org/showthread.php?t=359640&goto=newpost";

test("counts all seven notifications even if only five threads have profiles", () => {
  const actors = [1, 2, 3, 4, 5].map(id => ({
    id, name: "Profile " + id, planetsuzy_url: "https://planetsuzy.org/t" + id + "-p9999-test.html",
  }));
  const mail = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(id => [id, { unreadThrough: String(id) }]));
  const { rows, unreadCount } = planetUpdateRows(actors, mail);
  assert.equal(unreadCount, 7);
  assert.equal(rows.length, 7);
  assert.deepEqual(rows.filter(row => row.withoutProfile).map(row => row.threadId), ["6", "7"]);
  assert.equal(rows[5].planetsuzy_url, "https://www.planetsuzy.org/showthread.php?t=6&goto=newpost");
  mail[6].unreadThrough = null;
  const linked = planetUpdateRows([...actors, { id: 8, planetsuzy_url: rows[5].planetsuzy_url }], mail);
  assert.equal(linked.unreadCount, 6);
  assert.deepEqual(linked.rows.filter(row => row.threadId === "6").map(row => row.id), [8]);
});

test("shows mail without any profiles, ignores invalid IDs and counts shared threads once", () => {
  const mail = { "359640": { unreadThrough: "8" }, "9&foo": { unreadThrough: "9" } };
  assert.equal(planetUpdateRows([], mail).rows.length, 1);
  const actors = [1, 2].map(id => ({ id, planetsuzy_url: link }));
  assert.equal(planetUpdateRows(actors, mail).unreadCount, 1);
  assert.equal(planetUpdateRows(actors, null).unreadCount, 0);
});

function mailBody(url) {
  return "Someone has just replied to a thread you have subscribed to entitled - Test - in the forum.\n\n" +
    "This thread is located at:\n" + url + "\n\nHere is the message that has just been posted:\n" +
    "This thread is located at:\nhttps://planetsuzy.org/showthread.php?t=999&goto=newpost";
}

test("maps the actual subscription link and a stored last-page URL to the same thread", () => {
  assert.equal(planetThreadId("http://www.planetsuzy.org/t359640-p9999-example.html"), "359640");
  assert.equal(notificationThreadId(mailBody(link)), "359640");
  assert.equal(notificationThreadId(mailBody(link.replace("&", "&amp;"))), "359640");
  const wrapped = new URL("https://nam01.safelinks.protection.outlook.com/");
  wrapped.searchParams.set("url", link);
  assert.equal(notificationThreadId("Forwarded message\n" + mailBody(wrapped.href)), "359640");
});

test("ignores links in post text, unsubscribe links, and unrelated domains", () => {
  for (const url of [link.replace("planetsuzy.org", "planetsuzy.org.example.com"),
    link.replace("/showthread.php", "/subscription.php"), link.replace("goto=newpost", "page=7")]) {
    assert.equal(notificationThreadId(mailBody(url)), null);
  }
  assert.equal(notificationThreadId("This thread is located at:\n" + link), null);
});

const config = {
  INBOUND_ADDRESS: "planet@updates.example.com",
  IMPORT_URL: "https://beta.example.com/api/planet-updates/mail",
  OUTLOOK_MAILBOX: "monitor@outlook.com",
  PLANET_MAIL_IMPORT_KEY: "test",
};

function envelope({ sender = config.OUTLOOK_MAILBOX, auth = "mx.cloudflare.net; dmarc=pass",
  content = mailBody(link), type = "text/plain", id = "test-1" } = {}) {
  const raw = [
    "Authentication-Results: " + auth,
    "Authentication-Results: mx.cloudflare.net; dmarc=pass",
    "From: <" + sender + ">",
    "Message-ID: <" + id + "@example.org>",
    "Content-Type: " + type + "; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "", Buffer.from(content).toString("base64"),
  ].join("\r\n");
  return {
    from: sender, to: config.INBOUND_ADDRESS, rawSize: raw.length, raw: new Response(raw).body,
    setReject(reason) { this.rejection = reason; },
  };
}

test("direct forum subscriptions require aligned authentication with or without a DMARC policy", async () => {
  for (const result of ["dmarc=pass", "spf=pass; dmarc=none", "dkim=pass header.d=planetsuzy.org"]) {
    const message = envelope({ sender: "webmaster@planetsuzy.org", auth: "mx.cloudflare.net; " + result });
    if (result.startsWith("dkim")) message.from = "mail@example.net";
    let imported;
    await receiveMail(message, config, async (_, options) => {
      imported = JSON.parse(options.body);
      return Response.json({ ok: true });
    });
    assert.equal(imported.threadId, "359640");
    assert.deepEqual(Object.keys(imported).sort(), ["messageHash", "receivedAt", "threadId"]);
  }
});

test("only authenticated forum account mail goes to the verified mailbox, never to the import API", async () => {
  for (const sender of ["webmaster@planetsuzy.org", "accounts@planetsuzy.org"]) {
    const message = envelope({ sender, auth: "mx.cloudflare.net; spf=pass; dmarc=none",
      content: "Confirm your address. " + link });
    const forwards = [];
    message.forward = async to => forwards.push(to);
    await receiveMail(message, config, assert.fail);
    assert.deepEqual(forwards, [config.OUTLOOK_MAILBOX]);
  }
  const failure = envelope({ sender: "webmaster@planetsuzy.org", content: "Password reset" });
  failure.forward = async () => { throw new Error("Cannot deliver"); };
  await assert.rejects(receiveMail(failure, config, assert.fail), /Cannot deliver/);
});

test("no Outlook loops, spoofed domains, unaligned results or failed DMARC fallback", async () => {
  const forwarded = envelope({ content: "A non-subscription from Outlook" });
  forwarded.forward = assert.fail;
  await receiveMail(forwarded, config, assert.fail);
  for (const [result, from] of [
    ["spf=pass; dmarc=fail"], ["spf=pass; dmarc=none; dmarc=pass"],
    ["spf=pass", "mail@example.org"], ["dkim=pass header.d=planetsuzy.org.example.org"],
    ["dkim=pass (test header.d=planetsuzy.org ) header.d=example.org"],
    ["dkim=pass header.d=example.org; dkim=fail header.d=planetsuzy.org"],
    ["dkim=pass reason=\" header.d=planetsuzy.org \" header.d=example.org"],
    ["spf=fail; dmarc=none"],
  ]) {
    const message = envelope({ sender: "webmaster@planetsuzy.org", auth: "mx.cloudflare.net; " + result });
    if (from) message.from = from;
    message.forward = assert.fail;
    await receiveMail(message, config, assert.fail);
    assert.ok(message.rejection, result);
  }
  for (const options of [{ sender: "webmaster@planetsuzy.org.example.org" }, { auth: "mx.cloudflare.net; spf=pass" }]) {
    const message = envelope(options);
    await receiveMail(message, config, assert.fail);
    assert.ok(message.rejection);
  }
});

test("authenticated Outlook forwards send only thread ID, timestamp and stable digest", async () => {
  const received = [];
  const deliver = async (target, options) => {
    assert.equal(target, config.IMPORT_URL);
    assert.equal(options.headers.Authorization, "Bearer test");
    received.push(JSON.parse(options.body));
    return Response.json({ ok: true });
  };
  await receiveMail(envelope(), config, deliver);
  await receiveMail(envelope(), config, deliver);
  await receiveMail(envelope({ type: "text/html", id: "another",
    content: mailBody(link.replace("&", "&amp;")).replaceAll("\n", "<br>") }), config, deliver);
  assert.equal(received.length, 3);
  assert.deepEqual(Object.keys(received[0]).sort(), ["messageHash", "receivedAt", "threadId"]);
  assert.equal(received[0].threadId, "359640");
  assert.match(received[0].messageHash, /^[a-f0-9]{64}$/);
  assert.equal(received[0].messageHash, received[1].messageHash);
  assert.notEqual(received[0].messageHash, received[2].messageHash);
});

test("rejects foreign senders and ignores forged results below the receiving MX header", async () => {
  for (const options of [{ sender: "unrelated@outlook.com" }, { auth: "mx.cloudflare.net; dmarc=fail" },
    { auth: "other.example; dmarc=pass" }, { auth: "mx.cloudflare.net; spf=pass (test; dmarc=pass)" }]) {
    const message = envelope(options);
    await receiveMail(message, config, assert.fail);
    assert.ok(message.rejection);
  }
  await receiveMail(envelope({ content: "Ordinary email " + link }), config, assert.fail);
});

test("never follows redirects with the import key in the Workers runtime", async () => {
  await assert.rejects(receiveMail(envelope(), config, async (_target, options) => {
    assert.equal(options.redirect, "manual");
    return Response.redirect("https://example.org/", 307);
  }), /HTTP 307/);
});

test("propagates a failed import so the sending server can retry", async () => {
  await assert.rejects(receiveMail(envelope({ sender: "webmaster@planetsuzy.org" }), config,
    async () => new Response(null, { status: 503 })), /503/);
});
