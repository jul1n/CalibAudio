# Plugin Calibre : Edge TTS Audiobook

**[Démonstration, aperçu des voix et plugin à télécharger →](https://jul1n.github.io/CalibAudio/)**

Ce plugin permet de convertir vos livres EPUB en livres audio (M4B) en utilisant les voix de haute qualité de Microsoft Edge (Online) et FFmpeg.

## Prérequis

1.  **Calibre** : Installé sur Windows 11.
2.  **FFmpeg** : Doit être installé sur votre système.
    *   Téléchargez `ffmpeg.exe` (build static) depuis [ffmpeg.org](https://ffmpeg.org/download.html).
    *   Notez le chemin d'accès (ex: `C:\ffmpeg\bin\ffmpeg.exe`).
3.  **Bibliothèque Python `edge-tts`** :
    *   Ce plugin dépend de la librairie `edge-tts` pour communiquer avec l'API de Microsoft.
    *   Vous devez l'installer **dans l'environnement Python de Calibre**.
    *   Ouvrez une invite de commande (cmd.exe) et exécutez :
        ```cmd
        "C:\Program Files\Calibre2\calibre-debug.exe" --pip-install edge-tts
        ```
        *(Adaptez le chemin si Calibre est installé ailleurs)*.

## Installation du Plugin

1.  Créez un fichier ZIP contenant les fichiers suivants à la racine du ZIP :
    *   `__init__.py`
    *   `config.py`
    *   `worker.py`
    *   `ui.py` (si séparé, ici tout est inclus dans les 3 fichiers principaux pour simplicité, vérifiez que vous avez bien tout).
    *   *Note : Le code fourni contient `__init__.py`, `config.py`, `worker.py`. Assurez-vous qu'ils sont bien dans le ZIP.*
2.  Ouvrez Calibre.
3.  Allez dans **Préférences** > **Plugins**.
4.  Cliquez sur **Charger un plugin à partir d'un fichier**.
5.  Sélectionnez votre fichier ZIP.
6.  Redémarrez Calibre.

## Utilisation

1.  Sélectionnez un livre au format EPUB dans votre bibliothèque.
2.  Cliquez sur le bouton **"Créer Livre Audio (Edge TTS)"** dans la barre d'outils (ou via le menu contextuel si configuré).
3.  Dans la fenêtre qui s'ouvre :
    *   Indiquez le chemin vers `ffmpeg.exe` (la première fois).
    *   Choisissez la voix (ex: `fr-FR-DeniseNeural`).
    *   Ajustez la vitesse si besoin.
4.  Cliquez sur **Démarrer**.
5.  Une barre de progression s'affiche. Le plugin va :
    *   Extraire le texte.
    *   Générer l'audio pour chaque chapitre (cela peut prendre du temps selon la longueur).
    *   Assembler le tout en un fichier `.m4b`.
6.  Une fois terminé, le fichier M4B est ajouté automatiquement à la fiche du livre dans Calibre.

## Dépannage

*   **Erreur "edge-tts not found"** : Assurez-vous d'avoir bien exécuté la commande `calibre-debug --pip-install edge-tts`.
*   **Erreur FFmpeg** : Vérifiez le chemin vers l'exécutable dans les options.
*   **Conversion bloquée** : Vérifiez votre connexion internet (les voix Edge sont générées en ligne).
