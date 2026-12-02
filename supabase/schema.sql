begin;
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from public, anon, authenticated;
grant select on public.admins to authenticated;
create policy admin_self on public.admins for select to authenticated using ((select auth.uid()) = user_id);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  nome text not null check (length(trim(nome)) between 2 and 120),
  whatsapp text not null check (whatsapp ~ '^[1-9][1-9](9[0-9]{8}|[2-5][0-9]{7})$'),
  email text not null check (length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  academia text not null check (length(trim(academia)) between 2 and 150),
  cidade text not null check (length(trim(cidade)) between 2 and 100),
  uf text not null check (uf in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  cargo text not null check (cargo in ('Dono','Sócio','Gerente')),
  alunos integer not null check (alunos between 0 and 10000000),
  unidades integer not null check (unidades between 1 and 100000),
  controle text not null check (controle in ('Planilha','Caderno','Outro sistema','Nada')),
  dor text not null check (dor in ('Inadimplência','Check-in','Fichas de treino','Relatórios','Outra')),
  prazo text not null check (prazo in ('Até 30 dias','31 a 90 dias','Só pesquisando')),
  origem text not null check (origem in ('Landing page','QR code','Prospecção manual')),
  consentimento boolean not null check (consentimento),
  consentido_em timestamptz not null default now(),
  porte text generated always as (case when unidades > 1 or alunos > 500 then 'Grande' when alunos <= 150 then 'Pequeno' else 'Médio' end) stored,
  temperatura text generated always as (case prazo when 'Até 30 dias' then 'Quente' when '31 a 90 dias' then 'Morno' else 'Frio' end) stored,
  status text not null default 'Novo' check (status in ('Novo','Contatado','Demonstração agendada','Em negociação','Fechado','Descartado')),
  observacoes text not null default '' check (length(observacoes) <= 5000),
  proximo_contato date
);
alter table public.leads enable row level security;
revoke all on public.leads from public, anon, authenticated;
grant insert (nome,whatsapp,email,academia,cidade,uf,cargo,alunos,unidades,controle,dor,prazo,origem,consentimento) on public.leads to anon, authenticated;
grant insert (consentido_em), update (status,observacoes,proximo_contato), select, delete on public.leads to authenticated;
create policy captura_publica on public.leads for insert to anon
  with check (origem in ('Landing page','QR code'));
create policy cadastro_manual on public.leads for insert to authenticated
  with check (origem = 'Prospecção manual' and consentido_em <= now() and exists (select 1 from public.admins where user_id = (select auth.uid())));
create policy leitura_admin on public.leads for select to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())));
create policy edicao_admin on public.leads for update to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins where user_id = (select auth.uid())));
create policy exclusao_admin on public.leads for delete to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())));
create index leads_criado_em_idx on public.leads (criado_em desc,id);
commit;