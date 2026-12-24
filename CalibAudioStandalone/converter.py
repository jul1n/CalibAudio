import os
import shutil
import tempfile
import subprocess
import re
import time
import asyncio
import ebooklib
from ebooklib import epub
from bs4 import BeautifulSoup
from PyQt5.QtCore import QObject, pyqtSignal

def find_ffmpeg(path):
    """Accepts a full path or a command name such as "ffmpeg", looked up in the PATH."""
    path = path.strip().strip('"')
    if os.path.isfile(path):
        return path
    return shutil.which(path or 'ffmpeg')

def default_output_path(epub_path):
    return os.path.splitext(epub_path)[0] + '.m4b'

def free_path(path):
    """path if nothing is there, otherwise "name (2).ext", "name (3).ext"..."""
    base, ext = (path, '') if os.path.isdir(path) else os.path.splitext(path)
    candidate, n = path, 2
    while os.path.exists(candidate):
        candidate = f"{base} ({n}){ext}"
        n += 1
    return candidate

def ffmeta_escape(text):
    return re.sub(r'([=;#\\])', r'\\\1', ' '.join(text.split()))

class Converter(QObject):
    progress_update = pyqtSignal(int, int, str)
    log_message = pyqtSignal(str)
    finished = pyqtSignal(bool, str)

    def __init__(self, epub_path, ffmpeg_path, voice, rate, volume, keep_mp3s=False, overwrite=False):
        super().__init__()
        self.epub_path = epub_path
        self.ffmpeg_path = ffmpeg_path
        self.voice = voice
        self.rate = rate
        self.volume = volume
        self.keep_mp3s = keep_mp3s
        self.overwrite = overwrite
        self.cancel_requested = False

    def run(self):
        try:
            self.do_work()
        except Exception as e:
            import traceback
            self.log_message.emit(traceback.format_exc())
            self.finished.emit(False, str(e))

    def do_work(self):
        ffmpeg = find_ffmpeg(self.ffmpeg_path)
        if not ffmpeg:
            raise Exception("FFmpeg executable not found.")
        self.ffmpeg_path = ffmpeg

        self.log_message.emit(f"Processing: {self.epub_path}")
        
        # 1. Extract Text
        self.log_message.emit("Extracting text from EPUB...")
        chapters = self.extract_text(self.epub_path)
        
        if not chapters:
            raise Exception("No chapters found in EPUB.")
        
        self.log_message.emit(f"Found {len(chapters)} chapters.")

        # 2. Temp Dir
        temp_dir = tempfile.mkdtemp(prefix="calibaudio_")
        self.log_message.emit(f"Temp directory: {temp_dir}")
        try:
            self.convert(chapters, temp_dir)
        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)

    def convert(self, chapters, temp_dir):
        mp3_files = []
        total_steps = len(chapters) + 1

        # 3. Generate Audio
        import edge_tts
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)

        for i, (title, text) in enumerate(chapters):
            if self.cancel_requested:
                self.finished.emit(False, "Cancelled by user.")
                return

            safe_title = "".join([c for c in title if c.isalnum() or c in (' ', '-', '_')])[:80].strip()
            if not safe_title:
                safe_title = f"Chapter_{i+1}"
            
            filename = f"{i+1:03d}_{safe_title}.mp3"
            filepath = os.path.join(temp_dir, filename)
            
            self.progress_update.emit(i, total_steps, f"TTS ({i+1}/{len(chapters)}): {title}")
            self.log_message.emit(f"[{i+1}/{len(chapters)}] Generating audio: {title}...")

            try:
                self.generate_with_retries(loop, text, filepath)
            except Exception as e:
                self.log_message.emit(f"Error generating chapter: {e}")
                raise e
            
            mp3_files.append((title, filepath))

        loop.close()

        # 4. Merge
        if self.cancel_requested:
            self.finished.emit(False, "Cancelled by user.")
            return

        self.progress_update.emit(total_steps - 1, total_steps, "Merging to M4B...")
        self.log_message.emit("Merging with FFmpeg...")
        
        # The audiobook is only put in place once complete, so a failure never damages an existing file
        temp_m4b = os.path.join(temp_dir, "audiobook.m4b")
        self.merge_audio(mp3_files, temp_m4b)

        output_m4b = default_output_path(self.epub_path)
        if not self.overwrite:
            output_m4b = free_path(output_m4b)
        partial = free_path(output_m4b + ".part")
        try:
            shutil.copyfile(temp_m4b, partial)
            os.replace(partial, output_m4b)
        except OSError:
            if os.path.exists(partial):
                os.remove(partial)
            raise
        self.log_message.emit(f"Created M4B: {output_m4b}")

        # 5. Cleanup
        if self.keep_mp3s:
            mp3_export_dir = free_path(os.path.splitext(self.epub_path)[0] + "_MP3s")
            os.makedirs(mp3_export_dir)
            for _, mp3_path in mp3_files:
                shutil.copy(mp3_path, mp3_export_dir)
            self.log_message.emit(f"MP3s saved to: {mp3_export_dir}")

        self.finished.emit(True, f"Conversion completed successfully!\n{output_m4b}")

    def extract_text(self, epub_path):
        book = epub.read_epub(epub_path)
        chapters = []
        
        # Simple extraction: iterate over items of type DOCUMENT
        # This might need refinement to respect TOC order perfectly, 
        # but EbookLib's get_items_of_type(ebooklib.ITEM_DOCUMENT) usually gives spine order.
        
        # Better approach: Iterate spine
        for item_id in book.spine:
            item = book.get_item_with_id(item_id[0])
            if not item:
                continue
                
            if item.get_type() == ebooklib.ITEM_DOCUMENT:
                soup = BeautifulSoup(item.get_content(), 'html.parser')
                
                # Cleanup
                for tag in soup(['head', 'script', 'style', 'img', 'svg']):
                    tag.decompose()
                
                text = soup.get_text(separator=' ', strip=True)
                if len(text) < 100:
                    continue
                
                # Try to find a title
                title = f"Chapter {len(chapters)+1}"
                h1 = soup.find('h1')
                if h1:
                    title = h1.get_text(strip=True)
                elif soup.find('h2'):
                    title = soup.find('h2').get_text(strip=True)
                
                chapters.append((title, text))
                
        return chapters

    def generate_with_retries(self, loop, text, output_file, waits=(5, 20)):
        # A short network failure must not lose the chapters already done
        for wait in waits:
            try:
                return loop.run_until_complete(self.generate_tts(text, output_file))
            except (ValueError, TypeError):
                raise # wrong voice, rate or volume: trying again is useless
            except Exception as e:
                self.log_message.emit(f"Failed ({e}). Trying again in {wait} seconds...")
                end = time.monotonic() + wait
                while time.monotonic() < end and not self.cancel_requested:
                    time.sleep(0.2)
                if self.cancel_requested:
                    raise Exception("Cancelled by user.")
        return loop.run_until_complete(self.generate_tts(text, output_file))

    async def generate_tts(self, text, output_file):
        import edge_tts
        communicate = edge_tts.Communicate(text, self.voice, rate=self.rate, volume=self.volume)
        await communicate.save(output_file)

    def merge_audio(self, mp3_files, output_file):
        list_file_path = os.path.join(os.path.dirname(mp3_files[0][1]), 'files.txt')
        with open(list_file_path, 'w', encoding='utf-8') as f:
            for _, path in mp3_files:
                safe_path = path.replace('\\', '/').replace("'", "'\\''")
                f.write(f"file '{safe_path}'\n")

        metadata_file_path = os.path.join(os.path.dirname(mp3_files[0][1]), 'metadata.txt')
        self.create_ffmpeg_metadata(mp3_files, metadata_file_path)

        cmd = [
            self.ffmpeg_path,
            '-f', 'concat',
            '-safe', '0',
            '-i', list_file_path,
            '-i', metadata_file_path,
            '-map_metadata', '1',
            '-c:a', 'aac',
            '-b:a', '64k',
            '-vn',
            output_file
        ]
        
        if os.name == 'nt':
            startupinfo = subprocess.STARTUPINFO()
            startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        else:
            startupinfo = None

        process = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, startupinfo=startupinfo)
        _, stderr = process.communicate()
        
        if process.returncode != 0:
            raise Exception(f"FFmpeg Error: {stderr.decode('utf-8', errors='ignore')}")

    def create_ffmpeg_metadata(self, mp3_files, output_path):
        chapters_info = []
        current_start = 0
        
        for title, path in mp3_files:
            duration = self.get_duration(path)
            end = current_start + duration
            chapters_info.append((title, int(current_start * 1000), int(end * 1000))) 
            current_start = end
            
        with open(output_path, 'w', encoding='utf-8') as f:
            f.write(";FFMETADATA1\n")
            for title, start, end in chapters_info:
                f.write("[CHAPTER]\n")
                f.write("TIMEBASE=1/1000\n")
                f.write(f"START={start}\n")
                f.write(f"END={end}\n")
                f.write(f"title={ffmeta_escape(title)}\n")

    def get_duration(self, file_path):
        cmd = [self.ffmpeg_path, '-i', file_path]
        if os.name == 'nt':
            startupinfo = subprocess.STARTUPINFO()
            startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        else:
            startupinfo = None
            
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, startupinfo=startupinfo)
        _, stderr = p.communicate()
        
        out = stderr.decode('utf-8', errors='ignore')
        match = re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)', out)
        if match:
            h, m, s = match.groups()
            return int(h) * 3600 + int(m) * 60 + float(s)
        return 0
