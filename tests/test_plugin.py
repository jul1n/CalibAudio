import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fakes

FFMPEG = shutil.which('ffmpeg')
LONG = 'Une phrase inventée, assez longue pour dépasser le seuil de cent caractères que le plugin impose à un chapitre. '


class PluginTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='calibaudio_essai_')
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.saved_modules = dict(sys.modules)
        self.addCleanup(self.restore_modules)
        self.cwd = os.getcwd()
        fakes.write_fake_edge_tts(self.dir)
        # « python -m edge_tts » cherche d'abord dans le dossier courant : il y trouve le faux.
        os.chdir(self.dir)
        self.addCleanup(os.chdir, self.cwd)
        fakes.install_qt()
        fakes.install_calibre(self.dir)
        loader = fakes.PluginLoader()
        sys.meta_path.insert(0, loader)
        self.addCleanup(sys.meta_path.remove, loader)

    def restore_modules(self):
        for name in set(sys.modules) - set(self.saved_modules):
            del sys.modules[name]
        sys.modules.update(self.saved_modules)

    def plugin(self, name):
        __import__(f'{fakes.PACKAGE}.{name}')
        return sys.modules[f'{fakes.PACKAGE}.{name}']

    def book(self):
        toc = fakes.TOC()
        part = toc.add('Première partie', None)
        part.add('Un ; deux = trois', 'texte/un.xhtml', 'debut')
        toc.add('Suite', 'texte/deux.xhtml')
        page = '<html><head><title>Titre caché</title></head><body><img src="a.png"><p>{}</p></body></html>'
        return fakes.Container({
            'texte/couverture.xhtml': page.format('Trop court'),
            'texte/un.xhtml': page.format('Un. ' + LONG),
            'texte/deux.xhtml': page.format('Deux. ' + LONG),
            'texte/notes.xhtml': page.format('Notes. ' + LONG),
        }, toc)

    def options(self, **changes):
        prefs = self.plugin('config').prefs
        opts = dict(prefs.defaults, ffmpeg_path='', python_path=sys.executable, replace_m4b=False)
        opts.update(changes)
        return opts

    def worker(self, db=None, **changes):
        worker = self.plugin('worker').Worker(self.book(), 7, db or fakes.LibraryDatabase(), self.options(**changes))
        worker.finished, worker.log_message  # crée les signaux
        return worker

    def test_plugin_modules_load_as_in_calibre(self):
        module, cls = __import__(fakes.PACKAGE, fromlist=['x']).EdgeTTSPlugin.actual_plugin.split(':')
        self.assertTrue(hasattr(self.plugin(module.rpartition('.')[2]), cls))

    def test_chapters_follow_toc_and_spine(self):
        chapters = self.worker().extract_text_from_epub(self.book())
        self.assertEqual([title for title, _ in chapters], ['Un ; deux = trois', 'Suite', 'Partie 3'])
        self.assertTrue(chapters[0][1].startswith('Un. Une phrase'), chapters[0][1][:40])

    def run_with_fake_ffmpeg(self, worker):
        def merge(mp3_files, output):
            with open(output, 'wb') as f:
                f.write(b'livre audio')
        worker.merge_audio = merge
        tools = self.plugin('external_tools')
        tools.find_ffmpeg = lambda path: 'ffmpeg'
        worker.run()
        return worker.finished.emitted

    def test_whole_conversion_adds_m4b(self):
        db = fakes.LibraryDatabase()
        self.assertEqual(self.run_with_fake_ffmpeg(self.worker(db)), [(True, 'Conversion terminée avec succès !')])
        self.assertEqual(db.new_api.formats, {(7, 'M4B'): b'livre audio'})

    def test_existing_m4b_is_kept_without_agreement(self):
        db = fakes.LibraryDatabase({(7, 'M4B'): b'ancien'})
        success, message = self.run_with_fake_ffmpeg(self.worker(db))[0]
        self.assertFalse(success)
        self.assertIn('possède déjà un M4B', message)
        self.assertEqual(db.new_api.formats[(7, 'M4B')], b'ancien')

    def test_existing_m4b_is_replaced_with_agreement(self):
        db = fakes.LibraryDatabase({(7, 'M4B'): b'ancien'})
        self.assertTrue(self.run_with_fake_ffmpeg(self.worker(db, replace_m4b=True))[0][0])
        self.assertEqual(db.new_api.formats[(7, 'M4B')], b'livre audio')

    def test_tts_options_and_negative_rate(self):
        tools = self.plugin('external_tools')
        tools.generate_tts(sys.executable, 'Été', 'un.mp3', 'fr-FR-DeniseNeural', '-10%', '+0%')
        with open('un.mp3', encoding='utf-8') as f:
            self.assertEqual(f.read(), 'fr-FR-DeniseNeural|-10%|+0%|Été')
        self.assertFalse(os.path.exists('un.mp3.txt'))

    def test_short_network_failure_is_retried(self):
        tools = self.plugin('external_tools')
        with open('pannes', 'w') as f:
            f.write('2')
        messages = []
        tools.generate_tts(sys.executable, 'a', 'un.mp3', 'v', '+0%', '+0%', log=messages.append, waits=(0, 0))
        self.assertEqual(len(messages), 2)
        with open('pannes', 'w') as f:
            f.write('9')
        with self.assertRaisesRegex(tools.ToolError, 'panne simulée'):
            tools.generate_tts(sys.executable, 'a', 'deux.mp3', 'v', '+0%', '+0%', waits=(0, 0))

    def test_wrong_voice_is_not_retried(self):
        tools = self.plugin('external_tools')
        with self.assertRaisesRegex(tools.ToolError, 'Invalid voice'):
            tools.generate_tts(sys.executable, 'a', 'un.mp3', 'mauvaise', '+0%', '+0%', waits=(60,))

    def test_cancel_stops_the_current_chapter(self):
        worker = self.worker(voice='lente')
        self.plugin('external_tools').find_ffmpeg = lambda path: 'ffmpeg'
        start = time.monotonic()
        worker.is_cancelled = lambda: time.monotonic() - start > 2
        worker.run()
        self.assertEqual(worker.finished.emitted, [(False, "Conversion annulée par l'utilisateur.")])
        self.assertLess(time.monotonic() - start, 20)

    def test_python_detection(self):
        tools = self.plugin('external_tools')
        self.assertEqual(tools.find_python(sys.executable), (sys.executable, 'edge-tts essai'))
        tools.python_candidates = lambda: [os.path.join(self.dir, 'absent.exe'), sys.executable]
        self.assertEqual(tools.find_python('')[0], sys.executable)
        with self.assertRaisesRegex(tools.ToolError, 'réglages'):
            tools.find_python(os.path.join(self.dir, 'absent.exe'))
        tools.python_candidates = lambda: []
        with self.assertRaisesRegex(tools.ToolError, 'pip install edge-tts'):
            tools.find_python('')

    def test_voice_list(self):
        voices = self.plugin('external_tools').list_voices(sys.executable)
        self.assertEqual(voices[0]['ShortName'], 'fr-FR-DeniseNeural')

    @unittest.skipUnless(FFMPEG, 'FFmpeg absent')
    def test_real_ffmpeg_makes_chapters(self):
        worker = self.worker()
        worker.ffmpeg = FFMPEG
        files = []
        for i, title in enumerate(['Un ; deux = trois', "L'été\\hiver #2"]):
            path = os.path.join(self.dir, f"{i} l'essai.mp3")
            subprocess.run([FFMPEG, '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', path], check=True)
            files.append((title, path))
        output = os.path.join(self.dir, 'livre.m4b')
        worker.merge_audio(files, output)
        result = subprocess.run([FFMPEG, '-i', output, '-f', 'ffmetadata', '-'], capture_output=True)
        titles = [line[6:] for line in result.stdout.decode('utf-8').splitlines() if line.startswith('title=')]
        self.assertEqual(titles, [r'Un \; deux \= trois', r"L'été\\hiver \#2"])


if __name__ == '__main__':
    unittest.main()
