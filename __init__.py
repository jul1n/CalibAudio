#!/usr/bin/env python
# vim:fileencoding=UTF-8:ts=4:sw=4
from __future__ import (unicode_literals, division, absolute_import,
                        print_function)

from calibre.customize import InterfaceActionBase as InterfacePlugin

class EdgeTTSPlugin(InterfacePlugin):
    name                = 'Edge TTS Audiobook'
    description         = 'Convertir EPUB en Audiobook M4B avec Edge TTS'
    supported_platforms = ['windows', 'osx', 'linux']
    author              = 'Julien'
    version             = (1, 1, 0)
    minimum_calibre_version = (5, 0, 0)

    actual_plugin       = 'calibre_plugins.edge_tts_audiobook.ui:EdgeTTSAction'

    def is_customizable(self):
        return True

    def config_widget(self):
        try:
            from calibre_plugins.edge_tts_audiobook.config import ConfigWidget
        except ImportError:
            from config import ConfigWidget
        return ConfigWidget()

    def save_settings(self, config_widget):
        config_widget.save_settings()
