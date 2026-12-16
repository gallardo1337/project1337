"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_HOMEPAGE_SECTIONS,
  normalizeHomepageSections,
} from "../../lib/homepageSections";
import ResolutionIndicator from "../components/ResolutionIndicator";
import styles from "./experience.module.css";
import ActorStatChart from "./ActorStatChart";

function Icon({ name, className = "" }) {
  const paths = {
    arrow: <path d="m9 18 6-6-6-6" />,
    back: <path d="m15 18-6-6 6-6" />,
    close: <path d="M6 6l12 12M18 6 6 18" />,
    filter: <path d="M4 6h16M7 12h10M10 18h4" />,
    grid: (
      <>
        <rect x="4" y="4" width="6" height="6" rx="1" />
        <rect x="14" y="4" width="6" height="6" rx="1" />
        <rect x="4" y="14" width="6" height="6" rx="1" />
        <rect x="14" y="14" width="6" height="6" rx="1" />
      </>
    ),
    play: <path d="m9 7 9 5-9 5V7Z" />,
    pause: (
      <>
        <path d="M9 7v10" />
        <path d="M15 7v10" />
      </>
    ),
    volume: (
      <>
        <path d="M5 10v4h3l4 3V7l-4 3H5Z" />
        <path d="M15 9.5c.8.7 1.2 1.5 1.2 2.5s-.4 1.8-1.2 2.5" />
        <path d="M17.5 7c1.5 1.4 2.3 3 2.3 5s-.8 3.6-2.3 5" />
      </>
    ),
    muted: (
      <>
        <path d="M5 10v4h3l4 3V7l-4 3H5Z" />
        <path d="m16 10 4 4M20 10l-4 4" />
      </>
    ),
    fullscreen: (
      <>
        <path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5" />
      </>
    ),
    fullscreenExit: (
      <>
        <path d="M4 9h5V4M20 9h-5V4M15 20v-5h5M9 20v-5H4" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4 4" />
      </>
    ),
    dice: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <circle cx="8.5" cy="8.5" r="1" fill="currentColor" stroke="none" />
        <circle cx="15.5" cy="8.5" r="1" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
        <circle cx="8.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
        <circle cx="15.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
      </>
    ),
    heart: <path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.5a5.5 5.5 0 0 0 0-7.8Z" />,
    spark: <path d="M12 3l1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4L12 3Zm6 13 .6 2.4L21 19l-2.4.6L18 22l-.6-2.4L15 19l2.4-.6L18 16Z" />,
    star: <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.8-5.4 2.8 1-6-4.4-4.3 6.1-.9L12 3Z" />,
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M5 21c.7-4.3 3-6.5 7-6.5s6.3 2.2 7 6.5" />
      </>
    ),
  };

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function AutoFitMovieTitle({ title, className, maxSize, minSize = 8 }) {
  const titleRef = useRef(null);

  useEffect(() => {
    const element = titleRef.current;
    const container = element?.parentElement;
    if (!element || !container) return undefined;

    let frame = 0;

    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        element.style.fontSize = `${maxSize}px`;

        const availableWidth = element.clientWidth;
        const contentWidth = element.scrollWidth;
        if (!availableWidth || contentWidth <= availableWidth + 1) return;

        let nextSize = Math.max(
          minSize,
          (maxSize * availableWidth) / contentWidth
        );
        element.style.fontSize = `${nextSize}px`;

        if (element.scrollWidth > element.clientWidth + 1) {
          nextSize = Math.max(
            6,
            nextSize * (element.clientWidth / element.scrollWidth)
          );
          element.style.fontSize = `${nextSize}px`;
        }
      });
    };

    const resizeObserver = new ResizeObserver(fit);
    resizeObserver.observe(container);
    fit();
    document.fonts?.ready.then(fit);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
    };
  }, [maxSize, minSize, title]);

  return (
    <span ref={titleRef} className={className} title={title}>
      {title}
    </span>
  );
}

function MediaImage({ src, alt, priority = false, sizes = "100vw", onLoad }) {
  if (!src) {
    return (
      <div className={styles.mediaFallback} aria-hidden="true">
        <span>1337</span>
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      priority={priority}
      sizes={sizes}
      onLoad={onLoad}
      unoptimized
    />
  );
}

function ActorPortrait({ actor, variant = "profile", ...props }) {
  const [failedImage, setFailedImage] = useState(null);
  const preferredImage = variant === "cast" ? actor.castImage : actor.transparentImage;
  const usePreferredImage = preferredImage && failedImage !== preferredImage;
  if (!usePreferredImage) return <MediaImage src={actor.profileImage} alt={actor.name} {...props} />;
  return <Image src={preferredImage} alt={actor.name} fill unoptimized
    className={styles.actorCutout}
    style={{ objectFit: "contain", objectPosition: "var(--portrait-position, center bottom)" }}
    onError={() => setFailedImage(preferredImage)} {...props} />;
}

function formatDate(value) {
  if (!value) return "–";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatNumber(value) {
  return new Intl.NumberFormat("de-DE").format(Math.max(0, Number(value) || 0));
}

function formatRating(value) {
  return Number(value).toFixed(1).replace(".", ",");
}

function getAge(value) {
  if (!value) return null;
  const birth = new Date(value);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function getVideoMimeType(url) {
  const clean = String(url || "").split("?")[0].toLowerCase();
  if (clean.endsWith(".webm")) return "video/webm";
  if (clean.endsWith(".mov")) return "video/quicktime";
  return "video/mp4";
}

function formatMediaTime(value) {
  const totalSeconds = Math.max(0, Math.floor(Number(value) || 0));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function ModernVideoPlayer({ src, poster, title, quality, onPlay }) {
  const frameRef = useRef(null);
  const videoRef = useRef(null);
  const hideControlsTimerRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const clearHideControlsTimer = () => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  };

  const queueControlsHide = () => {
    clearHideControlsTimer();
    hideControlsTimerRef.current = window.setTimeout(() => setShowControls(false), 2800);
  };

  const revealControls = () => {
    setShowControls(true);
    if (videoRef.current && !videoRef.current.paused) queueControlsHide();
  };

  useEffect(() => {
    const syncFullscreen = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);

    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      clearHideControlsTimer();
    };
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const seekTo = (value) => {
    const video = videoRef.current;
    if (!video) return;
    const nextTime = Math.min(Math.max(Number(value) || 0, 0), duration || 0);
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const changeVolume = (value) => {
    const video = videoRef.current;
    if (!video) return;
    const nextVolume = Math.min(Math.max(Number(value) || 0, 0), 1);
    video.volume = nextVolume;
    video.muted = nextVolume === 0;
    setVolume(nextVolume);
    setMuted(nextVolume === 0);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.muted || video.volume === 0) {
      if (video.volume === 0) video.volume = 0.7;
      video.muted = false;
    } else {
      video.muted = true;
    }
  };

  const toggleFullscreen = () => {
    const frame = frameRef.current;
    const video = videoRef.current;
    if (!frame || !video) return;

    if (document.fullscreenElement) {
      document.exitFullscreen?.();
      return;
    }

    if (frame.requestFullscreen) {
      frame.requestFullscreen();
    } else if (frame.webkitRequestFullscreen) {
      frame.webkitRequestFullscreen();
    } else if (video.webkitEnterFullscreen) {
      video.webkitEnterFullscreen();
    }
  };

  const handleKeyDown = (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return;

    if (event.key === " " || event.key.toLowerCase() === "k") {
      event.preventDefault();
      togglePlay();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      seekTo(currentTime - 10);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      seekTo(currentTime + 10);
    } else if (event.key.toLowerCase() === "m") {
      toggleMute();
    } else if (event.key.toLowerCase() === "f") {
      toggleFullscreen();
    }
  };

  const progress = duration ? Math.min(100, (currentTime / duration) * 100) : 0;
  const audibleVolume = muted ? 0 : volume;

  return (
    <div
      ref={frameRef}
      className={`${styles.videoFrame}${showControls || !playing ? ` ${styles.videoFrameActive}` : ""}`}
      onPointerMove={revealControls}
      onPointerDown={revealControls}
      onMouseLeave={() => {
        if (playing) setShowControls(false);
      }}
      onFocusCapture={revealControls}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      aria-label={`Videoplayer: ${title || "Film"}`}
    >
      <video
        ref={videoRef}
        playsInline
        preload="metadata"
        poster={poster || undefined}
        onClick={togglePlay}
        onLoadedMetadata={(event) => {
          setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0);
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
        onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => {
          setPlaying(true);
          setShowControls(true);
          queueControlsHide();
          onPlay?.();
        }}
        onPause={() => {
          clearHideControlsTimer();
          setPlaying(false);
          setShowControls(true);
        }}
        onEnded={() => {
          clearHideControlsTimer();
          setPlaying(false);
          setShowControls(true);
        }}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
      >
        <source src={src} type={getVideoMimeType(src)} />
        Dein Browser unterstützt dieses Videoformat nicht.
      </video>

      <div className={styles.playerTopbar} aria-hidden="true">
        <div>
          <span>Now screening</span>
          <strong>{title || "Unbenannt"}</strong>
        </div>
        <ResolutionIndicator
          value={quality}
          logoClassName={styles.playerQualityLogo}
          fallbackClassName={styles.playerQualityText}
          fallback="1337"
        />
      </div>

      {!playing ? (
        <button type="button" className={styles.playerCenterButton} onClick={togglePlay} aria-label="Video abspielen">
          <span><Icon name="play" /></span>
          <small>Film starten</small>
        </button>
      ) : null}

      <div className={styles.playerChrome}>
        <input
          className={`${styles.playerRange} ${styles.playerProgress}`}
          type="range"
          min="0"
          max={Math.max(duration, 0.01)}
          step="0.1"
          value={Math.min(currentTime, duration || 0)}
          onChange={(event) => seekTo(event.target.value)}
          style={{ "--player-progress": `${progress}%` }}
          aria-label="Wiedergabeposition"
        />
        <div className={styles.playerControlBar}>
          <button type="button" onClick={togglePlay} aria-label={playing ? "Video pausieren" : "Video abspielen"}>
            <Icon name={playing ? "pause" : "play"} />
          </button>
          <span className={styles.playerTime}>{formatMediaTime(currentTime)} <i>/</i> {formatMediaTime(duration)}</span>
          <div className={styles.playerControlSpacer} />
          <div className={styles.playerVolume}>
            <button type="button" onClick={toggleMute} aria-label={muted ? "Ton einschalten" : "Ton ausschalten"}>
              <Icon name={muted || volume === 0 ? "muted" : "volume"} />
            </button>
            <input
              className={`${styles.playerRange} ${styles.playerVolumeRange}`}
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={audibleVolume}
              onChange={(event) => changeVolume(event.target.value)}
              style={{ "--player-volume": `${audibleVolume * 100}%` }}
              aria-label="Lautstärke"
            />
          </div>
          <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Vollbild verlassen" : "Vollbild öffnen"}>
            <Icon name={fullscreen ? "fullscreenExit" : "fullscreen"} />
          </button>
        </div>
      </div>
    </div>
  );
}

function qualityTone(quality) {
  const value = String(quality || "").toLowerCase();
  if (value.includes("4k")) return styles.qualityUltra;
  if (value.includes("full")) return styles.qualityFull;
  if (value.includes("retro")) return styles.qualityRetro;
  return "";
}

function normalizeRecommendationValue(value) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("de-DE");
}

function recommendationValueSet(values) {
  return new Set(
    (Array.isArray(values) ? values : [])
      .map(normalizeRecommendationValue)
      .filter(Boolean)
  );
}

function getSharedRecommendationValues(source, candidate) {
  const candidateValues = recommendationValueSet(candidate);
  return [...recommendationValueSet(source)].filter((value) =>
    candidateValues.has(value)
  );
}

function buildSimilarMovies(currentMovie, movies, limit = 6) {
  if (!currentMovie || !Array.isArray(movies)) return [];

  const currentStudio = normalizeRecommendationValue(currentMovie.studio);
  const currentResolution = normalizeRecommendationValue(currentMovie.resolution);
  const currentYear = Number(currentMovie.year);
  const currentRating = Number(currentMovie.rating);

  return movies
    .filter((candidate) => String(candidate.id) !== String(currentMovie.id))
    .map((candidate) => {
      const sharedActors = getSharedRecommendationValues(
        currentMovie.actors,
        candidate.actors
      );
      const sharedTags = getSharedRecommendationValues(
        currentMovie.tags,
        candidate.tags
      );
      const sameStudio =
        currentStudio &&
        currentStudio === normalizeRecommendationValue(candidate.studio);
      const sameResolution =
        currentResolution &&
        currentResolution === normalizeRecommendationValue(candidate.resolution);
      const candidateYear = Number(candidate.year);
      const yearDifference =
        Number.isFinite(currentYear) &&
        currentYear > 0 &&
        Number.isFinite(candidateYear) &&
        candidateYear > 0
          ? Math.abs(currentYear - candidateYear)
          : null;
      const candidateRating = Number(candidate.rating);
      const ratingDifference =
        Number.isFinite(currentRating) &&
        currentRating > 0 &&
        Number.isFinite(candidateRating) &&
        candidateRating > 0
          ? Math.abs(currentRating - candidateRating)
          : null;

      let yearScore = 0;
      if (yearDifference === 0) yearScore = 4;
      else if (yearDifference != null && yearDifference <= 3) yearScore = 3;
      else if (yearDifference != null && yearDifference <= 7) yearScore = 2;
      else if (yearDifference != null && yearDifference <= 15) yearScore = 1;

      let ratingScore = 0;
      if (ratingDifference != null && ratingDifference <= 1) ratingScore = 2;
      else if (ratingDifference != null && ratingDifference <= 2) ratingScore = 1;

      const score =
        Math.min(sharedActors.length, 3) * 12 +
        Math.min(sharedTags.length, 5) * 5 +
        (sameStudio ? 7 : 0) +
        (sameResolution ? 2 : 0) +
        yearScore +
        ratingScore;

      let reason = "Aus deiner Collection";
      if (sharedActors.length > 1) reason = `${sharedActors.length} gleiche Darsteller`;
      else if (sharedActors.length === 1) reason = "Gleicher Cast";
      else if (sharedTags.length > 1) reason = `${sharedTags.length} gemeinsame Tags`;
      else if (sharedTags.length === 1) reason = "Gemeinsamer Tag";
      else if (sameStudio) reason = "Gleiches Studio";
      else if (yearScore >= 2) reason = "Ähnliche Epoche";
      else if (sameResolution) reason = "Gleiche Qualität";
      else if (ratingScore) reason = "Ähnliche Bewertung";

      return { movie: candidate, score, reason };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;

      const ratingDifference = Number(b.movie.rating) - Number(a.movie.rating);
      if (Number.isFinite(ratingDifference) && ratingDifference !== 0) {
        return ratingDifference;
      }

      const viewDifference =
        Number(b.movie.viewCount || 0) - Number(a.movie.viewCount || 0);
      if (viewDifference !== 0) return viewDifference;

      const addedDifference =
        new Date(b.movie.addedAt || 0).getTime() -
        new Date(a.movie.addedAt || 0).getTime();
      if (Number.isFinite(addedDifference) && addedDifference !== 0) {
        return addedDifference;
      }

      return String(a.movie.title || "").localeCompare(
        String(b.movie.title || ""),
        "de",
        { sensitivity: "base" }
      );
    })
    .slice(0, limit);
}

function pickRandomMovies(movies, limit, { includeRetro = false } = {}) {
  const pool = movies.filter(
    (movie) =>
      includeRetro ||
      !String(movie.resolution || "").toLowerCase().includes("retro")
  );

  for (let index = pool.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [pool[index], pool[randomIndex]] = [pool[randomIndex], pool[index]];
  }

  return pool.slice(0, limit);
}

function spotlightTitleClass(title) {
  const length = String(title || "").trim().length;

  if (length > 80) return styles.spotlightTitleExtreme;
  if (length > 52) return styles.spotlightTitleVeryLong;
  if (length > 32) return styles.spotlightTitleLong;
  return "";
}

function SpotlightHeading({ title }) {
  const headingRef = useRef(null);

  useEffect(() => {
    const heading = headingRef.current;
    if (!heading) return undefined;
    let frame;
    const fit = () => {
      heading.style.fontSize = "";
      const maximum = parseFloat(getComputedStyle(heading).fontSize);
      const fits = (size) => {
        heading.style.fontSize = `${size}px`;
        const lineHeight = parseFloat(getComputedStyle(heading).lineHeight);
        return heading.scrollHeight <= lineHeight * 3 + 2 && heading.scrollWidth <= heading.clientWidth + 2;
      };
      if (fits(maximum)) return;
      let low = 8;
      let high = maximum;
      for (let step = 0; step < 12; step += 1) {
        const middle = (low + high) / 2;
        if (fits(middle)) low = middle;
        else high = middle;
      }
      heading.style.fontSize = `${low}px`;
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(heading.parentElement);
    schedule();
    document.fonts?.ready.then(schedule);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [title]);

  return <h1 ref={headingRef} className={spotlightTitleClass(title)}>{title || "Your private cinema"}</h1>;
}

function countStatValues(values) {
  const counts = new Map();

  values
    .filter(Boolean)
    .map((value) => String(value).trim())
    .filter(Boolean)
    .forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));

  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) =>
      b.count - a.count ||
      a.value.localeCompare(b.value, "de", { sensitivity: "base" })
    );
}

