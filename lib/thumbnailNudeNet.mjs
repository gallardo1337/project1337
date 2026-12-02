// NudeNet v3 (YOLOv8, 320n) – Vor- und Nachverarbeitung plus Thumbnail-Bewertung.
// Die Reihenfolge der Labels entspricht exakt den Klassen-Indizes des Modells.
export const NUDENET_LABELS = Object.freeze([
  "FEMALE_GENITALIA_COVERED",
  "FACE_FEMALE",
  "BUTTOCKS_EXPOSED",
  "FEMALE_BREAST_EXPOSED",
  "FEMALE_GENITALIA_EXPOSED",
  "MALE_BREAST_EXPOSED",
  "ANUS_EXPOSED",
  "FEET_EXPOSED",
  "BELLY_COVERED",
  "FEET_COVERED",
  "ARMPITS_COVERED",
  "ARMPITS_EXPOSED",
  "FACE_MALE",
  "BELLY_EXPOSED",
  "MALE_GENITALIA_EXPOSED",
  "ANUS_COVERED",
  "FEMALE_BREAST_COVERED",
  "BUTTOCKS_COVERED",
]);

export const NUDENET_INPUT_SIZE = 320;
export const NUDENET_SCORE_THRESHOLD = 0.25;
export const NUDENET_IOU_THRESHOLD = 0.45;

// Wie stark ein Körperbereich zu "Körper sichtbar" beiträgt.
export const NUDENET_BODY_WEIGHTS = Object.freeze({
  FEMALE_BREAST_EXPOSED: 1,
  FEMALE_GENITALIA_EXPOSED: 1,
  BUTTOCKS_EXPOSED: 0.9,
  MALE_GENITALIA_EXPOSED: 0.7,
  ANUS_EXPOSED: 0.6,
  FEMALE_BREAST_COVERED: 0.55,
  BELLY_EXPOSED: 0.5,
  BUTTOCKS_COVERED: 0.45,
  FEMALE_GENITALIA_COVERED: 0.4,
  BELLY_COVERED: 0.25,
  MALE_BREAST_EXPOSED: 0.15,
  ANUS_COVERED: 0.15,
  ARMPITS_EXPOSED: 0.1,
  FEET_EXPOSED: 0.1,
  ARMPITS_COVERED: 0.05,
  FEET_COVERED: 0.05,
});

const FACE_FRAME_MARGIN = 0.02;
const MIN_FACE_WIDTH = 0.045;
const MIN_FACE_HEIGHT = 0.07;
const MIN_FULL_FACE_CONFIDENCE = 0.45;
// Partnergesichter (oft im Profil oder teilweise verdeckt) erkennt NudeNet
// etwas unsicherer, daher eine leicht niedrigere Schwelle.
const MIN_PARTNER_FACE_CONFIDENCE = 0.32;
// Partnergesichter sind oft kleiner (im Hintergrund, im Profil).
const MIN_PARTNER_FACE_WIDTH = 0.03;
const MIN_PARTNER_FACE_HEIGHT = 0.05;
const PARTNER_FACE_FRAME_MARGIN = 0.01;
// Ab dieser Sicherheit gilt ein zweites Gesicht als "erkannt", auch wenn es
// angeschnitten oder klein ist.
const PARTNER_FACE_HINT = 0.25;
const MALE_BODY_LABELS = new Set(["MALE_GENITALIA_EXPOSED", "MALE_BREAST_EXPOSED"]);
const BODY_SATURATION = 1.8;

const clamp = (value, minimum = 0, maximum = 1) =>
  Math.min(maximum, Math.max(minimum, Number(value) || 0));

/**
 * Platzierung eines Frames im quadratischen Modell-Eingang. NudeNet füllt wie
 * das Original rechts/unten mit Schwarz auf, statt zu zentrieren.
 */
export function getNudeNetLetterbox(sourceWidth, sourceHeight, inputSize = NUDENET_INPUT_SIZE) {
  const width = Number(sourceWidth);
  const height = Number(sourceHeight);
  if (!(width > 0) || !(height > 0)) {
    return { contentWidth: inputSize, contentHeight: inputSize };
  }
  const scale = inputSize / Math.max(width, height);
  return {
    contentWidth: Math.max(1, Math.round(width * scale)),
    contentHeight: Math.max(1, Math.round(height * scale)),
  };
}

