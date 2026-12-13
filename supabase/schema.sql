create table if not exists public.leads (
  id uuid default gen_random_uuid() primary key,
  place_id text unique not null,
  nome text not null,
  nicho text not null,
  cidade text not null,
  telefone text,
  website text,
  nota_google numeric(2,1),
  total_avaliacoes integer default 0,
  tem_site boolean default false,
  tem_https boolean default false,
  mobile_ok boolean default false,
  tem_whatsapp_direto boolean default false,
  problemas_detectados text[] default '{}',
  opportunity_score integer default 0,
  mensagem_abordagem text,
  status text default 'novo' check (
    status in ('novo', 'abordado', 'respondeu', 'proposta', 'fechado', 'descartado')
  ),
  valor_estimado numeric(10,2) default 0,
  notas text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_leads_status on public.leads(status);
create index if not exists idx_leads_score on public.leads(opportunity_score desc);

alter table public.leads enable row level security;

-- idempotente: pode rodar o script várias vezes sem erro "policy already exists"
drop policy if exists "allow_all_temp" on public.leads;

create policy "allow_all_temp"
on public.leads
for all
using (true)
with check (true);
