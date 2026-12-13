import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  Globe,
  ShieldAlert,
  MessageSquare,
  CheckCircle2,
  ExternalLink,
  Sparkles,
  Filter,
  Copy,
  Check,
  TrendingUp,
  Phone,
  AlertTriangle,
  Building2,
  ArrowRight,
  Plus,
  LayoutList,
  Kanban,
  Download,
  Trash2,
  FileText,
  DollarSign,
  X,
  RefreshCw,
  Star,
  Clock,
  Database,
} from 'lucide-react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './lib/supabase';

type LeadStatus =
  | 'novo'
  | 'abordado'
  | 'respondeu'
  | 'proposta'
  | 'fechado'
  | 'descartado';

interface Lead {
  id: string;
  placeId: string;
  nome: string;
  nicho: string;
  cidade: string;
  telefone: string;
  website: string | null;
  notaGoogle: number;
  totalAvaliacoes: number;
  temHttps: boolean;
  mobileOk: boolean;
  temWhatsappDireto: boolean;
  problemas: string[];
  score: number;
  status: LeadStatus;
  valorEstimado: number;
  notas: string;
  mensagemAbordagem?: string;
  criadoEm: string;
}

interface DbLeadRow {
  id: string;
  place_id: string;
  nome: string;
  nicho: string;
  cidade: string;
  telefone: string | null;
  website: string | null;
  nota_google: number | null;
  total_avaliacoes: number | null;
  tem_site: boolean | null;
  tem_https: boolean | null;
  mobile_ok: boolean | null;
  tem_whatsapp_direto: boolean | null;
  problemas_detectados: string[] | null;
  opportunity_score: number | null;
  mensagem_abordagem: string | null;
  status: LeadStatus;
  valor_estimado: number | null;
  notas: string | null;
  created_at: string;
}

const STORAGE_KEY = 'radarb2b_leads_fallback_v1';

const STATUS_CONFIG: Record<
  LeadStatus,
  { label: string; badge: string; dot: string }
> = {
  novo: {
    label: 'Novo Lead',
    badge: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    dot: 'bg-blue-400',
  },
  abordado: {
    label: 'Abordado',
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    dot: 'bg-amber-400',
  },
  respondeu: {
    label: 'Respondeu',
    badge: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    dot: 'bg-purple-400',
  },
  proposta: {
    label: 'Proposta Enviada',
    badge: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
    dot: 'bg-cyan-400',
  },
  fechado: {
    label: 'Fechado',
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    dot: 'bg-emerald-400',
  },
  descartado: {
    label: 'Descartado',
    badge: 'bg-slate-700/40 text-slate-400 border-slate-700',
    dot: 'bg-slate-500',
  },
};

function formatarDataCurta(iso: string): string {
  try {
    const dt = new Date(iso);
    return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  } catch {
    return 'Recente';
  }
}

function mapDbToLead(row: DbLeadRow): Lead {
  return {
    id: row.id,
    placeId: row.place_id,
    nome: row.nome,
    nicho: row.nicho,
    cidade: row.cidade,
    telefone: row.telefone || '',
    website: row.website,
    notaGoogle: Number(row.nota_google ?? 0),
    totalAvaliacoes: Number(row.total_avaliacoes ?? 0),
    temHttps: Boolean(row.tem_https),
    mobileOk: Boolean(row.mobile_ok),
    temWhatsappDireto: Boolean(row.tem_whatsapp_direto),
    problemas: Array.isArray(row.problemas_detectados) ? row.problemas_detectados : [],
    score: Number(row.opportunity_score ?? 0),
    status: row.status || 'novo',
    valorEstimado: Number(row.valor_estimado ?? 1800),
    notas: row.notas || '',
    mensagemAbordagem: row.mensagem_abordagem || undefined,
    criadoEm: formatarDataCurta(row.created_at),
  };
}

