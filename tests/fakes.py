"""Faux Qt et faux Calibre : juste ce qu'il faut pour essayer le plugin sans eux.

Les noms et les signatures sont ceux du code source public de Calibre (5.0 à 9.21).
Le faux est volontairement strict : un nom absent de Calibre est absent ici.
"""

import importlib.abc
import importlib.machinery
import inspect
import os
import re
import sys
import types
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PACKAGE = 'calibre_plugins.edge_tts_audiobook'


class Signal:
    """Remplace pyqtSignal : garde en mémoire tout ce qui est émis."""

    def __init__(self, *types):
        pass

    def __set_name__(self, owner, name):
        self.name = name

    def __get__(self, obj, owner):
        if obj is None:
            return self
        signals = obj.__dict__.setdefault('_signals', {})
        return signals.setdefault(self.name, BoundSignal())


class BoundSignal:
    def __init__(self):
        self.emitted = []

    def emit(self, *args):
        self.emitted.append(args)


class QtObject:
    def __init__(self, *args, **kwargs):
        pass


def fake_module(name, **names):
    module = types.ModuleType(name)
    module.__dict__.update(names)
    sys.modules[name] = module
    return module


def install_qt():
    names = {'QObject': QtObject, 'pyqtSignal': Signal}
    for name in ('QWidget QHBoxLayout QVBoxLayout QLabel QLineEdit QToolButton QFileDialog QComboBox '
                 'QCheckBox QGroupBox QPushButton QDialog QProgressBar QThread QTextEdit '
                 'QAction QMenu QMessageBox QSpinBox QDoubleSpinBox').split():
        names[name] = type(name, (QtObject,), {})
    fake_module('qt', __path__=[])
    fake_module('qt.core', **names)
    fake_module('PyQt5', __path__=[])
    fake_module('PyQt5.QtCore', **names)
    fake_module('PyQt5.Qt', **names)  # Calibre garde cet ancien nom pour les plugins


class TOC:
    """calibre.ebooks.oeb.polish.toc.TOC : title, dest et frag, pas de href."""

    def __init__(self, title=None, dest=None, frag=None):
        self.title, self.dest, self.frag = title, dest, frag
        self.children = []

    def add(self, title, dest, frag=None):
        child = TOC(title, dest, frag)
        self.children.append(child)
        return child

    def __iter__(self):
        yield from self.children


class Container:
    def __init__(self, files, toc):
        self.files, self.toc = files, toc
        self.mime_map = {name: 'application/xhtml+xml' for name in files}

    @property
    def spine_names(self):
        for name in self.files:
            yield name, True

    def has_name(self, name):
        return name and name in self.files

    def raw_data(self, name, decode=True, normalize_to_nfc=True):
        return self.files[name]


class Cache:
    """db.new_api"""

    def __init__(self, formats=()):
        self.formats = dict(formats)

    def add_format(self, book_id, fmt, stream_or_path, replace=True, run_hooks=True, dbapi=None):
        if (book_id, fmt) in self.formats and not replace:
            return False
        with open(stream_or_path, 'rb') as f:
            self.formats[(book_id, fmt)] = f.read()
        return True


class LibraryDatabase:
    """gui.current_db : add_format n'y a pas d'argument run_hooks."""

    def __init__(self, formats=()):
        self.new_api = Cache(formats)

    def add_format(self, index, fmt, stream, index_is_id=False, path=None, notify=True, replace=True, copy_function=None):
        return self.new_api.add_format(index, fmt, stream, replace=replace, run_hooks=False, dbapi=self)


class JSONConfig(dict):
    def __init__(self, name):
        dict.__init__(self)
        self.defaults = {}

    def __missing__(self, key):
        return self.defaults[key]


