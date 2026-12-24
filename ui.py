#!/usr/bin/env python
# vim:fileencoding=UTF-8:ts=4:sw=4
from __future__ import (unicode_literals, division, absolute_import,
                        print_function)

import os
try:
    from qt.core import QDialog, QVBoxLayout, QHBoxLayout, QLabel, QProgressBar, QPushButton, pyqtSignal, QThread, QTextEdit
except ImportError:
    from PyQt5.Qt import QDialog, QVBoxLayout, QHBoxLayout, QLabel, QProgressBar, QPushButton, pyqtSignal, QThread, QTextEdit
from calibre.gui2.actions import InterfaceAction
# get_icons is not imported: Calibre adds it to every module of a plugin,
# and it does not exist in calibre.gui2 (importing it prevented the plugin from loading).
from calibre.gui2 import error_dialog, info_dialog, question_dialog

# Import our components
try:
    from calibre_plugins.edge_tts_audiobook.config import prefs, ConfigWidget
    from calibre_plugins.edge_tts_audiobook.worker import Worker
except ImportError:
    # For local development/testing where package structure might differ
    import sys
    sys.path.append(os.path.dirname(__file__))
    from config import prefs, ConfigWidget
    from worker import Worker

class EdgeTTSAction(InterfaceAction):
    name = 'Edge TTS Audiobook'
    # Name, Icon path, Tooltip, Shortcut
    action_spec = ('Créer Livre Audio (Edge TTS)', 'images/icon.png',
                   'Convertir l\'EPUB sélectionné en M4B', None)

    def genesis(self):
        # Create the action
        self.qaction.triggered.connect(self.show_dialog)
        
        # Set the icon
        icon = get_icons('images/icon.png')
        if icon:
            self.qaction.setIcon(icon)
        
        # Add to menu
        # self.menu = QMenu(self.gui)
        # self.qaction.setMenu(self.menu)

    def initialization_complete(self):
        # First Run Instruction - runs after GUI is fully loaded
        if not prefs.get('welcome_shown', False):
            message = (
                '<p>Merci d\'avoir installé <b>Edge TTS Audiobook</b> !</p>'
                '<p>Pour accéder facilement à l\'extension, vous devez ajouter son icône à la barre d\'outils :</p>'
                '<ol>'
                '<li>Allez dans <b>Préférences</b> -> <b>Barres d\'outils et menus</b>.</li>'
                '<li>Sélectionnez <b>La barre d\'outils principale</b>.</li>'
                '<li>Cherchez <b>Edge TTS Audiobook</b> dans la liste de gauche et ajoutez-le à droite.</li>'
                '<li>Cliquez sur <b>Appliquer</b>.</li>'
                '</ol>'
            )
            info_dialog(self.gui, 'Installation Terminée', message, show=True)
            prefs['welcome_shown'] = True

    def show_dialog(self):
        if getattr(self, 'running', False):
            return error_dialog(self.gui, 'Conversion en cours', 'Attendez la fin de la conversion en cours, ou annulez-la.', show=True)

        # Check if a book is selected
        rows = self.gui.current_view().selectionModel().selectedRows()
        if not rows or len(rows) == 0:
            return error_dialog(self.gui, 'Aucune sélection', 'Veuillez sélectionner un livre.', show=True)
        
        # Only the first selected book is converted: the dialog says so if there are several.
        book_id = self.gui.library_view.model().id(rows[0])
        db = self.gui.current_db
        
        # Check if EPUB exists
        if not db.has_format(book_id, 'EPUB', index_is_id=True):
            return error_dialog(self.gui, 'Format manquant', 'Ce livre ne possède pas de format EPUB.', show=True)

        epub_path = db.format_abspath(book_id, 'EPUB', index_is_id=True)

        # Show Configuration / Confirmation Dialog
        # We reuse the ConfigWidget but wrap it in a Dialog that has "Start" button
        dlg = RunDialog(self.gui, epub_path, len(rows))
        if dlg.exec() == QDialog.DialogCode.Accepted:
            opts = dlg.get_options()
            opts['replace_m4b'] = False
            if db.has_format(book_id, 'M4B', index_is_id=True):
                if not question_dialog(self.gui, 'Livre audio déjà présent',
                                       'Ce livre possède déjà un fichier M4B. Il sera remplacé et ne pourra pas être récupéré. Continuer ?',
                                       default_yes=False):
                    return
                opts['replace_m4b'] = True
            # Start conversion
            self.start_conversion(book_id, epub_path, opts)

    def start_conversion(self, book_id, epub_path, opts):
        # Create progress dialog
        self.pd = ProgressDialog(self.gui)
        self.pd.show()
        
        # Create worker thread
        self.thread = QThread()
        self.worker = Worker(epub_path, book_id, self.gui.current_db, opts)
        self.worker.moveToThread(self.thread)
        
        self.thread.started.connect(self.worker.run)
        self.worker.progress_update.connect(self.pd.update_progress)
        self.worker.log_message.connect(self.pd.append_log)
        self.worker.finished.connect(self.conversion_finished)
        self.worker.finished.connect(self.thread.quit)
        self.worker.finished.connect(self.worker.deleteLater)
        self.thread.finished.connect(self.thread.deleteLater)
        
        self.pd.canceled.connect(self.cancel_worker)
        
        self.running = True
        self.thread.start()

    def cancel_worker(self):
        if hasattr(self, 'worker'):
            self.worker.cancel_requested = True

    def conversion_finished(self, success, message):
        self.running = False
        self.pd.close()
        if success:
            self.gui.library_view.model().refresh_ids([self.worker.book_id])
            self.gui.tags_view.recount()
            info_dialog(self.gui, 'Succès', message, show=True)
        else:
            error_dialog(self.gui, 'Erreur', f"Une erreur est survenue :\n{message}", show=True)

