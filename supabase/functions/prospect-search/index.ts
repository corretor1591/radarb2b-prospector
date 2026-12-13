import { createClient } from 'npm:@supabase/supabase-js@2';

function buildCorsHeaders(req: Request) {
  return {
    'Access-Control-Allow-Origin': '*',
    // Reflete os headers pedidos no preflight: versões novas do supabase-js
    // enviam headers extras (x-supabase-*), que quebravam com uma lista fixa.
    'Access-Control-Allow-Headers':
      req.headers.get('Access-Control-Request-Headers') ??
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
  };
}

interface PlaceResult {
  id?: string;
  displayName?: { text?: string };
  nationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
}

async function auditarSite(websiteUri?: string) {
  const temSite = Boolean(websiteUri && websiteUri.trim().length > 0);
  if (!temSite) {
    return {
      temSite: false,
      temHttps: false,
      mobileOk: false,
      temWhatsappDireto: false,
      falhaConexao: false,
    };
  }

  const urlLimpa = websiteUri!.trim();
  let temHttps = urlLimpa.toLowerCase().startsWith('https://');
  let mobileOk = false;
  let temWhatsappDireto = false;
  let falhaConexao = false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(urlLimpa, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 RadarB2B-Audit/1.0' },
      redirect: 'follow',
    });
    if (res.url) temHttps = res.url.toLowerCase().startsWith('https://');
    if (res.ok) {
      const html = (await res.text()).toLowerCase();
      mobileOk = html.includes('name="viewport"') || html.includes("name='viewport'");
      temWhatsappDireto =
        html.includes('wa.me') ||
        html.includes('api.whatsapp.com') ||
        html.includes('whatsapp.com/send');
    } else {
      falhaConexao = true;
    }
  } catch {
    falhaConexao = true;
  } finally {
    clearTimeout(timer);
  }

  return { temSite, temHttps, mobileOk, temWhatsappDireto, falhaConexao };
}

function calcularScoreEProblemas(
  audit: Awaited<ReturnType<typeof auditarSite>>,
  totalAvaliacoes: number
) {
  const problemas: string[] = [];
  let score = 0;

  if (!audit.temSite) {
    score += 45;
    problemas.push('Não possui site próprio');
    problemas.push('Perdendo buscas orgânicas locais');
  } else {
    if (!audit.temHttps || !audit.mobileOk) {
      score += 30;
      if (!audit.temHttps) problemas.push('Site sem HTTPS (SSL)');
      if (!audit.mobileOk) problemas.push('Sem viewport mobile configurado');
    }
    if (!audit.temWhatsappDireto) {
      score += 15;
      problemas.push('Sem link direto de WhatsApp no site');
    }
    if (audit.falhaConexao) {
      problemas.push('Site lento ou fora do ar no teste rápido');
    }
  }

  if (totalAvaliacoes >= 15) {
    score += 10;
  }

  if (problemas.length === 0) {
    problemas.push('Base técnica OK — avaliar landing page de campanha');
  }

  return {
    score: Math.min(score, 99),
    problemas,
  };
}

function montarMensagemInicial(params: {
  nome: string;
  nicho: string;
  cidade: string;
  nota?: number;
  avaliacoes: number;
  temSite: boolean;
  primeiroProblema: string;
}) {
  const notaTxt = params.nota ? `nota ${params.nota}` : 'boa presença';
  if (!params.temSite) {
    return `Olá, tudo bem? Vi a *${params.nome}* no Google (${notaTxt}, ${params.avaliacoes} avaliações em ${params.cidade}), mas notei que não têm site próprio para captar clientes direto no WhatsApp. Posso te mostrar um rascunho rápido de como estruturar isso?`;
  }
  return `Olá, tudo bem? Analisei empresas de ${params.nicho.toLowerCase()} em ${params.cidade} e vi que a *${params.nome}* tem ${notaTxt} no Google, mas no site encontrei: ${params.primeiroProblema.toLowerCase()}. Montei um diagnóstico rápido de melhoria — posso te enviar?`;
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { nicho, cidade } = await req.json();
    if (!nicho?.trim() || !cidade?.trim()) {
      return new Response(
        JSON.stringify({ error: 'Informe nicho e cidade.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const googleApiKey = Deno.env.get('GOOGLE_PLACES_API_KEY');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!googleApiKey || !supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: 'Variáveis de ambiente ausentes na Edge Function.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const placesRes = await fetch(
      'https://places.googleapis.com/v1/places:searchText',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': googleApiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.nationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount',
        },
        body: JSON.stringify({
          textQuery: `${nicho.trim()} em ${cidade.trim()}`,
          languageCode: 'pt-BR',
          pageSize: 10,
        }),
      }
    );

    if (!placesRes.ok) {
      const errText = await placesRes.text();
      return new Response(
        JSON.stringify({ error: `Erro Google Places: ${errText}` }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const placesJson = await placesRes.json();
    const places: PlaceResult[] = Array.isArray(placesJson.places)
      ? placesJson.places
      : [];

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const validos = places.filter((p) => p.id && p.displayName?.text);
    // Em paralelo: antes era sequencial (até 10 x 5s) e podia estourar o tempo da função.
    const audits = await Promise.all(validos.map((p) => auditarSite(p.websiteUri)));
    const registrosMap = new Map<string, Record<string, unknown>>();

    for (let i = 0; i < validos.length; i++) {
      const p = validos[i] as Required<Pick<PlaceResult, 'id' | 'displayName'>> & PlaceResult;
      const avaliacoes = p.userRatingCount ?? 0;
      const audit = audits[i];
      const { score, problemas } = calcularScoreEProblemas(audit, avaliacoes);
      const mensagem = montarMensagemInicial({
        nome: p.displayName!.text!,
        nicho: nicho.trim(),
        cidade: cidade.trim(),
        nota: p.rating,
        avaliacoes,
        temSite: audit.temSite,
        primeiroProblema: problemas[0],
      });

      const telefoneLimpo = (p.nationalPhoneNumber || '').replace(/\D/g, '');
      const telefoneE164 = telefoneLimpo
        ? telefoneLimpo.startsWith('55')
          ? telefoneLimpo
          : `55${telefoneLimpo}`
        : null;

      registrosMap.set(p.id!, {
        place_id: p.id,
        nome: p.displayName!.text,
        nicho: nicho.trim(),
        cidade: cidade.trim(),
        telefone: telefoneE164,
        website: p.websiteUri ?? null,
        nota_google: p.rating ?? null,
        total_avaliacoes: avaliacoes,
        tem_site: audit.temSite,
        tem_https: audit.temHttps,
        mobile_ok: audit.mobileOk,
        tem_whatsapp_direto: audit.temWhatsappDireto,
        problemas_detectados: problemas,
        opportunity_score: score,
        mensagem_abordagem: mensagem,
        valor_estimado: !audit.temSite ? 1800 : 2200,
        updated_at: new Date().toISOString(),
      });
    }
    const registros = Array.from(registrosMap.values());

    if (registros.length === 0) {
      return new Response(JSON.stringify({ leads: [] }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data, error } = await supabase
      .from('leads')
      .upsert(registros, {
        onConflict: 'place_id',
        ignoreDuplicates: false,
      })
      .select();

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ leads: data ?? [] }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
