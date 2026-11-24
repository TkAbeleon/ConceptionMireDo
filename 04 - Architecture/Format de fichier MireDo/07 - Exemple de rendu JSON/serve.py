#!/usr/bin/env python3
"""
Serveur local HTTP pour le prototype de rendu visuel MireDo.

Usage :
    python3 serve.py

Puis ouvrir dans le navigateur :
    http://localhost:8000/
"""

import http.server
import socketserver
from pathlib import Path
import sys

PORT = 8000
BASE_DIR = Path(__file__).resolve().parent

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, format, *args):
        # Affiche uniquement les requêtes de manière compacte
        sys.stdout.write(f"[{self.log_date_time_string()}] {format % args}\n")
        sys.stdout.flush()

def main():
    # Permet de réutiliser le port immédiatement lors des relances rapides
    socketserver.TCPServer.allow_reuse_address = True
    
    with socketserver.TCPServer(("0.0.0.0", PORT), QuietHandler) as httpd:
        print("=" * 60)
        print("🎵 MireDo — Prototype de rendu visuel Tonic Sol-fa")
        print(f"   Serveur démarré avec succès !")
        print(f"   URL locale : http://localhost:{PORT}/")
        print(f"   Dossier    : {BASE_DIR}")
        print("   Appuyez sur Ctrl+C pour arrêter le serveur.")
        print("=" * 60)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n🛑 Serveur arrêté.")

if __name__ == "__main__":
    main()
