import argparse
import csv
import io
import itertools
import os
import re
from pathlib import Path
from zipfile import ZipFile

import duckdb
import cnpj_parquet

ROOT = Path(__file__).resolve().parent
DB = Path(os.environ.get('FITLEADZ_CATALOG_DB', ROOT / 'catalog.duckdb'))
FIELDS = 'id nome razao registro pais regiao cidade atividade codigo setor porte funcionarios vendas ano situacao telefone email site redes endereco fonte'.split()
NUMBERS = {'funcionarios', 'vendas', 'ano'}
TABLES = {'br': 'receita', 'cl': 'sii'}
RELEASE = '2026-11-18.0'
OVERTURE = f's3://overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/*'
COUNTRIES = 'AR BO BR CL CO EC GF GY PY PE SR UY VE'.split()
SOURCES = {'ov': 'Overture Maps Places', 'br': 'Receita Federal do Brasil', 'cl': 'SII Chile'}

def archive_rows(path, prefix='', sep=';'):
    with ZipFile(path) as archive:
        names = [n for n in archive.namelist() if not n.endswith('/') and Path(n).name.upper().startswith(prefix)]
        if len(names) != 1:
            raise ValueError(f'Arquivo interno inesperado em {path.name}')
        with io.TextIOWrapper(archive.open(names[0]), encoding='latin-1', newline='') as stream:
            yield from csv.reader(stream, delimiter=sep)

def brazil(folder):
    municipality = dict(archive_rows(folder / 'Municipios.zip'))
    activities = dict(archive_rows(folder / 'Cnaes.zip'))
    index = duckdb.connect()
    index.execute('create table firms(id varchar, name varchar, size varchar)')
    # Stream the raw CSV rows through a temporary file, so the importer need not hold all firms in RAM.
    with (folder / 'Empresas.fit.tmp').open('w', encoding='utf-8', newline='') as temp:
        writer = csv.writer(temp)
        for i in range(10):
            for r in archive_rows(folder / f'Empresas{i}.zip'):
                writer.writerow((r[0], r[1], r[5]))
    path = folder / 'Empresas.fit.tmp'
    try:
        index.execute('insert into firms select * from read_csv(?, header=false, all_varchar=true)', [str(path)])
        index.execute('create index firms_id on firms(id)')
        for i in range(10):
            rows = archive_rows(folder / f'Estabelecimentos{i}.zip')
            while batch := list(itertools.islice(rows, 20000)):
                firms = {row[0]: row[1:] for row in index.execute(
                    'select * from firms where id in (select unnest(?))', [list({r[0] for r in batch})]).fetchall()}
                for r in batch:
                    legal, size = firms.get(r[0], ('',''))
                    registry = ''.join(r[:3])
                    phone = ' / '.join('+'+'55'+r[ddd]+r[tel] for ddd,tel in [(21,22),(23,24)] if r[ddd] and r[tel])
                    yield dict(id=registry,nome=r[4] or legal,razao=legal,registro=registry,pais='BR',
                        regiao=r[19],cidade=municipality.get(r[20],''),atividade=activities.get(r[11],''),codigo=r[11],
                        porte={'01':'Micro','03':'Pequena','05':'Demais'}.get(size,''),situacao={'02':'Ativa','01':'Nula','03':'Suspensa','04':'Inapta','08':'Baixada'}.get(r[5],r[5]),
                        telefone=phone,email=r[27],endereco=' '.join(filter(None,r[13:17])),fonte=SOURCES['br'])
    finally:
        index.close()
        path.unlink(missing_ok=True)

def chile(folder):
    files = sorted(folder.glob('PUB_EMPRESAS_PJ_*.zip'))
    if not files:
        raise ValueError('Baixe o ZIP anual do SII na pasta indicada.')
    rows = archive_rows(files[-1], 'PUB_EMPRESAS_PJ_', '\t')
    header = next(rows)
    if header[1:3] != ['RUT','DV'] or header[19] != 'Comuna':
        raise ValueError('Cabeçalho do SII diferente do leiaute esperado.')
    for r in rows:
        if not r or not r[1]:
            continue
        registry = f'{r[1]}-{r[2]}'
        sales = int(r[4]) if r[4].isdigit() else None
        staff = int(r[5]) if r[5].isdigit() else None
        size = 'Micro' if sales in (2,3,4) else 'Pequena' if sales in (5,6,7) else 'Média' if sales in (8,9) else 'Grande' if sales in (10,11,12,13) else ''
        yield dict(id=registry,nome=r[3],razao=r[3],registro=registry,pais='CL',regiao=r[17],
                   cidade=r[19],atividade=r[16],setor=r[14],porte=size,funcionarios=staff,vendas=sales,ano=int(r[0]),situacao='Encerrada no ano-base' if r[7] else 'Sem encerramento no ano-base',fonte=SOURCES['cl'])

