"use client";

// Runs BlazePose (MediaPipe Pose Landmarker) client-side, in-browser, on a
// captured photo. This is what turns a photo into the PoseCapture object
// the rest of lib/measurement/ already knows how to consume — nothing
// here does any measuring itself.
//
// Reference: TailorFit (github.com/krisgarg25/Tailor_ai_model) uses the
// same MediaPipe Pose landmarks as its feature extractor precisely
// because it's robust to clothing/lighting noise and needs no GPU —
// that's what justifies doing detection on-device here instead of
// shipping the photo to a server.

import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { PoseCapture } from "./types";

const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";

let landmarkerPromise: Promise<PoseLandmarker> | null = null;

function getLandmarker(): Promise<PoseLandmarker> {
  if (!landmarkerPromise) {
    // CPU delegate, not GPU: the GPU delegate for tasks-vision has known
    // reliability gaps on iOS Safari/WebKit, and this app's users are
    // disproportionately on iPhone. CPU is slower per-frame but this is a
    // single still-image detection, not live video, so the difference is
    // not user-visible.
    landmarkerPromise = FilesetResolver.forVisionTasks(WASM_BASE).then((fileset) =>
      PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
        runningMode: "IMAGE",
        numPoses: 1,
      })
    );
  }
  return landmarkerPromise;
}

/** Kick off the (~few MB) model download early, e.g. when the capture screen mounts, so it's warm by the time the user has both photos. */
export function warmUpPoseDetector() {
  void getLandmarker().catch(() => {
    // Swallowed on purpose — a real capture attempt will surface the
    // failure through detectPose() with a user-facing message.
  });
}

export class PoseDetectionError extends Error {}

/** Runs pose detection on a decoded <img>. Throws PoseDetectionError if the model can't load or no person is found. */
export async function detectPose(img: HTMLImageElement): Promise<PoseCapture> {
  let landmarker: PoseLandmarker;
  try {
    landmarker = await getLandmarker();
  } catch {
    throw new PoseDetectionError("Couldn't load the measurement model — check your connection and try again.");
  }

  const result = landmarker.detect(img);
  const landmarks = result.landmarks?.[0];
  if (!landmarks || landmarks.length === 0) {
    throw new PoseDetectionError("Couldn't detect a person in that photo — make sure your full body is visible against a plain background.");
  }

  return {
    landmarks: landmarks.map((l) => ({ x: l.x, y: l.y, z: l.z, visibility: l.visibility })),
    imgWidth: img.naturalWidth,
    imgHeight: img.naturalHeight,
  };
}
