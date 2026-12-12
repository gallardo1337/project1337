"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { planetUpdateRows } from "../../../lib/planetSuzyMail.mjs";
import styles from "./PlanetSuzyUpdates.module.css";

function ActorPortrait({ src }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;

  return (
    <Image
      src={src}
      alt=""
      width={60}
      height={82}
      sizes="60px"
      quality={95}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export default function PlanetSuzyUpdates({
  actors = [],
  visible = false,
  enabled = false,
  onUnreadCountChange,
  onUnauthorized,
}) {
  const [mailThreads, setMailThreads] = useState(null);
  const { rows: actorList, unreadCount } = useMemo(
    () => planetUpdateRows(actors, mailThreads),
    [actors, mailThreads]
  );
  const [mailError, setMailError] = useState(null);
  const mailVersion = useRef(0);
  const [favoriteError, setFavoriteError] = useState(null);
  const [favoriteOverrides, setFavoriteOverrides] = useState({});
  const [savingFavoriteIds, setSavingFavoriteIds] = useState([]);
  const unauthorizedRef = useRef(onUnauthorized);

  useEffect(() => {
    unauthorizedRef.current = onUnauthorized;
  }, [onUnauthorized]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let timer;
    const refresh = async () => {
      const version = mailVersion.current;
      try {
        const response = await fetch("/api/planet-updates/mail", { cache: "no-store" });
        if (!active) return;
        if (response.status === 401) return unauthorizedRef.current?.();
        if (!response.ok) throw new Error();
        const { threads } = await response.json();
        if (active && version === mailVersion.current) {
          setMailThreads(threads);
          setMailError(null);
        }
      } catch {
        if (active) setMailError("Abo-Meldungen konnten nicht aktualisiert werden.");
      } finally {
        if (active) timer = setTimeout(refresh, 60000);
      }
    };
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [enabled]);

  useEffect(() => {
    if (mailThreads) onUnreadCountChange?.(unreadCount);
  }, [mailThreads, onUnreadCountChange, unreadCount]);

  const markRead = useCallback(
    async (actor) => {
      const { threadId } = actor;
      const through = mailThreads?.[threadId]?.unreadThrough;
      if (!through) return;
      try {
        const response = await fetch("/api/planet-updates/mail", {
          method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ threadId, through }),
        });
        if (response.status === 401) return unauthorizedRef.current?.();
        if (!response.ok) throw new Error();
        mailVersion.current++;
        setMailThreads(current => current[threadId]?.unreadThrough === through
          ? { ...current, [threadId]: { ...current[threadId], unreadThrough: null } } : current);
      } catch {
        setMailError("Lesestatus der Abo-Meldung konnte nicht gespeichert werden.");
      }
    },
    [mailThreads]
  );

  const toggleFavorite = useCallback(async (actorId, currentValue) => {
    const nextValue = !currentValue;
    setFavoriteOverrides((previous) => ({ ...previous, [actorId]: nextValue }));
    setSavingFavoriteIds((previous) => [...new Set([...previous, actorId])]);
    setFavoriteError(null);
    try {
      const response = await fetch("/api/planet-updates/favorite", {
        method: "PUT",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId, favorite: nextValue }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) {
        unauthorizedRef.current?.();
        throw new Error("Deine Admin-Sitzung ist abgelaufen.");
      }
      if (!response.ok) throw new Error(result.error || "Favorit konnte nicht gespeichert werden.");
    } catch (error) {
      setFavoriteOverrides((previous) => ({ ...previous, [actorId]: currentValue }));
      setFavoriteError(error?.message || "Favorit konnte nicht gespeichert werden.");
    } finally {
      setSavingFavoriteIds((previous) => previous.filter((id) => id !== actorId));
    }
  }, []);

  const sortedActorList = useMemo(
    () => [...actorList].sort((a, b) => {
      const aFavorite = favoriteOverrides[a.id] ?? Boolean(a.planet_suzy_update_favorite);
      const bFavorite = favoriteOverrides[b.id] ?? Boolean(b.planet_suzy_update_favorite);
      const aMail = mailThreads?.[a.threadId];
      const bMail = mailThreads?.[b.threadId];
      return Number(Boolean(bMail?.unreadThrough)) - Number(Boolean(aMail?.unreadThrough)) ||
        (Date.parse(bMail?.receivedAt) || 0) - (Date.parse(aMail?.receivedAt) || 0) ||
        Number(bFavorite) - Number(aFavorite) ||
        a.name.localeCompare(b.name, "de");
    }),
    [actorList, favoriteOverrides, mailThreads]
  );

  if (!visible) return null;

  return (
    <section className={styles.panel} aria-labelledby="planet-updates-title">
      <div className={styles.intro}>
        <span className={styles.eyebrow}>THREAD MONITOR</span>
        <h2 id="planet-updates-title">Update</h2>
        <p>Neue Antworten werden über PlanetSuzy-Abo-Mails gemeldet.</p>
      </div>

      {mailError ? <div className={styles.error} role="alert">{mailError}</div> : null}
      {favoriteError ? <div className={styles.error} role="alert">{favoriteError}</div> : null}
      {!mailThreads && !mailError ? (
        <div className={styles.empty}>Abo-Meldungen werden geladen…</div>
      ) : actorList.length === 0 ? (
        <div className={styles.empty}>Noch keine Profile oder Abo-Meldungen vorhanden.</div>
      ) : (
        <div className={styles.list}>
          {sortedActorList.map((actor) => {
            const mail = mailThreads?.[actor.threadId];
            const unread = Boolean(mail?.unreadThrough);
            const linked = Boolean(actor.planetsuzy_url);
            const favorite = favoriteOverrides[actor.id] ?? Boolean(actor.planet_suzy_update_favorite);
            const savingFavorite = savingFavoriteIds.includes(actor.id);

            return (
              <article
                className={unread ? styles.row + " " + styles.rowUnread : styles.row}
                key={actor.id}
              >
                <div className={styles.identity}>
                  {actor.cast_image ? (
                    <span className={styles.avatar}>
                      <ActorPortrait src={actor.cast_image} key={actor.cast_image} />
                    </span>
                  ) : null}
                  <div className={styles.actorInfo}>
                    <div className={styles.actorName}>
                      <strong>{actor.name}</strong>
                      {actor.withoutProfile ? <span className={styles.noLink}>Ohne Profil</span> : null}
                      {favorite ? <span className={styles.favoriteLabel}>Favorit</span> : null}
                    </div>
                    {linked ? (
                      <a
                        href={actor.planetsuzy_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => markRead(actor)}
                      >
                        PlanetSuzy-Thread <span aria-hidden="true">↗</span>
                      </a>
                    ) : (
                      <span className={styles.noLink}>Kein Thread-Link hinterlegt</span>
                    )}
                  </div>
                </div>

                <div className={styles.status}>
                  {unread ? (
                    <span className={styles.newBadge}>
                      <span aria-hidden="true">!</span> Neuer Beitrag
                    </span>
                  ) : mail ? (
                    <span className={styles.readStatus}>Abo-Meldung gelesen</span>
                  ) : actor.threadId && mailThreads ? (
                    <span className={styles.waiting}>Noch keine Abo-Mail</span>
                  ) : null}
                  {mail ? (
                    <span className={styles.receivedAt}>
                      Abo-Mail vom {new Date(mail.receivedAt).toLocaleString("de-DE")}
                    </span>
                  ) : null}
                </div>

                <div className={styles.actions}>
                  {!actor.withoutProfile ? (
                    <button
                      type="button"
                      className={favorite ? styles.favoriteButton + " " + styles.favoriteActive : styles.favoriteButton}
                      onClick={() => toggleFavorite(actor.id, favorite)}
                      disabled={savingFavorite}
                      aria-label={favorite ? `${actor.name} aus Favoriten entfernen` : `${actor.name} als Favorit markieren`}
                      aria-pressed={favorite}
                      title={favorite ? "Aus Favoriten entfernen" : "Als Favorit markieren"}
                    >
                      {favorite ? "★" : "☆"}
                    </button>
                  ) : null}
                  {unread ? (
                    <a
                      href={actor.planetsuzy_url}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.readButton}
                      onClick={() => markRead(actor)}
                    >
                      Öffnen <span aria-hidden="true">↗</span>
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
