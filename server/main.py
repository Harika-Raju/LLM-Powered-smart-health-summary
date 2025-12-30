# server/main.py
import os
import json
import uuid
import traceback
from pathlib import Path
from typing import Optional, List, Dict, Any

import requests
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Configuration (can be overridden by env)
OLLAMA_GENERATE = os.environ.get("OLLAMA_GENERATE", "http://localhost:11434/api/generate")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "qwen2.5:3b")
DATA_DIR = Path(os.environ.get("DATA_DIR", "data"))
MAX_REPORT_CHARS = int(os.environ.get("MAX_REPORT_CHARS", "20000"))
# chunk size for extraction (characters). Tune as needed.
CHUNK_SIZE = int(os.environ.get("CHUNK_SIZE", "6000"))

DATA_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Report Summarizer Backend")

# Allow local dev CORS (tighten for production)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Simple health check
@app.get("/health")
def health():
    return {"ok": True, "msg": "server alive"}


# helper: call ollama (robust)
def call_ollama(prompt: str, max_tokens: int = 512, temperature: float = 0.0, timeout: int = 120) -> str:
    """
    Calls Ollama generate endpoint and returns a string result.
    Raises requests.HTTPError if the HTTP status is not OK.
    """
    payload = {
        "model": OLLAMA_MODEL,
        "prompt": prompt,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "stream": False,
    }
    print(f"[OLLAMA] POST -> {OLLAMA_GENERATE} (model={OLLAMA_MODEL}, max_tokens={max_tokens}) prompt_len={len(prompt)}")
    resp = requests.post(OLLAMA_GENERATE, json=payload, headers={"Content-Type": "application/json"}, timeout=timeout)
    resp.raise_for_status()
    # try parse common fields then fallback to text
    try:
        j = resp.json()
        if isinstance(j, dict):
            # common shapes: {"response": "..."} or {"result": "..."}
            if "response" in j:
                return j["response"]
            if "result" in j:
                return j["result"]
        # fallback: convert json to string
        return json.dumps(j)
    except ValueError:
        # not JSON — return raw text
        return resp.text


# parse json array from text (robust)
def parse_json_array_from_text(text: str) -> List[Dict[str, Any]]:
    """
    Try to parse a JSON array from arbitrary text. Returns [] on failure.
    """
    if not text:
        return []
    # direct parse
    try:
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return parsed
        if isinstance(parsed, dict):
            return [parsed]
    except Exception:
        pass
    # fallback: find first '[' and last ']' and try parse that substring
    start = text.find('[')
    end = text.rfind(']')
    if start != -1 and end != -1 and end > start:
        snippet = text[start:end+1]
        try:
            parsed = json.loads(snippet)
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass
    # nothing worked
    return []


# PDF -> markdown using docling (same as before)
def pdf_to_markdown_local(pdf_path: str) -> str:
    # lazy import to avoid heavy imports until needed
    from docling.document_converter import DocumentConverter
    converter = DocumentConverter()
    result = converter.convert(pdf_path)
    return result.document.export_to_markdown()


# Prompt templates
EXTRACTION_PROMPT_SYSTEM = (
    "You are an extraction engine. Input: a medical diagnostic report in markdown.\n"
    "Return ONLY a valid JSON array (no surrounding text) where each item is an object with EXACTLY these fields:\n"
    '{"label": string, "value": string, "unit": string or null}\n'
    "Rules:\n"
    "- Extract only lab/test rows (e.g. Haemoglobin: 13.5 g/dL)\n"
    "- Do NOT include patient names, addresses, doctor/hospital names, ages, IDs, or other metadata\n"
    "- Do NOT invent values\n"
    "- If none found, return []\n"
    "Output must be strictly parseable JSON array.\n\n"
)

