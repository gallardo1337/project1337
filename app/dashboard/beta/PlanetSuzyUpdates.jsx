"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { planetThreadId } from "../../../lib/planetSuzyMail.mjs";
import {
  hasUnreadPost,
  markPostsRead,
  observePostId,
} from "../../../lib/planetSuzyUpdates.mjs";
import styles from "./PlanetSuzyUpdates.module.css";

const LEGACY_STORAGE_KEY = "project1337:planet-suzy-updates:v1";

function formatCheckedAt(value) {
  if (!value) return "Noch nicht geprüft";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Noch nicht geprüft";
  return "Zuletzt geprüft " + date.toLocaleString("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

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
  const actorList = useMemo(
    () => actors.map(actor => ({ ...actor, threadId: planetThreadId(actor.planetsuzy_url) })),
    [actors]
  );
  const [states, setStates] = useState({});
  const [mailThreads, setMailThreads] = useState({});
  const [mailError, setMailError] = useState(null);
  const mailVersion = useRef(0);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState(null);
  const [favoriteError, setFavoriteError] = useState(null);
  const [checkingIds, setCheckingIds] = useState([]);
  const [favoriteOverrides, setFavoriteOverrides] = useState({});
  const [savingFavoriteIds, setSavingFavoriteIds] = useState([]);
  const statesRef = useRef({});
  const checkingRef = useRef(new Set());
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
    let cancelled = false;
    const loadStates = async () => {
      try {
        const response = await fetch("/api/planet-updates/state", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) {
          unauthorizedRef.current?.();
          return;
        }
        if (!response.ok) throw new Error(result.error || "Update-Status konnte nicht geladen werden.");
        if (cancelled) return;
        const saved = result.states || {};
        let legacyStates = {};
        try {
          const parsed = JSON.parse(window.localStorage.getItem(LEGACY_STORAGE_KEY) || "{}");
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            legacyStates = parsed;
          }
        } catch {
          // Ignore malformed legacy browser data; Supabase remains the source of truth.
        }

        const legacyEntries = Object.entries(legacyStates);
        if (legacyEntries.length > 0) {
          const migrationResults = await Promise.all(legacyEntries.map(async ([actorId, state]) => {
            const migrationResponse = await fetch("/api/planet-updates/state", {
              method: "PUT",
              cache: "no-store",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ actorId, state }),
            });
            const migrationPayload = await migrationResponse.json().catch(() => ({}));
            return { actorId, response: migrationResponse, payload: migrationPayload };
          }));

          const failedMigration = migrationResults.find(({ response }) => !response.ok);
          if (failedMigration?.response.status === 401) {
            unauthorizedRef.current?.();
            return;
          }
          for (const { actorId, response, payload } of migrationResults) {
            if (response.ok && payload.state) saved[actorId] = payload.state;
          }
          if (failedMigration) {
            throw new Error("Alte Prüfstände konnten nicht vollständig zu Supabase übertragen werden.");
          }
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        }

        if (cancelled) return;
        statesRef.current = saved;
        setStates(saved);
        setStorageError(null);
      } catch (error) {
        if (!cancelled) setStorageError(error?.message || "Online gespeicherter Update-Status ist nicht erreichbar.");
      } finally {
        if (!cancelled) setStorageReady(true);
      }
    };
    loadStates();
    return () => { cancelled = true; };
  }, [visible]);

  const saveActorState = useCallback(async (actorId, nextState) => {
    const nextStates = { ...statesRef.current, [actorId]: nextState };
    statesRef.current = nextStates;
    setStates(nextStates);
    try {
      const response = await fetch("/api/planet-updates/state", {
        method: "PUT",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId, state: nextState }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) {
        unauthorizedRef.current?.();
        throw new Error("Deine Admin-Sitzung ist abgelaufen.");
      }
      if (!response.ok) throw new Error(result.error || "Update-Status konnte online nicht gespeichert werden.");
      setStorageError(null);
    } catch (error) {
      setStorageError(error?.message || "Update-Status konnte online nicht gespeichert werden.");
      throw error;
    }
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    const unreadCount = actorList.filter(actor => hasUnreadPost(states[actor.id]) ||
      mailThreads[actor.threadId]?.unreadThrough).length;
    onUnreadCountChange?.(unreadCount);
  }, [actorList, mailThreads, onUnreadCountChange, states, storageReady]);

  const checkActor = useCallback(
    async (actorId) => {
      if (!enabled || !storageReady || storageError || checkingRef.current.has(actorId)) return;
      checkingRef.current.add(actorId);
      setCheckingIds([...checkingRef.current]);

      try {
        const response = await fetch("/api/planet-updates/check", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ actorId }),
        });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) {
          unauthorizedRef.current?.();
          return;
        }

        const checkedAt = Date.now();
        if (!response.ok || !result.latestPostId) {
          const previous = statesRef.current[actorId] || {};
          await saveActorState(actorId, {
            ...previous,
            checkedAt,
            error: result.error || "Beitrag konnte nicht geprüft werden.",
          });
          return;
        }

        const previous = statesRef.current[actorId] || null;
        await saveActorState(
          actorId,
          observePostId(previous, result.latestPostId, checkedAt)
        );
      } catch {
        const previous = statesRef.current[actorId] || {};
        try {
          await saveActorState(actorId, {
            ...previous,
            checkedAt: Date.now(),
            error: "PlanetSuzy ist gerade nicht erreichbar. Bitte später erneut prüfen.",
          });
        } catch {
          // storageError is surfaced below; do not fall back to per-device state.
        }
      } finally {
        checkingRef.current.delete(actorId);
        setCheckingIds([...checkingRef.current]);
      }
    },
    [enabled, saveActorState, storageError, storageReady]
  );

  const markRead = useCallback(
    async (actor) => {
      const previous = statesRef.current[actor.id];
      if (hasUnreadPost(previous)) saveActorState(actor.id, markPostsRead(previous)).catch(() => {});
      const { threadId } = actor;
      const through = mailThreads[threadId]?.unreadThrough;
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
    [mailThreads, saveActorState]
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
      const aMail = mailThreads[a.threadId];
      const bMail = mailThreads[b.threadId];
      const aCheckedAt = Math.max(Number(states[a.id]?.checkedAt || 0), Date.parse(aMail?.receivedAt) || 0);
      const bCheckedAt = Math.max(Number(states[b.id]?.checkedAt || 0), Date.parse(bMail?.receivedAt) || 0);
      return Number(Boolean(bMail?.unreadThrough)) - Number(Boolean(aMail?.unreadThrough)) ||
        bCheckedAt - aCheckedAt ||
        Number(bFavorite) - Number(aFavorite) ||
        a.name.localeCompare(b.name, "de");
    }),
    [actorList, favoriteOverrides, mailThreads, states]
  );

  if (!visible) return null;

  return (
    <section className={styles.panel} aria-labelledby="planet-updates-title">
      <div className={styles.intro}>
        <div>
          <span className={styles.eyebrow}>THREAD MONITOR</span>
          <h2 id="planet-updates-title">Update</h2>
          <p>
            Neue Antworten werden über PlanetSuzy-Abo-Mails oder die direkte Thread-Prüfung erkannt.
          </p>
        </div>
        <div className={styles.polling}>
          <span className={styles.pulse} />
          Favoriten stündlich · übrige täglich oder manuell
        </div>
      </div>

      {!storageReady ? (
        <div className={styles.empty}>Update-Status wird geladen…</div>
      ) : actorList.length === 0 ? (
        <div className={styles.empty}>Keine Hauptdarsteller vorhanden.</div>
      ) : (
        <>
        {storageError ? <div className={styles.error} role="alert">{storageError}</div> : null}
        {favoriteError ? <div className={styles.error} role="alert">{favoriteError}</div> : null}
        {mailError ? <div className={styles.error} role="alert">{mailError}</div> : null}
        <div className={styles.list}>
          {sortedActorList.map((actor) => {
            const state = states[actor.id];
            const mail = mailThreads[actor.threadId];
            const unread = hasUnreadPost(state) || Boolean(mail?.unreadThrough);
            const checking = checkingIds.includes(actor.id);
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
                    <span className={styles.postId}>Abo-Meldung gelesen</span>
                  ) : state?.maxPostId ? (
                    <span className={styles.postId}>{"Beitrag #" + state.maxPostId}</span>
                  ) : (
                    <span className={styles.waiting}>Noch kein Prüfstand</span>
                  )}
                  {mail ? <span className={styles.checkedAt}>Abo-Mail vom {new Date(mail.receivedAt).toLocaleString("de-DE")}</span> : null}
                  {state?.error && !mail?.unreadThrough ? (
                    <span className={styles.error} title={state.error}>
                      {state.error}
                    </span>
                  ) : state?.checkedAt || !mail ? (
                    <span className={styles.checkedAt}>
                      {formatCheckedAt(state?.checkedAt)}
                    </span>
                  ) : null}
                </div>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={favorite ? styles.favoriteButton + " " + styles.favoriteActive : styles.favoriteButton}
                    onClick={() => toggleFavorite(actor.id, favorite)}
                    disabled={savingFavorite}
                    aria-label={favorite ? `${actor.name} nicht mehr priorisieren` : `${actor.name} für regelmäßige Prüfungen priorisieren`}
                    aria-pressed={favorite}
                    title={favorite ? "Aus Favoriten entfernen" : "Als Favorit markieren – häufiger prüfen"}
                  >
                    {favorite ? "★" : "☆"}
                  </button>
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
                  {linked ? (
                    <button
                      type="button"
                      className={styles.checkButton}
                      onClick={() => checkActor(actor.id)}
                      disabled={checking || Boolean(storageError)}
                      title={storageError || undefined}
                    >
                      {checking ? "Prüft…" : "Jetzt prüfen"}
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
        </>
      )}
    </section>
  );
}
