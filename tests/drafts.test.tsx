import { db, fieldTestUser } from './workspace';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,render,screen,waitFor,act} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Dexie from 'dexie';
import {EcowaveDatabase,type DraftSnapshot,type Vistoria} from '../src/db/database';
import {DraftWriter} from '../src/db/drafts';
import App from '../src/App';
vi.mock('../src/components/Header',()=>({default:()=>null}));
vi.mock('../src/components/SignatureInput',()=>({default:()=>null}));
vi.mock('../src/components/PortalIntegration',()=>({PortalAccount:()=>null,PortalSend:()=>null}));
vi.mock('framer-motion',()=>({motion:{div:({children}: {children:React.ReactNode})=><div>{children}</div>}}));
const snap=(uid='one'):DraftSnapshot=>({key:'active',vistoria:{inspection_uid:uid,condominio:'TESTE',unidade:'101',data:'2026-11-12',hora:'08:30',tipo_vistoria:'Geral',dados_gerais:{sistema_aquecimento:false,relogio_parado_verificado:false,verificacoes_internas:[]},testes:[{leitura_antes:'',leitura_depois:'',diferenca:0,litros_recipiente:'10',imagens:{antes:'data:image/png;base64,photo'}}],assinatura_cliente:'data:image/png;base64,signature',parecer_tecnico:'Teste'},step:3,started:true,paused:false,updatedAt:123});
const final=(uid='one')=>({...snap(uid).vistoria,createdAt:1}) as Vistoria;
beforeEach(async()=>{await db.rascunhos.clear();await db.vistorias.clear();});
afterEach(async()=>{cleanup();vi.restoreAllMocks();await new Promise(r=>setTimeout(r,30));});
describe('rascunho transacional',()=>{
 it('migra v4 para v5 preservando histórico',async()=>{
  const name='migration-'+crypto.randomUUID();const old=new Dexie(name);old.version(4).stores({vistorias:'++id, data, condominio, tecnico, unidade, createdAt'});await old.table('vistorias').put({...final(),id:5});old.close();
  const migrated=new EcowaveDatabase(name);await migrated.open();expect((await migrated.vistorias.get(5))?.inspection_uid).toBe('one');expect(await migrated.rascunhos.count()).toBe(0);migrated.close();await Dexie.delete(name);
 });
 it('finalizar aguarda write ativo e invalida write enfileirado sem ressuscitar draft',async()=>{
  const writer=new DraftWriter(db);const real=db.rascunhos.put.bind(db.rascunhos);let release!:()=>void;const gate=new Promise<void>(r=>release=r);
  const spy=vi.spyOn(db.rascunhos,'put').mockImplementationOnce(async value=>{await gate;return real(value);});
  const active=writer.write(snap());await waitFor(()=>expect(spy).toHaveBeenCalledTimes(1));const queued=writer.write({...snap(),step:5});const ending=writer.finalize(final());release();await Promise.all([active,queued,ending]);
  expect(await db.rascunhos.count()).toBe(0);expect(await db.vistorias.count()).toBe(1);expect(spy).toHaveBeenCalledTimes(1);
 });
 it('falha após put faz rollback; retry e repetição com mesmo UID não duplicam',async()=>{
  const writer=new DraftWriter(db);await writer.write(snap());vi.spyOn(db.rascunhos,'delete').mockRejectedValueOnce(new Error('QuotaExceededError'));
  await expect(writer.finalize(final())).rejects.toThrow();expect(await db.vistorias.count()).toBe(0);expect(await db.rascunhos.count()).toBe(1);
  await writer.finalize(final());await writer.finalize(final());expect(await db.vistorias.count()).toBe(1);expect(await db.rascunhos.count()).toBe(0);
 });
 it('erro quota no autosave não apaga último rascunho e permite retry',async()=>{
  const writer=new DraftWriter(db);await writer.write(snap());vi.spyOn(db.rascunhos,'put').mockRejectedValueOnce(new Error('QuotaExceededError'));
  const changed={...snap(),step:5};await expect(writer.write(changed)).rejects.toThrow();expect((await db.rascunhos.get('active'))?.step).toBe(3);await writer.write(changed);expect((await db.rascunhos.get('active'))?.step).toBe(5);
 });
 it('Nova invalida antigos e mantém somente nova identidade',async()=>{
  const writer=new DraftWriter(db);const a=writer.write(snap());const boundary=writer.discard();const next=writer.write(snap('two'));await Promise.all([a,boundary,next]);expect((await db.rascunhos.get('active'))?.vistoria.inspection_uid).toBe('two');
 });
 it('hidrata antes de permitir editar ou gravar valores iniciais',async()=>{
  let resolve!:(value:DraftSnapshot)=>void;vi.spyOn(db.rascunhos,'get').mockImplementationOnce(()=>new Promise(r=>resolve=r) as never);const put=vi.spyOn(db.rascunhos,'put');render(<App ownerId={fieldTestUser}/>);
  expect(screen.queryByPlaceholderText('Nome do Condomínio')).toBeNull();expect(put).not.toHaveBeenCalled();await act(async()=>resolve(snap()));await screen.findByRole('heading',{name:'Vistoria pausada'});expect(put).not.toHaveBeenCalled();
 });
 it('pausa e recuperação preservam fotos, assinatura, UID, data, hora e etapa',async()=>{
  await db.rascunhos.put(snap());const user=userEvent.setup();render(<App ownerId={fieldTestUser}/>);await screen.findByRole('heading',{name:'Vistoria pausada'});await user.click(screen.getByRole('button',{name:'Retomar Vistoria'}));
  const findings = await screen.findByLabelText(/^Constatação técnica/);
  const notes = screen.getByLabelText(/^Observações e parecer técnico/);
  expect(findings).toHaveValue('');
  await user.type(findings, 'Leituras conferidas');
  await user.clear(notes);
  await user.type(notes, 'Novo parecer');
  await user.click(screen.getByRole('button',{name:'Pausar Vistoria'}));
  await screen.findByRole('heading',{name:'Vistoria pausada'});
  const saved=await db.rascunhos.get('active');
  expect(saved?.paused).toBe(true);
  expect(saved?.step).toBe(3);
  expect(saved?.vistoria).toMatchObject({...snap().vistoria,constatacao_tecnica:'Leituras conferidas',parecer_tecnico:'Novo parecer'});
  cleanup();
  render(<App ownerId={fieldTestUser}/>);
  await screen.findByRole('heading',{name:'Vistoria pausada'});
  await user.click(screen.getByRole('button',{name:'Retomar Vistoria'}));
  expect(screen.getByLabelText(/^Constatação técnica/)).toHaveValue('Leituras conferidas');
  expect(screen.getByLabelText(/^Observações e parecer técnico/)).toHaveValue('Novo parecer');
 });
 it('quota visível não afirma salvo; retry conserva formulário',async()=>{
  const user=userEvent.setup();render(<App ownerId={fieldTestUser}/>);await screen.findByPlaceholderText('Nome do Condomínio');const spy=vi.spyOn(db.rascunhos,'put').mockRejectedValue(new Error('QuotaExceededError'));
  await user.type(screen.getByPlaceholderText('Nome do Condomínio'),'Preservar');await screen.findByRole('alert');expect(screen.getByPlaceholderText('Nome do Condomínio')).toHaveValue('Preservar');expect(screen.queryByText('Rascunho salvo no aparelho.')).toBeNull();
  spy.mockRestore();await user.click(screen.getByRole('button',{name:'Tentar salvar rascunho novamente'}));await screen.findByText('Rascunho salvo no aparelho.');expect((await db.rascunhos.get('active'))?.vistoria.condominio).toBe('Preservar');
 });
});
