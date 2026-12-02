import argparse
from base64 import b64encode
import re
import shutil
from pathlib import Path
from urllib.request import Request, urlopen

from catalog import import_source

RECEITA = 'https://arquivos.receitafederal.gov.br/public.php/webdav'
PUBLIC_SHARE = 'YggdBLfdninEJX9'
SII = 'https://www.sii.cl/estadisticas/nominas'

def retrieve(url, path):
    from zipfile import BadZipFile, ZipFile
    if path.exists():
        try:
            with ZipFile(path) as archive:
                if archive.namelist():
                    return
        except (OSError, BadZipFile):
            pass
    print('Baixando', path.name, flush=True)
    partial = path.with_suffix('.download')
    headers = {}
    if url.startswith(RECEITA + '/'):
        headers['Authorization'] = 'Basic ' + b64encode((PUBLIC_SHARE + ':').encode()).decode()
    with urlopen(Request(url, headers=headers), timeout=90) as response, partial.open('wb') as output:
        shutil.copyfileobj(response,output,1024*1024)
    with ZipFile(partial) as archive:
        if not archive.namelist():
            raise ValueError(f'Arquivo vazio: {path.name}')
    partial.replace(path)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source',choices=['br','cl'])
    parser.add_argument('--mes')
    parser.add_argument('--ano',type=int,default=2025)
    parser.add_argument('--pasta',type=Path)
    args = parser.parse_args()
    if args.source == 'br':
        if not args.mes or not re.fullmatch(r'20\d\d-(0[1-9]|1[0-2])',args.mes):
            parser.error('Para o Brasil, informe --mes AAAA-MM conforme a pasta publicada pela Receita.')
        folder = args.pasta or Path('dados/receita') / args.mes
        url = f'{RECEITA}/{args.mes}'
        names = [f'{group}{i}.zip' for group in ['Empresas','Estabelecimentos'] for i in range(10)]
        names += ['Cnaes.zip','Municipios.zip']
    else:
        folder = args.pasta or Path('dados/sii') / str(args.ano)
        url = SII
        names = [f'PUB_EMPRESAS_PJ_{args.ano}.zip']
    folder.mkdir(parents=True,exist_ok=True)
    for name in names:
        retrieve(f'{url}/{name}',folder / name)
    print(import_source(args.source,folder),'registros importados.')
