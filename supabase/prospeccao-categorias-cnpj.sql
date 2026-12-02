create table public.prospeccao_categorias_cnpj (like public.prospeccao_piloto_cnpj including all, codigo text not null check (codigo in ('9313100','8591100','9312300')));
alter table public.prospeccao_categorias_cnpj enable row level security;
revoke all on public.prospeccao_categorias_cnpj from public,anon,authenticated;
grant select on public.prospeccao_categorias_cnpj to authenticated;
create policy consulta_admin on public.prospeccao_categorias_cnpj for select to authenticated using (exists (select 1 from public.admins where user_id=(select auth.uid())));
create index prospeccao_cat_uf_cidade_idx on public.prospeccao_categorias_cnpj(codigo,regiao,cidade_busca,registro);
insert into public.prospeccao_categorias_cnpj (registro,nome,razao,regiao,cidade,cidade_busca,telefone,email,endereco,codigo)
select registro,nome,razao,regiao,cidade,cidade_busca,telefone,email,endereco,'9313100' from public.prospeccao_piloto_cnpj;