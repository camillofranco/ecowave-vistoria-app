import { describe, expect, it } from 'vitest';
import type { Vistoria } from '../src/db/database';
import type { PhotoEvidence } from '../src/utils/evidence';
import { reportPhotos } from '../src/utils/photoReport';
import { reportFilename } from '../src/utils/pdfGenerator';

const evidence: PhotoEvidence = {
  id: 'antes', service: 'AF', point: 'Hidrômetro', stage: 'before', test: 1, location: 'Shaft Externo',
  reading: '128,340', timestamp: '2026-12-07T11:57:00Z', image: 'foto', timeOrigin: 'capture'
};
const visit = (items: PhotoEvidence[]) => ({ evidencias: items, dados_gerais: {} }) as Vistoria;

describe('dados e identificação do laudo Android', () => {
  it('mantém somente a leitura da própria fase e informa o resultado apenas depois', () => {
    const after: PhotoEvidence = { ...evidence, id:'depois', stage:'after', reading:'128,352' };
    const [beforePhoto, afterPhoto] = reportPhotos(visit([evidence,after]));
    expect(beforePhoto.metrics).toEqual([{label:'Leitura antes do teste',value:'128,340 m³'}]);
    expect(afterPhoto.metrics).toEqual([{label:'Leitura após o teste',value:'128,352 m³'},{label:'Resultado do teste',value:'12 L'}]);
    const isolated = reportPhotos(visit([after]))[0];
    expect(isolated.metrics).toHaveLength(1);
  });
  it('distingue temperaturas, pontos de consumo e metadados históricos de medidor', () => {
    const heater: PhotoEvidence = { ...evidence, id:'aquecedor', service:'Gás', point:'Aquecedor a gás',
      stage:'heaterIdeal', heaterTemperature:'42', gasTestTemperature:'38,5' };
    const shower: PhotoEvidence = { ...evidence, id:'chuveiro', point:'Chuveiro da suíte', stage:'consumption',
      observation:'Suíte 2', timeOrigin:'attachment' };
    const [temperatures, consumption] = reportPhotos(visit([heater,shower]));
    expect(temperatures.metrics.map(m=>m.value)).toEqual(['42 °C','38,5 °C']);
    expect(consumption).toMatchObject({point:'Chuveiro da suíte',procedure:'Teste de consumo',
      observation:'Suíte 2',timeOrigin:'attachment',metrics:[]});
    expect(consumption.location).toBeUndefined();
    const initial = visit([{...evidence,stage:'initial'}]);
    initial.dados_gerais.serial_medidor_agua='ag302x';
    initial.dados_gerais.serial_transmissor_agua='0830401';
    expect(reportPhotos(initial)[0]).toMatchObject({transmitter:'0830401',serial:'AG302X'});
  });
  it('usa condomínio, bloco e apartamento inclusive com prefixos e nomes de prévia', () => {
    expect(reportFilename({condominio:'Residencial Aurora',bloco:'A',unidade:'302'})).toBe('Residencial Aurora - Bloco A - Apto 302.pdf');
    expect(reportFilename({condominio:'Aurora/Sul',bloco:'Bloco A',unidade:'Apto 12'})).toBe('Aurora Sul - Bloco A - Apto 12.pdf');
    expect(reportFilename({})).toBe('Condomínio.pdf');
  });
});
