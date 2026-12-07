drop function public.registrar_exportacao(text[]);
create function public.registrar_exportacao(p_registros text[]) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare ids jsonb;
begin
  if auth.uid() is null then raise exception 'Login obrigatório' using errcode='42501'; end if;
  if coalesce(cardinality(p_registros),0) not between 1 and 5000 then
    raise exception 'Limite de exportação inválido' using errcode='22023';
  end if;
  with claimed as (
   insert into public.prospect_exports(registro)
   select c.registro from public.prospeccao_categorias_cnpj c
    where c.registro=any(p_registros) order by c.registro
   on conflict on constraint prospect_exports_pkey do nothing
   returning prospect_exports.registro
  ) select coalesce(jsonb_agg(claimed.registro),'[]'::jsonb) into ids from claimed;
  return jsonb_build_object('registros',ids);
end;
$$;
revoke all on function public.registrar_exportacao(text[]) from public,anon,authenticated;
grant execute on function public.registrar_exportacao(text[]) to authenticated;