def install_calibre(temp_dir):
    """temp_dir : dossier où le faux PersistentTemporaryDirectory crée ses dossiers."""
    import tempfile
    for name in ('calibre', 'calibre.utils', 'calibre.ebooks', 'calibre.ebooks.oeb',
                 'calibre.ebooks.oeb.polish', 'calibre.ebooks.metadata'):
        fake_module(name, __path__=[])

    class InterfaceAction(QtObject):
        pass

    class InterfaceActionBase:
        pass

    def dialog(*args, **kwargs):
        return None

    fake_module('calibre.customize', InterfaceActionBase=InterfaceActionBase)
    fake_module('calibre.gui2', __path__=[], error_dialog=dialog, info_dialog=dialog, question_dialog=dialog)
    fake_module('calibre.gui2.actions', InterfaceAction=InterfaceAction)
    fake_module('calibre.utils.config', JSONConfig=JSONConfig)
    fake_module('calibre.utils.zipfile', ZipFile=zipfile.ZipFile)
    fake_module('calibre.ebooks.oeb.iterator', EbookIterator=object)
    fake_module('calibre.ebooks.metadata.epub', get_metadata=dialog)
    fake_module('calibre.ptempfile', PersistentTemporaryDirectory=lambda prefix='': tempfile.mkdtemp(prefix=prefix, dir=temp_dir))
    fake_module('calibre.ebooks.oeb.polish.container', get_container=lambda path, log=None, tdir=None, tweak_mode=False: path)
    fake_module('calibre.ebooks.oeb.polish.toc', get_toc=lambda container, verify_destinations=True: container.toc)


def published_files():
    """Les fichiers que l'automatisation met dans le zip publié."""
    with open(os.path.join(ROOT, '.github', 'workflows', 'pages.yml'), encoding='utf-8') as f:
        return re.search(r'zip -X \S+\.zip (.+)', f.read()).group(1).split()


class PluginLoader(importlib.abc.MetaPathFinder, importlib.abc.InspectLoader):
    """Charge le plugin comme Calibre : seulement les fichiers du zip, et get_icons ajouté à chaque module."""

    def __init__(self):
        self.sources = {}
        for name in published_files():
            if name.endswith('.py'):
                module = PACKAGE if name == '__init__.py' else f'{PACKAGE}.{name[:-3]}'
                with open(os.path.join(ROOT, name), encoding='utf-8') as f:
                    self.sources[module] = f.read()

    def find_spec(self, fullname, path=None, target=None):
        if fullname == 'calibre_plugins':
            return importlib.machinery.ModuleSpec(fullname, self, is_package=True)
        if fullname in self.sources:
            return importlib.machinery.ModuleSpec(fullname, self, is_package=fullname == PACKAGE)

    def get_source(self, fullname):
        return self.sources.get(fullname, '')

    def exec_module(self, module):
        module.get_icons = lambda names: None
        exec(compile(self.get_source(module.__name__), module.__name__, 'exec', dont_inherit=True), module.__dict__)


FAKE_EDGE_TTS = inspect.cleandoc('''
    """Faux edge-tts, avec les options du vrai. N'utilise pas Internet."""
    import argparse, os, sys
    __version__ = 'essai'

    async def list_voices():
        return [{'ShortName': 'fr-FR-DeniseNeural', 'Gender': 'Female', 'Locale': 'fr-FR'}]

    def main():
        p = argparse.ArgumentParser()
        p.add_argument('--file'); p.add_argument('--voice')
        p.add_argument('--rate'); p.add_argument('--volume'); p.add_argument('--write-media')
        a = p.parse_args()
        if os.path.exists('pannes'):
            left = int(open('pannes').read())
            if left:
                open('pannes', 'w').write(str(left - 1))
                sys.exit('ConnectionError: panne simulée')
        if a.voice == 'mauvaise':
            sys.exit("ValueError: Invalid voice 'mauvaise'.")
        if a.voice == 'lente':
            import time; time.sleep(60)
        text = open(a.file, encoding='utf-8').read()
        open(a.write_media, 'w', encoding='utf-8').write('|'.join([a.voice, a.rate, a.volume, text]))
''')


def write_fake_edge_tts(folder):
    package = os.path.join(folder, 'edge_tts')
    os.makedirs(package)
    with open(os.path.join(package, '__init__.py'), 'w', encoding='utf-8') as f:
        f.write(FAKE_EDGE_TTS)
    with open(os.path.join(package, '__main__.py'), 'w', encoding='utf-8') as f:
        f.write('from edge_tts import main\nmain()\n')
