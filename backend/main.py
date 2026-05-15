import os
import uuid
import subprocess
import pandas as pd
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, BackgroundTasks, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import firebase_admin
from firebase_admin import credentials, firestore, storage
from dotenv import load_dotenv
import time
import shutil

load_dotenv()

app = FastAPI()

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Firebase Setup
firebase_creds_path = os.getenv("FIREBASE_SERVICE_ACCOUNT_PATH")
storage_bucket = os.getenv("FIREBASE_STORAGE_BUCKET")

if firebase_creds_path and os.path.exists(firebase_creds_path):
    cred = credentials.Certificate(firebase_creds_path)
    firebase_admin.initialize_app(cred, {'storageBucket': storage_bucket})
else:
    # Use default credentials (e.g., for HF Spaces if configured via env)
    firebase_admin.initialize_app(options={'storageBucket': storage_bucket})

db = firestore.client()
bucket = storage.bucket()

# Paths
BASE_DIR = Path(__file__).resolve().parent.parent
GEN_PY = BASE_DIR / "gen.py"
# Use the existing whisper_trial environment
PYTHON_EXE = BASE_DIR / "whisper_trial" / "bin" / "python"

class TranscribeRequest(BaseModel):
    storage_url: str
    file_name: str
    user_id: str
    model_mode: str = "balanced" # fast, balanced, accurate
    nmin: Optional[int] = 1
    nmax: Optional[int] = 2
    diarize: bool = True

def get_model_name(mode: str) -> str:
    mapping = {
        "fast": "small",
        "balanced": "medium",
        "accurate": "large-v2"
    }
    return mapping.get(mode, "medium")

async def process_transcription(job_id: str, request: TranscribeRequest):
    temp_dir = Path(f"temp_{job_id}")
    temp_dir.mkdir(parents=True, exist_ok=True)
    
    audio_filename = request.file_name
    local_audio_path = temp_dir / audio_filename
    
    logs = ""
    try:
        # 1. Download from Firebase
        blob_path = request.storage_url.replace(f"gs://{bucket.name}/", "")
        blob = bucket.blob(blob_path)
        blob.download_to_filename(str(local_audio_path))
        
        # 2. Prepare Command
        model_name = get_model_name(request.model_mode)
        cmd = [
            str(PYTHON_EXE),
            str(GEN_PY),
            "-i", str(local_audio_path),
            "--model", model_name,
            "--hf_token", os.getenv("HF_TOKEN", "")
        ]
        
        if request.diarize:
            cmd.append("--diarize")
            if request.nmin:
                cmd.extend(["--nmin", str(request.nmin)])
            if request.nmax:
                cmd.extend(["--nmax", str(request.nmax)])

        # 3. Run Subprocess
        print(f"Running job {job_id}: {' '.join(cmd)}")
        result = subprocess.run(cmd, capture_output=True, text=True)
        
        logs = f"STDOUT:\n{result.stdout}\n\nSTDERR:\n{result.stderr}"
        
        if result.returncode != 0:
            db.collection("jobs").document(job_id).update({
                "status": "error",
                "error": "Transcription pipeline failed",
                "logs": logs,
                "updatedAt": int(time.time() * 1000)
            })
            return

        # 4. Parse CSV
        csv_path = local_audio_path.with_suffix(".csv")
        segments = []
        if csv_path.exists() and csv_path.stat().st_size > 1:
            try:
                df = pd.read_csv(csv_path)
                for _, row in df.iterrows():
                    segments.append({
                        "start": float(row["start_time"]),
                        "end": float(row["end_time"]),
                        "speaker": str(row["speaker_label"]),
                        "text": str(row["transcript"])
                    })
            except Exception as e:
                print(f"Empty or invalid CSV {csv_path}: {e}")
        else:
            print(f"Warning: No segments found or empty CSV {csv_path}")

        # 5. Update Firestore
        db.collection("jobs").document(job_id).update({
            "status": "completed",
            "segments": segments,
            "logs": logs,
            "updatedAt": int(time.time() * 1000)
        })

    except Exception as e:
        print(f"Error in job {job_id}: {str(e)}")
        db.collection("jobs").document(job_id).update({
            "status": "error",
            "error": str(e),
            "logs": logs,
            "updatedAt": int(time.time() * 1000)
        })
    finally:
        # Cleanup
        if temp_dir.exists():
            shutil.rmtree(temp_dir)

@app.post("/transcribe")
async def transcribe(request: TranscribeRequest, background_tasks: BackgroundTasks):
    job_id = str(uuid.uuid4())
    
    # Create Job in Firestore
    job_data = {
        "id": job_id,
        "userId": request.user_id,
        "fileName": request.file_name,
        "status": "processing",
        "createdAt": int(time.time() * 1000),
        "updatedAt": int(time.time() * 1000),
        "audioUrl": request.storage_url,
        "modelMode": request.model_mode
    }
    db.collection("jobs").document(job_id).set(job_data)
    
    background_tasks.add_task(process_transcription, job_id, request)
    
    return {"job_id": job_id}

@app.get("/job/{job_id}")
async def get_job(job_id: str):
    doc = db.collection("jobs").document(job_id).get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Job not found")
    return doc.to_dict()

@app.get("/history/{user_id}")
async def get_history(user_id: str):
    jobs = db.collection("jobs").where("userId", "==", user_id).order_by("createdAt", direction=firestore.Query.DESCENDING).stream()
    return [job.to_dict() for job in jobs]

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
