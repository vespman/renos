"""Automatic household-object pseudo-labeling with Grounding DINO + SAM 3."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

import cv2
import torch
from PIL import Image
from transformers import (
    AutoModelForZeroShotObjectDetection,
    AutoProcessor,
    SamModel,
    SamProcessor,
)

DEFAULT_PROMPTS = (
    "window. door. wall. cabinet. countertop. sink. stove. oven. refrigerator. "
    "table. chair. sofa. lamp. television. bed. shelf. appliance."
)
DEFAULT_COACH = {
    "schemaVersion": 1,
    "name": "renos-local-home-coach",
    "private": True,
    "storage": "local-only",
    "objective": "Coach automatic household-object labels for local SLAM/AR mapping.",
    "prompts": DEFAULT_PROMPTS,
    "quality": {
        "minDetectionScore": 0.25,
        "minMaskAreaPixels": 25,
        "maxObjectsPerFrame": 64,
    },
    "rules": [
        "Prefer temporally stable labels over isolated detections.",
        "Reject tiny masks and low-confidence boxes.",
        "Keep camera frames, labels, and run metrics on the local workstation.",
        "Do not upload frames, masks, prompts, or coaching history.",
    ],
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, default=Path("training/kitchen-video"))
    parser.add_argument("--output-dir", type=Path, default=Path("training/pseudo-labels"))
    parser.add_argument("--max-frames", type=int, default=5)
    parser.add_argument("--sample-every", type=int, default=10)
    parser.add_argument("--prompts", default=DEFAULT_PROMPTS)
    parser.add_argument("--dino-model", default="IDEA-Research/grounding-dino-tiny")
    parser.add_argument("--sam-model", default="facebook/sam-vit-base")
    parser.add_argument("--coach-config", type=Path, default=Path("training/private-coaching/skill.json"))
    return parser.parse_args()


def device() -> torch.device:
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def read_frames(video_path: Path, sample_every: int, max_frames: int):
    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")
    frame_index = 0
    yielded = 0
    try:
        while yielded < max_frames:
            ok, frame = capture.read()
            if not ok:
                break
            if frame_index % sample_every == 0:
                yield frame_index, Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                yielded += 1
            frame_index += 1
    finally:
        capture.release()


def rle(mask) -> list[int]:
    flat = mask.astype("uint8").flatten()
    counts: list[int] = []
    current = 0
    run = 0
    for value in flat:
        if int(value) != current:
            counts.append(run)
            current = int(value)
            run = 0
        run += 1
    counts.append(run)
    return counts


def load_coach(path: Path) -> dict:
    if path.exists():
        coach = json.loads(path.read_text(encoding="utf-8"))
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        coach = DEFAULT_COACH.copy()
        path.write_text(json.dumps(coach, indent=2) + "\n", encoding="utf-8")
    if coach.get("private") is not True or coach.get("storage") != "local-only":
        raise RuntimeError(f"Coaching profile must remain private and local-only: {path}")
    return coach


def detect(dino_processor, dino_model, image: Image.Image, prompts: str, target_device):
    inputs = dino_processor(images=image, text=prompts, return_tensors="pt").to(target_device)
    with torch.inference_mode():
        outputs = dino_model(**inputs)
    return dino_processor.post_process_grounded_object_detection(
        outputs,
        inputs.input_ids,
        threshold=0.25,
        text_threshold=0.2,
        target_sizes=[image.size[::-1]],
    )[0]


def segment(sam_processor, sam_model, image: Image.Image, boxes, target_device):
    if not boxes:
        return []
    inputs = sam_processor(
        images=image,
        input_boxes=[boxes],
        return_tensors="pt",
    ).to(target_device)
    with torch.inference_mode():
        outputs = sam_model(**inputs)
    processed = sam_processor.post_process_masks(
        outputs.pred_masks.cpu(),
        inputs["original_sizes"].cpu(),
        inputs["reshaped_input_sizes"].cpu(),
    )[0]
    scores = outputs.iou_scores[0].detach().cpu()
    selected = []
    for index in range(len(boxes)):
        masks = processed[index]
        best = int(scores[index].argmax()) if scores.ndim > 1 else 0
        selected.append((masks[best] > 0).numpy())
    return {"masks": selected}


def run(args: argparse.Namespace) -> dict:
    target_device = device()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    coach = load_coach(args.coach_config)
    quality = coach["quality"]
    dino_processor = AutoProcessor.from_pretrained(args.dino_model)
    dino_model = AutoModelForZeroShotObjectDetection.from_pretrained(args.dino_model).to(target_device)
    sam_processor = SamProcessor.from_pretrained(args.sam_model)
    sam_model = SamModel.from_pretrained(args.sam_model).to(target_device)
    annotations = {
        "pipeline": {
            "detector": args.dino_model,
            "segmenter": args.sam_model,
            "device": str(target_device),
            "prompts": args.prompts,
            "manual_labels": False,
        },
        "videos": [],
    }
    for video_path in sorted(args.input_dir.glob("*.mp4")):
        video_record = {"video": video_path.name, "frames": []}
        for frame_index, image in read_frames(video_path, args.sample_every, args.max_frames):
            detections = detect(dino_processor, dino_model, image, args.prompts, target_device)
            boxes = [list(map(float, box.tolist())) for box in detections["boxes"]]
            masks = segment(sam_processor, sam_model, image, boxes, target_device)
            objects = []
            for index, box in enumerate(boxes):
                mask = masks["masks"][index] if index < len(masks["masks"]) else None
                score = float(detections["scores"][index])
                if mask is not None and (score < quality["minDetectionScore"] or int(mask.sum()) < quality["minMaskAreaPixels"]):
                    continue
                objects.append({
                    "label": str(detections["labels"][index]),
                    "score": score,
                    "box_xyxy": box,
                    "mask": {"size": list(mask.shape), "counts": rle(mask)} if mask is not None else None,
                })
            objects = sorted(objects, key=lambda item: item["score"], reverse=True)[:quality["maxObjectsPerFrame"]]
            video_record["frames"].append({"frame": frame_index, "objects": objects})
        annotations["videos"].append(video_record)
    annotations["coaching"] = {
        "profile": args.coach_config.as_posix(),
        "private": True,
        "quality": quality,
        "manual_labels": False,
    }
    output = args.output_dir / "annotations.json"
    output.write_text(json.dumps(annotations, indent=2) + "\n", encoding="utf-8")
    (args.output_dir / "coaching-run.json").write_text(json.dumps({
        "profile": args.coach_config.as_posix(),
        "private": True,
        "videos": len(annotations["videos"]),
        "frames": sum(len(video["frames"]) for video in annotations["videos"]),
        "objects": sum(len(frame["objects"]) for video in annotations["videos"] for frame in video["frames"]),
    }, indent=2) + "\n", encoding="utf-8")
    return annotations


if __name__ == "__main__":
    result = run(parse_args())
    frame_count = sum(len(video["frames"]) for video in result["videos"])
    object_count = sum(len(frame["objects"]) for video in result["videos"] for frame in video["frames"])
    print(f"Generated automatic labels for {frame_count} frames and {object_count} objects")
