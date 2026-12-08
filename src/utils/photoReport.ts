import { GState, type jsPDF } from 'jspdf';
import reportBrand from '../assets/marca-laudo.png?inline';
import type { Vistoria } from '../db/database';
import { evidenceLiters, formatQuantity, matchingBefore, procedureLabel, serviceName, type EvidenceService } from './evidence';

type RGB = [number, number, number];
const purple: RGB = [81, 66, 134];
const green: RGB = [43, 149, 74];
const ink: RGB = [27, 38, 46];
const muted: RGB = [79, 92, 97];
const line: RGB = [201, 209, 209];
const pale: RGB = [247, 250, 247];
const mm = (points: number) => points * 25.4 / 72;
const pageW = 210;

type Metric = { label: string; value: string };
type ReportPhoto = {
  image: string;
  point: string;
  procedure?: string;
  service?: string;
  transmitter?: string;
  serial?: string;
  initial?: boolean;
  location?: string;
  observation?: string;
  timestamp?: string;
  timeOrigin?: string;
  metrics: Metric[];
};
export type PhotoLink = { from: number; photo: number; x: number; y: number; w: number; h: number; numberCell?: { x: number; y: number } };

const photoName = (n: number) => 'Foto ' + String(n).padStart(2, '0');
const quantity = (value: string | undefined, unit: string) => value?.trim() ? value.trim() + ' ' + unit : '';
const metric = (label: string, value: string): Metric[] => value ? [{ label, value }] : [];
function utility(v: Vistoria, service: EvidenceService) {
  return service === 'AF' && !v.evidencias?.some(e => e.service === 'AQ') ? 'Água' : serviceName[service];
}
function procedure(e: Parameters<typeof procedureLabel>[0]) {
  return procedureLabel(e).replace(/(primeiro|segundo|terceiro|aquecedor|acima|abaixo|ideal)/g, word => word[0].toUpperCase() + word.slice(1));
}
const visitCode = (v: Vistoria) => v.inspection_uid?.slice(0, 8).toUpperCase() || String(v.id || '');
const paperDate = (v: Vistoria) => [v.data, v.hora].filter(Boolean).join(' às ');

