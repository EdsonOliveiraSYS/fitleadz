"""Read the national CNPJ Parquet mirror without a second, expanded copy."""
import json
import os
from pathlib import Path

COMPETENCIA = '2026-11'
DEFAULT_FOLDER = Path(__file__).resolve().parent.parent / 'dados' / f'cnpj-{COMPETENCIA}'
REQUIRED = {
    'empresas': [f'empresas/empresas{i}.parquet' for i in range(10)],
    'estabelecimentos': [f'estabelecimentos/estabelecimentos{i}.parquet' for i in range(10)],
    'municipios': ['municipios/municipios.parquet'],
    'cnaes': ['cnaes/cnaes.parquet'],
}

def snapshot():
    folder = Path(os.environ.get('FITLEADZ_CNPJ_PARQUET', DEFAULT_FOLDER))
    manifest = folder / 'manifest.json'
    if not manifest.is_file():
        return None
    metadata = json.loads(manifest.read_text(encoding='utf-8'))
    indexed = {entry['file']: entry for entry in metadata['files']}
    if metadata['month'] != COMPETENCIA:
        raise ValueError(f'A competência do CNPJ deve ser {COMPETENCIA}.')
    paths = {group: [str(folder / file) for file in files] for group, files in REQUIRED.items()}
    for file in (file for files in REQUIRED.values() for file in files):
        path = folder / file
        if file not in indexed or not path.is_file() or path.stat().st_size != indexed[file]['bytes']:
            raise ValueError(f'A base do CNPJ está incompleta: {file}.')
    return paths

def configure(connection, paths):
    connection.execute("set memory_limit='2GB'")
    connection.execute('set threads=4')
    connection.execute('set preserve_insertion_order=false')
    for table, files in paths.items():
        connection.read_parquet(files).create_view(table)

def search_sql(filters, values):
    conditions, args = [], []
    for field,column in [('regiao','e.uf'),('cidade','m.descricao'),('atividade','a.descricao')]:
        term = filters.get(field,'').strip()
        if term:
            conditions.append(f'contains(lower(strip_accents({column})),lower(strip_accents(?)))')
            args.append(term)
    code = filters.get('codigo','').strip()
    if code:
        conditions.append('e.cnae_fiscal_principal = ?')
        args.append(code)
    size = filters.get('porte','').strip().lower()
    if size:
        conditions.append('p.porte_empresa = ?')
        args.append({'micro':'01','pequena':'03','demais':'05'}.get(size,'-'))
    # The city and activity predicates are applied before requesting company details.
    where = 'where ' + ' and '.join(conditions) if conditions else ''
    query = f"""
        select e.cnpj_basico || e.cnpj_ordem || e.cnpj_dv as id,
            coalesce(nullif(e.nome_fantasia,''),p.razao_social) as nome,
            p.razao_social as razao, id as registro, 'BR' as pais, e.uf as regiao,
            m.descricao as cidade, a.descricao as atividade, e.cnae_fiscal_principal as codigo,
            null::varchar as setor,
            case p.porte_empresa when '01' then 'Micro' when '03' then 'Pequena' when '05' then 'Demais' end as porte,
            null::integer as funcionarios, null::integer as vendas, 2026 as ano,
            case e.situacao_cadastral when '02' then 'Ativa' when '01' then 'Nula'
              when '03' then 'Suspensa' when '04' then 'Inapta' when '08' then 'Baixada'
              else e.situacao_cadastral end as situacao,
            nullif(concat_ws(' / ',
              case when nullif(trim(e.ddd1),'') is not null and nullif(trim(e.telefone1),'') is not null then '+55' || e.ddd1 || e.telefone1 end,
              case when nullif(trim(e.ddd2),'') is not null and nullif(trim(e.telefone2),'') is not null then '+55' || e.ddd2 || e.telefone2 end),'') as telefone,
            e.correio_eletronico as email, null::varchar as site, null::varchar as redes,
            concat_ws(' ',e.tipo_logradouro,e.logradouro,e.numero,e.complemento) as endereco,
            'Receita Federal · CNPJ {COMPETENCIA} · espelho CNPJ Aberto' as fonte
        from estabelecimentos e
        left join municipios m on m.codigo=e.municipio
        left join cnaes a on a.codigo=e.cnae_fiscal_principal
        left join empresas p on p.cnpj_basico=e.cnpj_basico
        {where}
    """
    return query, [*args,*values]
