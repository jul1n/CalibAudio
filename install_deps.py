import sys
import subprocess
import os

def install():
    print("Tentative d'installation de edge-tts...")
    print(f"Exécutable Python : {sys.executable}")
    
    # Method 1: Try importing pip directly
    try:
        import pip
        print("Module 'pip' trouvé. Installation via pip.main()...")
        if hasattr(pip, 'main'):
            pip.main(['install', 'edge-tts'])
        else:
            # Newer pip versions use this
            from pip._internal.cli.main import main
            main(['install', 'edge-tts'])
        print("\nSUCCÈS : edge-tts devrait être installé.")
        return
    except ImportError:
        print("Module 'pip' non trouvé via import.")
    except Exception as e:
        print(f"Erreur via pip import: {e}")

    # Method 2: ensurepip
    try:
        print("Tentative via ensurepip...")
        import ensurepip
        ensurepip.bootstrap()
        # Now try pip again
        subprocess.check_call([sys.executable, '-m', 'pip', 'install', 'edge-tts'])
        print("\nSUCCÈS : edge-tts installé après ensurepip.")
        return
    except Exception as e:
        print(f"Erreur via ensurepip: {e}")

    # Method 3: Manual site-packages check (just info)
    print("\nInfo: Chemins sys.path :")
    for p in sys.path:
        print(f" - {p}")

    print("\nÉCHEC : Impossible d'installer edge-tts automatiquement.")
    print("Veuillez vérifier votre installation de Calibre.")

if __name__ == '__main__':
    install()
