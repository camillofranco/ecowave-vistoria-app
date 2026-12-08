import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import Header from './components/Header';
import CameraInput from './components/CameraInput';
import ReplacementForm from './components/ReplacementForm';
import SignatureInput from './components/SignatureInput';
import InspectionNotes from './components/InspectionNotes';
import StopwatchTimer from './components/StopwatchTimer';
import { databaseForAccount, type DraftSnapshot } from './db/database';
import type { InspectionWorkspaceProps } from './db/accountArchive';
import LegacyArchive from './components/LegacyArchive';
import { DraftWriter } from './db/drafts';
import type { 
  Vistoria, 
  TesteLeitura, 
  CaixaAcopladaItem, 
  AfericaoMedidorItem, 
  PontoConsumoItem,
  CategoriaPonto 
} from './db/database';
import { 
  Plus, 
  Trash2,
  ChevronRight, 
  ChevronLeft, 
  Save,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Droplets,
  Gauge,
  Video,
  Eye,
  Share2
} from 'lucide-react';
import { motion } from 'framer-motion';
import { generatePDF, reportFilename } from './utils/pdfGenerator';
import { EvidenceList, PhotoEvidenceForm } from './components/PhotoEvidenceForm';
import { acceptTransmitter, changePoint, matchingBefore, pointsFor, serviceName } from './utils/evidence';
import type { EvidenceService, PhotoEvidence } from './utils/evidence';
import { generateAuditPDF } from './utils/auditPdf';
import AuditForm, { initialAudit, auditReadyForReview } from './components/AuditForm';
import { PortalAccount, PortalSend } from './components/PortalIntegration';
import type { User } from '@supabase/supabase-js';
import { portalClient, selectPortalWorkspace, releasePortalWorkspace } from './services/portal';
import { format } from 'date-fns';
import { Capacitor } from '@capacitor/core';
import logoImg from './assets/logo.png';

export const TIPOS_VISTORIA = [
  'Alto Consumo',
  'Reconfiguração de Equipamento',
  'Geral',
  'Troca de Equipamento',
  'Vazamento',
  'Auditoria Ambiental'
] as const;

export const SISTEMAS_UTILIDADE = [
  'AF',
  'AQ',
  'Gás',
  'AF e AQ',
  'AF e Gás',
  'AQ e Gás',
  'AF, AQ e Gás'
] as const;

export const TIPOS_TROCA = [
  'Troca de Medidor',
  'Troca de Transmissor',
  'Troca Completa'
] as const;

export const isTipoAF = (v: Partial<Vistoria>) => {
  const subtipo = v.subtipo_vistoria;
  if (!subtipo) {
    return v.tipo_vistoria === 'agua' || v.tipo_vistoria === 'agua_gas' || v.tipo_vistoria === 'ponto_consumo' || !v.tipo_vistoria;
  }
  return subtipo.includes('AF') || subtipo.includes('Água');
};

export const isTipoAQ = (v: Partial<Vistoria>) => {
  const subtipo = v.subtipo_vistoria;
  return subtipo ? subtipo.includes('AQ') : false;
};

export const isTipoGas = (v: Partial<Vistoria>) => {
  const subtipo = v.subtipo_vistoria;
  if (!subtipo) {
    return v.tipo_vistoria === 'gas' || v.tipo_vistoria === 'agua_gas';
  }
  return subtipo.includes('Gás') || subtipo.includes('gas');
};

export const isTipoAgua = (v: Partial<Vistoria>) => {
  return isTipoAF(v) || isTipoAQ(v);
};

export const getQualificacaoVazao = (categoria: CategoriaPonto, vazao: number) => {
  if (vazao <= 0) return { label: 'Aguardando Medição', color: 'var(--text-muted)' };
  
  if (categoria === 'ducha_gas') {
    if (vazao <= 8.0) return { label: '🟢 Econômica (0 a 8 L/min)', color: 'var(--success)' };
    if (vazao <= 13.0) return { label: '🔵 Normal (9 a 13 L/min)', color: 'var(--primary)' };
    return { label: '🔴 Alto Consumo (> 13 L/min)', color: 'var(--error)' };
  } else {
    // Torneira, Chuveiro Elétrico e Ducha Higiênica
    if (vazao <= 5.0) return { label: '🟢 Econômico (0 a 5 L/min)', color: 'var(--success)' };
    if (vazao <= 7.0) return { label: '🔵 Normal (5 a 7 L/min)', color: 'var(--primary)' };
    return { label: '🔴 Alto Consumo (> 7 L/min)', color: 'var(--error)' };
  }
};

const DEFAULT_CAIXAS_ACOPLADAS: CaixaAcopladaItem[] = [
  { id: '1', local: 'Banheiro Social', status: 'nao_verificado' },
  { id: '2', local: 'Banheiro Suíte 1', status: 'nao_verificado' },
  { id: '3', local: 'Lavabo', status: 'nao_aplicavel' }
];

const DEFAULT_AFERICAO_AF: AfericaoMedidorItem = {
  tipo: 'AF',
  leitura_antes: '',
  leitura_depois: '',
  diferenca_m3: 0,
  volume_balde_litros: 10,
  litros_medidos_hidrometro: 0,
  desvio_percentual: 0,
  status: 'pendente'
};

const DEFAULT_AFERICAO_AQ: AfericaoMedidorItem = {
  tipo: 'AQ',
  leitura_antes: '',
  leitura_depois: '',
  diferenca_m3: 0,
  volume_balde_litros: 10,
  litros_medidos_hidrometro: 0,
  desvio_percentual: 0,
  status: 'pendente'
};

const DEFAULT_PONTOS_CONSUMO: PontoConsumoItem[] = [
  { id: '1', tipo: 'AF', categoria: 'torneira', local: 'Torneira do Tanque (Área de Serviço)', litros_10s: '', vazao_l_min: 0 },
  { id: '2', tipo: 'AF', categoria: 'torneira', local: 'Torneira da Cozinha', litros_10s: '', vazao_l_min: 0 },
  { id: '3', tipo: 'AF', categoria: 'ducha_gas', local: 'Ducha ou Chuveiro do Banheiro Social', litros_10s: '', vazao_l_min: 0 },
  { id: '4', tipo: 'AF', categoria: 'torneira', local: 'Torneira do Banheiro Social', litros_10s: '', vazao_l_min: 0 },
  { id: '5', tipo: 'AF', categoria: 'ducha_gas', local: 'Ducha ou Chuveiro da Suíte', litros_10s: '', vazao_l_min: 0 },
  { id: '6', tipo: 'AF', categoria: 'torneira', local: 'Torneira da Suíte', litros_10s: '', vazao_l_min: 0 },
  { id: '7', tipo: 'AF', categoria: 'torneira', local: 'Torneira do Lavabo', litros_10s: '', vazao_l_min: 0, nao_se_aplica: true }
];

const INITIAL_VISTORIA: Partial<Vistoria> = {
  data: format(new Date(), 'yyyy-MM-dd'),
  hora: format(new Date(), 'HH:mm'),
  tipo_vistoria: 'Alto Consumo',
  subtipo_vistoria: 'AF',
  caixas_acopladas: DEFAULT_CAIXAS_ACOPLADAS,
  afericoes_medidores: [DEFAULT_AFERICAO_AF],
  pontos_consumo_itens: DEFAULT_PONTOS_CONSUMO,
  testes: [
    { leitura_antes: '', leitura_depois: '', diferenca: 0, litros_recipiente: '10,0', imagens: {} },
    { leitura_antes: '', leitura_depois: '', diferenca: 0, litros_recipiente: '10,0', imagens: {} }
  ],
  dados_gerais: { 
    sistema_aquecimento: false, 
    relogio_parado_verificado: false, 
    verificacoes_internas: [] 
  },
  parecer_tecnico: ''
};

const newVistoria = (): Partial<Vistoria> => ({
  ...INITIAL_VISTORIA,
  inspection_uid: crypto.randomUUID(),
  condominio: '', bloco: '', unidade: '', tecnico: '', responsavel_unidade: '',
  data: format(new Date(), 'yyyy-MM-dd'),
  hora: format(new Date(), 'HH:mm'),
  caixas_acopladas: DEFAULT_CAIXAS_ACOPLADAS.map(item => ({ ...item })),
  afericoes_medidores: [{ ...DEFAULT_AFERICAO_AF }],
  pontos_consumo_itens: DEFAULT_PONTOS_CONSUMO.map(item => ({ ...item })),
  testes: INITIAL_VISTORIA.testes?.map(item => ({ ...item, imagens: {} })),
  dados_gerais: { sistema_aquecimento: false, relogio_parado_verificado: false, verificacoes_internas: [] }
});

export default function App(props: InspectionWorkspaceProps) {
  return <>
    {props.account && <div className="field-account"><span>{props.account.usuario}</span>
      <button type="button" className="secondary" onClick={props.onSignOut}>Sair da vistoria</button></div>}
    <InspectionWorkspace key={props.ownerId} {...props} />
  </>;
}

