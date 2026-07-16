"""
main.py — FastAPI application with all endpoints
"""
import os, uuid, shutil, re
from pathlib import Path
from datetime import datetime
from dotenv import load_dotenv
from fastapi import (
    FastAPI,
    Depends,
    HTTPException,
    UploadFile,
    File,
    Form,
    status,
    Response
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from pydantic import BaseModel

import db as database
import auth as authentication
import pdf_extractor as extractor

load_dotenv()

# ── Dirs ──────────────────────────────────────────────────────────
BASE  = Path(__file__).parent
PDFS  = BASE / "uploaded" / "pdfs"
IMGS  = BASE / "uploaded" / "images"
PDFS.mkdir(parents=True, exist_ok=True)
IMGS.mkdir(parents=True, exist_ok=True)

# ── App ───────────────────────────────────────────────────────────
app = FastAPI(title="SOP Doctor API", version="2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(BASE / "uploaded")), name="uploads")

@app.on_event("startup")
def startup():
    database.init_db()

# ── Pydantic models ───────────────────────────────────────────────
class RegisterIn(BaseModel):
    username: str
    email:    str
    password: str

class LoginIn(BaseModel):
    username: str
    password: str

# ════════════════════════════════════════════════════════════════
# AUTH
# ════════════════════════════════════════════════════════════════
@app.post("/auth/register", status_code=201)
def register(body: RegisterIn):
    if database.get_user_by_username(body.username):
        raise HTTPException(400, "Username already taken")
    pw_hash = authentication.hash_password(body.password)
    user = database.create_user(body.username, body.email, pw_hash)
    database.create_audit_log(user["id"], "USER_REGISTER", f"User registered: {user['username']}")
    
    # Notify that registration was successful but pending approval
    raise HTTPException(status_code=403, detail="Registration successful! Your account is pending admin approval.")

@app.post("/auth/login")
def login(body: LoginIn):
    user = database.get_user_by_username(body.username)
    if not user or not authentication.verify_password(body.password, user["password_hash"]):
        raise HTTPException(401, "Invalid credentials")
    
    # Check if the user is approved
    if not user.get("approved", False):
        raise HTTPException(status_code=403, detail="Account pending admin approval")
        
    database.create_audit_log(user["id"], "USER_LOGIN", f"User logged in: {user['username']}")
    token = authentication.create_token(user["id"], user["username"])
    return {"token": token, "user": {"id": user["id"], "username": user["username"], "email": user["email"]}}

@app.get("/auth/me")
def me(current=Depends(authentication.get_current_user)):
    return {"id": current["id"], "username": current["username"], "email": current["email"]}

@app.get("/auth/audit-logs")
def get_audit_logs(current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    logs = database.get_audit_logs()
    serialized = []
    for l in logs:
        log_dict = dict(l)
        if log_dict.get("created_at"):
            log_dict["created_at"] = log_dict["created_at"].isoformat()
        serialized.append(log_dict)
    return serialized

@app.get("/auth/pending-users")
def get_pending_users(current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    users = database.get_pending_users()
    serialized = []
    for u in users:
        u_dict = dict(u)
        if u_dict.get("created_at"):
            u_dict["created_at"] = u_dict["created_at"].isoformat()
        serialized.append(u_dict)
    return serialized

@app.post("/auth/approve-user/{user_id}")
def approve_user(user_id: int, current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    target_user = database.get_user_by_id(user_id)
    if not target_user:
        raise HTTPException(404, "User not found")
    database.approve_user(user_id)
    database.create_audit_log(current["id"], "USER_APPROVE", f"Approved user registration: {target_user['username']} (ID: {user_id})")
    return {"ok": True}

# ════════════════════════════════════════════════════════════════
# SOPs
# ════════════════════════════════════════════════════════════════
@app.get("/sops")
def list_sops(current=Depends(authentication.get_current_user)):
    sops = database.get_sops_by_user(current["id"])
    result = []
    for sop in sops:
        steps = database.get_steps(sop["id"])
        non_headers = [s for s in steps if not re.match(r'^\d+\.\d+$', s.get("step_number", ""))]
        total = len(non_headers)
        done  = sum(1 for s in non_headers if s.get("image_path"))
        result.append({
            **sop,
            "total_steps": total,
            "steps_done": done,
            "created_at": sop["created_at"].isoformat()
        })
    return result

@app.post("/sops/upload", status_code=201)
async def upload_sop(
    file: UploadFile = File(...),
    current = Depends(authentication.get_current_user),
):
    # Validate PDF
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files accepted")

    # Save PDF
    pdf_bytes = await file.read()
    pdf_name  = f"{uuid.uuid4().hex}.pdf"
    pdf_path  = PDFS / pdf_name
    pdf_path.write_bytes(pdf_bytes)

    # Extract text + AI analysis
    try:
        sop_text = extractor.extract_text(pdf_bytes)
        steps    = extractor.analyze(sop_text)
    except Exception as e:
        pdf_path.unlink(missing_ok=True)
        raise HTTPException(422, f"AI analysis failed: {e}")

    # Derive title from filename
    title = Path(file.filename).stem.replace("_", " ").replace("-", " ").strip()

    # Save to DB
    non_headers = [s for s in steps if not re.match(r'^\d+\.\d+$', s.get("step_number", ""))]
    total_steps = len(non_headers)

    sop = database.create_sop(
        user_id     = current["id"],
        title       = title,
        description = "",
        pdf_path    = str(pdf_path),
        total_steps = total_steps,
    )
    database.bulk_create_steps(sop["id"], steps)
    database.create_audit_log(current["id"], "SOP_UPLOAD", f"SOP uploaded: '{title}' (Steps: {len(steps)})")

    return {
        **sop,
        "created_at": sop["created_at"].isoformat(),
        "steps": steps,
    }

@app.get("/sops/{sop_id}")
def get_sop(sop_id: int, current=Depends(authentication.get_current_user)):
    sop = database.get_sop(sop_id)
    if not sop:
        raise HTTPException(404, "SOP not found")
    
    admin_user = database.get_user_by_username("admin")
    admin_id = admin_user["id"] if admin_user else None
    
    if sop["user_id"] != current["id"] and sop["user_id"] != admin_id:
        raise HTTPException(404, "SOP not found")
    steps = database.get_steps(sop_id)
    
    step_ids = [s["id"] for s in steps]
    media_items = database.get_media_for_steps(step_ids)
    media_by_step = {sid: [] for sid in step_ids}
    for item in media_items:
        sid = item["step_id"]
        media_by_step[sid].append({
            "id": item["id"],
            "file_name": item["file_name"],
            "media_type": item["media_type"],
            "media_url": f"/media/{item['id']}",
            "uploaded_at": item["uploaded_at"].isoformat() if item.get("uploaded_at") else None
        })
        
    serialized_steps = []
    for s in steps:
        step_dict = dict(s)
        if step_dict.get("created_at"):
            step_dict["created_at"] = step_dict["created_at"].isoformat()
        if step_dict.get("image_captured_at"):
            step_dict["image_captured_at"] = step_dict["image_captured_at"].isoformat()
        if step_dict.get("image_path"):
            # Convert local path to URL
            img_file = Path(step_dict["image_path"]).name
            step_dict["image_url"] = f"/uploads/images/{img_file}"
        step_dict["step_id"] = step_dict["id"]
        step_dict["media"] = media_by_step.get(step_dict["id"], [])
        serialized_steps.append(step_dict)
    return {**sop, "created_at": sop["created_at"].isoformat(), "steps": serialized_steps}

@app.delete("/sops/{sop_id}", status_code=204)
def delete_sop(sop_id: int, current=Depends(authentication.get_current_user)):
    sop = database.get_sop(sop_id)
    if not sop or sop["user_id"] != current["id"]:
        raise HTTPException(404, "SOP not found")
    database.delete_sop(sop_id)
    database.create_audit_log(current["id"], "SOP_DELETE", f"SOP deleted: ID {sop_id} (Title: '{sop.get('title')}')")

@app.patch("/sops/{sop_id}/title")
def update_title(sop_id: int, body: dict, current=Depends(authentication.get_current_user)):
    sop = database.get_sop(sop_id)
    if not sop or sop["user_id"] != current["id"]:
        raise HTTPException(404)
    new_title = body.get("title","")
    conn = database.get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE sops SET title=%s WHERE id=%s;", (new_title, sop_id))
    conn.close()
    database.create_audit_log(current["id"], "SOP_TITLE_UPDATE", f"SOP title updated for ID {sop_id}: '{new_title}'")
    return {"ok": True}

# ════════════════════════════════════════════════════════════════
# STEPS — Media Upload
# ════════════════════════════════════════════════════════════════
@app.post("/steps/{step_id}/media")
async def upload_step_image(
    step_id: int,
    file:    UploadFile = File(...),
    current = Depends(authentication.get_current_user),
):
    step = database.get_step(step_id)
    if not step:
        raise HTTPException(404, "Step not found")

    if not (
        file.content_type.startswith("image/")
        or
        file.content_type.startswith("video/")
    ):
        raise HTTPException(
            400,
            "Only image and video files are allowed"
        )

    # Verify ownership via SOP
    sop = database.get_sop(step["sop_id"])
    if not sop:
        raise HTTPException(404, "SOP not found")
        
    admin_user = database.get_user_by_username("admin")
    admin_id = admin_user["id"] if admin_user else None
    
    if sop["user_id"] != current["id"] and sop["user_id"] != admin_id:
        raise HTTPException(403, "Access denied")

    # Save image/video locally
    ext      = Path(file.filename).suffix.lower()
    img_name = f"{uuid.uuid4().hex}{ext}"
    img_path = IMGS / img_name

    content = await file.read()

    img_path.write_bytes(content)

    # Store local path
    database.update_step_image(
        step_id,
        str(img_path)
    )

    # Store actual file in PostgreSQL
    database.save_step_media(
        step_id=step_id,
        file_name=file.filename,
        media_type=file.content_type,
        media_data=content
    )

    database.create_audit_log(
        current["id"], 
        "STEP_IMAGE_UPLOAD", 
        f"Uploaded image for Step {step['step_number']} (SOP ID: {step['sop_id']}, Step ID: {step_id})"
    )

    # Check if all steps now have images → mark SOP complete
    if database.check_sop_complete(step["sop_id"]):
        database.update_sop_status(step["sop_id"], "complete")
        database.create_audit_log(
            current["id"], 
            "SOP_COMPLETE", 
            f"SOP marked complete: ID {step['sop_id']} (Title: '{sop['title']}')"
        )

    return {
        "step_id":    step_id,
        "media_url":  f"/uploads/images/{img_name}",
        "media_type": file.content_type,
        "ok":         True,
    }

# ════════════════════════════════════════════════════════════════
# STEPS — Media Retrieval
# ════════════════════════════════════════════════════════════════
@app.get("/media/{media_id}")
def get_media(media_id: int, download: bool = False):
    conn = database.get_conn()

    with conn.cursor() as cur:
        cur.execute("""
            SELECT media_type, media_data, file_name
            FROM step_media
            WHERE id=%s
        """, (media_id,))

        row = cur.fetchone()

    conn.close()

    if not row:
        raise HTTPException(
            status_code=404,
            detail="Media not found"
        )

    headers = {}
    if download:
        headers["Content-Disposition"] = f'attachment; filename="{row[2]}"'

    return Response(
        content=bytes(row[1]),
        media_type=row[0],
        headers=headers
    )


@app.delete("/media/{media_id}", status_code=204)
def delete_media(media_id: int, current=Depends(authentication.get_current_user)):
    conn = database.get_conn()
    with conn.cursor() as cur:
        cur.execute("SELECT step_id FROM step_media WHERE id=%s;", (media_id,))
        row = cur.fetchone()
    conn.close()
    if not row:
        raise HTTPException(404, "Media not found")
    step_id = row[0]
    step = database.get_step(step_id)
    if not step:
        raise HTTPException(404, "Step not found")
    sop = database.get_sop(step["sop_id"])
    if not sop:
        raise HTTPException(404, "SOP not found")
    
    admin_user = database.get_user_by_username("admin")
    admin_id = admin_user["id"] if admin_user else None
    if sop["user_id"] != current["id"] and sop["user_id"] != admin_id:
        raise HTTPException(403, "Access denied")
    
    database.delete_step_media(media_id)
    database.create_audit_log(current["id"], "STEP_MEDIA_DELETE", f"Deleted media ID {media_id} for Step {step['step_number']} (SOP ID: {step['sop_id']})")
    return Response(status_code=status.HTTP_204_NO_CONTENT)



@app.get("/steps/{step_id}/media")
def get_step_media(step_id: int):
    conn = database.get_conn()

    with conn.cursor() as cur:
        cur.execute("""
            SELECT
                id,
                file_name,
                media_type
            FROM step_media
            WHERE step_id=%s
        """, (step_id,))

        rows = cur.fetchall()

    conn.close()

    return [
        {
            "id": r[0],
            "file_name": r[1],
            "media_type": r[2]
        }
        for r in rows
    ]

# ════════════════════════════════════════════════════════════════
# LOGOUT & MONITORING APIs
# ════════════════════════════════════════════════════════════════
@app.post("/auth/logout")
def logout(current=Depends(authentication.get_current_user)):
    database.create_audit_log(current["id"], "USER_LOGOUT", f"User logged out: {current['username']}")
    return {"ok": True}

@app.get("/admin/employees")
def get_employees(current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    employees = database.get_admin_employees()
    serialized = []
    for emp in employees:
        emp_dict = dict(emp)
        if emp_dict.get("created_at"):
            emp_dict["created_at"] = emp_dict["created_at"].isoformat()
        if emp_dict.get("last_login"):
            emp_dict["last_login"] = emp_dict["last_login"].isoformat()
        if emp_dict.get("last_logout"):
            emp_dict["last_logout"] = emp_dict["last_logout"].isoformat()
        serialized.append(emp_dict)
    return serialized

@app.get("/admin/employees/{user_id}")
def get_employee_summary(user_id: int, current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    summary = database.get_employee_summary(user_id)
    if not summary:
        raise HTTPException(status_code=404, detail="Employee not found")
    if summary.get("created_at"):
        summary["created_at"] = summary["created_at"].isoformat()
    if summary.get("last_login"):
        summary["last_login"] = summary["last_login"].isoformat()
    if summary.get("last_logout"):
        summary["last_logout"] = summary["last_logout"].isoformat()
    return summary

@app.get("/admin/employees/{user_id}/sops")
def get_employee_sops_history(user_id: int, current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    sops = database.get_employee_sops(user_id)
    serialized = []
    for s in sops:
        s_dict = dict(s)
        if s_dict.get("created_at"):
            s_dict["created_at"] = s_dict["created_at"].isoformat()
        serialized.append(s_dict)
    return serialized

@app.get("/admin/employees/{user_id}/instructions")
def get_employee_instructions_history(user_id: int, current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    return database.get_employee_instructions(user_id)

@app.get("/admin/employees/{user_id}/media")
def get_employee_media_history(user_id: int, current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    media = database.get_employee_media(user_id)
    serialized = []
    for m in media:
        m_dict = dict(m)
        if m_dict.get("uploaded_at"):
            m_dict["uploaded_at"] = m_dict["uploaded_at"].isoformat()
        serialized.append(m_dict)
    return serialized

@app.get("/admin/employees/{user_id}/activity")
def get_employee_activity_history(user_id: int, current=Depends(authentication.get_current_user)):
    if current["username"] != "admin":
        raise HTTPException(status_code=403, detail="Access denied. Admins only.")
    activity = database.get_employee_activity(user_id)
    serialized = []
    for act in activity:
        act_dict = dict(act)
        if act_dict.get("timestamp"):
            act_dict["timestamp"] = act_dict["timestamp"].isoformat()
        serialized.append(act_dict)
    return serialized