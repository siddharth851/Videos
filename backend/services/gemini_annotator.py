import json
import os
import re
from typing import List, Tuple

import numpy as np
import requests
from google import genai
from google.genai import types
from PIL import Image

from models import AnnotationItem, AnnotationType, TranscriptSegment


SYSTEM_INSTRUCTION = """You are an expert Physics Wallah educator.
Your job is to inspect a question image (or its layout map) and a teacher's word-timestamped audio transcript,
then produce clean, accurate digital-pen annotations synchronized 1-to-1 with the teacher's voice.

COORDINATE SYSTEM:
- All coordinates (x, y, width, height, x2, y2) are percentages from 0 to 100 relative to the question image.
- (0, 0) is top-left; (100, 100) is bottom-right.

WHAT TO WRITE (IMPORTANT POINTS ONLY):
1. Write ONLY the important teaching points:
   - Key given values (e.g., "Given: (1, 2), (4, 6)")
   - Core formula / concept
   - Key substitution and calculation steps
   - Final answer / correct option
2. Do NOT write filler commentary or everything word-for-word. Keep the board clean and focused.
3. Do NOT place `highlight`, `underline`, or `circle` in empty whitespace where there is no printed text. Only use `text` and `equation` in the blank writing area (unless you are certain of a printed text target).

EXACT AUDIO-TO-PEN SYNCHRONIZATION (MOST IMPORTANT RULE):
- Look at the `Words:` timestamps `word(start-end)` in the transcript.
- For every annotation:
  * `startTime` MUST be the exact `start` of the FIRST word where the teacher starts speaking that point/equation.
  * `endTime` MUST be the exact `end` of the LAST word where the teacher finishes speaking that point/equation!
- Example: if the teacher speaks a formula from `under(16.77-17.11)` through `square.(24.13-24.55)`, set `startTime: 16.77` and `endTime: 24.55` (NOT 18.0!). The digital pen will write smoothly across those exact 7.78 seconds as the teacher speaks.
- Never finish writing an equation 5 seconds before the teacher finishes saying it!

LAYOUT & NON-OVERLAP RULES:
- Place ALL `equation` and `text` annotations strictly inside the recommended blank writing area, stacked cleanly vertically with 7-8% vertical gap so lines never overlap.
- Use "equation" for valid KaTeX LaTeX (no $ or $$ delimiters) and "text" for short plain-text labels (no LaTeX commands inside "text").
- Colors: "#1d4ed8" (blue) for steps/equations, "#0f766e" (teal) for given/notes, "#15803d" (green) for final answer.
"""


def _strip_latex_delimiters(latex: str) -> str:
    s = latex.strip()
    if s.startswith("$$") and s.endswith("$$") and len(s) > 4:
        s = s[2:-2].strip()
    elif s.startswith("$") and s.endswith("$") and len(s) > 2:
        s = s[1:-1].strip()
    return s


def _sanitize_svg_content(svg_inner: str) -> str:
    allowed = re.findall(
        r"<(?:line|path|circle|rect|polygon|polyline|text)\b[^>]*(?:/>|>[^<]*</text>)",
        svg_inner,
        flags=re.IGNORECASE,
    )
    return "".join(allowed) if allowed else svg_inner


