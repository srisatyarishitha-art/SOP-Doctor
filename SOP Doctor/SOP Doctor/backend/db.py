"""
db.py — PostgreSQL connection, schema init and all CRUD helpers
"""
import os
import psycopg2
from psycopg2.extras import RealDictCursor
from dotenv import load_dotenv

load_dotenv()

DB_CONFIG = dict(
    host     = os.getenv("DB_HOST", "localhost"),
    port     = os.getenv("DB_PORT", "5432"),
    dbname   = os.getenv("DB_NAME", "corphub"),
    user     = os.getenv("DB_USER", "postgres"),
    password = os.getenv("DB_PASSWORD", ""),
)

def get_conn():
    return psycopg2.connect(**DB_CONFIG)

def init_db():
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id            SERIAL PRIMARY KEY,
                    username      VARCHAR(100) UNIQUE NOT NULL,
                    email         VARCHAR(255) UNIQUE NOT NULL,
                    password_hash VARCHAR(255) NOT NULL,
                    created_at    TIMESTAMP DEFAULT NOW()
                );
            """)
            cur.execute("""
                CREATE TABLE IF NOT EXISTS sops (
                    id              SERIAL PRIMARY KEY,
                    user_id         INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    title           VARCHAR(255) NOT NULL,
                    description     TEXT,
                    source_pdf_path VARCHAR(500),
                    total_steps     INTEGER DEFAULT 0,
                    status          VARCHAR(50) DEFAULT 'in_progress',
                    created_at      TIMESTAMP DEFAULT NOW()
                );
            """)
            cur.execute("""
                CREATE TABLE IF NOT EXISTS sop_steps (
                    id                 SERIAL PRIMARY KEY,
                    sop_id             INTEGER REFERENCES sops(id) ON DELETE CASCADE,
                    step_number        VARCHAR(50) NOT NULL,
                    step_title         VARCHAR(255) NOT NULL,
                    step_description   TEXT,
                    involves_machinery BOOLEAN DEFAULT FALSE,
                    machinery_name     VARCHAR(255),
                    image_path         VARCHAR(500),
                    image_captured_at  TIMESTAMP,
                    created_at         TIMESTAMP DEFAULT NOW()
                );
            """)
            cur.execute("""
                CREATE TABLE IF NOT EXISTS step_media (
                    id SERIAL PRIMARY KEY,
                    step_id INTEGER REFERENCES sop_steps(id) ON DELETE CASCADE,
                    media_type VARCHAR(20),
                    file_name TEXT,
                    media_data BYTEA,
                    uploaded_at TIMESTAMP DEFAULT NOW()
                );
            """)
            cur.execute("""
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id         SERIAL PRIMARY KEY,
                    user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
                    action     VARCHAR(100) NOT NULL,
                    details    TEXT,
                    created_at TIMESTAMP DEFAULT NOW()
                );
            """)
            
            # Migration steps
            cur.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS approved BOOLEAN DEFAULT FALSE;")
            cur.execute("UPDATE users SET approved = TRUE WHERE username = 'admin';")
            cur.execute("ALTER TABLE sop_steps ALTER COLUMN step_number TYPE VARCHAR(50);")
            
            # Auto-seed default admin user if table is empty
            cur.execute("SELECT COUNT(*) FROM users;")
            if cur.fetchone()[0] == 0:
                import bcrypt
                pw_hash = bcrypt.hashpw(b"admin123", bcrypt.gensalt()).decode()
                cur.execute(
                    "INSERT INTO users (username, email, password_hash, approved) VALUES (%s, %s, %s, %s);",
                    ("admin", "admin@example.com", pw_hash, True)
                )
    conn.close()


# ── Users ────────────────────────────────────────────────────────
def create_user(username: str, email: str, password_hash: str) -> dict:
    conn = get_conn()
    with conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                "INSERT INTO users (username,email,password_hash) VALUES (%s,%s,%s) RETURNING *;",
                (username, email, password_hash)
            )
            row = cur.fetchone()
    conn.close()
    return dict(row)

def get_user_by_username(username: str) -> dict | None:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("SELECT * FROM users WHERE username=%s;", (username,))
        row = cur.fetchone()
    conn.close()
    return dict(row) if row else None

def get_user_by_id(user_id: int) -> dict | None:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("SELECT * FROM users WHERE id=%s;", (user_id,))
        row = cur.fetchone()
    conn.close()
    return dict(row) if row else None

def create_audit_log(user_id: int | None, action: str, details: str = None):
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO audit_logs (user_id, action, details) VALUES (%s, %s, %s);",
                (user_id, action, details)
            )
    conn.close()

def get_audit_logs() -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT a.id, a.user_id, u.username, u.approved, a.action, a.details, a.created_at
            FROM audit_logs a
            LEFT JOIN users u ON a.user_id = u.id
            ORDER BY a.created_at DESC;
        """)
        rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]