export function reportPhotos(v: Vistoria): ReportPhoto[] {
  const evidence = v.evidencias || [];
  const photos: ReportPhoto[] = evidence.map(e => {
    const metrics: Metric[] = [];
    if (e.stage === 'before' || e.stage === 'after' || e.stage === 'initial') {
      const label = e.stage === 'initial' ? 'Leitura inicial' : e.stage === 'before' ? 'Leitura antes do teste' : 'Leitura após o teste';
      metrics.push(...metric(label, quantity(e.reading, 'm³')));
      const liters = evidenceLiters(e, evidence);
      if (e.stage === 'after' && liters !== null) metrics.push({ label: 'Resultado do teste', value: formatQuantity(liters) + ' L' });
    }
    if (e.stage.startsWith('heater')) {
      metrics.push(...metric('Temperatura do aquecedor', quantity(e.heaterTemperature, '°C')),
                  ...metric('Temperatura de teste de gás', quantity(e.gasTestTemperature, '°C')));
    }
    const initial = e.stage === 'initial';
    const suffix = e.service === 'AF' ? 'agua' : e.service === 'AQ' ? 'aq' : 'gas';
    return {
      image: e.image, point: e.point, initial, procedure: procedure(e), service: utility(v,e.service),
      transmitter: initial ? v.dados_gerais?.[`serial_transmissor_${suffix}`] : undefined,
      serial: initial ? v.dados_gerais?.[`serial_medidor_${suffix}`]?.toUpperCase() : undefined,
      location: e.stage === 'consumption' ? undefined : e.location,
      observation: e.observation, timestamp: e.timestamp, timeOrigin: e.timeOrigin, metrics
    };
  });
  const append = (image: string | undefined, point: string, procedure?: string, metrics: Metric[] = []) => {
    if (image && image.includes('base64,')) photos.push({ image, point, procedure, metrics });
  };

  if (v.tipo_vistoria === 'Troca de Equipamento') {
    for (const t of v.trocas || []) {
      if (v.subtipo_vistoria && !v.subtipo_vistoria.includes(t.utilidade)) continue;
      append(t.foto_antes, t.utilidade, 'Antes da troca', metric('Leitura antes da troca', quantity(t.leitura_antes, 'm³')));
      append(t.foto_depois, t.utilidade, 'Após a troca', metric('Leitura após a troca', quantity(t.leitura_depois, 'm³')));
    }
  }
  if (v.tipo_vistoria === 'Reconfiguração de Equipamento' && v.reconfiguracao) {
    const r = v.reconfiguracao;
    append(r.imagem_medidor_antes, 'Medidor', 'Antes da reconfiguração');
    append(r.imagem_transmissor_antes, 'Transmissor', 'Antes da reconfiguração');
    append(r.imagem_sistema_antes, 'Leitura do sistema', 'Antes da reconfiguração');
    append(r.imagem_medidor_depois, 'Medidor', 'Após a reconfiguração');
    append(r.imagem_transmissor_depois, 'Transmissor', 'Após a reconfiguração');
    append(r.imagem_sistema_depois, 'Leitura do sistema', 'Após a reconfiguração');
  }
  for (const c of v.caixas_acopladas || []) {
    if (c.status !== 'nao_aplicavel') append(c.imagem, 'Caixa acoplada' + (c.local ? ' · ' + c.local : ''));
  }
  for (const a of v.afericoes_medidores || []) {
    const title = 'Hidrômetro ' + a.tipo;
    append(a.imagem_antes, title, 'Antes da aferição', metric('Leitura inicial', quantity(a.leitura_antes, 'm³')));
    append(a.imagem_balde, 'Balde graduado', title);
    append(a.imagem_depois, title, 'Após a aferição', metric('Leitura final', quantity(a.leitura_depois, 'm³')));
  }
  for (const p of v.pontos_consumo_itens || []) {
    const categories = { torneira: 'Torneira', ducha_gas: 'Ducha a gás', chuveiro_eletrico: 'Chuveiro elétrico', ducha_higienica: 'Ducha higiênica' };
    if (!p.nao_se_aplica) append(p.imagem, categories[p.categoria] || 'Ponto de consumo', [p.local, p.tipo].filter(Boolean).join(' · '),
      p.litros_10s && Number.isFinite(p.vazao_l_min) ? metric('Vazão medida', formatQuantity(p.vazao_l_min) + ' L/min') : []);
  }
  for (const [i,t] of (v.testes || []).entries()) {
    const title = 'Teste de leitura ' + (i + 1);
    append(t.imagens?.antes, title, 'Antes do teste', metric('Leitura antes do teste', quantity(t.leitura_antes, 'm³')));
    append(t.imagens?.depois, title, 'Após o teste', metric('Leitura após o teste', quantity(t.leitura_depois, 'm³')));
    append(t.imagens?.recipiente, title, 'Recipiente de verificação');
  }
  const dg = v.dados_gerais;
  if (dg) {
    for (const [name,suffix] of [['Água fria','agua'],['Água quente','aq'],['Gás','gas']] as const) {
      append(dg[`imagem_medidor_${suffix}`], name, 'Medidor');
      append(dg[`imagem_serial_${suffix}`], name, 'Número de série do medidor');
      append(dg[`imagem_transmissor_${suffix}`], name, 'Transmissor');
    }
    append(dg.imagem_aquecimento, 'Sistema de aquecimento');
    append(dg.imagem_manutencao, 'Manutenção do aquecedor');
    for (const item of dg.verificacoes_internas || []) append(item.imagem, item.item);
  }
  append(v.ponto_consumo?.imagem_recipiente, v.ponto_consumo?.nome_ponto || 'Ponto de consumo', 'Recipiente');
  return photos;
}

