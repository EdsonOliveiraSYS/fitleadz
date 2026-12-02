"""Create or update the FitLeadz Docker Space with a locally authenticated HF CLI."""
import argparse
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory

from huggingface_hub import HfApi, get_token

ROOT = Path(__file__).resolve().parent.parent
FILES = ('requirements.txt','cloud_server.py','catalog.py','cnpj_parquet.py','baixar_cnpj_parquet.py','download.py')

def publish(expected_user):
    token = get_token()
    if not token:
        raise SystemExit('Entre com hf auth login antes de publicar.')
    api = HfApi(token=token)
    username = api.whoami()['name']
    if username.lower() != expected_user.lower():
        raise SystemExit(f'A sessão está em {username}, e o destino solicitado é {expected_user}.')
    repo = f'{username}/fitleadz'
    api.create_repo(repo,repo_type='space',space_sdk='docker',private=False,exist_ok=True)
    space = api.get_space_runtime(repo)
    if space.hardware not in (None,'cpu-basic') or space.requested_hardware not in (None,'cpu-basic'):
        raise SystemExit('O Space precisa usar CPU Basic antes do envio.')
    config = (ROOT/'docs'/'config.js').read_text(encoding='utf-8')
    public = re.search(r"publishableKey:\s*'(sb_publishable_[\w-]+)'",config)
    if not public:
        raise SystemExit('Chave publishable do Supabase não encontrada em docs/config.js.')
    api.add_space_variable(repo,'SUPABASE_PUBLISHABLE_KEY',public[1])
    with TemporaryDirectory(prefix='fitleadz_space_') as path:
        stage = Path(path)
        shutil.copyfile(ROOT/'cloud'/'Dockerfile',stage/'Dockerfile')
        shutil.copyfile(ROOT/'cloud'/'space-readme.txt',stage/'README.md')
        (stage/'prospecting').mkdir()
        for name in FILES:
            shutil.copyfile(ROOT/'prospecting'/name,stage/'prospecting'/name)
        api.upload_folder(repo_id=repo,repo_type='space',folder_path=stage,commit_message='Publica motor de busca do FitLeadz')
    print(f'https://huggingface.co/spaces/{repo}')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('usuario')
    publish(parser.parse_args().usuario)
