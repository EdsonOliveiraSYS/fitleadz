create table public.prospect_exports (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  registro text not null references public.prospeccao_categorias_cnpj(registro) on delete cascade,
  exported_at timestamptz not null default now(),
  constraint prospect_exports_pkey primary key(user_id,registro)
);
alter table public.prospect_exports enable row level security;
revoke all on public.prospect_exports from public,anon,authenticated;
grant select on public.prospect_exports to authenticated;
grant insert(registro) on public.prospect_exports to authenticated;
create policy read_own on public.prospect_exports for select to authenticated using (user_id=(select auth.uid()));
create policy insert_own on public.prospect_exports for insert to authenticated with check (
  user_id=(select auth.uid()) and exists(select 1 from public.prospeccao_categorias_cnpj c where c.registro=prospect_exports.registro)
);
create view public.prospeccao_nao_exportados with (security_invoker=true) as
select c.* from public.prospeccao_categorias_cnpj c
where not exists (select 1 from public.prospect_exports h where h.user_id=(select auth.uid()) and h.registro=c.registro);
revoke all on public.prospeccao_nao_exportados from public,anon,authenticated;
grant select on public.prospeccao_nao_exportados to authenticated;
create function public.registrar_exportacao(p_registros text[]) returns table(registro text)
language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Login obrigatório' using errcode='42501'; end if;
  if coalesce(cardinality(p_registros),0) not between 1 and 5000 then
    raise exception 'Limite de exportação inválido' using errcode='22023';
  end if;
  return query
   insert into public.prospect_exports(registro)
   select c.registro from public.prospeccao_categorias_cnpj c
    where c.registro=any(p_registros) order by c.registro
   on conflict on constraint prospect_exports_pkey do nothing
   returning prospect_exports.registro;
end;
$$;
revoke all on function public.registrar_exportacao(text[]) from public,anon,authenticated;
grant execute on function public.registrar_exportacao(text[]) to authenticated;
