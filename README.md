# Plugin Calibre : Edge TTS Audiobook

**[Démonstration, aperçu des voix et plugin à télécharger →](https://jul1n.github.io/CalibAudio/)**

Ce plugin permet de convertir vos livres EPUB en livres audio (M4B) en utilisant les voix de haute qualité de Microsoft Edge (Online) et FFmpeg.

> **Le texte du livre est envoyé par Internet au service de voix de Microsoft**, qui renvoie l'audio. N'utilisez pas ce plugin pour un texte confidentiel.

La version 1.1.0 répare le plugin, qui ne pouvait convertir aucun livre. Elle a été essayée dans Calibre 9.21 sur Windows ; pour les versions 5 à 9, elle a été contrôlée d'après le code source de Calibre.

## Prérequis

1.  **Calibre** 5 ou plus récent, sur Windows. Le plugin est prévu pour macOS et Linux, mais n'y a pas été essayé.
2.  **FFmpeg** : Doit être installé sur votre système.
    *   Téléchargez `ffmpeg.exe` (build static) depuis [ffmpeg.org](https://ffmpeg.org/download.html).
    *   Notez le chemin d'accès (ex: `C:\ffmpeg\bin\ffmpeg.exe`). S'il est dans le PATH, le plugin le trouve seul.
3.  **Python et la bibliothèque `edge-tts`** :
    *   Le Python intégré à Calibre ne permet pas d'installer `edge-tts` : il faut un Python à part, depuis [python.org](https://www.python.org/downloads/).
    *   Ouvrez une invite de commande (cmd.exe) et exécutez :
        ```cmd
        py -m pip install edge-tts
        ```
        *(macOS et Linux : `pipx install edge-tts`)*.
    *   Le plugin cherche ce Python tout seul. S'il ne le trouve pas, indiquez son chemin dans les réglages.

## Installation du Plugin

1.  Téléchargez [CalibAudio-plugin.zip](https://jul1n.github.io/CalibAudio/CalibAudio-plugin.zip), sans le décompresser.
2.  Ouvrez Calibre.
3.  Allez dans **Préférences** > **Extensions**.
4.  Cliquez sur **Charger une extension à partir d'un fichier**.
5.  Sélectionnez le fichier ZIP.
6.  Redémarrez Calibre.

## Utilisation

1.  Sélectionnez un livre au format EPUB dans votre bibliothèque.
2.  Cliquez sur le bouton **"Créer Livre Audio (Edge TTS)"** dans la barre d'outils (ou via le menu contextuel si configuré).
3.  Dans la fenêtre qui s'ouvre :
    *   Indiquez le chemin vers `ffmpeg.exe` (la première fois, s'il n'est pas dans le PATH).
    *   Cliquez sur **Vérifier** pour savoir si le plugin trouve un Python avec `edge-tts`.
    *   Choisissez la voix (ex: `fr-FR-YvetteNeural`).
    *   Ajustez la vitesse si besoin.
4.  Cliquez sur **Démarrer**.
5.  Une barre de progression s'affiche. Le plugin va :
    *   Extraire le texte. Chaque fichier interne de l'EPUB, le plus souvent un chapitre, devient un repère ; les textes de moins de 100 caractères sont ignorés et signalés dans le journal.
    *   Générer l'audio pour chaque chapitre (cela peut prendre du temps selon la longueur). Après une coupure du réseau, il réessaie deux fois.
    *   Assembler le tout en un fichier `.m4b`.
6.  Une fois terminé, le fichier M4B est ajouté automatiquement à la fiche du livre dans Calibre. Si le livre a déjà un M4B, le plugin demande avant de le remplacer.

Si plusieurs livres sont sélectionnés, seul le premier est converti.

## Dépannage

*   **« Aucun Python avec edge-tts »** : exécutez `py -m pip install edge-tts`, puis cliquez sur **Vérifier** dans les réglages.
*   **Erreur FFmpeg** : Vérifiez le chemin vers l'exécutable dans les options.
*   **Conversion bloquée** : Vérifiez votre connexion internet (les voix Edge sont générées en ligne).

## Tests

`python -m unittest discover -s tests` : sans Calibre, sans Qt, sans Internet. L'automatisation ne publie le plugin que s'ils passent.

## Licence

Le code est sous [licence MIT](LICENSE). Calibre, dans lequel le plugin s'exécute, est sous licence GPL v3 ; FFmpeg et edge-tts gardent leur propre licence.
