export type EvidenceService = 'AF' | 'AQ' | 'Gás';
export type EvidenceStage = 'initial' | 'before' | 'after' | 'heaterAbove' | 'heaterBelow' | 'heaterIdeal' | 'consumption';
export interface PhotoEvidence {
  id: string;
  service: EvidenceService;
  point: string;
  stage: EvidenceStage;
  location?: string;
  observation?: string;
  test?: 1 | 2 | 3;
  reading?: string;
  heaterTemperature?: string;
  gasTestTemperature?: string;
  image: string;
  timestamp: string;
  timeOrigin: 'capture' | 'attachment';
}

export const equipmentLocations = ['Área de Serviço', 'Shaft Externo', 'Shaftbox interno'];
export const serviceName: Record<EvidenceService, string> = { AF: 'Água fria', AQ: 'Água quente', 'Gás': 'Gás' };

export function pointsFor(service: EvidenceService) {
  return service === 'Gás'
    ? ['Medidor de gás', 'Aquecedor a gás', 'Fogão']
    : ['Hidrômetro', 'Torneira do tanque', 'Torneira da cozinha', 'Chuveiro do banheiro social', 'Torneira do banheiro social', 'Chuveiro da suíte', 'Torneira da suíte', 'Torneira do lavabo', 'W.C.'];
}

export function isMeter(point: string) {
  return point === 'Hidrômetro' || point === 'Medidor de gás';
}
export function isEquipment(point: string) {
  return isMeter(point) || point === 'Aquecedor a gás';
}
export function procedureLabel(e: PhotoEvidence): string {
  const ordinal = ['primeiro', 'segundo', 'terceiro'][(e.test ?? 1) - 1];
  switch (e.stage) {
    case 'before': return 'Antes do ' + ordinal + ' teste';
    case 'after': return 'Após o ' + ordinal + ' teste';
    case 'initial': return 'Leitura inicial';
    case 'heaterAbove': return 'Temperatura do aquecedor acima';
    case 'heaterBelow': return 'Temperatura do aquecedor abaixo';
    case 'heaterIdeal': return 'Temperatura do aquecedor ideal';
    case 'consumption': return 'Teste de consumo';
  }
}

function sameTest(a: PhotoEvidence, b: PhotoEvidence) {
  return a.service === b.service && a.point === b.point && a.location === b.location && a.test === b.test;
}
export function matchingBefore(after: PhotoEvidence, all: PhotoEvidence[]) {
  if (after.stage !== 'after') return undefined;
  return all.find(e => e.id !== after.id && e.stage === 'before' && sameTest(e, after));
}
// Store the inputs as typed. Integer millionths of m³ keep the subtraction exact.
function millionths(raw?: string) {
  const text = raw?.trim();
  if (!text || !/^\d{1,9}([,.]\d{1,6})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split(/[,.]/);
  return Number(whole) * 1_000_000 + Number(fraction.padEnd(6, '0'));
}
export function evidenceLiters(e: PhotoEvidence, all: PhotoEvidence[]): number | null {
  const first = millionths(matchingBefore(e, all)?.reading);
  const last = millionths(e.reading);
  return first === null || last === null || last < first ? null : (last - first) / 1000;
}
export function formatQuantity(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}
export function changePoint(e: PhotoEvidence, service: EvidenceService, point: string): PhotoEvidence {
  return { id: e.id, image: e.image, timestamp: e.timestamp, timeOrigin: e.timeOrigin, service, point,
    stage: isMeter(point) ? 'before' : point === 'Aquecedor a gás' ? 'heaterIdeal' : 'consumption',
    ...(isMeter(point) ? { test: 1 } : {}) };
}
export function validateEvidence(e: PhotoEvidence, all: PhotoEvidence[]): string | undefined {
  if (!e.image) return 'Inclua a foto do ponto antes de salvar.';
  if (!pointsFor(e.service).includes(e.point)) return 'Selecione o ponto fotografado.';
  if (isEquipment(e.point) && !equipmentLocations.includes(e.location ?? '')) return 'Selecione o local do equipamento.';
  if (isMeter(e.point)) {
    if (millionths(e.reading) === null) return 'Informe a leitura do medidor em m³, como 128,340.';
    if (all.some(other => other.id !== e.id && other.stage === e.stage && sameTest(other, e))) {
      return 'Já existe uma foto dessa fase no mesmo local. Edite a foto existente ou selecione outro teste.';
    }
    const paired = e.stage === 'after' ? matchingBefore(e, all) : all.find(other => other.id !== e.id && e.stage === 'before' && other.stage === 'after' && sameTest(other, e));
    if (paired && (e.stage === 'after' ? evidenceLiters(e, [paired]) : evidenceLiters(paired, [e])) === null) {
      return 'A leitura após o teste deve ser igual ou superior à leitura anterior.';
    }
  } else if (e.point === 'Aquecedor a gás') {
    const temperature = /^-?\d{1,3}([,.]\d{1,2})?$/;
    if (![e.heaterTemperature, e.gasTestTemperature].every(t => temperature.test(t?.trim() ?? ''))) {
      return 'Informe a temperatura do aquecedor e a temperatura de teste de gás em °C.';
    }
  }
}

// Keep leading zeros and permit correcting an old alphanumeric identifier by deleting characters.
export function acceptTransmitter(previous: string, next: string) {
  if (/^\d*$/.test(next)) return true;
  if (next.length >= previous.length) return false;
  let pos = 0;
  for (const c of previous) { if (c === next[pos]) pos++; }
  return pos === next.length;
}
