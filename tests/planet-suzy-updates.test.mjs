import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  comparePostIds,
  extractLatestPostId,
  hasUnreadPost,
  markPostsRead,
  observePostId,
} from "../lib/planetSuzyUpdates.mjs";

test("extracts the greatest ID from post containers", () => {
  const html =
    '<div id="post_1200">one</div>' +
    '<div id="post_98765432101234567890">two</div>' +
    '<div id="post_44">three</div>';
  assert.equal(extractLatestPostId(html), "98765432101234567890");
});

test("supports alternative post ID attributes and ignores unrelated IDs", () => {
  const html =
    '<div id="page_900000"></div>' +
    '<article data-post-id="123456"></article>' +
    '<div name="post-123499"></div>';
  assert.equal(extractLatestPostId(html), "123499");
});

test("returns null when the page does not expose a recognized post ID", () => {
  assert.equal(
    extractLatestPostId('<div id="page_5000">Today, 09:38</div>'),
    null
  );
});

test("compares post IDs without losing precision", () => {
  assert.equal(comparePostIds("9007199254740993", "9007199254740992"), 1);
  assert.equal(comparePostIds("19", "20"), -1);
});

test("new higher IDs remain unread until explicitly marked read", () => {
  const baseline = observePostId(null, "100", 1);
  assert.equal(hasUnreadPost(baseline), false);

  const update = observePostId(baseline, "105", 2);
  assert.equal(hasUnreadPost(update), true);
  assert.equal(hasUnreadPost(markPostsRead(update)), false);
});

test("deleted latest posts do not lower the saved high-water mark", () => {
  const baseline = observePostId(null, "200", 1);
  const update = observePostId(baseline, "250", 2);
  const deletedLatest = observePostId(update, "230", 3);

  assert.equal(deletedLatest.maxPostId, "250");
  assert.equal(hasUnreadPost(deletedLatest), true);

  const nextNewPost = observePostId(deletedLatest, "251", 4);
  assert.equal(nextNewPost.maxPostId, "251");
  assert.equal(hasUnreadPost(nextNewPost), true);
});

test("PlanetSuzy-Favoriten sind sitzungsgeschützt und werden gespeichert", async () => {
  const route = await readFile(
    new URL("../app/api/planet-updates/favorite/route.js", import.meta.url),
    "utf8"
  );
  const migration = await readFile(
    new URL("../supabase/migrations/20260927112000_planet_suzy_update_favorites.sql", import.meta.url),
    "utf8"
  );

  assert.match(route, /await hasLibrarySession\(\)/);
  assert.match(route, /typeof body\?\.favorite !== "boolean"/);
  assert.match(route, /planet_suzy_update_favorite: body\.favorite/);
  assert.match(migration, /add column if not exists planet_suzy_update_favorite boolean/i);
});

test("Update-Liste verwendet Cast-Bilder und Favoriten-Schalter", async () => {
  const [component, styles] = await Promise.all([
    readFile(
    new URL("../app/dashboard/beta/PlanetSuzyUpdates.jsx", import.meta.url),
    "utf8"
    ),
    readFile(
      new URL("../app/dashboard/beta/PlanetSuzyUpdates.module.css", import.meta.url),
      "utf8"
    ),
  ]);

  assert.match(component, /actor\.cast_image/);
  assert.doesNotMatch(component, /actor\.transparent_image|actor\.profile_image/);
  assert.match(component, /from "next\/image"/);
  assert.match(component, /quality=\{95\}/);
  assert.match(component, /planet_suzy_update_favorite/);
  assert.match(component, /\/api\/planet-updates\/favorite/);
  assert.match(styles, /\.avatar \{[^}]*width:\s*60px;[^}]*height:\s*82px;/s);
  assert.doesNotMatch(styles, /\.avatar \{[^}]*border-radius:\s*50%/s);
});

test("Update-Liste zeigt nur Abo-Meldungen und keine alten Prüffehler", async () => {
  const component = await readFile(
    new URL("../app/dashboard/beta/PlanetSuzyUpdates.jsx", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(component, /planet-updates\/(state|check)|localStorage|hasUnreadPost|maxPostId/);
  assert.doesNotMatch(component, /Beitrags-ID|Jetzt prüfen|Thread-Prüfung|Prüfstand|stündlich|täglich/);
  assert.match(component, /\/api\/planet-updates\/mail/);
  assert.match(component, /Noch keine Abo-Mail/);
  assert.match(component, /Abo-Meldung gelesen/);
  assert.match(component, /Neuer Beitrag/);
  assert.match(component, /unreadThrough/);
  assert.match(component, /method: "PATCH"/);
  assert.match(component, /onClick=\{\(\) => markRead\(actor\)\}/);
});
