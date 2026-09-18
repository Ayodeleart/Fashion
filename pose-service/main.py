"""
Pose detection service for the AI measurements feature.

Runs server-side Python MediaPipe (the same landmark model TailorFit
trains against: github.com/krisgarg25/Tailor_ai_model) instead of the
browser WASM build (@mediapipe/tasks-vision), which was unreliable in
production. Returns raw landmarks only — the actual measurement math
(height calibration, per-shape depth ratios, ellipse circumference)
stays in the Next.js app's lib/measurement/, unchanged, since it
already implements the same approach TailorFit's feature extractor
uses.
"""

import io

import mediapipe as mp
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image

app = FastAPI(title="Fashion Pose Detection Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten to the PWA's real origin once deployed
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)

mp_pose = mp.solutions.pose
# static_image_mode=True: each call is an independent photo, not a video
# stream. model_complexity=1: good accuracy/speed tradeoff for a single
# still image on Render's free CPU tier.
_pose = mp_pose.Pose(
    static_image_mode=True,
    model_complexity=1,
    min_detection_confidence=0.5,
)


@app.post("/detect-pose")
async def detect_pose(image: UploadFile = File(...)):
    try:
        raw = await image.read()
        img = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception:
        raise HTTPException(400, "Couldn't read that image.")

    result = _pose.process(np.array(img))

    if not result.pose_landmarks:
        raise HTTPException(
            422,
            "Couldn't detect a person in that photo — make sure your full "
            "body is visible against a plain background.",
        )

    landmarks = [
        {"x": lm.x, "y": lm.y, "z": lm.z, "visibility": lm.visibility}
        for lm in result.pose_landmarks.landmark
    ]

    return {"landmarks": landmarks, "imgWidth": img.width, "imgHeight": img.height}


@app.get("/health")
async def health():
    return {"status": "ok"}
