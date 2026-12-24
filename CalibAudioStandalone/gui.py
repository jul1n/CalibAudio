import sys
import os
import asyncio
from PyQt5.QtWidgets import (
    QMainWindow, QWidget, QVBoxLayout, QHBoxLayout, QLabel, 
    QLineEdit, QPushButton, QFileDialog, QComboBox, QCheckBox, 
    QProgressBar, QTextEdit, QMessageBox, QGroupBox, QFormLayout
)
from PyQt5.QtCore import QThread, pyqtSignal, Qt

from converter import Converter, default_output_path, find_ffmpeg, free_path

class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("EPUB to M4B Converter (Edge TTS)")
        self.resize(600, 500)
        
        central_widget = QWidget()
        self.setCentralWidget(central_widget)
        layout = QVBoxLayout(central_widget)
        
        # Created first: load_voices writes in it when the voices cannot be downloaded
        self.log_view = QTextEdit()
        self.log_view.setReadOnly(True)

        # File Selection
        file_group = QGroupBox("Input File")
        file_layout = QHBoxLayout()
        self.file_path_edit = QLineEdit()
        self.browse_btn = QPushButton("Browse...")
        self.browse_btn.clicked.connect(self.browse_file)
        file_layout.addWidget(self.file_path_edit)
        file_layout.addWidget(self.browse_btn)
        file_group.setLayout(file_layout)
        layout.addWidget(file_group)
        
        # Settings
        settings_group = QGroupBox("Settings")
        form_layout = QFormLayout()
        
        self.voice_combo = QComboBox()
        self.load_voices()
        form_layout.addRow("Voice:", self.voice_combo)
        
        self.rate_edit = QLineEdit("+0%")
        form_layout.addRow("Rate:", self.rate_edit)
        
        self.volume_edit = QLineEdit("+0%")
        form_layout.addRow("Volume:", self.volume_edit)
        
        self.keep_mp3s_chk = QCheckBox("Keep intermediate MP3 files")
        form_layout.addRow(self.keep_mp3s_chk)
        
        self.ffmpeg_path_edit = QLineEdit("ffmpeg") # Default assumption
        form_layout.addRow("FFmpeg Path:", self.ffmpeg_path_edit)
        
        settings_group.setLayout(form_layout)
        layout.addWidget(settings_group)
        
        # Progress
        self.progress_bar = QProgressBar()
        layout.addWidget(self.progress_bar)
        
        # Log
        layout.addWidget(self.log_view)
        self.log_message("The text of the book is sent to Microsoft's online voice service, which returns the audio.")
        
        # Buttons
        btn_layout = QHBoxLayout()
        self.start_btn = QPushButton("Start Conversion")
        self.start_btn.clicked.connect(self.start_conversion)
        self.cancel_btn = QPushButton("Cancel")
        self.cancel_btn.clicked.connect(self.cancel_conversion)
        self.cancel_btn.setEnabled(False)
        
        btn_layout.addStretch()
        btn_layout.addWidget(self.start_btn)
        btn_layout.addWidget(self.cancel_btn)
        layout.addLayout(btn_layout)
        
        self.worker_thread = None
        self.converter = None

    def browse_file(self):
        path, _ = QFileDialog.getOpenFileName(self, "Select EPUB", "", "EPUB Files (*.epub)")
        if path:
            self.file_path_edit.setText(path)

    def load_voices(self):
        # Run async list_voices in a sync way for UI init
        try:
            import edge_tts
            voices = asyncio.run(edge_tts.list_voices())
            # Filter for French/English or just add all
            # Let's prioritize French
            sorted_voices = sorted(voices, key=lambda v: (not v['ShortName'].startswith('fr'), v['ShortName']))
            
            for v in sorted_voices:
                self.voice_combo.addItem(f"{v['ShortName']} ({v['Gender']})", v['ShortName'])
                
            # Set default to a voice from France if available
            index = self.voice_combo.findText("fr-FR-", Qt.MatchStartsWith)
            if index >= 0:
                self.voice_combo.setCurrentIndex(index)
                
        except Exception as e:
            self.log_message(f"Error loading voices: {e}")
            self.voice_combo.addItem("en-US-AriaNeural (Default)", "en-US-AriaNeural")

    def log_message(self, msg):
        self.log_view.append(msg)

    def start_conversion(self):
        epub_path = self.file_path_edit.text()
        if not os.path.exists(epub_path):
            QMessageBox.warning(self, "Error", "Please select a valid EPUB file.")
            return
            
        ffmpeg_path = find_ffmpeg(self.ffmpeg_path_edit.text())
        if not ffmpeg_path:
             QMessageBox.warning(self, "Error", "FFmpeg not found. Please check the path.")
             return

        overwrite = False
        output_path = default_output_path(epub_path)
        if os.path.exists(output_path):
            overwrite = self.ask_overwrite(output_path)
            if overwrite is None:
                return

        self.start_btn.setEnabled(False)
        self.cancel_btn.setEnabled(True)
        self.progress_bar.setValue(0)
        self.log_view.clear()
        
        voice = self.voice_combo.currentData()
        rate = self.rate_edit.text()
        volume = self.volume_edit.text()
        keep_mp3s = self.keep_mp3s_chk.isChecked()
        
        self.worker_thread = QThread()
        self.converter = Converter(epub_path, ffmpeg_path, voice, rate, volume, keep_mp3s, overwrite)
        self.converter.moveToThread(self.worker_thread)
        
        self.worker_thread.started.connect(self.converter.run)
        self.converter.progress_update.connect(self.update_progress)
        self.converter.log_message.connect(self.log_message)
        self.converter.finished.connect(self.conversion_finished)
        self.converter.finished.connect(self.worker_thread.quit)
        self.converter.finished.connect(self.converter.deleteLater)
        self.worker_thread.finished.connect(self.worker_thread.deleteLater)
        
        self.worker_thread.start()

    def ask_overwrite(self, output_path):
        """True to replace the existing file, False to keep both, None to cancel."""
        box = QMessageBox(QMessageBox.Warning, "File already exists",
                          f"This audiobook already exists:\n{output_path}", parent=self)
        keep_btn = box.addButton(f"Keep both ({os.path.basename(free_path(output_path))})", QMessageBox.AcceptRole)
        replace_btn = box.addButton("Replace", QMessageBox.DestructiveRole)
        box.addButton(QMessageBox.Cancel)
        box.setDefaultButton(keep_btn)
        box.exec_()
        return {keep_btn: False, replace_btn: True}.get(box.clickedButton())

    def cancel_conversion(self):
        if self.converter:
            self.converter.cancel_requested = True
            self.log_message("Cancelling...")
            self.cancel_btn.setEnabled(False)

    def update_progress(self, current, total, msg):
        self.progress_bar.setMaximum(total)
        self.progress_bar.setValue(current)
        self.log_message(msg)

    def conversion_finished(self, success, message):
        self.start_btn.setEnabled(True)
        self.cancel_btn.setEnabled(False)
        if success:
            QMessageBox.information(self, "Success", message)
        else:
            QMessageBox.critical(self, "Error", message)
