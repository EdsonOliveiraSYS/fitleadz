from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
import json
from pathlib import Path
from threading import BoundedSemaphore

from catalog import lookup

DOCS = Path(__file__).resolve().parent.parent / 'docs'
QUERIES = BoundedSemaphore(2)

class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != '/api/prospeccao':
            return super().do_GET()
        args = parse_qs(url.query)
        clean = {key: values[0][:160] for key, values in args.items()}
        if not QUERIES.acquire(blocking=False):
            return self.answer(429, {'error':'Há buscas em execução. Tente novamente em instantes.'})
        try:
            self.answer(200, lookup(clean.get('origem','ov'),clean))
        except (ValueError, FileNotFoundError) as error:
            self.answer(400, {'error':str(error)})
        except Exception as error:
            print(type(error).__name__, str(error), flush=True)
            self.answer(502, {'error':'A fonte está indisponível. Confira a conexão e a preparação dos dados.'})
        finally:
            QUERIES.release()

    def answer(self, status, value):
        body = json.dumps(value,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

if __name__ == '__main__':
    import duckdb
    with duckdb.connect() as setup:
        setup.execute('install httpfs')
    with ThreadingHTTPServer(('127.0.0.1',8766),partial(Handler,directory=str(DOCS))) as server:
        print('FitLeadz disponível em http://127.0.0.1:8766/prospeccao.html',flush=True)
        server.serve_forever()
