import { expect, mock, test } from 'claude-code/testing'

import { limpiar } from '../hooks/register'

// Datos falsos armados en tiempo de ejecución para que los escáneres de secretos no los marquen.
const f = (...partes: string[]) => partes.join('')
const GH = f('gh', 'p_', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')

const ORIGEN = { kind: 'composer' } as const
const VISTA = { isFullscreen: false, columns: 80 } as const

test('quita secretos y datos personales', async () => {
  const casos = [
    GH,
    f('sk-', 'ant-api03-abcdefghijklmnopqrstuv'),
    f('sk_', 'live_51HxAbCdEfGhIjKlMn'),
    f('npm', '_abcdefghijklmnopqrstuvwxyz0123456789'),
    f('glp', 'at-abcdefghij1234567890'),
    'luis@example.com',
    'tel +54 9 11 5555 1234',
    'https://user:pass@example.com/x',
    'password = hunter2secret',
    'password: "mi clave larga"',
    'mi contraseña es Hunter2024!',
    'DefaultEndpointsProtocol=https;AccountKey=abc123XYZ==;',
    'DNI 30.123.456',
    'CBU 0170099220000067797370',
    'CUIT 20-30123456-7',
    'tarjeta 4111 1111 1111 1111',
  ]
  for (const caso of casos) {
    const { limpio, quitado } = limpiar(caso)
    expect([caso, quitado.length > 0, limpio]).toEqual([caso, true, expect.stringContaining('quitado]')])
  }
  expect(limpiar('mi contraseña es Hunter2024!').limpio).not.toContain('Hunter2024')
})

test('no rompe fechas, SHAs, PR ni IDs', async () => {
  const texto = [
    'Decidido por Luis 2026-12-21 14:30',
    'SHA a1b2c3d4e5f6, PR 123, issue #24',
    'https://github.com/o/r/actions/runs/12345678901/job/34567890123',
    'comentario 2551234567',
    'https://github.com/o/r/pull/7#issuecomment-2551234567',
  ].join('\n')
  const { limpio, quitado } = limpiar(texto)
  expect(quitado).toEqual([])
  expect(limpio).toBe(texto)
})

type Archivo = { texto: string; mtime: number }

async function preparar($: any, on: any, checkpoints: Record<string, number> = {}) {
  const reloj = mock.clock(on, { now: 1000 })
  const corridos: string[] = []
  const archivos = new Map<string, Archivo>()
  for (const [rol, mtime] of Object.entries(checkpoints)) {
    archivos.set(`/repo/.claude/recovery/${rol}.md`, { texto: 'x', mtime })
  }
  archivos.set('/repo/.git/info/exclude', { texto: '# git\n', mtime: 0 })
  on('process.run', () => ({
    value: { exitCode: 0, stdout: '/repo\n/repo/.git/info/exclude\n', stderr: '' },
  }))
  on('fs.exists', (_: unknown, e: { path: string }) => ({
    value: e.path === '/repo/.claude/recovery' ? [...archivos.keys()].some(k => k.includes('recovery')) : archivos.has(e.path),
  }))
  on('fs.read', (_: unknown, e: { path: string }) => ({ value: archivos.get(e.path)?.texto ?? '' }))
  on('fs.write', (_: unknown, e: { path: string; text: string }) => {
    archivos.set(e.path, { texto: e.text, mtime: reloj.now() })
    return { value: undefined }
  })
  on('fs.list', () => ({
    value: [...archivos.entries()]
      .filter(([k]) => k.startsWith('/repo/.claude/recovery/'))
      .map(([k, v]) => ({ name: k.slice(23), kind: 'file', size: 1, mtimeMs: v.mtime, isLink: false })),
  }))
  on('prompt.submit', (_: unknown, e: { text: string }) => ({ text: e.text }))
  on('command.run', (_: unknown, e: { command: string }) => {
    corridos.push(e.command)
    return { text: 'engine' }
  })
  const trabajar = () => $.prompt.submit({ text: 'arreglá el login', wait: true, origin: ORIGEN })
  const comando = (command: string, args = '') =>
    $.command.run({ command, args, origin: ORIGEN, presentation: VISTA })
  return { reloj, corridos, archivos, trabajar, comando }
}

test('/limpiar avisa si hubo trabajo y no hay checkpoint', async ($, on) => {
  const { reloj, corridos, trabajar, comando } = await preparar($, on)
  await trabajar()
  const { text } = await comando('limpiar')
  await reloj.advance(100)
  expect(text).toContain('No hay checkpoint reciente')
  expect(corridos).not.toContain('clear')
})

test('/limpiar pregunta si no sabe el rol, aunque otro rol tenga checkpoint', async ($, on) => {
  const { reloj, corridos, comando } = await preparar($, on, { 'otro-rol': 5000 })
  const { text } = await comando('limpiar')
  await reloj.advance(100)
  expect(text).toContain('No hay checkpoint reciente')
  expect(corridos).not.toContain('clear')
})

test('/limpiar limpia si el checkpoint del rol es posterior al trabajo', async ($, on) => {
  const { reloj, corridos, trabajar, comando } = await preparar($, on, { qa: 5000 })
  await trabajar()
  await comando('retomar', 'qa')
  const { text } = await comando('limpiar')
  await reloj.advance(100)
  expect(text).toBe('Limpiando el contexto…')
  expect(corridos).toContain('clear')
})

test('/limpiar si limpia aunque no haya checkpoint', async ($, on) => {
  const { reloj, corridos, trabajar, comando } = await preparar($, on)
  await trabajar()
  await comando('limpiar', 'si')
  await reloj.advance(100)
  expect(corridos).toContain('clear')
})

test('guardar_checkpoint limpia, agrega con fecha y excluye de Git en la raíz', async ($, on) => {
  const { archivos } = await preparar($, on)
  const r = await $.tool.call({
    tool: 'mcp__recuperacion__guardar_checkpoint',
    rol: 'lider-finanzas',
    markdown: '**Objetivo:** login\nclave ' + GH,
  })
  const local = archivos.get('/repo/.claude/recovery/lider-finanzas.md')?.texto ?? ''
  expect(local).toContain('# Checkpoints · lider-finanzas')
  expect(local).toContain('## Checkpoint · 19')
  expect(local).not.toContain('ghp_')
  expect(archivos.get('/repo/.claude/recovery/.ultimo-lider-finanzas.md')?.texto).toContain('quitado]')
  expect(archivos.get('/repo/.git/info/exclude')?.texto).toContain('/.claude/recovery/')
  expect(JSON.stringify(r)).toContain('token de GitHub')
})

test('guardar_checkpoint rechaza un rol con ruta', async ($, on) => {
  await preparar($, on)
  const r = await $.tool.call({ tool: 'mcp__recuperacion__guardar_checkpoint', rol: '../x', markdown: 'a' })
  expect(JSON.stringify(r)).toContain('Rol inválido')
})

test('celular y VS Code: ícono arriba que se despliega', async ($, on) => {
  await preparar($, on)
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount({ plugin: 'recuperacion', component: 'AbovePrompt', props: { hasSurvey: false }, surface } as any)
    expect(await ui.find({ type: 'Button', text: '🔖' })).toBeTruthy()
    expect(await ui.find({ type: 'Button', text: 'Checkpoint' })).toBeFalsy()
    await ui.press({ plugin: 'recuperacion', key: 'abrir' })
    expect(await ui.find({ type: 'Button', text: 'Limpiar' })).toBeTruthy()
    await ui.press({ plugin: 'recuperacion', key: 'cerrar' })
    await ui.unmount()
  }
})