function InspectionWorkspace({ ownerId, verifyLegacyAdmin, accessValid, account }: InspectionWorkspaceProps) {
  const [db] = useState(() => databaseForAccount(ownerId));
  const mounted = useRef(false);
  const workspaceOpen = () => mounted.current && (accessValid?.() ?? true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useLayoutEffect(() => {
    if (!account?.isAdmin) return;
    selectPortalWorkspace(ownerId);
    return () => releasePortalWorkspace(ownerId);
  }, [ownerId, account?.isAdmin]);
  const [step, setStep] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [started, setStarted] = useState(false);
  const [vistoria, setVistoria] = useState<Partial<Vistoria>>(newVistoria);
  const [vistoriasSalvas, setVistoriasSalvas] = useState<Vistoria[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [portalUser, setPortalUser] = useState<User | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftStatus, setDraftStatus] = useState('Recuperando rascunho…');
  const [draftError, setDraftError] = useState('');
  const [recoveryAttempt, setRecoveryAttempt] = useState(0);
  const draftWriter = useRef(new DraftWriter(db));
  const suspended = useRef(false);
  const pristine = useRef(vistoria);
  const statusRevision = useRef(0);
  const latest = useRef({ vistoria, step, started });
  latest.current = { vistoria, step, started };

  useEffect(() => {
    let live = true;
    setDraftError('');
    void db.rascunhos.get('active').then(draft => {
      if (!live) return;
      if (draft) {
        if (!draft.vistoria || !Number.isInteger(draft.step) || draft.step < 0 || draft.step > 7) throw new Error('Rascunho inválido; os dados foram preservados.');
        setVistoria(draft.vistoria);
        setStep(draft.step);
        setStarted(draft.started);
        setPaused(true);
        setDraftStatus('Rascunho recuperado do aparelho.');
      } else setDraftStatus('Pronto para uma nova vistoria.');
      setDraftReady(true);
    }).catch(() => { if (live) setDraftError('Não foi possível recuperar o rascunho. Não limpe os dados; tente novamente.'); });
    return () => { live = false; };
  }, [recoveryAttempt]);

  const snapshot = (isPaused = false): DraftSnapshot => ({ key: 'active', ...latest.current, paused: isPaused, updatedAt: Date.now() });
  const persistDraft = async (isPaused = false) => {
    const revision = ++statusRevision.current;
    setDraftStatus('Salvando no aparelho…');
    setDraftError('');
    try {
      const saved = await draftWriter.current.write(snapshot(isPaused));
      if (saved && revision === statusRevision.current) setDraftStatus('Rascunho salvo no aparelho.');
      return saved;
    } catch (error) {
      if (revision === statusRevision.current) {
        setDraftStatus('Alterações ainda não salvas.');
        setDraftError('Falha ao salvar rascunho. Mantenha o aplicativo aberto e tente novamente. Verifique espaço no aparelho.');
      }
      throw error;
    }
  };
  const hasWork = vistoria !== pristine.current || started || Boolean(vistoria.id);
  useEffect(() => {
    if (!draftReady || paused || showHistory || suspended.current || isSaving || !hasWork) return;
    void persistDraft().catch(() => undefined);
  }, [vistoria, step, started, draftReady, paused, showHistory, isSaving, hasWork]);

  const pauseDraft = async (history = false) => {
    if (savingRef.current || !draftReady) return;
    savingRef.current = true;
    suspended.current = true;
    setDraftBusy(true);
    try {
      if (hasWork && !await persistDraft(true)) throw new Error('Gravação interrompida.');
      if (hasWork) setPaused(true);
      if (history) setShowHistory(true);
    } catch { /* visible draft error, form retained */ }
    finally { savingRef.current = false; suspended.current = false; setDraftBusy(false); }
  };


  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  useEffect(() => {
    void loadHistory().catch(() => setFormError('Não foi possível ler o histórico local. Não limpe os dados do aplicativo.'));
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step, showHistory]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasWork) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasWork]);

  const startNew = async () => {
    if (savingRef.current || !draftReady) return;
    if (hasWork && !window.confirm('Iniciar uma nova vistoria? O rascunho atual será descartado. As vistorias finalizadas do histórico serão preservadas.')) return;
    savingRef.current = true; suspended.current = true; setDraftBusy(true); ++statusRevision.current;
    try {
      await draftWriter.current.discard();
      const fresh = newVistoria(); pristine.current = fresh;
      setVistoria(fresh); setStarted(false); setPaused(false); setFormError(''); setDraftError('');
      setDraftStatus('Pronto para uma nova vistoria.'); setNotice(''); setShowHistory(false); setStep(0);
      window.scrollTo(0, 0);
    } catch { setDraftError('Não foi possível descartar o rascunho. Seus dados foram preservados. Tente novamente.'); }
    finally { savingRef.current = false; suspended.current = false; setDraftBusy(false); }
  };

  const editSaved = async (record: Vistoria) => {
    if (savingRef.current) return;
    if (hasWork && !window.confirm('Editar esta vistoria descarta o rascunho aberto. Continuar?')) return;
    savingRef.current = true; suspended.current = true; setDraftBusy(true); ++statusRevision.current;
    try {
      await draftWriter.current.discard();
      setVistoria(structuredClone(record)); setStarted(true); setPaused(false); setFormError(''); setDraftError('');
      setNotice(''); setShowHistory(false); setStep(record.tipo_vistoria === 'Auditoria Ambiental' ? 6 : 0);
    } catch { setDraftError('Não foi possível abrir a edição. Rascunho preservado.'); }
    finally { savingRef.current = false; suspended.current = false; setDraftBusy(false); }
  };

  const validateLocation = () => {
    if (!vistoria.condominio?.trim() || !vistoria.unidade?.trim()) {
      setFormError('Informe condomínio e unidade antes de continuar. Para casa, o bloco pode ficar em branco.');
      return false;
    }
    return true;
  };

  useEffect(() => {
    if (!showHistory || !portalUser) return;
    const linked = vistoriasSalvas.filter(v => v.id && v.portal_inspection_id);
    if (linked.length === 0) return;
    let cancelled = false;
    void (async () => {
      const { data, error } = await portalClient().from('inspections')
        .select('id,status').in('id', linked.map(v => v.portal_inspection_id!));
      if (cancelled || error || !data) return;
      const byId = new Map(data.map(row => [row.id, row.status]));
      let changed = false;
      for (const v of linked) {
        const remote = byId.get(v.portal_inspection_id!);
        if (remote && remote !== v.portal_status) {
          await db.vistorias.put({ ...v, portal_status: remote as Vistoria['portal_status'] });
          changed = true;
        }
      }
      if (changed && !cancelled) await loadHistory();
    })();
    return () => { cancelled = true; };
  }, [showHistory, portalUser, vistoriasSalvas]);

  const loadHistory = async () => {
    const all = await db.vistorias.reverse().toArray();
    setVistoriasSalvas(all);
  };

  const handleUpdate = (field: keyof Vistoria | string, value: any) => {
    setVistoria(prev => {
      if (suspended.current || prev.inspection_uid !== vistoria.inspection_uid) return prev;
      const keys = field.split('.');
      if (keys.length > 1) {
        const root = keys[0] as keyof Vistoria;
        return {
          ...prev,
          [root]: { ...(prev[root] as any), [keys[1]]: value }
        };
      }
      return { ...prev, [field]: value };
    });
  };

  const persistEvidence = async (entries: PhotoEvidence[]) => {
    if (savingRef.current || suspended.current) throw new Error('Gravação em andamento.');
    savingRef.current = true;
    suspended.current = true;
    const revision = ++statusRevision.current;
    try {
      const previous = snapshot();
      const next = { ...previous.vistoria, evidencias: entries };
      delete next.evidencia_em_edicao;
      if (!await draftWriter.current.write({ ...previous, vistoria: next })) throw new Error('Gravação interrompida.');
      setVistoria(next);
      if (revision === statusRevision.current) {
        setDraftStatus('Registro fotográfico salvo no aparelho.');
        setDraftError('');
      }
    } finally {
      savingRef.current = false;
      suspended.current = false;
    }
  };

  // Funções para Vistoria de Alto Consumo:
  const updateCaixaAcoplada = (index: number, field: string, value: any) => {
    const list = [...(vistoria.caixas_acopladas || DEFAULT_CAIXAS_ACOPLADAS)];
    list[index] = { ...list[index], [field]: value };
    handleUpdate('caixas_acopladas', list);
  };

  const addCaixaAcoplada = () => {
    const list = [...(vistoria.caixas_acopladas || DEFAULT_CAIXAS_ACOPLADAS)];
    const count = list.length + 1;
    list.push({
      id: String(Date.now()),
      local: `Suíte ${count - 1 > 1 ? count - 1 : 2}`,
      status: 'nao_verificado'
    });
    handleUpdate('caixas_acopladas', list);
  };

  const removeCaixaAcoplada = (index: number) => {
    const list = [...(vistoria.caixas_acopladas || DEFAULT_CAIXAS_ACOPLADAS)];
    list.splice(index, 1);
    handleUpdate('caixas_acopladas', list);
  };

  const updateAfericao = (tipo: 'AF' | 'AQ', field: string, value: any) => {
    const list = [...(vistoria.afericoes_medidores || [DEFAULT_AFERICAO_AF])];
    let itemIdx = list.findIndex(a => a.tipo === tipo);
    if (itemIdx === -1) {
      list.push(tipo === 'AF' ? { ...DEFAULT_AFERICAO_AF } : { ...DEFAULT_AFERICAO_AQ });
      itemIdx = list.length - 1;
    }
    
    const item = { ...list[itemIdx], [field]: value };

    const antesStr = field === 'leitura_antes' ? value : item.leitura_antes;
    const depoisStr = field === 'leitura_depois' ? value : item.leitura_depois;
    const baldeVal = field === 'volume_balde_litros' ? parseFloat(value) : (item.volume_balde_litros || 10);

    const antes = parseFloat(String(antesStr || '').replace(',', '.'));
    const depois = parseFloat(String(depoisStr || '').replace(',', '.'));
    const balde = baldeVal;

    if (Number.isFinite(antes) && Number.isFinite(depois) && Number.isFinite(balde) && balde > 0 && depois >= antes) {
      const diffM3 = parseFloat((depois - antes).toFixed(4));
      const litrosMedidos = parseFloat((diffM3 * 1000).toFixed(2));
      const desvio = parseFloat((((litrosMedidos - balde) / balde) * 100).toFixed(1));
      
      item.diferenca_m3 = diffM3;
      item.litros_medidos_hidrometro = litrosMedidos;
      item.desvio_percentual = desvio;
      item.status = Math.abs(desvio) <= 5 ? 'conforme' : 'divergente';
    } else {
      item.diferenca_m3 = 0;
      item.litros_medidos_hidrometro = 0;
      item.desvio_percentual = 0;
      item.status = antesStr && depoisStr ? 'invalido' : 'pendente';
    }

    list[itemIdx] = item;
    handleUpdate('afericoes_medidores', list);
  };

  const updatePontoConsumo = (index: number, field: string, value: any) => {
    const list = [...(vistoria.pontos_consumo_itens || DEFAULT_PONTOS_CONSUMO)];
    const item = { ...list[index], [field]: value };

    if (field === 'litros_10s') {
      const l10 = parseFloat(String(value).replace(',', '.'));
      if (!isNaN(l10) && l10 >= 0) {
        item.vazao_l_min = parseFloat((l10 * 6).toFixed(2));
      } else {
        item.vazao_l_min = 0;
      }
    }

    list[index] = item;
    handleUpdate('pontos_consumo_itens', list);
  };

  const addPontoConsumo = () => {
    const list = [...(vistoria.pontos_consumo_itens || DEFAULT_PONTOS_CONSUMO)];
    list.push({
      id: String(Date.now()),
      tipo: 'AF',
      categoria: 'ducha_gas',
      local: `Novo Ponto #${list.length + 1}`,
      litros_10s: '',
      vazao_l_min: 0
    });
    handleUpdate('pontos_consumo_itens', list);
  };

  const removePontoConsumo = (index: number) => {
    const list = [...(vistoria.pontos_consumo_itens || DEFAULT_PONTOS_CONSUMO)];
    list.splice(index, 1);
    handleUpdate('pontos_consumo_itens', list);
  };

  const updateTeste = (index: number, field: keyof TesteLeitura | string, value: any) => {
    const novosTestes = [...(vistoria.testes || [])];
    const teste = { ...novosTestes[index] };

    if (field.startsWith('imagens.')) {
      const imgKey = field.split('.')[1];
      teste.imagens = { ...teste.imagens, [imgKey]: value };
    } else {
      (teste as any)[field] = value;
    }

    if (field === 'leitura_antes' || field === 'leitura_depois') {
      const antes = parseFloat(teste.leitura_antes.replace(',', '.'));
      const depois = parseFloat(teste.leitura_depois.replace(',', '.'));
      if (!isNaN(antes) && !isNaN(depois)) {
        teste.diferenca = parseFloat((depois - antes).toFixed(3));
      }
    }

    novosTestes[index] = teste;
    handleUpdate('testes', novosTestes);
  };

  const addTeste = () => {
    const ultimoTeste = vistoria.testes?.[vistoria.testes.length - 1];
    setVistoria({
      ...vistoria,
      testes: [
        ...(vistoria.testes || []),
        { 
          leitura_antes: ultimoTeste?.leitura_depois || '', 
          leitura_depois: '', 
          diferenca: 0, 
          litros_recipiente: '10,0', 
          imagens: {} 
        }
      ]
    });
  };

  const saveVistoria = async (allowDraft = false) => {
    if (savingRef.current) return;
    setFormError('');
    if (!validateLocation()) { setStep(0); return; }
    if (!allowDraft && vistoria.tipo_vistoria !== 'Auditoria Ambiental') {
      const entries = vistoria.evidencias || [];
      if (entries.length && entries.some(e => !services.includes(e.service))) {
        setFormError('A vistoria tem uma foto de outro serviço. Revise essa foto ou os serviços selecionados na identificação.');
        return;
      }
      if (entries.length) for (const service of services) {
        const transmitter = { AF: vistoria.dados_gerais?.serial_transmissor_agua, AQ: vistoria.dados_gerais?.serial_transmissor_aq, 'Gás': vistoria.dados_gerais?.serial_transmissor_gas }[service];
        if (!/^\d+$/.test(transmitter ?? '')) {
          setFormError('Informe o número do transmissor de ' + serviceName[service] + ' na identificação.');
          setStep(0);
          return;
        }
        if (!entries.some(e => e.service === service && e.stage === 'initial')) {
          setFormError('Inclua a foto da leitura inicial do medidor de ' + serviceName[service] + '.');
          return;
        }
      }
      const missing = entries.find(e => e.stage === 'after' && !matchingBefore(e, entries));
      if (missing) {
        setFormError('Inclua a foto anterior do mesmo teste e local para finalizar a vistoria.');
        window.scrollTo(0, 0);
        return;
      }
    }
    if (vistoria.tipo_vistoria === 'Auditoria Ambiental' && !allowDraft) {
      if (!vistoria.tecnico?.trim() || !auditReadyForReview(vistoria.auditoria)) {
        setFormError('Complete o técnico, o planejamento, todos os critérios e a conclusão da auditoria.');
        return;
      }
    } else if (!allowDraft && !vistoria.parecer_tecnico?.trim()) {
      setFormError('Preencha o parecer técnico antes de finalizar a vistoria.');
      window.scrollTo(0, 0);
      return;
    }
    savingRef.current = true;
    suspended.current = true;
    ++statusRevision.current;
    setIsSaving(true);
    try {
      const dataToSave = {
        ...vistoria,
        inspection_uid: vistoria.inspection_uid || crypto.randomUUID(),
        createdAt: vistoria.createdAt || Date.now()
      } as Vistoria;
      const saved = await draftWriter.current.finalize(dataToSave);
      setVistoriasSalvas(previous => [saved, ...previous.filter(item => item.id !== saved.id)]);
      setNotice(allowDraft ? 'Rascunho salvo no aparelho.' : 'Vistoria finalizada e salva no aparelho. Você pode visualizar o laudo ou iniciar uma nova.');
      const fresh = newVistoria(); pristine.current = fresh;
      setVistoria(fresh); setPaused(false); setDraftError(''); setDraftStatus('Pronto para uma nova vistoria.');
      setStarted(false);
      setStep(0);
      setShowHistory(true);
    } catch (err) {
      console.error('Erro detalhado ao salvar:', err);
      setFormError(`Não foi possível salvar. Seus dados continuam no formulário. ${err instanceof Error ? err.message : 'Verifique o armazenamento do aparelho e tente novamente.'}`);
    } finally {
      savingRef.current = false;
      suspended.current = false;
      setIsSaving(false);
    }
  };

  // Função para VISUALIZAR o Relatório em PDF com o leitor nativo do celular
  const handlePreviewPDF = async (v: Partial<Vistoria>, confirmLegacy?: () => Promise<boolean>) => {
    try {
      setIsLoadingPreview(true);

      const base64Data = v.tipo_vistoria === 'Auditoria Ambiental' ? await generateAuditPDF(v as Vistoria) : await generatePDF(v as Vistoria, logoImg);
      const pdfFileName = reportFilename(v);

      if (confirmLegacy && !await confirmLegacy()) return;
      if (!workspaceOpen()) return;
      if (Capacitor.isNativePlatform()) {
        const { Filesystem, Directory } = await import('@capacitor/filesystem');
        const { Share } = await import('@capacitor/share');
        try {
          const savedPdf = await Filesystem.writeFile({ path: 'laudos/' + ownerId + '/' + crypto.randomUUID() + '/' + pdfFileName, data: base64Data, directory: Directory.Cache, recursive: true });
          if (!workspaceOpen()) return;
          await Share.share({
            title: `Laudo Técnico Ecowave - ${v.condominio || ''}`,
            files: [savedPdf.uri],
            dialogTitle: 'Visualizar / Abrir Laudo (PDF)'
          });
          return;
        } catch (shareErr: any) {
          if (shareErr?.message?.includes('cancel') || shareErr?.message?.includes('closed') || shareErr?.message?.includes('dismiss')) {
            return;
          }
          console.warn('Share nativo falhou, aplicando fallback...', shareErr);
        }
      }

      // Fallback para Web / Navegador desktop
      const byteCharacters = atob(base64Data);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = pdfFileName;
      if (!workspaceOpen()) { URL.revokeObjectURL(blobUrl); return; }
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);

    } catch (err: any) {
      console.error('Erro ao abrir PDF:', err);
      alert(`Erro ao visualizar laudo: ${err?.message || 'Verifique as informações preenchidas.'}`);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleGenerateAndSharePDF = async (v: Vistoria) => {
    try {
      const base64Data = v.tipo_vistoria === 'Auditoria Ambiental' ? await generateAuditPDF(v) : await generatePDF(v, logoImg);
      const pdfFileName = reportFilename(v);

      if (!workspaceOpen()) return;
      if (Capacitor.isNativePlatform()) {
        const { Filesystem, Directory } = await import('@capacitor/filesystem');
        const { Share } = await import('@capacitor/share');
        try {
          const savedPdf = await Filesystem.writeFile({ path: 'laudos/' + ownerId + '/' + crypto.randomUUID() + '/' + pdfFileName, data: base64Data, directory: Directory.Cache, recursive: true });
          if (!workspaceOpen()) return;
          await Share.share({
            title: `Laudo Técnico Ecowave - ${v.condominio || ''}`,
            text: `Relatório Técnico de Vistoria: ${v.condominio || ''} - Bloco ${v.bloco || ''} Unidade ${v.unidade || ''}`,
            files: [savedPdf.uri],
            dialogTitle: 'Enviar Laudo Técnico (PDF)'
          });
          return;
        } catch (shareErr: any) {
          if (shareErr?.message?.includes('cancel') || shareErr?.message?.includes('closed') || shareErr?.message?.includes('dismiss')) {
            return;
          }
          console.warn('Share nativo falhou, aplicando download...', shareErr);
        }
      }

      const byteCharacters = atob(base64Data);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = pdfFileName;
      if (!workspaceOpen()) { URL.revokeObjectURL(blobUrl); return; }
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);

    } catch (err: any) {
      console.error('Erro ao compartilhar vistoria:', err);
      alert(`Erro ao processar PDF: ${err?.message || 'Verifique as informações preenchidas.'}`);
    }
  };

  const isAltoConsumo = vistoria.tipo_vistoria === 'Alto Consumo';
  const isReconfiguracao = vistoria.tipo_vistoria === 'Reconfiguração de Equipamento';

  if (!draftReady) return <div className="card"><h2>Recuperando vistoria…</h2><p>O formulário será liberado após conferir o rascunho salvo.</p>{draftError && <><p role="alert">{draftError}</p><button onClick={() => setRecoveryAttempt(n => n + 1)}>Tentar recuperar novamente</button></>}</div>;
  if (draftBusy || isSaving) return <div className="card" role="status">Salvando no aparelho… Aguarde; não feche o aplicativo.</div>;
  if (paused && !showHistory) return <div className="card"><Header/><h2>Vistoria pausada</h2><p>{vistoria.condominio || 'Identificação em preenchimento'} · {vistoria.unidade || 'Unidade em preenchimento'}</p><p role="status">{draftStatus}</p>{draftError && <p role="alert">{draftError}</p>}<button onClick={() => setPaused(false)}>Retomar Vistoria</button><button className="secondary" onClick={startNew}>Nova Vistoria</button><button className="secondary" onClick={() => setShowHistory(true)}>Ver Histórico</button><p>Aguarde “Rascunho salvo” antes de fechar. Encerrar o app antes da gravação pode perder as últimas alterações.</p></div>;

  const services: EvidenceService[] = [];
  if (isTipoAF(vistoria)) services.push('AF');
  if (isTipoAQ(vistoria)) services.push('AQ');
  if (isTipoGas(vistoria)) services.push('Gás');
  const evidence = vistoria.evidencias ?? [];
  const editing = vistoria.evidencia_em_edicao;
  if (editing && !showHistory) {
    return <PhotoEvidenceForm key={editing.id} entry={editing} entries={evidence} services={services}
      onChange={value => handleUpdate('evidencia_em_edicao', value)}
      onCancel={() => handleUpdate('evidencia_em_edicao', undefined)}
      onRemove={id => persistEvidence(evidence.filter(row => row.id !== id))}
      onSave={value => persistEvidence(evidence.some(row => row.id === value.id)
        ? evidence.map(row => row.id === value.id ? value : row) : [...evidence, value])}/>;
  }

  if (showHistory) {
    return (
      <div className="fade-in history-page">
        <Header hasUnsavedChanges={hasWork} />
        <div className="history-title" style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
          <button onClick={() => setShowHistory(false)} className="secondary" style={{ width: 'auto' }}>
            <ArrowLeft size={18} />
          </button>
          <h2 style={{ margin: 0 }}>Histórico de Vistorias</h2>
        </div>
        {notice && <p role="status" className="card">{notice}</p>}
        {draftError && <p role="alert">{draftError}</p>}
        <button onClick={startNew} style={{ marginBottom: '1rem' }}><Plus size={18} /> Nova Vistoria</button>
        {account?.isAdmin && <PortalAccount user={portalUser} onUser={setPortalUser} />}
        
        {verifyLegacyAdmin && <LegacyArchive verifyAdmin={verifyLegacyAdmin} preview={handlePreviewPDF} />}
        {vistoriasSalvas.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Nenhuma vistoria salva.</p>
        ) : (
          vistoriasSalvas.map(v => (
            <div key={v.id} className="card history-record" style={{ marginBottom: '1rem', borderLeft: '4px solid var(--primary)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--primary)', textTransform: 'uppercase', marginBottom: '4px' }}>
                    Condomínio
                  </div>
                  <h3 style={{ marginBottom: '0.75rem', fontSize: '1.25rem' }}>{v.condominio}</h3>
                  
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem' }}>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>BLOCO</div>
                      <div style={{ fontWeight: '600' }}>{v.bloco}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>UNIDADE</div>
                      <div style={{ fontWeight: '600' }}>{v.unidade}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>DATA</div>
                      <div style={{ fontWeight: '600' }}>{v.data}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>TIPO</div>
                      <div style={{ fontWeight: '600', color: 'var(--primary)' }}>
                        {v.tipo_vistoria}{v.subtipo_vistoria ? ` (${v.subtipo_vistoria})` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Ações do histórico */}
              <div className="history-actions" style={{
                display: 'grid', 
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.5rem', 
                marginTop: '1.25rem', 
                paddingTop: '1rem', 
                borderTop: '1px solid var(--border)' 
              }}>
                <button 
                  onClick={() => handlePreviewPDF(v)} 
                  className="secondary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', fontSize: '0.8rem', padding: '8px 4px' }}
                >
                  <Eye size={15} /> Visualizar
                </button>
                <button 
                  onClick={() => handleGenerateAndSharePDF(v)} 
                  style={{ backgroundColor: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', fontSize: '0.8rem', padding: '8px 4px' }}
                >
                  <Share2 size={15} /> Compartilhar PDF
                </button>
                <button 
                  onClick={() => editSaved(v)}
                  className="secondary outline"
                  disabled={Boolean(v.portal_status && v.portal_status !== 'returned')}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', fontSize: '0.8rem', padding: '8px 4px' }}
                >
                  <ChevronRight size={15} /> Editar
                </button>
              </div>

              {account?.isAdmin && <PortalSend database={db} accessValid={workspaceOpen} v={v} user={portalUser} onSynced={loadHistory} />}
            </div>
          ))
        )}
      </div>
    );
  }

  return (
    <div className="fade-in inspection-page">
      <Header hasUnsavedChanges={hasWork} />
      
      <div className="inspection-actions" style={{ marginBottom: '1rem' }}>
        <button className="secondary" onClick={startNew} disabled={isSaving}><Plus size={18} /> Nova Vistoria</button>
        <button className="secondary" onClick={() => pauseDraft()} disabled={!hasWork}>Pausar Vistoria</button>
        <p role="status">{draftStatus}</p>
        {draftError && <div role="alert">{draftError}<button onClick={() => { void persistDraft().catch(() => undefined); }}>Tentar salvar rascunho novamente</button></div>}
        {vistoria.id && <p role="status">Editando vistoria salva. A data e a hora originais serão preservadas. Para outro atendimento, toque em Nova Vistoria.</p>}
        {formError && <p role="alert" style={{ color: 'var(--error)' }}>{formError}</p>}
      </div>
      {started && step !== 0 && step !== 6 && services.length > 0 && <EvidenceList entries={evidence}
        onNew={() => {
          const service = services[0];
          const entry: PhotoEvidence = { id: crypto.randomUUID(), service, point: '', stage: 'initial', image: '', timestamp: '', timeOrigin: 'attachment' };
          handleUpdate('evidencia_em_edicao', changePoint(entry, service, pointsFor(service)[0]));
          window.scrollTo(0, 0);
        }}
        onEdit={row => { handleUpdate('evidencia_em_edicao', { ...row }); window.scrollTo(0, 0); }} />}
      {/* PASSO 0: DADOS INICIAIS */}
      {step === 0 && (
        <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          <div className="card">
            <h2>Dados Iniciais da Vistoria</h2>
            <div className="grid-2">
              <div className="form-group">
                <label>Data do atendimento</label>
                <input type="date" value={vistoria.data} disabled style={{ opacity: 0.7 }} />
              </div>
              <div className="form-group">
                <label>Hora de início</label>
                <input type="time" value={vistoria.hora} disabled style={{ opacity: 0.7 }} />
              </div>
            </div>
            <div className="form-group">
              <label>Condomínio</label>
              <input type="text" placeholder="Nome do Condomínio" value={vistoria.condominio} onChange={e => handleUpdate('condominio', e.target.value)} />
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>Bloco</label>
                <input type="text" placeholder="Ex: A (deixe vazio para casa)" value={vistoria.bloco} onChange={e => handleUpdate('bloco', e.target.value)} />
              </div>
              <div className="form-group">
                <label>Unidade</label>
                <input type="text" placeholder="Ex: 132" value={vistoria.unidade} onChange={e => handleUpdate('unidade', e.target.value)} />
              </div>
            </div>
            <div className="form-group">
              <label>Técnico Responsável</label>
              <input type="text" placeholder="Nome do Técnico" value={vistoria.tecnico} onChange={e => handleUpdate('tecnico', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Responsável / Morador da Unidade</label>
              <input type="text" placeholder="Nome do Morador que Acompanhou" value={vistoria.responsavel_unidade} onChange={e => handleUpdate('responsavel_unidade', e.target.value)} />
            </div>
            
            {vistoria.tipo_vistoria === 'Troca de Equipamento' ? (
              <>
                <div className="form-group">
                  <label>Tipo de Vistoria</label>
                  <select 
                    value={vistoria.tipo_vistoria} 
                    onChange={e => {
                      const novoTipo = e.target.value;
                      setVistoria(prev => ({
                        ...prev,
                        tipo_vistoria: novoTipo,
                        subtipo_vistoria: novoTipo === 'Troca de Equipamento' ? 'Troca de Medidor - AF' : 'AF',
                        auditoria: novoTipo === 'Auditoria Ambiental' ? prev.auditoria || initialAudit() : prev.auditoria
                      }));
                    }}
                  >
                    {TIPOS_VISTORIA.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div className="grid-2">
                  <div className="form-group">
                    <label>Equipamento a Trocar</label>
                    <select 
                      value={vistoria.subtipo_vistoria?.split(' - ')?.[0] || 'Troca de Medidor'} 
                      onChange={e => {
                        const equip = e.target.value;
                        const sistema = vistoria.subtipo_vistoria?.split(' - ')?.[1] || 'AF';
                        handleUpdate('subtipo_vistoria', `${equip} - ${sistema}`);
                      }}
                    >
                      {TIPOS_TROCA.map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Sistema / Fluido</label>
                    <select 
                      value={vistoria.subtipo_vistoria?.split(' - ')?.[1] || 'AF'} 
                      onChange={e => {
                        const equip = vistoria.subtipo_vistoria?.split(' - ')?.[0] || 'Troca de Medidor';
                        const sistema = e.target.value;
                        handleUpdate('subtipo_vistoria', `${equip} - ${sistema}`);
                      }}
                    >
                      {SISTEMAS_UTILIDADE.map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            ) : (
              <div className="grid-2">
                <div className="form-group">
                  <label>Tipo de Vistoria</label>
                  <select 
                    value={vistoria.tipo_vistoria || 'Alto Consumo'} 
                    onChange={e => {
                      const novoTipo = e.target.value;
                      setVistoria(prev => ({
                        ...prev,
                        tipo_vistoria: novoTipo,
                        subtipo_vistoria: 'AF',
                        auditoria: novoTipo === 'Auditoria Ambiental' ? prev.auditoria || initialAudit() : prev.auditoria
                      }));
                    }}
                  >
                    {TIPOS_VISTORIA.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Utilidades / Sistemas</label>
                  <select 
                    value={vistoria.subtipo_vistoria || 'AF'} 
                    onChange={e => handleUpdate('subtipo_vistoria', e.target.value)}
                  >
                    {SISTEMAS_UTILIDADE.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* A auditoria identifica os equipamentos na matriz de constatações. */}
            {vistoria.tipo_vistoria !== 'Auditoria Ambiental' && <>
            <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.25rem', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 'bold', color: 'var(--primary)', marginBottom: '0.75rem', textTransform: 'uppercase' }}>
                Identificação dos Equipamentos
              </div>

              {isTipoAF(vistoria) && (
                <div className="grid-2" style={{ marginBottom: '0.75rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Nº Série Medidor AF (Letras Maiúsculas)</label>
                    <input 
                      type="text" 
                      placeholder="Ex: A25S12345" 
                      autoCapitalize="characters" autoCorrect="off" value={(vistoria.dados_gerais?.serial_medidor_agua || '').toUpperCase()}
                      onChange={e => handleUpdate('dados_gerais.serial_medidor_agua', e.target.value.toUpperCase())}
                      style={{ textTransform: 'uppercase', marginBottom: 0 }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Nº Série Transmissor AF (Apenas Números)</label>
                    <input 
                      type="text" 
                      inputMode="numeric"
                      placeholder="Ex: 98765432" 
                      value={vistoria.dados_gerais?.serial_transmissor_agua || ''} 
                      onChange={e => { if (acceptTransmitter(vistoria.dados_gerais?.serial_transmissor_agua || '', e.target.value)) handleUpdate('dados_gerais.serial_transmissor_agua', e.target.value); }}
                      style={{ marginBottom: 0 }}
                    />
                  </div>
                </div>
              )}

              {isTipoAQ(vistoria) && (
                <div className="grid-2" style={{ marginBottom: '0.75rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Nº Série Medidor AQ (Letras Maiúsculas)</label>
                    <input 
                      type="text" 
                      placeholder="Ex: Q25S98765" 
                      autoCapitalize="characters" autoCorrect="off" value={(vistoria.dados_gerais?.serial_medidor_aq || '').toUpperCase()}
                      onChange={e => handleUpdate('dados_gerais.serial_medidor_aq', e.target.value.toUpperCase())}
                      style={{ textTransform: 'uppercase', marginBottom: 0 }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Nº Série Transmissor AQ (Apenas Números)</label>
                    <input 
                      type="text" 
                      inputMode="numeric"
                      placeholder="Ex: 88765432" 
                      value={vistoria.dados_gerais?.serial_transmissor_aq || ''} 
                      onChange={e => { if (acceptTransmitter(vistoria.dados_gerais?.serial_transmissor_aq || '', e.target.value)) handleUpdate('dados_gerais.serial_transmissor_aq', e.target.value); }}
                      style={{ marginBottom: 0 }}
                    />
                  </div>
                </div>
              )}

              {isTipoGas(vistoria) && (
                <div className="grid-2" style={{ marginBottom: '0.75rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Nº Série Medidor Gás (Letras Maiúsculas)</label>
                    <input 
                      type="text" 
                      placeholder="Ex: G25S77777" 
                      autoCapitalize="characters" autoCorrect="off" value={(vistoria.dados_gerais?.serial_medidor_gas || '').toUpperCase()}
                      onChange={e => handleUpdate('dados_gerais.serial_medidor_gas', e.target.value.toUpperCase())}
                      style={{ textTransform: 'uppercase', marginBottom: 0 }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Nº Série Transmissor Gás (Apenas Números)</label>
                    <input 
                      type="text" 
                      inputMode="numeric"
                      placeholder="Ex: 77765432" 
                      value={vistoria.dados_gerais?.serial_transmissor_gas || ''} 
                      onChange={e => { if (acceptTransmitter(vistoria.dados_gerais?.serial_transmissor_gas || '', e.target.value)) handleUpdate('dados_gerais.serial_transmissor_gas', e.target.value); }}
                      style={{ marginBottom: 0 }}
                    />
                  </div>
                </div>
              )}
            </div>
            </>}

            <button onClick={() => {
              setFormError('');
              if (!validateLocation()) return;
              if (!vistoria.id && !started) {
                handleUpdate('data', format(new Date(), 'yyyy-MM-dd'));
                handleUpdate('hora', format(new Date(), 'HH:mm'));
              }
              setStarted(true);
              setStep(vistoria.tipo_vistoria === 'Auditoria Ambiental' ? 6 : vistoria.tipo_vistoria === 'Troca de Equipamento' ? 7 : 1);
            }}>
              Iniciar Vistoria <ChevronRight size={18} />
            </button>
            <button onClick={() => pauseDraft(true)} className="secondary" style={{ marginTop: '0.75rem' }}>
              Ver Histórico
            </button>
          </div>
        </motion.div>
      )}

      {/* PASSO 1: RECONFIGURAÇÃO (ANTES) OU INSPEÇÃO DE CAIXAS ACOPLADAS (ALTO CONSUMO) OU TESTES LEITURA (GERAL) */}
      {step === 1 && (
        <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          {isReconfiguracao ? (
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '1.5rem' }}>📸</span>
                <h2 style={{ margin: 0 }}>1. Antes da Reconfiguração</h2>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
                Capture as 3 fotos obrigatórias das condições iniciais antes de executar a reconfiguração:
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                <CameraInput 
                  label="1. Foto do Medidor (Antes da Reconfiguração)"
                  onPhotoTaken={b => handleUpdate('reconfiguracao.imagem_medidor_antes', b)}
                  initialValue={vistoria.reconfiguracao?.imagem_medidor_antes}
                />

                <CameraInput 
                  label="2. Foto do Transmissor (Antes da Reconfiguração)"
                  onPhotoTaken={b => handleUpdate('reconfiguracao.imagem_transmissor_antes', b)}
                  initialValue={vistoria.reconfiguracao?.imagem_transmissor_antes}
                />

                <CameraInput 
                  label="3. Foto da Leitura do Sistema (Antes da Reconfiguração)"
                  onPhotoTaken={b => handleUpdate('reconfiguracao.imagem_sistema_antes', b)}
                  initialValue={vistoria.reconfiguracao?.imagem_sistema_antes}
                />
              </div>

              <div className="grid-2">
                <button onClick={() => setStep(0)} className="secondary"><ChevronLeft size={18} /> Voltar</button>
                <button onClick={() => setStep(2)}>Avançar para 'Após Reconfiguração' <ChevronRight size={18} /></button>
              </div>
            </div>
          ) : isAltoConsumo ? (
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '1.5rem' }}>🚽</span>
                <h2 style={{ margin: 0 }}>1. Inspeção de Caixas Acopladas</h2>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
                Retire a tampa da caixa acoplada e inspecione se há vazamento pelo tubo extravasor (ladrão) ou pela borracha de vedação inferior.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                {(vistoria.caixas_acopladas || DEFAULT_CAIXAS_ACOPLADAS).map((caixa, idx) => (
                  <div key={caixa.id || idx} style={{
                    backgroundColor: caixa.status === 'nao_aplicavel' ? 'rgba(100, 116, 139, 0.08)' : 'var(--background)',
                    border: '1px solid var(--border)',
                    borderRadius: '12px',
                    padding: '1rem',
                    opacity: caixa.status === 'nao_aplicavel' ? 0.75 : 1
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                      <input 
                        type="text"
                        value={caixa.local}
                        onChange={e => updateCaixaAcoplada(idx, 'local', e.target.value)}
                        style={{ fontWeight: 'bold', fontSize: '1rem', width: 'auto', marginBottom: 0, padding: '4px 8px' }}
                      />
                      {(vistoria.caixas_acopladas?.length || 0) > 1 && (
                        <button
                          type="button"
                          onClick={() => removeCaixaAcoplada(idx)}
                          className="secondary"
                          style={{ padding: '4px 8px', width: 'auto', margin: 0, color: 'var(--error)' }}
                          title="Remover Caixa"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    <label style={{ fontSize: '0.75rem', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                      Status da Vedação e Nível do Ladrão:
                    </label>
                    <select
                      value={caixa.status}
                      onChange={e => updateCaixaAcoplada(idx, 'status', e.target.value)}
                      style={{ 
                        fontWeight: '600',
                        borderColor: caixa.status === 'ok' ? 'var(--success)' : caixa.status === 'nao_aplicavel' || caixa.status === 'nao_verificado' ? 'var(--border)' : 'var(--error)',
                        color: caixa.status === 'ok' ? 'var(--success)' : caixa.status === 'nao_aplicavel' || caixa.status === 'nao_verificado' ? 'var(--text-muted)' : 'var(--error)'
                      }}
                    >
                      <option value="nao_verificado">Não verificado</option>
                      <option value="ok">🟢 Em Conformidade (Sem Vazamento)</option>
                      <option value="vazamento_ladrao">🔴 Vazamento pelo Ladrão (Nível Alto)</option>
                      <option value="vazamento_borracha">🔴 Vazamento pela Borracha Inferior</option>
                      <option value="vazamento_ambos">🔴 Vazamento Duplo (Ladrão e Borracha)</option>
                      <option value="nao_aplicavel">⚪ Não se Aplica (Inexistente neste imóvel)</option>
                    </select>

                    {caixa.status !== 'ok' && caixa.status !== 'nao_aplicavel' && caixa.status !== 'nao_verificado' && (
                      <div className="fade-in" style={{ marginTop: '0.75rem' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                          <CameraInput 
                            label="Foto da Caixa Acoplada" 
                            onPhotoTaken={(b64) => updateCaixaAcoplada(idx, 'imagem', b64)} 
                            initialValue={caixa.imagem}
                          />
                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', fontWeight: '600' }}>
                              <Video size={14} color="var(--primary)" />
                              <span>Vídeo de Prova (10s)</span>
                            </label>
                            <input 
                              type="file" 
                              accept="video/*" 
                              capture="environment"
                              style={{ padding: '8px', fontSize: '0.75rem', height: 'auto', backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  const reader = new FileReader();
                                  reader.onloadend = () => {
                                    updateCaixaAcoplada(idx, 'video', reader.result as string);
                                  };
                                  reader.readAsDataURL(file);
                                }
                              }}
                            />
                            {caixa.video && (
                              <div style={{ color: 'var(--success)', fontSize: '0.75rem', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <CheckCircle2 size={12} /> Vídeo Anexado
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label>Observação Técnica</label>
                          <input 
                            type="text" 
                            placeholder="Ex: Regulagem da bóia necessária ou troca do obturador"
                            value={caixa.observacao || ''}
                            onChange={e => updateCaixaAcoplada(idx, 'observacao', e.target.value)}
                            style={{ marginBottom: 0 }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={addCaixaAcoplada}
                  className="secondary outline"
                  style={{ borderStyle: 'dashed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <Plus size={16} /> Adicionar Outro Vaso Sanitário / Suíte
                </button>
              </div>

              <div className="grid-2">
                <button onClick={() => setStep(0)} className="secondary"><ChevronLeft size={18} /> Voltar</button>
                <button onClick={() => setStep(2)}>Avançar para Aferição <ChevronRight size={18} /></button>
              </div>
            </div>
          ) : (
            <div className="card">
              <h2>Testes de Leitura</h2>
              <div style={{ maxHeight: '60vh', overflowY: 'auto', paddingRight: '0.5rem', marginBottom: '1.5rem' }}>
                {vistoria.testes?.map((teste, idx) => (
                  <div key={idx} style={{ 
                    borderBottom: idx < (vistoria.testes?.length || 0) - 1 ? '1px solid var(--border)' : 'none',
                    paddingBottom: '1.5rem',
                    marginBottom: '1.5rem'
                  }}>
                    <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--primary)' }}>
                      <CheckCircle2 size={18} /> Teste #{idx + 1}
                    </h3>
                    
                    <div className="grid-2">
                      <div className="form-group">
                        <label>Leitura Antes</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          disabled={idx > 0} 
                          placeholder="0000,000"
                          value={teste.leitura_antes} 
                          onChange={e => updateTeste(idx, 'leitura_antes', e.target.value)} 
                        />
                      </div>
                      <div className="form-group">
                        <label>Leitura Depois</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          placeholder="0000,000"
                          value={teste.leitura_depois} 
                          onChange={e => updateTeste(idx, 'leitura_depois', e.target.value)} 
                        />
                      </div>
                    </div>

                    <div className="grid-2" style={{ marginBottom: '1rem' }}>
                      <div style={{ backgroundColor: 'var(--background)', padding: '0.75rem', borderRadius: '8px' }}>
                        <label style={{ margin: 0 }}>Diferença</label>
                        <div style={{ 
                          fontSize: '1.25rem', 
                          fontWeight: 'bold', 
                          color: teste.diferenca < 0 ? 'var(--error)' : 'var(--success)' 
                        }}>
                          {teste.diferenca.toFixed(3).replace('.', ',')}
                        </div>
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>Litros Recipiente</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          placeholder="Ex: 10,0"
                          value={teste.litros_recipiente} 
                          onChange={e => updateTeste(idx, 'litros_recipiente', e.target.value)} 
                          style={{ marginBottom: 0 }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                      <CameraInput label="Foto Antes" onPhotoTaken={(b64) => updateTeste(idx, 'imagens.antes', b64)} initialValue={teste.imagens.antes} />
                      <CameraInput label="Foto Depois" onPhotoTaken={(b64) => updateTeste(idx, 'imagens.depois', b64)} initialValue={teste.imagens.depois} />
                    </div>
                    <CameraInput label="Foto Recipiente" onPhotoTaken={(b64) => updateTeste(idx, 'imagens.recipiente', b64)} initialValue={teste.imagens.recipiente} />
                  </div>
                ))}
                
                <button onClick={addTeste} className="secondary outline" style={{ borderStyle: 'dashed' }}>
                  <Plus size={18} /> Adicionar Mais Testes
                </button>
              </div>

              <div className="grid-2">
                <button onClick={() => setStep(0)} className="secondary"><ChevronLeft size={18} /> Voltar</button>
                <button onClick={() => setStep(2)}>Avançar <ChevronRight size={18} /></button>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* PASSO 2: RECONFIGURAÇÃO (DEPOIS) OU AFERIÇÃO DO HIDRÔMETRO (ALTO CONSUMO) OU MEDIDORES (GERAL) */}
      {step === 2 && (
        <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          {isReconfiguracao ? (
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '1.5rem' }}>✅</span>
                <h2 style={{ margin: 0 }}>2. Após a Reconfiguração</h2>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
                Capture as 3 fotos comprovando a reconfiguração e o sincronismo dos dados com o sistema:
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                <CameraInput 
                  label="1. Foto do Medidor (Após a Reconfiguração)"
                  onPhotoTaken={b => handleUpdate('reconfiguracao.imagem_medidor_depois', b)}
                  initialValue={vistoria.reconfiguracao?.imagem_medidor_depois}
                />

                <CameraInput 
                  label="2. Foto do Transmissor (Após a Reconfiguração)"
                  onPhotoTaken={b => handleUpdate('reconfiguracao.imagem_transmissor_depois', b)}
                  initialValue={vistoria.reconfiguracao?.imagem_transmissor_depois}
                />

                <CameraInput 
                  label="3. Foto da Leitura do Sistema (Após a Reconfiguração)"
                  onPhotoTaken={b => handleUpdate('reconfiguracao.imagem_sistema_depois', b)}
                  initialValue={vistoria.reconfiguracao?.imagem_sistema_depois}
                />
              </div>

              <div className="grid-2">
                <button onClick={() => setStep(1)} className="secondary"><ChevronLeft size={18} /> Voltar</button>
                <button onClick={() => {
                  if (!vistoria.parecer_tecnico) {
                    handleUpdate('parecer_tecnico', 'Equipamento reconfigurado e sincronizado com sucesso com a central de telemetria.');
                  }
                  setStep(3);
                }}>
                  Avançar para Parecer <ChevronRight size={18} />
                </button>
              </div>
            </div>
          ) : isAltoConsumo ? (
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '1.5rem' }}>🪣</span>
                <h2 style={{ margin: 0 }}>2. Aferição do Medidor (Balde 10L)</h2>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
                Verificação de precisão volumétrica: colete 10 litros em balde graduado e compare com o hidrômetro.
              </p>

              {/* Bloco AF */}
              {isTipoAF(vistoria) && (() => {
                const afericaoAF = vistoria.afericoes_medidores?.find(a => a.tipo === 'AF') || DEFAULT_AFERICAO_AF;
                return (
                  <div style={{
                    backgroundColor: 'var(--background)',
                    border: '1px solid var(--border)',
                    borderRadius: '12px',
                    padding: '1.25rem',
                    marginBottom: '1.5rem'
                  }}>
                    <h3 style={{ margin: '0 0 1rem 0', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '1.1rem' }}>
                      <Droplets size={18} /> Aferição do Hidrômetro AF (Água Fria)
                    </h3>

                    {/* 1. Foto Antes + Leitura Inicial */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                      <CameraInput 
                        label="1. Foto Medidor Antes" 
                        onPhotoTaken={(b) => updateAfericao('AF', 'imagem_antes', b)} 
                        initialValue={afericaoAF.imagem_antes}
                      />
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontWeight: 'bold' }}>Leitura Inicial (m³)</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          placeholder="0000,000"
                          value={afericaoAF.leitura_antes}
                          onChange={e => updateAfericao('AF', 'leitura_antes', e.target.value)}
                        />
                      </div>
                    </div>

                    {/* 2. Coleta 10L + Foto Balde */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                      <CameraInput 
                        label="2. Foto Balde (10L)" 
                        onPhotoTaken={(b) => updateAfericao('AF', 'imagem_balde', b)} 
                        initialValue={afericaoAF.imagem_balde}
                      />
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontWeight: 'bold' }}>Volume Balde (Litros)</label>
                        <input 
                          type="number" 
                          inputMode="decimal"
                          value={afericaoAF.volume_balde_litros || 10}
                          onChange={e => updateAfericao('AF', 'volume_balde_litros', e.target.value)}
                        />
                      </div>
                    </div>

                    {/* 3. Foto Depois + Leitura Final */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                      <CameraInput 
                        label="3. Foto Medidor Depois" 
                        onPhotoTaken={(b) => updateAfericao('AF', 'imagem_depois', b)} 
                        initialValue={afericaoAF.imagem_depois}
                      />
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontWeight: 'bold' }}>Leitura Final (m³)</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          placeholder="0000,010"
                          value={afericaoAF.leitura_depois}
                          onChange={e => updateAfericao('AF', 'leitura_depois', e.target.value)}
                        />
                      </div>
                    </div>

                    {/* Painel de Cálculo e Conformidade */}
                    <div style={{
                      backgroundColor: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: '10px',
                      padding: '1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span>Diferença no Medidor:</span>
                        <strong>{(afericaoAF.diferenca_m3 || 0).toFixed(4).replace('.', ',')} m³ ({(afericaoAF.litros_medidos_hidrometro || 0).toFixed(1)} L)</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span>Desvio Calculado:</span>
                        <strong style={{ color: afericaoAF.status === 'conforme' ? 'var(--success)' : 'var(--error)' }}>
                          {(afericaoAF.desvio_percentual || 0) > 0 ? '+' : ''}{(afericaoAF.desvio_percentual || 0).toFixed(1)}%
                        </strong>
                      </div>

                      <div style={{
                        marginTop: '0.5rem',
                        padding: '0.6rem',
                        borderRadius: '8px',
                        backgroundColor: afericaoAF.status === 'conforme' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                        color: afericaoAF.status === 'conforme' ? 'var(--success)' : 'var(--error)',
                        fontWeight: 'bold',
                        fontSize: '0.85rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}>
                        {afericaoAF.status === 'conforme' ? (
                          <>
                            <CheckCircle2 size={16} />
                            <span>Hidrômetro Aferido (Leitura Conforme com Balde)</span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle size={16} />
                            <span>Divergência de Leitura Detectada</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Bloco AQ */}
              {isTipoAQ(vistoria) && (() => {
                const afericaoAQ = vistoria.afericoes_medidores?.find(a => a.tipo === 'AQ') || DEFAULT_AFERICAO_AQ;
                return (
                  <div style={{
                    backgroundColor: 'var(--background)',
                    border: '1px solid var(--border)',
                    borderRadius: '12px',
                    padding: '1.25rem',
                    marginBottom: '1.5rem'
                  }}>
                    <h3 style={{ margin: '0 0 1rem 0', color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '1.1rem' }}>
                      <Gauge size={18} /> Aferição do Hidrômetro AQ (Água Quente)
                    </h3>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                      <CameraInput 
                        label="1. Foto Medidor AQ Antes" 
                        onPhotoTaken={(b) => updateAfericao('AQ', 'imagem_antes', b)} 
                        initialValue={afericaoAQ.imagem_antes}
                      />
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontWeight: 'bold' }}>Leitura Inicial AQ (m³)</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          placeholder="0000,000"
                          value={afericaoAQ.leitura_antes}
                          onChange={e => updateAfericao('AQ', 'leitura_antes', e.target.value)}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                      <CameraInput 
                        label="2. Foto Balde AQ (10L)" 
                        onPhotoTaken={(b) => updateAfericao('AQ', 'imagem_balde', b)} 
                        initialValue={afericaoAQ.imagem_balde}
                      />
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontWeight: 'bold' }}>Volume Balde (Litros)</label>
                        <input 
                          type="number" 
                          inputMode="decimal"
                          value={afericaoAQ.volume_balde_litros || 10}
                          onChange={e => updateAfericao('AQ', 'volume_balde_litros', e.target.value)}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                      <CameraInput 
                        label="3. Foto Medidor AQ Depois" 
                        onPhotoTaken={(b) => updateAfericao('AQ', 'imagem_depois', b)} 
                        initialValue={afericaoAQ.imagem_depois}
                      />
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontWeight: 'bold' }}>Leitura Final AQ (m³)</label>
                        <input 
                          type="text" 
                          inputMode="decimal"
                          placeholder="0000,010"
                          value={afericaoAQ.leitura_depois}
                          onChange={e => updateAfericao('AQ', 'leitura_depois', e.target.value)}
                        />
                      </div>
                    </div>

                    <div style={{
                      backgroundColor: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: '10px',
                      padding: '1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span>Diferença Medidor AQ:</span>
                        <strong>{(afericaoAQ.diferenca_m3 || 0).toFixed(4).replace('.', ',')} m³ ({(afericaoAQ.litros_medidos_hidrometro || 0).toFixed(1)} L)</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span>Desvio Calculado AQ:</span>
                        <strong style={{ color: afericaoAQ.status === 'conforme' ? 'var(--success)' : 'var(--error)' }}>
                          {(afericaoAQ.desvio_percentual || 0) > 0 ? '+' : ''}{(afericaoAQ.desvio_percentual || 0).toFixed(1)}%
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="grid-2">
                <button onClick={() => setStep(1)} className="secondary"><ChevronLeft size={18} /> Voltar</button>
                <button onClick={() => setStep(3)}>Avançar para Pontos <ChevronRight size={18} /></button>
              </div>
            </div>
          ) : (
            <div className="card">
              <h2>Ponto de Consumo</h2>
              <div className="form-group">
                <label>Nome do Ponto</label>
                <input 
                  type="text" 
                  placeholder="Ex: Chuveiro Suíte" 
                  value={vistoria.ponto_consumo?.nome_ponto} 
                  onChange={e => handleUpdate('ponto_consumo.nome_ponto', e.target.value)} 
                />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Tempo (Segundos)</label>
                  <input 
                    type="number" 
                    value={vistoria.ponto_consumo?.tempo_segundos} 
                    onChange={e => {
                      const val = e.target.value;
                      const litros = parseFloat(vistoria.ponto_consumo?.litros_medidos || '0');
                      const segs = parseFloat(val);
                      const calc = segs > 0 ? (litros / segs) * 60 : 0;
                      handleUpdate('ponto_consumo', { ...vistoria.ponto_consumo, tempo_segundos: val, resultado_calculado: parseFloat(calc.toFixed(2)) });
                    }} 
                  />
                </div>
                <div className="form-group">
                  <label>Litros Medidos</label>
                  <input 
                    type="text" 
                    value={vistoria.ponto_consumo?.litros_medidos} 
                    onChange={e => {
                      const val = e.target.value.replace(',', '.');
                      const segs = parseFloat(vistoria.ponto_consumo?.tempo_segundos || '0');
                      const litros = parseFloat(val);
                      const calc = segs > 0 ? (litros / segs) * 60 : 0;
                      handleUpdate('ponto_consumo', { ...vistoria.ponto_consumo, litros_medidos: val, resultado_calculado: parseFloat(calc.toFixed(2)) });
                    }} 
                  />
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.5rem', textAlign: 'center' }}>
                <label>Consumo Estimado</label>
                <div style={{ fontSize: '2rem', fontWeight: 'bold', color: 'var(--primary)' }}>
                  {vistoria.ponto_consumo?.resultado_calculado || 0} <span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}>L/min</span>
                </div>
              </div>

              <CameraInput 
                label="Foto do Recipiente / Ponto" 
                onPhotoTaken={(b) => handleUpdate('ponto_consumo.imagem_recipiente', b)} 
                initialValue={vistoria.ponto_consumo?.imagem_recipiente}
              />

              <div className="grid-2">
                <button onClick={() => setStep(1)} className="secondary"><ChevronLeft size={18} /> Voltar</button>
                <button onClick={() => setStep(3)}>Avançar <ChevronRight size={18} /></button>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* PASSO 3: MAPEAMENTO DE VAZÃO DOS PONTOS DE CONSUMO (10s) */}
      {step === 3 && (
        <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          {isAltoConsumo ? (
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '1.5rem' }}>🚰</span>
                <h2 style={{ margin: 0 }}>3. Vazão dos Pontos de Consumo</h2>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1rem' }}>
                Abra a torneira ou ducha e colete a água durante <strong>10 segundos</strong>. O aplicativo calculará a vazão por minuto (L/min) e a qualificação de consumo.
              </p>

              {/* Cronômetro Regressivo de 10 segundos */}
              <StopwatchTimer initialSeconds={10} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                {(vistoria.pontos_consumo_itens || DEFAULT_PONTOS_CONSUMO).map((ponto, idx) => {
                  const qual = getQualificacaoVazao(ponto.categoria, ponto.vazao_l_min || 0);
                  const isNaoAplica = ponto.nao_se_aplica || false;

                  return (
                    <div key={ponto.id || idx} style={{
                      backgroundColor: isNaoAplica ? 'rgba(100, 116, 139, 0.08)' : 'var(--background)',
                      border: '1px solid var(--border)',
                      borderRadius: '12px',
                      padding: '1rem',
                      opacity: isNaoAplica ? 0.65 : 1
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                        <input 
                          type="text"
                          value={ponto.local}
                          onChange={e => updatePontoConsumo(idx, 'local', e.target.value)}
                          style={{ fontWeight: 'bold', fontSize: '0.95rem', width: 'auto', marginBottom: 0, padding: '4px 8px' }}
                          disabled={isNaoAplica}
                        />
                        
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', color: 'var(--text-muted)', cursor: 'pointer', margin: 0 }}>
                            <input 
                              type="checkbox"
                              checked={isNaoAplica}
                              onChange={e => updatePontoConsumo(idx, 'nao_se_aplica', e.target.checked)}
                              style={{ width: '16px', height: '16px', margin: 0 }}
                            />
                            <span>Não se aplica</span>
                          </label>

                          {(vistoria.pontos_consumo_itens?.length || 0) > 1 && (
                            <button
                              type="button"
                              onClick={() => removePontoConsumo(idx)}
                              className="secondary"
                              style={{ padding: '4px 8px', width: 'auto', margin: 0, color: 'var(--error)' }}
                              title="Remover Ponto"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>

                      {!isNaoAplica && (
                        <>
                          <div className="grid-2" style={{ marginBottom: '0.75rem' }}>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                              <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Categoria do Ponto</label>
                              <select
                                value={ponto.categoria || 'torneira'}
                                onChange={e => updatePontoConsumo(idx, 'categoria', e.target.value)}
                                style={{ marginBottom: 0 }}
                              >
                                <option value="torneira">🚰 Torneira</option>
                                <option value="ducha_gas">🚿 Ducha / Chuveiro a Gás</option>
                                <option value="chuveiro_eletrico">⚡ Chuveiro Elétrico</option>
                                <option value="ducha_higienica">🚽 Ducha Higiênica</option>
                              </select>
                            </div>

                            <div className="form-group" style={{ marginBottom: 0 }}>
                              <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Coleta em 10s (Litros)</label>
                              <input 
                                type="text"
                                inputMode="decimal"
                                placeholder="Ex: 1,0"
                                value={ponto.litros_10s}
                                onChange={e => updatePontoConsumo(idx, 'litros_10s', e.target.value)}
                                style={{ marginBottom: 0 }}
                              />
                            </div>
                          </div>

                          <div style={{
                            backgroundColor: 'var(--surface)',
                            border: '1px solid var(--border)',
                            padding: '0.75rem',
                            borderRadius: '8px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: '0.75rem'
                          }}>
                            <div>
                              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 'bold', textTransform: 'uppercase' }}>
                                Vazão Projetada
                              </div>
                              <div style={{ fontSize: '1.25rem', fontWeight: 'bold', color: 'var(--text)' }}>
                                {(ponto.vazao_l_min || 0).toFixed(1).replace('.', ',')} <span style={{ fontSize: '0.8rem', fontWeight: 'normal' }}>L/min</span>
                              </div>
                            </div>

                            <div style={{
                              fontWeight: 'bold',
                              fontSize: '0.8rem',
                              color: qual.color,
                              textAlign: 'right'
                            }}>
                              {qual.label}
                            </div>
                          </div>

                          <CameraInput 
                            label="Foto do Ponto / Teste (Opcional)" 
                            onPhotoTaken={(b64) => updatePontoConsumo(idx, 'imagem', b64)} 
                            initialValue={ponto.imagem}
                          />
                        </>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={addPontoConsumo}
                  className="secondary outline"
                  style={{ borderStyle: 'dashed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <Plus size={16} /> Adicionar Outro Ponto de Consumo
                </button>
              </div>

              <div className="grid-2">
                <button onClick={() => setStep(2)} className="secondary"><ChevronLeft size={18} /> Voltar</button>
                <button onClick={() => setStep(4)}>Avançar para Medidores <ChevronRight size={18} /></button>
              </div>
            </div>
          ) : (
            <div className="card">
              <h2>Parecer Técnico & Assinaturas</h2>
              
              <InspectionNotes visit={vistoria} onChange={handleUpdate} />

              {/* 1. Assinatura do Morador / Responsável */}
              <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.25rem', border: '1px solid var(--border)' }}>
                <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                  <label style={{ fontWeight: '600' }}>Nome do Morador / Responsável pelo Acompanhamento</label>
                  <input 
                    type="text" 
                    placeholder="Ex: João da Silva" 
                    value={vistoria.responsavel_unidade || ''} 
                    onChange={e => handleUpdate('responsavel_unidade', e.target.value)}
                    style={{ marginBottom: '0.25rem' }}
                  />
                </div>
                <SignatureInput 
                  label="Assinatura do Morador / Responsável"
                  helperText="Declaro que acompanhei a vistoria técnica e recebi este laudo."
                  onSave={b => {
                    handleUpdate('assinatura_cliente', b);
                    handleUpdate('assinatura', b);
                  }} 
                  initialValue={vistoria.assinatura_cliente || vistoria.assinatura}
                />
              </div>

              {/* 2. Assinatura do Técnico Responsável Ecowave */}
              <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.25rem', border: '1px solid var(--border)' }}>
                <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                  <label style={{ fontWeight: '600' }}>Nome do Técnico Responsável</label>
                  <input 
                    type="text" 
                    placeholder="Ex: Carlos Oliveira" 
                    value={vistoria.tecnico || ''} 
                    onChange={e => handleUpdate('tecnico', e.target.value)}
                    style={{ marginBottom: '0.25rem' }}
                  />
                </div>
                <SignatureInput 
                  label="Assinatura do Técnico Responsável"
                  helperText="Atesto a execução técnica de todos os testes e análises descritos neste laudo."
                  onSave={b => handleUpdate('assinatura_tecnico', b)} 
                  initialValue={vistoria.assinatura_tecnico}
                />
              </div>

              {/* Botões: Visualizar Laudo, Voltar e Salvar */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginTop: '1.5rem' }}>
                <button 
                  type="button"
                  onClick={() => handlePreviewPDF(vistoria)} 
                  className="secondary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  disabled={isLoadingPreview}
                >
                  <Eye size={18} /> {isLoadingPreview ? 'Gerando...' : 'Visualizar Laudo'}
                </button>
                <button 
                  onClick={() => saveVistoria()}
                  style={{ backgroundColor: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }} 
                  disabled={isSaving}
                >
                  <Save size={18} /> {isSaving ? 'Salvando...' : 'Finalizar Vistoria'}
                </button>
              </div>

              <button 
                onClick={() => setStep(2)} 
                className="secondary outline"
                style={{ marginTop: '0.75rem' }}
              >
                <ChevronLeft size={18} /> Voltar ao Passo Anterior
              </button>
            </div>
          )}
        </motion.div>
      )}

      {/* PASSO 4: MEDIDORES & SISTEMAS */}
      {step === 4 && (
        <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          <div className="card">
            <h2>Medidores & Sistemas</h2>
            
            {/* Hidrômetro AF */}
            {isTipoAF(vistoria) && (
              <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.25rem', border: '1px solid var(--border)' }}>
                <h3 style={{ margin: '0 0 0.75rem 0', color: 'var(--primary)', fontSize: '1rem' }}>
                  💧 Hidrômetro AF (Água Fria)
                </h3>
                <div className="grid-2">
                  <div className="form-group">
                    <label>Estado do Medidor AF</label>
                    <select 
                      value={vistoria.dados_gerais?.estado_medidor_agua || 'bom'} 
                      onChange={e => handleUpdate('dados_gerais.estado_medidor_agua', e.target.value)}
                    >
                      <option value="bom">Bom</option>
                      <option value="ruim">Ruim</option>
                      <option value="violado">Violado</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Nº Série / Serial AF</label>
                    <input 
                      type="text" 
                      placeholder="Ex: AF-123456" 
                      autoCapitalize="characters" autoCorrect="off" value={(vistoria.dados_gerais?.serial_medidor_agua || '').toUpperCase()}
                      onChange={e => handleUpdate('dados_gerais.serial_medidor_agua', e.target.value.toUpperCase())}
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <CameraInput 
                    label="Foto Medidor AF" 
                    onPhotoTaken={b => handleUpdate('dados_gerais.imagem_medidor_agua', b)} 
                    initialValue={vistoria.dados_gerais?.imagem_medidor_agua}
                  />
                  <CameraInput 
                    label="Foto Serial AF" 
                    onPhotoTaken={b => handleUpdate('dados_gerais.imagem_serial_agua', b)} 
                    initialValue={vistoria.dados_gerais?.imagem_serial_agua}
                  />
                </div>
              </div>
            )}

            {/* Hidrômetro AQ */}
            {isTipoAQ(vistoria) && (
              <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.25rem', border: '1px solid var(--border)' }}>
                <h3 style={{ margin: '0 0 0.75rem 0', color: 'var(--warning)', fontSize: '1rem' }}>
                  🔥 Hidrômetro AQ (Água Quente)
                </h3>
                <div className="grid-2">
                  <div className="form-group">
                    <label>Estado do Medidor AQ</label>
                    <select 
                      value={vistoria.dados_gerais?.estado_medidor_aq || 'bom'} 
                      onChange={e => handleUpdate('dados_gerais.estado_medidor_aq', e.target.value)}
                    >
                      <option value="bom">Bom</option>
                      <option value="ruim">Ruim</option>
                      <option value="violado">Violado</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Nº Série / Serial AQ</label>
                    <input 
                      type="text" 
                      placeholder="Ex: AQ-987654" 
                      autoCapitalize="characters" autoCorrect="off" value={(vistoria.dados_gerais?.serial_medidor_aq || '').toUpperCase()}
                      onChange={e => handleUpdate('dados_gerais.serial_medidor_aq', e.target.value.toUpperCase())}
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <CameraInput 
                    label="Foto Medidor AQ" 
                    onPhotoTaken={b => handleUpdate('dados_gerais.imagem_medidor_aq', b)} 
                    initialValue={vistoria.dados_gerais?.imagem_medidor_aq}
                  />
                  <CameraInput 
                    label="Foto Serial AQ" 
                    onPhotoTaken={b => handleUpdate('dados_gerais.imagem_serial_aq', b)} 
                    initialValue={vistoria.dados_gerais?.imagem_serial_aq}
                  />
                </div>
              </div>
            )}

            {/* Estanqueidade */}
            <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.5rem', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input 
                  type="checkbox" 
                  id="chkEstanqueidade"
                  checked={vistoria.dados_gerais?.relogio_parado_verificado || false}
                  onChange={e => handleUpdate('dados_gerais.relogio_parado_verificado', e.target.checked)}
                  style={{ width: '20px', height: '20px', margin: 0 }}
                />
                <label htmlFor="chkEstanqueidade" style={{ margin: 0, fontWeight: '600', cursor: 'pointer' }}>
                  Estanqueidade Verificada (Relógio 100% Parado sem Consumo)
                </label>
              </div>
            </div>

            <div className="grid-2">
              <button onClick={() => setStep(3)} className="secondary"><ChevronLeft size={18} /> Voltar</button>
              <button onClick={() => setStep(5)}>Avançar para Parecer <ChevronRight size={18} /></button>
            </div>
          </div>
        </motion.div>
      )}

      {/* PASSO 5: PARECER TÉCNICO & ASSINATURAS */}
      {step === 5 && (
        <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          <div className="card">
            <h2>Parecer Técnico & Assinaturas</h2>
            
            <InspectionNotes visit={vistoria} onChange={handleUpdate} />

            {/* 1. Assinatura do Morador / Responsável */}
            <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.25rem', border: '1px solid var(--border)' }}>
              <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                <label style={{ fontWeight: '600' }}>Nome do Morador / Responsável pelo Acompanhamento</label>
                <input 
                  type="text" 
                  placeholder="Ex: João da Silva" 
                  value={vistoria.responsavel_unidade || ''} 
                  onChange={e => handleUpdate('responsavel_unidade', e.target.value)}
                  style={{ marginBottom: '0.25rem' }}
                />
              </div>
              <SignatureInput 
                label="Assinatura do Morador / Responsável"
                helperText="Declaro que acompanhei a vistoria técnica e recebi este laudo."
                onSave={b => {
                  handleUpdate('assinatura_cliente', b);
                  handleUpdate('assinatura', b);
                }} 
                initialValue={vistoria.assinatura_cliente || vistoria.assinatura}
              />
            </div>

            {/* 2. Assinatura do Técnico Responsável Ecowave */}
            <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: '12px', marginBottom: '1.25rem', border: '1px solid var(--border)' }}>
              <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                <label style={{ fontWeight: '600' }}>Nome do Técnico Responsável</label>
                <input 
                  type="text" 
                  placeholder="Ex: Carlos Oliveira" 
                  value={vistoria.tecnico || ''} 
                  onChange={e => handleUpdate('tecnico', e.target.value)}
                  style={{ marginBottom: '0.25rem' }}
                />
              </div>
              <SignatureInput 
                label="Assinatura do Técnico Responsável"
                helperText="Atesto a execução técnica de todos os testes e análises descritos neste laudo."
                onSave={b => handleUpdate('assinatura_tecnico', b)} 
                initialValue={vistoria.assinatura_tecnico}
              />
            </div>

            {/* Botões do Passo 5: Visualizar Laudo, Voltar e Salvar */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginTop: '1.5rem' }}>
              <button 
                type="button"
                onClick={() => handlePreviewPDF(vistoria)} 
                className="secondary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                disabled={isLoadingPreview}
              >
                <Eye size={18} /> {isLoadingPreview ? 'Gerando...' : 'Visualizar Laudo'}
              </button>
              <button 
                onClick={() => saveVistoria()}
                style={{ backgroundColor: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }} 
                disabled={isSaving}
              >
                <Save size={18} /> {isSaving ? 'Salvando...' : 'Finalizar Vistoria'}
              </button>
            </div>

            <button 
              onClick={() => setStep(vistoria.tipo_vistoria === 'Troca de Equipamento' ? 7 : 4)}
              className="secondary outline"
              style={{ marginTop: '0.75rem' }}
            >
              <ChevronLeft size={18} /> Voltar ao Passo Anterior
            </button>
          </div>
        </motion.div>
      )}
      {step === 7 && vistoria.tipo_vistoria === 'Troca de Equipamento' && (
        <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          <ReplacementForm
            subtipo={vistoria.subtipo_vistoria}
            value={vistoria.trocas}
            onChange={items => handleUpdate('trocas', items)}
          />
          <div className="card">
            <button onClick={() => setStep(0)} className="secondary"><ChevronLeft size={18} /> Voltar à identificação</button>
            <button onClick={() => setStep(5)} style={{ marginTop: '0.75rem' }}>Avançar para Parecer <ChevronRight size={18} /></button>
          </div>
        </motion.div>
      )}
      {step === 6 && vistoria.tipo_vistoria === 'Auditoria Ambiental' && (
        <motion.div initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          <AuditForm value={vistoria.auditoria || initialAudit()} onChange={audit => handleUpdate('auditoria', audit)} />
          <div className="card">
            <button className="secondary" onClick={() => handlePreviewPDF(vistoria)} disabled={isLoadingPreview}>
              <Eye size={18} /> {isLoadingPreview ? 'Gerando...' : 'Visualizar relatório para revisão'}
            </button>
            <button onClick={() => saveVistoria(true)} disabled={isSaving} style={{ marginTop: '0.75rem' }}>
              <Save size={18} /> Salvar rascunho
            </button>
            <button onClick={() => saveVistoria()} disabled={isSaving} style={{ marginTop: '0.75rem', backgroundColor: 'var(--success)' }}>
              <Save size={18} /> Salvar auditoria localmente
            </button>
            <button className="secondary outline" onClick={() => setStep(0)} style={{ marginTop: '0.75rem' }}>
              <ChevronLeft size={18} /> Voltar à identificação
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
}