SUMMARIZE_PROMPT_SYSTEM = (
    "You are a clinical summarizer. Produce a short, patient-friendly summary for the given report.\n"
    "Output format:\n"
    "Overview: <one-sentence>\n\n"
    "Abnormal findings:\n"
    "- <Lab name>: <value> <unit> (Reference: <low>-<high> <unit>) — <High/Low> — <one-line interpretation>\n\n"
    "Impression:\n"
    "- <1-2 lines>\n\n"
    "Follow-up:\n"
    "- <only if present in report>\n\n"
    "Keep total output under 300 words. Be concise and avoid medical jargon (or briefly explain it).\n\n"
)


class ChatRequest(BaseModel):
    question: str
    doc_id: Optional[str] = None


@app.post("/upload")
async def upload_pdf(file: UploadFile = File(...)):
    """
    Upload PDF -> convert to markdown -> chunked extract labels -> summarize -> return:
      { ok: True, doc_id, pdf_name, extracted: [...], summary: "..." }
    """
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF allowed")

    doc_id = uuid.uuid4().hex
    doc_dir = DATA_DIR / doc_id
    doc_dir.mkdir(parents=True, exist_ok=True)
    saved_path = doc_dir / file.filename

    # save uploaded PDF
    try:
        with saved_path.open("wb") as f:
            content = await file.read()
            f.write(content)
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to save uploaded file: {e}")

    # convert to markdown
    try:
        print(f"[UPLOAD] Converting PDF -> markdown for doc {doc_id} ({file.filename})")
        md = pdf_to_markdown_local(str(saved_path))
        (doc_dir / "report.md").write_text(md, encoding="utf-8")
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to convert PDF to markdown: {e}")

    # Truncate for prompt (we'll chunk this truncated text)
    md_for_prompt = md[:MAX_REPORT_CHARS]
    print(f"[UPLOAD] md length={len(md)}, md_for_prompt length={len(md_for_prompt)} (MAX={MAX_REPORT_CHARS})")

    # ---------- chunked extraction ----------
    all_extracted = []
    try:
        if not md_for_prompt.strip():
            print(f"[UPLOAD] markdown is empty after truncation for doc {doc_id}")
            extracted = []
        else:
            print(f"[UPLOAD] Starting chunked extraction for doc {doc_id} (CHUNK_SIZE={CHUNK_SIZE})")
            # split into character chunks
            chunks = [md_for_prompt[i:i+CHUNK_SIZE] for i in range(0, len(md_for_prompt), CHUNK_SIZE)]
            for idx, chunk in enumerate(chunks, start=1):
                chunk_prompt = EXTRACTION_PROMPT_SYSTEM + f"\n# Chunk {idx}/{len(chunks)}\nReport:\n\n" + chunk
                try:
                    print(f"[UPLOAD] calling extraction for doc {doc_id} chunk {idx}/{len(chunks)} chunk_len={len(chunk)}")
                    raw_chunk_ex = call_ollama(chunk_prompt, max_tokens=1024, temperature=0.0, timeout=180)
                    # parse
                    parsed_chunk = parse_json_array_from_text(raw_chunk_ex if isinstance(raw_chunk_ex, str) else str(raw_chunk_ex))
                    if parsed_chunk:
                        print(f"[UPLOAD] parsed {len(parsed_chunk)} items from chunk {idx}")
                        all_extracted.extend(parsed_chunk)
                    else:
                        print(f"[UPLOAD] no items parsed from chunk {idx}")
                except requests.HTTPError as http_e:
                    # log and continue with next chunk
                    print(f"[UPLOAD] HTTP error calling Ollama for chunk {idx}: {http_e} (continuing)")
                    traceback.print_exc()
                except Exception as ex:
                    print(f"[UPLOAD] error extracting chunk {idx}: {ex} (continuing)")
                    traceback.print_exc()

            # dedupe extracted items by label+value
            deduped = []
            seen = set()
            for item in all_extracted:
                label = str(item.get("label", "")).strip()
                value = str(item.get("value", "")).strip()
                key = (label.lower(), value)
                if key not in seen:
                    deduped.append(item)
                    seen.add(key)
            extracted = deduped
            print(f"[UPLOAD] extraction completed for doc {doc_id}; total_items={len(extracted)}")
    except Exception:
        traceback.print_exc()
        extracted = []

    # save extracted JSON
    try:
        (doc_dir / "extracted.json").write_text(json.dumps(extracted, indent=2), encoding="utf-8")
    except Exception as e:
        print(f"[UPLOAD] failed to write extracted.json: {e}")
        traceback.print_exc()

    # ---------- summarization (single call) ----------
    summary_text = ""
    try:
        if md_for_prompt.strip():
            print(f"[UPLOAD] calling summarization for doc {doc_id}")
            summary_raw = call_ollama(SUMMARIZE_PROMPT_SYSTEM + "\nReport:\n\n" + md_for_prompt, max_tokens=400, temperature=0.2, timeout=180)
            summary_text = summary_raw if isinstance(summary_raw, str) else str(summary_raw)
            print(f"[UPLOAD] summarization complete for doc {doc_id}; summary_len={len(summary_text)}")
        else:
            summary_text = ""
    except requests.HTTPError as e:
        print(f"[UPLOAD] summarization HTTP error: {e}")
        traceback.print_exc()
        summary_text = ""
    except Exception:
        traceback.print_exc()
        summary_text = ""

    # persist summary
    try:
        (doc_dir / "summary.txt").write_text(summary_text, encoding="utf-8")
    except Exception as e:
        print(f"[UPLOAD] failed to write summary.txt: {e}")
        traceback.print_exc()

    return {
        "ok": True,
        "doc_id": doc_id,
        "pdf_name": file.filename,
        "extracted": extracted,
        "summary": summary_text,
    }