def _analyze_image_whitespace(image_path: str) -> str:
    """Find the largest contiguous blank rectangle in 0-100% coordinates, ignoring faint watermarks."""
    with Image.open(image_path).convert("L") as gray:
        arr = np.asarray(gray)
    h, w = arr.shape
    # Dark printed text/logos are < 120; faint gray watermarks (~200+) are ignored
    dark = arr < 120

    rows, cols = 20, 20
    occ = np.zeros((rows, cols), dtype=bool)
    for r in range(rows):
        for c in range(cols):
            cell = dark[int(r * h / rows) : int((r + 1) * h / rows), int(c * w / cols) : int((c + 1) * w / cols)]
            occ[r, c] = cell.mean() > 0.004

    # Find largest empty rectangle using histogram method
    heights = [0] * cols
    best_area = 0
    best_rect = (50, 40, 95, 88)  # fallback (x1, y1, x2, y2) in %

    for r in range(rows):
        for c in range(cols):
            heights[c] = 0 if occ[r, c] else heights[c] + 1
        # Largest rectangle in histogram
        stack: list[int] = []
        for c in range(cols + 1):
            cur_h = heights[c] if c < cols else 0
            while stack and heights[stack[-1]] > cur_h:
                height_cells = heights[stack.pop()]
                left_c = stack[-1] + 1 if stack else 0
                width_cells = c - left_c
                area = height_cells * width_cells
                # Prefer rectangles with at least 25% width and 20% height
                if area > best_area and width_cells >= 5 and height_cells >= 4:
                    best_area = area
                    best_rect = (
                        left_c * 5 + 2,
                        (r - height_cells + 1) * 5 + 2,
                        c * 5 - 2,
                        (r + 1) * 5 - 2,
                    )
            stack.append(c)

    x1, y1, x2, y2 = best_rect
    return (
        f"LARGEST BLANK WRITING AREA: x={x1}% to {x2}% (width {x2 - x1}%), "
        f"y={y1}% to {y2}% (height {y2 - y1}%). "
        f"Place ALL equation, text, and diagram annotations strictly inside x={x1}%..{x2 - 5}%, y={y1}%..{y2}% "
        f"so they NEVER touch any printed question text or options."
    )


def _call_groq(user_prompt: str, api_key: str) -> str:
    model_name = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    payload = {
        "model": model_name,
        "temperature": 0.2,
        "max_tokens": 4096,
        "reasoning_effort": "low",
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_INSTRUCTION},
            {"role": "user", "content": user_prompt},
        ],
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    resp = requests.post(
        "https://api.groq.com/openai/v1/chat/completions",
        headers=headers,
        json=payload,
        timeout=90,
    )
    if resp.status_code == 400 and "json_validate_failed" in resp.text:
        payload.pop("response_format", None)
        resp = requests.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers=headers,
            json=payload,
            timeout=90,
        )
    if not resp.ok:
        raise RuntimeError(f"Groq API error ({resp.status_code}): {resp.text[:300]}")
    data = resp.json()
    return (data["choices"][0]["message"]["content"] or "").strip()


def _call_gemini(
    image_path: str,
    image_mime: str,
    user_prompt: str,
    api_key: str,
) -> str:
    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    client = genai.Client(api_key=api_key)
    with open(image_path, "rb") as f:
        image_bytes = f.read()

    response = client.models.generate_content(
        model=model_name,
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=image_mime),
            user_prompt,
        ],
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTION,
            response_mime_type="application/json",
            temperature=0.2,
        ),
    )
    return (response.text or "").strip()


