#!/usr/bin/env python
# vim:fileencoding=UTF-8:ts=4:sw=4
from __future__ import (unicode_literals, division, absolute_import,
                        print_function)

__license__   = 'GPL v3'
__copyright__ = '2025, Custom Plugin'
__docformat__ = 'restructuredtext en'

import os
from PyQt5.Qt import QWidget, QHBoxLayout, QVBoxLayout, QLabel, QLineEdit, QToolButton, QFileDialog, QComboBox, QCheckBox, QGroupBox, QSpinBox, QDoubleSpinBox, QPushButton
from calibre.utils.config import JSONConfig

# Configuration defaults
prefs = JSONConfig('plugins/edge_tts_audiobook')
prefs.defaults['ffmpeg_path'] = ''
prefs.defaults['voice'] = 'fr-FR-RemyMultilingualNeural'  # Default to Remy
prefs.defaults['rate'] = '+0%'
prefs.defaults['volume'] = '+0%'
prefs.defaults['temp_dir'] = ''
prefs.defaults['delete_temp'] = True
prefs.defaults['keep_mp3s'] = False
prefs.defaults['bitrate'] = '48k'

class ConfigWidget(QWidget):
    def __init__(self):
        QWidget.__init__(self)
        self.l = QVBoxLayout()
        self.setLayout(self.l)

        # FFmpeg Path
        self.ffmpeg_group = QGroupBox('Configuration FFmpeg')
        self.ffmpeg_layout = QVBoxLayout()
        self.ffmpeg_group.setLayout(self.ffmpeg_layout)
        
        self.ffmpeg_path_layout = QHBoxLayout()
        self.ffmpeg_label = QLabel('Chemin vers ffmpeg.exe :')
        self.ffmpeg_path = QLineEdit(self)
        self.ffmpeg_path.setText(prefs['ffmpeg_path'])
        self.ffmpeg_browse_btn = QToolButton(self)
        self.ffmpeg_browse_btn.setText('...')
        self.ffmpeg_browse_btn.clicked.connect(self.browse_ffmpeg)
        
        self.ffmpeg_path_layout.addWidget(self.ffmpeg_label)
        self.ffmpeg_path_layout.addWidget(self.ffmpeg_path)
        self.ffmpeg_path_layout.addWidget(self.ffmpeg_browse_btn)
        self.ffmpeg_layout.addLayout(self.ffmpeg_path_layout)
        self.l.addWidget(self.ffmpeg_group)

        # TTS Settings
        self.tts_group = QGroupBox('Paramètres TTS (Edge)')
        self.tts_layout = QVBoxLayout()
        self.tts_group.setLayout(self.tts_layout)

        # Voice Selection
        self.voice_label = QLabel('Voix :')
        self.tts_layout.addWidget(self.voice_label)

        # Filter and Refresh
        self.filter_layout = QHBoxLayout()
        self.filter_edit = QLineEdit(self)
        self.filter_edit.setPlaceholderText("Filtrer (ex: fr-FR, Remy...)")
        self.filter_edit.textChanged.connect(self.filter_voices)
        
        self.refresh_btn = QPushButton("Charger toutes les voix (Internet)")
        self.refresh_btn.clicked.connect(self.load_voices)
        
        self.filter_layout.addWidget(self.filter_edit)
        self.filter_layout.addWidget(self.refresh_btn)
        self.tts_layout.addLayout(self.filter_layout)

        self.voice_combo = QComboBox(self)
        self.voice_combo.setEditable(True) # Allow typing
        self.voice_combo.setMinimumWidth(300)
        
        # Initial population with saved voice + common ones
        self.all_voices = [
            ('fr-FR-RemyMultilingualNeural', 'fr-FR-RemyMultilingualNeural (Male) - fr-FR'),
            ('fr-FR-DeniseNeural', 'fr-FR-DeniseNeural (Female) - fr-FR'),
            ('fr-FR-HenriNeural', 'fr-FR-HenriNeural (Male) - fr-FR'),
            ('fr-FR-VivienneMultilingualNeural', 'fr-FR-VivienneMultilingualNeural (Female) - fr-FR'),
            ('en-US-AriaNeural', 'en-US-AriaNeural (Female) - en-US'),
            ('en-US-GuyNeural', 'en-US-GuyNeural (Male) - en-US'),
            ('en-GB-SoniaNeural', 'en-GB-SoniaNeural (Female) - en-GB'),
            ('en-GB-RyanNeural', 'en-GB-RyanNeural (Male) - en-GB'),
        ]
        
        current_voice = prefs['voice']
        # Ensure current is in list
        found = False
        for v_id, v_disp in self.all_voices:
            if v_id == current_voice:
                found = True
                break
        if not found:
            self.all_voices.insert(0, (current_voice, current_voice))

        self.populate_combo()
        self.voice_combo.setCurrentText(current_voice)
        
        self.tts_layout.addWidget(self.voice_combo)

        # Rate & Volume
        self.params_layout = QHBoxLayout()
        
        self.rate_label = QLabel('Vitesse (ex: +0%) :')
        self.rate_edit = QLineEdit(self)
        self.rate_edit.setText(prefs['rate'])
        self.rate_edit.setPlaceholderText("+0%")
        
        self.vol_label = QLabel('Volume (ex: +0%) :')
        self.vol_edit = QLineEdit(self)
        self.vol_edit.setText(prefs['volume'])
        self.vol_edit.setPlaceholderText("+0%")

        self.params_layout.addWidget(self.rate_label)
        self.params_layout.addWidget(self.rate_edit)
        self.params_layout.addWidget(self.vol_label)
        self.params_layout.addWidget(self.vol_edit)
        self.tts_layout.addLayout(self.params_layout)
        self.l.addWidget(self.tts_group)

        # Audio Output Settings
        self.audio_group = QGroupBox('Sortie Audio')
        self.audio_layout = QVBoxLayout()
        self.audio_group.setLayout(self.audio_layout)

        self.bitrate_layout = QHBoxLayout()
        self.bitrate_label = QLabel('Bitrate (ex: 48k, 64k) :')
        self.bitrate_edit = QLineEdit(self)
        self.bitrate_edit.setText(prefs['bitrate'])
        self.bitrate_layout.addWidget(self.bitrate_label)
        self.bitrate_layout.addWidget(self.bitrate_edit)
        self.audio_layout.addLayout(self.bitrate_layout)

        self.keep_mp3s = QCheckBox('Générer aussi les fichiers MP3 chapitre par chapitre (sous-dossier)')
        self.keep_mp3s.setChecked(prefs['keep_mp3s'])
        self.audio_layout.addWidget(self.keep_mp3s)

        self.delete_temp = QCheckBox('Nettoyer les fichiers temporaires après création')
        self.delete_temp.setChecked(prefs['delete_temp'])
        self.audio_layout.addWidget(self.delete_temp)

        self.l.addWidget(self.audio_group)
        self.l.addStretch()

    def browse_ffmpeg(self):
        path, _ = QFileDialog.getOpenFileName(self, 'Choisir ffmpeg.exe', filter='Executables (*.exe)')
        if path:
            self.ffmpeg_path.setText(path)

    def populate_combo(self):
        self.voice_combo.clear()
        for v_id, v_disp in self.all_voices:
            self.voice_combo.addItem(v_disp, v_id)

    def load_voices(self):
        import subprocess
        import json
        import sys
        
        self.refresh_btn.setEnabled(False)
        self.refresh_btn.setText("Chargement...")
        
        try:
            # Run a python one-liner to get json of voices
            cmd_json = [sys.executable, '-c', "import asyncio; import edge_tts; import json; print(json.dumps(asyncio.run(edge_tts.list_voices())))"]
            
            startupinfo = None
            if os.name == 'nt':
                startupinfo = subprocess.STARTUPINFO()
                startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
            
            process = subprocess.Popen(cmd_json, stdout=subprocess.PIPE, stderr=subprocess.PIPE, startupinfo=startupinfo)
            stdout, stderr = process.communicate()
            
            if process.returncode != 0:
                raise Exception(f"Erreur (edge-tts non installé ?): {stderr.decode('utf-8', errors='ignore')}")

            voices_data = json.loads(stdout.decode('utf-8'))
            self.all_voices = []
            for v in voices_data:
                # Format: Name (Gender) - Language
                display = f"{v['ShortName']} ({v['Gender']}) - {v['Locale']}"
                self.all_voices.append((v['ShortName'], display))
            
            self.filter_voices()
            self.refresh_btn.setText("Liste actualisée !")
            
        except Exception as e:
            self.refresh_btn.setText("Erreur")
            from calibre.gui2 import error_dialog
            error_dialog(self, 'Erreur', f"Impossible de charger les voix.\n{str(e)}", show=True)
        finally:
            self.refresh_btn.setEnabled(True)

    def filter_voices(self):
        filter_text = self.filter_edit.text().lower()
        self.voice_combo.clear()
        
        current_voice = prefs['voice']
        
        for short_name, display in self.all_voices:
            if not filter_text or filter_text in display.lower() or filter_text in short_name.lower():
                self.voice_combo.addItem(display, short_name)
        
        # Try to restore selection
        idx = self.voice_combo.findData(current_voice)
        if idx >= 0:
            self.voice_combo.setCurrentIndex(idx)

    def save_settings(self):
        prefs['ffmpeg_path'] = self.ffmpeg_path.text()
        
        # Get selected voice data
        idx = self.voice_combo.currentIndex()
        if idx >= 0:
            voice_data = self.voice_combo.itemData(idx)
            if voice_data:
                prefs['voice'] = voice_data
            else:
                prefs['voice'] = self.voice_combo.currentText()
        else:
            prefs['voice'] = self.voice_combo.currentText()
            
        prefs['rate'] = self.rate_edit.text()
        prefs['volume'] = self.vol_edit.text()
        prefs['bitrate'] = self.bitrate_edit.text()
        prefs['keep_mp3s'] = self.keep_mp3s.isChecked()
        prefs['delete_temp'] = self.delete_temp.isChecked()
