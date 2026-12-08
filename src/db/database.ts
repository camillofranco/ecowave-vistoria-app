import type { PhotoEvidence } from "../utils/evidence";
import Dexie, { type Table } from 'dexie';

export interface ImagemVistoria {
  id?: number;
  vistoriaId: number;
  bloco: string;
  tipo: string;
  dataUrl: string;
  timestamp: string;
}

export interface TesteLeitura {
  leitura_antes: string;
  leitura_depois: string;
  diferenca: number;
  litros_recipiente: string;
  imagens: {
    antes?: string;
    depois?: string;
    recipiente?: string;
  };
}

// Modelos especializados para Alto Consumo
export interface CaixaAcopladaItem {
  id: string;
  local: string; // Ex: 'W.C. Social', 'Suíte 1', 'Lavabo'
  status: 'nao_verificado' | 'ok' | 'vazamento_ladrao' | 'vazamento_borracha' | 'vazamento_ambos' | 'nao_aplicavel';
  observacao?: string;
  imagem?: string;
  video?: string;
}

export interface AfericaoMedidorItem {
  tipo: 'AF' | 'AQ';
  leitura_antes: string;
  leitura_depois: string;
  diferenca_m3: number;
  volume_balde_litros: number; // Padrão: 10
  litros_medidos_hidrometro: number;
  desvio_percentual: number;
  status: 'pendente' | 'conforme' | 'divergente' | 'invalido';
  imagem_antes?: string;
  imagem_balde?: string;
  imagem_depois?: string;
}

export type CategoriaPonto = 'torneira' | 'ducha_gas' | 'chuveiro_eletrico' | 'ducha_higienica';

export interface PontoConsumoItem {
  id: string;
  tipo: 'AF' | 'AQ';
  categoria: CategoriaPonto; // 'torneira' | 'ducha_gas' | 'chuveiro_eletrico' | 'ducha_higienica'
  local: string;
  litros_10s: string; // Coleta em 10 segundos
  vazao_l_min: number; // litros_10s * 6
  classificacao?: 'economico' | 'normal' | 'alto_consumo';
  nao_se_aplica?: boolean;
  imagem?: string;
  observacao?: string;
}

export interface PontoConsumo {
  nome_ponto: string;
  tempo_segundos: string;
  litros_medidos: string;
  resultado_calculado: number;
  imagem_recipiente?: string;
  marca_ducha_ou_torneira?: string;
}

export interface VerificacaoInterna {
  item: string;
  status: 'ok' | 'vazamento';
  imagem?: string;
  video?: string;
}

export interface DadosGerais {
  estado_medidor_agua?: string; // Medidor AF
  imagem_medidor_agua?: string;
  serial_medidor_agua?: string;
  imagem_serial_agua?: string;
  serial_transmissor_agua?: string;
  imagem_transmissor_agua?: string;

  estado_medidor_aq?: string; // Medidor AQ
  imagem_medidor_aq?: string;
  serial_medidor_aq?: string;
  imagem_serial_aq?: string;
  serial_transmissor_aq?: string;
  imagem_transmissor_aq?: string;

  estado_medidor_gas?: string;
  imagem_medidor_gas?: string;
  serial_medidor_gas?: string;
  imagem_serial_gas?: string;
  serial_transmissor_gas?: string;
  imagem_transmissor_gas?: string;

  relogio_parado_verificado: boolean;
  video_relogio_parado?: string;
  verificacoes_internas: VerificacaoInterna[];
  sistema_aquecimento: boolean;
  tipo_aquecimento?: 'aquecedor' | 'boiler' | 'caldeira';
  imagem_aquecimento?: string;
  ultima_manutencao_aquecedor?: string;
  imagem_manutencao?: string;
  temperatura_agua_quente?: string;
  temperatura_agua_fria?: string;
  pressao_agua?: string;
}

export interface ReconfiguracaoEquipamento {
  // Evidências Antes da Reconfiguração
  imagem_medidor_antes?: string;
  imagem_transmissor_antes?: string;
  imagem_sistema_antes?: string;

