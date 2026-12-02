"""Download the four national tables used by the prospecting screen."""
import argparse
import concurrent.futures
import json
from pathlib import Path
import shutil
import subprocess
from urllib.request import urlopen

from cnpj_parquet import COMPETENCIA, DEFAULT_FOLDER, REQUIRED

REVISION = '787aac3fcb9512aae46df5eaa84c3f1500247dc8'
URL = f'https://huggingface.co/datasets/cnpjaberto/cnpj-dados-receita-brasil-{COMPETENCIA}/resolve/{REVISION}'

def download(folder):
    curl = shutil.which('curl.exe') or shutil.which('curl')
    if not curl:
        raise RuntimeError('Instale o curl para baixar ou retomar os arquivos Parquet.')
    folder.mkdir(parents=True, exist_ok=True)
    with urlopen(URL + '/_manifest.json', timeout=30) as response:
        manifest = json.load(response)
    required = {item for group in REQUIRED.values() for item in group}
    files = [entry for entry in manifest['files'] if entry['file'] in required]
    if {entry['file'] for entry in files} != required or manifest['month'] != COMPETENCIA:
        raise RuntimeError('O manifesto remoto não corresponde à competência esperada.')

    def remaining(entry):
        path = folder / entry['file']
        size = entry['bytes']
        if path.is_file() and path.stat().st_size == size:
            return 0
        partial = path.with_suffix('.part')
        return size - partial.stat().st_size if partial.is_file() and partial.stat().st_size <= size else size

    needed = sum(map(remaining, files))
    if needed > shutil.disk_usage(folder).free:
        raise RuntimeError(f'Espaço insuficiente para os {needed:,} bytes pendentes.')

    def fetch(entry):
        path = folder / entry['file']
        size = entry['bytes']
        if path.is_file() and path.stat().st_size == size:
            return
        path.parent.mkdir(exist_ok=True)
        partial = path.with_suffix('.part')
        if partial.is_file() and partial.stat().st_size > size:
            partial.unlink()
        url = f'{URL}/{entry["file"]}?download=true'
        if not partial.is_file() or partial.stat().st_size != size:
            subprocess.run([curl,'-fLsS','--retry','3','--retry-delay','3','--connect-timeout','20',
                            '--max-time','900','-C','-','-o',str(partial),url],check=True)
        if partial.stat().st_size != size:
            raise IOError(f'Tamanho divergente: {entry["file"]}')
        partial.replace(path)
        print('Baixado:', entry['file'], flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(fetch,sorted(files,key=lambda entry:-entry['bytes'])))
    tmp = folder / 'manifest.tmp'
    info = {'revision':REVISION, 'month':COMPETENCIA, 'files':files}
    tmp.write_text(json.dumps(info,ensure_ascii=False),encoding='utf-8')
    tmp.replace(folder / 'manifest.json')
    print(f'{len(files)} arquivos prontos em {folder.resolve()}',flush=True)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--pasta',type=Path,default=DEFAULT_FOLDER)
    args = parser.parse_args()
    download(args.pasta.resolve())