function withStatPercent(items, total) {
  return items.map((item) => ({
    ...item,
    percent: total ? Math.round((item.count / total) * 100) : 0,
  }));
}

function buildActorStats(movies) {
  const list = Array.isArray(movies) ? movies : [];
  const years = list
    .map((movie) => Number.parseInt(movie.year, 10))
    .filter(Number.isFinite);
  const minYear = years.length ? Math.min(...years) : null;
  const maxYear = years.length ? Math.max(...years) : null;
  const yearRange = minYear && maxYear
    ? minYear === maxYear
      ? String(minYear)
      : `${minYear}–${maxYear}`
    : "–";
  const allTagDetails = list.flatMap((movie) =>
    Array.isArray(movie.tagDetails)
      ? movie.tagDetails
      : (Array.isArray(movie.tags) ? movie.tags : []).map((name) => ({
          name,
          category: null,
        }))
  );
  const hairTags = allTagDetails
    .filter((tag) => tag.category === "haircolor")
    .map((tag) => tag.name);
  const finishTags = allTagDetails
    .filter((tag) => tag.category === "finish")
    .map((tag) => tag.name);
  const regularTags = allTagDetails
    .filter((tag) => tag.category !== "haircolor" && tag.category !== "finish")
    .map((tag) => tag.name);
  const resolutions = list.map((movie) => movie.resolution).filter(Boolean);
  const ratings = list
    .map((movie) => Number(movie.rating))
    .filter((rating) => Number.isInteger(rating) && rating >= 1 && rating <= 10);
  const totalViews = list.reduce(
    (sum, movie) => sum + Math.max(0, Number(movie.viewCount) || 0),
    0
  );

  return {
    yearRange,
    averageRating: ratings.length
      ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length
      : null,
    ratedMovies: ratings.length,
    totalViews,
    hairColors: withStatPercent(countStatValues(hairTags), hairTags.length),
    qualities: withStatPercent(countStatValues(resolutions), resolutions.length),
    studios: countStatValues(list.map((movie) => movie.studio)),
    supportingActors: countStatValues(
      list.flatMap((movie) =>
        Array.isArray(movie.supportingActorNames)
          ? movie.supportingActorNames
          : []
      )
    ),
    tags: countStatValues(regularTags),
    finishes: countStatValues(finishTags),
  };
}

function addActorMetrics(actors, movies) {
  const metricsByActorId = new Map(
    (Array.isArray(actors) ? actors : []).map((actor) => [
      String(actor.id),
      { totalViews: 0, ratingTotal: 0, ratedMovies: 0 },
    ])
  );

  (Array.isArray(movies) ? movies : []).forEach((movie) => {
    const rating = Number(movie.rating);
    const hasRating = Number.isInteger(rating) && rating >= 1 && rating <= 10;
    const actorIds = new Set(
      (Array.isArray(movie.mainActorIds) ? movie.mainActorIds : []).map(String)
    );

    actorIds.forEach((actorId) => {
      const metric = metricsByActorId.get(actorId);
      if (!metric) return;

      metric.totalViews += Math.max(0, Number(movie.viewCount) || 0);
      if (hasRating) {
        metric.ratingTotal += rating;
        metric.ratedMovies += 1;
      }
    });
  });

  return (Array.isArray(actors) ? actors : []).map((actor) => {
    const metric = metricsByActorId.get(String(actor.id));
    return {
      ...actor,
      totalViews: metric?.totalViews || 0,
      averageRating: metric?.ratedMovies
        ? metric.ratingTotal / metric.ratedMovies
        : null,
      ratedMovies: metric?.ratedMovies || 0,
    };
  });
}