/** RGBA-Pixel (ImageData.data) → Float32 NCHW, RGB, 0..1. */
export function createNudeNetInput(rgba, inputSize = NUDENET_INPUT_SIZE) {
  const pixelCount = inputSize * inputSize;
  if (!rgba || rgba.length < pixelCount * 4) {
    throw new Error("NudeNet-Eingabe hat die falsche Größe.");
  }
  const tensor = new Float32Array(pixelCount * 3);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const source = pixel * 4;
    tensor[pixel] = rgba[source] / 255;
    tensor[pixelCount + pixel] = rgba[source + 1] / 255;
    tensor[pixelCount * 2 + pixel] = rgba[source + 2] / 255;
  }
  return tensor;
}

function intersectionOverUnion(left, right) {
  const x1 = Math.max(left.x, right.x);
  const y1 = Math.max(left.y, right.y);
  const x2 = Math.min(left.x + left.width, right.x + right.width);
  const y2 = Math.min(left.y + left.height, right.y + right.height);
  const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = left.width * left.height + right.width * right.height - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * YOLOv8-Ausgabe ([1, 4 + Klassen, Anker] oder transponiert) → Detektionen,
 * normalisiert auf 0..1 relativ zum eigentlichen Bildinhalt.
 */
export function decodeNudeNetOutput(
  data,
  dims,
  {
    contentWidth = NUDENET_INPUT_SIZE,
    contentHeight = NUDENET_INPUT_SIZE,
    scoreThreshold = NUDENET_SCORE_THRESHOLD,
    iouThreshold = NUDENET_IOU_THRESHOLD,
    labels = NUDENET_LABELS,
  } = {}
) {
  const valuesPerAnchor = 4 + labels.length;
  const [, first, second] = dims || [];
  let anchorCount;
  let read;

  if (first === valuesPerAnchor) {
    anchorCount = second;
    read = (anchor, value) => data[value * anchorCount + anchor];
  } else if (second === valuesPerAnchor) {
    anchorCount = first;
    read = (anchor, value) => data[anchor * valuesPerAnchor + value];
  } else {
    throw new Error("Unerwartetes NudeNet-Ausgabeformat.");
  }

  const candidates = [];
  for (let anchor = 0; anchor < anchorCount; anchor += 1) {
    let bestClass = -1;
    let bestScore = 0;
    for (let classIndex = 0; classIndex < labels.length; classIndex += 1) {
      const score = read(anchor, 4 + classIndex);
      if (score > bestScore) {
        bestScore = score;
        bestClass = classIndex;
      }
    }
    if (bestClass < 0 || bestScore < scoreThreshold) continue;

    const centerX = read(anchor, 0);
    const centerY = read(anchor, 1);
    const boxWidth = read(anchor, 2);
    const boxHeight = read(anchor, 3);
    const left = clamp((centerX - boxWidth / 2) / contentWidth);
    const top = clamp((centerY - boxHeight / 2) / contentHeight);
    const right = clamp((centerX + boxWidth / 2) / contentWidth);
    const bottom = clamp((centerY + boxHeight / 2) / contentHeight);
    if (right <= left || bottom <= top) continue;

    candidates.push({
      label: labels[bestClass],
      score: bestScore,
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    });
  }

  candidates.sort((left, right) => right.score - left.score);
  const kept = [];
  for (const candidate of candidates) {
    const overlaps = kept.some(
      (existing) =>
        existing.label === candidate.label &&
        intersectionOverUnion(existing, candidate) > iouThreshold
    );
    if (!overlaps) kept.push(candidate);
  }
  return kept;
}

function edgeMargin(box) {
  return Math.min(box.x, box.y, 1 - (box.x + box.width), 1 - (box.y + box.height));
}

function centerScore(box) {
  const distance = Math.hypot(
    box.x + box.width / 2 - 0.5,
    (box.y + box.height / 2 - 0.5) * 0.8
  );
  return clamp(1 - distance / 0.58);
}

function scoreFace(face, partner = false) {
  const area = face.width * face.height;
  const fullyVisible = partner
    ? face.score >= MIN_PARTNER_FACE_CONFIDENCE &&
      edgeMargin(face) >= PARTNER_FACE_FRAME_MARGIN &&
      face.width >= MIN_PARTNER_FACE_WIDTH &&
      face.height >= MIN_PARTNER_FACE_HEIGHT
    : face.score >= MIN_FULL_FACE_CONFIDENCE &&
      edgeMargin(face) >= FACE_FRAME_MARGIN &&
      face.width >= MIN_FACE_WIDTH &&
      face.height >= MIN_FACE_HEIGHT;
  // ~1,2 % der Bildfläche reicht für ein erkennbares Gesicht; sehr große
  // Gesichter (Close-ups) verdrängen den Körper und werden leicht abgewertet.
  const sizeScore = clamp(
    clamp(area / 0.012) - (area > 0.18 ? clamp((area - 0.18) / 0.3) * 0.5 : 0)
  );
  const edgeScore = clamp(edgeMargin(face) / 0.04);
  return {
    fullyVisible,
    visibility: clamp(
      face.score * (sizeScore * 0.5 + edgeScore * 0.3 + centerScore(face) * 0.2)
    ),
  };
}

function unionBox(boxes) {
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export const NUDENET_MODES = Object.freeze({
  FULLBODY: "fullbody",
  BOTH: "both",
});

// Körperzonen für den Ganzkörper-Modus: je mehr Zonen der Darstellerin
// vollständig im Bild sind, desto eher ist der ganze Körper zu sehen.
const FULLBODY_ZONES = Object.freeze([
  {
    weight: 0.3,
    labels: ["FEMALE_BREAST_EXPOSED", "FEMALE_BREAST_COVERED", "ARMPITS_EXPOSED", "ARMPITS_COVERED"],
  },
  { weight: 0.2, labels: ["BELLY_EXPOSED", "BELLY_COVERED"] },
  {
    weight: 0.3,
    labels: [
      "FEMALE_GENITALIA_EXPOSED",
      "FEMALE_GENITALIA_COVERED",
      "BUTTOCKS_EXPOSED",
      "BUTTOCKS_COVERED",
    ],
  },
  { weight: 0.2, labels: ["FEET_EXPOSED", "FEET_COVERED"] },
]);
const FULLBODY_ZONE_MIN = 0.35;

/**
 * Bewertet einen Frame in einem von zwei Modi:
 * - "fullbody": vollständiges Frauengesicht und möglichst der ganze Körper
 *   (Oberkörper, Bauch, Unterkörper, Füße) vollständig im Bild.
 * - "both": Frauengesicht plus ein zweites Gesicht (Partner oder zweite
 *   Darstellerin), dazu sichtbare Körperbereiche.
 */
export function scoreNudeNetFrame({
  technicalScore,
  detections = [],
  mode = NUDENET_MODES.FULLBODY,
}) {
  const femaleFaces = detections.filter((item) => item.label === "FACE_FEMALE");
  const maleFaces = detections.filter((item) => item.label === "FACE_MALE");
  const byVisibility = (left, right) => right.visibility - left.visibility;
  const scoredFemale = femaleFaces.map((face) => scoreFace(face)).sort(byVisibility);
  const scoredMale = maleFaces.map((face) => scoreFace(face, true)).sort(byVisibility);
  const secondFemale = femaleFaces.map((face) => scoreFace(face, true)).sort(byVisibility)[1];

  const bestFemale = scoredFemale[0]?.visibility || 0;
  const bestMale = scoredMale[0]?.visibility || 0;
  const faceScore = clamp(Math.max(bestFemale, bestMale * 0.4));
  const fullyVisibleFaceCount = scoredFemale.filter((face) => face.fullyVisible).length;
  const hasFullyVisibleFace = fullyVisibleFaceCount > 0;

  // Pro Körperbereich zählt nur die sicherste Detektion; angeschnittene
  // Bereiche am Bildrand zählen halb.
  const bestByLabel = new Map();
  const bodyParts = detections.filter((item) => NUDENET_BODY_WEIGHTS[item.label]);
  const confidenceByLabel = new Map();
  for (const part of bodyParts) {
    const inFrame = edgeMargin(part) >= 0.01 ? 1 : 0.5;
    const value = NUDENET_BODY_WEIGHTS[part.label] * part.score * inFrame;
    if (value > (bestByLabel.get(part.label) || 0)) bestByLabel.set(part.label, value);
    const confidence = part.score * inFrame;
    if (confidence > (confidenceByLabel.get(part.label) || 0)) {
      confidenceByLabel.set(part.label, confidence);
    }
  }
  const bodyTotal = [...bestByLabel.values()].reduce((sum, value) => sum + value, 0);
  const bodyScore = clamp(bodyTotal / BODY_SATURATION);

  // Ganzkörper: Abdeckung der vier Körperzonen.
  const zoneValues = FULLBODY_ZONES.map((zone) =>
    Math.max(0, ...zone.labels.map((label) => confidenceByLabel.get(label) || 0))
  );
  const coverageScore = clamp(
    FULLBODY_ZONES.reduce((sum, zone, index) => sum + zone.weight * zoneValues[index], 0) / 0.8
  );
  const visibleZones = zoneValues.filter((value) => value >= FULLBODY_ZONE_MIN).length;
  const hasLowerBody = zoneValues[2] >= FULLBODY_ZONE_MIN || zoneValues[3] >= FULLBODY_ZONE_MIN;
  const hasFullBody = hasFullyVisibleFace && visibleZones >= 3 && hasLowerBody;

  // Zweite Person: bevorzugt ein Gesicht (männlich oder zweite Darstellerin),
  // ein sichtbarer männlicher Körper zählt nur als schwacher Hinweis.
  const partnerFaceScore = Math.max(bestMale, secondFemale?.visibility || 0);
  const maleBodyEvidence = Math.max(
    0,
    ...detections.filter((item) => MALE_BODY_LABELS.has(item.label)).map((item) => item.score)
  );
  const partnerScore = clamp(
    bestFemale > 0 ? Math.max(partnerFaceScore, maleBodyEvidence * 0.35) : 0
  );
  const hasBothPerformers =
    hasFullyVisibleFace &&
    (scoredMale.some((face) => face.fullyVisible) || secondFemale?.fullyVisible === true);
  // Zweites Gesicht zumindest erkannt (evtl. klein oder angeschnitten).
  const hasPartnerFace =
    hasFullyVisibleFace &&
    (maleFaces.some((face) => face.score >= PARTNER_FACE_HINT) ||
      femaleFaces.filter((face) => face.score >= PARTNER_FACE_HINT).length >= 2);

  const isBothMode = mode === NUDENET_MODES.BOTH;
  const subjectScore = isBothMode
    ? clamp(
        faceScore * 0.2 +
          partnerScore * 0.35 +
          bodyScore * 0.15 +
          Math.min(faceScore, partnerScore) * 0.3
      )
    : clamp(
        faceScore * 0.35 +
          coverageScore * 0.35 +
          bodyScore * 0.15 +
          Math.min(faceScore, coverageScore) * 0.25
      );

  // Der Bildausschnitt soll die relevanten Gesichter und Körperbereiche
  // vollständig enthalten.
  const femaleBody = bodyParts.filter(
    (part) => !MALE_BODY_LABELS.has(part.label) && NUDENET_BODY_WEIGHTS[part.label] >= 0.1
  );
  const relevant = isBothMode
    ? [
        ...femaleFaces.filter((face) => face.score >= MIN_PARTNER_FACE_CONFIDENCE),
        ...maleFaces.filter((face) => face.score >= MIN_PARTNER_FACE_CONFIDENCE),
        ...bodyParts.filter((part) => NUDENET_BODY_WEIGHTS[part.label] >= 0.4),
      ]
    : [
        ...femaleFaces.filter((face) => face.score >= MIN_FULL_FACE_CONFIDENCE),
        ...femaleBody.filter((part) => part.score >= FULLBODY_ZONE_MIN),
      ];
  const focus = unionBox(relevant);
  const framingScore = focus
    ? clamp(clamp(edgeMargin(focus) / 0.03) * 0.55 + centerScore(focus) * 0.45)
    : 0.2;

  const normalizedTechnicalScore = clamp(technicalScore);
  let score = isBothMode
    ? normalizedTechnicalScore * 0.3 + subjectScore * 0.5 + framingScore * 0.2
    : normalizedTechnicalScore * 0.4 + subjectScore * 0.4 + framingScore * 0.2;
  // Ohne zweites Gesicht ist ein Frame im Beide-Modus klar zweite Wahl.
  if (isBothMode && !hasBothPerformers) score *= hasPartnerFace ? 0.85 : 0.65;

  return {
    mode: isBothMode ? NUDENET_MODES.BOTH : NUDENET_MODES.FULLBODY,
    score,
    technicalScore: normalizedTechnicalScore,
    subjectScore,
    framingScore,
    faceScore,
    partnerScore,
    bodyScore,
    coverageScore,
    faceCount: femaleFaces.length + maleFaces.length,
    fullyVisibleFaceCount,
    hasFullyVisibleFace,
    hasFullBody,
    hasBothPerformers,
    hasPartnerFace,
    bodyPartCount: bestByLabel.size,
    labels: [...new Set(detections.map((item) => item.label))],
  };
}