# ── SOPs ─────────────────────────────────────────────────────────
def create_sop(user_id: int, title: str, description: str, pdf_path: str, total_steps: int) -> dict:
    conn = get_conn()
    with conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """INSERT INTO sops (user_id,title,description,source_pdf_path,total_steps)
                   VALUES (%s,%s,%s,%s,%s) RETURNING *;""",
                (user_id, title, description, pdf_path, total_steps)
            )
            row = cur.fetchone()
    conn.close()
    return dict(row)

def get_sops_by_user(user_id: int) -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT * FROM sops 
            WHERE user_id = %s 
               OR user_id = (SELECT id FROM users WHERE username = 'admin')
            ORDER BY created_at DESC;
        """, (user_id,))
        rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_sop(sop_id: int) -> dict | None:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("SELECT * FROM sops WHERE id=%s;", (sop_id,))
        row = cur.fetchone()
    conn.close()
    return dict(row) if row else None

def delete_sop(sop_id: int):
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM sops WHERE id=%s;", (sop_id,))
    conn.close()

def update_sop_status(sop_id: int, status: str):
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE sops SET status=%s WHERE id=%s;", (status, sop_id))
    conn.close()

# ── Steps ────────────────────────────────────────────────────────
def bulk_create_steps(sop_id: int, steps: list[dict]):
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            for s in steps:
                cur.execute(
                    """INSERT INTO sop_steps
                       (sop_id,step_number,step_title,step_description,involves_machinery,machinery_name)
                       VALUES (%s,%s,%s,%s,%s,%s);""",
                    (sop_id, s["step_number"], s["step_title"], s["step_description"],
                     s["involves_machinery"], s.get("machinery_name"))
                )
    conn.close()

def get_steps(sop_id: int) -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("SELECT * FROM sop_steps WHERE sop_id=%s ORDER BY id;", (sop_id,))
        rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_step(step_id: int) -> dict | None:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("SELECT * FROM sop_steps WHERE id=%s;", (step_id,))
        row = cur.fetchone()
    conn.close()
    return dict(row) if row else None

def update_step_image(step_id: int, image_path: str):
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE sop_steps SET image_path=%s, image_captured_at=NOW() WHERE id=%s;",
                (image_path, step_id)
            )
    conn.close()

def check_sop_complete(sop_id: int) -> bool:
    """Returns True if all non-header steps have an image."""
    conn = get_conn()
    with conn.cursor() as cur:
        cur.execute(
            """SELECT COUNT(*) FROM sop_steps 
               WHERE sop_id=%s 
               AND image_path IS NULL 
               AND step_number !~ '^[0-9]+\\.[0-9]+$';""",
            (sop_id,)
        )
        missing = cur.fetchone()[0]
    conn.close()
    return missing == 0

def get_pending_users() -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("SELECT id, username, email, created_at FROM users WHERE approved = FALSE ORDER BY created_at DESC;")
        rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def approve_user(user_id: int):
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE users SET approved = TRUE WHERE id = %s;", (user_id,))
    conn.close()

# ── Step Media ───────────────────────────────────────────────────
def save_step_media(step_id, file_name, media_type, media_data):
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO step_media
                (step_id, file_name, media_type, media_data)
                VALUES (%s,%s,%s,%s)
            """,
            (
                step_id,
                file_name,
                media_type,
                psycopg2.Binary(media_data)
            ))
    conn.close()

def delete_step_media(media_id: int):
    conn = get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM step_media WHERE id=%s;", (media_id,))
    conn.close()


