# LLM-Powered Smart Health Summary

A privacy-focused system that turns medical report PDFs into clear summaries using local LLMs. No patient data leaves the machine.

## Problem
Medical reports are long, unstructured PDFs that are hard for patients to read. Cloud LLM APIs would mean sending sensitive health data to third parties.

## Features
- Converts unstructured PDFs into LLM-friendly Markdown using Docling
- Summarizes reports with local Qwen models (no external API calls)
- Multilingual summaries: [list languages]
- Retrieval-augmented generation (RAG) for [describe: long reports / context-aware answers]
- [Interface: CLI / Streamlit / FastAPI]

## How it works
PDF -> Docling (structured Markdown) -> [chunking + retrieval, if used] -> Qwen (local) -> Summary


## Tech stack
Python, Docling, Qwen (local, via [Ollama / Hugging Face Transformers / llama.cpp]), [vector store, if used], [UI framework]

## Setup
1. Clone the repo
2. Create a virtual environment and install dependencies: `pip install -r requirements.txt`
3. Download the model: [command]
4. Run: [command]

## Example
Use a **synthetic** sample report only. Show input excerpt and generated summary.

## Results
- [Summary quality: how you checked it]
- [Latency per report on your hardware]
- [Comparison with the vision-based approach: memory, speed]

## Design decisions
- **Docling for PDF conversion:** [text-based parsing over a vision model for lower compute]
- **Local Qwen instead of an API:** health data stays on the device

## Limitations
- Summaries can contain errors and must not replace a clinician

## Disclaimer
This project is for educational purposes and is not medical advice. Do not use it for diagnosis or treatment decisions.