function text(doc: jsPDF, size: number, color: RGB = ink, bold = false) {
  doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color);
}

function fitImage(doc: jsPDF, image: string, x: number, y: number, width: number, height: number) {
  const props = doc.getImageProperties(image);
  const scale = Math.min(width / props.width, height / props.height);
  const w = props.width * scale, h = props.height * scale;
  const left = x + (width-w)/2, top = y + (height-h)/2;
  doc.addImage(image, props.fileType, left, top, w, h, undefined, 'FAST');
  return { x: left, y: top, w, h };
}

export function reportWatermark(doc: jsPDF, logo: string, photographic = false) {
  if (!logo) return;
  doc.saveGraphicsState();
  try {
    doc.setGState(new GState({ opacity: photographic ? 0.095 : 0.035 }));
    const w = mm(photographic ? 320 : 295), h = w * 318 / 1047;
    fitImage(doc, reportBrand, (pageW - w) / 2, (doc.internal.pageSize.getHeight() - h) / 2, w, h);
  } finally { doc.restoreGraphicsState(); }
}

function masthead(doc: jsPDF, v: Vistoria, logo: string) {
  if (logo) fitImage(doc, logo, mm(39), mm(28), mm(112), mm(34));
  else print(doc, 'Ecowave', 40, 31, 21, green, true);
  print(doc, visitCode(v) ? 'VISTORIA  ' + visitCode(v) : 'ECOWAVE VISTORIAS', 555, 32, 9.6, purple, true, 'right');
  print(doc, 'Emissão ' + paperDate(v), 555, 48, 9.2, muted, false, 'right');
  rule(doc, 73);
  doc.setFillColor(...green).rect(mm(40), mm(72.4), mm(42), mm(2.2), 'F');
}

// The original Aurora master uses typographic points and measures from the top of the page.
function print(doc: jsPDF, str: string, x: number, y: number, size: number, color: RGB = ink,
               bold = false, align: 'left' | 'right' = 'left', widthScale = 1, tracking = 0) {
  text(doc, size, color, bold);
  doc.text(str, mm(x), mm(y - size * .07), { align, baseline: 'top', horizontalScale: widthScale, charSpace: mm(tracking) });
}
function rule(doc: jsPDF, y: number, x = 40, w = 515) {
  doc.setFillColor(...line).rect(mm(x), mm(y), mm(w), mm(0.65), 'F');
}
function linesFor(doc: jsPDF, value: string, width: number, size: number, bold = false): string[] {
  text(doc, size, ink, bold);
  return doc.splitTextToSize(value, mm(width)) as string[];
}
function mark(doc: jsPDF, pending: PhotoLink[], photo: number, x: number, y: number, w: number, h: number) {
  pending.push({ from: doc.getCurrentPageInfo().pageNumber, photo, x, y, w, h });
}
function reference(doc: jsPDF, pending: PhotoLink[], photo: number, right: number, top: number) {
  if (photo < 0) return;
  const label = photoName(photo + 1);
  print(doc, label, right, top, 9.5, purple, true, 'right');
  const w = doc.getTextWidth(label) + 2;
  mark(doc, pending, photo, mm(right) - w, mm(top) - 1, w + 1, mm(15));
}
function legacyResults(v: Vistoria): Metric[] {
  const values: Metric[] = [];
  const parse = (s: string) => /^\d+([.,]\d+)?$/.test(s?.trim()) ? Number(s.replace(',', '.')) : NaN;
  for (const [index, test] of (v.testes || []).entries()) {
    const before = parse(test.leitura_antes), after = parse(test.leitura_depois);
    if (Number.isFinite(before) && after >= before && Number.isFinite(after)) {
      values.push({ label: 'Teste ' + (index + 1) + ' · ' + test.leitura_antes + ' a ' + test.leitura_depois + ' m³',
                    value: formatQuantity((after - before) * 1000) + ' L' });
    }
  }
  for (const a of v.afericoes_medidores || []) {
    if (a.leitura_antes && a.leitura_depois && Number.isFinite(a.litros_medidos_hidrometro) && a.status !== 'invalido')
      values.push({label: 'Aferição · Hidrômetro ' + a.tipo, value: formatQuantity(a.litros_medidos_hidrometro) + ' L'});
  }
  for (const p of v.pontos_consumo_itens || []) {
    if (!p.nao_se_aplica && p.litros_10s && Number.isFinite(p.vazao_l_min))
      values.push({label: 'Vazão · ' + p.local, value: formatQuantity(p.vazao_l_min) + ' L/min'});
  }
  return values;
}
function propertyPart(label: string, value: string | undefined) {
  if (!value?.trim()) return '';
  return value.toLocaleLowerCase('pt-BR').startsWith(label.toLocaleLowerCase('pt-BR') + ' ') ? value : label + ' ' + value;
}
function kind(v: Vistoria) {
  const name = v.tipo_vistoria === 'Geral' ? 'Vistoria geral' : v.tipo_vistoria;
  const selected = v.subtipo_vistoria || '';
  const services: Record<string, string> = {
    AF: 'Água fria', AQ: 'Água quente', Gás: 'Gás', 'AF e AQ': 'Água fria e quente',
    'AF e Gás': 'Água e gás', 'AQ e Gás': 'Água quente e gás', 'AF, AQ e Gás': 'Água fria, água quente e gás'
  };
  const subtitle = services[selected] || selected.replace(/Água e Gás/gi, 'Água e gás');
  return [name, subtitle].filter(Boolean).join('   ·   ');
}

