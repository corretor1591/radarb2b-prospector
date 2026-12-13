# RadarB2B Prospector

Sistema de prospecção ativa com busca de empresas locais via Google Places API, auditoria técnica automática (HTTPS, viewport mobile e WhatsApp direto), cálculo de Opportunity Score e CRM comercial integrado ao Supabase.

## 1. Configuração do Supabase

1. Crie um projeto no Supabase e execute `supabase/schema.sql` no **SQL Editor**.
2. Faça o deploy da Edge Function `prospect-search`:

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase secrets set GOOGLE_PLACES_API_KEY=SUA_CHAVE_GOOGLE_PLACES
supabase functions deploy prospect-search --no-verify-jwt
```

## 2. Rodar localmente

```bash
cp .env.example .env
# Preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env
npm install
npm run dev
```

## 3. Deploy no GitHub + Cloudflare Pages

1. Suba esta pasta para um repositório no GitHub.
2. Conecte o repositório no **Cloudflare Pages**.
3. Configure:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Em **Settings -> Environment variables**, adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
