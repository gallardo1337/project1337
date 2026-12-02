"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  createNudeNetInput,
  decodeNudeNetOutput,
  getNudeNetLetterbox,
  NUDENET_INPUT_SIZE,
  NUDENET_MODES,
  scoreNudeNetFrame,
} from "../../../lib/thumbnailNudeNet.mjs";
import {
  appendThumbnailCandidate,
  clearUnlockedThumbnailCandidates,
} from "../../../lib/thumbnailCandidates.mjs";
import {
  ANALYSIS_END_RATIO,
  createThumbnailAnalysisPoints,
  DEFAULT_ANALYSIS_START_RATIO,
} from "../../../lib/thumbnailAnalysisPoints.mjs";

import { mediaUrl } from "../../../lib/mediaUrl.mjs";

const UPLOAD_URL = mediaUrl(process.env.NEXT_PUBLIC_MOVIE_UPLOAD_URL);
const OUTPUT_WIDTH = 1920;
const OUTPUT_HEIGHT = 1080;
const JPEG_QUALITY = 0.94;
const SHARPEN_AMOUNT = 0.12;
const ANALYSIS_WIDTH = 192;
const ANALYSIS_HEIGHT = 108;
const SUGGESTION_COUNT = 6;
const EMPTY_MOVIES = [];
const COMFY_ENDPOINT_STORAGE_KEY = "project1337-comfyui-endpoint";
const DEFAULT_COMFY_ENDPOINT = "http://127.0.0.1:8188";
// Szenen mit beiden Gesichtern sind selten, daher deutlich dichter abtasten
// (6 Abschnitte × 20 = 120 Szenen).
const AI_SAMPLES_PER_BAND = { fullbody: 5, both: 20 };
const AI_MODE_STORAGE_KEY = "project1337-thumbnail-ai-mode";
const AI_MODES = [
  {
    value: NUDENET_MODES.FULLBODY,
    label: "Ganzkörper",
    hint: "Frauengesicht + ganzer Körper",
  },
  {
    value: NUDENET_MODES.BOTH,
    label: "Beide Gesichter",
    hint: "beide Darsteller erkennbar",
  },
];
const AI_ENHANCED_STORAGE_KEY = "project1337-ai-enhanced-thumbnails-v1";
const CHAPTER_POINTS = [0.12, 0.26, 0.4, 0.54, 0.68, 0.82];
const ONNX_RUNTIME_VERSION = "1.31.1";
const ONNX_RUNTIME_ROOT = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ONNX_RUNTIME_VERSION}/dist/`;
const NUDENET_MODEL_URL =
  process.env.NEXT_PUBLIC_NUDENET_MODEL_URL ||
  "https://huggingface.co/deepghs/nudenet_onnx/resolve/main/320n.onnx";

function formatTimeInput(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function waitForFramePaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function createDifferenceHash(luminance, width, height) {
  const hash = [];

  for (let row = 0; row < 8; row += 1) {
    const y = Math.min(height - 1, Math.floor(((row + 0.5) * height) / 8));

    for (let column = 0; column < 8; column += 1) {
      const leftX = Math.min(
        width - 1,
        Math.floor(((column + 0.5) * width) / 9)
      );
      const rightX = Math.min(
        width - 1,
        Math.floor(((column + 1.5) * width) / 9)
      );
      hash.push(
        luminance[y * width + leftX] > luminance[y * width + rightX]
      );
    }
  }

  return hash;
}

function hashDistance(left, right) {
  if (!left?.length || left.length !== right?.length) return 1;

  let differences = 0;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) differences += 1;
  }
  return differences / left.length;
}

function analyzeVideoFrame(video, canvas) {
  const ctx = canvas.getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  });
  if (!ctx) throw new Error("Die Bildanalyse konnte nicht gestartet werden.");

  ctx.fillStyle = "#050506";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawFrame(ctx, video, canvas.width, canvas.height);

  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const pixelCount = canvas.width * canvas.height;
  const luminance = new Float32Array(pixelCount);
  let luminanceTotal = 0;
  let luminanceSquareTotal = 0;
  let colorTotal = 0;
  let darkPixels = 0;
  let brightPixels = 0;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const dataIndex = pixelIndex * 4;
    const red = pixels[dataIndex];
    const green = pixels[dataIndex + 1];
    const blue = pixels[dataIndex + 2];
    const value = red * 0.2126 + green * 0.7152 + blue * 0.0722;

    luminance[pixelIndex] = value;
    luminanceTotal += value;
    luminanceSquareTotal += value * value;
    colorTotal += Math.max(red, green, blue) - Math.min(red, green, blue);
    if (value < 22) darkPixels += 1;
    if (value > 242) brightPixels += 1;
  }

  const mean = luminanceTotal / pixelCount;
  const variance = Math.max(
    0,
    luminanceSquareTotal / pixelCount - mean * mean
  );
  const contrast = Math.sqrt(variance);
  let detailSquareTotal = 0;
  let centerDetailSquareTotal = 0;
  let detailCount = 0;
  let centerDetailCount = 0;

  for (let y = 1; y < canvas.height - 1; y += 1) {
    for (let x = 1; x < canvas.width - 1; x += 1) {
      const index = y * canvas.width + x;
      const laplacian =
        luminance[index] * 4 -
        luminance[index - 1] -
        luminance[index + 1] -
        luminance[index - canvas.width] -
        luminance[index + canvas.width];
      const detailSquare = laplacian * laplacian;

      detailSquareTotal += detailSquare;
      detailCount += 1;

      if (
        x > canvas.width * 0.2 &&
        x < canvas.width * 0.8 &&
        y > canvas.height * 0.18 &&
        y < canvas.height * 0.82
      ) {
        centerDetailSquareTotal += detailSquare;
        centerDetailCount += 1;
      }
    }
  }

  const detail = Math.sqrt(detailSquareTotal / Math.max(1, detailCount));
  const centerDetail = Math.sqrt(
    centerDetailSquareTotal / Math.max(1, centerDetailCount)
  );
  const darkRatio = darkPixels / pixelCount;
  const brightRatio = brightPixels / pixelCount;
  const exposureScore = Math.max(0, 1 - Math.abs(mean - 126) / 112);
  const contrastScore = Math.min(1, contrast / 68);
  const detailScore = Math.min(1, detail / 62);
  const colorScore = Math.min(1, colorTotal / pixelCount / 82);
  const centerScore = Math.min(1, centerDetail / Math.max(1, detail) / 1.25);
  let score =
    detailScore * 0.4 +
    contrastScore * 0.24 +
    exposureScore * 0.2 +
    colorScore * 0.08 +
    centerScore * 0.08;

  if (darkRatio > 0.45) score -= (darkRatio - 0.45) * 1.45;
  if (brightRatio > 0.34) score -= (brightRatio - 0.34) * 0.9;
  if (mean < 25 || mean > 232) score -= 0.5;
  if (contrast < 14) score -= 0.28;

  return {
    score,
    hash: createDifferenceHash(luminance, canvas.width, canvas.height),
  };
}

function chooseBestFrames(analyses, { preferredFlags = [], requiredFlag = null } = {}) {
  const sorted = [...analyses].sort((left, right) => right.score - left.score);
  // Mit requiredFlag kommen ausschließlich passende Frames in Frage – lieber
  // weniger als sechs Vorschläge als unpassende.
  const ranked = requiredFlag
    ? sorted.filter((analysis) => analysis.ai?.[requiredFlag] === true)
    : sorted;
  // Erst Frames, die das Ziel des KI-Modus erfüllen (Ganzkörper bzw. beide
  // Darsteller), dann mit vollständigem Frauengesicht, danach wird mit den
  // übrigen bestbewerteten Frames aufgefüllt, damit immer sechs Vorschläge
  // entstehen.
  const pools = preferredFlags.length
    ? [
        ...preferredFlags.map((flag) =>
          ranked.filter((analysis) => analysis.ai?.[flag] === true)
        ),
        ranked.filter((analysis) => analysis.ai?.hasFullyVisibleFace === true),
        ranked,
      ]
    : [ranked];
  const selected = [];
  const passes = [
    { minimumDistance: 0.07, minimumHashDistance: 0.14 },
    { minimumDistance: 0.05, minimumHashDistance: 0.1 },
    { minimumDistance: 0.035, minimumHashDistance: 0.06 },
    { minimumDistance: 0, minimumHashDistance: 0 },
  ];

  for (const pool of pools) {
    for (const pass of passes) {
      for (const analysis of pool) {
        if (selected.includes(analysis)) continue;

        const isDifferentEnough = selected.every(
          (current) =>
            Math.abs(current.point - analysis.point) >= pass.minimumDistance &&
            hashDistance(current.hash, analysis.hash) >= pass.minimumHashDistance
        );

        if (isDifferentEnough) selected.push(analysis);
        if (selected.length === SUGGESTION_COUNT) {
          return selected.sort((left, right) => left.point - right.point);
        }
      }
    }
  }

  return selected.sort((left, right) => left.point - right.point);
}

function formatTime(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(
      remainder
    ).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function safeFilename(value) {
  return String(value || "film")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "film";
}

function waitForSeek(video, target) {
  const safeTarget = Math.max(
    0,
    Math.min(target, Math.max(0, (video.duration || 0) - 0.05))
  );

  if (Math.abs(video.currentTime - safeTarget) < 0.04) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Die Videoposition konnte nicht geladen werden."));
    }, 12000);

    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("error", handleError);
    };

    const handleSeeked = () => {
      cleanup();
      resolve();
    };

    const handleError = () => {
      cleanup();
      reject(new Error("Das Video konnte nicht gelesen werden."));
    };

    video.addEventListener("seeked", handleSeeked, { once: true });
    video.addEventListener("error", handleError, { once: true });
    video.currentTime = safeTarget;
  });
}

function drawFrame(ctx, video, width, height) {
  ctx.drawImage(video, 0, 0, width, height);
}

function drawNudeNetFrame(canvas, video) {
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error("Die KI-Bildanalyse konnte nicht gestartet werden.");

  // Wie im Original-NudeNet: Bild oben links, Rest schwarz auffüllen.
  const { contentWidth, contentHeight } = getNudeNetLetterbox(
    video.videoWidth || 16,
    video.videoHeight || 9,
    canvas.width
  );
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(video, 0, 0, contentWidth, contentHeight);

  return {
    pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    contentWidth,
    contentHeight,
  };
}

function applyLightSharpen(ctx, width, height, amount = SHARPEN_AMOUNT) {
  const imageData = ctx.getImageData(0, 0, width, height);
  const output = imageData.data;
  const source = new Uint8ClampedArray(output);
  const rowStride = width * 4;
  const centerWeight = 1 + amount * 4;

  for (let y = 1; y < height - 1; y += 1) {
    let index = (y * width + 1) * 4;
    const rowEnd = (y * width + width - 1) * 4;

    for (; index < rowEnd; index += 4) {
      for (let channel = 0; channel < 3; channel += 1) {
        output[index + channel] =
          source[index + channel] * centerWeight -
          amount *
            (source[index + channel - 4] +
              source[index + channel + 4] +
              source[index + channel - rowStride] +
              source[index + channel + rowStride]);
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

function frameToBlob(video) {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error("Das Video hat noch kein lesbares Bild geliefert.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_WIDTH;
  canvas.height = OUTPUT_HEIGHT;

  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Der Browser konnte kein Bild erzeugen.");

  ctx.fillStyle = "#050506";
  ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

  drawFrame(ctx, video, OUTPUT_WIDTH, OUTPUT_HEIGHT);

  applyLightSharpen(ctx, OUTPUT_WIDTH, OUTPUT_HEIGHT);

  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("Der erfasste Frame ist leer."));
            return;
          }
          resolve(blob);
        },
        "image/jpeg",
        JPEG_QUALITY
      );
    } catch (error) {
      reject(error);
    }
  });
}

async function fitImageToThumbnail(blob) {
  const image = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_WIDTH;
  canvas.height = OUTPUT_HEIGHT;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    image.close?.();
    throw new Error("Der Browser konnte das KI-Ergebnis nicht verarbeiten.");
  }
  const scale = Math.max(OUTPUT_WIDTH / image.width, OUTPUT_HEIGHT / image.height);
  const cropWidth = OUTPUT_WIDTH / scale;
  const cropHeight = OUTPUT_HEIGHT / scale;
  ctx.drawImage(
    image,
    (image.width - cropWidth) / 2,
    (image.height - cropHeight) / 2,
    cropWidth,
    cropHeight,
    0,
    0,
    OUTPUT_WIDTH,
    OUTPUT_HEIGHT
  );
  image.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("JPEG-Ergebnis ist leer."))),
      "image/jpeg",
      JPEG_QUALITY
    );
  });
}

async function prepareImageForUpscale(blob) {
  const image = await createImageBitmap(blob);
  const maxScale = Math.min(1, OUTPUT_WIDTH / image.width, OUTPUT_HEIGHT / image.height);
  const scaledWidth = image.width * maxScale;
  const scaledHeight = image.height * maxScale;
  const targetWidth = Math.round(Math.min(scaledWidth, scaledHeight * (OUTPUT_WIDTH / OUTPUT_HEIGHT)));
  const targetHeight = Math.round(targetWidth * (OUTPUT_HEIGHT / OUTPUT_WIDTH));
  const sourceWidth = targetWidth / maxScale;
  const sourceHeight = targetHeight / maxScale;
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    image.close?.();
    throw new Error("Der Browser konnte das Bild für den Upscaler nicht vorbereiten.");
  }
  ctx.drawImage(
    image,
    (image.width - sourceWidth) / 2,
    (image.height - sourceHeight) / 2,
    sourceWidth,
    sourceHeight,
    0,
    0,
    targetWidth,
    targetHeight
  );
  image.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("Das vorbereitete Upscale-Bild ist leer."))),
      "image/jpeg",
      JPEG_QUALITY
    );
  });
}

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function loadOnnxRuntime() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("ONNX Runtime läuft nur im Browser."));
  }
  if (window.ort?.InferenceSession) return Promise.resolve(window.ort);
  if (window.__project1337OrtPromise) return window.__project1337OrtPromise;

  window.__project1337OrtPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${ONNX_RUNTIME_ROOT}ort.wasm.min.js`;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () =>
      window.ort?.InferenceSession
        ? resolve(window.ort)
        : reject(new Error("ONNX Runtime wurde nicht initialisiert."));
    script.onerror = () => reject(new Error("ONNX Runtime konnte nicht geladen werden."));
    document.head.appendChild(script);
  }).catch((loadError) => {
    window.__project1337OrtPromise = null;
    throw loadError;
  });

  return window.__project1337OrtPromise;
}