test('escritorio y terminal: ícono al costado, menú flotante, sin fila arriba', async ($, on) => {
  const { corridos } = await preparar($, on)
  on('command.list', () => ({ value: [{ name: 'checkpoint' }] as any }))
  for (const surface of ['desktop', 'terminal'] as const) {
    corridos.length = 0
    const ui = await $.ui.mount({
      plugin: 'recuperacion', component: 'BesidePrompt', surface,
      props: { maxColumns: 20, floatRows: 10, floatColumns: 40, isWorking: false },
    } as any)
    expect(await ui.find({ type: 'Client', key: 'icono' } as any)).toBeTruthy()
    expect(await ui.find({ type: 'Client', key: 'menu' } as any)).toBeFalsy()
    await (ui as any).pointer({ type: 'up', x: 0, y: 0, button: 'left', in: 'icono' } as any)
    expect(await ui.find({ type: 'Client', key: 'menu' } as any)).toBeTruthy()
    await (ui as any).pointer({ type: 'up', x: 2, y: 1, button: 'left', in: 'menu' } as any)
    expect(corridos).toContain('checkpoint')
    expect(await ui.find({ type: 'Client', key: 'menu' } as any)).toBeFalsy()
    await ui.unmount()

    // Con el costado dibujado, arriba no queda nada.
    const arriba = await $.ui.mount({ plugin: 'recuperacion', component: 'AbovePrompt', props: { hasSurvey: false }, surface } as any)
    expect(await arriba.find({ type: 'Button', text: '🔖' })).toBeFalsy()
    await arriba.unmount()
  }
})

test('terminal sin margen al costado: el ícono queda arriba como respaldo', async ($, on) => {
  await preparar($, on)
  const ui = await $.ui.mount({ plugin: 'recuperacion', component: 'AbovePrompt', props: { hasSurvey: false }, surface: 'terminal' } as any)
  expect(await ui.find({ type: 'Button', text: '🔖' })).toBeTruthy()
  await ui.unmount()
})

test('escritorio: nada arriba del cuadro de texto; panel lateral con los botones', async ($, on) => {
  const { corridos } = await preparar($, on)
  on('command.list', () => ({ value: [{ name: 'checkpoint' }] as any }))
  const arriba = await $.ui.mount({ plugin: 'recuperacion', component: 'AbovePrompt', props: { hasSurvey: false }, surface: 'desktop' } as any)
  expect(await arriba.find({ type: 'Button', text: '🔖' })).toBeFalsy()
  await arriba.unmount()

  const panel = await $.ui.mount({
    plugin: 'recuperacion', component: 'Pane', requestId: 'recuperacion-panel', surface: 'desktop',
    props: { title: 'Checkpoints', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
  } as any)
  expect(await panel.find({ type: 'Button', text: 'Limpiar' })).toBeTruthy()
  await panel.press({ plugin: 'recuperacion', key: 'p-0' })
  expect(corridos).toContain('checkpoint')
  await panel.unmount()
})
