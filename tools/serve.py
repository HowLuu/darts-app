"""Einfacher lokaler Webserver für die Darts-App (nur Python-Standardbibliothek).

Warum nicht "python -m http.server"? Unter Windows liefert er JavaScript-Dateien je nach
Registry-Einstellung mit falschem Dateityp aus, und der Browser lädt die App-Module dann nicht.
Dieser Server legt die Dateitypen selbst fest.

Aufruf:   python tools/serve.py            (Standard: http://localhost:8080/)
          python tools/serve.py --port 9000
          python tools/serve.py --lan      (auch von anderen Geräten im selben Netz erreichbar;
                                            nur in vertrauenswürdigen Netzen verwenden)
"""
import argparse
import http.server
import socket
import socketserver
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
}


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **MIME}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def guess_type(self, path):
        return MIME.get(Path(path).suffix.lower(), "application/octet-stream")

    def end_headers(self):
        # Während der Entwicklung nie veraltete Dateien aus dem Browser-Cache anzeigen
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("  %s\n" % (fmt % args))


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def lan_ip():
    """Ermittelt die eigene Adresse im lokalen Netz (es werden keine Daten gesendet)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        return None if ip.startswith("127.") else ip
    except OSError:
        return None
    finally:
        s.close()


def main():
    parser = argparse.ArgumentParser(description="Lokaler Server für die Darts-App")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--lan", action="store_true", help="im lokalen Netzwerk erreichbar machen")
    parser.add_argument("--no-browser", action="store_true", help="Browser nicht automatisch öffnen")
    args = parser.parse_args()

    host = "0.0.0.0" if args.lan else "127.0.0.1"
    server = None
    port = args.port
    for candidate in range(args.port, args.port + 10):
        try:
            server = Server((host, candidate), Handler)
            port = candidate
            break
        except OSError:
            continue
    if server is None:
        print(f"Kein freier Port zwischen {args.port} und {args.port + 9} gefunden.")
        sys.exit(1)

    url = f"http://localhost:{port}/"
    print("Darts-App läuft:", url)
    if args.lan:
        ip = lan_ip()
        if ip:
            print(f"Auf dem iPhone/iPad (gleiches WLAN) in Safari öffnen: http://{ip}:{port}/")
        else:
            print("Die Adresse im WLAN konnte nicht ermittelt werden (ipconfig zeigt die IPv4-Adresse).")
        print("Hinweis: Ohne HTTPS gibt es auf dem iPhone keinen Offline-Betrieb. Den gibt es mit der veröffentlichten App auf GitHub Pages.")
    print("Beenden mit Strg+C oder durch Schließen dieses Fensters.")
    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer beendet.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
