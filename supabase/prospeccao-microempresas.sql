alter table public.prospeccao_categorias_cnpj
  add column porte text not null default 'Pequena' check (porte in ('Micro','Pequena')),
  add column abertura date,
  add column eh_capital boolean generated always as (
    (regiao || '/' || cidade_busca) in ('AC/rio branco','AL/maceio','AP/macapa','AM/manaus','BA/salvador','CE/fortaleza','DF/brasilia','ES/vitoria','GO/goiania','MA/sao luis','MT/cuiaba','MS/campo grande','MG/belo horizonte','PA/belem','PB/joao pessoa','PR/curitiba','PE/recife','PI/teresina','RJ/rio de janeiro','RN/natal','RS/porto alegre','RO/porto velho','RR/boa vista','SC/florianopolis','SP/sao paulo','SE/aracaju','TO/palmas')
  ) stored;
create index prospeccao_cat_codigo_registro_idx on public.prospeccao_categorias_cnpj(codigo,registro);
create index prospeccao_cat_porte_geo_idx on public.prospeccao_categorias_cnpj(codigo,porte,regiao,cidade_busca,registro);