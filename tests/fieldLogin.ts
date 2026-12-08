import { expect, type Page } from '@playwright/test';

const userId = '11111111-1111-4111-8111-111111111111';
const fixtureToken = 'opaque-token-for-browser-tests-only';
export interface FieldStub { enabled: boolean; available: boolean; logouts: number; validations: number }

export async function installFieldRoutes(page: Page): Promise<FieldStub> {
  const state = { enabled: true, available: true, logouts: 0, validations: 0 };
  await page.route('**/rest/v1/rpc/vistorias_*', async route => {
    expect(new URL(route.request().url()).hostname).toBe('127.0.0.1');
    expect(route.request().headers().authorization).toBeUndefined();
    const operation = route.request().url().split('/').pop();
    if (operation === 'vistorias_validar_sessao') state.validations++;
    if (!state.available) return route.abort('internetdisconnected');
    const body = route.request().postDataJSON();
    const isLogin = operation === 'vistorias_login';
    if (operation === 'vistorias_encerrar_sessao') { state.logouts++; return route.fulfill({ json: true }); }
    if (!state.enabled || (isLogin ? body.p_usuario !== 'vistoria-teste' || body.p_senha !== 'somente-para-teste' : body.p_token !== fixtureToken)) {
      return route.fulfill({ json: { autorizado: false } });
    }
    const verified = await page.evaluate(() => new Date().toISOString());
    return route.fulfill({ json: { autorizado: true, id: userId, usuario: 'vistoria-teste', administrador: false,
      verificado_em: verified, ...(isLogin ? { token: fixtureToken } : {}) } });
  });
  return state;
}

export async function fillLogin(page: Page) {
  await page.getByLabel('Usuário', { exact: true }).fill('Vistoria-Teste');
  await page.getByLabel('Senha', { exact: true }).fill('somente-para-teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

export async function enterFieldApp(page: Page) {
  const state = await installFieldRoutes(page);
  await page.goto('/');
  await fillLogin(page);
  await expect(page.getByPlaceholder('Nome do Condomínio')).toBeVisible();
  return state;
}
