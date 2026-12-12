import { createHash, timingSafeEqual } from "node:crypto";
import { createServerSupabase, hasLibrarySession } from "../../../../lib/serverSupabase";

export const dynamic = "force-dynamic";
const table = "planet_suzy_mail_notifications";
const threadPattern = /^[1-9]\d{0,19}$/;

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  if (!(await hasLibrarySession())) return json({ error: "Unauthorized" }, 401);
  const db = createServerSupabase();
  const threads = {};
  let after = "";
  for (;;) {
    const { data, error } = await db.from("planet_suzy_mail_threads")
      .select("thread_id,latest_received_at,unread_through").gt("thread_id", after)
      .order("thread_id").limit(500);
    if (error) return json({ error: "Mail-Status konnte nicht geladen werden." }, 503);
    for (const row of data) {
      threads[row.thread_id] = { receivedAt: row.latest_received_at, unreadThrough: row.unread_through };
    }
    if (data.length < 500) break;
    after = data.at(-1).thread_id;
  }
  return json({ threads });
}

export async function PATCH(request) {
  if (!(await hasLibrarySession())) return json({ error: "Unauthorized" }, 401);
  const { threadId, through } = await request.json().catch(() => null) || {};
  if (!threadPattern.test(threadId) || !/^[1-9]\d{0,18}$/.test(through)) {
    return json({ error: "Ungültige Mail-Meldung." }, 400);
  }
  const { error } = await createServerSupabase().from(table).update({ is_read: true })
    .eq("thread_id", threadId).eq("is_read", false).lte("id", through);
  return error ? json({ error: "Mail-Lesestatus konnte nicht gespeichert werden." }, 503) : json({ ok: true });
}

export async function POST(request) {
  const key = process.env.PLANET_MAIL_IMPORT_KEY;
  if (!key) return json({ error: "Mail-Import ist nicht eingerichtet." }, 503);
  const digest = value => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(request.headers.get("authorization") || ""), digest("Bearer " + key))) {
    return json({ error: "Unauthorized" }, 401);
  }
  const { threadId, messageHash, receivedAt } = await request.json().catch(() => null) || {};
  if (typeof threadId !== "string" || !threadPattern.test(threadId) ||
      typeof messageHash !== "string" || !/^[a-f0-9]{64}$/.test(messageHash) ||
      typeof receivedAt !== "string" || !Number.isFinite(Date.parse(receivedAt))) {
    return json({ error: "Ungültige Mail-Meldung." }, 400);
  }
  const { error } = await createServerSupabase().from(table).upsert({
    thread_id: threadId, message_hash: messageHash, received_at: new Date(receivedAt).toISOString(),
  }, { onConflict: "message_hash", ignoreDuplicates: true });
  return error ? json({ error: "Mail-Meldung konnte nicht gespeichert werden." }, 503) : json({ ok: true });
}