async function createAiModels() {
  const ort = await loadOnnxRuntime();
  ort.env.wasm.wasmPaths = ONNX_RUNTIME_ROOT;
  // Mehrere Threads gehen nur mit Cross-Origin-Isolation.
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated
    ? Math.min(4, navigator.hardwareConcurrency || 1)
    : 1;

  const session = await ort.InferenceSession.create(NUDENET_MODEL_URL, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];

  return {
    async detect(canvas, video) {
      const { pixels, contentWidth, contentHeight } = drawNudeNetFrame(canvas, video);
      const input = new ort.Tensor(
        "float32",
        createNudeNetInput(pixels, NUDENET_INPUT_SIZE),
        [1, 3, NUDENET_INPUT_SIZE, NUDENET_INPUT_SIZE]
      );
      const results = await session.run({ [inputName]: input });
      const output = results[outputName];
      return decodeNudeNetOutput(output.data, output.dims, {
        contentWidth,
        contentHeight,
      });
    },
    close() {
      session.release?.().catch?.(() => {});
    },
  };
}

export default function AdminThumbnailStudio({
  movies = EMPTY_MOVIES,
  studioMap,
  resolutionMap,
  initialMovieId,
  embeddedMovie = null,
  localVideoFile = null,
  onThumbnailReady,
  onThumbnailSaved,
  onEditMovie,
  onUnauthorized,
}) {
  const videoRef = useRef(null);
  const generatedUrlsRef = useRef(new Set());
  const localSourceRef = useRef(null);
  const aiModelsRef = useRef(null);

  const [search, setSearch] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [hideAiEnhanced, setHideAiEnhanced] = useState(true);
  const [aiEnhancedThumbs, setAiEnhancedThumbs] = useState({});
  const [selectedMovieId, setSelectedMovieId] = useState(null);
  const [localSource, setLocalSource] = useState(null);
  const [remoteAccess, setRemoteAccess] = useState("idle");
  const [duration, setDuration] = useState(0);
  const [analysisStartTime, setAnalysisStartTime] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState(null);
  const [comparisonSplit, setComparisonSplit] = useState(50);
  const [previewCandidateId, setPreviewCandidateId] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [generating, setGenerating] = useState({
    active: false,
    kind: null,
    phase: "idle",
    done: 0,
    total: 0,
  });
  const [saving, setSaving] = useState(false);
  const [comfyEndpoint, setComfyEndpoint] = useState(DEFAULT_COMFY_ENDPOINT);
  const [comfyModels, setComfyModels] = useState([]);
  const [comfyModel, setComfyModel] = useState(embeddedMovie ? "4x-UltraSharp.pth" : "");
  const [comfyDeblurModels, setComfyDeblurModels] = useState([]);
  const [comfyDeblurModel, setComfyDeblurModel] = useState(embeddedMovie ? "NAFNet-REDS-width64.pth" : "");
  const [deblurStrength, setDeblurStrength] = useState(70);
  const [comfySupirModels, setComfySupirModels] = useState([]);
  const [comfySupirModel, setComfySupirModel] = useState("");
  const [comfySdxlModels, setComfySdxlModels] = useState([]);
  const [comfySdxlModel, setComfySdxlModel] = useState("");
  const [aiMode, setAiMode] = useState(NUDENET_MODES.FULLBODY);
  const [enhancementMode, setEnhancementMode] = useState(embeddedMovie ? "deblur-upscale" : "upscale");
  const [comfyStatus, setComfyStatus] = useState("idle");
  const [enhancing, setEnhancing] = useState(false);
  const [loadingExistingThumbnail, setLoadingExistingThumbnail] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const requiresSupir = enhancementMode === "supir";
  const requiresDeblur = enhancementMode === "deblur" || enhancementMode === "deblur-upscale";
  const requiresUpscale = enhancementMode === "upscale" || enhancementMode === "deblur-upscale";
  const canEnhance = requiresSupir
    ? Boolean(comfySupirModel && comfySdxlModel)
    : (!requiresDeblur || Boolean(comfyDeblurModel && comfyDeblurModels.includes(comfyDeblurModel))) &&
      (!requiresUpscale || Boolean(comfyModel));

  useEffect(() => {
    setComparisonSplit(50);
  }, [selectedCandidateId]);

  useEffect(() => {
    try {
      const savedEndpoint = window.localStorage.getItem(COMFY_ENDPOINT_STORAGE_KEY);
      if (savedEndpoint) setComfyEndpoint(savedEndpoint);
      const savedAiMode = window.localStorage.getItem(AI_MODE_STORAGE_KEY);
      if (AI_MODES.some((mode) => mode.value === savedAiMode)) setAiMode(savedAiMode);
      const savedEnhancedThumbs = window.localStorage.getItem(AI_ENHANCED_STORAGE_KEY);
      if (savedEnhancedThumbs) {
        const parsed = JSON.parse(savedEnhancedThumbs);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          setAiEnhancedThumbs(parsed);
        }
      }
    } catch {
      // Local storage can be disabled; defaults remain usable.
    }
  }, []);

  const workingMovies = useMemo(
    () => (embeddedMovie ? [embeddedMovie] : movies),
    [embeddedMovie, movies]
  );

  const sortedMovies = useMemo(
    () =>
      [...workingMovies].sort((left, right) =>
        String(left.title || "").localeCompare(String(right.title || ""), "de", {
          sensitivity: "base",
        })
      ),
    [workingMovies]
  );

  const visibleMovies = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("de");

    return sortedMovies.filter((movie) => {
      if (onlyMissing && movie.thumbnail_url) return false;
      if (
        hideAiEnhanced &&
        movie.thumbnail_url &&
        aiEnhancedThumbs[movie.id] === movie.thumbnail_url
      ) return false;
      if (!query) return true;

      const haystack = `${movie.title || ""} ${
        studioMap[movie.studio_id]?.name || ""
      } ${resolutionMap[movie.resolution_id]?.name || ""}`.toLocaleLowerCase(
        "de"
      );
      return haystack.includes(query);
    });
  }, [sortedMovies, search, onlyMissing, hideAiEnhanced, aiEnhancedThumbs, studioMap, resolutionMap]);

  const selectedMovie = useMemo(
    () => workingMovies.find((movie) => movie.id === selectedMovieId) || null,
    [selectedMovieId, workingMovies]
  );

  const selectedCandidate = useMemo(
    () =>
      candidates.find((candidate) => candidate.id === selectedCandidateId) ||
      null,
    [candidates, selectedCandidateId]
  );

  const previewCandidate = useMemo(
    () =>
      candidates.find((candidate) => candidate.id === previewCandidateId) ||
      null,
    [candidates, previewCandidateId]
  );

  const previewCandidateNumber = previewCandidate
    ? candidates.findIndex((candidate) => candidate.id === previewCandidate.id) + 1
    : 0;
  const lockedCandidateCount = useMemo(
    () => candidates.filter((candidate) => candidate.locked).length,
    [candidates]
  );

  const resetCandidates = () => {
    generatedUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    generatedUrlsRef.current.clear();
    setCandidates([]);
    setSelectedCandidateId(null);
    setPreviewCandidateId(null);
  };

  const clearUnlockedCandidates = () => {
    const { candidates: locked, removed } =
      clearUnlockedThumbnailCandidates(candidates);
    removed.forEach((candidate) => {
      if (!candidate.url) return;
      URL.revokeObjectURL(candidate.url);
      generatedUrlsRef.current.delete(candidate.url);
    });
    setCandidates(locked);
    setSelectedCandidateId(null);
    setPreviewCandidateId(null);
  };

  const clearLocalSource = () => {
    if (localSourceRef.current) {
      URL.revokeObjectURL(localSourceRef.current.url);
      localSourceRef.current = null;
    }
    setLocalSource(null);
  };

  useEffect(() => {
    if (
      selectedMovieId &&
      workingMovies.some((movie) => movie.id === selectedMovieId)
    ) {
      return;
    }

    const preferred =
      workingMovies.find((movie) => movie.id === initialMovieId) ||
      workingMovies.find((movie) => !movie.thumbnail_url) ||
      workingMovies[0];
    setSelectedMovieId(preferred?.id || null);
  }, [initialMovieId, selectedMovieId, workingMovies]);

  useEffect(() => {
    clearLocalSource();
    resetCandidates();
    setDuration(0);
    setCurrentTime(0);
    setVideoReady(false);
    setVideoError(null);
    if (embeddedMovie && localVideoFile) {
      const url = URL.createObjectURL(localVideoFile);
      const source = { file: localVideoFile, url };
      localSourceRef.current = source;
      setLocalSource(source);
      setNotice(
        "Die in Schritt 1 gewählte MP4 ist bereit. Nur der erzeugte JPEG-Frame wird hochgeladen – nicht das Video."
      );
    } else {
      setNotice(null);
    }
    setError(null);
  }, [embeddedMovie?.id, localVideoFile, selectedMovieId]);

  useEffect(() => {
    if (!selectedMovie?.file_url || localSource) {
      setRemoteAccess("idle");
      return undefined;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    setRemoteAccess("checking");

    fetch(selectedMovie.file_url, {
      method: "GET",
      headers: { Range: "bytes=0-0" },
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.body) await response.body.cancel().catch(() => {});
        setRemoteAccess(response.ok ? "exportable" : "playback-only");
      })
      .catch(() => setRemoteAccess("playback-only"))
      .finally(() => window.clearTimeout(timeout));

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [selectedMovie?.id, selectedMovie?.file_url, localSource]);

  useEffect(
    () => () => {
      generatedUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      if (localSourceRef.current) {
        URL.revokeObjectURL(localSourceRef.current.url);
      }
      if (aiModelsRef.current) {
        aiModelsRef.current
          .then((models) => models.close())
          .catch(() => {});
        aiModelsRef.current = null;
      }
    },
    []
  );

  useEffect(() => {
    if (!previewCandidateId && !previewImage) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setPreviewCandidateId(null);
        setPreviewImage(null);
        return;
      }

      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (!previewCandidateId) return;

      const currentIndex = candidates.findIndex(
        (candidate) => candidate.id === previewCandidateId
      );
      if (currentIndex < 0 || candidates.length < 2) return;

      const direction = event.key === "ArrowRight" ? 1 : -1;
      const nextIndex =
        (currentIndex + direction + candidates.length) % candidates.length;
      setPreviewCandidateId(candidates[nextIndex].id);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [candidates, previewCandidateId, previewImage]);

  const videoSource = localSource?.url || selectedMovie?.file_url || "";
  const canCapture = Boolean(
    videoReady && (localSource || remoteAccess === "exportable")
  );

  const handleMovieSelect = (movieId) => {
    if (generating.active || saving) return;
    setSelectedMovieId(movieId);
  };

  const handleLocalFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    clearLocalSource();
    resetCandidates();

    const url = URL.createObjectURL(file);
    const source = { file, url };
    localSourceRef.current = source;
    setLocalSource(source);
    setVideoReady(false);
    setVideoError(null);
    setError(null);
    setNotice(
      "Lokale Quelle aktiv. Nur der erzeugte JPEG-Frame wird hochgeladen – nicht das Video."
    );
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    const videoDuration = Number.isFinite(video.duration) ? video.duration : 0;
    setDuration(videoDuration);
    setAnalysisStartTime(
      Math.floor(videoDuration * DEFAULT_ANALYSIS_START_RATIO)
    );
    setCurrentTime(video.currentTime || 0);
    setVideoReady(Boolean(video.videoWidth && video.videoHeight));
    setVideoError(null);
  };

  const captureCurrentFrame = async ({ select = true, metadata = {} } = {}) => {
    const video = videoRef.current;
    if (!video || !canCapture) {
      throw new Error(
        remoteAccess === "playback-only"
          ? "Der Videohost blockiert den Frame-Export. Bitte unten dieselbe MP4-Datei lokal auswählen."
          : "Das Video ist noch nicht bereit."
      );
    }

    try {
      const blob = await frameToBlob(video);
      const url = URL.createObjectURL(blob);
      generatedUrlsRef.current.add(url);
      const candidate = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        blob,
        url,
        time: video.currentTime,
        ...metadata,
      };

      setCandidates((current) => {
        const result = appendThumbnailCandidate(current, candidate);
        result.removed.forEach((removed) => {
          URL.revokeObjectURL(removed.url);
          generatedUrlsRef.current.delete(removed.url);
        });
        return result.candidates;
      });

      if (select) setSelectedCandidateId(candidate.id);
      return candidate;
    } catch (captureError) {
      if (
        captureError?.name === "SecurityError" ||
        /tainted|cross-origin|insecure/i.test(captureError?.message || "")
      ) {
        setRemoteAccess("playback-only");
        throw new Error(
          "Der Videohost erlaubt keinen Frame-Export. Wähle dieselbe MP4-Datei unten lokal aus."
        );
      }
      throw captureError;
    }
  };

  const connectComfy = async () => {
    const baseUrl = comfyEndpoint.trim().replace(/\/+$/, "");
    try {
      const parsedUrl = new URL(baseUrl);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error();
      window.localStorage.setItem(COMFY_ENDPOINT_STORAGE_KEY, baseUrl);
    } catch {
      setComfyStatus("error");
      setError("Bitte eine gültige ComfyUI-Adresse eingeben, z. B. http://127.0.0.1:8188.");
      return;
    }

    setComfyStatus("checking");
    setError(null);
    try {
      const response = await fetch(`${baseUrl}/models/upscale_models`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`ComfyUI antwortet mit HTTP ${response.status}.`);
      const models = await response.json();
      if (!Array.isArray(models)) throw new Error("ComfyUI hat eine ungültige Modellliste geliefert.");
      let deblurModels = [];
      try {
        const nodeResponse = await fetch(`${baseUrl}/object_info/NAFNetLoader`, { cache: "no-store" });
        if (nodeResponse.ok) {
          const nodeInfo = await nodeResponse.json();
          const modelChoices = nodeInfo?.NAFNetLoader?.input?.required?.model_name?.[0];
          if (Array.isArray(modelChoices)) {
            deblurModels = modelChoices.filter((model) => /^NAFNet-(REDS|GoPro)-width(32|64)\.pth$/.test(model));
          }
        }
      } catch {
        // Keep normal upscaling available when the optional NAFNet nodes are not installed.
      }
      setComfyModels(models);
      setComfyModel((current) => (
        models.includes(current)
          ? current
          : (embeddedMovie && models.find((model) => /4x[-_ ]?ultrasharp/i.test(model))) || models[0] || ""
      ));
      setComfyDeblurModels(deblurModels);
      setComfyDeblurModel((current) =>
        deblurModels.includes(current)
          ? current
          : embeddedMovie && deblurModels.some((model) => model.startsWith("NAFNet-REDS-"))
            ? deblurModels.find((model) => model === "NAFNet-REDS-width64.pth") || deblurModels.find((model) => model === "NAFNet-REDS-width32.pth")
          : deblurModels.includes("NAFNet-GoPro-width64.pth")
            ? "NAFNet-GoPro-width64.pth"
            : deblurModels.includes("NAFNet-GoPro-width32.pth")
              ? "NAFNet-GoPro-width32.pth"
              : deblurModels.includes("NAFNet-REDS-width64.pth")
                ? "NAFNet-REDS-width64.pth"
                : deblurModels.includes("NAFNet-REDS-width32.pth")
                  ? "NAFNet-REDS-width32.pth"
                  : deblurModels[0] || ""
      );
      let supirModels = [];
      let sdxlModels = [];
      try {
        const nodeResponse = await fetch(`${baseUrl}/object_info/SUPIR_Upscale`, { cache: "no-store" });
        if (nodeResponse.ok) {
          const nodeInfo = await nodeResponse.json();
          const required = nodeInfo?.SUPIR_Upscale?.input?.required;
          const checkpoints = required?.supir_model?.[0];
          const sdxlChoices = required?.sdxl_model?.[0];
          if (Array.isArray(checkpoints)) {
            supirModels = checkpoints.filter((model) => /supir/i.test(model));
          }
          if (Array.isArray(sdxlChoices)) {
            sdxlModels = sdxlChoices.filter((model) => !/supir/i.test(model));
          }
        }
      } catch {
        // SUPIR remains an optional ComfyUI capability.
      }
      setComfySupirModels(supirModels);
      setComfySupirModel((current) => supirModels.includes(current) ? current : supirModels[0] || "");
      setComfySdxlModels(sdxlModels);
      setComfySdxlModel((current) =>
        sdxlModels.includes(current)
          ? current
          : sdxlModels.find((model) => /albedo/i.test(model)) || sdxlModels[0] || ""
      );
      setComfyStatus("connected");
      setNotice(
        `ComfyUI verbunden · ${models.length} Upscale-, ${deblurModels.length} NAFNet- und ${supirModels.length} SUPIR-Modell${supirModels.length === 1 ? "" : "e"} gefunden.`
      );
    } catch (connectError) {
      setComfyStatus("error");
      setComfyModels([]);
      setComfyModel("");
      setComfyDeblurModels([]);
      setComfyDeblurModel("");
      setComfySupirModels([]);
      setComfySupirModel("");
      setComfySdxlModels([]);
      setComfySdxlModel("");
      setError(
        `ComfyUI nicht erreichbar. Starte ComfyUI mit --enable-cors-header ${window.location.origin} und prüfe die Adresse. ${connectError?.message || ""}`
      );
    }
  };

  const enhanceImage = async (sourceBlob, sourceLabel) => {
    if (!sourceBlob || enhancing) return;
    const baseUrl = comfyEndpoint.trim().replace(/\/+$/, "");
    if (!canEnhance) {
      setError(
        requiresSupir && !comfySupirModel
          ? "SUPIR-Node oder SUPIR-Modell fehlt. Installiere die ComfyUI-SUPIR-Unterstützung und lege ein SUPIR-Modell unter models/checkpoints ab."
          : requiresSupir && !comfySdxlModel
            ? "Für SUPIR fehlt ein SDXL-Modell unter models/checkpoints."
            : requiresDeblur && !comfyDeblurModel
          ? "Für den Entwackler fehlen die NAFNet-ComfyUI-Nodes oder das REDS-Modell. Installiere sie lokal und verbinde ComfyUI erneut."
          : "Verbinde ComfyUI und wähle die benötigten NAFNet- und Upscale-Modelle aus."
      );
      return;
    }
    setEnhancing(true);
    setError(null);
    setNotice("Bild wird lokal an ComfyUI übergeben …");
    try {
      // Feed low-resolution originals to the upscaler at their native size.
      // Pre-expanding them to 1920x1080 makes a 4x model process up to 16x
      // more pixels before the result is shrunk back to the thumbnail size.
      const normalizedSource = enhancementMode === "upscale"
        ? await prepareImageForUpscale(sourceBlob)
        : await fitImageToThumbnail(sourceBlob);
      const formData = new FormData();
      // A stable filename can make ComfyUI reuse the previous LoadImage node
      // output from its execution cache, even when the uploaded bytes changed.
      const uploadName = `thumbnail-source-${Date.now()}-${Math.random().toString(36).slice(2, 9)}.jpg`;
      formData.append("image", normalizedSource, uploadName);
      formData.append("type", "input");
      formData.append("overwrite", "true");
      const uploadResponse = await fetch(`${baseUrl}/upload/image`, {
        method: "POST",
        body: formData,
      });
      if (!uploadResponse.ok) throw new Error(`ComfyUI-Upload fehlgeschlagen (HTTP ${uploadResponse.status}).`);
      const uploaded = await uploadResponse.json();
      if (!uploaded?.name) throw new Error("ComfyUI hat keinen Eingabedateinamen zurückgegeben.");

      const prompt = {
        "1": { class_type: "LoadImage", inputs: { image: uploaded.name } },
      };
      let imageNode = "1";
      let nextNodeId = 2;
      if (requiresSupir) {
        const supirId = String(nextNodeId++);
        prompt[supirId] = {
          class_type: "SUPIR_Upscale",
          inputs: {
            supir_model: comfySupirModel,
            sdxl_model: comfySdxlModel,
            image: [imageNode, 0],
            seed: Math.floor(Math.random() * 0xffffffff),
            resize_method: "lanczos",
            scale_by: 1.0,
            steps: 45,
            restoration_scale: 4.0,
            cfg_scale: 4.0,
            a_prompt: "high quality, detailed photo",
            n_prompt: "bad quality, blurry, messy, compression artifacts",
            s_churn: 5,
            s_noise: 1.003,
            control_scale: 1.0,
            cfg_scale_start: 4.0,
            control_scale_start: 0.0,
            color_fix_type: "Wavelet",
            keep_model_loaded: false,
            use_tiled_vae: true,
            encoder_tile_size_pixels: 512,
            decoder_tile_size_latent: 64,
            captions: "",
            diffusion_dtype: "fp16",
            encoder_dtype: "fp32",
            batch_size: 1,
            use_tiled_sampling: true,
            sampler_tile_size: 1024,
            sampler_tile_stride: 512,
            fp8_unet: false,
            fp8_vae: false,
            sampler: "RestoreEDMSampler",
          },
        };
        imageNode = supirId;
      }
      if (requiresDeblur) {
        const originalImageNode = imageNode;
        const loaderId = String(nextNodeId++);
        const restoreId = String(nextNodeId++);
        prompt[loaderId] = {
          class_type: "NAFNetLoader",
          inputs: { model_name: comfyDeblurModel },
        };
        prompt[restoreId] = {
          class_type: "NAFNetRestore",
          inputs: {
            image: [imageNode, 0],
            model: [loaderId, 0],
            tile_size: 512,
            tile_overlap: 64,
          },
        };
        imageNode = restoreId;
        if (deblurStrength < 100) {
          const blendId = String(nextNodeId++);
          prompt[blendId] = {
            class_type: "ImageBlend",
            inputs: {
              image1: [originalImageNode, 0],
              image2: [restoreId, 0],
              blend_factor: deblurStrength / 100,
              blend_mode: "normal",
            },
          };
          imageNode = blendId;
        }
      }
      if (requiresUpscale) {
        const loaderId = String(nextNodeId++);
        const upscaleId = String(nextNodeId++);
        const scaleId = String(nextNodeId++);
        prompt[loaderId] = {
          class_type: "UpscaleModelLoader",
          inputs: { model_name: comfyModel },
        };
        prompt[upscaleId] = {
          class_type: "ImageUpscaleWithModel",
          inputs: { upscale_model: [loaderId, 0], image: [imageNode, 0] },
        };
        prompt[scaleId] = {
          class_type: "ImageScale",
          inputs: {
            image: [upscaleId, 0],
            upscale_method: "lanczos",
            width: OUTPUT_WIDTH,
            height: OUTPUT_HEIGHT,
            crop: "disabled",
          },
        };
        imageNode = scaleId;
      }
      const saveNodeId = String(nextNodeId++);
      prompt[saveNodeId] = {
        class_type: "SaveImage",
        inputs: {
          filename_prefix: requiresSupir
            ? "my1337-supir-restored"
            : requiresDeblur && requiresUpscale
            ? "my1337-deblurred-upscaled"
            : requiresDeblur
              ? "my1337-deblurred"
              : "my1337-enhanced",
          images: [imageNode, 0],
        },
      };
      const promptResponse = await fetch(`${baseUrl}/prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const promptPayload = await promptResponse.json().catch(() => null);
      if (!promptResponse.ok || !promptPayload?.prompt_id) {
        const details = promptPayload?.error?.message || "ComfyUI hat den Workflow abgelehnt.";
        throw new Error(details);
      }

      setNotice(
        requiresSupir
          ? `SUPIR restauriert „${sourceLabel}“ mit 45 Schritten – das kann einige Minuten dauern …`
          : enhancementMode === "deblur-upscale"
          ? `NAFNet entwackelt „${sourceLabel}“, danach verfeinert UltraSharp das Bild …`
          : enhancementMode === "deblur"
            ? `NAFNet entfernt Bewegungsunschärfe aus „${sourceLabel}“ …`
            : `KI wertet „${sourceLabel}“ lokal auf …`
      );
      let images = null;
      for (let attempt = 0; attempt < (requiresSupir ? 1200 : 240); attempt += 1) {
        await wait(1500);
        const historyResponse = await fetch(`${baseUrl}/history/${encodeURIComponent(promptPayload.prompt_id)}`, {
          cache: "no-store",
        });
        if (!historyResponse.ok) throw new Error(`ComfyUI-Status konnte nicht gelesen werden (HTTP ${historyResponse.status}).`);
        const history = await historyResponse.json();
        const job = history?.[promptPayload.prompt_id];
        if (job?.outputs?.[saveNodeId]?.images?.length) {
          images = job.outputs[saveNodeId].images;
          break;
        }
        if (job?.status?.status_str === "error") {
          throw new Error(job.status.messages?.find((item) => item?.[0] === "execution_error")?.[1]?.exception_message || "ComfyUI konnte das Bild nicht verarbeiten.");
        }
      }
      if (!images?.length) {
        throw new Error(
          requiresSupir
            ? "Zeitüberschreitung: SUPIR hat nach 30 Minuten kein Ergebnis geliefert."
            : "Zeitüberschreitung: ComfyUI hat nach 6 Minuten kein Ergebnis geliefert."
        );
      }

      const imageInfo = images[0];
      const imageQuery = new URLSearchParams({
        filename: imageInfo.filename,
        subfolder: imageInfo.subfolder || "",
        type: imageInfo.type || "output",
      });
      const resultResponse = await fetch(`${baseUrl}/view?${imageQuery.toString()}`);
      if (!resultResponse.ok) throw new Error("Das fertige KI-Bild konnte nicht geladen werden.");
      const comfyResultBlob = await resultResponse.blob();
      const resultBlob =
        Number(imageInfo.width) === OUTPUT_WIDTH && Number(imageInfo.height) === OUTPUT_HEIGHT
          ? comfyResultBlob
          : await fitImageToThumbnail(comfyResultBlob);
      const url = URL.createObjectURL(resultBlob);
      generatedUrlsRef.current.add(url);
      const candidate = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        blob: resultBlob,
        url,
        time: videoRef.current?.currentTime || 0,
        generator: requiresSupir
          ? "ai-supir"
          : enhancementMode === "deblur-upscale"
          ? "ai-deblur-upscale"
          : enhancementMode === "deblur"
            ? "ai-deblur"
            : "ai-enhance",
        sourceLabel,
      };
      setCandidates((current) => {
        const result = appendThumbnailCandidate(current, candidate);
        result.removed.forEach((removed) => {
          URL.revokeObjectURL(removed.url);
          generatedUrlsRef.current.delete(removed.url);
        });
        return result.candidates;
      });
      setSelectedCandidateId(candidate.id);
      setNotice("KI-Ergebnis bereit · du kannst es prüfen und anschließend wie gewohnt speichern.");
    } catch (enhanceError) {
      setError(
        `${enhanceError?.message || "KI-Aufwertung fehlgeschlagen."} Prüfe, ob ComfyUI mit CORS für ${window.location.origin} gestartet wurde.`
      );
      setNotice(null);
    } finally {
      setEnhancing(false);
    }
  };

  const enhanceSelectedCandidate = () => {
    if (selectedCandidate) enhanceImage(selectedCandidate.blob, "ausgewählter Frame");
  };

  const enhanceExistingThumbnail = async () => {
    if (!selectedMovie?.thumbnail_url || enhancing || loadingExistingThumbnail) return;
    setError(null);
    setLoadingExistingThumbnail(true);
    setNotice("Vorhandenes Thumbnail wird geladen …");
    try {
      const response = await fetch(`/api/movies/${selectedMovie.id}/thumbnail`, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || `Abruf fehlgeschlagen (HTTP ${response.status}).`);
      }
      const blob = await response.blob();
      if (!blob.type.startsWith("image/")) throw new Error();
      if (blob.size > 30 * 1024 * 1024) {
        setNotice(null);
        setError("Das aktuelle Thumbnail ist größer als 30 MB.");
        return;
      }
      setNotice(null);
      await enhanceImage(blob, `aktuelles Thumbnail von ${selectedMovie.title}`);
    } catch (loadError) {
      setNotice(null);
      setError(
        `Das gespeicherte Thumbnail konnte nicht geladen werden: ${loadError?.message || "unbekannter Fehler"}. Lade die Bilddatei herunter und wähle sie über „Thumbnail-Bilddatei wählen“ aus.`
      );
    } finally {
      setLoadingExistingThumbnail(false);
    }
  };

  const handleEnhancementFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Bitte eine Bilddatei auswählen.");
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      setError("Das Bild ist größer als 30 MB.");
      return;
    }
    enhanceImage(file, file.name);
  };

  const handleSingleCapture = async () => {
    setError(null);
    setNotice(null);
    try {
      await captureCurrentFrame();
      setNotice("Frame erfasst. Du kannst ihn unten prüfen und auswählen.");
    } catch (captureError) {
      setError(captureError?.message || "Frame konnte nicht erfasst werden.");
    }
  };

  const generateSuggestions = async () => {
    const video = videoRef.current;
    if (!video || !duration || generating.active) return;

    setError(null);
    setNotice(null);
    const analysisPoints = createThumbnailAnalysisPoints(duration, analysisStartTime);
    if (!analysisPoints.length) {
      setError("Der Startzeitpunkt muss vor dem Ende des Suchbereichs liegen.");
      return;
    }
    setGenerating({
      active: true,
      kind: "standard",
      phase: "analysis",
      done: 0,
      total: analysisPoints.length,
    });

    const originalTime = video.currentTime;
    const wasPaused = video.paused;
    video.pause();

    try {
      const analysisCanvas = document.createElement("canvas");
      analysisCanvas.width = ANALYSIS_WIDTH;
      analysisCanvas.height = ANALYSIS_HEIGHT;
      const analyses = [];

      for (let index = 0; index < analysisPoints.length; index += 1) {
        const analysisPoint = analysisPoints[index];
        await waitForSeek(video, duration * analysisPoint.point);
        await waitForFramePaint();
        const result = analyzeVideoFrame(video, analysisCanvas);
        analyses.push({ ...analysisPoint, ...result });
        setGenerating({
          active: true,
          kind: "standard",
          phase: "analysis",
          done: index + 1,
          total: analysisPoints.length,
        });
      }

      const bestFrames = chooseBestFrames(analyses);
      if (bestFrames.length < SUGGESTION_COUNT) {
        throw new Error("Es konnten nicht genug unterschiedliche Frames gefunden werden.");
      }

      setGenerating({
        active: true,
        kind: "standard",
        phase: "capture",
        done: 0,
        total: bestFrames.length,
      });
      let firstCandidate = null;

      for (let index = 0; index < bestFrames.length; index += 1) {
        await waitForSeek(video, duration * bestFrames[index].point);
        await waitForFramePaint();
        const candidate = await captureCurrentFrame({
          select: false,
          metadata: { generator: "standard" },
        });
        if (!firstCandidate) firstCandidate = candidate;
        setGenerating({
          active: true,
          kind: "standard",
          phase: "capture",
          done: index + 1,
          total: bestFrames.length,
        });
      }

      if (firstCandidate) setSelectedCandidateId(firstCandidate.id);
      setNotice(
        `${analysisPoints.length} Szenen geprüft: Die sechs stärksten, möglichst unterschiedlichen Frames sind fertig.`
      );
    } catch (generationError) {
      if (
        generationError?.name === "SecurityError" ||
        /tainted|cross-origin|insecure/i.test(generationError?.message || "")
      ) {
        setRemoteAccess("playback-only");
        setError(
          "Der Videohost erlaubt keine Bildanalyse. Wähle dieselbe MP4-Datei unten lokal aus."
        );
        return;
      }
      setError(
        generationError?.message || "Vorschläge konnten nicht erzeugt werden."
      );
    } finally {
      try {
        await waitForSeek(video, originalTime);
        if (!wasPaused) await video.play().catch(() => {});
      } catch {
        // Die Vorschläge bleiben auch dann nutzbar, wenn das Zurückspringen scheitert.
      }
      setGenerating({
        active: false,
        kind: null,
        phase: "idle",
        done: 0,
        total: 0,
      });
    }
  };

  const generateAiSuggestions = async () => {
    const video = videoRef.current;
    if (!video || !duration || generating.active) return;

    setError(null);
    setNotice(null);
    const analysisPoints = createThumbnailAnalysisPoints(
      duration,
      analysisStartTime,
      Math.random,
      AI_SAMPLES_PER_BAND[aiMode] || 5
    );
    if (!analysisPoints.length) {
      setError("Der Startzeitpunkt muss vor dem Ende des Suchbereichs liegen.");
      return;
    }
    setGenerating({
      active: true,
      kind: "ai",
      phase: "models",
      done: 0,
      total: 0,
    });

    const originalTime = video.currentTime;
    const wasPaused = video.paused;
    video.pause();

    try {
      if (!aiModelsRef.current) {
        aiModelsRef.current = createAiModels().catch((modelError) => {
          aiModelsRef.current = null;
          throw modelError;
        });
      }
      let detector;
      try {
        detector = await aiModelsRef.current;
      } catch (modelError) {
        console.error("NudeNet konnte nicht geladen werden:", modelError);
        throw new Error(
          "Das NudeNet-Modell konnte nicht geladen werden. Prüfe die Internetverbindung oder NEXT_PUBLIC_NUDENET_MODEL_URL und versuche es erneut."
        );
      }
      const technicalCanvas = document.createElement("canvas");
      technicalCanvas.width = ANALYSIS_WIDTH;
      technicalCanvas.height = ANALYSIS_HEIGHT;
      const aiCanvas = document.createElement("canvas");
      aiCanvas.width = NUDENET_INPUT_SIZE;
      aiCanvas.height = NUDENET_INPUT_SIZE;
      const analyses = [];

      setGenerating({
        active: true,
        kind: "ai",
        phase: "analysis",
        done: 0,
        total: analysisPoints.length,
      });

      for (let index = 0; index < analysisPoints.length; index += 1) {
        const analysisPoint = analysisPoints[index];
        await waitForSeek(video, duration * analysisPoint.point);
        await waitForFramePaint();

        const technical = analyzeVideoFrame(video, technicalCanvas);
        const detections = await detector.detect(aiCanvas, video);
        const aiResult = scoreNudeNetFrame({
          technicalScore: technical.score,
          detections,
          mode: aiMode,
        });

        analyses.push({
          ...analysisPoint,
          ...technical,
          ...aiResult,
          ai: aiResult,
        });
        setGenerating({
          active: true,
          kind: "ai",
          phase: "analysis",
          done: index + 1,
          total: analysisPoints.length,
        });
      }

      const bestFrames = chooseBestFrames(
        analyses,
        aiMode === NUDENET_MODES.BOTH
          ? { requiredFlag: "hasBothPerformers" }
          : { preferredFlags: ["hasFullBody"] }
      );
      if (!bestFrames.length) {
        throw new Error(
          aiMode === NUDENET_MODES.BOTH
            ? `In ${analysisPoints.length} Szenen wurde kein Frame mit beiden Gesichtern gefunden. Wähle einen anderen Startzeitpunkt oder erfasse den Frame manuell.`
            : "Es konnten keine passenden Frames gefunden werden. Wähle eine andere Szene oder erfasse den Frame manuell."
        );
      }

      setGenerating({
        active: true,
        kind: "ai",
        phase: "capture",
        done: 0,
        total: bestFrames.length,
      });
      let firstCandidate = null;

      for (let index = 0; index < bestFrames.length; index += 1) {
        await waitForSeek(video, duration * bestFrames[index].point);
        await waitForFramePaint();
        const candidate = await captureCurrentFrame({
          select: false,
          metadata: {
            generator: "ai",
            ai: bestFrames[index].ai,
          },
        });
        if (!firstCandidate) firstCandidate = candidate;
        setGenerating({
          active: true,
          kind: "ai",
          phase: "capture",
          done: index + 1,
          total: bestFrames.length,
        });
      }

      if (firstCandidate) setSelectedCandidateId(firstCandidate.id);
      const isBothMode = aiMode === NUDENET_MODES.BOTH;
      const matchingFrames = analyses.filter((analysis) =>
        isBothMode ? analysis.ai?.hasBothPerformers : analysis.ai?.hasFullBody
      ).length;
      setNotice(
        `NudeNet-Auswahl: ${analysisPoints.length} Szenen geprüft, ${matchingFrames} ${
          isBothMode ? "mit beiden Darstellern gut sichtbar" : "mit Frauengesicht und ganzem Körper"
        }. ${bestFrames.length} Vorschläge sind fertig.`
      );
    } catch (generationError) {
      if (
        generationError?.name === "SecurityError" ||
        /tainted|cross-origin|insecure/i.test(generationError?.message || "")
      ) {
        setRemoteAccess("playback-only");
        setError(
          "Der Videohost erlaubt keine KI-Bildanalyse. Wähle dieselbe MP4-Datei unten lokal aus."
        );
      } else {
        setError(
          generationError?.message ||
            "Der KI-Beta-Generator konnte nicht gestartet werden. Prüfe die Internetverbindung und versuche es erneut."
        );
      }
    } finally {
      try {
        await waitForSeek(video, originalTime);
        if (!wasPaused) await video.play().catch(() => {});
      } catch {
        // Die Vorschläge bleiben auch dann nutzbar, wenn das Zurückspringen scheitert.
      }
      setGenerating({
        active: false,
        kind: null,
        phase: "idle",
        done: 0,
        total: 0,
      });
    }
  };

  const stepPreview = (direction) => {
    if (!previewCandidate || candidates.length < 2) return;
    const currentIndex = candidates.findIndex(
      (candidate) => candidate.id === previewCandidate.id
    );
    const nextIndex =
      (currentIndex + direction + candidates.length) % candidates.length;
    setPreviewCandidateId(candidates[nextIndex].id);
  };

  const seekBy = (seconds) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    video.currentTime = Math.max(0, Math.min(duration, video.currentTime + seconds));
  };

  const seekToPercent = (percent) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    video.currentTime = duration * percent;
  };

  const seekToCandidate = (candidate) => {
    const video = videoRef.current;
    if (!video || !videoReady || !Number.isFinite(candidate?.time)) return;
    video.currentTime = Math.max(0, Math.min(duration || 0, candidate.time));
    setCurrentTime(video.currentTime);
  };

  const toggleCandidateLock = (candidateId) => {
    setCandidates((current) =>
      current.map((candidate) =>
        candidate.id === candidateId
          ? { ...candidate, locked: !candidate.locked }
          : candidate
      )
    );
  };

  const updateAiEnhancedIndex = (movieId, thumbnailUrl, isEnhanced) => {
    const next = { ...aiEnhancedThumbs };
    if (isEnhanced && thumbnailUrl) next[movieId] = thumbnailUrl;
    else delete next[movieId];
    setAiEnhancedThumbs(next);
    try {
      window.localStorage.setItem(AI_ENHANCED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep the filter functional for this session if storage is unavailable.
    }
  };

  const saveThumbnail = async () => {
    if (!selectedMovie || !selectedCandidate || saving) return;

    if (!UPLOAD_URL) {
      setError("NEXT_PUBLIC_MOVIE_UPLOAD_URL ist für den Upload nicht gesetzt.");
      return;
    }

    if (selectedMovie.thumbnail_url) {
      const confirmed = window.confirm(
        `Das aktuelle Thumbnail von „${selectedMovie.title}“ ersetzen?`
      );
      if (!confirmed) return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const sessionResponse = await fetch("/api/login", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      const sessionPayload = await sessionResponse.json().catch(() => null);

      if (!sessionResponse.ok || !sessionPayload?.ok) {
        onUnauthorized?.();
        throw new Error(
          "Deine Admin-Sitzung ist abgelaufen. Bitte einmal neu einloggen."
        );
      }

      const formData = new FormData();
      const filename = `movie_thumb_${safeFilename(
        selectedMovie.title
      )}_${Date.now()}.jpg`;
      formData.append("image", selectedCandidate.blob, filename);

      const uploadResponse = await fetch(UPLOAD_URL, {
        method: "POST",
        body: formData,
      });

      if (!uploadResponse.ok) {
        throw new Error(`Bild-Upload fehlgeschlagen (HTTP ${uploadResponse.status}).`);
      }

      const uploadPayload = await uploadResponse.json().catch(() => null);
      if (!uploadPayload?.url) {
        throw new Error("Der Bild-Upload hat keine URL zurückgegeben.");
      }

      if (embeddedMovie) {
        onThumbnailReady?.(mediaUrl(uploadPayload.url));
        setNotice("Thumbnail wurde für den neuen Film übernommen.");
        return;
      }

      const saveResponse = await fetch(
        `/api/movies/${selectedMovie.id}/thumbnail`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ thumbnail_url: mediaUrl(uploadPayload.url) }),
        }
      );
      const savePayload = await saveResponse.json().catch(() => null);

      if (!saveResponse.ok) {
        if (saveResponse.status === 401) onUnauthorized?.();
        throw new Error(
          savePayload?.error || "Thumbnail konnte dem Film nicht zugeordnet werden."
        );
      }

      onThumbnailSaved?.(selectedMovie.id, savePayload.thumbnail_url);
      updateAiEnhancedIndex(
        selectedMovie.id,
        savePayload.thumbnail_url,
        selectedCandidate.generator === "ai-enhance" ||
          selectedCandidate.generator === "ai-deblur" ||
          selectedCandidate.generator === "ai-deblur-upscale" ||
          selectedCandidate.generator === "ai-supir"
      );
      setNotice(`Thumbnail für „${selectedMovie.title}“ wurde gespeichert.`);
    } catch (saveError) {
      setError(saveError?.message || "Thumbnail konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  };

  const standardGenerating =
    generating.active && generating.kind === "standard";
  const aiGenerating = generating.active && generating.kind === "ai";
  const generationCounter = standardGenerating
    ? `${generating.done}/${generating.total}`
    : "✦";
  const generationTitle = standardGenerating
    ? generating.phase === "analysis"
      ? "Filmszenen werden analysiert"
      : "Beste Frames werden erstellt"
    : candidates.length
      ? "6 weitere Vorschläge erzeugen"
      : "6 Vorschläge erzeugen";
  const aiGenerationCounter = aiGenerating
    ? generating.phase === "models"
      ? "…"
      : `${generating.done}/${generating.total}`
    : "KI";
  const aiGenerationTitle = aiGenerating
    ? generating.phase === "models"
      ? "NudeNet wird geladen"
      : generating.phase === "analysis"
        ? "Gesichter und Körper werden analysiert"
        : "KI-Frames werden erstellt"
    : candidates.length
      ? aiMode === NUDENET_MODES.BOTH
        ? "Weitere Frames mit beiden Darstellern"
        : "Weitere Ganzkörper-Frames finden"
      : aiMode === NUDENET_MODES.BOTH
        ? "Beide Darsteller finden"
        : "Ganzkörper + Gesicht finden";
  const generationActionLabel = generating.active
    ? generating.phase === "models"
      ? "KI-Modelle werden geladen…"
      : generating.phase === "analysis"
      ? `${generating.done}/${generating.total} Szenen geprüft…`
      : `${generating.done}/${generating.total} Frames werden erstellt…`
    : "6 neue Vorschläge";

  return (
    <section className="thumbnailStudio">
      <div className="thumbnailStudio__intro">
        <div>
          <span>{embeddedMovie ? "Assistent / Thumbnail" : "Workflow 01—04"}</span>
          <h2>Aus Video wird Cover.</h2>
          <p>
            {embeddedMovie
              ? "Szene finden, Varianten vergleichen und den Favoriten für den neuen Film übernehmen."
              : "Quelle wählen, Szene finden, Varianten vergleichen und den Favoriten direkt dem Film zuordnen."}
          </p>
        </div>
        <div className="thumbnailStudio__specs" aria-label="Ausgabeformat">
          <span>JPEG</span>
          <strong>{OUTPUT_WIDTH} × {OUTPUT_HEIGHT}</strong>
          <small>16:9 · {Math.round(JPEG_QUALITY * 100)} % Qualität · leicht geschärft</small>
        </div>
      </div>

      <div
        className={`thumbnailStudio__layout${
          embeddedMovie ? " is-embedded" : ""
        }`}
      >
        {!embeddedMovie ? (
          <aside className="thumbnailStudio__library">
          <header>
            <div>
              <span>01</span>
              <h3>Film wählen</h3>
            </div>
            <small>{visibleMovies.length}</small>
          </header>

          <label className="thumbnailStudio__search">
            <span>⌕</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filmtitel oder Studio"
            />
          </label>

          <label className="thumbnailStudio__toggle">
            <input
              type="checkbox"
              checked={onlyMissing}
              onChange={(event) => setOnlyMissing(event.target.checked)}
            />
            <span />
            Nur Filme ohne Thumbnail
          </label>

          <label className="thumbnailStudio__toggle">
            <input
              type="checkbox"
              checked={hideAiEnhanced}
              onChange={(event) => setHideAiEnhanced(event.target.checked)}
            />
            <span />
            KI-aufgewertete ausblenden
          </label>

          <div className="thumbnailStudio__movieList">
            {visibleMovies.map((movie) => {
              const active = movie.id === selectedMovieId;
              return (
                <button
                  type="button"
                  key={movie.id}
                  className={active ? "is-active" : ""}
                  onClick={() => handleMovieSelect(movie.id)}
                  disabled={generating.active || saving}
                >
                  <span className="thumbnailStudio__movieCover">
                    {movie.thumbnail_url ? (
                      <img src={movie.thumbnail_url} alt="" loading="lazy" />
                    ) : (
                      <b>＋</b>
                    )}
                  </span>
                  <span>
                    <strong>{movie.title || "Ohne Titel"}</strong>
                    <small>
                      {movie.year || "—"} · {resolutionMap[movie.resolution_id]?.name || "Ohne Qualität"}
                    </small>
                  </span>
                  <i>{active ? "→" : ""}</i>
                </button>
              );
            })}

            {!visibleMovies.length ? (
              <div className="thumbnailStudio__listEmpty">
                Keine passenden Filme gefunden.
              </div>
            ) : null}
          </div>
          </aside>
        ) : null}

        <div className="thumbnailStudio__workbench">
          {selectedMovie ? (
            <>
              <div className="thumbnailStudio__sourceHeader">
                <div>
                  <span>02 / Quelle &amp; Szene</span>
                  <h3>{selectedMovie.title}</h3>
                  <p>
                    {studioMap[selectedMovie.studio_id]?.name || "Ohne Studio"}
                    <i />
                    {selectedMovie.year || "Jahr unbekannt"}
                  </p>
                </div>
                <div className="thumbnailStudio__sourceState">
                  {localSource ? (
                    <span className="is-local">Lokale MP4</span>
                  ) : remoteAccess === "exportable" ? (
                    <span className="is-ready">Direkt erfassbar</span>
                  ) : remoteAccess === "checking" ? (
                    <span>Quelle wird geprüft</span>
                  ) : remoteAccess === "playback-only" ? (
                    <span className="is-warning">Nur Wiedergabe</span>
                  ) : (
                    <span>Keine Quelle</span>
                  )}
                </div>
              </div>

              <div className="thumbnailStudio__stage">
                {videoSource ? (
                  <video
                    key={`${selectedMovie.id}-${videoSource}-${remoteAccess}`}
                    ref={videoRef}
                    src={videoSource}
                    crossOrigin={
                      !localSource && remoteAccess === "exportable"
                        ? "anonymous"
                        : undefined
                    }
                    controls
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={handleLoadedMetadata}
                    onCanPlay={() => setVideoReady(true)}
                    onTimeUpdate={(event) =>
                      setCurrentTime(event.currentTarget.currentTime || 0)
                    }
                    onError={() => {
                      setVideoReady(false);
                      setVideoError(
                        "Diese Videoquelle konnte im Browser nicht geladen werden."
                      );
                    }}
                  />
                ) : (
                  <div className="thumbnailStudio__noSource">
                    <strong>Kein Dateipfad hinterlegt</strong>
                    <span>Wähle unten eine lokale MP4-Datei als Quelle.</span>
                  </div>
                )}
              </div>

              <div className="thumbnailStudio__transport">
                <button type="button" onClick={() => seekBy(-10)} disabled={!videoReady}>−10s</button>
                <button type="button" onClick={() => seekBy(-1)} disabled={!videoReady}>−1s</button>
                <input
                  aria-label="Videoposition"
                  type="range"
                  min="0"
                  max={duration || 0}
                  step="0.05"
                  value={Math.min(currentTime, duration || 0)}
                  onChange={(event) => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = Number(event.target.value);
                    }
                  }}
                  disabled={!videoReady}
                />
                <button type="button" onClick={() => seekBy(1)} disabled={!videoReady}>+1s</button>
                <button type="button" onClick={() => seekBy(10)} disabled={!videoReady}>+10s</button>
              </div>

              <div className="thumbnailStudio__chapters">
                {CHAPTER_POINTS.map((point) => (
                  <button
                    type="button"
                    key={point}
                    onClick={() => seekToPercent(point)}
                    disabled={!videoReady}
                  >
                    {Math.round(point * 100)}%
                  </button>
                ))}
              </div>

              <div className="thumbnailStudio__scanStart">
                <div>
                  <strong>Frühester Suchzeitpunkt</strong>
                  <span>
                    Die 30 Szenen werden ab hier bis kurz vor Filmende geprüft.
                    Standard: 20&nbsp;%.
                  </span>
                </div>
                <div className="thumbnailStudio__scanStartControls">
                  <input
                    aria-label="Frühester Suchzeitpunkt"
                    type="time"
                    step="1"
                    min="00:00:00"
                    max={formatTimeInput(
                      Math.max(0, Math.floor(duration * ANALYSIS_END_RATIO) - 1)
                    )}
                    value={formatTimeInput(
                      Math.min(
                        analysisStartTime,
                        Math.max(0, Math.floor(duration * ANALYSIS_END_RATIO) - 1)
                      )
                    )}
                    onChange={(event) => {
                      const nextTime = event.currentTarget.valueAsNumber;
                      if (Number.isFinite(nextTime)) {
                        setAnalysisStartTime(Math.floor(nextTime / 1000));
                      }
                    }}
                    disabled={!videoReady || generating.active || saving}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setAnalysisStartTime(
                        Math.min(
                          Math.floor(currentTime),
                          Math.max(0, Math.floor(duration * ANALYSIS_END_RATIO) - 1)
                        )
                      )
                    }
                    disabled={!videoReady || generating.active || saving}
                  >
                    Aktuelle Position übernehmen
                  </button>
                </div>
              </div>

              {remoteAccess === "playback-only" && !localSource ? (
                <div className="thumbnailStudio__corsNotice">
                  <span>!</span>
                  <div>
                    <strong>Videohost schützt den Frame-Export</strong>
                    <p>
                      Du kannst das NAS-Video ansehen, aber der Browser darf daraus
                      noch kein JPEG bauen. Wähle dieselbe MP4 lokal – sie bleibt auf
                      deinem Gerät.
                    </p>
                  </div>
                </div>
              ) : null}

              {videoError ? (
                <div className="thumbnailStudio__message is-error">{videoError}</div>
              ) : null}

              <div className="thumbnailStudio__localSource">
                <div>
                  <strong>{localSource ? localSource.file.name : "Lokale Quelle verwenden"}</strong>
                  <span>
                    {localSource
                      ? "Video bleibt lokal · nur der JPEG-Frame wird hochgeladen"
                      : "Fallback bei blockiertem NAS-Export"}
                  </span>
                </div>
                <div>
                  {localSource ? (
                    <button type="button" onClick={clearLocalSource} disabled={generating.active || saving}>
                      NAS-Quelle
                    </button>
                  ) : null}
                  <label>
                    MP4 auswählen
                    <input type="file" accept="video/mp4,.mp4" onChange={handleLocalFile} />
                  </label>
                </div>
              </div>

              <section className="thumbnailStudio__aiEnhancer" aria-label="Lokale KI-Aufwertung">
                <div className="thumbnailStudio__aiEnhancerTitle">
                  <div>
                    <span>LOKALE KI</span>
                    <strong>Verwackelte oder weiche Bilder aufwerten</strong>
                    <small>ComfyUI verarbeitet das Bild auf deinem Rechner.</small>
                  </div>
                  <span className={`thumbnailStudio__aiStatus is-${comfyStatus}`}>
                    {comfyStatus === "connected" ? "Verbunden" : comfyStatus === "checking" ? "Prüfe …" : "Nicht verbunden"}
                  </span>
                </div>
                <div className="thumbnailStudio__aiControls">
                  <input
                    type="url"
                    aria-label="ComfyUI-Adresse"
                    value={comfyEndpoint}
                    onChange={(event) => setComfyEndpoint(event.target.value)}
                    placeholder={DEFAULT_COMFY_ENDPOINT}
                  />
                  <button type="button" onClick={connectComfy} disabled={comfyStatus === "checking" || enhancing}>
                    {comfyStatus === "checking" ? "Verbinde …" : "ComfyUI verbinden"}
                  </button>
                  <select
                    aria-label="KI-Verfahren"
                    value={enhancementMode}
                    onChange={(event) => setEnhancementMode(event.target.value)}
                    disabled={enhancing}
                  >
                    <option value="upscale">Schärfen / vergrößern</option>
                    <option value="deblur">Bewegungsunschärfe entfernen</option>
                    <option value="deblur-upscale">Entwackeln + hochauflösend verfeinern</option>
                    <option value="supir">SUPIR-Restaurierung (langsamer, generativ)</option>
                  </select>
                  {requiresSupir ? (
                    <>
                      <select
                        aria-label="SUPIR-Restaurierungsmodell"
                        value={comfySupirModel}
                        onChange={(event) => setComfySupirModel(event.target.value)}
                        disabled={!comfySupirModels.length || enhancing}
                      >
                        {comfySupirModels.length ? comfySupirModels.map((model) => <option key={model} value={model}>{model}</option>) : <option value="">SUPIR-Modell installieren</option>}
                      </select>
                      <select
                        aria-label="SDXL-Basismodell für SUPIR"
                        value={comfySdxlModel}
                        onChange={(event) => setComfySdxlModel(event.target.value)}
                        disabled={!comfySdxlModels.length || enhancing}
                      >
                        {comfySdxlModels.length ? comfySdxlModels.map((model) => <option key={model} value={model}>{model}</option>) : <option value="">SDXL-Modell auswählen</option>}
                      </select>
                    </>
                  ) : null}
                  {requiresDeblur ? (
                    <><select
                      aria-label="NAFNet-Entwackler-Modell"
                      value={comfyDeblurModel}
                      onChange={(event) => setComfyDeblurModel(event.target.value)}
                      disabled={!comfyDeblurModels.length || enhancing}
                    >
                      {comfyDeblurModels.length ? (
                        comfyDeblurModels.map((model) => <option key={model} value={model}>{model}</option>)
                      ) : (
                        <option value="">NAFNet-GoPro installieren</option>
                      )}
                    </select>
                    <label className="thumbnailStudio__deblurStrength">
                      <span>NAFNet-Stärke <strong>{deblurStrength} %</strong></span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={deblurStrength}
                        onChange={(event) => setDeblurStrength(Number(event.target.value))}
                        disabled={enhancing}
                        aria-label="NAFNet-Stärke"
                      />
                      <small>0 % Original · 100 % volle Entwacklung</small>
                    </label></>
                  ) : null}
                  {requiresUpscale ? (
                    <select
                      aria-label={requiresDeblur ? "Upscale-Modell nach Entwackeln" : "Upscale-Modell"}
                      value={comfyModel}
                      onChange={(event) => setComfyModel(event.target.value)}
                      disabled={!comfyModels.length || enhancing}
                    >
                      {comfyModels.length ? (
                        comfyModels.map((model) => <option key={model} value={model}>{model}</option>)
                      ) : (
                        <option value="">Upscale-Modell auswählen</option>
                      )}
                    </select>
                  ) : null}
                </div>
                <div className="thumbnailStudio__aiActions">
                  <button type="button" onClick={enhanceSelectedCandidate} disabled={!selectedCandidate || !canEnhance || enhancing || saving}>
                    {enhancing
                      ? "KI arbeitet …"
                      : requiresSupir
                        ? "Ausgewählten Frame mit SUPIR restaurieren"
                      : enhancementMode === "deblur-upscale"
                        ? "Frame entwackeln + verfeinern"
                        : enhancementMode === "deblur"
                          ? "Ausgewählten Frame entwackeln"
                          : "Ausgewählten Frame aufwerten"}
                  </button>
                  <button
                    type="button"
                    onClick={enhanceExistingThumbnail}
                    disabled={!selectedMovie.thumbnail_url || !canEnhance || enhancing || saving || loadingExistingThumbnail}
                    title={!selectedMovie.thumbnail_url ? "Für diesen Film ist noch kein Thumbnail gespeichert" : "Gespeichertes Thumbnail lokal bearbeiten"}
                  >
                    {loadingExistingThumbnail
                      ? "Thumbnail wird geladen …"
                      : requiresSupir
                        ? "Aktuelles Thumbnail mit SUPIR restaurieren"
                      : enhancementMode === "deblur-upscale"
                        ? "Thumbnail entwackeln + verfeinern"
                        : enhancementMode === "deblur"
                          ? "Aktuelles Thumbnail entwackeln"
                          : "Aktuelles Thumbnail aufwerten"}
                  </button>
                  <label className={!canEnhance || enhancing || saving ? "is-disabled" : ""}>
                    Thumbnail-Bilddatei wählen
                    <input type="file" accept="image/*" onChange={handleEnhancementFile} disabled={!canEnhance || enhancing || saving} />
                  </label>
                </div>
                <small className="thumbnailStudio__aiHint">
                  {requiresSupir ? (
                    <>SUPIR rekonstruiert das Bild generativ in mehreren Schritten und kann mehrere Minuten benötigen. Das Modell kann Details neu erzeugen; prüfe das Ergebnis sorgfältig. Benötigt ComfyUI-SUPIR, ein SUPIR-Checkpoint und ein SDXL-Modell in <code>models/checkpoints</code>. Im ComfyUI Manager nach <code>ComfyUI-SUPIR</code> suchen, installieren und danach ComfyUI neu starten. Für den ersten Versuch eignet sich <code>SUPIR-v0F</code> bei leichteren Schäden; <code>SUPIR-v0Q</code> restauriert stärker. Es wird lokal verarbeitet.</>
                  ) : enhancementMode === "deblur-upscale" ? (
                    <>NAFNet entfernt zuerst Bewegungsunschärfe mit der gewählten Stärke; anschließend verfeinert das Upscale-Modell Details. Ergebnis bleibt 1920×1080.</>
                  ) : enhancementMode === "deblur" ? (
                    <>Die NAFNet-Stärke mischt das Original mit dem entwackelten Bild. 0 % lässt es unverändert, 100 % nutzt die volle Rekonstruktion. Dafür müssen die NAFNet-Nodes in ComfyUI installiert sein.</>
                  ) : (
                    <>ComfyUI mit <code>--enable-cors-header {typeof window !== "undefined" ? window.location.origin : "https://beta.my1337.de"}</code> starten. Ein Modell wie 4x-UltraSharp muss in <code>models/upscale_models</code> liegen. Es schärft und vergrößert, entfernt aber keine starke Bewegungsunschärfe.</>
                  )}
                </small>
              </section>

              <div className="thumbnailStudio__captureActions">
                <button
                  type="button"
                  className="thumbnailStudio__generate"
                  onClick={generateSuggestions}
                  disabled={!canCapture || generating.active || saving}
                >
                  <span>{generationCounter}</span>
                  <div>
                    <strong>{generationTitle}</strong>
                    <small>30 Szenen · Schärfe · Licht · Kontrast · Vielfalt</small>
                  </div>
                </button>
                <div className="thumbnailStudio__aiGenerator">
                  <button
                    type="button"
                    className="thumbnailStudio__generateAi"
                    onClick={generateAiSuggestions}
                    disabled={!canCapture || generating.active || saving}
                  >
                    <span>{aiGenerationCounter}</span>
                    <div>
                      <strong>
                        {aiGenerationTitle}
                        <b>BETA</b>
                      </strong>
                      <small>
                        {(AI_SAMPLES_PER_BAND[aiMode] || 5) * 6} Szenen · NudeNet ·{" "}
                        {AI_MODES.find((mode) => mode.value === aiMode)?.hint}
                      </small>
                    </div>
                  </button>
                  <div
                    className="thumbnailStudio__aiModes"
                    role="group"
                    aria-label="KI-Modus für Thumbnail-Vorschläge"
                  >
                    {AI_MODES.map((mode) => (
                      <button
                        key={mode.value}
                        type="button"
                        aria-pressed={aiMode === mode.value}
                        className={aiMode === mode.value ? "is-active" : ""}
                        onClick={() => {
                          setAiMode(mode.value);
                          try {
                            window.localStorage.setItem(AI_MODE_STORAGE_KEY, mode.value);
                          } catch {
                            // Ohne Speicher bleibt die Auswahl nur für diese Sitzung.
                          }
                        }}
                        disabled={generating.active}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className="thumbnailStudio__capture"
                  onClick={handleSingleCapture}
                  disabled={!canCapture || generating.active || saving}
                >
                  Aktuellen Frame erfassen
                </button>
              </div>

              {error ? <div className="thumbnailStudio__message is-error">{error}</div> : null}
              {notice ? <div className="thumbnailStudio__message is-success">{notice}</div> : null}

              <div className="thumbnailStudio__selectionHeader">
                <div>
                  <span>03 / Auswahl</span>
                  <h3>Favorit festlegen</h3>
                </div>
                {lockedCandidateCount > 0 ? (
                  <span className="thumbnailStudio__lockedCount">
                    {lockedCandidateCount} gesperrt
                  </span>
                ) : null}
                {candidates.length ? (
                  <div className="thumbnailStudio__selectionActions">
                    <button
                      type="button"
                      className="thumbnailStudio__refreshCandidates"
                      onClick={generateSuggestions}
                      disabled={!canCapture || saving || generating.active}
                    >
                      {generationActionLabel}
                    </button>
                    <button
                      type="button"
                      onClick={clearUnlockedCandidates}
                      disabled={saving || generating.active}
                    >
                      Auswahl leeren
                    </button>
                  </div>
                ) : null}
              </div>

              {candidates.length ? (
                <div className="thumbnailStudio__candidates">
                  {candidates.map((candidate, index) => (
                    <div
                      key={candidate.id}
                      className={`thumbnailStudio__candidateCard${
                        candidate.locked ? " is-locked" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className={`thumbnailStudio__candidateSelect${
                          candidate.id === selectedCandidateId ? " is-active" : ""
                        }`}
                        onClick={() => setSelectedCandidateId(candidate.id)}
                      >
                        <img src={candidate.url} alt={`Thumbnail-Vorschlag ${index + 1}`} />
                        <span>{String(index + 1).padStart(2, "0")}</span>
                        <em>
                          {candidate.generator === "ai-deblur-upscale"
                            ? "ENTWACKELT + VERFEINERT"
                            : candidate.generator === "ai-supir"
                            ? "SUPIR RESTAURIERT"
                            : candidate.generator === "ai-deblur"
                            ? "KI ENTWACKELT"
                            : candidate.generator === "ai-enhance"
                            ? "KI AUFGEWERTET"
                            : candidate.generator === "ai"
                            ? candidate.ai?.mode === "both" && candidate.ai?.hasBothPerformers
                              ? "KI · BEIDE DARSTELLER"
                              : candidate.ai?.mode !== "both" && candidate.ai?.hasFullBody
                                ? "KI · GANZKÖRPER"
                                : candidate.ai?.hasFullyVisibleFace
                                ? "KI · GANZES GESICHT"
                                : "KI BETA"
                            : candidate.generator === "standard"
                              ? "STANDARD"
                              : "MANUELL"}
                        </em>
                        <small>{candidate.sourceLabel || formatTime(candidate.time)}</small>
                        <i>{candidate.id === selectedCandidateId ? "Ausgewählt" : "Wählen"}</i>
                      </button>
                      <div className="thumbnailStudio__candidateActions">
                        <button
                          type="button"
                          className="thumbnailStudio__candidateAction thumbnailStudio__candidateZoom"
                          onClick={() => setPreviewCandidateId(candidate.id)}
                          aria-label={`Thumbnail-Vorschlag ${index + 1} vergrößern`}
                          title="Groß ansehen"
                        >
                          ⛶
                        </button>
                        <button
                          type="button"
                          className={`thumbnailStudio__candidateAction thumbnailStudio__candidateLock${
                            candidate.locked ? " is-locked" : ""
                          }`}
                          onClick={() => toggleCandidateLock(candidate.id)}
                          aria-label={
                            candidate.locked
                              ? `Thumbnail-Vorschlag ${index + 1} entsperren`
                              : `Thumbnail-Vorschlag ${index + 1} sperren`
                          }
                          aria-pressed={candidate.locked}
                          title={candidate.locked ? "Gesperrt · anklicken zum Entsperren" : "Vorschlag sperren"}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            {candidate.locked ? (
                              <>
                                <rect x="5" y="10" width="14" height="11" rx="2" />
                                <path d="M8 10V7a4 4 0 0 1 8 0" />
                              </>
                            ) : (
                              <>
                                <rect x="5" y="10" width="14" height="11" rx="2" />
                                <path d="M8 10V7a4 4 0 0 1 7-2.6" />
                              </>
                            )}
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="thumbnailStudio__candidateAction thumbnailStudio__candidateSeek"
                          onClick={() => seekToCandidate(candidate)}
                          disabled={!videoReady}
                          aria-label={`Im Video zu ${formatTime(candidate.time)} springen`}
                          title={`Im Video zu ${formatTime(candidate.time)} springen`}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="10.5" cy="12" r="7.5" />
                            <path d="M10.5 8v4l2.8 1.8M16.5 4.5 20 4v3.5" />
                            <path d="M20 4 16 8" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="thumbnailStudio__candidateEmpty">
                  <span>✦</span>
                  <strong>Noch keine Frames erfasst</strong>
                  <small>Nutze die Automatik oder halte eine einzelne Szene fest.</small>
                </div>
              )}

              {selectedCandidate ? (
                <div className="thumbnailStudio__final">
                  <div
                    className={`thumbnailStudio__comparison${selectedMovie.thumbnail_url ? " has-old" : ""}`}
                    style={{ "--comparison-split": `${comparisonSplit}%` }}
                  >
                    <div className="thumbnailStudio__comparisonStage">
                      {selectedMovie.thumbnail_url ? (
                        <img
                          className="is-old"
                          src={selectedMovie.thumbnail_url}
                          alt="Altes Thumbnail links"
                        />
                      ) : (
                        <div className="thumbnailStudio__comparisonMissing">Kein altes Thumbnail gespeichert</div>
                      )}
                      <img
                        className="is-new"
                        src={selectedCandidate.url}
                        alt="Neues Thumbnail rechts"
                      />
                      <span className="thumbnailStudio__comparisonLabel is-old">ALT</span>
                      <span className="thumbnailStudio__comparisonLabel is-new">NEU</span>
                      <div className="thumbnailStudio__comparisonDivider" aria-hidden="true">
                        <span>↔</span>
                      </div>
                      <input
                        className="thumbnailStudio__comparisonRange"
                        type="range"
                        min="0"
                        max="100"
                        value={comparisonSplit}
                        onChange={(event) => setComparisonSplit(Number(event.target.value))}
                        aria-label="Vergleich zwischen altem und neuem Thumbnail verschieben"
                        aria-valuetext={`${100 - comparisonSplit}% alt links, ${comparisonSplit}% neu rechts`}
                      />
                    </div>
                  </div>
                  <div className="thumbnailStudio__saveBar">
                    <div>
                      <span>Bereit zum Speichern</span>
                      <strong>{selectedMovie.title}</strong>
                      <small>
                        {selectedCandidate.generator === "ai-deblur-upscale"
                          ? `NAFNet + Upscaling · ${selectedCandidate.sourceLabel || "Bild"}`
                          : selectedCandidate.generator === "ai-supir"
                          ? `SUPIR-Restaurierung · ${selectedCandidate.sourceLabel || "Bild"}`
                          : selectedCandidate.generator === "ai-deblur"
                          ? `NAFNet-Entwacklung · ${selectedCandidate.sourceLabel || "Bild"}`
                          : selectedCandidate.generator === "ai-enhance"
                          ? `KI-Aufwertung · ${selectedCandidate.sourceLabel || "Bild"}`
                          : `Frame bei ${formatTime(selectedCandidate.time)} · ${selectedCandidate.generator === "ai"
                          ? "KI Beta"
                          : selectedCandidate.generator === "standard"
                            ? "Standard"
                            : "Manuell"}`}
                      </small>
                    </div>
                    <button type="button" onClick={saveThumbnail} disabled={saving}>
                      {saving
                        ? "Thumbnail wird gespeichert…"
                        : embeddedMovie
                        ? selectedMovie.thumbnail_url
                          ? "Thumbnail ersetzen"
                          : "Thumbnail übernehmen"
                        : selectedMovie.thumbnail_url
                        ? "Thumbnail ersetzen"
                        : "Thumbnail speichern"}
                    </button>
                  </div>
                </div>
              ) : null}

              {!embeddedMovie ? (
                <div className="thumbnailStudio__editLink">
                  <span>Metadaten, Dateipfad oder bestehende URL ändern?</span>
                  <button type="button" onClick={() => onEditMovie?.(selectedMovie)}>
                    Film im Editor öffnen →
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="thumbnailStudio__empty">
              <strong>Kein Film ausgewählt</strong>
              <span>Wähle links einen Film aus dem Archiv.</span>
            </div>
          )}
        </div>
      </div>

      {previewCandidate || previewImage ? (
        <div
          className="thumbnailStudio__lightbox"
          role="dialog"
          aria-modal="true"
          aria-labelledby="thumbnail-preview-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setPreviewCandidateId(null);
              setPreviewImage(null);
            }
          }}
        >
          <div className="thumbnailStudio__lightboxPanel">
            <header>
              <div>
                <span>
                  {previewCandidate
                    ? `Detailansicht · ${String(previewCandidateNumber).padStart(2, "0")}/${String(candidates.length).padStart(2, "0")}`
                    : previewImage.label}
                </span>
                <h3 id="thumbnail-preview-title">
                  {selectedMovie?.title || "Thumbnail-Vorschlag"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewCandidateId(null);
                  setPreviewImage(null);
                }}
                aria-label="Detailansicht schließen"
              >
                ×
              </button>
            </header>

            <div className="thumbnailStudio__lightboxStage">
              {previewCandidate && candidates.length > 1 ? (
                <button
                  type="button"
                  className="is-previous"
                  onClick={() => stepPreview(-1)}
                  aria-label="Vorherigen Vorschlag anzeigen"
                >
                  ←
                </button>
              ) : null}
              <img
                src={previewCandidate?.url || previewImage.url}
                alt={previewCandidate
                  ? `Vergrößerter Thumbnail-Vorschlag ${previewCandidateNumber}`
                  : `Großansicht: ${previewImage.label}`}
              />
              {previewCandidate && candidates.length > 1 ? (
                <button
                  type="button"
                  className="is-next"
                  onClick={() => stepPreview(1)}
                  aria-label="Nächsten Vorschlag anzeigen"
                >
                  →
                </button>
              ) : null}
            </div>

            <footer>
              <div>
                <span>
                  {previewCandidate
                    ? `Frame bei ${formatTime(previewCandidate.time)}`
                    : previewImage.label}
                </span>
                <small>{previewCandidate && candidates.length > 1 ? "Pfeiltasten wechseln · Esc schließt" : "Esc schließt"}</small>
              </div>
              {previewCandidate ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCandidateId(previewCandidate.id);
                    setPreviewCandidateId(null);
                  }}
                >
                  {previewCandidate.id === selectedCandidateId
                    ? "Bereits ausgewählt"
                    : "Diesen Frame auswählen"}
                </button>
              ) : null}
            </footer>
          </div>
        </div>
      ) : null}
    </section>
  );
}
