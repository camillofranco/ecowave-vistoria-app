import { db, fieldTestUser } from './workspace';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import type { Vistoria } from '../src/db/database';
import type { PhotoEvidence } from '../src/utils/evidence';

vi.mock('../src/components/Header', () => ({ default: () => null }));
vi.mock('../src/components/PortalIntegration', () => ({ PortalAccount: () => null, PortalSend: () => null }));
vi.mock('../src/components/SignatureInput', () => ({ default: () => null }));

const sampleImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7LzxcAAAAASUVORK5CYII=';
const water: PhotoEvidence = {
  id: 'foto-1', image: sampleImage, timestamp: '2026-12-07T12:00:00Z', timeOrigin: 'capture',
  service: 'AF', point: 'Hidrômetro', stage: 'before', location: 'Shaft Externo', test: 1, reading: '128,340',
};
const original: Vistoria = {
  id: 210, condominio: 'Registro de 2.8.4', bloco: 'B', unidade: '40', tecnico: 'Ana', responsavel_unidade: 'Clara',
  data: '2026-11-13', hora: '09:00', createdAt: 1794567600000, tipo_vistoria: 'Geral', subtipo_vistoria: 'AF e Gás',
  dados_gerais: { relogio_parado_verificado: false, verificacoes_internas: [], sistema_aquecimento: false },
  testes: [], parecer_tecnico: 'Parecer da vistoria anterior',
};
beforeEach(async () => {
  await db.rascunhos.clear();
  await db.vistorias.clear();
  await db.vistorias.add(original);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function openEditing(entry: PhotoEvidence) {
  await db.rascunhos.put({
    key: 'active', started: true, step: 1, paused: true, updatedAt: Date.now(),
    vistoria: { ...original, id: undefined, condominio: 'Residencial Aurora', evidencias: [water], evidencia_em_edicao: entry },
  });
  render(<App ownerId={fieldTestUser}/>);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Retomar Vistoria' }));
  await screen.findByRole('heading', { name: 'Registro fotográfico' });
  return user;
}

describe('edição e recuperação das novas fichas', () => {
  it('recupera a foto após, calcula litros e grava a fase sem alterar o histórico da versão anterior', async () => {
    const user = await openEditing({ ...water, id: 'foto-2', stage: 'after', reading: '' });
    expect(screen.queryByLabelText('Leitura antes do teste (m³)')).toBeNull();
    await user.type(screen.getByLabelText('Leitura após o teste (m³)'), '128,352');
    expect(screen.getByText('12 L')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Salvar foto' }));
    await waitFor(async () => {
      const record = await db.rascunhos.get('active');
      expect(record?.vistoria.evidencias).toHaveLength(2);
      expect(record?.vistoria.evidencia_em_edicao).toBeUndefined();
      expect(record?.vistoria.evidencias?.[1].reading).toBe('128,352');
    });
    expect(await db.vistorias.get(original.id!)).toEqual(original);
  });
  it('muda a foto entre aquecedor e ponto comum, exclui campos incompatíveis e mantém observação e imagem', async () => {
    const user = await openEditing({ ...water, id: 'foto-3', service: 'Gás', point: 'Aquecedor a gás', stage: 'heaterIdeal', test: undefined, reading: undefined });
    await user.type(screen.getByLabelText('Temperatura do aquecedor (°C)'), '42');
    await user.type(screen.getByLabelText('Temperatura de teste de gás (°C)'), '38,5');
    expect(screen.queryByLabelText(/Leitura após/)).toBeNull();
    await user.selectOptions(screen.getByRole('combobox', { name: /^serviço/i }), 'AF');
    await user.selectOptions(screen.getByRole('combobox', { name: /^ponto de consumo/i }), 'Chuveiro da suíte');
    expect(screen.queryByRole('combobox', { name: /^local/i })).toBeNull();
    expect(screen.queryByLabelText(/Temperatura/)).toBeNull();
    expect(screen.getByText('Teste de consumo')).toBeVisible();
    await user.type(screen.getByLabelText('Observação do ponto (opcional)'), 'Suíte 2');
    await user.click(screen.getByRole('button', { name: 'Salvar foto' }));
    await waitFor(async () => {
      const e = (await db.rascunhos.get('active'))?.vistoria.evidencias?.[1];
      expect(e).toMatchObject({ id: 'foto-3', point: 'Chuveiro da suíte', stage: 'consumption', observation: 'Suíte 2', image: sampleImage });
      expect(e?.location).toBeUndefined();
      expect(e?.heaterTemperature).toBeUndefined();
      expect(e?.gasTestTemperature).toBeUndefined();
    });
  });
});