# ── Admin Monitoring Helpers ─────────────────────────────────────
def get_admin_employees() -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT 
                u.id,
                u.username,
                u.email,
                u.created_at,
                (
                    SELECT action 
                    FROM audit_logs 
                    WHERE user_id = u.id AND action IN ('USER_LOGIN', 'USER_LOGOUT')
                    ORDER BY created_at DESC 
                    LIMIT 1
                ) as last_action,
                (
                    SELECT created_at 
                    FROM audit_logs 
                    WHERE user_id = u.id AND action = 'USER_LOGIN'
                    ORDER BY created_at DESC 
                    LIMIT 1
                ) as last_login,
                (
                    SELECT created_at 
                    FROM audit_logs 
                    WHERE user_id = u.id AND action = 'USER_LOGOUT'
                    ORDER BY created_at DESC 
                    LIMIT 1
                ) as last_logout,
                (
                    SELECT COUNT(*) 
                    FROM sops 
                    WHERE user_id = u.id
                ) as total_sops
            FROM users u
            WHERE u.username != 'admin'
            ORDER BY u.username;
        """)
        rows = cur.fetchall()
    conn.close()
    
    result = []
    for r in rows:
        row_dict = dict(r)
        row_dict['status'] = 'Online' if row_dict.get('last_action') == 'USER_LOGIN' else 'Offline'
        result.append(row_dict)
    return result

def get_employee_summary(user_id: int) -> dict | None:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("SELECT id, username, email, created_at FROM users WHERE id = %s AND username != 'admin';", (user_id,))
        user = cur.fetchone()
        if not user:
            conn.close()
            return None
        
        user = dict(user)
        
        cur.execute("""
            SELECT 
                (
                    SELECT action 
                    FROM audit_logs 
                    WHERE user_id = %s AND action IN ('USER_LOGIN', 'USER_LOGOUT')
                    ORDER BY created_at DESC 
                    LIMIT 1
                ) as last_action,
                (
                    SELECT created_at 
                    FROM audit_logs 
                    WHERE user_id = %s AND action = 'USER_LOGIN'
                    ORDER BY created_at DESC 
                    LIMIT 1
                ) as last_login,
                (
                    SELECT created_at 
                    FROM audit_logs 
                    WHERE user_id = %s AND action = 'USER_LOGOUT'
                    ORDER BY created_at DESC 
                    LIMIT 1
                ) as last_logout,
                (
                    SELECT COUNT(*) 
                    FROM sops 
                    WHERE user_id = %s
                ) as total_sops,
                (
                    SELECT COUNT(ss.id) 
                    FROM sop_steps ss
                    JOIN sops s ON ss.sop_id = s.id
                    WHERE s.user_id = %s
                ) as total_instructions,
                (
                    SELECT COUNT(sm.id) 
                    FROM step_media sm
                    JOIN sop_steps ss ON sm.step_id = ss.id
                    JOIN sops s ON ss.sop_id = s.id
                    WHERE s.user_id = %s AND sm.media_type LIKE 'image/%%'
                ) as total_images,
                (
                    SELECT COUNT(sm.id) 
                    FROM step_media sm
                    JOIN sop_steps ss ON sm.step_id = ss.id
                    JOIN sops s ON ss.sop_id = s.id
                    WHERE s.user_id = %s AND sm.media_type LIKE 'video/%%'
                ) as total_videos;
        """, (user_id, user_id, user_id, user_id, user_id, user_id, user_id))
        stats = cur.fetchone()
        if stats:
            stats = dict(stats)
            user.update(stats)
            user['status'] = 'Online' if stats.get('last_action') == 'USER_LOGIN' else 'Offline'
    conn.close()
    return user

def get_employee_sops(user_id: int) -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT id, title, created_at 
            FROM sops 
            WHERE user_id = %s 
            ORDER BY created_at DESC;
        """, (user_id,))
        rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_employee_instructions(user_id: int) -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT id, title, total_steps 
            FROM sops 
            WHERE user_id = %s 
            ORDER BY created_at DESC;
        """, (user_id,))
        sops = [dict(s) for s in cur.fetchall()]
        
        for sop in sops:
            cur.execute("""
                SELECT id, step_number, step_title, step_description 
                FROM sop_steps 
                WHERE sop_id = %s 
                ORDER BY id;
            """, (sop['id'],))
            steps = [dict(st) for st in cur.fetchall()]
            
            step_ids = [s["id"] for s in steps]
            media_items = get_media_for_steps(step_ids)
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
            for s in steps:
                s["media"] = media_by_step.get(s["id"], [])
            
            sop['steps'] = steps
    conn.close()
    return sops

def get_employee_media(user_id: int) -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT 
                sm.id,
                ss.step_number,
                sm.file_name,
                sm.media_type,
                sm.uploaded_at,
                u.username as uploaded_by
            FROM step_media sm
            JOIN sop_steps ss ON sm.step_id = ss.id
            JOIN sops s ON ss.sop_id = s.id
            JOIN users u ON s.user_id = u.id
            WHERE s.user_id = %s
            ORDER BY sm.uploaded_at DESC;
        """, (user_id,))
        rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_media_for_steps(step_ids: list[int]) -> list[dict]:
    if not step_ids:
        return []
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT id, step_id, file_name, media_type, uploaded_at 
            FROM step_media 
            WHERE step_id = ANY(%s);
        """, (step_ids,))
        rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_employee_activity(user_id: int) -> list[dict]:
    conn = get_conn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT action as event_type, created_at as timestamp, details
            FROM audit_logs
            WHERE user_id = %s AND action IN ('USER_LOGIN', 'USER_LOGOUT')
            ORDER BY created_at DESC;
        """, (user_id,))
        rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]