function calcularAuditoriaLocal(website: string | null, totalAvaliacoes: number) {
  const temSite = Boolean(website && website.trim().length > 0);
  const temHttps = temSite
    ? website!.trim().toLowerCase().startsWith('https://')
    : false;
  const mobileOk = temSite ? temHttps : false;
  const temWhatsappDireto = false;
  const problemas: string[] = [];
  let score = 0;

  if (!temSite) {
    problemas.push('Não possui site próprio');
    problemas.push('Perdendo clientes que pesquisam no Google');
    score += 45;
  } else {
    if (!temHttps || !mobileOk) {
      score += 30;
      if (!temHttps) problemas.push('Site sem certificado SSL (HTTP inseguro)');
      if (!mobileOk) problemas.push('Não otimizado para celular');
    }
    if (!temWhatsappDireto) {
      problemas.push('Sem botão direto de WhatsApp na página');
      score += 15;
    }
  }

  if (totalAvaliacoes >= 15) {
    score += 10;
  }

  return {
    temSite,
    temHttps,
    mobileOk,
    temWhatsappDireto,
    problemas,
    score: Math.min(score, 99),
  };
}

function gerarScriptAbordagem(lead: Lead): string {
  if (lead.mensagemAbordagem && lead.mensagemAbordagem.trim().length > 0) {
    return lead.mensagemAbordagem;
  }
  if (!lead.website) {
    return [
      `Olá, tudo bem? Vi a *${lead.nome}* no Google`,
      ` (avaliação ${lead.notaGoogle || 'positiva'}, ${lead.totalAvaliacoes} avaliações em ${lead.cidade}),`,
      ' mas notei que ainda não têm um site próprio para transformar buscas locais em clientes diretos no WhatsApp.',
      ' Posso te mostrar um rascunho rápido de página para o negócio de vocês?',
    ].join('');
  }
  const dorPrincipal =
    lead.problemas[0]?.toLowerCase() || 'pontos de melhoria na conversão';
  return [
    `Olá, tudo bem? Estava analisando empresas de ${lead.nicho.toLowerCase()} em ${lead.cidade}`,
    ` e vi que a *${lead.nome}* tem boa presença no Google,`,
    ` mas no site atual identifiquei ${dorPrincipal}.`,
    ' Montei um diagnóstico rápido de como destravar mais contatos por lá — faz sentido eu te mandar?',
  ].join('');
}

function gerarScriptProposta(lead: Lead): string {
  const escopo = !lead.website
    ? [
        '- Criação de Landing Page profissional de alta velocidade',
        '- Design adaptado 100% para celular',
        '- Botão direto para WhatsApp e captura de contatos',
        '- Estrutura pronta para buscas locais e campanhas',
      ].join('\n')
    : [
        '- Modernização visual e responsividade mobile',
        '- Ativação de certificado de segurança SSL (HTTPS)',
        '- Botão direto de WhatsApp e foco em conversão',
      ].join('\n');

  return [
    `*PROPOSTA COMERCIAL - ${lead.nome.toUpperCase()}*`,
    '',
    `Conforme conversamos, segue o resumo da solução para *${lead.nome}* (${lead.cidade}):`,
    '',
    escopo,
    '',
    `*Investimento estimado:* R$ ${lead.valorEstimado.toLocaleString('pt-BR')}`,
    '*Prazo de entrega:* 5 a 7 dias úteis',
    '',
    'Se fizer sentido para você, já podemos alinhar os próximos passos por aqui.',
  ].join('\n');
}

