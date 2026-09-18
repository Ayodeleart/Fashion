"use client";

// Pose detection now runs server-side (pose-service/, Python MediaPipe,
// deployed on Render) instead of in-browser via @mediapipe/tasks-vision.
// The WASM build was unreliable in production; server-side Python
// MediaPipe is the same landmark model in a far more mature runtime,
// and is what TailorFit (github.com/krisgarg25/Tailor_ai_model) itself
// runs at inference.

import type { PoseCapture } from "./types";

const POSE_API_URL = process.env.NEXT_PUBLIC_POSE_API_URL;

export class PoseDetectionError extends Error {}

export async function detectPose(imageBlob: Blob): Promise<PoseCapture> {
  if (!POSE_API_URL) {
    throw new PoseDetectionError("Measurement service isn't configured yet.");
  }

  const form = new FormData();
  form.append("image", imageBlob, "photo.jpg");

  let res: Response;
  try {
    res = await fetch(`${POSE_API_URL}/detect-pose`, { method: "POST", body: form });
  } catch {
    throw new PoseDetectionError("Couldn't reach the measurement service — check your connection and try again.");
  }

  if (!res.ok) {
    let message = "Couldn't detect a person in that photo — make sure your full body is visible.";
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") message = data.detail;
    } catch {
      // fall through to default message
    }
    throw new PoseDetectionError(message);
  }

  const data = await res.json();
  return { landmarks: data.landmarks, imgWidth: data.imgWidth, imgHeight: data.imgHeight };
}

/** Pings the service so a cold Render instance is warm by the time the user finishes capturing both photos. */
export function warmUpPoseDetector() {
  if (!POSE_API_URL) return;
  void fetch(`${POSE_API_URL}/health`).catch(() => {
    // swallowed — a real detectPose() call will surface any real failure
  });
}
