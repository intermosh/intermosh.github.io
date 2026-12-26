#!/usr/bin/env python3
"""Local launcher for Night Drive Studio; uses only Python's standard library."""
import argparse
import functools
import http.server
import os
from pathlib import Path
import threading
import webbrowser


def main():
    parser = argparse.ArgumentParser(description="Iniciar Night Drive Studio en un servidor local.")
    parser.add_argument('--host', default='127.0.0.1', help='Interfaz de escucha (predeterminado: 127.0.0.1)')
    parser.add_argument('--port', type=int, default=8000, help='Puerto local (predeterminado: 8000)')
    parser.add_argument('--no-browser', action='store_true', help='No abrir el navegador automáticamente')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('El puerto debe estar entre 1 y 65535.')
    root = Path(__file__).resolve().parent
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.fspath(root))
    try:
        server = http.server.ThreadingHTTPServer((args.host, args.port), handler)
    except OSError as exc:
        parser.exit(1, f'No se pudo iniciar el servidor: {exc}\nProbá otro puerto con --port 8001.\n')
    url = f'http://127.0.0.1:{server.server_port}/editor.html'
    print(f'Night Drive Studio: {url}\nDejá esta ventana abierta. Para salir: Ctrl+C.', flush=True)
    if not args.no_browser:
        threading.Timer(0.3, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nServidor detenido.')
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
