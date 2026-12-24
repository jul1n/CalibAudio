# EPUB to M4B Converter (Standalone)

A standalone tool to convert EPUB ebooks into M4B audiobooks using Microsoft Edge's TTS voices.

**The text of the book is sent to Microsoft's online voice service**, which returns the audio. An internet connection is required.

## Prerequisites

1.  **Python 3.8+** installed.
2.  **FFmpeg** installed and added to your system PATH (or you can specify the full path in the app).

## Installation

1.  Open a terminal in this folder.
2.  Install dependencies:
    ```bash
    pip install -r requirements.txt
    ```

## Usage

1.  Run the application:
    ```bash
    python main.py
    ```
2.  **Browse** to select your EPUB file.
3.  Select a **Voice** (e.g., `fr-FR-YvetteNeural`).
4.  (Optional) Adjust **Rate** (e.g., `+10%`) or **Volume**.
5.  Click **Start Conversion**.

The M4B file will be created in the same folder as your EPUB. If an audiobook with the same name is already there, the app asks whether to keep both, replace it or cancel.