  // Evidências Após a Reconfiguração
  imagem_medidor_depois?: string;
  imagem_transmissor_depois?: string;
  imagem_sistema_depois?: string;

  observacao?: string;
}

export type AuditResult = 'nao_verificado' | 'conforme' | 'nao_conforme' | 'nao_aplicavel';

export interface AuditItem {
  id: string;
  criterio: string;
  resultado: AuditResult;
  evidencia?: string;
  observacao?: string;
  criticidade?: 'baixa' | 'media' | 'alta';
  acao_corretiva?: string;
  responsavel_acao?: string;
  prazo_acao?: string;
}

export interface Auditoria {
  objetivo: string;
  escopo: string;
  metodo: string;
  periodo_analisado: string;
  documentos_analisados: string;
  limitacoes: string;
  itens: AuditItem[];
  conclusao: string;
  engenheira_nome?: string;
  engenheira_crea?: string;
  art_numero?: string;
  assinatura_engenheira?: string;
  revisado_em?: string;
}

export interface TrocaEquipamentoItem {
  utilidade: 'AF' | 'AQ' | 'Gás';
  medidor_antes?: string;
  medidor_depois?: string;
  transmissor_antes?: string;
  transmissor_depois?: string;
  leitura_antes?: string;
  leitura_depois?: string;
  foto_antes?: string;
  foto_depois?: string;
  observacao?: string;
}

export interface Vistoria {
  evidencias?: PhotoEvidence[];
  evidencia_em_edicao?: PhotoEvidence;
  id?: number;
  inspection_uid?: string;
  portal_unit_id?: string;
  portal_inspection_id?: string;
  portal_status?: 'submitted' | 'returned' | 'approved' | 'published';
  portal_synced_at?: string;
  data: string;
  hora: string;
  condominio: string;
  bloco: string;
  unidade: string;
  tecnico: string;
  responsavel_unidade: string;
  tipo_vistoria: string;
  subtipo_vistoria?: string;
  
  // Módulos especializados de Alto Consumo
  caixas_acopladas?: CaixaAcopladaItem[];
  afericoes_medidores?: AfericaoMedidorItem[];
  pontos_consumo_itens?: PontoConsumoItem[];

  // Módulo especializado de Reconfiguração
  reconfiguracao?: ReconfiguracaoEquipamento;
  trocas?: TrocaEquipamentoItem[];
  auditoria?: Auditoria;

  testes: TesteLeitura[];
  ponto_consumo?: PontoConsumo;
  dados_gerais: DadosGerais;
  constatacao_tecnica?: string;
  parecer_tecnico: string;
  assinatura_cliente?: string;
  assinatura_tecnico?: string;
  assinatura?: string;
  createdAt: number;
}

export interface DraftSnapshot {
  key: "active";
  vistoria: Partial<Vistoria>;
  step: number;
  started: boolean;
  paused: boolean;
  updatedAt: number;
}

export class EcowaveDatabase extends Dexie {
  vistorias!: Table<Vistoria>;
  rascunhos!: Table<DraftSnapshot, string>;

  constructor(name: string) {
    super(name);
    this.version(4).stores({
      vistorias: '++id, data, condominio, tecnico, unidade, createdAt'
    });
    this.version(5).stores({
      vistorias: '++id, data, condominio, tecnico, unidade, createdAt',
      rascunhos: 'key, updatedAt'
    });
  }
}

// Keep the account fixed on each handle, including writes already queued during sign-out.
let recent: { owner: string; database: EcowaveDatabase } | undefined;

export function databaseForAccount(ownerId: string): EcowaveDatabase {
  const owner = ownerId.toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(owner)) {
    throw new Error('A identidade da conta de campo é inválida.');
  }
  if (recent?.owner !== owner) {
    recent = { owner, database: new EcowaveDatabase('EcowaveVistorias-conta-' + owner) };
  }
  return recent.database;
}