export function drawOpening(doc: jsPDF, v: Vistoria, logo: string, photos: ReportPhoto[], pending: PhotoLink[]): number {
  const newPage = () => { doc.addPage(); masthead(doc, v, logo); return 92; };
  const room = (y: number, needed: number) => y + needed <= 779 ? y : newPage();
  const paragraph = (value: string, x: number, y: number, width: number, size: number, color: RGB = ink, bold = false) => {
    for (const l of linesFor(doc, value, width, size, bold)) {
      y = room(y, size * 1.24);
      print(doc, l, x, y, size, color, bold, 'left', size >= 35 ? .89 : size >= 30 ? .91 : 1);
      y += size * 1.24;
    }
    return y;
  };
  const label = (s: string, x: number, y: number) => print(doc, s.toLocaleUpperCase('pt-BR'), x, y, 8.2, muted, true, 'left', 1, .6);
  const evidence = v.evidencias || [];
  masthead(doc, v, logo);
  print(doc, 'LAUDO TÉCNICO DE VISTORIA', 40, 90, 9.3, green, true);
  let y = paragraph(v.condominio || 'Vistoria técnica', 39, 106, 518, 37.5, purple, true) + 3;
  const block = propertyPart('Bloco',v.bloco), unit = propertyPart('Apartamento',v.unidade);
  const unitLines = linesFor(doc,[block, unit].filter(Boolean).join('   ·   '), 270, 14);
  const kindLines = linesFor(doc, kind(v), 235, 12);
  y = room(y, Math.max(unitLines.length * 17.5, kindLines.length * 15) + 17);
  unitLines.forEach((line, i) => print(doc, line, 40, y + i * 17.5, 14, ink, true));
  kindLines.forEach((line, i) => print(doc, line, 555, y + 1 + i * 15, 12, muted, false, 'right'));
  y += Math.max(unitLines.length * 17.5, kindLines.length * 15) + 17;

  const completed = evidence.filter(e => e.stage === 'after' && evidenceLiters(e, evidence) !== null);
  for (const after of completed) {
    const before = matchingBefore(after, evidence);
    if (!before) continue;
    const pointLines = linesFor(doc, after.point, 190, 21, true);
    const placeLines = linesFor(doc, after.location || '', 190, 11.3);
    const extra = Math.max(0, pointLines.length - 1) * 25 + Math.max(0, placeLines.length - 1) * 14;
    const cardH = 154 + extra;
    y = room(y, cardH);
    doc.setFillColor(...pale).rect(mm(40), mm(y), mm(515), mm(cardH), 'F');
    doc.setFillColor(...green).rect(mm(40), mm(y), mm(3.4), mm(cardH), 'F');
    label('Ensaio ' + String(after.test || 1).padStart(2, '0') + '  /  ' + utility(v, after.service), 56, y + 14);
    pointLines.forEach((l, i) => print(doc, l, 56, y + 30 + i * 25, 21, ink, true));
    placeLines.forEach((l, i) => print(doc, l, 57, y + 58 + (pointLines.length - 1) * 25 + i * 14, 11.3, muted));
    const amount = formatQuantity(evidenceLiters(after, evidence)!) + ' L';
    text(doc, 43, green, true);
    const size = Math.min(43, 43 * mm(195) / doc.getTextWidth(amount));
    print(doc, amount, 54, y + 71 + extra, size, green, true);
    print(doc, 'Variação entre as leituras', 57, y + 130 + extra, 10.2, muted);
    doc.setFillColor(...line).rect(mm(257), mm(y + 21), mm(.7), mm(112 + extra), 'F');
    for (const [row, item] of [before, after].entries()) {
      const top = y + 17 + row * 59;
      print(doc, row ? 'Leitura após o teste' : 'Leitura antes do teste', 273, top, 10.6, muted);
      const reading = quantity(item.reading,'m³');
      text(doc, 19, ink, true);
      const size = Math.min(19, 19 * mm(172) / doc.getTextWidth(reading));
      print(doc, reading, 273, top + 16, size, ink, true);
      reference(doc, pending, evidence.indexOf(item), 538, top + 21);
    }
    rule(doc, y + 66, 273, 265);
    y += cardH + 22;
  }
  const oldResults = legacyResults(v);
  if (!completed.length && oldResults.length) {
    y = room(y, 66);
    print(doc, 'Resultados registrados', 40, y, 19, purple, true); y += 31;
    for (const row of oldResults) {
      y = room(y, 30);
      print(doc, row.value, 555, y, 14, green, true, 'right');
      y = paragraph(row.label, 40, y, 375, 11.5) + 5;
      rule(doc, y); y += 12;
    }
    y += 10;
  }
  for (const e of evidence.filter(e => e.stage.startsWith('heater'))) {
    y = room(y, 136);
    print(doc, e.point, 40, y, 19, purple, true);
    reference(doc, pending, evidence.indexOf(e), 555, y + 5);
    print(doc, e.location || '', 40, y + 25, 10.7, muted);
    rule(doc, y + 47);
    label('Temperatura do aquecedor', 40, y + 62); label('Temperatura de teste de gás', 314, y + 62);
    print(doc, quantity(e.heaterTemperature,'°C') || '—', 39, y + 78, 22, ink, true);
    print(doc, quantity(e.gasTestTemperature,'°C') || '—', 313, y + 78, 22, ink, true);
    doc.setFillColor(...line).rect(mm(294),mm(y + 62),mm(.65),mm(39),'F');
    print(doc, 'Classificação registrada', 40, y + 116, 10.2, muted);
    y = paragraph(procedure(e), 189, y + 114, 366, 11.6, ink, true) + 24;
  }

  const initials = evidence.filter(e => e.stage === 'initial');
  if (initials.length) {
    y = room(y, 87);
    print(doc, 'Identificação dos medidores', 40, y, 16, purple, true);
    const columns = [40, 110, 225, 342, 475], widths = [64, 105, 105, 118, 80];
    const header = (top: number) => {
      rule(doc, top);
      ['Serviço','Leitura inicial','Transmissor','Série do medidor','Evidência'].forEach((s,i) => label(s, columns[i], top + 12));
      return top + 35;
    };
    y = header(y + 29);
    for (const e of initials) {
      const i = evidence.indexOf(e), p = photos[i];
      const cells = [utility(v,e.service), quantity(e.reading,'m³') || '—', p.transmitter || '—', p.serial || '—', photoName(i + 1)];
      const wrapped = cells.map((s,j) => linesFor(doc, s, widths[j], j === 4 ? 9.6 : 11.5, j === 0 || j === 4));
      const rowH = Math.max(...wrapped.map(l => l.length)) * 14 + 13;
      if (y + rowH > 779) y = header(newPage());
      wrapped.forEach((cell,j) => cell.forEach((l,k) => print(doc, l, columns[j], y + k * 14, j === 4 ? 9.6 : 11.5, j === 4 ? purple : ink, j === 4 || j === 0)));
      mark(doc,pending,i,mm(columns[4]),mm(y),mm(widths[4]),mm(rowH));
      rule(doc, y + rowH - 6);
      y += rowH;
    }
    y += 18;
  }
  const points = evidence.filter(e => e.stage === 'consumption');
  if (points.length) {
    y = room(y, 54);
    print(doc, 'Outros pontos documentados', 40, y, 15, purple, true); y += 28;
    for (let i = 0; i < points.length; i += 2) {
      const pair = points.slice(i, i + 2);
      const lines = pair.map(e => linesFor(doc,[e.point,e.observation].filter(Boolean).join(' · '), 179, 11.3));
      const rowH = Math.max(...lines.map(l => l.length)) * 14 + 13;
      y = room(y,rowH);
      pair.forEach((e,j) => {
        lines[j].forEach((l,k) => print(doc, l, j ? 315 : 40, y + k * 14, 11.3));
        reference(doc,pending,evidence.indexOf(e),j ? 555 : 287,y + 1);
      });
      y += rowH;
    }
  }
  y = room(y, 64); rule(doc, y); y += 17;
  for (const [role, name] of [['Técnico responsável',v.tecnico],['Morador que acompanhou a vistoria',v.responsavel_unidade]]) {
    y = room(y, 24);
    label(role, 40, y + 4);
    y = paragraph(name || 'Não informado',314,y,241,13.2,ink,true) + 10;
  }

  y = newPage();
  y = paragraph([v.condominio,block,unit].filter(Boolean).join('   /   ').toLocaleUpperCase('pt-BR'), 40, 91, 515, 9.2, green, true) + 4;
  y = paragraph('Registro da vistoria',39,y,517,32,purple,true) + 15;
  print(doc, 'Constatação técnica', 40, y, 16, purple, true); y += 26;
  const recorded = completed.length ? completed.map(e => e.point + ' · teste ' + (e.test || 1) + ' · ' + formatQuantity(evidenceLiters(e, evidence)!) + ' L').join('. ') + '.' : '';
  const technical = [recorded, oldResults.length ? oldResults.map(r => r.label + ' (' + r.value + ')').join('. ') + '.' : ''].filter(Boolean).join(' ');
  y = paragraph(v.constatacao_tecnica?.trim() || technical || (photos.length ? 'Foram documentados ' + photos.length + (photos.length === 1 ? ' registro fotográfico.' : ' registros fotográficos.') : 'Os dados da vistoria estão detalhados a seguir.'), 40, y, 515, 12.2) + 21;
  if (photos.length) {
    y = room(y,80);
    print(doc, 'Índice fotográfico', 40, y, 18.5, purple, true);
    const header = (top: number) => {
      rule(doc, top);
      ['Foto','Ponto de consumo','Procedimento','Pág.'].forEach((s,i) => label(s, [40,89,300,513][i], top + 11));
      return top + 34;
    };
    y = header(y + 31);
    photos.forEach((p, i) => {
      const point = [p.point,p.initial ? '' : p.location || p.observation].filter(Boolean).join(' · ');
      const a = linesFor(doc,point,204,10.8), b = linesFor(doc,p.procedure || 'Registro fotográfico',202,10.8);
      const rowH = Math.max(a.length, b.length) * 13 + 16;
      if (y + rowH > 779) y = header(newPage());
      print(doc, String(i + 1).padStart(2,'0'), 40, y, 11.6, purple, true);
      a.forEach((l,k) => print(doc,l,89,y + 13*k,10.8));
      b.forEach((l,k) => print(doc,l,300,y + 13*k,10.8));
      pending.push({ from:doc.getCurrentPageInfo().pageNumber, photo:i, x:mm(40), y:mm(y - 3), w:mm(515), h:mm(rowH - 2),
        numberCell:{x:mm(513),y:mm(y + 8.5)} });
      rule(doc, y + rowH - 8); y += rowH;
    });
    y += 32;
  }
  return mm(room(y, 28)) + mm(12);
}

