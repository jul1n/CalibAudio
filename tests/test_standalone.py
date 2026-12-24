import os
import shutil
import sys
import tempfile
import types
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fakes

NAMES = ('PyQt5', 'PyQt5.QtCore', 'PyQt5.Qt', 'qt', 'qt.core', 'ebooklib', 'bs4', 'edge_tts', 'converter')


class StandaloneTest(unittest.TestCase):
    def setUp(self):
        saved = {name: sys.modules.pop(name, None) for name in NAMES}

        def restore():
            for name, module in saved.items():
                sys.modules.pop(name, None)
                if module is not None:
                    sys.modules[name] = module
        self.addCleanup(restore)
        fakes.install_qt()
        fakes.fake_module('ebooklib', epub=types.ModuleType('epub'))
        fakes.fake_module('bs4', BeautifulSoup=object)
        fakes.fake_module('edge_tts')
        folder = os.path.join(ROOT, 'CalibAudioStandalone')
        sys.path.insert(0, folder)
        self.addCleanup(sys.path.remove, folder)
        import converter
        self.converter = converter

        self.dir = tempfile.mkdtemp(prefix='calibaudio_essai_')
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.temp = os.path.join(self.dir, 'temp')
        os.mkdir(self.temp)
        old_tempdir, tempfile.tempdir = tempfile.tempdir, self.temp
        self.addCleanup(setattr, tempfile, 'tempdir', old_tempdir)
        # Un faux « ffmpeg » dans le PATH
        self.ffmpeg = os.path.join(self.dir, 'ffmpeg.bat' if os.name == 'nt' else 'ffmpeg')
        with open(self.ffmpeg, 'w') as f:
            f.write('')
        os.chmod(self.ffmpeg, 0o755)
        old_path = os.environ['PATH']
        os.environ['PATH'] = self.dir + os.pathsep + old_path
        self.addCleanup(os.environ.__setitem__, 'PATH', old_path)
        self.epub = os.path.join(self.dir, 'M. Livre.epub')
        self.m4b = os.path.join(self.dir, 'M. Livre.m4b')

    def convert(self, merge=None, **options):
        c = self.converter.Converter(self.epub, 'ffmpeg', 'v', '+0%', '+0%', **options)
        c.extract_text = lambda path: [('Un', 'texte')]

        async def generate_tts(text, output):
            with open(output, 'w') as f:
                f.write(text)

        def fake_merge(mp3_files, output):
            with open(output, 'w') as f:
                f.write('nouveau')
        c.generate_tts = generate_tts
        c.merge_audio = merge or fake_merge
        c.run()
        self.assertEqual(os.listdir(self.temp), [], 'dossier temporaire laissé sur le disque')
        return c.finished.emitted[0]

    def read(self, path):
        with open(path) as f:
            return f.read()

    def write_old(self):
        with open(self.m4b, 'w') as f:
            f.write('ancien')

    def test_default_ffmpeg_setting_is_found_in_path(self):
        success, message = self.convert()
        self.assertTrue(success, message)
        self.assertEqual(self.read(self.m4b), 'nouveau')

    def test_missing_ffmpeg(self):
        self.assertIsNone(self.converter.find_ffmpeg('ffmpeg-absent'))

    def test_existing_audiobook_is_kept(self):
        self.write_old()
        self.assertTrue(self.convert(keep_mp3s=True)[0])
        self.assertEqual(self.read(self.m4b), 'ancien')
        self.assertEqual(self.read(os.path.join(self.dir, 'M. Livre (2).m4b')), 'nouveau')

    def test_replace_only_when_asked(self):
        self.write_old()
        self.assertTrue(self.convert(overwrite=True)[0])
        self.assertEqual(self.read(self.m4b), 'nouveau')

    def test_failure_leaves_existing_audiobook(self):
        self.write_old()

        def broken(mp3_files, output):
            raise Exception('panne')
        self.assertEqual(self.convert(merge=broken, overwrite=True), (False, 'panne'))
        self.assertEqual(self.read(self.m4b), 'ancien')

    def test_title_escape(self):
        self.assertEqual(self.converter.ffmeta_escape('a=b;\n c#\\'), 'a\\=b\\; c\\#\\\\')


if __name__ == '__main__':
    unittest.main()
