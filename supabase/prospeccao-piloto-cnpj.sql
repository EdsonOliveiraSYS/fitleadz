create table public.prospeccao_piloto_cnpj (
registro text primary key,
nome text,
razao text,
regiao text not null,
cidade text not null,
cidade_busca text not null,
telefone text,
email text,
endereco text
);
alter table public.prospeccao_piloto_cnpj enable row level security;
revoke all on public.prospeccao_piloto_cnpj from public, anon, authenticated;
grant select (registro,nome,razao,regiao,cidade,cidade_busca,telefone,email,endereco) on public.prospeccao_piloto_cnpj to authenticated;
create policy consulta_admin on public.prospeccao_piloto_cnpj for select to authenticated
using (exists (select 1 from public.admins where user_id=(select auth.uid())));
create index prospeccao_piloto_uf_cidade_idx on public.prospeccao_piloto_cnpj(regiao,cidade_busca,registro);