export default function App() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loadingLeads, setLoadingLeads] = useState<boolean>(true);
  const [erroBanner, setErroBanner] = useState<string | null>(null);
  const [nichoInput, setNichoInput] = useState('Clínica Odontológica');
  const [cidadeInput, setCidadeInput] = useState('Divinópolis - MG');
  const [isSearching, setIsSearching] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [buscaTexto, setBuscaTexto] = useState('');
  const [apenasScoreAlto, setApenasScoreAlto] = useState(false);
  const [modoVisualizacao, setModoVisualizacao] = useState<'lista' | 'kanban'>('lista');
  const [selectedId, setSelectedId] = useState<string>('');
  const [abaPainel, setAbaPainel] = useState<'abordagem' | 'proposta'>('abordagem');
  const [textoEditor, setTextoEditor] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // Modal Novo Lead Manual
  const [modalAberto, setModalAberto] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const [novoNicho, setNovoNicho] = useState('');
  const [novaCidade, setNovaCidade] = useState('Divinópolis - MG');
  const [novoTelefone, setNovoTelefone] = useState('');
  const [novoSite, setNovoSite] = useState('');
  const [novoValor, setNovoValor] = useState('1800');

  const carregarLeads = useCallback(async () => {
    setLoadingLeads(true);
    setErroBanner(null);

    if (!isSupabaseConfigured || !supabase) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        const parsed = saved ? (JSON.parse(saved) as Lead[]) : [];
        setLeads(parsed);
        if (parsed[0]) {
          setSelectedId(parsed[0].id);
          setTextoEditor(gerarScriptAbordagem(parsed[0]));
        }
      } catch {
        setLeads([]);
      }
      setErroBanner(
        'Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env para conectar ao banco e à busca real do Google Places.'
      );
      setLoadingLeads(false);
      return;
    }

    const { data, error } = await supabase
      .from('leads')
      .select('*')
      .order('opportunity_score', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      setErroBanner(`Erro ao carregar leads do Supabase: ${error.message}`);
      setLoadingLeads(false);
      return;
    }

    const mapeados = ((data as DbLeadRow[]) || []).map(mapDbToLead);
    setLeads(mapeados);
    if (mapeados.length > 0) {
      setSelectedId((prev) => prev || mapeados[0].id);
      setTextoEditor((prev) => prev || gerarScriptAbordagem(mapeados[0]));
    }
    setLoadingLeads(false);
  }, []);

  useEffect(() => {
    carregarLeads();
  }, [carregarLeads]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(leads));
      } catch {
        // ignore
      }
    }
  }, [leads]);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedId) || leads[0] || null,
    [leads, selectedId]
  );

  const selecionarLead = (lead: Lead, aba: 'abordagem' | 'proposta' = 'abordagem') => {
    setSelectedId(lead.id);
    setAbaPainel(aba);
    setTextoEditor(
      aba === 'abordagem' ? gerarScriptAbordagem(lead) : gerarScriptProposta(lead)
    );
    setCopied(false);
  };

  const trocarAbaPainel = (aba: 'abordagem' | 'proposta') => {
    setAbaPainel(aba);
    if (selectedLead) {
      setTextoEditor(
        aba === 'abordagem'
          ? gerarScriptAbordagem(selectedLead)
          : gerarScriptProposta(selectedLead)
      );
      setCopied(false);
    }
  };

  const handleBuscarLeads = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nichoInput.trim() || !cidadeInput.trim()) return;

    if (!isSupabaseConfigured || !supabase) {
      setErroBanner(
        'Para buscar empresas reais no Google Places, configure o Supabase e faça o deploy da Edge Function prospect-search.'
      );
      return;
    }

    setIsSearching(true);
    setErroBanner(null);

    try {
      const { data, error } = await supabase.functions.invoke('prospect-search', {
        body: {
          nicho: nichoInput.trim(),
          cidade: cidadeInput.trim(),
        },
      });

      if (error) {
        let detalhe = error.message;
        if (error instanceof FunctionsHttpError) {
          const status = error.context.status;
          let corpo = '';
          try {
            corpo = await error.context.text();
            const json = JSON.parse(corpo);
            corpo = json.error ?? json.message ?? corpo;
          } catch {
            // corpo não era JSON; usa o texto cru
          }
          detalhe = `HTTP ${status}${corpo ? ` — ${corpo}` : ''}`;
        }
        setErroBanner(`Erro na Edge Function prospect-search: ${detalhe}`);
        setIsSearching(false);
        return;
      }

      if (data?.error) {
        setErroBanner(`Erro retornado pela busca: ${data.error}`);
        setIsSearching(false);
        return;
      }

      await carregarLeads();
      const retornados = Array.isArray(data?.leads)
        ? (data.leads as DbLeadRow[]).map(mapDbToLead)
        : [];
      if (retornados[0]) {
        selecionarLead(retornados[0], 'abordagem');
      }
    } catch (err) {
      setErroBanner(
        err instanceof Error ? err.message : 'Falha ao chamar prospect-search.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleAdicionarManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoNome.trim() || !novoNicho.trim()) return;

    const telLimpo = novoTelefone.replace(/\D/g, '');
    const telFinal = telLimpo
      ? telLimpo.startsWith('55')
        ? telLimpo
        : `55${telLimpo}`
      : '';
    const siteFinal = novoSite.trim() ? novoSite.trim() : null;
    const auditoria = calcularAuditoriaLocal(siteFinal, 25);
    const placeIdManual = `manual-${Date.now()}`;

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('leads')
        .insert({
          place_id: placeIdManual,
          nome: novoNome.trim(),
          nicho: novoNicho.trim(),
          cidade: novaCidade.trim() || 'Brasil',
          telefone: telFinal || null,
          website: siteFinal,
          nota_google: 4.8,
          total_avaliacoes: 25,
          tem_site: auditoria.temSite,
          tem_https: auditoria.temHttps,
          mobile_ok: auditoria.mobileOk,
          tem_whatsapp_direto: auditoria.temWhatsappDireto,
          problemas_detectados: auditoria.problemas,
          opportunity_score: auditoria.score,
          status: 'novo',
          valor_estimado: Number(novoValor) || 1800,
          notas: 'Cadastrado manualmente.',
        })
        .select()
        .single();

      if (error) {
        setErroBanner(`Erro ao salvar lead no Supabase: ${error.message}`);
        return;
      }

      const criado = mapDbToLead(data as DbLeadRow);
      setLeads((prev) => [criado, ...prev]);
      selecionarLead(criado, 'abordagem');
    } else {
      const criado: Lead = {
        id: placeIdManual,
        placeId: placeIdManual,
        nome: novoNome.trim(),
        nicho: novoNicho.trim(),
        cidade: novaCidade.trim() || 'Brasil',
        telefone: telFinal,
        website: siteFinal,
        notaGoogle: 4.8,
        totalAvaliacoes: 25,
        temHttps: auditoria.temHttps,
        mobileOk: auditoria.mobileOk,
        temWhatsappDireto: auditoria.temWhatsappDireto,
        problemas: auditoria.problemas,
        score: auditoria.score,
        status: 'novo',
        valorEstimado: Number(novoValor) || 1800,
        notas: 'Cadastrado manualmente.',
        criadoEm: 'Agora',
      };
      setLeads((prev) => [criado, ...prev]);
      selecionarLead(criado, 'abordagem');
    }

    setModalAberto(false);
    setNovoNome('');
    setNovoNicho('');
    setNovoTelefone('');
    setNovoSite('');
  };

  const atualizarLead = async (id: string, patch: Partial<Lead>) => {
    setLeads((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );

    if (isSupabaseConfigured && supabase) {
      const dbPatch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (patch.status !== undefined) dbPatch.status = patch.status;
      if (patch.valorEstimado !== undefined)
        dbPatch.valor_estimado = patch.valorEstimado;
      if (patch.notas !== undefined) dbPatch.notas = patch.notas;

      const { error } = await supabase.from('leads').update(dbPatch).eq('id', id);
      if (error) {
        setErroBanner(`Erro ao atualizar lead: ${error.message}`);
      }
    }
  };

  const excluirLead = async (id: string) => {
    setLeads((prev) => prev.filter((item) => item.id !== id));
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('leads').delete().eq('id', id);
      if (error) {
        setErroBanner(`Erro ao excluir lead: ${error.message}`);
      }
    }
  };

  const copiarTexto = () => {
    navigator.clipboard.writeText(textoEditor);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const abrirWhatsapp = (lead: Lead) => {
    if (!lead.telefone) {
      setErroBanner('Este lead não possui telefone cadastrado no Google Places.');
      return;
    }
    const encoded = encodeURIComponent(textoEditor);
    window.open(`https://wa.me/${lead.telefone}?text=${encoded}`, '_blank');
    if (abaPainel === 'abordagem' && lead.status === 'novo') {
      atualizarLead(lead.id, { status: 'abordado' });
    }
    if (
      abaPainel === 'proposta' &&
      (lead.status === 'respondeu' || lead.status === 'abordado')
    ) {
      atualizarLead(lead.id, { status: 'proposta' });
    }
  };

  const exportarCSV = () => {
    const headers = [
      'Nome',
      'Nicho',
      'Cidade',
      'Telefone',
      'Site',
      'Score',
      'Status',
      'Valor Estimado',
    ];
    const rows = leads.map((l) => [
      `"${l.nome.replace(/"/g, '""')}"`,
      `"${l.nicho.replace(/"/g, '""')}"`,
      `"${l.cidade.replace(/"/g, '""')}"`,
      l.telefone,
      l.website || 'Sem site',
      l.score,
      l.status,
      l.valorEstimado,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'leads-prospeccao.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const leadsFiltrados = useMemo(() => {
    return leads
      .filter((l) =>
        filtroStatus === 'todos' ? l.status !== 'descartado' : l.status === filtroStatus
      )
      .filter((l) => (apenasScoreAlto ? l.score >= 80 : true))
      .filter((l) =>
        buscaTexto.trim()
          ? l.nome.toLowerCase().includes(buscaTexto.toLowerCase()) ||
            l.nicho.toLowerCase().includes(buscaTexto.toLowerCase()) ||
            l.cidade.toLowerCase().includes(buscaTexto.toLowerCase())
          : true
      )
      .sort((a, b) => b.score - a.score);
  }, [leads, filtroStatus, apenasScoreAlto, buscaTexto]);

  const metricas = useMemo(() => {
    const ativos = leads.filter((l) => l.status !== 'descartado');
    const altaOportunidade = ativos.filter((l) => l.score >= 80).length;
    const emNegociacao = ativos
      .filter((l) => ['abordado', 'respondeu', 'proposta'].includes(l.status))
      .reduce((acc, l) => acc + l.valorEstimado, 0);
    const fechados = ativos
      .filter((l) => l.status === 'fechado')
      .reduce((acc, l) => acc + l.valorEstimado, 0);
    return {
      total: ativos.length,
      altaOportunidade,
      emNegociacao,
      fechados,
    };
  }, [leads]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500/30">
      {/* Top Bar */}
      <header className="border-b border-slate-800/90 bg-slate-900/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-white">
                    RadarB2B Prospector
                  </h1>
                  <span
                    className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                      isSupabaseConfigured
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    <Database className="w-2.5 h-2.5" />
                    {isSupabaseConfigured ? 'Supabase Conectado' : 'Modo Local'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Busca real via Google Places, auditoria técnica e abordagem no WhatsApp
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setModalAberto(true)}
                className="bg-slate-800 hover:bg-slate-700 text-white text-xs px-3 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-400" /> Lead
              </button>
            </div>
          </div>

          {/* KPIs e Ações Rápidas */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="bg-slate-950/90 border border-slate-800 px-3 py-2 rounded-lg">
              <span className="text-slate-400 block text-[11px]">Leads Ativos</span>
              <span className="text-sm font-bold text-white">{metricas.total}</span>
            </div>
            <div className="bg-slate-950/90 border border-slate-800 px-3 py-2 rounded-lg">
              <span className="text-slate-400 block text-[11px]">Alta Oportunidade</span>
              <span className="text-sm font-bold text-emerald-400">
                {metricas.altaOportunidade}
              </span>
            </div>
            <div className="bg-slate-950/90 border border-slate-800 px-3 py-2 rounded-lg">
              <span className="text-slate-400 block text-[11px]">Pipeline Ativo</span>
              <span className="text-sm font-bold text-amber-400">
                R$ {metricas.emNegociacao.toLocaleString('pt-BR')}
              </span>
            </div>
            <div className="bg-slate-950/90 border border-slate-800 px-3 py-2 rounded-lg">
              <span className="text-slate-400 block text-[11px]">Fechado</span>
              <span className="text-sm font-bold text-cyan-400">
                R$ {metricas.fechados.toLocaleString('pt-BR')}
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-2 ml-2">
              <button
                type="button"
                onClick={() => setModalAberto(true)}
                className="bg-slate-800 hover:bg-slate-700 text-white px-3 py-2.5 rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                Novo Lead
              </button>
              <button
                type="button"
                onClick={exportarCSV}
                title="Exportar CSV"
                className="bg-slate-900 hover:bg-slate-800 text-slate-300 p-2.5 rounded-lg border border-slate-800 cursor-pointer"
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={carregarLeads}
                title="Recarregar leads do banco"
                className="bg-slate-900 hover:bg-slate-800 text-slate-400 p-2.5 rounded-lg border border-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {erroBanner && (
          <div className="bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs px-4 py-3 rounded-xl flex items-center justify-between gap-3">
            <span>{erroBanner}</span>
            <button
              type="button"
              onClick={() => setErroBanner(null)}
              className="text-amber-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Motor de Busca / Extração */}
        <form
          onSubmit={handleBuscarLeads}
          className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl shadow-black/20"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className="text-xs font-medium text-slate-400 mb-1.5 block">
                Nicho ou Tipo de Empresa
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                <input
                  type="text"
                  value={nichoInput}
                  onChange={(e) => setNichoInput(e.target.value)}
                  placeholder="Ex: Dentista, Barbearia, Oficina, Advogado..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
                />
              </div>
            </div>
            <div className="md:col-span-4">
              <label className="text-xs font-medium text-slate-400 mb-1.5 block">
                Cidade / Região Alvo
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                <input
                  type="text"
                  value={cidadeInput}
                  onChange={(e) => setCidadeInput(e.target.value)}
                  placeholder="Ex: Divinópolis - MG, São Paulo..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
                />
              </div>
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={isSearching}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                {isSearching ? 'Buscando & Auditando...' : 'Buscar & Auditar'}
              </button>
            </div>
          </div>
        </form>

        {/* Barra de Filtros + Alternador Lista/Kanban */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="w-4 h-4 text-slate-500 mr-1" />
            {(
              ['todos', 'novo', 'abordado', 'respondeu', 'proposta', 'fechado'] as const
            ).map((st) => (
              <button
                type="button"
                key={st}
                onClick={() => setFiltroStatus(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  filtroStatus === st
                    ? 'bg-slate-800 border-emerald-500/60 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {st === 'todos' ? 'Todos' : STATUS_CONFIG[st].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={buscaTexto}
              onChange={(e) => setBuscaTexto(e.target.value)}
              placeholder="Filtrar na lista..."
              className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
            />
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={apenasScoreAlto}
                onChange={(e) => setApenasScoreAlto(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-0"
              />
              Score &ge; 80
            </label>
            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setModoVisualizacao('lista')}
                className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1 transition cursor-pointer ${
                  modoVisualizacao === 'lista'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" /> Lista
              </button>
              <button
                type="button"
                onClick={() => setModoVisualizacao('kanban')}
                className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1 transition cursor-pointer ${
                  modoVisualizacao === 'kanban'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Kanban className="w-3.5 h-3.5" /> Funil
              </button>
            </div>
          </div>
        </div>

        {/* Visualização Kanban */}
        {modoVisualizacao === 'kanban' ? (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {(['novo', 'abordado', 'respondeu', 'proposta', 'fechado'] as LeadStatus[]).map(
              (coluna) => {
                const itens = leads.filter((l) => l.status === coluna);
                const somaColuna = itens.reduce((acc, i) => acc + i.valorEstimado, 0);
                return (
                  <div
                    key={coluna}
                    className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${STATUS_CONFIG[coluna].dot}`}
                        />
                        <span className="text-xs font-semibold text-white">
                          {STATUS_CONFIG[coluna].label}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 bg-slate-950 px-2 py-0.5 rounded">
                        {itens.length}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Total: R$ {somaColuna.toLocaleString('pt-BR')}
                    </div>
                    <div className="space-y-2 flex-1">
                      {itens.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => {
                            selecionarLead(item, 'abordagem');
                            setModoVisualizacao('lista');
                          }}
                          className="bg-slate-950 border border-slate-800 hover:border-emerald-500/50 p-3 rounded-xl space-y-1.5 cursor-pointer transition"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-white leading-snug">
                              {item.nome}
                            </p>
                            <span className="text-[10px] font-bold text-emerald-400 shrink-0">
                              {item.score}pts
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400">{item.cidade}</p>
                          <div className="flex items-center justify-between pt-1 text-[11px]">
                            <span className="text-amber-400 font-medium">
                              R$ {item.valorEstimado.toLocaleString('pt-BR')}
                            </span>
                            <span className="text-slate-500">Abrir &rarr;</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        ) : (
          /* Visualização Principal: Lista + Painel de Execução */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Coluna Esquerda: Lista de Leads */}
            <div className="lg:col-span-7 space-y-3">
              {loadingLeads ? (
                <div className="text-center py-12 bg-slate-900/40 border border-slate-800 rounded-2xl text-slate-400 text-sm">
                  Carregando leads...
                </div>
              ) : (
                leadsFiltrados.map((lead) => {
                  const isSelected = selectedLead?.id === lead.id;
                  return (
                    <div
                      key={lead.id}
                      onClick={() => selecionarLead(lead, abaPainel)}
                      className={`p-4 rounded-2xl border transition cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 border-emerald-500/70 shadow-lg shadow-emerald-950/20'
                          : 'bg-slate-900/50 border-slate-800/90 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-white text-base">
                              {lead.nome}
                            </h3>
                            <span
                              className={`text-[11px] px-2.5 py-0.5 rounded-full border ${
                                STATUS_CONFIG[lead.status].badge
                              }`}
                            >
                              {STATUS_CONFIG[lead.status].label}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                            <span>{lead.nicho}</span>
                            <span>&bull;</span>
                            <span>{lead.cidade}</span>
                            <span>&bull;</span>
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <Star className="w-3 h-3 fill-amber-400" />
                              {lead.notaGoogle} ({lead.totalAvaliacoes})
                            </span>
                            <span>&bull;</span>
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Clock className="w-3 h-3" />
                              {lead.criadoEm}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-lg text-xs font-bold ${
                              lead.score >= 80
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                            }`}
                          >
                            Score {lead.score}
                          </span>
                          <span className="block text-xs font-medium text-slate-300 mt-1">
                            R$ {lead.valorEstimado.toLocaleString('pt-BR')}
                          </span>
                        </div>
                      </div>

                      {/* Falhas detectadas */}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {lead.problemas.map((prob, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 text-[11px] bg-red-500/10 text-red-300 border border-red-500/20 px-2 py-0.5 rounded-md"
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {prob}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
              {!loadingLeads && leadsFiltrados.length === 0 && (
                <div className="text-center py-12 bg-slate-900/40 border border-slate-800 rounded-2xl text-slate-400 text-sm">
                  Nenhum lead encontrado. Use &ldquo;Buscar &amp; Auditar&rdquo; acima ou
                  cadastre manualmente em &ldquo;+ Novo Lead&rdquo;.
                </div>
              )}
            </div>

            {/* Coluna Direita: Painel Detalhado e Disparo */}
            <div className="lg:col-span-5">
              {selectedLead ? (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sticky top-24 space-y-5">
                  {/* Cabeçalho do Card */}
                  <div className="border-b border-slate-800 pb-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] uppercase tracking-wider text-emerald-400 font-bold">
                        Painel de Execução
                      </span>
                      <div className="flex items-center gap-2">
                        <select
                          value={selectedLead.status}
                          onChange={(e) =>
                            atualizarLead(selectedLead.id, {
                              status: e.target.value as LeadStatus,
                            })
                          }
                          className="bg-slate-950 border border-slate-700 rounded-lg text-xs px-2.5 py-1.5 text-white focus:outline-none"
                        >
                          {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
                            <option key={key} value={key}>
                              {cfg.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => excluirLead(selectedLead.id)}
                          title="Remover lead"
                          className="p-1.5 text-slate-500 hover:text-red-400 rounded-lg hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <h2 className="text-lg font-bold text-white leading-tight">
                      {selectedLead.nome}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                      <span className="flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        {selectedLead.telefone
                          ? `+${selectedLead.telefone}`
                          : 'Sem telefone'}
                      </span>
                      {selectedLead.website ? (
                        <a
                          href={selectedLead.website}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-blue-400 hover:underline truncate max-w-[220px]"
                        >
                          <Globe className="w-3.5 h-3.5 shrink-0" />
                          {selectedLead.website}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="flex items-center gap-1 text-red-400">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Sem website
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Checklist + Ticket Estimado */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-400 uppercase">
                        Auditoria Técnica
                      </span>
                      <div className="flex items-center gap-1.5 text-xs">
                        <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-slate-400">Ticket:</span>
                        <input
                          type="number"
                          value={selectedLead.valorEstimado}
                          onChange={(e) =>
                            atualizarLead(selectedLead.id, {
                              valorEstimado: Number(e.target.value) || 0,
                            })
                          }
                          className="w-24 bg-slate-950 border border-slate-800 rounded px-2 py-0.5 text-right text-white focus:outline-none focus:border-emerald-500/60"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between">
                        <span className="text-slate-400">Site Próprio</span>
                        <span
                          className={
                            selectedLead.website
                              ? 'text-emerald-400 font-semibold'
                              : 'text-red-400 font-semibold'
                          }
                        >
                          {selectedLead.website ? 'Ativo' : 'Ausente'}
                        </span>
                      </div>
                      <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between">
                        <span className="text-slate-400">SSL / HTTPS</span>
                        <span
                          className={
                            selectedLead.temHttps
                              ? 'text-emerald-400 font-semibold'
                              : 'text-red-400 font-semibold'
                          }
                        >
                          {selectedLead.temHttps ? 'Seguro' : 'Sem SSL'}
                        </span>
                      </div>
                      <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between">
                        <span className="text-slate-400">Mobile</span>
                        <span
                          className={
                            selectedLead.mobileOk
                              ? 'text-emerald-400 font-semibold'
                              : 'text-red-400 font-semibold'
                          }
                        >
                          {selectedLead.mobileOk ? 'OK' : 'Falha'}
                        </span>
                      </div>
                      <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between">
                        <span className="text-slate-400">WhatsApp Site</span>
                        <span
                          className={
                            selectedLead.temWhatsappDireto
                              ? 'text-emerald-400 font-semibold'
                              : 'text-red-400 font-semibold'
                          }
                        >
                          {selectedLead.temWhatsappDireto ? 'Sim' : 'Não'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Abas: Script de Abordagem vs Proposta Rápida */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                        <button
                          type="button"
                          onClick={() => trocarAbaPainel('abordagem')}
                          className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                            abaPainel === 'abordagem'
                              ? 'bg-slate-800 text-emerald-400'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          1ª Abordagem
                        </button>
                        <button
                          type="button"
                          onClick={() => trocarAbaPainel('proposta')}
                          className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                            abaPainel === 'proposta'
                              ? 'bg-slate-800 text-cyan-400'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Proposta Rápida
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={copiarTexto}
                        className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copied ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                    <textarea
                      rows={6}
                      value={textoEditor}
                      onChange={(e) => setTextoEditor(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 leading-relaxed focus:outline-none focus:border-emerald-500/60"
                    />
                  </div>

                  {/* Anotações Internas */}
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 uppercase block mb-1">
                      Anotações Comerciais
                    </label>
                    <input
                      type="text"
                      value={selectedLead.notas}
                      onChange={(e) =>
                        atualizarLead(selectedLead.id, { notas: e.target.value })
                      }
                      placeholder="Ex: Falar com gerente às 14h..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
                    />
                  </div>

                  {/* CTA WhatsApp */}
                  <button
                    type="button"
                    onClick={() => abrirWhatsapp(selectedLead)}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {abaPainel === 'abordagem'
                      ? 'Enviar Abordagem no WhatsApp'
                      : 'Enviar Proposta no WhatsApp'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-400 text-sm">
                  Selecione um lead à esquerda para visualizar o diagnóstico e iniciar o
                  contato.
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Modal: Adicionar Lead Manualmente */}
      {modalAberto && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                Cadastrar &amp; Auditar Empresa
              </h3>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdicionarManual} className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Nome da Empresa *</label>
                <input
                  required
                  type="text"
                  value={novoNome}
                  onChange={(e) => setNovoNome(e.target.value)}
                  placeholder="Ex: Clínica Odonto Vida"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Nicho *</label>
                  <input
                    required
                    type="text"
                    value={novoNicho}
                    onChange={(e) => setNovoNicho(e.target.value)}
                    placeholder="Ex: Dentista"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Cidade</label>
                  <input
                    type="text"
                    value={novaCidade}
                    onChange={(e) => setNovaCidade(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500/60"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">WhatsApp (com DDD)</label>
                  <input
                    type="text"
                    value={novoTelefone}
                    onChange={(e) => setNovoTelefone(e.target.value)}
                    placeholder="37999998888"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Ticket Estimado (R$)</label>
                  <input
                    type="number"
                    value={novoValor}
                    onChange={(e) => setNovoValor(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500/60"
                  />
                </div>
              </div>
              <div>
                <label className="text-slate-400 block mb-1">
                  Website Atual (deixe vazio se não tiver)
                </label>
                <input
                  type="text"
                  value={novoSite}
                  onChange={(e) => setNovoSite(e.target.value)}
                  placeholder="http://siteexemplo.com.br"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/60"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  Salvar &amp; Auditar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