function FavoriteToggle({ movie, onToggleFavorite, className = "" }) {
  const [saving, setSaving] = useState(false);
  const favorite = movie?.favorite === true;

  if (!onToggleFavorite) return null;

  const toggleFavorite = async () => {
    if (saving) return;
    setSaving(true);

    try {
      await onToggleFavorite(movie.id, !favorite);
    } catch {
      // Die übergeordnete Seite stellt den vorherigen Zustand wieder her und zeigt den Fehler an.
    } finally {
      setSaving(false);
    }
  };

  return (
    <button
      type="button"
      className={`${className} ${favorite ? styles.favoriteActive : ""}`}
      onClick={toggleFavorite}
      aria-label={favorite ? `${movie.title || "Film"} aus Favoriten entfernen` : `${movie.title || "Film"} zu Favoriten hinzufügen`}
      aria-pressed={favorite}
      disabled={saving}
      title={favorite ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen"}
    >
      <Icon name="heart" />
    </button>
  );
}

function CategorizedTagList({ tags, className = "" }) {
  if (!Array.isArray(tags) || tags.length === 0) return null;

  return (
    <span
      className={`${styles.mainTagList} ${className}`.trim()}
      aria-label="Kategorisierte Tags"
    >
      {tags.map((tag) => (
        <span className={styles.mainTagBadge} key={tag}>
          {tag}
        </span>
      ))}
    </span>
  );
}

function MovieCardCast({ mainActors, supportingActors }) {
  const formatNames = (names) => {
    if (!Array.isArray(names) || names.length === 0) return "";
    const visibleNames = names.slice(0, 2);
    const remaining = names.length - visibleNames.length;
    return `${visibleNames.join(", ")}${remaining > 0 ? ` +${remaining}` : ""}`;
  };
  const mainText = formatNames(mainActors);
  const supportingText = formatNames(supportingActors);
  if (!mainText && !supportingText) return null;

  return (
    <span
      className={styles.movieCastRow}
      title={[
        mainActors?.length ? `Hauptdarsteller: ${mainActors.join(", ")}` : "",
        supportingActors?.length ? `Nebendarsteller: ${supportingActors.join(", ")}` : "",
      ].filter(Boolean).join(" · ")}
    >
      {mainText ? <span className={styles.movieCastMain}><small className={styles.movieCastFemale} aria-hidden="true">♀</small>{mainText}</span> : null}
      {mainText && supportingText ? <i aria-hidden="true" /> : null}
      {supportingText ? <span className={styles.movieCastSupporting}><small className={styles.movieCastMale} aria-hidden="true">♂</small>{supportingText}</span> : null}
    </span>
  );
}

function MovieCard({
  movie,
  onOpen,
  large = false,
  index,
  showMetrics = false,
}) {
  return (
    <article
      className={`${styles.movieCard} ${large ? styles.movieCardLarge : ""}`}
    >
      <button
        type="button"
        className={styles.movieCardOpen}
        onClick={() => onOpen(movie)}
        aria-label={`${movie.title || "Film"} öffnen`}
      >
        <span className={styles.movieVisual}>
          <MediaImage
            src={movie.thumbnailUrl}
            alt={movie.title || "Filmcover"}
            sizes={large ? "(max-width: 760px) 90vw, 48vw" : "(max-width: 760px) 78vw, 24vw"}
          />
          <span className={styles.movieShade} />
          {typeof index === "number" ? (
            <span className={styles.movieIndex}>{String(index + 1).padStart(2, "0")}</span>
          ) : null}
          <span className={styles.moviePlay}>
            <Icon name="play" />
          </span>
        </span>
        <span className={styles.movieCopy}>
          <span className={styles.movieTitleRow}>
            <AutoFitMovieTitle
              title={movie.title || "Unbenannt"}
              className={styles.movieTitle}
              maxSize={large ? 27 : 20}
            />
            <ResolutionIndicator
              value={movie.resolution}
              logoClassName={styles.qualityInlineLogo}
              fallbackClassName={`${styles.qualityInlineText} ${qualityTone(movie.resolution)}`}
            />
          </span>
          <span className={styles.movieMeta}>
            {movie.studio || "Independent"}
            <i />
            {movie.year || "–"}
          </span>
          <span className={styles.movieMetrics}>
            <span>
              <Icon name="star" />
              {Number(movie.rating) > 0 ? `${formatRating(movie.rating)} / 10` : "– / 10"}
            </span>
            {showMetrics ? (
              <>
                <i />
                <span>
                  <Icon name="play" />
                  {formatNumber(movie.viewCount)} Aufrufe
                </span>
              </>
            ) : null}
          </span>
          <MovieCardCast
            mainActors={movie.mainActorNames}
            supportingActors={movie.supportingActorNames}
          />
          <CategorizedTagList tags={movie.categorizedTags} />
        </span>
      </button>
    </article>
  );
}

function SimilarMovieCard({ recommendation, onOpen, index }) {
  const { movie, reason } = recommendation;

  return (
    <button
      type="button"
      className={styles.similarCard}
      onClick={() => onOpen(movie)}
      aria-label={`${movie.title || "Film"} öffnen – ${reason}`}
    >
      <span className={styles.similarVisual}>
        <MediaImage
          src={movie.thumbnailUrl}
          alt={movie.title || "Filmcover"}
          sizes="(max-width: 640px) 82vw, (max-width: 900px) 42vw, 25vw"
        />
        <span className={styles.similarShade} />
        <span className={styles.similarIndex}>
          {String(index + 1).padStart(2, "0")}
        </span>
        <span className={styles.similarMatch}>
          <Icon name="spark" /> {reason}
        </span>
        <span className={styles.similarPlay}>
          <Icon name="play" />
        </span>
      </span>
      <span className={styles.similarCopy}>
        <span className={styles.similarTitleRow}>
          <AutoFitMovieTitle
            title={movie.title || "Unbenannt"}
            className={styles.similarTitle}
            maxSize={20}
          />
          <ResolutionIndicator
            value={movie.resolution}
            logoClassName={styles.qualityInlineLogo}
            fallbackClassName={`${styles.qualityInlineText} ${qualityTone(movie.resolution)}`}
          />
        </span>
        <span className={styles.similarMeta}>
          {movie.studio || "Independent"}
          <i />
          {movie.year || "–"}
        </span>
        <CategorizedTagList tags={movie.categorizedTags} />
      </span>
    </button>
  );
}

function ActorCard({ actor, onOpen, feature = false }) {
  return (
    <button
      type="button"
      className={`${styles.actorCard} ${feature ? styles.actorCardFeature : ""}`}
      onClick={() => onOpen(actor.id, actor.name, actor.slug)}
      aria-label={`${actor.name} öffnen`}
    >
      <span className={styles.actorVisual}>
        <ActorPortrait
          actor={actor}
          sizes={feature ? "(max-width: 760px) 90vw, 38vw" : "(max-width: 760px) 45vw, 18vw"}
        />
        {!actor.transparentImage ? <span className={styles.actorShade} /> : null}
      </span>
      <span className={styles.actorNumber}>{String(actor.movieCount).padStart(2, "0")}</span>
      <span className={styles.actorCopy}>
        <strong>{actor.name}</strong>
        <small>{actor.origin || "1337 Collection"}</small>
      </span>
      <span className={styles.actorArrow}><Icon name="arrow" /></span>
    </button>
  );
}

function SectionHeading({ index, title, action, onAction }) {
  return (
    <div className={styles.sectionHeading}>
      <div className={styles.sectionHeadingIndex}>{index}</div>
      <div>
        <h2>{title}</h2>
      </div>
      {action ? (
        <button type="button" onClick={onAction}>
          {action}<Icon name="arrow" />
        </button>
      ) : null}
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className={styles.loadingScreen}>
      <div className={styles.loadingMark}>1337</div>
      <div className={styles.loadingLine}><span /></div>
      <p>Private Library wird kuratiert</p>
    </div>
  );
}

function LoginGate({
  loginUser,
  loginPassword,
  loginLoading,
  loginError,
  setLoginUser,
  setLoginPassword,
  onLogin,
}) {
  return (
    <div className={styles.loginGate}>
      <header className={styles.gateHeader}>
        <Image src="/logo.png" alt="Project1337" width={128} height={62} priority />
        <span>Private Cinema · v2</span>
      </header>

      <div className={styles.gateStage}>
        <div className={styles.gateArt} aria-hidden="true">
          <div className={styles.gateMonogram}>13<br />37</div>
          <div className={styles.gateRing} />
          <div className={styles.gateGrain} />
          <span className={styles.gateEdition}>KH7 / CURATED ARCHIVE</span>
        </div>

        <section className={styles.gatePanel}>
          <h1>Enter your<br /><em>private cinema.</em></h1>
          <p>
            Ein persönliches Filmarchiv, neu gedacht als digitale Screening
            Collection.
          </p>

          <form className={styles.loginForm} onSubmit={onLogin}>
            <label>
              <span>Username</span>
              <input
                value={loginUser}
                onChange={(event) => setLoginUser(event.target.value)}
                autoComplete="username"
                placeholder="Username"
              />
            </label>
            <label>
              <span>Passwort</span>
              <input
                type="password"
                value={loginPassword}
                onChange={(event) => setLoginPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="••••••••••••"
              />
            </label>
            {loginError ? <div className={styles.formError}>{loginError}</div> : null}
            <button type="submit" disabled={loginLoading}>
              <span>{loginLoading ? "Zugang wird geprüft…" : "Library betreten"}</span>
              <Icon name="arrow" />
            </button>
          </form>

          <div className={styles.gateFooter}>
            <span>Private</span><i /><span>Encrypted</span><i /><span>Personal</span>
          </div>
        </section>
      </div>
    </div>
  );
}

function AppHeader({
  viewMode,
  selectedActor,
  selectedMovieId,
  search,
  loginUser,
  onSearch,
  onDiscover,
  onShowActors,
  onShowMovies,
  onDashboard,
  onLogout,
  onOpenRoulette,
  onShowFavorites,
  onOpenFilters,
  favoriteCount,
}) {
  const [accountOpen, setAccountOpen] = useState(false);

  const discoverActive = viewMode === "actors" && !selectedActor && !selectedMovieId;
  const moviesActive = viewMode === "movies" && !selectedActor && !selectedMovieId;
  const actorsActive = viewMode === "actors_all" && !selectedActor && !selectedMovieId;
  const favoritesActive = viewMode === "favorites" && !selectedMovieId;

  return (
    <header className={styles.header}>
      <button type="button" className={styles.brand} onClick={onDiscover} aria-label="Entdecken">
        <Image src="/logo.png" alt="Project1337" width={112} height={52} priority />
        <span>v2</span>
      </button>

      <nav className={styles.nav} aria-label="Hauptnavigation">
        <button className={discoverActive ? styles.navActive : ""} onClick={onDiscover}>Entdecken</button>
        <button className={moviesActive ? styles.navActive : ""} onClick={onShowMovies}>Filme</button>
        <button className={actorsActive ? styles.navActive : ""} onClick={onShowActors}>Darsteller</button>
      </nav>

      <div className={styles.headerTools}>
        <label className={styles.searchBox}>
          <Icon name="search" />
          <input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Library durchsuchen"
            aria-label="Library durchsuchen"
          />
        </label>
        <button type="button" className={styles.toolButton} onClick={onOpenFilters} aria-label="Filter öffnen">
          <Icon name="filter" />
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${styles.rouletteHeaderButton}`}
          onClick={onOpenRoulette}
          aria-label="Film-Roulette öffnen"
          title="Film-Roulette"
        >
          <Icon name="dice" />
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${styles.favoriteHeaderButton} ${favoritesActive ? styles.favoriteHeaderButtonActive : ""}`}
          onClick={onShowFavorites}
          aria-label={`Favoriten öffnen${favoriteCount ? ` (${favoriteCount})` : ""}`}
          aria-current={favoritesActive ? "page" : undefined}
          title="Favoriten"
        >
          <Icon name="heart" />
          {favoriteCount ? <span>{favoriteCount > 99 ? "99+" : favoriteCount}</span> : null}
        </button>
        <div className={styles.account}>
          <button
            type="button"
            className={styles.accountButton}
            onClick={() => setAccountOpen((value) => !value)}
            aria-label="Kontomenü öffnen"
            aria-expanded={accountOpen}
            aria-haspopup="menu"
            title="Kontomenü"
          >
            <Icon name="settings" />
          </button>
          {accountOpen ? (
            <div className={styles.accountMenu}>
              <strong>{loginUser}</strong>
              <button type="button" onClick={onDashboard}>Admin</button>
              <button type="button" onClick={onLogout}>Abmelden</button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function getRouletteCastNames(movie) {
  return [
    ...(Array.isArray(movie?.mainCast) ? movie.mainCast : []),
    ...(Array.isArray(movie?.supportCast) ? movie.supportCast : []),
  ]
    .map((person) => String(person?.name || "").trim())
    .filter(Boolean);
}

function uniqueSorted(values) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "de", { sensitivity: "base" }));
}

function hasPlayableMp4(movie) {
  const cleanUrl = String(movie?.fileUrl || "")
    .split(/[?#]/)[0]
    .trim()
    .toLowerCase();
  return cleanUrl.endsWith(".mp4");
}

function FilmRoulette({ open, movies, onClose, onOpenMovie }) {
  const spinIntervalRef = useRef(null);
  const spinTimeoutRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [spinning, setSpinning] = useState(false);
  const [previewMovie, setPreviewMovie] = useState(null);
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [historyIds, setHistoryIds] = useState([]);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [selectedResolution, setSelectedResolution] = useState("");
  const [selectedStudio, setSelectedStudio] = useState("");
  const [selectedActor, setSelectedActor] = useState("");
  const [selectedTag, setSelectedTag] = useState("");
  const [minimumRating, setMinimumRating] = useState("0");
  const [includeRetro, setIncludeRetro] = useState(false);

  const clearSpinTimers = useCallback(() => {
    if (spinIntervalRef.current) {
      window.clearInterval(spinIntervalRef.current);
      spinIntervalRef.current = null;
    }
    if (spinTimeoutRef.current) {
      window.clearTimeout(spinTimeoutRef.current);
      spinTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleEscape = (event) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
      clearSpinTimers();
    };
  }, [open, clearSpinTimers]);

  const filterOptions = useMemo(() => {
    const source = Array.isArray(movies) ? movies : [];
    return {
      resolutions: uniqueSorted(source.map((movie) => movie.resolution)),
      studios: uniqueSorted(source.map((movie) => movie.studio)),
      actors: uniqueSorted(source.flatMap((movie) => getRouletteCastNames(movie))),
      tags: uniqueSorted(source.flatMap((movie) => Array.isArray(movie.tags) ? movie.tags : [])),
    };
  }, [movies]);

  const candidates = useMemo(() => {
    const minRating = Math.max(0, Number(minimumRating) || 0);
    return (Array.isArray(movies) ? movies : []).filter((movie) => {
      if (!hasPlayableMp4(movie)) return false;
      if (!includeRetro && String(movie.resolution || "").toLowerCase().includes("retro")) return false;
      if (selectedResolution && String(movie.resolution || "") !== selectedResolution) return false;
      if (selectedStudio && String(movie.studio || "") !== selectedStudio) return false;
      if (selectedActor && !getRouletteCastNames(movie).includes(selectedActor)) return false;
      if (selectedTag && !(Array.isArray(movie.tags) && movie.tags.includes(selectedTag))) return false;
      if (minRating > 0 && Number(movie.rating) < minRating) return false;
      return true;
    });
  }, [movies, includeRetro, selectedResolution, selectedStudio, selectedActor, selectedTag, minimumRating]);

  useEffect(() => {
    clearSpinTimers();
    setSpinning(false);
    setPreviewMovie(null);
    setSelectedMovie(null);
  }, [includeRetro, selectedResolution, selectedStudio, selectedActor, selectedTag, minimumRating, clearSpinTimers]);

  const spin = () => {
    if (spinning || candidates.length === 0) return;

    clearSpinTimers();
    setSpinning(true);
    setSelectedMovie(null);
    let previousPreviewId = null;

    const showNextPreview = () => {
      const alternatives = candidates.filter((movie) => String(movie.id) !== previousPreviewId);
      const previewPool = alternatives.length ? alternatives : candidates;
      const nextPreview = previewPool[Math.floor(Math.random() * previewPool.length)];
      previousPreviewId = String(nextPreview.id);
      setPreviewMovie(nextPreview);
    };

    showNextPreview();
    spinIntervalRef.current = window.setInterval(showNextPreview, 135);
    spinTimeoutRef.current = window.setTimeout(() => {
      clearSpinTimers();
      const freshPool = candidates.filter((movie) => !historyIds.includes(String(movie.id)));
      const finalPool = freshPool.length ? freshPool : candidates;
      const winner = finalPool[Math.floor(Math.random() * finalPool.length)];

      setPreviewMovie(winner);
      setSelectedMovie(winner);
      setHistoryIds((current) => [
        String(winner.id),
        ...current.filter((id) => id !== String(winner.id)),
      ].slice(0, 5));
      setSpinning(false);
    }, 2100);
  };

  const resetFilters = () => {
    setSelectedResolution("");
    setSelectedStudio("");
    setSelectedActor("");
    setSelectedTag("");
    setMinimumRating("0");
    setIncludeRetro(false);
  };

  if (!open) return null;

  const activeMovie = previewMovie || selectedMovie;
  const activeCast = activeMovie ? getRouletteCastNames(activeMovie).slice(0, 4) : [];
  const activeFilterCount = [
    selectedResolution,
    selectedStudio,
    selectedActor,
    selectedTag,
    Number(minimumRating) > 0 ? minimumRating : "",
    includeRetro ? "retro" : "",
  ].filter(Boolean).length;

  return (
    <div className={styles.rouletteLayer} role="dialog" aria-modal="true" aria-label="Film-Roulette">
      <div className={styles.rouletteBackdrop} aria-hidden="true">
        {activeMovie ? <MediaImage src={activeMovie.thumbnailUrl} alt="" priority sizes="100vw" /> : null}
        <span />
      </div>

      <div className={styles.rouletteTopbar}>
        <div>
          <span>Project1337 / Random Screening</span>
          <strong>Film-Roulette</strong>
        </div>
        <button type="button" onClick={onClose} aria-label="Film-Roulette schließen">
          <Icon name="close" />
        </button>
      </div>

      <div className={styles.rouletteStage}>
        <section className={`${styles.rouletteFeature} ${spinning ? styles.rouletteFeatureSpinning : ""}`}>
          <div className={styles.roulettePoster}>
            {activeMovie ? (
              <MediaImage
                src={activeMovie.thumbnailUrl}
                alt={activeMovie.title || "Ausgewählter Film"}
                priority
                sizes="(max-width: 900px) 100vw, 66vw"
              />
            ) : (
              <div className={styles.rouletteEmptyVisual}>
                <Icon name="dice" />
                <span>Bereit für die Auslosung</span>
              </div>
            )}
            <div className={styles.roulettePosterShade} />
            {spinning ? <div className={styles.rouletteScanline} aria-hidden="true" /> : null}
            <div className={styles.roulettePosterCopy}>
              <span>{spinning ? "Wird ausgelost…" : selectedMovie ? "Dein Film" : "Random Screening"}</span>
              <h2 title={activeMovie?.title || ""}>{activeMovie?.title || "Was schaust du heute?"}</h2>
              {activeMovie ? (
                <p>{[activeMovie.studio || "Independent", activeMovie.year || "–", activeMovie.resolution || "HD"].join(" · ")}</p>
              ) : (
                <p>Ein Würfel. Deine Library. Keine endlose Suche.</p>
              )}
            </div>
          </div>
        </section>

        <aside className={styles.roulettePanel}>
          <div className={styles.roulettePanelIntro}>
            <span>{String(candidates.length).padStart(3, "0")} mögliche Filme</span>
            <h3>{spinning ? "Die Library entscheidet." : selectedMovie ? "Treffer." : "Bereit?"}</h3>
            <p>
              {spinning
                ? "Die Auswahl läuft – einen kurzen Moment noch."
                : selectedMovie
                  ? "Ansehen oder das Schicksal noch einmal herausfordern."
                  : "Retro ist standardmäßig ausgeschlossen. Nur gültige MP4-Dateien nehmen teil."}
            </p>
          </div>

          {selectedMovie && !spinning ? (
            <div className={styles.rouletteFacts}>
              <div><span>Bewertung</span><strong>{Number(selectedMovie.rating) > 0 ? `${formatRating(selectedMovie.rating)} / 10` : "–"}</strong></div>
              <div><span>Aufrufe</span><strong>{formatNumber(selectedMovie.viewCount)}</strong></div>
              {activeCast.length ? <p><span>Cast</span>{activeCast.join(", ")}</p> : null}
              {selectedMovie.tags?.length ? <p><span>Tags</span>{selectedMovie.tags.slice(0, 5).join(", ")}</p> : null}
            </div>
          ) : null}

          <div className={styles.rouletteActions}>
            {selectedMovie && !spinning ? (
              <button
                type="button"
                className={styles.rouletteWatchButton}
                onClick={() => {
                  onClose();
                  onOpenMovie(selectedMovie);
                }}
              >
                <Icon name="play" /> Film ansehen
              </button>
            ) : null}
            <button
              type="button"
              className={styles.rouletteSpinButton}
              onClick={spin}
              disabled={spinning || candidates.length === 0}
            >
              <Icon name="dice" />
              <span>{spinning ? "Läuft…" : selectedMovie ? "Neu auslosen" : "Auslosen"}</span>
            </button>
            <button
              type="button"
              className={styles.rouletteFilterButton}
              onClick={() => setFiltersExpanded((current) => !current)}
              aria-expanded={filtersExpanded}
            >
              <Icon name="filter" /> Filter anpassen
              {activeFilterCount ? <b>{activeFilterCount}</b> : null}
            </button>
          </div>

          {filtersExpanded ? (
            <div className={styles.rouletteFilters}>
              <label>
                <span>Qualität</span>
                <select
                  value={selectedResolution}
                  onChange={(event) => {
                    const value = event.target.value;
                    setSelectedResolution(value);
                    if (value.toLowerCase().includes("retro")) setIncludeRetro(true);
                  }}
                >
                  <option value="">Alle</option>
                  {filterOptions.resolutions.map((resolution) => <option key={resolution} value={resolution}>{resolution}</option>)}
                </select>
              </label>
              <label>
                <span>Studio</span>
                <select value={selectedStudio} onChange={(event) => setSelectedStudio(event.target.value)}>
                  <option value="">Alle</option>
                  {filterOptions.studios.map((studio) => <option key={studio} value={studio}>{studio}</option>)}
                </select>
              </label>
              <label>
                <span>Darsteller</span>
                <select value={selectedActor} onChange={(event) => setSelectedActor(event.target.value)}>
                  <option value="">Alle</option>
                  {filterOptions.actors.map((actor) => <option key={actor} value={actor}>{actor}</option>)}
                </select>
              </label>
              <label>
                <span>Tag</span>
                <select value={selectedTag} onChange={(event) => setSelectedTag(event.target.value)}>
                  <option value="">Alle</option>
                  {filterOptions.tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
                </select>
              </label>
              <label>
                <span>Mindestbewertung</span>
                <select value={minimumRating} onChange={(event) => setMinimumRating(event.target.value)}>
                  <option value="0">Egal</option>
                  <option value="6">Ab 6</option>
                  <option value="7">Ab 7</option>
                  <option value="8">Ab 8</option>
                  <option value="9">Ab 9</option>
                </select>
              </label>
              <label className={styles.rouletteRetroToggle}>
                <input
                  type="checkbox"
                  checked={includeRetro}
                  onChange={(event) => {
                    setIncludeRetro(event.target.checked);
                    if (!event.target.checked && selectedResolution.toLowerCase().includes("retro")) {
                      setSelectedResolution("");
                    }
                  }}
                />
                <span>Retro zulassen</span>
              </label>
              <div className={styles.rouletteFilterFoot}>
                <span>{candidates.length} Treffer</span>
                <button type="button" onClick={resetFilters}>Zurücksetzen</button>
              </div>
            </div>
          ) : null}

          {candidates.length === 0 ? (
            <div className={styles.rouletteNoResults}>Keine passenden, abspielbaren Filme gefunden. Passe die Filter an.</div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function FilterDrawer({
  open,
  onClose,
  hasAnyFilter,
  onApply,
  onReset,
  allTags,
  allStudios,
  allResolutions,
  mainActorOptions,
  supportingActorOptions,
  selectedTags,
  selectedStudio,
  selectedResolution,
  yearFrom,
  yearTo,
  selectedMainActors,
  selectedSupportingActors,
  setSelectedStudio,
  setSelectedResolution,
  setYearFrom,
  setYearTo,
  onToggleTag,
  onToggleMainActor,
  onToggleSupportingActor,
}) {
  if (!open) return null;

  return (
    <div className={styles.drawerLayer} role="dialog" aria-modal="true" aria-label="Filmfilter">
      <button type="button" className={styles.drawerBackdrop} onClick={onClose} aria-label="Filter schließen" />
      <aside className={styles.drawer}>
        <div className={styles.drawerHead}>
          <div>
            <span>Archive tools</span>
            <h2>Filter</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Schließen"><Icon name="close" /></button>
        </div>

        <div className={styles.drawerBody}>
          <section className={styles.filterSection}>
            <h3>Basis</h3>
            <div className={styles.filterColumns}>
              <label>
                <span>Studio</span>
                <select value={selectedStudio} onChange={(event) => setSelectedStudio(event.target.value)}>
                  <option value="">Alle Studios</option>
                  {allStudios.map((studio) => <option key={studio} value={studio}>{studio}</option>)}
                </select>
              </label>
              <label>
                <span>Qualität</span>
                <select value={selectedResolution} onChange={(event) => setSelectedResolution(event.target.value)}>
                  <option value="">Alle Qualitäten</option>
                  {allResolutions.map((resolution) => <option key={resolution} value={resolution}>{resolution}</option>)}
                </select>
              </label>
            </div>
            <div className={styles.yearFields}>
              <label><span>Jahr von</span><input inputMode="numeric" value={yearFrom} onChange={(event) => setYearFrom(event.target.value)} placeholder="1990" /></label>
              <label><span>Jahr bis</span><input inputMode="numeric" value={yearTo} onChange={(event) => setYearTo(event.target.value)} placeholder="2026" /></label>
            </div>
          </section>

          <section className={styles.filterSection}>
            <h3>Tags <small>{selectedTags.length || ""}</small></h3>
            <div className={styles.choiceCloud}>
              {allTags.map((tag) => (
                <button
                  type="button"
                  key={tag}
                  className={selectedTags.includes(tag) ? styles.choiceActive : ""}
                  onClick={() => onToggleTag(tag)}
                >{tag}</button>
              ))}
            </div>
          </section>

          <section className={styles.filterSection}>
            <h3>Hauptdarsteller <small>{selectedMainActors.length || ""}</small></h3>
            <div className={styles.choiceCloud}>
              {mainActorOptions.map((actor) => {
                const active = selectedMainActors.map(String).includes(String(actor.id));
                return <button type="button" key={actor.id} className={active ? styles.choiceActive : ""} onClick={() => onToggleMainActor(actor.id)}>{actor.name}</button>;
              })}
            </div>
          </section>

          <section className={styles.filterSection}>
            <h3>Nebendarsteller <small>{selectedSupportingActors.length || ""}</small></h3>
            <div className={styles.choiceCloud}>
              {supportingActorOptions.map((actor) => (
                <button
                  type="button"
                  key={actor}
                  className={selectedSupportingActors.includes(actor) ? styles.choiceActive : ""}
                  onClick={() => onToggleSupportingActor(actor)}
                >{actor}</button>
              ))}
            </div>
          </section>
        </div>

        <div className={styles.drawerFoot}>
          <button type="button" className={styles.resetButton} onClick={onReset} disabled={!hasAnyFilter}>Alles löschen</button>
          <button type="button" className={styles.applyButton} onClick={onApply}>Auswahl anwenden <Icon name="arrow" /></button>
        </div>
      </aside>
    </div>
  );
}

function Discovery({
  movies,
  actors,
  homepageSections,
  onOpenMovie,
  onShowMovies,
  onShowActors,
  onShowActor,
}) {
  const visibleSections = useMemo(
    () =>
      normalizeHomepageSections(homepageSections).filter(
        (section) => section.enabled
      ),
    [homepageSections]
  );
  const sortedMovies = useMemo(
    () => [...movies].sort((a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0)),
    [movies]
  );
  const showcaseSection = visibleSections.find(
    (section) => section.type === "showcase"
  );
  const featuredMovies = useMemo(
    () =>
      showcaseSection
        ? pickRandomMovies(movies, showcaseSection.itemLimit)
        : [],
    [movies, showcaseSection]
  );
  const [activeFeature, setActiveFeature] = useState(0);
  const [previousFeature, setPreviousFeature] = useState(-1);
  const featured = featuredMovies[activeFeature] || featuredMovies[0];
  const sortedActors = useMemo(
    () => [...actors].sort((a, b) => b.movieCount - a.movieCount),
    [actors]
  );
  const movieRows = useMemo(() => {
    const rows = new Map();

    visibleSections.forEach((section) => {
      let source = [];

      if (section.type === "recent") {
        source = sortedMovies;
      } else if (section.type === "top_rated") {
        source = [...movies]
          .filter((movie) => Number(movie.rating) > 0)
          .sort(
            (a, b) =>
              Number(b.rating) - Number(a.rating) ||
              Number(b.viewCount) - Number(a.viewCount)
          );
      } else if (section.type === "most_viewed") {
        source = [...movies].sort(
          (a, b) =>
            Number(b.viewCount) - Number(a.viewCount) ||
            Number(b.rating) - Number(a.rating)
        );
      } else if (section.type === "random") {
        source = pickRandomMovies(movies, section.itemLimit, {
          includeRetro: section.config?.includeRetro === true,
        });
      } else if (section.type === "studio") {
        source = sortedMovies.filter(
          (movie) => movie.studio === section.config?.studio
        );
      }

      if (
        ["recent", "top_rated", "most_viewed", "random", "studio"].includes(
          section.type
        )
      ) {
        rows.set(section.id, source.slice(0, section.itemLimit));
      }
    });

    return rows;
  }, [visibleSections, sortedMovies, movies]);
  const studioCount = new Set(movies.map((movie) => movie.studio).filter(Boolean)).size;
  const yearValues = movies.map((movie) => Number(movie.year)).filter(Boolean);
  const yearRange = yearValues.length ? `${Math.min(...yearValues)}—${Math.max(...yearValues)}` : "CURATED";

  useEffect(() => {
    setActiveFeature(0);
    setPreviousFeature(-1);
  }, [featuredMovies]);

  useEffect(() => {
    if (featuredMovies.length <= 1) return undefined;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setPreviousFeature(activeFeature);
      setActiveFeature((activeFeature + 1) % featuredMovies.length);
    }, 10000);

    return () => window.clearTimeout(timer);
  }, [activeFeature, featuredMovies.length]);

  const showFeature = (index) => {
    if (index === activeFeature) return;
    setPreviousFeature(activeFeature);
    setActiveFeature(index);
  };

  const renderShowcase = (section) => (
      <section
        className={styles.spotlight}
        aria-label={section.title}
        key={section.id}
      >
        <div className={styles.spotlightMedia}>
          {featuredMovies.length ? (
            featuredMovies.map((movie, index) => (
              <div
                className={`${styles.spotlightSlide} ${
                  index === activeFeature ? styles.spotlightSlideActive : ""
                } ${
                  index === previousFeature ? styles.spotlightSlidePrevious : ""
                }`}
                key={movie.id}
                aria-hidden={index !== activeFeature}
              >
                <div className={styles.spotlightBackdrop} aria-hidden="true">
                  <MediaImage src={movie.thumbnailUrl} alt="" />
                </div>
                <div className={styles.spotlightFrame}>
                  <MediaImage
                    src={movie.thumbnailUrl}
                    alt={index === activeFeature ? movie.title || "Featured Film" : ""}
                    priority={index === 0}
                    sizes="(max-width: 900px) 100vw, 78vw"
                  />
                </div>
              </div>
            ))
          ) : (
            <MediaImage src={null} alt="Project1337" priority />
          )}
        </div>
        <div className={styles.spotlightWash} />
        <div className={styles.spotlightCount}>
          {String(activeFeature + 1).padStart(2, "0")} / {String(Math.max(featuredMovies.length, 1)).padStart(2, "0")}
        </div>
        <div className={styles.spotlightCopy} key={featured?.id || "empty-feature"}>
          <SpotlightHeading title={featured?.title} />
          <div className={styles.spotlightMeta}>
            <span>{featured?.year || "2026"}</span><i />
            <span>{featured?.studio || "Project1337"}</span><i />
            <span>{featured?.resolution || "Private Edition"}</span>
          </div>
          <p>
            {featured?.actors?.length
              ? featured.actors.slice(0, 3).join(" · ")
              : "Eine persönlich kuratierte Screening Collection."}
          </p>
          <CategorizedTagList tags={featured?.categorizedTags} className={styles.spotlightMainTags} />
          <div className={styles.spotlightActions}>
            {featured ? <button type="button" className={styles.primaryAction} onClick={() => onOpenMovie(featured)}><Icon name="play" /> Film öffnen</button> : null}
            <button type="button" className={styles.secondaryAction} onClick={onShowMovies}>Gesamtes Archiv <Icon name="arrow" /></button>
          </div>
        </div>
        {featuredMovies.length > 1 ? (
          <div className={styles.spotlightControls} aria-label={section.title}>
            {featuredMovies.map((movie, index) => (
              <button
                type="button"
                key={`feature-control-${movie.id}`}
                className={index === activeFeature ? styles.spotlightControlActive : ""}
                onClick={() => showFeature(index)}
                aria-label={`${movie.title || `Film ${index + 1}`} anzeigen`}
                aria-current={index === activeFeature ? "true" : undefined}
              >
                <span />
              </button>
            ))}
          </div>
        ) : null}
        <div className={styles.libraryStrip}>
          <div><strong>{movies.length}</strong><span>Filme im Archiv</span></div>
          <div><strong>{actors.length}</strong><span>Featured Talents</span></div>
          <div><strong>{studioCount}</strong><span>Studios</span></div>
          <div><strong>{yearRange}</strong><span>Collection Range</span></div>
        </div>
      </section>
  );

  const renderMovieRow = (section, sectionIndex) => {
    const sectionMovies = movieRows.get(section.id) || [];
    return (
      <section className={styles.contentSection} key={section.id}>
        <SectionHeading
          index={String(sectionIndex + 1).padStart(2, "0")}
          title={section.title}
          action="Alle Filme"
          onAction={onShowMovies}
        />
        <div className={styles.movieRail}>
          {sectionMovies.length ? (
            sectionMovies.map((movie, index) => (
              <MovieCard
                key={movie.id}
                movie={movie}
                index={index}
                onOpen={onOpenMovie}
                large={index === 0}
                showMetrics={section.type === "top_rated" || section.type === "most_viewed"}
              />
            ))
          ) : (
            <div className={styles.directedEmpty}>
              Für diese Reihe sind aktuell keine passenden Filme vorhanden.
            </div>
          )}
        </div>
      </section>
    );
  };

  const renderActors = (section, sectionIndex) => (
      <section
        className={`${styles.contentSection} ${styles.talentSection}`}
        id="v2-actors"
        key={section.id}
      >
        <SectionHeading
          index={String(sectionIndex + 1).padStart(2, "0")}
          title={section.title}
          action="Alle Darsteller"
          onAction={onShowActors}
        />
        <div className={styles.actorMosaic}>
          {sortedActors
            .slice(0, section.itemLimit)
            .map((actor, index) => (
              <ActorCard
                key={actor.id}
                actor={actor}
                onOpen={onShowActor}
                feature={index === 0}
              />
            ))}
        </div>
      </section>
  );

  const renderManifesto = (section, sectionIndex) => (
      <section className={styles.manifesto} key={section.id}>
        <h2>{section.title}<br /><em>{section.eyebrow}</em></h2>
        <p>Eine private Library ohne Algorithmus – persönlich ausgewählt, sauber organisiert und jederzeit abspielbar.</p>
        <button type="button" onClick={onShowMovies}>Collection öffnen <Icon name="arrow" /></button>
      </section>
  );

  return (
    <main>
      {visibleSections.map((section, sectionIndex) => {
        if (section.type === "showcase") return renderShowcase(section);
        if (section.type === "actors") return renderActors(section, sectionIndex);
        if (section.type === "manifesto") {
          return renderManifesto(section, sectionIndex);
        }
        return renderMovieRow(section, sectionIndex);
      })}
    </main>
  );
}

function MovieArchive({
  movies,
  title,
  subtitle,
  movieSort,
  setMovieSort,
  onOpenMovie,
  onOpenFilters,
  hasAnyFilter,
  favoritesMode = false,
}) {
  return (
    <main className={styles.archivePage}>
      <section className={styles.archiveIntro} key={favoritesMode ? "favorites" : "films"}>
        <span>{favoritesMode ? "Personal selection" : "Complete catalogue"} / {new Date().getFullYear()}</span>
        <h1>{favoritesMode ? <>My<br /><em>Favorites</em></> : <>Film<br /><em>Archive</em></>}</h1>
        <p>{subtitle || `${movies.length} Filme`} · persönlich kuratiert und sofort verfügbar.</p>
        <div className={styles.archiveNumber}>{String(movies.length).padStart(3, "0")}</div>
      </section>

      <div className={styles.archiveToolbar}>
        <div><span>Ansicht</span><strong>{title || "Alle Filme"}</strong></div>
        <div className={styles.archiveControls}>
          <select value={movieSort} onChange={(event) => setMovieSort(event.target.value)} aria-label="Filme sortieren">
            <option value="added_desc">Zuletzt hinzugefügt</option>
            <option value="year_desc">Erscheinungsdatum</option>
            <option value="quality_desc">Qualität</option>
            <option value="views_desc">Meiste Aufrufe</option>
            <option value="rating_desc">Beste Bewertung</option>
          </select>
          {!favoritesMode ? (
            <button type="button" className={hasAnyFilter ? styles.filterActive : ""} onClick={onOpenFilters}>
              <Icon name="filter" /> Filter {hasAnyFilter ? "aktiv" : ""}
            </button>
          ) : null}
        </div>
      </div>

      {movies.length ? (
        <div className={styles.archiveGrid}>
          {movies.map((movie, index) => <MovieCard key={movie.id} movie={movie} onOpen={onOpenMovie} large={index % 9 === 0} index={index} />)}
        </div>
      ) : (
        <div className={styles.emptyState}>
          <strong>{favoritesMode ? "Noch keine Favoriten." : "Keine Filme gefunden."}</strong>
          <span>{favoritesMode ? "Öffne einen Film und markiere ihn über das Herz neben der Bewertung." : "Ändere Suche oder Filter und versuche es erneut."}</span>
        </div>
      )}
    </main>
  );
}

function ActorArchive({ actors, onShowActor }) {
  const [actorSearch, setActorSearch] = useState("");
  const [actorSort, setActorSort] = useState("films_desc");

  const visibleActors = useMemo(() => {
    const query = actorSearch.trim().toLocaleLowerCase("de");
    const list = query
      ? actors.filter((actor) =>
          [actor.name, actor.origin]
            .filter(Boolean)
            .join(" ")
            .toLocaleLowerCase("de")
            .includes(query)
        )
      : [...actors];

    list.sort((a, b) => {
      if (actorSort === "name_asc") {
        return String(a.name || "").localeCompare(String(b.name || ""), "de", {
          sensitivity: "base",
        });
      }

      if (actorSort === "name_desc") {
        return String(b.name || "").localeCompare(String(a.name || ""), "de", {
          sensitivity: "base",
        });
      }

      if (actorSort === "views_desc") {
        return (
          Number(b.totalViews || 0) - Number(a.totalViews || 0) ||
          Number(b.movieCount || 0) - Number(a.movieCount || 0) ||
          String(a.name || "").localeCompare(String(b.name || ""), "de", {
            sensitivity: "base",
          })
        );
      }

      if (actorSort === "rating_desc") {
        const ratingA = a.averageRating == null ? -1 : Number(a.averageRating);
        const ratingB = b.averageRating == null ? -1 : Number(b.averageRating);
        return (
          ratingB - ratingA ||
          Number(b.ratedMovies || 0) - Number(a.ratedMovies || 0) ||
          Number(b.totalViews || 0) - Number(a.totalViews || 0) ||
          String(a.name || "").localeCompare(String(b.name || ""), "de", {
            sensitivity: "base",
          })
        );
      }

      return (
        Number(b.movieCount || 0) - Number(a.movieCount || 0) ||
        String(a.name || "").localeCompare(String(b.name || ""), "de", {
          sensitivity: "base",
        })
      );
    });

    return list;
  }, [actors, actorSearch, actorSort]);

  const movieTotal = actors.reduce(
    (sum, actor) => sum + Number(actor.movieCount || 0),
    0
  );

  return (
    <main className={styles.actorArchivePage}>
      <section className={styles.actorArchiveIntro}>
        <div className={styles.actorArchiveLabel}>Complete talent directory / 1337</div>
        <h1>
          Talent
          <em>Index</em>
        </h1>
        <p>
          Alle Hauptdarsteller der Collection – vollständig, durchsuchbar und
          nach Name, Filmanzahl, Aufrufen oder Bewertung sortierbar.
        </p>
        <div className={styles.actorArchiveStats}>
          <div><strong>{String(actors.length).padStart(2, "0")}</strong><span>Darsteller</span></div>
          <div><strong>{String(movieTotal).padStart(3, "0")}</strong><span>Filmzuordnungen</span></div>
        </div>
        <div className={styles.actorArchiveWord} aria-hidden="true">FACES</div>
      </section>

      <div className={styles.actorArchiveToolbar}>
        <label className={styles.actorArchiveSearch}>
          <Icon name="search" />
          <input
            value={actorSearch}
            onChange={(event) => setActorSearch(event.target.value)}
            placeholder="Darsteller oder Herkunft suchen"
            aria-label="Darsteller suchen"
          />
        </label>
        <div className={styles.actorArchiveResult}>
          <span>Directory</span>
          <strong>{visibleActors.length} von {actors.length}</strong>
        </div>
        <select
          value={actorSort}
          onChange={(event) => setActorSort(event.target.value)}
          aria-label="Darsteller sortieren"
        >
          <option value="films_desc">Meiste Filme</option>
          <option value="views_desc">Meiste Aufrufe</option>
          <option value="rating_desc">Beste Ø-Bewertung</option>
          <option value="name_asc">Name A–Z</option>
          <option value="name_desc">Name Z–A</option>
        </select>
      </div>

      {visibleActors.length ? (
        <div className={styles.actorArchiveGrid}>
          {visibleActors.map((actor, index) => (
            <div className={styles.actorArchiveItem} key={actor.id}>
              <div className={styles.actorArchivePosition}>
                {String(index + 1).padStart(2, "0")}
              </div>
              <ActorCard actor={actor} onOpen={onShowActor} />
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.actorArchiveEmpty}>
          <strong>Keine Darsteller gefunden.</strong>
          <span>Versuche einen anderen Namen oder lösche die Suche.</span>
          <button type="button" onClick={() => setActorSearch("")}>Suche löschen</button>
        </div>
      )}
    </main>
  );
}

function StatsGroup({ index, title, items }) {
  return (
    <section className={styles.statsCard}>
      <header className={styles.statsCardHeader}>
        <span>{index}</span>
        <h3>{title}</h3>
      </header>
      <ActorStatChart items={items} title={title} />
    </section>
  );
}

function ActorStatsModal({ actor, movies, stats, onClose }) {
  return (
    <div
      className={styles.statsLayer}
      role="dialog"
      aria-modal="true"
      aria-labelledby="actor-stats-title"
    >
      <button
        type="button"
        className={styles.statsBackdrop}
        onClick={onClose}
        aria-label="Statistiken schließen"
      />

      <div className={styles.statsPanel}>
        <header className={styles.statsHeader}>
          <div className={styles.statsHeaderIndex}>1337 / DATA</div>
          <div>
            <span>Collection intelligence</span>
            <h2 id="actor-stats-title">{actor.name}</h2>
            <p>
              {movies.length} Filme · {stats.yearRange} · {formatNumber(stats.totalViews)} Aufrufe
            </p>
          </div>
          <button
            type="button"
            className={styles.statsClose}
            onClick={onClose}
            aria-label="Statistiken schließen"
            autoFocus
          >
            <Icon name="close" />
          </button>
        </header>

        <div className={styles.statsGrid}>
          <StatsGroup index="01" title="Haarfarbe" items={stats.hairColors} percentage />
          <StatsGroup index="02" title="Qualität" items={stats.qualities} percentage />
          <StatsGroup index="03" title="Studios" items={stats.studios} />
          <StatsGroup index="04" title="Nebendarsteller" items={stats.supportingActors} />
          <StatsGroup index="05" title="Tags" items={stats.tags} />
          <StatsGroup index="06" title="Finish" items={stats.finishes} />
        </div>
      </div>
    </div>
  );
}

function ProfilePortrait({ actor }) {
  const [loaded, setLoaded] = useState(false);

  function movePortrait({ currentTarget, clientX, clientY }) {
    if (!loaded || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    const offset = (fraction) => Math.max(-1, Math.min(1, fraction * 2 - 1));
    currentTarget.style.setProperty("--portrait-x", `${offset((clientX - left) / width) * 10}px`);
    currentTarget.style.setProperty("--portrait-y", `${offset((clientY - top) / height) * 6}px`);
  }

  function resetPortrait({ currentTarget }) {
    currentTarget.style.removeProperty("--portrait-x");
    currentTarget.style.removeProperty("--portrait-y");
  }

  return (
    <div
      className={styles.profileImage}
      data-loaded={loaded}
      onPointerMove={movePortrait}
      onPointerLeave={resetPortrait}
      onPointerCancel={resetPortrait}
      onPointerUp={(event) => { if (event.pointerType === "touch") resetPortrait(event); }}
    >
      <ActorPortrait actor={actor} priority sizes="(max-width: 900px) 100vw, 58vw" onLoad={() => setLoaded(true)} />
      <div className={styles.profileImageShade} />
    </div>
  );
}

function ActorProfile({ actor, movies, movieSort, setMovieSort, onBack, onOpenMovie }) {
  const age = getAge(actor.birthDate);
  const [statsOpen, setStatsOpen] = useState(false);
  const stats = useMemo(() => buildActorStats(movies), [movies]);

  useEffect(() => {
    if (!statsOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setStatsOpen(false);
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [statsOpen]);

  return (
    <main className={styles.profilePage}>
      <section className={styles.profileHero} key={actor.id}>
        <ProfilePortrait actor={actor} />
        <button type="button" className={styles.backButton} onClick={onBack}><Icon name="back" /> Collection</button>
        <div className={styles.profileCounter}>{String(movies.length).padStart(2, "0")} FILMS</div>
        <div className={styles.profileCopy}>
          <span>Featured talent / 1337</span>
          <h1>{actor.name}</h1>
          <div className={styles.profileFacts}>
            <div><small>Herkunft</small><strong>{actor.origin || "–"}</strong></div>
            <div><small>Geboren</small><strong>{formatDate(actor.birthDate)}{age ? ` · ${age}` : ""}</strong></div>
            <div><small>Collection</small><strong>{movies.length} Filme</strong></div>
          </div>
          <div className={styles.profileMetrics}>
            <div>
              <Icon name="star" />
              <span>
                <small>Ø Bewertung</small>
                <strong>
                  {stats.averageRating != null ? formatRating(stats.averageRating) : "–"}
                  <em>/10</em>
                </strong>
              </span>
              <i>
                {stats.ratedMovies
                  ? `${stats.ratedMovies} bewertet`
                  : "Noch keine Bewertung"}
              </i>
            </div>
            <div>
              <Icon name="play" />
              <span>
                <small>Gesamtaufrufe</small>
                <strong>{formatNumber(stats.totalViews)}</strong>
              </span>
              <i>{movies.length} Filme</i>
            </div>
          </div>
          <div className={styles.profileLinks}>
            <button
              type="button"
              className={styles.profileStatsButton}
              onClick={() => setStatsOpen(true)}
            >
              <Icon name="spark" /> Alle Statistiken
            </button>
            {actor.iafdUrl ? <a href={actor.iafdUrl} target="_blank" rel="noreferrer">IAFD <Icon name="arrow" /></a> : null}
            {actor.planetsuzyUrl ? <a href={actor.planetsuzyUrl} target="_blank" rel="noreferrer">PlanetSuzy <Icon name="arrow" /></a> : null}
          </div>
        </div>
      </section>

      <section className={styles.profileCollection}>
        <div className={styles.profileCollectionHead}>
          <div><span>Selected works</span><h2>Filmographie</h2></div>
          <select value={movieSort} onChange={(event) => setMovieSort(event.target.value)}>
            <option value="added_desc">Zuletzt hinzugefügt</option>
            <option value="year_desc">Erscheinungsdatum</option>
            <option value="quality_desc">Qualität</option>
            <option value="views_desc">Meiste Aufrufe</option>
            <option value="rating_desc">Beste Bewertung</option>
          </select>
        </div>
        <div className={styles.profileMovieGrid}>
          {movies.map((movie, index) => <MovieCard key={movie.id} movie={movie} onOpen={onOpenMovie} index={index} />)}
        </div>
      </section>

      {statsOpen ? (
        <ActorStatsModal
          actor={actor}
          movies={movies}
          stats={stats}
          onClose={() => setStatsOpen(false)}
        />
      ) : null}
    </main>
  );
}

function MovieDetail({
  movie,
  movies,
  onBack,
  onShowActor,
  onOpenMovie,
  onRateMovie,
  onRecordView,
  onToggleFavorite,
}) {
  const mainCast = Array.isArray(movie.mainCast) ? movie.mainCast : [];
  const supportCast = Array.isArray(movie.supportCast) ? movie.supportCast : [];
  const castCount = mainCast.length + supportCast.length;
  const similarMovies = useMemo(
    () => buildSimilarMovies(movie, movies, 6),
    [movie, movies]
  );
  const [draftRating, setDraftRating] = useState(Number(movie.rating) || 0);
  const [hoverRating, setHoverRating] = useState(0);
  const [ratingSaving, setRatingSaving] = useState(false);
  const [metricError, setMetricError] = useState("");
  const [videoLink, setVideoLink] = useState({ movieId: null, url: "", loading: true, error: "" });
  const [videoLinkRetry, setVideoLinkRetry] = useState(0);
  const viewRecordedRef = useRef(false);

  useEffect(() => {
    if (!movie.fileUrl) {
      setVideoLink({ movieId: movie.id, url: "", loading: false, error: "" });
      return;
    }

    const controller = new AbortController();
    setVideoLink({ movieId: movie.id, url: "", loading: true, error: "" });

    const loadSignedLink = async () => {
      try {
        const response = await fetch(`/api/video-link/${encodeURIComponent(movie.id)}`, {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || typeof payload.url !== "string" || !payload.url) {
          throw new Error(payload.error || "Videolink konnte nicht geladen werden.");
        }
        if (!controller.signal.aborted) setVideoLink({ movieId: movie.id, url: payload.url, loading: false, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) {
          setVideoLink({ movieId: movie.id, url: "", loading: false, error: error.message || "Videolink konnte nicht geladen werden." });
        }
      }
    };

    void loadSignedLink();
    return () => controller.abort();
  }, [movie.id, movie.fileUrl, videoLinkRetry]);

  useEffect(() => {
    setDraftRating(Number(movie.rating) || 0);
  }, [movie.rating]);

  useEffect(() => {
    viewRecordedRef.current = false;
    setHoverRating(0);
    setMetricError("");
  }, [movie.id]);

  const saveRating = async (rating) => {
    if (ratingSaving || rating === draftRating) return;

    const previousRating = draftRating;
    setDraftRating(rating);
    setRatingSaving(true);
    setMetricError("");

    try {
      await onRateMovie(movie.id, rating);
    } catch (error) {
      setDraftRating(previousRating);
      setMetricError(error?.message || "Bewertung konnte nicht gespeichert werden.");
    } finally {
      setRatingSaving(false);
    }
  };

  const recordView = () => {
    if (viewRecordedRef.current || !movie.fileUrl) return;
    viewRecordedRef.current = true;
    setMetricError("");

    void onRecordView(movie.id).catch((error) => {
      setMetricError(error?.message || "Aufruf konnte nicht gespeichert werden.");
    });
  };

  const visibleRating = hoverRating || draftRating;

  return (
    <main className={styles.detailPage}>
      <section className={styles.theater}>
        <button type="button" className={styles.theaterBack} onClick={onBack}><Icon name="back" /> Zurück</button>
        {movie.fileUrl && videoLink.movieId === movie.id && videoLink.url ? (
          <ModernVideoPlayer
            key={movie.id}
            src={videoLink.url}
            poster={movie.thumbnailUrl}
            title={movie.title}
            quality={movie.resolution}
            onPlay={recordView}
          />
        ) : (
          <div className={styles.videoFrame}>
            {movie.fileUrl && (videoLink.movieId !== movie.id || videoLink.loading) ? (
              <div className={styles.videoLoadingPoster}>
                {movie.thumbnailUrl ? <MediaImage src={movie.thumbnailUrl} alt="" /> : null}
              </div>
            ) : (
              <div className={styles.noVideo}>
                <Icon name="play" />
                <span>{!movie.fileUrl ? "Keine Videodatei hinterlegt" : videoLink.error}</span>
                {movie.fileUrl && videoLink.error ? (
                  <button type="button" onClick={() => setVideoLinkRetry((value) => value + 1)}>
                    Erneut versuchen
                  </button>
                ) : null}
              </div>
            )}
          </div>
        )}
        <div className={styles.theaterLabel}>PRIVATE SCREENING / 1337</div>
      </section>

      <section className={`${styles.detailDashboard}${castCount ? "" : ` ${styles.detailDashboardSolo}`}`}>
        <div className={styles.detailInfo}>
          <div className={styles.detailTitleBlock}>
            <span>
              {[movie.studio || "Project1337", movie.year || "–", movie.resolution || "–"].join(" · ")}
            </span>
            <h1>{movie.title || "Unbenannt"}</h1>
          </div>
          {movie.tags?.length ? (
            <div className={styles.detailTags} aria-label="Film-Tags">
              {movie.tags.map((tag) => {
                const isCategorized = movie.categorizedTags?.includes(tag);
                return (
                  <span
                    className={isCategorized ? styles.detailTagMain : styles.detailTag}
                    key={tag}
                  >
                    {tag}
                  </span>
                );
              })}
            </div>
          ) : null}
          <aside className={styles.compactRating}>
            <div className={styles.ratingHeader}>
              <span>Personal score</span>
              <div className={styles.ratingValueRow}>
                <strong>{visibleRating ? `${visibleRating}/10` : "–/10"}</strong>
                <FavoriteToggle
                  movie={movie}
                  onToggleFavorite={onToggleFavorite}
                  className={styles.detailFavoriteButton}
                />
              </div>
              <small>{draftRating ? "Deine Bewertung" : "Noch nicht bewertet"}</small>
            </div>
            <div
              className={styles.ratingStars}
              onMouseLeave={() => setHoverRating(0)}
              aria-label="Film von 1 bis 10 bewerten"
            >
              {Array.from({ length: 10 }, (_, index) => index + 1).map((rating) => (
                <button
                  type="button"
                  key={rating}
                  className={rating <= visibleRating ? styles.ratingStarActive : ""}
                  onMouseEnter={() => setHoverRating(rating)}
                  onFocus={() => setHoverRating(rating)}
                  onBlur={() => setHoverRating(0)}
                  onClick={() => saveRating(rating)}
                  aria-label={`${rating} von 10 Sternen`}
                  aria-pressed={draftRating === rating}
                  disabled={ratingSaving}
                >
                  <Icon name="star" />
                </button>
              ))}
            </div>
            <div className={styles.ratingMeta}>
              <span>{ratingSaving ? "Speichert…" : "Stern auswählen"}</span>
              <span><Icon name="play" /> {formatNumber(movie.viewCount)} Aufrufe</span>
            </div>
            {metricError ? <div className={styles.metricError}>{metricError}</div> : null}
          </aside>
        </div>

        {mainCast.length || supportCast.length ? (
          <div className={styles.detailCast}>
            <div className={styles.detailCastHeader}>
              <div><span>On screen</span><h2>Cast</h2></div>
              <small>{castCount} Personen</small>
            </div>
            <div className={styles.castRail}>
              {mainCast.map((person) => (
                <button type="button" key={`main-${person.id}`} onClick={() => onShowActor(person.id, person.name, person.slug)}>
                  <span><ActorPortrait actor={person} variant="cast" sizes="200px" /></span>
                  <strong>{person.name}</strong><small>Main</small>
                </button>
              ))}
              {supportCast.map((person) => (
                <div key={`support-${person.id}`}>
                  <span><ActorPortrait actor={person} variant="cast" sizes="200px" /></span>
                  <strong>{person.name}</strong><small>Supporting</small>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {similarMovies.length ? (
        <section className={styles.similarSection} aria-labelledby="similar-movies-title">
          <header className={styles.similarHeader}>
            <div>
              <span>Curated connections</span>
              <h2 id="similar-movies-title">Ähnliche Filme</h2>
              <p>Gewichtet nach Cast, Tags, Studio, Qualität und Epoche.</p>
            </div>
            <strong>{String(similarMovies.length).padStart(2, "0")} Empfehlungen</strong>
          </header>
          <div className={styles.similarRail}>
            {similarMovies.map((recommendation, index) => (
              <SimilarMovieCard
                key={recommendation.movie.id}
                recommendation={recommendation}
                onOpen={onOpenMovie}
                index={index}
              />
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}

export default function BetaExperience({
  movies,
  actors,
  selectedActor,
  selectedMovie,
  selectedMovieId,
  movieList,
  viewMode,
  moviesTitle,
  moviesSubtitle,
  movieSort,
  setMovieSort,
  search,
  loggedIn,
  loading,
  error,
  loginError,
  loginUser,
  loginPassword,
  loginLoading,
  setLoginUser,
  setLoginPassword,
  onLogin,
  onLogout,
  onDiscover,
  onShowActors,
  onShowMovies,
  onShowFavorites,
  onShowActor,
  onOpenMovie,
  onCloseMovie,
  onRateMovie,
  onRecordMovieView,
  onToggleFavorite,
  onSearch,
  onDashboard,
  filtersOpen,
  setFiltersOpen,
  hasAnyFilter,
  onApplyFilters,
  onResetFilters,
  allTags,
  allStudios,
  allResolutions,
  mainActorOptions,
  supportingActorOptions,
  selectedTags,
  selectedStudio,
  selectedResolution,
  yearFrom,
  yearTo,
  selectedMainActors,
  selectedSupportingActors,
  setSelectedStudio,
  setSelectedResolution,
  setYearFrom,
  setYearTo,
  onToggleTag,
  onToggleMainActor,
  onToggleSupportingActor,
}) {
  const [actorBackTarget, setActorBackTarget] = useState("discover");
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [homepageSections, setHomepageSections] = useState(() =>
    normalizeHomepageSections(DEFAULT_HOMEPAGE_SECTIONS)
  );
  const actorsWithMetrics = useMemo(
    () => addActorMetrics(actors, movies),
    [actors, movies]
  );
  const favoriteCount = useMemo(
    () => movies.filter((movie) => movie.favorite).length,
    [movies]
  );

  useEffect(() => {
    if (!loggedIn) return undefined;
    let cancelled = false;

    const loadHomepageSections = async () => {
      try {
        const response = await fetch("/api/homepage-settings", {
          cache: "no-store",
        });
        if (!response.ok) return;
        const payload = await response.json();
        if (!cancelled) {
          setHomepageSections(normalizeHomepageSections(payload?.sections));
        }
      } catch {
        // Die sichere Standardkomposition bleibt aktiv, falls die Konfiguration nicht erreichbar ist.
      }
    };

    loadHomepageSections();
    return () => {
      cancelled = true;
    };
  }, [loggedIn]);

  const openActorFromDiscover = (id, name, slug) => {
    setActorBackTarget("discover");
    onShowActor(id, name, slug);
  };

  const openActorFromArchive = (id, name, slug) => {
    setActorBackTarget("archive");
    onShowActor(id, name, slug);
  };

  if (!loggedIn) {
    return (
      <div className={`${styles.experience} ${styles.landingTheme}`}>
        <LoginGate
          loginUser={loginUser}
          loginPassword={loginPassword}
          loginLoading={loginLoading}
          loginError={loginError}
          setLoginUser={setLoginUser}
          setLoginPassword={setLoginPassword}
          onLogin={onLogin}
        />
      </div>
    );
  }

  return (
    <div className={`${styles.experience} ${!selectedActor && !selectedMovieId && viewMode === "actors" ? styles.landingTheme : ""}`}>
      <AppHeader
        viewMode={viewMode}
        selectedActor={selectedActor}
        selectedMovieId={selectedMovieId}
        search={search}
        loginUser={loginUser}
        onSearch={onSearch}
        onDiscover={onDiscover}
        onShowActors={() => {
          setActorBackTarget("archive");
          onShowActors();
        }}
        onShowMovies={onShowMovies}
        onDashboard={onDashboard}
        onLogout={onLogout}
        onOpenRoulette={() => setRouletteOpen(true)}
        onShowFavorites={onShowFavorites}
        onOpenFilters={() => setFiltersOpen(true)}
        favoriteCount={favoriteCount}
      />

      {error ? <div className={styles.globalError}>{error}</div> : null}

      {loading ? (
        <LoadingScreen />
      ) : selectedMovieId ? (
        selectedMovie ? (
          <MovieDetail
            movie={selectedMovie}
            movies={movies}
            onBack={onCloseMovie}
            onShowActor={openActorFromDiscover}
            onOpenMovie={onOpenMovie}
            onRateMovie={onRateMovie}
            onRecordView={onRecordMovieView}
            onToggleFavorite={onToggleFavorite}
          />
        ) : <div className={styles.emptyState}><strong>Film nicht gefunden.</strong><button type="button" onClick={onCloseMovie}>Zurück</button></div>
      ) : selectedActor ? (
        <ActorProfile actor={selectedActor} movies={movieList} movieSort={movieSort} setMovieSort={setMovieSort} onBack={actorBackTarget === "archive" ? onShowActors : onDiscover} onOpenMovie={onOpenMovie} />
      ) : viewMode === "actors_all" ? (
        <ActorArchive actors={actorsWithMetrics} onShowActor={openActorFromArchive} />
      ) : viewMode === "movies" || viewMode === "favorites" ? (
        <MovieArchive movies={movieList} title={moviesTitle} subtitle={viewMode === "favorites" ? `${movieList.length} Lieblingsfilme` : moviesSubtitle} movieSort={movieSort} setMovieSort={setMovieSort} onOpenMovie={onOpenMovie} onOpenFilters={() => setFiltersOpen(true)} hasAnyFilter={hasAnyFilter} favoritesMode={viewMode === "favorites"} />
      ) : (
        <Discovery
          movies={movies}
          actors={actorsWithMetrics}
          homepageSections={homepageSections}
          onOpenMovie={onOpenMovie}
          onShowMovies={onShowMovies}
          onShowActors={onShowActors}
          onShowActor={openActorFromDiscover}
        />
      )}

      <FilmRoulette
        open={rouletteOpen}
        movies={movies}
        onClose={() => setRouletteOpen(false)}
        onOpenMovie={onOpenMovie}
      />

      <FilterDrawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        hasAnyFilter={hasAnyFilter}
        onApply={onApplyFilters}
        onReset={onResetFilters}
        allTags={allTags}
        allStudios={allStudios}
        allResolutions={allResolutions}
        mainActorOptions={mainActorOptions}
        supportingActorOptions={supportingActorOptions}
        selectedTags={selectedTags}
        selectedStudio={selectedStudio}
        selectedResolution={selectedResolution}
        yearFrom={yearFrom}
        yearTo={yearTo}
        selectedMainActors={selectedMainActors}
        selectedSupportingActors={selectedSupportingActors}
        setSelectedStudio={setSelectedStudio}
        setSelectedResolution={setSelectedResolution}
        setYearFrom={setYearFrom}
        setYearTo={setYearTo}
        onToggleTag={onToggleTag}
        onToggleMainActor={onToggleMainActor}
        onToggleSupportingActor={onToggleSupportingActor}
      />
    </div>
  );
}
