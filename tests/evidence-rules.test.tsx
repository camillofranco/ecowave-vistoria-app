import { describe, expect, it } from 'vitest';
import { acceptTransmitter, changePoint, evidenceLiters, matchingBefore, validateEvidence } from '../src/utils/evidence';
import type { PhotoEvidence } from '../src/utils/evidence';

const before: PhotoEvidence = { id: 'a', service: 'AF', point: 'Hidrômetro', stage: 'before', location: 'Shaft Externo', test: 1, reading: '128,340', image: 'imagem', timestamp: '2026-12-07T12:00:00Z', timeOrigin: 'capture' };
const after: PhotoEvidence = { ...before, id: 'b', stage: 'after', reading: '128,352' };

describe('as evidências preservam a identidade e a fase do teste', () => {
  it('associa as leituras pelo mesmo serviço, local, ponto e teste', () => {
    expect(evidenceLiters(after, [before, after])).toBe(12);
    expect(evidenceLiters(before, [before, after])).toBeNull();
    expect(evidenceLiters({ ...after, reading:'128,340001' }, [before])).toBe(.001);
    for (const incompatible of [{ service:'AQ' }, { location:'Área de Serviço' }, { point:'Outro ponto' }, { test:2 }]) {
      expect(matchingBefore(after, [{ ...before, ...incompatible } as PhotoEvidence])).toBeUndefined();
    }
    expect(evidenceLiters(after, [after])).toBeNull();
    expect(validateEvidence({...after, reading:'120'}, [before])).toMatch(/superior/);
    expect(validateEvidence({...before,id:'outro'}, [before])).toMatch(/Já existe/);
  });
  it('remove os campos do equipamento quando escolhe um chuveiro', () => {
    const shower = changePoint(before, 'AQ', 'Chuveiro da suíte');
    expect(shower.stage).toBe('consumption');
    expect(shower.location).toBeUndefined();
    expect(shower.reading).toBeUndefined();
    expect(validateEvidence({...shower, observation: 'Suíte 2'}, [])).toBeUndefined();
  });
  it('exige as duas temperaturas no ensaio do aquecedor', () => {
    const heater = { ...changePoint(before, 'Gás', 'Aquecedor a gás'), location:'Área de Serviço', heaterTemperature:'42' };
    expect(validateEvidence(heater, [])).toMatch(/temperatura/);
    expect(validateEvidence({...heater, gasTestTemperature:'38,5'}, [])).toBeUndefined();
    expect(evidenceLiters(heater, [before])).toBeNull();
  });
  it('preserva zeros, rejeita colagem alfanumérica e permite corrigir identificador antigo', () => {
    expect(acceptTransmitter('', '0012')).toBe(true);
    expect(acceptTransmitter('', 'TX0012')).toBe(false);
    expect(acceptTransmitter('TX0012', 'T0012')).toBe(true);
    expect(acceptTransmitter('TX0012', 'TY12')).toBe(false);
  });
});