class RunDialog(QDialog):
    def __init__(self, parent, book_path, selected=1):
        QDialog.__init__(self, parent)
        self.setWindowTitle("Convertir en Livre Audio")
        self.resize(500, 400)
        
        layout = QVBoxLayout(self)
        
        lbl = QLabel(f"Livre sélectionné : {os.path.basename(book_path)}")
        layout.addWidget(lbl)
        if selected > 1:
            layout.addWidget(QLabel(f"{selected} livres sont sélectionnés : seul celui-ci sera converti."))

        privacy = QLabel("Le texte du livre sera envoyé par Internet au service de voix de Microsoft, qui renvoie l'audio.")
        privacy.setWordWrap(True)
        layout.addWidget(privacy)

        self.conf = ConfigWidget()
        layout.addWidget(self.conf)
        
        btns = QHBoxLayout()
        self.ok_btn = QPushButton("Démarrer")
        self.ok_btn.clicked.connect(self.accept)
        self.cancel_btn = QPushButton("Annuler")
        self.cancel_btn.clicked.connect(self.reject)
        
        btns.addStretch()
        btns.addWidget(self.ok_btn)
        btns.addWidget(self.cancel_btn)
        layout.addLayout(btns)

    def accept(self):
        self.conf.save_settings()
        super().accept()

    def get_options(self):
        # A copy: changing the settings during a conversion must not affect it
        return {name: prefs[name] for name in prefs.defaults}

class ProgressDialog(QDialog):
    canceled = pyqtSignal()

    def __init__(self, parent):
        QDialog.__init__(self, parent)
        self.setWindowTitle("Conversion en cours...")
        self.resize(600, 400)
        
        l = QVBoxLayout(self)
        
        self.status = QLabel("Préparation...")
        l.addWidget(self.status)
        
        self.bar = QProgressBar()
        l.addWidget(self.bar)
        
        self.log = QLabel("Log:")
        l.addWidget(self.log)
        
        self.log_view = QTextEdit()
        self.log_view.setReadOnly(True)
        l.addWidget(self.log_view)
        
        self.cancel_btn = QPushButton("Annuler")
        self.cancel_btn.clicked.connect(self.on_cancel)
        l.addWidget(self.cancel_btn)

    def update_progress(self, current, total, msg):
        self.bar.setMaximum(total)
        self.bar.setValue(current)
        self.status.setText(msg)

    def append_log(self, msg):
        self.log_view.append(msg)

    def on_cancel(self):
        self.status.setText("Annulation en cours...")
        self.canceled.emit()
