export function planetThreadId(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.port || !["planetsuzy.org", "www.planetsuzy.org"].includes(url.hostname)) return null;
  const id = url.pathname === "/showthread.php" ? url.searchParams.get("t")
    : /^\/t(\d+)(?:-|\.html$|\/?$)/i.exec(url.pathname)?.[1];
  return /^[1-9]\d{0,19}$/.test(id ?? "") ? id : null;
}

export function notificationThreadId(body) {
  if (typeof body !== "string") return null;
  const header = body.slice(0, 32000).replace(/^\s*>+\s?/gm, "").replace(/\s+/g, " ")
    .split(/Here is the message that has just been posted:/i, 1)[0];
  const link = /has just replied to a thread you have subscribed to entitled\b.{1,1600}?This thread is located at:\s*[\[<(]?(https?:\/\/[^\s<>\])"]+)/i.exec(header)?.[1];
  if (!link) return null;
  try {
    let url = new URL(link.replaceAll("&amp;", "&"));
    if (url.protocol === "https:" && url.hostname.endsWith(".safelinks.protection.outlook.com")) {
      url = new URL(url.searchParams.get("url"));
    }
    return url.pathname === "/showthread.php" && url.searchParams.get("goto") === "newpost"
      ? planetThreadId(url.href) : null;
  } catch {
    return null;
  }
}
