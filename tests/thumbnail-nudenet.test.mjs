import assert from "node:assert/strict";
import test from "node:test";

import {
  createNudeNetInput,
  decodeNudeNetOutput,
  getNudeNetLetterbox,
  NUDENET_LABELS,
  scoreNudeNetFrame,
} from "../lib/thumbnailNudeNet.mjs";

const CLASS_COUNT = NUDENET_LABELS.length;

// Baut eine YOLOv8-Ausgabe im Format [1, 4 + Klassen, Anker].
function yoloOutput(anchors) {
  const values = 4 + CLASS_COUNT;
  const data = new Float32Array(values * anchors.length);
  anchors.forEach(({ box, label, score }, anchor) => {
    box.forEach((value, index) => {
      data[index * anchors.length + anchor] = value;
    });
    const classIndex = NUDENET_LABELS.indexOf(label);
    data[(4 + classIndex) * anchors.length + anchor] = score;
  });
  return { data, dims: [1, values, anchors.length] };
}

function detection(label, { x = 0.4, y = 0.3, width = 0.12, height = 0.16, score = 0.8 } = {}) {
  return { label, score, x, y, width, height };
}

test("Labels entsprechen den 18 NudeNet-v3-Klassen in Modellreihenfolge", () => {
  assert.equal(CLASS_COUNT, 18);
  assert.equal(NUDENET_LABELS[1], "FACE_FEMALE");
  assert.equal(NUDENET_LABELS[12], "FACE_MALE");
  assert.equal(NUDENET_LABELS[17], "BUTTOCKS_COVERED");
});

test("Letterbox platziert 16:9-Frames oben links im 320er-Quadrat", () => {
  assert.deepEqual(getNudeNetLetterbox(1920, 1080), { contentWidth: 320, contentHeight: 180 });
  assert.deepEqual(getNudeNetLetterbox(1080, 1920), { contentWidth: 180, contentHeight: 320 });
});

test("Eingabe wird als RGB-NCHW zwischen 0 und 1 erzeugt", () => {
  const rgba = new Uint8ClampedArray([255, 0, 51, 255, 0, 255, 102, 255, 0, 0, 0, 255, 0, 0, 0, 255]);
  const tensor = createNudeNetInput(rgba, 2);
  assert.equal(tensor.length, 12);
  assert.equal(tensor[0], 1);
  assert.equal(tensor[4 + 1], 1);
  assert.ok(Math.abs(tensor[8] - 0.2) < 1e-6);
  assert.ok(Math.abs(tensor[9] - 0.4) < 1e-6);
  assert.throws(() => createNudeNetInput(new Uint8ClampedArray(4), 2));
});

test("Ausgabe wird dekodiert, auf den Bildinhalt normalisiert und per NMS bereinigt", () => {
  const { data, dims } = yoloOutput([
    { box: [160, 90, 32, 36], label: "FACE_FEMALE", score: 0.9 },
    { box: [162, 91, 32, 36], label: "FACE_FEMALE", score: 0.6 },
    { box: [100, 120, 40, 30], label: "FEMALE_BREAST_EXPOSED", score: 0.7 },
    { box: [50, 50, 10, 10], label: "FEET_EXPOSED", score: 0.1 },
  ]);
  const detections = decodeNudeNetOutput(data, dims, { contentWidth: 320, contentHeight: 180 });

  assert.equal(detections.length, 2);
  const face = detections.find((item) => item.label === "FACE_FEMALE");
  assert.equal(face.score, data[(4 + 1) * 4 + 0]);
  assert.ok(Math.abs(face.x - 0.45) < 1e-6);
  assert.ok(Math.abs(face.y - 0.4) < 1e-6);
  assert.ok(Math.abs(face.height - 0.2) < 1e-6);
});