@app.post("/chat")
def chat(req: ChatRequest):
    """
    Use stored doc context (if provided) + summary to answer a question via Ollama.
    Returns { ok: True, answer: "..." }
    """
    question = req.question.strip()
    doc_id = req.doc_id

    if not question:
        raise HTTPException(status_code=400, detail="Empty question")

    context_parts = []
    if doc_id:
        doc_dir = DATA_DIR / doc_id
        if doc_dir.exists():
            if (doc_dir / "summary.txt").exists():
                context_parts.append("SUMMARY:\n" + (doc_dir / "summary.txt").read_text(encoding="utf-8"))
            if (doc_dir / "extracted.json").exists():
                context_parts.append("EXTRACTED:\n" + (doc_dir / "extracted.json").read_text(encoding="utf-8"))

    # Build prompt for chat
    chat_prompt = (
        "You are a careful assistant. Use the provided SUMMARY and EXTRACTED values as the only context to answer the user's question. "
        "Do NOT provide medical advice or treatment instructions; if asked for clinical guidance, advise to consult a physician.\n\n"
    )
    if context_parts:
        chat_prompt += "\n\n".join(context_parts) + "\n\n"
    chat_prompt += f"QUESTION:\n{question}\n"

    try:
        print(f"[CHAT] calling Ollama for question (doc_id={doc_id}) prompt_len={len(chat_prompt)}")
        resp = call_ollama(chat_prompt, max_tokens=512, temperature=0.2, timeout=180)
        answer = resp if isinstance(resp, str) else str(resp)
        print(f"[CHAT] got answer len={len(answer)}")
    except requests.HTTPError as e:
        print(f"[CHAT] Ollama HTTP error: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Ollama chat failed: {e}")
    except Exception as e:
        print(f"[CHAT] Ollama chat failed: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Ollama chat failed: {e}")

    # Save chat history optionally under doc folder
    if doc_id:
        try:
            hist_file = DATA_DIR / doc_id / "chats.json"
            chats = []
            if hist_file.exists():
                try:
                    chats = json.loads(hist_file.read_text(encoding="utf-8"))
                except Exception:
                    chats = []
            chats.append({"question": question, "answer": answer})
            hist_file.write_text(json.dumps(chats, indent=2), encoding="utf-8")
        except Exception:
            print(f"[CHAT] failed to write chat history for doc {doc_id}")
            traceback.print_exc()

    return {"ok": True, "answer": answer}