def import_source(source, folder):
    table = TABLES[source]
    fields = ','.join(f'{name} {"integer" if name in NUMBERS else "varchar"}' for name in FIELDS)
    data = (brazil if source == 'br' else chile)(folder)

    with duckdb.connect(str(DB)) as connection:
        connection.execute('begin')
        connection.execute(f'create or replace table {table} ({fields})')
    
        # Bulk-load UTF-8 TSV batches through DuckDB's CSV reader.
        from tempfile import NamedTemporaryFile
        while batch := list(itertools.islice(data, 100000)):
            with NamedTemporaryFile(mode='w', encoding='utf-8', newline='', suffix='.csv', dir=ROOT, delete=False) as file:
                temp = Path(file.name)
                csv.writer(file).writerows([r.get(n) for n in FIELDS] for r in batch)
            try:
                connection.execute(f'insert into {table} select * from read_csv(?, header=false, all_varchar=true, delim=\',\')', [str(temp)])
            finally:
                temp.unlink()
        count = connection.execute(f'select count(*) from {table}').fetchone()[0]
        if not count:
            raise ValueError('A importação não encontrou registros.')
        connection.execute('commit')
    return count

def lookup(source, filters):
    country = filters.get('pais','')
    if country and country not in COUNTRIES:
        raise ValueError('País inválido.')
    limit = min(1000, max(1,int(filters.get('limite','100'))))
    if source not in SOURCES:
        raise ValueError('Fonte inválida.')
    conditions, values = [], []
    if country:
        conditions.append('pais = ?')
        values.append(country)
    for key in ['nome','regiao','cidade','porte','situacao','codigo','registro']:
        if term := filters.get(key,'').strip():
            if key in {'porte','situacao','codigo','registro'}:
                conditions.append(f'lower({key}) = lower(?)')
            else:
                conditions.append(f'contains(lower(strip_accents({key})), lower(strip_accents(?)))')
            values.append(term)
    if term := filters.get('atividade','').strip():
        conditions.append("contains(lower(strip_accents(concat_ws(' ',atividade,setor,codigo))), lower(strip_accents(?)))")
        values.append(term.replace('_',' '))
    for key in ['telefone','email','site']:
        if filters.get(key) == 'sim':
            conditions.append(f"nullif(trim({key}),'') is not null")
    if minimum := filters.get('min_func','').strip():
        conditions.append('funcionarios >= ?')
        values.append(int(minimum))
    snapshot = cnpj_parquet.snapshot() if source == 'br' else None
    if snapshot:
        inner, values = cnpj_parquet.search_sql(filters, values)
        connection = duckdb.connect()
    elif source == 'ov':
        codes = ','.join(f"'{c}'" for c in COUNTRIES)
        # Country is constrained by an explicit source address, so the continental bounding box never leaks other countries.
        terms = f"bbox.xmin between -110 and -20 and bbox.ymin between -57 and 14 and addresses[1].country in ({codes})"
        inner = f"""select id,names.primary nome,null::varchar razao,null::varchar registro,
             addresses[1].country pais,addresses[1].region regiao,addresses[1].locality cidade,
             replace(taxonomy.primary,'_',' ') atividade,null::varchar codigo,replace(basic_category,'_',' ') setor,
             null::varchar porte,null::integer funcionarios,null::integer vendas,null::integer ano,
             operating_status situacao,array_to_string(phones,' / ') telefone,array_to_string(emails,' / ') email,
             array_to_string(websites,' / ') site,array_to_string(socials,' / ') redes,addresses[1].freeform endereco,
             '{SOURCES['ov']} · {RELEASE}' fonte
             from read_parquet('{OVERTURE}',hive_partitioning=true)
             where {terms} and names.primary is not null"""
        connection = duckdb.connect()
    else:
        if not DB.exists():
            raise FileNotFoundError(f'Importe a base {SOURCES[source]} antes da busca.')
        inner = f"select * from {TABLES[source]}"
        connection = duckdb.connect(str(DB),read_only=True)
    with connection:
        if snapshot:
            cnpj_parquet.configure(connection,snapshot)
        elif source == 'ov':
            connection.execute("set s3_region='us-west-2'")
            connection.execute("set http_timeout=25")
            connection.execute('load httpfs')
            connection.execute('set enable_progress_bar=false')
        elif not connection.execute('select count(*) from information_schema.tables where table_name=?',[TABLES[source]]).fetchone()[0]:
            raise FileNotFoundError(f'Importe a base {SOURCES[source]} antes da busca.')
        where = ' where '+' and '.join(conditions) if conditions else ''
        cursor = connection.execute(f'select * from ({inner}) t{where} limit ?', [*values,limit+1])
        rows = [dict(zip(FIELDS,row)) for row in cursor.fetchall()]
    return {'rows':rows[:limit], 'truncated':len(rows)>limit}

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source', choices=TABLES)
    parser.add_argument('folder', type=Path)
    args = parser.parse_args()
    print(import_source(args.source,args.folder), 'registros importados.')
