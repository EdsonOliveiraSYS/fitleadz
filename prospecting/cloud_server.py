import argparse
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore, Lock, Thread
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

from baixar_cnpj_parquet import download as download_cnpj
from catalog import import_source, lookup
from cnpj_parquet import DEFAULT_FOLDER
from download import SII, retrieve

ORIGIN = 'https://edsonoliveirasys.github.io'
SUPABASE = 'https://lhmuwdndmjpyumsfxjfb.supabase.co'
STATE = {'ov':'ready','cl':'preparing','br':'preparing'}
STATE_LOCK = Lock()
QUERY_SLOT = BoundedSemaphore(1)
AUTH_SLOT = BoundedSemaphore(6)

def set_status(source,status):
    with STATE_LOCK:
        STATE[source] = status

def prepare_sources():
    tasks = {
        'br': lambda: download_cnpj(Path(os.environ.get('FITLEADZ_CNPJ_PARQUET',DEFAULT_FOLDER))),
        'cl': prepare_chile
    }
    for source,prepare in tasks.items():
        Thread(target=run_source,args=(source,prepare),daemon=True).start()

def prepare_chile():
    folder = Path('dados/sii/2025')
    folder.mkdir(parents=True,exist_ok=True)
    name = 'PUB_EMPRESAS_PJ_2025.zip'
    retrieve(f'{SII}/{name}',folder / name)
    import_source('cl',folder)

def run_source(source,prepare):
    try:
        prepare()
    except Exception as error:
        print(source,type(error).__name__,str(error),flush=True)
        set_status(source,'error')
    else:
        set_status(source,'ready')

def authorize(header):
    if not re.fullmatch(r'Bearer [a-zA-Z0-9._-]{20,4096}',header or ''):
        return 401
    request = Request(SUPABASE + '/rest/v1/admins?select=user_id&limit=1',
                      headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Authorization':header})
    try:
        with urlopen(request,timeout=8) as response:
            admins = json.load(response)
    except HTTPError as error:
        return error.code if error.code in (401,403) else 503
    except (URLError,TimeoutError,ValueError):
        return 503
    return 200 if admins else 403

class Handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        if self.headers.get('Origin') != ORIGIN or urlsplit(self.path).path != '/api/prospeccao':
            return self.answer(403,{'error':'Origem inválida.'})
        self.answer(204, None, preflight=True)

    def do_GET(self):
        path = urlsplit(self.path)
        if path.path in ('/','/health'):
            with STATE_LOCK:
                return self.answer(200,{'service':'FitLeadz','sources':dict(STATE)})
        if path.path != '/api/prospeccao':
            return self.answer(404,{'error':'Rota não encontrada.'})
        if self.headers.get('Origin') not in (None,ORIGIN):
            return self.answer(403,{'error':'Origem inválida.'})
        if not AUTH_SLOT.acquire(blocking=False):
            return self.answer(429,{'error':'Muitos acessos simultâneos. Tente novamente.'})
        try:
            decision = authorize(self.headers.get('Authorization'))
        finally:
            AUTH_SLOT.release()
        if decision != 200:
            message = {401:'Entre no painel do FitLeadz para buscar empresas.',
                       403:'Sua conta não tem acesso à prospecção.',
                       503:'A verificação do login está indisponível. Tente novamente.'}
            return self.answer(decision,{'error':message[decision]})
        try:
            clean = {key:values[0][:160] for key,values in parse_qs(path.query,max_num_fields=30).items()}
        except ValueError:
            return self.answer(400,{'error':'Filtros inválidos.'})
        source = clean.get('origem','ov')
        with STATE_LOCK:
            status = STATE.get(source)
        if status is None:
            return self.answer(400,{'error':'Fonte inválida.'})
        if status != 'ready':
            message = 'A fonte ainda está carregando. Tente novamente em alguns minutos.' if status == 'preparing' else 'A fonte está indisponível.'
            return self.answer(503,{'error':message})
        if not QUERY_SLOT.acquire(blocking=False):
            return self.answer(429,{'error':'Há uma busca em execução. Tente novamente em instantes.'})
        try:
            self.answer(200,lookup(source,clean))
        except (ValueError,FileNotFoundError) as error:
            self.answer(400,{'error':str(error)})
        except Exception as error:
            print(type(error).__name__, str(error),flush=True)
            self.answer(502,{'error':'Não foi possível consultar a fonte. Tente novamente.'})
        finally:
            QUERY_SLOT.release()

    def answer(self,status,value,preflight=False):
        body = json.dumps(value,ensure_ascii=False).encode() if value is not None else b''
        self.send_response(status)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Vary','Origin')
        if self.headers.get('Origin') == ORIGIN:
            self.send_header('Access-Control-Allow-Origin',ORIGIN)
        if preflight:
            self.send_header('Access-Control-Allow-Methods','GET, OPTIONS')
            self.send_header('Access-Control-Allow-Headers','Authorization')
            self.send_header('Access-Control-Max-Age','600')
        self.end_headers()
        if body:
            try:
                self.wfile.write(body)
            except (BrokenPipeError,ConnectionResetError):
                pass

    def log_message(self,format,*args):
        # Filters and tokens are kept out of the application logs.
        pass

if __name__ == '__main__':
    if not os.environ.get('SUPABASE_PUBLISHABLE_KEY'):
        raise SystemExit('Defina SUPABASE_PUBLISHABLE_KEY nas configurações do Space.')
    import duckdb
    with duckdb.connect() as setup:
        setup.execute('install httpfs')
    server = ThreadingHTTPServer(('0.0.0.0',7860),Handler)
    prepare_sources()
    server.serve_forever()
