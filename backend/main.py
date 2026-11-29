import json
import os
import shutil
import uuid
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image

from models import ExportRequest, ExportResponse, ProcessResponse
from services.gemini_annotator import generate_annotations
from services.transcriber import transcribe_audio
from services.video_renderer import render_video

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

JOBS_DIR = BASE_DIR / "jobs"
JOBS_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="PW Teacher Annotation Generator API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/jobs", StaticFiles(directory=str(JOBS_DIR)), name="jobs")

ALLOWED_IMAGE_TYPES = {"image/png": ".png", "image/jpeg": ".jpg", "image/jpg": ".jpg"}
ALLOWED_AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".ogg", ".webm"}


@app.get("/api/health")
def health_check():
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    llm_ok = bool(
        (gemini_key and gemini_key != "your_gemini_api_key_here")
        or groq_key
    )
    ffmpeg_ok = shutil.which("ffmpeg") is not None
    return {
        "status": "ok",
        "gemini_configured": llm_ok,
        "ffmpeg_available": ffmpeg_ok,
        "whisper_model": os.getenv("WHISPER_MODEL", "base"),
    }


@app.post("/api/process", response_model=ProcessResponse)
async def process_upload(
    image: UploadFile = File(...),
    audio: UploadFile = File(...),
    gemini_api_key: Optional[str] = Form(default=None),
):
    img_ext = Path(image.filename or "question.png").suffix.lower()
    if img_ext not in {".png", ".jpg", ".jpeg"} and image.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Question image must be PNG or JPG.")

    aud_ext = Path(audio.filename or "audio.mp3").suffix.lower()
    if aud_ext not in ALLOWED_AUDIO_EXTS:
        raise HTTPException(status_code=400, detail="Audio must be MP3, WAV, M4A, or OGG.")

    job_id = uuid.uuid4().hex[:12]
    job_dir = JOBS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    image_filename = f"question{img_ext if img_ext in {'.png', '.jpg', '.jpeg'} else '.png'}"
    audio_filename = f"audio{aud_ext}"
    image_path = job_dir / image_filename
    audio_path = job_dir / audio_filename

    try:
        with open(image_path, "wb") as f:
            shutil.copyfileobj(image.file, f)
        with open(audio_path, "wb") as f:
            shutil.copyfileobj(audio.file, f)

        with Image.open(image_path) as img:
            image_width, image_height = img.size

        image_mime = "image/png" if image_filename.endswith(".png") else "image/jpeg"

        transcript, full_transcript, audio_duration = transcribe_audio(str(audio_path))
        annotations, layout_notes = generate_annotations(
            image_path=str(image_path),
            image_mime=image_mime,
            image_width=image_width,
            image_height=image_height,
            audio_duration=audio_duration,
            transcript=transcript,
            api_key_override=gemini_api_key,
        )

        job_meta = {
            "job_id": job_id,
            "image_path": str(image_path),
            "audio_path": str(audio_path),
            "image_filename": image_filename,
            "audio_filename": audio_filename,
            "image_width": image_width,
            "image_height": image_height,
            "audio_duration": audio_duration,
        }
        (job_dir / "job.json").write_text(json.dumps(job_meta, indent=2), encoding="utf-8")

        return ProcessResponse(
            job_id=job_id,
            image_url=f"/jobs/{job_id}/{image_filename}",
            audio_url=f"/jobs/{job_id}/{audio_filename}",
            image_width=image_width,
            image_height=image_height,
            audio_duration=audio_duration,
            transcript=transcript,
            full_transcript=full_transcript,
            annotations=annotations,
            layout_notes=layout_notes,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"{type(e).__name__}: {e}")


@app.post("/api/export", response_model=ExportResponse)
async def export_video(req: ExportRequest):
    job_dir = JOBS_DIR / req.job_id
    job_meta_path = job_dir / "job.json"
    if not job_meta_path.exists():
        raise HTTPException(status_code=404, detail="Job not found. Please upload and process files first.")

    meta = json.loads(job_meta_path.read_text(encoding="utf-8"))
    output_filename = "annotated_lesson.mp4"
    output_path = job_dir / output_filename

    try:
        file_size = await render_video(
            image_path=meta["image_path"],
            audio_path=meta["audio_path"],
            output_path=str(output_path),
            annotations=req.annotations,
            duration=float(meta["audio_duration"]),
            fps=req.fps,
        )
        return ExportResponse(
            video_url=f"/jobs/{req.job_id}/{output_filename}",
            duration=float(meta["audio_duration"]),
            file_size_bytes=file_size,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Video export failed: {e}")
