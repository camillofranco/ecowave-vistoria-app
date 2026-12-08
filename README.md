# Ecowave Vistorias

Aplicativo React/Capacitor para vistorias de água e gás, auditoria ambiental, PDF e histórico local.

## Uso

1. Registre condomínio, bloco, unidade, técnico e modalidade.
2. Na Auditoria Ambiental, documente objetivo, escopo, método, período, fontes, limitações, oito critérios, evidências, ações corretivas e conclusão.
3. Salve a vistoria no aparelho. No histórico, entre com a conta da equipe no Portal Ecowave, escolha a unidade cadastrada e confirme o envio. O app apresenta um recibo após a gravação no portal.
4. Uma engenheira ambiental habilitada pela administração revisa a auditoria no portal, aprova ou devolve com justificativa. A administração publica a auditoria aprovada somente para moradores vinculados à unidade.
5. O morador consulta o PDF e os dados da aprovação em **Minhas vistorias** no portal.

O PDF produzido no aparelho é um registro de campo; a validação profissional aparece no portal. O compartilhamento manual do PDF continua disponível.

Vistorias ainda não enviadas ficam apenas no IndexedDB do aparelho. Limpar dados do navegador ou desinstalar o app pode apagá-las.

## Android 2.10.0 · build 34

O acesso à ficha, ao histórico e ao PDF requer uma conta individual da equipe Android. O primeiro login usa internet. Cada autorização online permite até 24 horas de operação sem conexão. Ao reconectar, o app consulta novamente a situação da conta. Depois de 24 horas sem validação, ele bloqueia o acesso local até que o técnico se conecte.

O administrador cria usuários, redefine senhas e suspende ou reativa o acesso em **Equipe Android**, disponível pelo atalho no iPhone. O técnico entra com usuário e senha diretamente no APK. Os dois históricos, de Android e iPhone, são independentes. Uma instalação antiga que funcione inteiramente offline precisa ser atualizada nos aparelhos da equipe para receber esse controle. PDFs já compartilhados ficam com os respectivos destinatários.

### Compatibilidade com a versão anterior

Esta edição usa o mesmo identificador Android e a mesma origem de armazenamento das versões 2.8.3 e 2.8.4 de recuperação. Para atualizar uma delas, abra o APK sobre o aplicativo instalado. O pacote anterior que usa GitHub Pages tem um identificador próprio e continua com o seu histórico separado.

Em **Registro fotográfico**, escolha o ponto e salve cada foto. Nos medidores, as leituras em m³ são registradas na fase correspondente. O resultado em litros usa a diferença do mesmo ensaio. No procedimento térmico, registre as duas temperaturas em °C. Em pontos como fogão ou chuveiro, a ficha usa **Teste de consumo** e aceita uma observação de ambiente. O ensaio de vazão continua medindo L/min.

O relatório apresenta os resultados e suas referências na abertura quando há registros fotográficos novos. Para gerar o pacote local, use Node 24, JDK 21 e Android SDK 36, execute `npm ci`, `npm run mobile:build` e `bash gradlew :app:assembleDebug` no diretório `android` para a etapa final. Use a chave desta linha de teste para gerar uma atualização compatível.

## Desenvolvimento

```sh
pnpm install
pnpm run build
pnpm run dev
```

## Integração

O portal armazena vistorias em tabelas e bucket próprios, separados dos relatórios mensais. A migração do portal deve ser aplicada antes de habilitar o envio em produção. Consulte [ANALISE_E_INTEGRACAO.md](./ANALISE_E_INTEGRACAO.md).

## Correção 2.8.3 (13/11/2026)

- Finalizar confirma a gravação local e abre o histórico. Use **Nova Vistoria** para outro atendimento; editar preserva o ID e o horário original.
- Os dados locais permanecem no mesmo banco e origem. Não desinstale nem limpe armazenamento para atualizar.
- O pacote original com.ecowave.vistoria carregava a interface do GitHub Pages. A linha de recuperação usa com.ecowave.vistoria.recuperacao e incorpora a interface ao APK.
- A Central de Atualizações bloqueia a recarga enquanto há alterações não salvas.

Verificação: `npm run build`, `npm run test:integration` e `npm test` (Playwright/Chromium instalado). Os testes usam dados fictícios. O lint completo possui débitos anteriores; a correção não exige limpar dados reais.