test("Transponierte Ausgabe [1, Anker, 4 + Klassen] wird ebenfalls gelesen", () => {
  const values = 4 + CLASS_COUNT;
  const data = new Float32Array(values);
  data.set([160, 160, 64, 64]);
  data[4 + NUDENET_LABELS.indexOf("FACE_MALE")] = 0.8;
  const [face] = decodeNudeNetOutput(data, [1, 1, values]);
  assert.equal(face.label, "FACE_MALE");
  assert.ok(Math.abs(face.width - 0.2) < 1e-6);
  assert.throws(() => decodeNudeNetOutput(data, [1, 5, 5]));
});

test("Gesicht + Körper schlägt nur Gesicht und nur Körper", () => {
  const face = detection("FACE_FEMALE", { x: 0.42, y: 0.15, width: 0.12, height: 0.18 });
  const body = [
    detection("FEMALE_BREAST_EXPOSED", { x: 0.38, y: 0.4, width: 0.22, height: 0.15 }),
    detection("BELLY_EXPOSED", { x: 0.4, y: 0.55, width: 0.18, height: 0.12 }),
  ];
  const both = scoreNudeNetFrame({ technicalScore: 0.7, detections: [face, ...body] });
  const onlyFace = scoreNudeNetFrame({ technicalScore: 0.7, detections: [face] });
  const onlyBody = scoreNudeNetFrame({ technicalScore: 0.7, detections: body });
  const nothing = scoreNudeNetFrame({ technicalScore: 0.7, detections: [] });

  assert.ok(both.score > onlyFace.score);
  assert.ok(both.score > onlyBody.score);
  assert.ok(onlyFace.score > nothing.score);
  assert.ok(onlyBody.score > nothing.score);
  assert.equal(both.hasFullyVisibleFace, true);
  assert.equal(both.bodyPartCount, 2);
  assert.equal(onlyBody.hasFullyVisibleFace, false);
});

test("Angeschnittene, winzige oder unsichere Gesichter gelten nicht als vollständig", () => {
  const cut = scoreNudeNetFrame({
    technicalScore: 0.7,
    detections: [detection("FACE_FEMALE", { x: 0.9, width: 0.1 })],
  });
  const tiny = scoreNudeNetFrame({
    technicalScore: 0.7,
    detections: [detection("FACE_FEMALE", { width: 0.02, height: 0.03 })],
  });
  const unsure = scoreNudeNetFrame({
    technicalScore: 0.7,
    detections: [detection("FACE_FEMALE", { score: 0.3 })],
  });
  assert.equal(cut.hasFullyVisibleFace, false);
  assert.equal(tiny.hasFullyVisibleFace, false);
  assert.equal(unsure.hasFullyVisibleFace, false);
});

test("Männliche Gesichter zählen deutlich weniger als weibliche", () => {
  const female = scoreNudeNetFrame({ technicalScore: 0.7, detections: [detection("FACE_FEMALE")] });
  const male = scoreNudeNetFrame({ technicalScore: 0.7, detections: [detection("FACE_MALE")] });
  assert.ok(female.faceScore > male.faceScore * 2);
  assert.equal(male.hasFullyVisibleFace, false);
});

test("Am Bildrand angeschnittene Körperbereiche zählen weniger", () => {
  const inside = scoreNudeNetFrame({
    technicalScore: 0.7,
    detections: [detection("BUTTOCKS_EXPOSED", { x: 0.4, y: 0.5, width: 0.2, height: 0.2 })],
  });
  const cut = scoreNudeNetFrame({
    technicalScore: 0.7,
    detections: [detection("BUTTOCKS_EXPOSED", { x: 0.4, y: 0.8, width: 0.2, height: 0.2 })],
  });
  assert.ok(inside.bodyScore > cut.bodyScore);
});

test("Technische Qualität bleibt der wichtigste Einzelfaktor", () => {
  const detections = [detection("FACE_FEMALE"), detection("FEMALE_BREAST_EXPOSED", { y: 0.5 })];
  const sharp = scoreNudeNetFrame({ technicalScore: 0.9, detections });
  const blurry = scoreNudeNetFrame({ technicalScore: 0.1, detections });
  assert.ok(sharp.score - blurry.score > 0.3);
  assert.equal(scoreNudeNetFrame({ technicalScore: -2 }).technicalScore, 0);
});
