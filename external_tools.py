#!/usr/bin/env python
# vim:fileencoding=UTF-8:ts=4:sw=4
"""Programmes lancés à côté de Calibre : FFmpeg et un Python qui possède edge-tts.

Le Python embarqué par Calibre n'a pas pip et ne peut donc pas recevoir edge-tts.
La voix est générée par un Python installé à part. Ce fichier n'utilise ni
Calibre ni Qt, pour pouvoir être testé seul.
"""

import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time

PIP_HELP = (
    "1. Installez Python depuis https://www.python.org/downloads/\n"
    "2. Dans une invite de commandes, exécutez : py -m pip install edge-tts\n"
    "   (macOS et Linux : pipx install edge-tts)\n"
    "3. Relancez la conversion, ou indiquez le chemin de ce Python dans les réglages."
)

PROBE = "import edge_tts; print('edge-tts ' + str(getattr(edge_tts, '__version__', '')))"
LIST_VOICES = ("import asyncio, edge_tts, json; "
               "print(json.dumps(asyncio.run(edge_tts.list_voices())))")


class ToolError(Exception):
    pass


class Cancelled(Exception):
    pass


def clean_env():
    """Environnement sans les réglages propres au Python de Calibre."""
    env = dict(os.environ)
    for name in ('PYTHONHOME', 'PYTHONPATH', 'OPENSSL_MODULES', 'OPENSSL_ENGINES', 'SSL_CERT_DIR'):
        env.pop(name, None)
    env['PYTHONIOENCODING'] = 'utf-8' # messages d'erreur lisibles sous Windows
    if env.get('LD_LIBRARY_PATH'):
        own = os.path.dirname(os.path.abspath(sys.executable))
        kept = [p for p in env['LD_LIBRARY_PATH'].split(os.pathsep)
                if p and not os.path.abspath(p).startswith(own)]
        env['LD_LIBRARY_PATH'] = os.pathsep.join(kept)
        if not kept:
            del env['LD_LIBRARY_PATH']
    return env


def run_command(cmd, cancelled=None, timeout=None):
    """Lance cmd sans fenêtre et renvoie (code, stdout, stderr).

    cancelled est une fonction : dès qu'elle renvoie vrai, le programme est arrêté.
    """
    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    process = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, startupinfo=startupinfo, env=clean_env())
    start = time.monotonic()
    while True:
        try:
            stdout, stderr = process.communicate(timeout=0.3)
            return process.returncode, stdout, stderr
        except subprocess.TimeoutExpired:
            error = None
            if cancelled is not None and cancelled():
                error = Cancelled()
            elif timeout is not None and time.monotonic() - start > timeout:
                error = ToolError(f"Pas de réponse de {cmd[0]} après {timeout} secondes.")
            if error is not None:
                process.kill()
                try:
                    process.communicate(timeout=5)
                except subprocess.TimeoutExpired:
                    pass
                raise error


def find_ffmpeg(configured):
    """Chemin de FFmpeg : celui des réglages, sinon celui du PATH, sinon None."""
    configured = (configured or '').strip().strip('"')
    if configured and os.path.isfile(configured):
        return configured
    return shutil.which(configured or 'ffmpeg')


def python_candidates():
    """Les Python installés sur l'ordinateur, sans doublon, du plus probable au moins probable."""
    home = os.path.expanduser('~')
    found = []
    if os.name == 'nt':
        launcher = shutil.which('py')
        if launcher:
            try:
                _, stdout, _ = run_command([launcher, '-0p'], timeout=15)
                found += re.findall(r'[A-Za-z]:\\.*?python\.exe',
                                    stdout.decode('utf-8', errors='replace'), re.IGNORECASE)
            except (OSError, ToolError):
                pass
        found += [shutil.which('python'), shutil.which('python3')]
        local = os.environ.get('LOCALAPPDATA') or os.path.join(home, 'AppData', 'Local')
        for base in (os.path.join(local, 'Programs', 'Python'),
                     os.environ.get('ProgramFiles') or 'C:\\Program Files', 'C:\\'):
            found += sorted(glob.glob(os.path.join(base, 'Python3*', 'python.exe')), reverse=True)
        for base in (home, local):
            found.append(os.path.join(base, 'pipx', 'pipx', 'venvs', 'edge-tts', 'Scripts', 'python.exe'))
            found.append(os.path.join(base, 'pipx', 'venvs', 'edge-tts', 'Scripts', 'python.exe'))
    else:
        found += [shutil.which('python3'), shutil.which('python')]
        found += ['/opt/homebrew/bin/python3', '/usr/local/bin/python3', '/usr/bin/python3']
        found.append(os.path.join(home, '.local', 'share', 'pipx', 'venvs', 'edge-tts', 'bin', 'python'))
        found.append(os.path.join(home, '.local', 'pipx', 'venvs', 'edge-tts', 'bin', 'python'))
    unique, seen = [], set()
    for path in found:
        if path and os.path.isfile(path) and os.path.normcase(path) not in seen:
            seen.add(os.path.normcase(path))
            unique.append(path)
    return unique