function stamp(p: ReportPhoto): string {
  const date = p.timestamp ? new Date(p.timestamp) : undefined;
  if (!date || !Number.isFinite(date.getTime())) return 'Data da foto não registrada';
  const day = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const clock = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false });
  return (p.timeOrigin === 'capture' ? 'Capturada em ' : 'Incluída em ') + day + ' às ' + clock;
}

export function drawReportPhotos(doc: jsPDF, v: Vistoria, logo: string, photos: ReportPhoto[], pending: PhotoLink[]) {
  const pages: number[] = [];
  const margin = mm(44);
  const col = pageW - 2 * margin;
  const bottom = mm(754);
  const white: RGB = [255, 255, 255];

  for (const [index, p] of photos.entries()) {
    const startSheet = (continued = false) => {
      doc.addPage();
      masthead(doc, v, logo);
      text(doc, 8.5, green, true);
      doc.text('REGISTRO FOTOGRÁFICO' + (continued ? ' · CONTINUAÇÃO' : ''), margin, 32.1);
      text(doc, 10.5, purple, true);
      doc.text('Foto ' + (index + 1) + ' de ' + photos.length, pageW - margin, 32.1, { align: 'right' });
      return 43.7 + mm(4.0);
    };

    let y = startSheet();
    text(doc, 23, purple, true);
    const titleLines = doc.splitTextToSize(p.point || 'Ponto não registrado', col) as string[];
    for (const title of titleLines) {
      if (y + 10 > bottom) y = startSheet(true);
      text(doc, 23, purple, true);
      doc.text(title, margin, y);
      y += 9.3;
    }

    const fields: [string, string | undefined][] = [];
    if (p.procedure === 'Leitura inicial') {
      fields.push(['Procedimento', p.procedure], ['Transmissor', p.transmitter], ['Série do medidor', p.serial?.toUpperCase()]);
    } else {
      fields.push(['Serviço', p.service], ['Local', p.location], ['Procedimento', p.procedure], ['Observação', p.observation]);
    }

    const valueX = margin + 40;
    for (const [label, val] of fields) {
      if (!val?.trim()) continue;
      text(doc, 11.5);
      const lines = doc.splitTextToSize(val.trim(), pageW - margin - valueX) as string[];
      for (let i = 0; i < lines.length; i++) {
        const continued = y + 7 > bottom;
        if (continued) y = startSheet(true);
        if (i === 0 || continued) {
          text(doc, 10.5, muted, true);
          doc.text(label, margin, y);
        }
        text(doc, 11.5);
        doc.text(lines[i], valueX, y);
        y += 5;
      }
      doc.setDrawColor(...line).setLineWidth(0.15).line(margin, y - 2.2, pageW - margin, y - 2.2);
      y += 4.8;
    }

    const minBand = Math.min(col, Math.max(55, p.metrics.length * 43));
    function caption(width: number) {
      const cellW = width / Math.max(p.metrics.length, 1);
      const cells = p.metrics.map(m => {
        text(doc, 9.5, muted, true);
        const labels = doc.splitTextToSize(m.label, cellW - 7.2) as string[];
        text(doc, 13, purple, true);
        const values = doc.splitTextToSize(m.value, cellW - 7.2) as string[];
        return { ...m, labels, values };
      });
      const labelH = Math.max(0, ...cells.map(c => c.labels.length * 4.05));
      const valueH = Math.max(0, ...cells.map(c => c.values.length * 5.3));
      return { cells, cellW, labelH, h: cells.length ? 5.9 + labelH + valueH : 0 };
    }
    const reserve = p.metrics.length ? caption(minBand).h + 5.8 : 0;
    if (bottom - y - reserve < 55) y = startSheet(true);
    const time = stamp(p);
    text(doc, 10, muted);
    doc.text(time, margin, y);
    y += 6.15;

    let image: ReturnType<typeof doc.getImageProperties>;
    try {
      image = doc.getImageProperties(p.image);
      if (!(image.width > 0 && image.height > 0)) throw new Error('Dimensão inválida');
    } catch {
      throw new Error('Não foi possível abrir a ' + photoName(index + 1) + ' para gerar o laudo. Confira essa imagem na vistoria.');
    }
    const imageScale = Math.min((col - mm(2)) / image.width, (bottom - y - reserve) / image.height);
    const imageW = image.width * imageScale;
    const imageH = image.height * imageScale;
    const left = (pageW - imageW) / 2;
    // Center landscape evidence on the page. A long caption or a tall portrait constrains that center.
    y = Math.max(y, Math.min(mm(421) - imageH / 2, bottom - reserve - imageH));
    try {
      doc.addImage(p.image, image.fileType, left, y, imageW, imageH, undefined, 'FAST');
    } catch {
      throw new Error('Não foi possível incorporar a ' + photoName(index + 1) + ' ao laudo. Confira essa imagem na vistoria.');
    }
    doc.setDrawColor(...line).setLineWidth(0.18).rect(left, y, imageW, imageH);
    pages[index] = doc.getCurrentPageInfo().pageNumber;

    text(doc, 10.5, white, true);
    const badgeW = doc.getTextWidth(time) + 6;
    const scale = Math.min(1, imageW / (badgeW + 3.4), imageH / 11);
    const bx = left + imageW - (badgeW + 1.7) * scale;
    const by = y + imageH - 10.5 * scale;
    doc.saveGraphicsState();
    doc.setGState(new GState({ opacity: 0.76 }));
    doc.setFillColor(18, 22, 23).roundedRect(bx, by, badgeW * scale, 8.5 * scale, 1.25 * scale, 1.25 * scale, 'F');
    doc.restoreGraphicsState();
    text(doc, 10.5 * scale, white, true);
    doc.text(time, bx + 3 * scale, by + 5 * scale);

    if (!p.metrics.length) continue;
    const bandW = Math.max(minBand, imageW);
    const bandX = (pageW - bandW) / 2;
    const bandY = y + imageH + 2.1;
    const band = caption(bandW);
    doc.setFillColor(...pale).rect(bandX, bandY, bandW, band.h, 'F');
    doc.setDrawColor(...green).setLineWidth(0.35).line(bandX, bandY, bandX + bandW, bandY);
    band.cells.forEach((cell, i) => {
      const x = bandX + i * band.cellW;
      if (i > 0) doc.setDrawColor(...line).setLineWidth(0.18).line(x, bandY + 2.6, x, bandY + band.h - 2.6);
      text(doc, 9.5, muted, true);
      cell.labels.forEach((label, n) => doc.text(label, x + 3.6, bandY + 5.7 + n * 4.05));
      text(doc, 13, cell.label === 'Resultado do teste' ? green : purple, true);
      cell.values.forEach((value, n) => doc.text(value, x + 3.6, bandY + 6.9 + band.labelH + n * 5.3));
    });
  }

  for (const link of pending) {
    const target = pages[link.photo];
    if (!target) continue;
    doc.setPage(link.from);
    if (link.numberCell) {
      text(doc, 10, ink);
      doc.text(String(target), link.numberCell.x, link.numberCell.y);
    }
    doc.link(link.x, link.y, link.w, link.h, { pageNumber: target });
  }
}
