import { GState, type jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Vistoria } from '../db/database';
import { evidenceLiters, formatQuantity, matchingBefore, procedureLabel } from './evidence';

type RGB = [number, number, number];
const purple: RGB = [64, 47, 115];
const green: RGB = [20, 112, 75];
const ink: RGB = [31, 43, 50];
const muted: RGB = [75, 94, 98];
const line: RGB = [210, 222, 216];
const pale: RGB = [241, 247, 243];
const margin = 17;
const pageW = 210;
const col = pageW - 2 * margin;

type Metric = { label: string; value: string };
type ReportPhoto = {
  image: string;
  point: string;
  procedure?: string;
  location?: string;
  observation?: string;
  timestamp?: string;
  timeOrigin?: string;
  metrics: Metric[];
};
export type PhotoLink = { from: number; photo: number; x: number; y: number; w: number; h: number };

const photoName = (n: number) => 'Foto ' + String(n).padStart(2, '0');
const quantity = (value: string | undefined, unit: string) => value?.trim() ? value.trim() + ' ' + unit : '';
const metric = (label: string, value: string): Metric[] => value ? [{ label, value }] : [];
const photoService = (s: string) => (({ AF: 'Água fria', AQ: 'Água quente', 'Gás': 'Gás' }) as Record<string, string>)[s] || s;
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
    return {
      image: e.image, point: e.point, procedure: procedureLabel(e), location: e.stage === 'consumption' ? undefined : e.location,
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

export function reportWatermark(doc: jsPDF, logo: string) {
  if (!logo) return;
  doc.saveGraphicsState();
  try {
    doc.setGState(new GState({ opacity: 0.035 }));
    fitImage(doc, logo, 56, 132, 98, 33);
  } finally { doc.restoreGraphicsState(); }
}

function masthead(doc: jsPDF, v: Vistoria, logo: string) {
  if (logo) fitImage(doc, logo, margin, 8, 41, 14);
  else { text(doc, 18, green, true); doc.text('Ecowave',margin,18); }
  text(doc, 8, purple, true);
  doc.text(visitCode(v) ? 'VISTORIA  ' + visitCode(v) : 'ECOWAVE VISTORIAS', pageW-margin,13,{align:'right'});
  text(doc, 8, muted);
  doc.text(paperDate(v),pageW-margin,19,{align:'right'});
  doc.setDrawColor(...line).setLineWidth(0.22).line(margin,26,pageW-margin,26);
  doc.setDrawColor(...green).setLineWidth(0.9).line(margin,26,margin+15,26);
}

const flowY = (doc: jsPDF) => (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
function available(doc: jsPDF, y: number, needed: number): number {
  if (y+needed <= 271) return y;
  doc.addPage();
  return 20;
}
function heading(doc: jsPDF, title: string, y: number) {
  text(doc, 12, purple, true); doc.text(title,margin,y);
}
function wrap(doc: jsPDF, str: string, x: number, y: number, width: number, size: number, color: RGB=ink, bold=false) {
  text(doc,size,color,bold);
  const lines = doc.splitTextToSize(str,width) as string[];
  const step = size*0.44;
  for (const l of lines) {
    y=available(doc,y,step);
    doc.text(l,x,y);
    y+=step;
  }
  return y;
}
function mark(doc: jsPDF, pending: PhotoLink[], photo: number, x: number, y: number, w: number, h: number) {
  pending.push({ from:doc.getCurrentPageInfo().pageNumber,photo,x,y,w,h });
}
function photoRef(doc: jsPDF, pending: PhotoLink[], i: number, y: number) {
  if (i < 0) return;
  text(doc,8.5,purple,true);
  const label=photoName(i+1);
  doc.text(label,pageW-margin-4,y,{align:'right'});
  mark(doc,pending,i,pageW-margin-5-doc.getTextWidth(label),y-4,doc.getTextWidth(label)+2,6);
}

export function drawOpening(doc: jsPDF, v: Vistoria, logo: string, photos: ReportPhoto[], pending: PhotoLink[]): number {
  masthead(doc,v,logo);
  text(doc,8,green,true);
  doc.text('LAUDO TÉCNICO DE VISTORIA',margin,36);
  let y=wrap(doc,v.condominio || 'Vistoria técnica',margin,49,col,25,purple,true);
  const unit=[v.bloco && 'Bloco '+v.bloco,v.unidade && 'Apartamento '+v.unidade].filter(Boolean).join('  ·  ');
  y=wrap(doc,unit,margin,y+1,col,12,ink,true);
  y=wrap(doc,[v.tipo_vistoria,v.subtipo_vistoria].filter(Boolean).join(' · '),margin,y+2,col,9,muted)+7;
  const evidence = v.evidencias || [];
  const completed = evidence.filter(e=>e.stage === 'after' && evidenceLiters(e,evidence)!==null);
  for (const after of completed) {
    const before=matchingBefore(after,evidence);
    if (!before) continue;
    const result=evidenceLiters(after,evidence);
    y=available(doc,y,53);
    const title=photoService(after.service)+' · '+after.point;
    text(doc,11,ink,true);const titleLines=doc.splitTextToSize(title,col-8) as string[];
    const cardH=43+titleLines.length*4.5;
    y=available(doc,y,cardH);
    doc.setFillColor(...pale).rect(margin,y,col,cardH,'F');
    doc.setFillColor(...green).rect(margin,y,1,cardH,'F');
    text(doc,8,green,true);doc.text('ENSAIO '+String(after.test || 1).padStart(2,'0'),margin+5,y+7);
    text(doc,11,ink,true);doc.text(titleLines,margin+5,y+14);
    const at=y+17+titleLines.length*4.5;
    text(doc,20,green,true); const amount=formatQuantity(result!)+' L';
    if(doc.getTextWidth(amount)>73)doc.setFontSize(Math.max(8,20*73/doc.getTextWidth(amount)));
    doc.text(amount,margin+5,at+9);
    text(doc,8,muted);doc.text('Variação entre as leituras',margin+5,at+16);
    const x=margin+84;
    text(doc,8,muted);doc.text('Antes do teste',x,at);
    text(doc,11,ink,true);doc.text(quantity(before.reading,'m³'),x,at+6,{maxWidth:60});
    photoRef(doc,pending,evidence.indexOf(before),at+6);
    text(doc,8,muted);doc.text('Após o teste',x,at+13);
    text(doc,11,ink,true);doc.text(quantity(after.reading,'m³'),x,at+19,{maxWidth:60});
    photoRef(doc,pending,evidence.indexOf(after),at+19);
    y+=cardH+8;
  }
  if (!completed.length) {
    const values: Metric[] = [];
    for (const [index,test] of (v.testes || []).entries()) {
      const parse = (s: string) => /^[0-9]+([.,][0-9]+)?$/.test(s?.trim()) ? Number(s.replace(',', '.')) : NaN;
      const before = parse(test.leitura_antes);
      const after = parse(test.leitura_depois);
      if (Number.isFinite(before) && Number.isFinite(after) && after >= before) {
        values.push({ label: 'Teste ' + (index + 1) + ' · ' + test.leitura_antes + ' a ' + test.leitura_depois + ' m³',
          value: formatQuantity((after - before) * 1000) + ' L' });
      }
    }
    for (const a of v.afericoes_medidores || []) {
      if (a.leitura_antes && a.leitura_depois && Number.isFinite(a.litros_medidos_hidrometro) && a.status !== 'invalido')
        values.push({label:'Aferição · Hidrômetro '+a.tipo,value:formatQuantity(a.litros_medidos_hidrometro)+' L'});
    }
    for (const p of v.pontos_consumo_itens || []) {
      if (!p.nao_se_aplica && p.litros_10s && Number.isFinite(p.vazao_l_min))
        values.push({label:'Vazão · '+p.local,value:formatQuantity(p.vazao_l_min)+' L/min'});
    }
    if (values.length) {
      y=available(doc,y,29);
      heading(doc,'Resultados registrados',y);
      autoTable(doc,{startY:y+3,margin:{left:margin,right:margin,top:18,bottom:22},theme:'plain',
        body:values.map(m=>[m.label,m.value]),styles:{fontSize:10,textColor:ink,cellPadding:2.6,fillColor:pale},
        columnStyles:{1:{textColor:green,fontStyle:'bold',halign:'right'}}});
      y=flowY(doc)+8;
    }
  }
  const heaters=evidence.filter(e=>e.stage.startsWith('heater'));
  for (const e of heaters) {
    y=available(doc,y,40);
    heading(doc,'Aquecedor a gás',y+3);photoRef(doc,pending,evidence.indexOf(e),y+3);
    y=wrap(doc,[e.location,procedureLabel(e)].filter(Boolean).join(' · '),margin,y+10,col,9,muted);
    text(doc,8,muted,true);doc.text('TEMPERATURA DO AQUECEDOR',margin,y+5);doc.text('TEMPERATURA DE TESTE DE GÁS',margin+col/2,y+5);
    text(doc,14,ink,true);doc.text(quantity(e.heaterTemperature,'°C')||'—',margin,y+13);doc.text(quantity(e.gasTestTemperature,'°C')||'—',margin+col/2,y+13);
    y+=23;
  }
  const rawRows=evidence.filter(e=>e.stage==='initial');
  if(rawRows.length){
    y=available(doc,y,25);heading(doc,'Identificação dos medidores',y);
    autoTable(doc,{startY:y+3,margin:{left:margin,right:margin,top:18,bottom:22},theme:'plain',
      head:[['Serviço','Leitura inicial','Transmissor','Série do medidor','Evidência']],
      body:rawRows.map(e=>{
        const suffix=e.service==='AF'?'agua':e.service==='AQ'?'aq':'gas';
        const dg=v.dados_gerais;
        return [photoService(e.service),quantity(e.reading,'m³')||'—',dg?.[`serial_transmissor_${suffix}`]||'—',
          dg?.[`serial_medidor_${suffix}`]?.toUpperCase()||'—',photoName(evidence.indexOf(e)+1)];
      }),
      styles:{fontSize:9,cellPadding:2.1,textColor:ink},headStyles:{textColor:green},
      didDrawCell:d=>{if(d.section==='body' && d.column.index===4)mark(doc,pending,evidence.indexOf(rawRows[d.row.index]),d.cell.x,d.cell.y,d.cell.width,d.cell.height);}
    });y=flowY(doc)+8;
  }
  for (const [label,value] of [['Técnico responsável',v.tecnico],['Morador que acompanhou a vistoria',v.responsavel_unidade]]) {
    y=available(doc,y,13);text(doc,8,muted,true);doc.text(label,margin,y);
    y=wrap(doc,value||'Não informado',margin+76,y,col-76,10,ink,true)+3;
  }
  if(photos.length){
    y=available(doc,y+3,28);heading(doc,'Índice fotográfico',y);
    autoTable(doc,{startY:y+3,margin:{left:margin,right:margin,top:18,bottom:22},theme:'plain',
      head:[['Foto','Ponto','Procedimento']],body:photos.map((p,i)=>[photoName(i+1),[p.point,p.location||p.observation].filter(Boolean).join(' · '),p.procedure||'Registro fotográfico']),
      styles:{fontSize:8.5,cellPadding:2,textColor:ink},headStyles:{textColor:green},columnStyles:{0:{textColor:purple,fontStyle:'bold',cellWidth:23}},
      didDrawCell:d=>{if(d.section==='body'&&d.column.index===0)mark(doc,pending,d.row.index,d.cell.x,d.cell.y,d.cell.width,d.cell.height);}
    });y=flowY(doc)+9;
  }
  return available(doc,y+2,35);
}

function stamp(p: ReportPhoto): string {
  if (!p.timestamp) return 'Horário individual não registrado';
  const time=new Date(p.timestamp);
  if (Number.isNaN(time.getTime())) return 'Horário individual não registrado';
  const formatted=time.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
  return (p.timeOrigin === 'capture' ? 'Capturada em ' : 'Incluída em ')+formatted;
}

export function drawReportPhotos(doc: jsPDF,v: Vistoria,logo: string,photos: ReportPhoto[],pending: PhotoLink[]) {
  const pages:number[]=[];
  photos.forEach((p,i)=>{
    doc.addPage();pages.push(doc.getCurrentPageInfo().pageNumber);masthead(doc,v,logo);
    text(doc,8,green,true);doc.text('REGISTRO FOTOGRÁFICO',margin,36);
    text(doc,9,purple,true);doc.text(photoName(i+1)+' de '+photos.length,pageW-margin,36,{align:'right'});
    let y=wrap(doc,p.point,margin,47,col,19,purple,true);
    for (const [label,value] of [['Procedimento',p.procedure],['Local',p.location],['Observação',p.observation]] as const) {
      if(!value)continue;
      y=available(doc,y+2,9);text(doc,8,muted,true);doc.text(label,margin,y);
      y=wrap(doc,value,margin+31,y,col-31,9)+2;
    }
    y=available(doc,y+3,126);
    const boxH=255-y;
    let bounds;
    try { bounds=fitImage(doc,p.image,margin,y,col,boxH); }
    catch { throw new Error('Não foi possível abrir a '+photoName(i+1)+' para gerar o laudo. Confira essa imagem na vistoria.'); }
    const stampText=stamp(p);
    text(doc,8,white,true);
    const labelW=doc.getTextWidth(stampText)+6;
    const sx=Math.max(margin,Math.min(pageW-margin-labelW,bounds.x+bounds.w-labelW));
    const sy=bounds.y+bounds.h-8;
    doc.setFillColor(...ink).rect(sx,sy,labelW,7,'F');
    doc.text(stampText,sx+3,sy+4.8);
    const captionY=bounds.y+bounds.h+2;
    if (p.metrics.length) {
      const captionW=bounds.w;
      const cx=bounds.x;

      const stacked=captionW/p.metrics.length<49;
      const fieldW=stacked ? captionW : captionW/p.metrics.length;
      doc.setFillColor(...pale).rect(cx,captionY,captionW,stacked?10*p.metrics.length+2:18,'F');
      p.metrics.forEach((m,j)=>{
        const x=cx+(stacked?0:j*fieldW)+2.5;
        const top=captionY+(stacked?10*j:0);
        text(doc,8,muted);doc.text(m.label,x,top+4);
        text(doc,11,m.label==='Resultado do teste'?green:ink,true);doc.text(m.value,x,top+(stacked?9:12),{maxWidth:fieldW-5});
      });
    }
  });
  for(const l of pending){
    if(!pages[l.photo])continue;
    doc.setPage(l.from);doc.link(l.x,l.y,l.w,l.h,{pageNumber:pages[l.photo]});
  }
}
const white:RGB=[255,255,255];
