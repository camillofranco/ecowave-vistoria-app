import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('o formulário real usa só a conta de campo e bloqueia todas as telas ao receber 403', async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubEnv('VITE_PORTAL_SUPABASE_URL', 'http://localhost');
  vi.stubEnv('VITE_PORTAL_SUPABASE_PUBLISHABLE_KEY', 'local-test-key');
  let status = 200;
  const request = vi.fn(async (url: string, options: RequestInit) => {
    if (url.startsWith('./version.json')) return Response.json({ version: '2.10.0' });
    expect(new URL(url).host).toBe('localhost');
    expect(options.headers).toMatchObject({ apikey: 'local-test-key' });
    expect(options.headers).not.toHaveProperty('Authorization');
    expect(options.cache).toBe('no-store');
    const isLogin = url.endsWith('/vistorias_login');
    const body = JSON.parse(options.body as string);
    expect(body).toEqual(isLogin ? { p_usuario: 'test-user', p_senha: 'test-password' } : { p_token: 'test-opaque-token' });
    return Response.json({ autorizado: true, id: '11111111-1111-4111-8111-111111111111', usuario: 'test-user',
      administrador: false, verificado_em: new Date().toISOString(), ...(isLogin ? { token: 'test-opaque-token' } : {}) }, { status });
  });
  vi.stubGlobal('fetch', request);
  const { default: Gate } = await import('../src/components/TeamAccess');
  render(<Gate />);
  expect(await screen.findByRole('heading', { name: 'Acesso da equipe' })).toBeVisible();
  expect(screen.queryByPlaceholderText('Nome do Condomínio')).toBeNull();
  fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: ' Test-User ' } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'test-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  expect(await screen.findByPlaceholderText('Nome do Condomínio')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sair da vistoria' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Portal Ecowave' })).toBeNull();
  status = 503;
  await act(async () => { window.dispatchEvent(new Event('offline')); });
  expect(await screen.findByText(/Acesso offline disponível/)).toBeVisible();
  status = 403;
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(await screen.findByRole('heading', { name: 'Acesso da equipe' })).toBeVisible();
  expect(screen.queryByPlaceholderText('Nome do Condomínio')).toBeNull();
  expect(request.mock.calls.filter(([url]) => url.includes('/rest/v1/rpc/'))).toHaveLength(3);
}, 10000);
