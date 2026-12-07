import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Vistoria, DadosGerais } from '../db/database';

import { drawOpening, drawReportPhotos, reportPhotos, reportWatermark, type PhotoLink } from './photoReport';

export function reportFilename(v: Partial<Pick<Vistoria, 'condominio' | 'bloco' | 'unidade'>>): string {
  function clean(value: string | undefined, maxBytes: number) {
    const normalized = (value || '').replace(/[<>:"/\\|?*]|\p{Cc}/gu, ' ')
      .replace(/\s+/g, ' ').trim().replace(/^[. ]+|[. ]+$/g, '');
    const encoder = new TextEncoder();
    let result = '';
    let bytes = 0;
    for (const character of normalized) {
      bytes += encoder.encode(character).length;
      if (bytes > maxBytes) break;
      result += character;
    }
    return result.replace(/[. ]+$/g, '');
  }
  const name = clean(v.condominio, 109) || 'Condomínio';
  const block = clean(v.bloco, 44);
  const unit = clean(v.unidade, 64);
  return [name, block && (/^bloco\b/i.test(block) ? block : 'Bloco ' + block),
    unit && (/^(apto|apartamento|unidade)\b/i.test(unit) ? unit : 'Apto ' + unit)]
    .filter(Boolean).join(' - ') + '.pdf';
}

export const generatePDF = async (v: Vistoria, logoUrl?: string): Promise<string> => {
  const doc = new jsPDF({ compress: true });
  doc.setProperties({ title: reportFilename(v).slice(0, -4), author: 'Ecowave', subject: 'Laudo técnico de vistoria' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 14.12;

  // Cores editoriais do laudo
  const colorGreen: [number, number, number] = [20, 112, 75];
  const colorPurple: [number, number, number] = [80, 65, 135];
  const colorLightGray: [number, number, number] = [248, 250, 252];
  const colorDarkGray: [number, number, number] = [27, 38, 46];
  const colorBorder: [number, number, number] = [201, 209, 209];

  const getBase64FromUrl = async (url: string): Promise<string> => {
    if (url.startsWith('data:image/')) return url;
    try {
      const response = await fetch(url);
      if (!response.ok) return '';
      const blob = await response.blob();
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve((reader.result as string) || '');
        reader.readAsDataURL(blob);
      });
    } catch { 
      return ''; 
    }
  };

  let logoBase64 = '';
  if (logoUrl) {
    try {
      logoBase64 = await getBase64FromUrl(logoUrl);
    } catch (e) {
      console.warn('Erro ao carregar logo para PDF', e);
    }
  }

  const footerLocation = [
    'Ecowave',
    v.bloco?.trim() && (/^bloco\b/i.test(v.bloco.trim()) ? v.bloco.trim() : 'Bloco ' + v.bloco.trim()),
    v.unidade?.trim() && (/^unidade\b/i.test(v.unidade.trim()) ? v.unidade.trim() : 'Unidade ' + v.unidade.trim())
  ].filter(Boolean).join('  ·  ');
  const addFooter = (pageNum: number, totalPages: number, firstPhotoPage: number) => {
    const ruleY = height - 18;
    doc.setDrawColor(...colorBorder).setLineWidth(0.23);
    doc.line(margin, ruleY, width - margin, ruleY);
    doc.setFont('helvetica', 'normal').setFontSize(8.7).setTextColor(79, 92, 97);
    const footer = pageNum < firstPhotoPage ? 'Ecowave  ·  Laudo técnico' : footerLocation;
    const footerLines = doc.splitTextToSize(footer, width - 2 * margin - 42) as string[];
    doc.text(footerLines.length > 1 ? footerLines[0] + '…' : footer, margin, ruleY + 7);
    doc.setFont('helvetica', 'bold').setFontSize(9.5).setTextColor(...colorPurple);
    doc.text(`Página ${pageNum} de ${totalPages}`, width - margin, ruleY + 7, { align: 'right' });
  };

  const isAltoConsumo = v.tipo_vistoria === 'Alto Consumo' || v.tipo_vistoria === 'alto_consumo';
  const isTroca = v.tipo_vistoria === 'Troca de Equipamento';
  const isReconfiguracao = v.tipo_vistoria === 'Reconfiguração de Equipamento';

  const isAF = !v.subtipo_vistoria
    ? (v.tipo_vistoria === 'agua' || v.tipo_vistoria === 'agua_gas' || v.tipo_vistoria === 'ponto_consumo' || !v.tipo_vistoria)
    : (v.subtipo_vistoria.includes('AF') || v.subtipo_vistoria.includes('Água'));

  const isAQ = v.subtipo_vistoria ? v.subtipo_vistoria.includes('AQ') : false;
  const isGas = !v.subtipo_vistoria
    ? (v.tipo_vistoria === 'gas' || v.tipo_vistoria === 'agua_gas')
    : (v.subtipo_vistoria.includes('Gás') || v.subtipo_vistoria.includes('gas'));

  const photos = reportPhotos(v);
  const links: PhotoLink[] = [];
  let currentY = drawOpening(doc, v, logoBase64, photos, links);
  const ensureRoom = (space: number) => {
    if (currentY + space > height - 23) {
      doc.addPage();
      currentY = 19;
    }
  };
  // --- SEÇÃO 1: PROCEDIMENTOS TÉCNICOS POR TIPO ---
  if (isTroca) {
    doc.setTextColor(...colorPurple);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text('REGISTRO DE TROCA DE EQUIPAMENTO', margin, currentY);
    const equipamento = v.subtipo_vistoria?.split(' - ')[0] || 'Troca de Medidor';
    const rows: string[][] = [];
    for (const item of v.trocas || []) {
      if (v.subtipo_vistoria && !v.subtipo_vistoria.includes(item.utilidade)) continue;
      if (equipamento !== 'Troca de Transmissor') rows.push([item.utilidade, 'Série do medidor', item.medidor_antes || '-', item.medidor_depois || '-']);
      if (equipamento !== 'Troca de Medidor') rows.push([item.utilidade, 'Série do transmissor', item.transmissor_antes || '-', item.transmissor_depois || '-']);
      rows.push([item.utilidade, 'Leitura (m³)', item.leitura_antes || '-', item.leitura_depois || '-']);
      if (item.observacao) rows.push([item.utilidade, 'Observações', item.observacao, '']);
    }
    autoTable(doc, {
      startY: currentY + 3,
      margin: { left: margin, right: margin, top: 18, bottom: 22 },
      head: [['UTILIDADE', 'REGISTRO', 'ANTES / RETIRADO', 'DEPOIS / INSTALADO']],
      body: rows.length ? rows : [['-', 'Dados da troca não informados', '-', '-']],
      theme: 'grid',
      headStyles: { fillColor: colorPurple, textColor: 255, fontSize: 8, cellPadding: 3 },
      bodyStyles: { fontSize: 8, cellPadding: 3, textColor: colorDarkGray },
      styles: { lineColor: colorBorder, lineWidth: 0.5 }
    });
    currentY = (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || currentY + 20;
    currentY += 7;
  } else if (isReconfiguracao) {
    // RECONFIGURAÇÃO DE EQUIPAMENTO
    doc.setTextColor(...colorPurple);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text('1. PROCEDIMENTO TÉCNICO DE RECONFIGURAÇÃO E SINCRONISMO', margin, currentY);

    const reconfRows = [
      [
        'Antes da Reconfiguração',
        'Registro fotográfico das condições iniciais do medidor, módulo transmissor e tela de leitura do sistema.',
        { content: 'REGISTRADO', styles: { textColor: colorGreen, fontStyle: 'bold' as const, halign: 'center' as const } }
      ],
      [
        'Após a Reconfiguração',
        'Registro fotográfico comprovando a reconfiguração dos parâmetros e sincronismo com a telemetria.',
        { content: 'CONCLUÍDO', styles: { textColor: colorGreen, fontStyle: 'bold' as const, halign: 'center' as const } }
      ]
    ];

    autoTable(doc, {
      startY: currentY + 3,
      margin: { left: margin, right: margin, top: 18, bottom: 22 },
      head: [['ETAPA DO PROCEDIMENTO', 'DESCRIÇÃO TÉCNICA DAS EVIDÊNCIAS', 'STATUS']],
      body: reconfRows,
      theme: 'grid',
      headStyles: { fillColor: colorPurple, textColor: 255, fontSize: 8, fontStyle: 'bold', cellPadding: 3 },
      bodyStyles: { fontSize: 8, cellPadding: 3, textColor: colorDarkGray },
      styles: { lineColor: colorBorder, lineWidth: 0.5 },
      columnStyles: {
        0: { cellWidth: 48, fontStyle: 'bold' },
        1: { halign: 'left' },
        2: { cellWidth: 28 }
      }
    });
    currentY = ((doc as any).lastAutoTable?.finalY || currentY + 20) + 7;

  } else if (isAltoConsumo) {
    // TABELA 1: Inspeção de Caixas Acopladas
    const caixasAtivas = (v.caixas_acopladas || []).filter(c => c.status !== 'nao_aplicavel');
    if (caixasAtivas.length > 0) {
      ensureRoom(31);
      doc.setTextColor(...colorPurple);
      doc.setFontSize(10.5);
      doc.setFont('helvetica', 'bold');
      doc.text('1. INSPEÇÃO PRELIMINAR DE CAIXAS ACOPLADAS (VASOS SANITÁRIOS)', margin, currentY);

      const caixasRows = caixasAtivas.map(c => {
        let statusLabel = 'EM CONFORMIDADE (SEM VAZAMENTO)';
        let statusColor: [number, number, number] = colorGreen;
        let diag = 'Vedação inferior e nível do ladrão normais';

        if (c.status === 'nao_verificado') {
          statusLabel = 'NÃO VERIFICADO';
          statusColor = colorDarkGray;
          diag = 'Inspeção pendente';
        } else if (c.status === 'vazamento_ladrao') {
          statusLabel = 'VAZAMENTO NO LADRÃO';
          statusColor = [220, 38, 38];
          diag = 'Nível de água acima do tubo extravasor (regulagem necessária)';
        } else if (c.status === 'vazamento_borracha') {
          statusLabel = 'VAZAMENTO NA VEDAÇÃO INFERIOR';
          statusColor = [220, 38, 38];
          diag = 'Borracha inferior desgastada com passagem contínua de água';
        } else if (c.status === 'vazamento_ambos') {
          statusLabel = 'VAZAMENTO NO LADRÃO E NA VEDAÇÃO';
          statusColor = [220, 38, 38];
          diag = 'Transbordamento no ladrão e falha simultânea na vedação';
        }

        if (c.observacao) diag += ` • ${c.observacao}`;

        return [
          c.local,
          { content: statusLabel, styles: { textColor: statusColor, fontStyle: 'bold' as const } },
          diag
        ];
      });

      autoTable(doc, {
        startY: currentY + 3,
        margin: { left: margin, right: margin, top: 18, bottom: 22 },
        head: [['LOCAL / AMBIENTE', 'STATUS DA VEDAÇÃO', 'DIAGNÓSTICO TÉCNICO']],
        body: caixasRows,
        theme: 'grid',
        headStyles: { fillColor: colorPurple, textColor: 255, fontSize: 8, fontStyle: 'bold', cellPadding: 3 },
        bodyStyles: { fontSize: 8, cellPadding: 2.8, textColor: colorDarkGray },
        styles: { lineColor: colorBorder, lineWidth: 0.5 },
        columnStyles: {
          0: { cellWidth: 42, fontStyle: 'bold' },
          1: { cellWidth: 55, halign: 'center' },
          2: { halign: 'left' }
        }
      });
      currentY = ((doc as any).lastAutoTable?.finalY || currentY + 20) + 7;
    }

    // TABELA 2: Aferição de Precisão do Medidor (Balde 10L)
    if (v.afericoes_medidores && v.afericoes_medidores.length > 0) {
      ensureRoom(31);
      doc.setTextColor(...colorPurple);
      doc.setFontSize(10.5);
      doc.setFont('helvetica', 'bold');
      doc.text('2. AFERIÇÃO DE PRECISÃO DO HIDRÔMETRO (BALDE GRADUADO DE 10 LITROS)', margin, currentY);

      const afericaoRows = v.afericoes_medidores.map(a => {
        const hasReadings = Boolean(a.leitura_antes?.trim() && a.leitura_depois?.trim());
        const status = hasReadings ? a.status : 'pendente';
        const isConforme = status === 'conforme';
        const desvio = a.desvio_percentual || 0;
        const colorResult: [number, number, number] = isConforme ? colorGreen : status === 'divergente' ? [220, 38, 38] : colorDarkGray;
        return [
          `Hidrômetro ${a.tipo}`,
          a.leitura_antes || '-',
          a.leitura_depois || '-',
          `${(a.litros_medidos_hidrometro || 0).toFixed(1)} L (${(a.diferenca_m3 || 0).toFixed(4)} m³)`,
          `${(a.volume_balde_litros || 10).toFixed(1)} L`,
          `${desvio > 0 ? '+' : ''}${desvio.toFixed(1)}%`,
          { content: isConforme ? 'CONFORME' : status === 'divergente' ? 'DIVERGENTE' : status === 'invalido' ? 'DADOS INVÁLIDOS' : 'NÃO AFERIDO', styles: { textColor: colorResult, fontStyle: 'bold' as const } }
        ];
      });

      autoTable(doc, {
        startY: currentY + 3,
        margin: { left: margin, right: margin, top: 18, bottom: 22 },
        head: [['MEDIDOR', 'LEITURA INICIAL', 'LEITURA FINAL', 'VOLUME REGISTRADO', 'BALDE GRADUADO', 'DESVIO (%)', 'RESULTADO']],
        body: afericaoRows,
        theme: 'grid',
        headStyles: { fillColor: colorPurple, textColor: 255, fontSize: 7.5, fontStyle: 'bold', halign: 'center', cellPadding: 3 },
        bodyStyles: { fontSize: 8, halign: 'center', cellPadding: 2.8, textColor: colorDarkGray },
        styles: { lineColor: colorBorder, lineWidth: 0.5 },
        columnStyles: { 
          0: { halign: 'left', fontStyle: 'bold', cellWidth: 26 },
          6: { fontStyle: 'bold', cellWidth: 25 }
        }
      });
      currentY = ((doc as any).lastAutoTable?.finalY || currentY + 20) + 7;
    }

    // TABELA 3: Mapeamento de Vazão dos Pontos de Consumo
    const pontosAtivos = (v.pontos_consumo_itens || []).filter(p => !p.nao_se_aplica && p.litros_10s);
    if (pontosAtivos.length > 0) {
      ensureRoom(31);
      doc.setTextColor(...colorPurple);
      doc.setFontSize(10.5);
      doc.setFont('helvetica', 'bold');
      doc.text('3. MAPEAMENTO DE VAZÃO DOS PONTOS DE CONSUMO (LITROS POR MINUTO)', margin, currentY);

      const pontosRows = pontosAtivos.map(p => {
        const vazao = p.vazao_l_min || 0;
        let statusVazao = 'NORMAL';
        let statusColor: [number, number, number] = [59, 130, 246]; // Azul

        if (p.categoria === 'ducha_gas') {
          if (vazao <= 8.0) {
            statusVazao = 'ECONÔMICA (0 A 8 L/min)';
            statusColor = colorGreen;
          } else if (vazao <= 13.0) {
            statusVazao = 'NORMAL (9 A 13 L/min)';
            statusColor = [59, 130, 246];
          } else {
            statusVazao = 'ALTO CONSUMO (> 13 L/min)';
            statusColor = [220, 38, 38];
          }
        } else {
          // Torneira, Chuveiro Elétrico e Ducha Higiênica
          if (vazao <= 5.0) {
            statusVazao = 'ECONÔMICO (0 A 5 L/min)';
            statusColor = colorGreen;
          } else if (vazao <= 7.0) {
            statusVazao = 'NORMAL (5 A 7 L/min)';
            statusColor = [59, 130, 246];
          } else {
            statusVazao = 'ALTO CONSUMO (> 7 L/min)';
            statusColor = [220, 38, 38];
          }
        }

        const catLabel = p.categoria === 'ducha_gas' 
          ? 'Ducha ou Chuveiro a Gás' 
          : p.categoria === 'chuveiro_eletrico' 
          ? 'Chuveiro Elétrico' 
          : p.categoria === 'ducha_higienica' 
          ? 'Ducha Higiênica' 
          : 'Torneira';

        return [
          p.local,
          catLabel,
          `${p.litros_10s} Litros`,
          `${vazao.toFixed(1).replace('.', ',')} L/min`,
          { content: statusVazao, styles: { textColor: statusColor, fontStyle: 'bold' as const } }
        ];
      });

      autoTable(doc, {
        startY: currentY + 3,
        margin: { left: margin, right: margin, top: 18, bottom: 22 },
        head: [['PONTO / AMBIENTE', 'CATEGORIA DO PONTO', 'COLETA (10 SEGUNDOS)', 'VAZÃO ESTIMADA', 'CLASSIFICAÇÃO TÉCNICA']],
        body: pontosRows,
        theme: 'grid',
        headStyles: { fillColor: colorPurple, textColor: 255, fontSize: 7.5, fontStyle: 'bold', halign: 'center', cellPadding: 3 },
        bodyStyles: { fontSize: 8, halign: 'center', cellPadding: 2.8, textColor: colorDarkGray },
        styles: { lineColor: colorBorder, lineWidth: 0.5 },
        columnStyles: { 
          0: { halign: 'left', fontStyle: 'bold' },
          1: { halign: 'left' }
        }
      });
      currentY = ((doc as any).lastAutoTable?.finalY || currentY + 20) + 7;
    }

  } else if (v.testes?.some(t => t.leitura_antes?.trim() || t.leitura_depois?.trim() || t.litros_recipiente?.trim())) {
    // Modo Geral / Tradicional
    doc.setTextColor(...colorPurple);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('ANÁLISE DE CONSUMO E LEITURAS', margin, currentY);
    
    const testesList = (v.testes || []).filter(t => t.leitura_antes?.trim() || t.leitura_depois?.trim() || t.litros_recipiente?.trim());
    autoTable(doc, {
      startY: currentY + 3,
      margin: { left: margin, right: margin, top: 18, bottom: 22 },
      head: [['REFERÊNCIA', 'LEITURA INICIAL', 'LEITURA FINAL', 'DIFERENÇA (m³)', 'RECIPIENTE DE COLETA']],
      body: testesList.map((t, i) => [
        `Teste de Leitura #${i+1}`,
        t.leitura_antes || '-',
        t.leitura_depois || '-',
        { content: (t.diferenca || 0).toFixed(3).replace('.', ','), styles: { fontStyle: 'bold', textColor: (t.diferenca || 0) < 0 ? [239, 68, 68] : [16, 185, 129] } },
        `${t.litros_recipiente || '-'} Litros`
      ]),
      theme: 'grid',
      headStyles: { fillColor: colorPurple, textColor: 255, fontSize: 8, fontStyle: 'bold', halign: 'center', cellPadding: 3 },
      bodyStyles: { fontSize: 8, halign: 'center', textColor: colorDarkGray, cellPadding: 2.8 },
      styles: { lineColor: colorBorder, lineWidth: 0.5 },
      columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } }
    });

    currentY = ((doc as any).lastAutoTable?.finalY || currentY + 20) + 8;
  }

  // --- SEÇÃO DE IDENTIFICAÇÃO DE EQUIPAMENTOS E PARÂMETROS TÉCNICOS (TODOS OS TIPOS) ---
  const dg = v.dados_gerais || ({} as DadosGerais);
  const statusRows: any[] = [];

  const documented = new Set((v.evidencias || []).filter(e => e.stage === 'initial').map(e => e.service));
  if (isAF && !documented.has('AF')) {
    statusRows.push([
      { content: 'HIDRÔMETRO AF', styles: { fontStyle: 'bold' as const, fillColor: colorLightGray } },
      { content: (dg.serial_medidor_agua || 'NÃO INFORMADO').toUpperCase(), styles: { fontStyle: 'bold' as const, halign: 'center' as const } },
      { content: 'TRANSMISSOR AF', styles: { fontStyle: 'bold' as const, fillColor: colorLightGray } },
      { content: dg.serial_transmissor_agua || 'NÃO INFORMADO', styles: { fontStyle: 'bold' as const, halign: 'center' as const } }
    ]);
  }

  if (isAQ && !documented.has('AQ')) {
    statusRows.push([
      { content: 'HIDRÔMETRO AQ', styles: { fontStyle: 'bold' as const, fillColor: colorLightGray } },
      { content: (dg.serial_medidor_aq || 'NÃO INFORMADO').toUpperCase(), styles: { fontStyle: 'bold' as const, halign: 'center' as const } },
      { content: 'TRANSMISSOR AQ', styles: { fontStyle: 'bold' as const, fillColor: colorLightGray } },
      { content: dg.serial_transmissor_aq || 'NÃO INFORMADO', styles: { fontStyle: 'bold' as const, halign: 'center' as const } }
    ]);
  }

  if (isGas && !documented.has('Gás')) {
    statusRows.push([
      { content: 'MEDIDOR DE GÁS', styles: { fontStyle: 'bold' as const, fillColor: colorLightGray } },
      { content: (dg.serial_medidor_gas || 'NÃO INFORMADO').toUpperCase(), styles: { fontStyle: 'bold' as const, halign: 'center' as const } },
      { content: 'TRANSMISSOR DE GÁS', styles: { fontStyle: 'bold' as const, fillColor: colorLightGray } },
      { content: dg.serial_transmissor_gas || 'NÃO INFORMADO', styles: { fontStyle: 'bold' as const, halign: 'center' as const } }
    ]);
  }

  if (dg.relogio_parado_verificado) {
    statusRows.push([
      { content: 'TESTE DE ESTANQUEIDADE', styles: { fontStyle: 'bold' as const, fillColor: colorLightGray } },
      { content: 'EM CONFORMIDADE (RELÓGIO TOTALMENTE PARADO)', styles: { fontStyle: 'bold' as const, textColor: colorGreen }, colSpan: 3 }
    ]);
  }

  if (statusRows.length > 0) {
    ensureRoom(31);
    doc.setTextColor(...colorPurple);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text('IDENTIFICAÇÃO DE EQUIPAMENTOS E PARÂMETROS', margin, currentY);

    autoTable(doc, {
      startY: currentY + 3,
      margin: { left: margin, right: margin, top: 18, bottom: 22 },
      theme: 'grid',
      head: [['EQUIPAMENTO / PARÂMETRO', 'NÚMERO DE SÉRIE DO MEDIDOR', 'MÓDULO DE TELEMETRIA', 'NÚMERO DE SÉRIE DO TRANSMISSOR']],
      body: statusRows,
      headStyles: { fillColor: colorPurple, textColor: 255, fontSize: 7.5, fontStyle: 'bold', halign: 'center', cellPadding: 2.8 },
      bodyStyles: { fontSize: 8, cellPadding: 2.8, textColor: colorDarkGray },
      styles: { lineColor: colorBorder, lineWidth: 0.5 },
      columnStyles: {
        0: { cellWidth: 42, fontStyle: 'bold' },
        1: { cellWidth: 45 },
        2: { cellWidth: 42, fontStyle: 'bold' },
        3: { cellWidth: width - 2 * margin - 129 }
      }
    });
    currentY = ((doc as any).lastAutoTable?.finalY || currentY + 20) + 7;
  }

  // Fechamento da vistoria. O parecer é a observação editada junto às assinaturas.
  doc.setFont('helvetica', 'normal').setFontSize(12.2);
  const notes = doc.splitTextToSize(v.parecer_tecnico?.trim() || 'Sem observações registradas.', width - 2 * margin) as string[];
  ensureRoom(18);
  doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...colorPurple);
  doc.text('Observações', margin, currentY);
  currentY += 8.8;
  doc.setFont('helvetica', 'normal').setFontSize(12.2).setTextColor(...colorDarkGray);
  for (const note of notes) {
    ensureRoom(5.25);
    doc.text(note, margin, currentY);
    currentY += 5.25;
  }
  currentY += 5.5;

  const gap = 8.8;
  const signatureWidth = (width - 2 * margin - gap) / 2;
  const signers = [
    { label: 'RESPONSÁVEL PELO RELATÓRIO', name: v.tecnico, image: v.assinatura_tecnico, x: margin },
    { label: 'CLIENTE', name: v.responsavel_unidade, image: v.assinatura_cliente || v.assinatura, x: margin + signatureWidth + gap }
  ];
  doc.setFont('helvetica', 'bold').setFontSize(12);
  const names = signers.map(signer => doc.splitTextToSize(signer.name?.trim() || 'Nome não informado', signatureWidth) as string[]);
  ensureRoom(40 + Math.max(...names.map(lines => lines.length)) * 5);
  doc.setDrawColor(...colorBorder).setLineWidth(0.23);
  doc.line(margin, currentY, width - margin, currentY);
  doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...colorPurple);
  doc.text('Assinaturas', margin, currentY + 9);
  signers.forEach((signer, index) => {
    doc.setFont('helvetica', 'bold').setFontSize(8.2).setTextColor(79, 92, 97);
    doc.text(signer.label, signer.x, currentY + 17, { charSpace: 0.2 });
    if (signer.image?.includes('base64,')) {
      try {
        const signature = doc.getImageProperties(signer.image);
        const scale = Math.min((signatureWidth - 2) / signature.width, 16.2 / signature.height);
        const w = signature.width * scale;
        const h = signature.height * scale;
        doc.addImage(signer.image, signature.fileType, signer.x, currentY + 32.5 - h, w, h, undefined, 'FAST');
      } catch {
        throw new Error('Não foi possível abrir a assinatura de ' + signer.label.toLocaleLowerCase('pt-BR') + '. Registre-a novamente na vistoria.');
      }
    }
    doc.setDrawColor(...colorBorder).setLineWidth(0.23);
    doc.line(signer.x, currentY + 33, signer.x + signatureWidth, currentY + 33);
    doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...colorDarkGray);
    doc.text(names[index], signer.x, currentY + 39.5);
  });

  const firstPhotoPage = doc.getNumberOfPages() + 1;
  drawReportPhotos(doc, v, logoBase64, photos, links);
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    reportWatermark(doc, logoBase64, i >= firstPhotoPage);
    addFooter(i, totalPages, firstPhotoPage);
  }

  const outputUri = doc.output('datauristring');
  return outputUri.includes(',') ? outputUri.split(',')[1] : outputUri;
};
