alter table public.prospect_exports add column lote_id uuid;
grant insert(lote_id) on public.prospect_exports to authenticated;
create index prospect_exports_lote_idx on public.prospect_exports(user_id,lote_id) where lote_id is not null;
drop function public.registrar_exportacao(text[]);
create function public.registrar_exportacao(p_registros text[],p_lote uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare ids jsonb;
begin
  if auth.uid() is null then raise exception 'Login obrigatório' using errcode='42501'; end if;
  if p_lote is null or coalesce(cardinality(p_registros),0) not between 1 and 5000 then
    raise exception 'Lote de exportação inválido' using errcode='22023';
  end if;
  insert into public.prospect_exports(registro,lote_id)
   select c.registro,p_lote from public.prospeccao_categorias_cnpj c
    where c.registro=any(p_registros) order by c.registro
   on conflict on constraint prospect_exports_pkey do nothing;
  select coalesce(jsonb_agg(h.registro),'[]'::jsonb) into ids from public.prospect_exports h
   where h.user_id=auth.uid() and h.lote_id=p_lote and h.registro=any(p_registros);
  return jsonb_build_object('registros',ids);
end;
$$;
revoke all on function public.registrar_exportacao(text[],uuid) from public,anon,authenticated;
grant execute on function public.registrar_exportacao(text[],uuid) to authenticated;
