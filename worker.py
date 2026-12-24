#!/usr/bin/env python
# vim:fileencoding=UTF-8:ts=4:sw=4
from __future__ import (unicode_literals, division, absolute_import,
                        print_function)

import os
import shutil
import re
try:
    from qt.core import QObject, pyqtSignal
except ImportError:
    from PyQt5.Qt import QObject, pyqtSignal

from calibre.ptempfile import PersistentTemporaryDirectory

try:
    from calibre_plugins.edge_tts_audiobook import external_tools as tools
except ImportError:
    import external_tools as tools

class Worker(QObject):
    progress_update = pyqtSignal(int, int, str) # current, total, message
    finished = pyqtSignal(bool, str) # success, message
    log_message = pyqtSignal(str)

    def __init__(self, book_path, book_id, db, opts):
        QObject.__init__(self)
        self.book_path = book_path
        self.book_id = book_id
        self.db = db
        self.opts = opts
        self.cancel_requested = False

    def run(self):
        try:
            self.do_work()
        except tools.Cancelled:
            self.finished.emit(False, "Conversion annulée par l'utilisateur.")
        except Exception as e:
            import traceback
            self.log_message.emit(traceback.format_exc())
            self.finished.emit(False, str(e))

    def do_work(self):
        self.ffmpeg = tools.find_ffmpeg(self.opts['ffmpeg_path'])
        if not self.ffmpeg:
            raise Exception("FFmpeg introuvable. Veuillez configurer le chemin dans les options du plugin.")

        self.log_message.emit("Recherche d'un Python avec edge-tts...")
        self.python, version = tools.find_python(self.opts.get('python_path', ''))
        self.log_message.emit(f"{version} : {self.python}")

        self.log_message.emit(f"Début du traitement pour : {self.book_path}")
        
        # 1. Extract Text
        self.log_message.emit("Extraction du texte de l'EPUB...")
        try:
            chapters = self.extract_text_from_epub(self.book_path)
        except Exception as e:
            raise Exception(f"Erreur lors de l'extraction du texte : {e}")
        
        if not chapters:
            raise Exception("Aucun chapitre ou texte trouvé dans l'EPUB.")

        self.log_message.emit(f"{len(chapters)} chapitres trouvés.")

        # 2. Prepare Temp Directory
        temp_dir = PersistentTemporaryDirectory(prefix='calibre_edge_tts_')
        self.log_message.emit(f"Dossier temporaire : {temp_dir}")

        mp3_files = []
        
        # 3. Generate Audio (text is sent to Microsoft by edge-tts)
        total_steps = len(chapters) + 1 # +1 for merge

        for i, (title, text) in enumerate(chapters):
            if self.cancel_requested:
                self.finished.emit(False, "Conversion annulée par l'utilisateur.")
                return

            # Limited to 80 characters: long titles would exceed the Windows path limit
            safe_title = "".join([c for c in title if c.isalnum() or c in (' ', '-', '_')])[:80].strip()
            if not safe_title:
                safe_title = f"Chapitre_{i+1}"
            
            filename = f"{i+1:03d}_{safe_title}.mp3"
            filepath = os.path.join(temp_dir, filename)
            
            self.progress_update.emit(i, total_steps, f"TTS ({i+1}/{len(chapters)}): {title}")
            self.log_message.emit(f"[{i+1}/{len(chapters)}] Génération audio : {title}...")

            try:
                self.generate_tts(text, filepath)
                self.log_message.emit(f"   -> OK : {filename}")
            except tools.Cancelled:
                raise
            except Exception as e:
                self.log_message.emit(f"   -> ERREUR sur ce chapitre : {str(e)}")
                raise e
            
            mp3_files.append((title, filepath))

        # 4. Merge and Convert to M4B
        if self.cancel_requested:
            self.finished.emit(False, "Conversion annulée par l'utilisateur.")
            return

        self.progress_update.emit(total_steps - 1, total_steps, "Assemblage et conversion M4B...")
        self.log_message.emit("Début de l'assemblage avec FFmpeg...")
        output_m4b = os.path.join(temp_dir, "audiobook.m4b")
        
        self.merge_audio(mp3_files, output_m4b)
        self.log_message.emit(f"Fichier M4B créé : {output_m4b}")

        # 5. Add to Calibre
        self.log_message.emit("Ajout du fichier M4B à la bibliothèque Calibre...")
        # new_api is the thread-safe API of Calibre. It returns False when a M4B is already
        # there and the user did not agree to replace it.
        if not self.db.new_api.add_format(self.book_id, 'M4B', output_m4b,
                                          replace=bool(self.opts.get('replace_m4b')), run_hooks=False):
            raise Exception("Ce livre possède déjà un M4B, qui n'a pas été remplacé. "
                            f"Le nouveau fichier reste disponible jusqu'à la fermeture de Calibre : {output_m4b}")
        self.log_message.emit("Format M4B ajouté avec succès.")

        # 6. Cleanup or Keep MP3s
        if self.opts['keep_mp3s']:
            book_path_dir = os.path.dirname(self.book_path)
            mp3_export_dir = tools.free_path(os.path.join(book_path_dir, "MP3_Chapters"))
            os.makedirs(mp3_export_dir)

            for _, mp3_path in mp3_files:
                shutil.copy(mp3_path, mp3_export_dir)
            self.log_message.emit(f"Fichiers MP3 sauvegardés dans : {mp3_export_dir}")

        if self.opts['delete_temp']:
            try:
                shutil.rmtree(temp_dir, ignore_errors=True)
                self.log_message.emit("Fichiers temporaires supprimés.")
            except Exception as e:
                self.log_message.emit(f"Impossible de supprimer le dossier temporaire : {e}")

        self.finished.emit(True, "Conversion terminée avec succès !")

    def extract_text_from_epub(self, epub_path):
        chapters = []
        from calibre.ebooks.oeb.polish.container import get_container
        from calibre.ebooks.oeb.polish.toc import get_toc
        from html.parser import HTMLParser

        class TextExtractor(HTMLParser):
            def __init__(self):
                super().__init__()
                self.text = []
                self.skipped = [] # open tags whose content must not be read aloud
            
            def handle_starttag(self, tag, attrs):
                if tag in ('head', 'script', 'style', 'svg'):
                    self.skipped.append(tag)
            
            def handle_endtag(self, tag):
                if tag in self.skipped:
                    del self.skipped[self.skipped.index(tag):]
            
            def handle_data(self, data):
                if not self.skipped:
                    self.text.append(data)
            
            def get_text(self):
                return ' '.join(self.text)

        container = get_container(epub_path)
        
        toc = get_toc(container)
        toc_map = {}
        def map_toc(node):
            # Calibre nodes have title, dest (file name inside the book) and frag
            if node.dest and node.title and node.dest not in toc_map:
                toc_map[node.dest] = node.title
            for child in node.children:
                map_toc(child)
        for node in toc:
            map_toc(node)

        for name, is_linear in container.spine_names:
            if not container.has_name(name):
                continue
            
            mime = container.mime_map.get(name, '')
            if 'html' not in mime and 'xml' not in mime:
                continue

            raw_html = container.raw_data(name)
            
            # Use simple HTMLParser
            try:
                # raw_data returns bytes, need to decode if not already string
                if isinstance(raw_html, bytes):
                    raw_html = raw_html.decode('utf-8', errors='replace')
                
                parser = TextExtractor()
                parser.feed(raw_html)
                text = parser.get_text()
                
                # Simple cleanup of extra whitespace
                text = ' '.join(text.split())
                
                if len(text) < 100: 
                    self.log_message.emit(f"Texte de moins de 100 caractères ignoré : {name}")
                    continue

                title = toc_map.get(name, f"Partie {len(chapters)+1}")
                chapters.append((title, text))
            except Exception as e:
                self.log_message.emit(f"Fichier illisible ignoré : {name} ({e})")
                continue
            
        return chapters

    def is_cancelled(self):
        return self.cancel_requested

    def generate_tts(self, text, output_file):
        tools.generate_tts(self.python, text, output_file, self.opts['voice'], self.opts['rate'],
                           self.opts['volume'], cancelled=self.is_cancelled, log=self.log_message.emit)

    def merge_audio(self, mp3_files, output_file):
        list_file_path = os.path.join(os.path.dirname(output_file), 'files.txt')
        with open(list_file_path, 'w', encoding='utf-8') as f:
            for _, path in mp3_files:
                safe_path = path.replace('\\', '/').replace("'", "'\\''")
                f.write(f"file '{safe_path}'\n")

        metadata_file_path = os.path.join(os.path.dirname(output_file), 'metadata.txt')
        self.create_ffmpeg_metadata(mp3_files, metadata_file_path)

        bitrate = self.opts.get('bitrate', '48k')
        
        cmd = [
            self.ffmpeg,
            '-f', 'concat',
            '-safe', '0',
            '-i', list_file_path,
            '-i', metadata_file_path,
            '-map_metadata', '1',
            '-c:a', 'aac',
            '-b:a', bitrate,
            '-vn', 
            output_file
        ]
        
        returncode, _, stderr = tools.run_command(cmd, cancelled=self.is_cancelled)
        
        if returncode != 0:
            raise Exception(f"Erreur FFmpeg: {stderr.decode('utf-8', errors='ignore')}")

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
                f.write(f"title={tools.ffmeta_escape(title)}\n")

    def get_duration(self, file_path):
        _, _, stderr = tools.run_command([self.ffmpeg, '-i', file_path])
        
        out = stderr.decode('utf-8', errors='ignore')
        match = re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)', out)
        if match:
            h, m, s = match.groups()
            return int(h) * 3600 + int(m) * 60 + float(s)
        return 0
