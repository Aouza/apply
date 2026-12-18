// Jornada essencial em modo demonstração (dev server com DEMO_MODE=true).
// Uso: BASE_URL=http://localhost:3100 NODE_PATH=$(npm root -g) node e2e/journey.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const shots = process.env.SHOTS_DIR;

const browser = await chromium.launch();
try {
  // 1) Sem rolagem horizontal nas larguras exigidas
  for (const w of [360, 390, 768, 1280]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    for (const path of ['/', '/frontend', '/fullstack', '/future', '/settings']) {
      await page.goto(base + path);
      await page.waitForSelector('h1');
      await page.waitForLoadState('networkidle');
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 0, `scroll horizontal em ${path} @${w}px (${over}px)`);
    }
    if (shots && (w === 360 || w === 1280)) { await page.goto(base + '/frontend'); await page.waitForSelector('article'); await page.screenshot({ path: `${shots}/frontend-${w}.png` }); }
    await ctx.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();

  // 2) Filtros em URL sobrevivem a recarregamento
  await page.goto(base + '/frontend?q=beta&stage=interview');
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(), 1);
  await page.reload();
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(), 1);
  assert.equal(await page.inputValue('#q'), 'beta');

  // 3) Painel de filtros (diálogo) aplica e limpa
  await page.goto(base + '/frontend');
  await page.waitForSelector('article');
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await page.getByLabel('Encerrada').first().check();
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await page.waitForURL(/avail=closed/);
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(), 1);
  // foco devolvido ao botão que abriu o diálogo
  assert.match(await page.evaluate(() => document.activeElement?.textContent ?? ''), /Filtros/);

  // 4) Detalhe + edição com conflito e rascunho preservado
  await page.goto(base + '/frontend?q=Engenheiro');
  await page.getByRole('link', { name: /Engenheiro Front-end/ }).first().click();
  await page.waitForSelector('h1');
  assert.match(await page.textContent('body'), /Não reenviar/);
  await page.getByRole('button', { name: 'Editar acompanhamento' }).click();
  const ta = page.getByLabel('Próxima ação');
  assert.match(await ta.inputValue(), /Entrevista técnica/); // valor atual, não vazio
  await ta.fill('Preparar projeto de demonstração');
  await page.getByRole('button', { name: 'Salvar no Notion' }).click();
  await page.getByText('Salvo no Notion.').waitFor();
  assert.match(await page.textContent('body'), /Preparar projeto de demonstração/);

  // 5) Disponibilidade não configurada no legado: campo desabilitado com aviso
  await page.getByRole('button', { name: 'Editar acompanhamento' }).click();
  assert.ok(await page.getByLabel('Disponibilidade da vaga').isDisabled());
  await page.getByText('Campo ainda não configurado no Notion').first().waitFor();
  await page.keyboard.press('Escape');

  // 6) Registrar envio indisponível no modo legado (campos novos ausentes)
  assert.ok(await page.getByRole('button', { name: 'Registrar envio' }).isDisabled());

  // 7) Páginas fora das fontes → 404 da API
  const r = await page.request.get(base + '/api/jobs/99999999-9999-4999-8999-999999999999');
  assert.equal(r.status(), 404);
  const bad = await page.request.patch(base + '/api/jobs/aaaaaaaa-0000-4000-8000-000000000003', { data: { expectedLastEditedTime: 'x', changes: {} }, headers: { origin: 'https://evil.example' } });
  assert.equal(bad.status(), 403);

  if (shots) { await page.goto(base + '/'); await page.waitForSelector('h1'); await page.waitForLoadState('networkidle'); await page.screenshot({ path: `${shots}/home-390.png`, fullPage: true }); }
  console.log('Jornada OK');
} finally { await browser.close(); }
