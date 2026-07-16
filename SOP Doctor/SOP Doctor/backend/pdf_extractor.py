"""
pdf_extractor.py — PDF text extraction + Gemini AI SOP step analysis
"""
import os, re, json
import pdfplumber
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

_API_KEY = os.getenv("GEMINI_API_KEY", "")
_client: genai.Client | None = None
_model:  str | None = None

_MODEL_PRIORITY = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-flash-lite", "gemini-flash-latest"]

def _get_client():
    global _client
    if not _client:
        _client = genai.Client(api_key=_API_KEY)
    return _client

def _get_model():
    global _model
    if _model:
        return _model
    client = _get_client()
    available = {m.name.replace("models/","") for m in client.models.list()}
    for c in _MODEL_PRIORITY:
        if c in available:
            _model = c
            return c
    _model = _MODEL_PRIORITY[0]
    return _model

def extract_text(file_bytes: bytes) -> str:
    import io
    parts = []
    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
        for i, page in enumerate(pdf.pages, 1):
            text = page.extract_text()
            if text:
                parts.append(f"--- Page {i} ---\n{text.strip()}")
    result = "\n\n".join(parts).strip()
    if not result:
        raise ValueError("No readable text found. Use a text-based PDF.")
    return result

_SYSTEM = """You are an expert SOP analyst for laboratory and industrial equipment.
Extract ALL steps from the SOP document. This includes the main procedure header lines/sections (e.g., '5.1', '5.2', '5.3', '5.4', '5.5') and all of their respective sub-steps (e.g., '5.1.1', '5.1.2', '5.2.1', '5.2.2', etc.).
Return ONLY a valid JSON array, no extra text or code fences.

Each element:
{
  "step_number": "<string, e.g. '5.1', '5.1.1', '5.1.2', '5.2', '5.2.1'>",
  "step_title": "<short title, max 80 chars>",
  "step_description": "<complete step description, PRESERVING the step number at the beginning, e.g. '5.1.1 Before starting the machine...'>",
  "involves_machinery": <true|false>,
  "machinery_name": "<machine name or null>"
}

Rules:
- You MUST extract the main section lines (e.g. '5.1 Operating procedure for NORDENPAC-702:', '5.2 OVERPRINTING SET UP USING METAL CODING LETTERS...') as steps with step_number as '5.1', '5.2' etc.
- You MUST extract every nested sub-step (e.g. '5.1.1', '5.1.2', '5.2.1', etc.) as subsequent steps.
- Do NOT strip or remove the step number (e.g. '5.1.1') from the beginning of the `step_description`.
- Do NOT skip the main header lines (like '5.1', '5.2', '5.3', '5.4', '5.5').
- involves_machinery=true if the step uses or describes any physical machine/equipment.
- Preserve the exact step numbers (e.g. '5.1', '5.1.1', '5.2', '5.2.1') from the document.
- Any body text, explanations, sub-points, lists, checklist items, or bullet points (e.g. lines starting with '>', '-', '*', or letters/arrows) that follow a step header line and occur before the next numbered step header line MUST be included in the `step_description` of that step. You must capture all of this content completely without dropping any lines, nested lists, or details.
- Do NOT extract tables, table grids, table headers, table cell contents, or table legends/footnotes. If you see text representing a table (including matrices of tick/checkmark symbols like ✓, \uf0fc, or \uf081, vertical column headers which might appear as reversed words like 'reilppuS' or 'noitaulavE', single-letter grids like NA/A, and table legend notes), you MUST completely exclude them from the step description. For any step that introduces a table, only extract the clean introductory sentence itself, and completely omit the table structure, cells, and associated legend footnotes.
"""

def _repair(raw: str) -> str:
    raw = re.sub(r"^```(?:json)?\s*", "", raw, flags=re.MULTILINE)
    raw = re.sub(r"\s*```\s*$",       "", raw, flags=re.MULTILINE)
    raw = raw.strip()
    start, end = raw.find("["), raw.rfind("]")
    if start != -1:
        raw = raw[start:end+1] if end > start else _close_json(raw[start:])
    return raw.strip()

def _close_json(raw: str) -> str:
    stack, in_str, esc = [], False, False
    for ch in raw:
        if esc:            esc = False;  continue
        if ch == "\\" and in_str: esc = True; continue
        if ch == '"':      in_str = not in_str; continue
        if in_str:         continue
        if ch in("{","["): stack.append("}" if ch=="{" else "]")
        elif ch in("}","]") and stack and stack[-1]==ch: stack.pop()
    return raw.rstrip().rstrip(",") + "".join(reversed(stack))

def analyze(sop_text: str) -> list[dict]:
    client, model = _get_client(), _get_model()
    try:
        resp = client.models.generate_content(
            model    = model,
            contents = f"Extract and analyze all steps:\n\n---\n{sop_text}\n---",
            config   = types.GenerateContentConfig(
                system_instruction = _SYSTEM,
                temperature        = 0.1,
                max_output_tokens  = 65536,
                response_mime_type = "application/json",
            ),
        )
        raw = _repair(resp.text or "")
        steps = json.loads(raw)
    except Exception as e:
        # Fallback with system instructions and first part of text
        resp2 = client.models.generate_content(
            model    = model,
            contents = f"Extract and analyze all steps (first part of text):\n\n---\n{sop_text[:8000]}\n---",
            config   = types.GenerateContentConfig(
                system_instruction = _SYSTEM,
                temperature        = 0.0,
                max_output_tokens  = 32768,
                response_mime_type = "application/json",
            ),
        )
        raw = _repair(resp2.text or "")
        steps = json.loads(raw)

    cleaned_steps = []
    for i, s in enumerate(steps, 1):
        num = str(s.get("step_number", i)).strip()
        title = str(s.get("step_title", f"Step {i}")).strip()
        desc = str(s.get("step_description", "")).strip()
        
        # Prepend step number to description if not already present
        if num and desc and not desc.startswith(num):
            desc = f"{num} {desc}"
            
        cleaned_steps.append({
            "step_number":        num,
            "step_title":         title,
            "step_description":   desc,
            "involves_machinery": bool(s.get("involves_machinery", False)),
            "machinery_name":     s.get("machinery_name") or None,
        })
    return cleaned_steps
