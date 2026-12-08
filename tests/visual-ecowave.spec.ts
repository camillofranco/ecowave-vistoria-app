import { enterFieldApp } from './fieldLogin';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: 'light',
  serviceWorkers: 'block',
  locale: 'pt-BR',
  timezoneId: 'America/Sao_Paulo',
});

async function imageFor(page: Page, point: string, reading: string) {
  const data = await page.evaluate(({ point, reading }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 300;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#edf2f0';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#1e3c37';
    ctx.fillRect(32, 52, 656, 190);
    ctx.fillStyle = '#d3ded9';
    ctx.font = '22px sans-serif';
    ctx.fillText(point, 58, 98);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px monospace';
    ctx.fillText(reading, 58, 194);
    ctx.fillStyle = '#32463e';
    ctx.font = '17px sans-serif';
    ctx.fillText('IMAGEM DE TESTE · RESIDENCIAL AURORA', 32, 274);
    return canvas.toDataURL('image/png').split(',')[1];
  }, { point, reading });
  return { name: 'ensaio.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

test('preserva histórico e registra e compartilha a vistoria de água e gás com as fichas por foto', async ({ page, context }, info) => {
  test.setTimeout(120_000);
  await context.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    if (hostname && !['localhost', '127.0.0.1'].includes(hostname)) return route.abort();
    return route.continue();
  });
  await page.clock.setFixedTime(new Date('2026-12-07T12:12:00Z'));
  await enterFieldApp(page);
  await expect(page.getByPlaceholder('Nome do Condomínio')).toBeVisible();
  const legacy = await page.evaluate(async () => {
    const { databaseForAccount } = await import('/src/db/database.ts');
    const db = databaseForAccount('11111111-1111-4111-8111-111111111111');
    const id = await db.vistorias.add({
      data: '2026-11-13', hora: '11:00', condominio: 'Histórico anterior', bloco: 'B', unidade: '101',
      tecnico: 'Técnico de teste', tipo_vistoria: 'Geral', subtipo_vistoria: 'AF',
      testes: [], dados_gerais: {}, parecer_tecnico: 'Registro legado sem evidências estruturadas.',
      createdAt: 1794567600000,
    });
    return db.vistorias.get(id);
  });
  await info.attach('Tela inicial', { body: await page.screenshot({ path: info.outputPath('inicio.png') }), contentType: 'image/png' });

  await page.getByPlaceholder('Nome do Condomínio').fill('Residencial Aurora');
  await page.getByPlaceholder('Ex: A (deixe vazio para casa)').fill('A');
  await page.getByPlaceholder('Ex: 132').fill('302');
  await page.getByPlaceholder('Nome do Técnico').fill('Ana Ribeiro');
  await page.getByPlaceholder('Nome do Morador que Acompanhou').fill('Clara Martins');
  await page.locator('select').nth(0).selectOption('Geral');
  await page.locator('select').nth(1).selectOption('AF e Gás');
  await page.getByPlaceholder('Ex: A25S12345').fill('ag302x');
  await expect(page.getByPlaceholder('Ex: A25S12345')).toHaveValue('AG302X');
  await page.getByPlaceholder('Ex: 98765432').fill('0830401');
  await expect(page.getByPlaceholder('Ex: 98765432')).toHaveValue('0830401');
  await page.getByPlaceholder('Ex: 77765432').fill('0830402');
  await page.getByRole('button', { name: 'Iniciar Vistoria' }).click();

  const add = page.getByRole('button', { name: 'Adicionar foto' });
  const save = page.getByRole('button', { name: 'Salvar foto', exact: true });
  async function begin(service: string, point: string, value: string) {
    await add.click();
    await page.getByRole('combobox', { name: /^Serviço/i }).selectOption(service);
    await page.getByRole('combobox', { name: /^Ponto de consumo/i }).selectOption(point);
    await page.getByLabel('Escolher imagem da galeria').setInputFiles(await imageFor(page, point, value));
    await expect(page.getByRole('button', { name: 'Ampliar foto de ' + point })).toBeVisible();
  }
  async function meter(stage: 'initial' | 'before-1' | 'after-1', value: string, service = 'AF') {
    await begin(service, service === 'AF' ? 'Hidrômetro' : 'Medidor de gás', value + ' m³');
    await page.getByRole('combobox', { name: /^Local/i }).selectOption('Shaft Externo');
    await page.getByRole('combobox', { name: /^Procedimento/i }).selectOption(stage);
    const label = stage === 'initial' ? 'Leitura inicial (m³)' : stage === 'before-1' ? 'Leitura antes do teste (m³)' : 'Leitura após o teste (m³)';
    await page.getByLabel(label, { exact: true }).fill(value);
    if (stage === 'before-1') await expect(page.getByLabel('Leitura após o teste (m³)')).toHaveCount(0);
    if (stage === 'after-1') {
      await expect(page.getByLabel('Leitura antes do teste (m³)')).toHaveCount(0);
      await expect(page.getByText('12 L', { exact: true })).toBeVisible();
      await info.attach('Hidrômetro', { body: await page.screenshot({ path: info.outputPath('hidrometro.png'), fullPage: true }), contentType: 'image/png' });
    }
    await save.click();
    await expect(add).toBeVisible();
  }
  await meter('initial', '128,340');
  await meter('initial', '53,211', 'Gás');
  await meter('before-1', '128,340');
  await meter('after-1', '128,352');

  await begin('Gás', 'Aquecedor a gás', '42 °C');
  await page.getByRole('combobox', { name: /^Local/i }).selectOption('Área de Serviço');
  await page.getByRole('combobox', { name: /^Procedimento/i }).selectOption('heaterIdeal');
  await page.getByLabel('Temperatura do aquecedor (°C)').fill('42');
  await page.getByLabel('Temperatura de teste de gás (°C)').fill('38,5');
  await expect(page.getByLabel('Leitura após o teste (m³)')).toHaveCount(0);
  await info.attach('Aquecedor', { body: await page.screenshot({ path: info.outputPath('aquecedor.png'), fullPage: true }), contentType: 'image/png' });
  await save.click();

  await begin('AF', 'Chuveiro da suíte', 'Suíte 2');
  await expect(page.getByText('Teste de consumo', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: /^Local/i })).toHaveCount(0);
  await page.getByLabel('Observação do ponto (opcional)').fill('Suíte 2');
  await save.click();
  await expect(add).toBeVisible();

  await page.reload();
  const resume = page.getByRole('button', { name: 'Retomar Vistoria', exact: true });
  await expect(resume).toBeVisible();
  await resume.click();
  await expect(page.getByText('6 fotos salvas')).toBeVisible();
  await page.getByRole('button', { name: 'Avançar', exact: true }).click();
  await page.getByRole('button', { name: 'Avançar', exact: true }).click();
  await page.locator('textarea').last().fill('Ensaio de demonstração no hidrômetro, no aquecedor e na suíte.');
  await page.getByRole('button', { name: 'Finalizar Vistoria' }).click();
  await expect(page.getByRole('heading', { name: 'Histórico de Vistorias' })).toBeVisible();
  const previous = await page.evaluate(async id => {
    const { databaseForAccount } = await import('/src/db/database.ts');
    const db = databaseForAccount('11111111-1111-4111-8111-111111111111');
    return db.vistorias.get(id);
  }, legacy.id);
  expect(previous).toEqual(legacy);

  const download = page.waitForEvent('download');
  await page.getByRole('heading', { name: 'Residencial Aurora' }).locator('xpath=ancestor::div[contains(@class,"card")][1]')
    .getByRole('button', { name: 'Compartilhar PDF' }).click();
  const pdf = await download;
  expect(pdf.suggestedFilename()).toBe('Residencial Aurora - Bloco A - Apto 302.pdf');
  const path = info.outputPath('laudo-demonstrativo.pdf');
  await pdf.saveAs(path);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = getDocument({ data: new Uint8Array(await readFile(path)), useSystemFonts: true });
  const report = await loadingTask.promise;
  const pages: string[] = [];
  for (let i = 1; i <= report.numPages; i++) {
    const content = await (await report.getPage(i)).getTextContent();
    pages.push(content.items.map(item => 'str' in item ? item.str : '').join(' '));
  }
  expect(pages[0]).toContain('Residencial Aurora');
  expect(pages[0]).toMatch(/12\s*L\b/);
  expect(pages[0]).toMatch(/128,340/);
  expect(pages[0]).toMatch(/128,352/);
  expect(pages.some(t => t.includes('38,5') && t.includes('42'))).toBe(true);
  expect(pages.some(t => t.includes('Suíte 2') && /Teste de consumo/i.test(t))).toBe(true);
  await loadingTask.destroy();
  await info.attach('Laudo demonstrativo', { path, contentType: 'application/pdf' });
});