def generate_annotations(
    image_path: str,
    image_mime: str,
    image_width: int,
    image_height: int,
    audio_duration: float,
    transcript: List[TranscriptSegment],
    api_key_override: str | None = None,
) -> Tuple[List[AnnotationItem], str]:
    override = (api_key_override or "").strip()
    gemini_env = os.getenv("GEMINI_API_KEY", "").strip()
    groq_env = os.getenv("GROQ_API_KEY", "").strip()

    if override:
        api_key = override
    elif groq_env:
        api_key = groq_env
    elif gemini_env and gemini_env != "your_gemini_api_key_here":
        api_key = gemini_env
    else:
        raise ValueError(
            "No LLM API key configured. Please set GEMINI_API_KEY or GROQ_API_KEY in backend/.env or enter one in the UI."
        )

    is_groq = api_key.startswith("gsk_")

    transcript_lines_list = []
    for seg in transcript:
        if seg.words:
            words_str = " ".join(f"{w.word}({w.start:.2f}-{w.end:.2f})" for w in seg.words)
            transcript_lines_list.append(f"[{seg.start:.2f}s - {seg.end:.2f}s] {seg.text}\n  Words: {words_str}")
        else:
            transcript_lines_list.append(f"[{seg.start:.2f}s - {seg.end:.2f}s] {seg.text}")
    transcript_lines = "\n".join(transcript_lines_list)

    layout_hint = _analyze_image_whitespace(image_path) if is_groq else ""
    layout_block = f"\nIMAGE LAYOUT ANALYSIS:\n{layout_hint}\n" if layout_hint else ""

    user_prompt = f"""Analyze this question image ({image_width}x{image_height}px) and the teacher's audio transcript (total duration: {audio_duration:.2f}s).
{layout_block}
TRANSCRIPT:
{transcript_lines}

Return a JSON object with this exact structure:
{{
  "layout_notes": "Brief note describing where the printed question is and where blank space for writing is located.",
  "annotations": [
    {{
      "id": "ann_1",
      "type": "equation" | "text" | "highlight" | "underline" | "arrow" | "circle" | "diagram",
      "content": "LaTeX for equation, plain text for text, or SVG elements for diagram (empty string for highlight/underline/arrow/circle)",
      "x": 55.0,
      "y": 15.0,
      "width": 35.0,
      "height": 7.0,
      "x2": null,
      "y2": null,
      "startTime": 1.2,
      "endTime": 3.4,
      "color": "#1d4ed8",
      "fontSize": 22,
      "strokeWidth": 3,
      "stepLabel": "Step 1"
    }}
  ]
}}

Make sure all equations are mathematically accurate, synchronized with the exact timestamps in the transcript, and positioned cleanly without covering the printed question text."""

    if is_groq:
        raw_text = _call_groq(user_prompt, api_key)
    else:
        raw_text = _call_gemini(image_path, image_mime, user_prompt, api_key)

    if not raw_text:
        raise RuntimeError("LLM returned an empty response.")

    start_idx = raw_text.find("{")
    end_idx = raw_text.rfind("}")
    if start_idx != -1 and end_idx != -1 and end_idx > start_idx:
        raw_text = raw_text[start_idx : end_idx + 1]

    data = json.loads(raw_text)
    layout_notes = str(data.get("layout_notes", ""))
    raw_annotations = data.get("annotations", [])

    cleaned: List[AnnotationItem] = []
    for idx, item in enumerate(raw_annotations):
        try:
            ann_type = AnnotationType(str(item.get("type", "text")).lower())
            content = str(item.get("content", "") or "")
            if ann_type == AnnotationType.TEXT and ("\\text" in content or "\\sqrt" in content or "\\frac" in content):
                ann_type = AnnotationType.EQUATION
            if ann_type == AnnotationType.EQUATION:
                content = _strip_latex_delimiters(content)
            elif ann_type == AnnotationType.DIAGRAM:
                content = _sanitize_svg_content(content)

            x = max(0.0, min(98.0, float(item.get("x", 10.0))))
            y = max(0.0, min(98.0, float(item.get("y", 10.0))))
            width = item.get("width")
            height = item.get("height")
            x2 = item.get("x2")
            y2 = item.get("y2")

            start_t = max(0.0, min(max(0.0, audio_duration - 0.5), float(item.get("startTime", 0.0))))
            end_t = float(item.get("endTime", start_t + 1.5))
            if end_t <= start_t:
                end_t = min(audio_duration, start_t + 1.5)
            end_t = min(audio_duration, end_t)
            if end_t <= start_t:
                start_t = max(0.0, end_t - 0.5)

            cleaned.append(
                AnnotationItem(
                    id=str(item.get("id") or f"ann_{idx + 1}"),
                    type=ann_type,
                    content=content,
                    x=round(x, 2),
                    y=round(y, 2),
                    width=round(max(1.0, min(100.0, float(width))), 2) if width is not None else 25.0,
                    height=round(max(1.0, min(100.0, float(height))), 2) if height is not None else 6.0,
                    x2=round(max(0.0, min(100.0, float(x2))), 2) if x2 is not None else None,
                    y2=round(max(0.0, min(100.0, float(y2))), 2) if y2 is not None else None,
                    startTime=round(start_t, 2),
                    endTime=round(end_t, 2),
                    color=str(item.get("color") or "#1d4ed8"),
                    fontSize=max(12.0, min(64.0, float(item.get("fontSize") or 22.0))),
                    strokeWidth=max(1.5, min(16.0, float(item.get("strokeWidth") or 3.0))),
                    stepLabel=item.get("stepLabel"),
                )
            )
        except Exception:
            continue

    cleaned.sort(key=lambda a: a.startTime)
    return cleaned, layout_notes
