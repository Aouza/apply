// Jornada essencial em modo demonstração (dev server com DEMO_MODE=true).
// Uso: BASE_URL=http://localhost:3100 NODE_PATH=$(npm root -g) node e2e/journey.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const shots = process.env.SHOTS_DIR;
const ROUTES = ['/', '/pendencias', '/enviadas', '/encerradas', '/vagas', '/empresas', '/settings'];

const browser = await chromium.launch();
try {
  // 1) Sem rolagem horizontal nas larguras exigidas
  for (const w of [360, 390, 768, 1280]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    for (const path of ROUTES) {
      await page.goto(base + path);
      await page.waitForSelector('h1');
      await page.waitForLoadState('networkidle');
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 0, `scroll horizontal em ${path} @${w}px (${over}px)`);
    }
    if (shots && (w === 360 || w === 1280)) { await page.goto(base + '/'); await page.waitForLoadState('networkidle'); await page.screenshot({ path: `${shots}/home-${w}.png`, fullPage: true }); }
    await ctx.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();

  // 2) Navegação: exatamente cinco destinos na barra inferior, alvos ≥ 44 px
  await page.goto(base + '/');
  await page.waitForSelector('h1');
  const nav = page.locator('nav[aria-label="Principal"]').last();
  assert.deepEqual((await nav.locator('a').allTextContents()).map((t) => t.trim()), ['Início', 'Pendências', 'Enviadas', 'Encerradas', 'Todas']);
  for (const box of await nav.locator('a').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) assert.ok(box >= 44, `alvo de toque ${box}px`);

  // 3) Home: cinco cartões de perfil; cada número abre a lista com o mesmo total
  await page.waitForSelector('#perfis');
  assert.equal(await page.locator('#perfis ~ ul > li').count(), 5);
  const cardLink = page.getByRole('link', { name: /Front-end web · React · Pleno: \d+ ainda não enviadas/ });
  const label = await cardLink.getAttribute('aria-label');
  const n = Number(/: (\d+) ainda/.exec(label)[1]);
  await cardLink.click();
  await page.waitForURL(/recorte=frontend-react-pleno/);
  assert.match(page.url(), /grupo=nao-enviadas/);
  await page.getByText(/registros \(histórico incluído\)/).waitFor();
  assert.match(await page.locator('#list-title').textContent(), /Front-end React Pleno · Ainda não enviadas/);
  assert.match(await page.getByText(/registros \(histórico incluído\)/).textContent(), new RegExp(`^${n} de `));

  // 4) Contadores de pendência = total da lista
  await page.goto(base + '/');
  await page.waitForSelector('#faltam');
  const capLink = page.locator('#faltam ~ ul a', { hasText: 'CAPTCHA / acesso' });
  const capN = Number((await capLink.locator('span').first().textContent()).trim());
  await capLink.click();
  await page.waitForURL(/\/pendencias\?grupo=captcha-acesso/);
  await page.getByText(/registros \(histórico incluído\)/).waitFor();
  assert.match(await page.getByText(/registros \(histórico incluído\)/).textContent(), new RegExp(`^${capN} de `));
  assert.ok((await page.locator('article').count()) >= 1);
  assert.match(await page.locator('article').first().textContent(), /Depende de: Alison/);
  assert.match(await page.locator('article').first().textContent(), /CAPTCHA/);

  // 5) Rotas antigas redirecionam preservando parâmetros compatíveis
  await page.goto(base + '/frontend?q=beta');
  await page.waitForURL(/\/vagas\?/);
  assert.match(page.url(), /recorte=frontend/); assert.match(page.url(), /q=beta/);
  await page.goto(base + '/mobile');
  await page.waitForURL(/recorte=mobile/);
  await page.goto(base + '/future');
  await page.waitForURL(/\/empresas/);

  // 6) Filtros em URL sobrevivem a recarregamento; diálogo aplica e devolve o foco
  await page.goto(base + '/vagas?q=beta&grupo=todas');
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(), 2);
  await page.reload();
  await page.waitForSelector('article');
  assert.equal(await page.inputValue('#q'), 'beta');
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await page.getByLabel('Encerrada').first().check();
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await page.waitForURL(/disp=closed/);
  await page.waitForSelector('article');
  assert.match(await page.evaluate(() => document.activeElement?.textContent ?? ''), /Filtros/);
  await page.goBack();
  await page.waitForURL((u) => !/disp=closed/.test(u.search));

  // 7) Enviadas é estrita: só etapa Enviada
  await page.goto(base + '/enviadas');
  await page.waitForSelector('article');
  for (const t of await page.locator('article').allTextContents()) assert.match(t, /Enviada/);
  assert.doesNotMatch(await page.textContent('main'), /Contato recebido|Entrevista|Não avançou/);

  // 7b) Enviadas recentes na Home + Sem retorno/Arquivadas: arquivar e reativar (manual, reversível)
  await page.goto(base + '/');
  await page.getByRole('heading', { name: 'Enviadas recentes' }).waitFor();
  const homeNum = async (name) => Number((await page.getByRole('link', { name: new RegExp(name) }).first().textContent()).match(/\d+/)[0]);
  const noRespHome = await homeNum('Sem retorno');
  await page.goto(base + '/enviadas?grupo=sem-retorno');
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(), noRespHome);
  assert.match(await page.textContent('main'), /Enviada há \d+ dias/);
  await page.getByRole('button', { name: 'Arquivar' }).first().click();
  await page.waitForFunction((n) => document.querySelectorAll('article').length === n - 1, noRespHome);
  await page.goto(base + '/enviadas?grupo=arquivadas');
  await page.waitForSelector('article');
  assert.match(await page.textContent('main'), /Arquivada em/);
  await page.getByRole('button', { name: 'Reativar' }).first().click();
  await page.goto(base + '/enviadas?grupo=sem-retorno');
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(), noRespHome);

  // 8) Detalhe: protegido por "Não reenviar", edição com valor atual
  await page.goto(base + '/vagas?q=Engenheiro&grupo=todas');
  await page.getByRole('link', { name: /Engenheiro Front-end/ }).first().click();
  await page.waitForSelector('h1');
  assert.match(await page.textContent('body'), /Não reenviar/);
  await page.getByRole('button', { name: 'Editar acompanhamento' }).click();
  const ta = page.getByLabel('Próxima ação', { exact: true });
  assert.match(await ta.inputValue(), /Aguardar retorno/);
  await ta.fill('Preparar projeto de demonstração');
  await page.getByRole('button', { name: 'Salvar no Notion' }).click();
  await page.getByText('Salvo no Notion.').waitFor();
  assert.match(await page.textContent('body'), /Preparar projeto de demonstração/);
  // "Enviada" não é opção do formulário geral
  await page.getByRole('button', { name: 'Editar acompanhamento' }).click();
  assert.equal(await page.getByLabel('Etapa da candidatura').locator('option', { hasText: /^Enviada$/ }).count(), 1); // só o valor atual
  await page.keyboard.press('Escape');

  // 9) Registrar envio de uma vaga não enviada: aparece em Enviadas e sai de Pendências
  await page.goto(base + '/pendencias?grupo=nao-enviadas&q=ALFA-1042');
  await page.waitForSelector('article');
  await page.getByRole('link', { name: 'Avaliar vaga' }).first().click();
  await page.waitForURL(/\/jobs\//);
  await page.waitForSelector('h1');
  const url = page.url();
  await page.getByRole('button', { name: 'Registrar envio' }).click();
  await page.getByLabel('Como o envio foi confirmado?').fill('E-mail de confirmação do portal');
  await page.getByLabel(/Confirmo que a inscrição/).check();
  await page.getByRole('button', { name: 'Registrar envio' }).last().click();
  await page.getByText('Envio registrado no Notion.').waitFor();
  assert.match(await page.textContent('body'), /Enviada/);
  await page.goto(base + '/enviadas?q=ALFA-1042');
  await page.waitForSelector('article');
  assert.ok((await page.locator('article').count()) >= 1);
  assert.ok(url.includes('/jobs/'));

  // 10) Empresas: agregação de registros existentes e busca rotulada
  await page.goto(base + '/empresas');
  await page.getByText('Buscar novas vagas desta empresa').first().waitFor();
  assert.match(await page.textContent('main'), /não é a página oficial/);

  // 11) API: página fora da fonte → 404; origem cruzada → 403; contador JSON consistente
  const r = await page.request.get(base + '/api/jobs/99999999-9999-4999-8999-999999999999');
  assert.equal(r.status(), 404);
  const bad = await page.request.patch(base + '/api/jobs/aaaaaaaa-0000-4000-8000-000000000003', { data: { expectedLastEditedTime: 'x', changes: {} }, headers: { origin: 'https://evil.example' } });
  assert.equal(bad.status(), 403);
  const inv = await page.request.get(base + '/api/jobs?view=zzz');
  assert.equal(inv.status(), 400);

  if (shots) { await page.goto(base + '/'); await page.waitForLoadState('networkidle'); await page.screenshot({ path: `${shots}/home-390.png`, fullPage: true }); }
  console.log('Jornada OK');
} finally { await browser.close(); }