def probe_python(path):
    """Version d'edge-tts vue par ce Python, ou None."""
    try:
        code, stdout, _ = run_command([path, '-c', PROBE], timeout=30)
    except (OSError, ToolError):
        return None
    text = stdout.decode('utf-8', errors='replace').strip()
    return text if code == 0 and text.startswith('edge-tts') else None


def find_python(configured):
    """Renvoie (chemin, version d'edge-tts). Un chemin choisi par l'utilisateur est respecté."""
    configured = (configured or '').strip().strip('"')
    if configured:
        version = probe_python(configured)
        if version is None:
            raise ToolError(f"Le Python indiqué dans les réglages ne trouve pas edge-tts :\n{configured}\n\n"
                            f"Exécutez : \"{configured}\" -m pip install edge-tts\n"
                            "ou videz ce champ pour lancer la recherche automatique.")
        return configured, version
    for path in python_candidates():
        version = probe_python(path)
        if version is not None:
            return path, version
    raise ToolError("Aucun Python avec edge-tts n'a été trouvé sur cet ordinateur.\n\n" + PIP_HELP)


def last_line(raw):
    lines = raw.decode('utf-8', errors='replace').strip().splitlines()
    return lines[-1] if lines else 'erreur inconnue'


def list_voices(python):
    code, stdout, stderr = run_command([python, '-c', LIST_VOICES], timeout=60)
    if code != 0:
        raise ToolError(last_line(stderr))
    return json.loads(stdout.decode('utf-8'))


def tts_command(python, text_file, output_file, voice, rate, volume):
    # La forme --rate=-10% est nécessaire : séparée, une valeur négative serait lue comme une option.
    return [python, '-m', 'edge_tts', '--file', text_file, f'--voice={voice}',
            f'--rate={rate}', f'--volume={volume}', '--write-media', output_file]


def generate_tts(python, text, output_file, voice, rate, volume, cancelled=None, log=None, waits=(5, 20)):
    """Génère un MP3. Une coupure du réseau est réessayée après chacune des attentes de waits."""
    text_file = output_file + '.txt'
    with open(text_file, 'w', encoding='utf-8') as f:
        f.write(text)
    cmd = tts_command(python, text_file, output_file, voice, rate, volume)
    for attempt in range(len(waits) + 1):
        code, _, stderr = run_command(cmd, cancelled=cancelled)
        if code == 0 and os.path.exists(output_file) and os.path.getsize(output_file) > 0:
            os.remove(text_file)
            return
        message = last_line(stderr) if code != 0 else 'aucun son reçu'
        # Une voix ou une vitesse mal écrite échouera toujours : inutile d'attendre.
        if attempt == len(waits) or message.startswith(('ValueError', 'TypeError')):
            raise ToolError(message)
        if log is not None:
            log(f"   -> Échec ({message}). Nouvel essai dans {waits[attempt]} secondes...")
        end = time.monotonic() + waits[attempt]
        while time.monotonic() < end:
            if cancelled is not None and cancelled():
                raise Cancelled()
            time.sleep(0.2)


def ffmeta_escape(text):
    """Protège un titre pour le fichier de métadonnées de FFmpeg."""
    return re.sub(r'([=;#\\])', r'\\\1', ' '.join(text.split()))


def free_path(path):
    """path s'il est libre, sinon « nom (2).ext », « nom (3).ext »..."""
    base, ext = os.path.splitext(path)
    candidate, n = path, 2
    while os.path.exists(candidate):
        candidate = f'{base} ({n}){ext}'
        n += 1
    return candidate
