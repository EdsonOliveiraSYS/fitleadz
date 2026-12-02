create table public.prospect_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);
alter table public.prospect_members enable row level security;
revoke all on public.prospect_members from public, anon, authenticated;
grant select on public.prospect_members to authenticated;
create policy member_read on public.prospect_members for select to authenticated using (
  user_id=(select auth.uid()) or exists (select 1 from public.admins where user_id=(select auth.uid()))
);
create schema if not exists fitleadz_private;
revoke all on schema fitleadz_private from public, anon, authenticated;
grant usage on schema fitleadz_private to authenticated;
create function fitleadz_private.grant_prospect_member(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid;
  member_email text;
begin
  if auth.uid() is null or not exists (select 1 from public.admins where user_id=auth.uid()) then
    raise exception 'Acesso administrativo obrigatório.' using errcode='42501';
  end if;
  select id,lower(email) into member_id,member_email from auth.users
    where lower(email)=lower(trim(p_email)) and email_confirmed_at is not null;
  if member_id is null then return 'not_found'; end if;
  if exists (select 1 from public.admins where user_id=member_id) then return 'admin'; end if;
  insert into public.prospect_members (user_id,email) values (member_id,member_email)
    on conflict (user_id) do update set email=excluded.email;
  return 'granted';
end;
$$;
revoke all on function fitleadz_private.grant_prospect_member(text) from public,anon,authenticated;
grant execute on function fitleadz_private.grant_prospect_member(text) to authenticated;
create function public.grant_prospect_member(p_email text) returns text
language sql security invoker set search_path = '' as $$
  select fitleadz_private.grant_prospect_member(p_email);
$$;
revoke all on function public.grant_prospect_member(text) from public,anon,authenticated;
grant execute on function public.grant_prospect_member(text) to authenticated;
create policy prospect_member_categories on public.prospeccao_categorias_cnpj for select to authenticated using (
  exists (select 1 from public.prospect_members where user_id=(select auth.uid()))
);
create policy prospect_member_pilot on public.prospeccao_piloto_cnpj for select to authenticated using (
  exists (select 1 from public.prospect_members where user_id=(select auth.uid()))
);