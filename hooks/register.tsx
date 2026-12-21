import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Checkpoint } from '../types'

const P = 'recuperacion'
const PANEL = 'recuperacion-panel'
const SUB = '.claude/recovery'

const checkpoints = atom({ plugin: 'recuperacion', key: 'checkpoints' } as const, [], { shape: 'cp-1' })
const rolActual = atom({ plugin: 'recuperacion', key: 'rol' } as const, null)
// Hora de inicio del último turno de trabajo (-1 = ninguno en este chat).
const ultimoTrabajo = atom({ plugin: 'recuperacion', key: 'ultimoTrabajo' } as const, -1)
// Fila de botones desplegada o plegada en un ícono (plegada por defecto).
const abierto = atom({ plugin: 'recuperacion', key: 'abierto' } as const, false)

// ---------- Limpieza de secretos y datos personales ----------

type Regla = { nombre: string; re: RegExp }

const REGLAS: Regla[] = [
  { nombre: 'clave privada', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { nombre: 'token de GitHub', re: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { nombre: 'token de GitLab', re: /\bglpat-[\w-]{20,}/g },
  { nombre: 'clave de Anthropic/OpenAI', re: /\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}\b/g },
  { nombre: 'clave de Stripe', re: /\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}/g },
  { nombre: 'token de npm', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { nombre: 'token de Hugging Face', re: /\bhf_[A-Za-z0-9]{30,}/g },
  { nombre: 'clave de SendGrid', re: /\bSG\.[\w-]{16,}\.[\w-]{20,}/g },
  { nombre: 'clave de AWS', re: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { nombre: 'clave de Google', re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { nombre: 'token de Slack', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { nombre: 'webhook de Slack', re: /hooks\.slack\.com\/services\/\S+/g },
  { nombre: 'token JWT', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { nombre: 'token Bearer', re: /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/g },
  { nombre: 'usuario y clave en URL', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/gi },
  { nombre: 'token en URL', re: /[?&](?:token|access_token|api_key|apikey|key|sig|signature|password)=[^\s&)]+/gi },
  { nombre: 'cadena de conexión', re: /\b(?:AccountKey|SharedAccessKey|pwd|password)=[^;\s]+/gi },
  {
    nombre: 'contraseña o secreto',
    re: /\b(?:password|passwd|pass|contraseña|contrasena|clave|secret|secreto|api[_-]?key|token)\s*[:=]\s*(?:"[^"\n]{4,}"|'[^'\n]{4,}'|[^\s"']{6,})/gi,
  },
  {
    nombre: 'contraseña dicha en texto',
    re: /\b(?:password|contraseña|contrasena|clave|pass)\s+(?:es|era|nueva|actual)\s*:?\s*["']?\S+/gi,
  },
  { nombre: 'email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { nombre: 'CBU/CVU', re: /\b\d{22}\b/g },
  { nombre: 'CUIT/CUIL', re: /\b(?:20|23|24|27|30|33|34)-\d{8}-\d\b/g },
  { nombre: 'DNI', re: /\b(?:DNI|documento|doc\.?)\D{0,5}\d{1,2}\.?\d{3}\.?\d{3}\b|\b\d{1,2}\.\d{3}\.\d{3}\b/gi },
  {
    nombre: 'teléfono',
    re: /(?<![\w/#=.-])\+\d(?:[\s-]?\d){8,14}(?![\w/#=.-])|\b(?:tel|tel\.|teléfono|telefono|cel|celular|whatsapp|móvil|movil)\s*:?\s*\+?\d(?:[\s-]?\d){7,14}\b/gi,
  },
]

function luhn(digitos: string): boolean {
  let suma = 0
  for (let i = 0; i < digitos.length; i++) {
    let d = Number(digitos[digitos.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    suma += d
  }
  return suma % 10 === 0
}

const TARJETA = /(?<![\w/#=.-])(?:\d[ -]?){12,18}\d(?![\w/#=.-])/g

export function limpiar(texto: string): { limpio: string; quitado: string[] } {
  const quitado: string[] = []
  let limpio = texto
  for (const { nombre, re } of REGLAS) {
    limpio = limpio.replace(re, () => {
      quitado.push(nombre)
      return `[${nombre} quitado]`
    })
  }
  limpio = limpio.replace(TARJETA, m => {
    if (!luhn(m.replace(/\D/g, ''))) return m
    quitado.push('número de tarjeta')
    return '[número de tarjeta quitado]'
  })
  return { limpio, quitado }
}

function resumen(quitado: string[]): string[] {
  const cuenta = new Map<string, number>()
  for (const q of quitado) cuenta.set(q, (cuenta.get(q) ?? 0) + 1)
  return [...cuenta].map(([q, n]) => (n > 1 ? `${q} (${n})` : q))
}

// ---------- Utilidades ----------

const ROL_VALIDO = /^[a-z0-9][a-z0-9-]{0,63}$/

function fecha(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const signo = off >= 0 ? '+' : '-'
  const abs = Math.abs(off)
  return (
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
    `${p(d.getHours())}:${p(d.getMinutes())} (UTC${signo}${p(Math.floor(abs / 60))}:${p(abs % 60)})`
  )
}

type Raiz = { dir: string; exclude: string | null }

// Carpeta de checkpoints en la raíz del repositorio (aunque Claude se abra en una subcarpeta).
async function raiz($: EngineInterface): Promise<Raiz> {
  try {
    const r = await $.process.run([
      'git', 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-path', 'info/exclude',
    ])
    const [top, exclude] = String(r.stdout ?? '').trim().split(/\r?\n/)
    if (r.exitCode === 0 && top && exclude) return { dir: `${top}/${SUB}`, exclude }
  } catch {
    // sin Git: se usa la carpeta actual
  }
  return { dir: SUB, exclude: null }
}

async function listar($: EngineInterface): Promise<Checkpoint[]> {
  const { dir } = await raiz($)
  if (!(await $.fs.exists(dir))) return []
  const lista: Checkpoint[] = []
  for (const f of await $.fs.list(dir)) {
    if (f.kind !== 'file' || !f.name.endsWith('.md') || f.name.startsWith('.')) continue
    lista.push({ rol: f.name.slice(0, -3), modificado: f.mtimeMs })
  }
  return lista.sort((a, b) => b.modificado - a.modificado)
}

async function excluirDeGit($: EngineInterface, exclude: string | null): Promise<string> {
  if (!exclude) return 'sin repositorio Git: nada que excluir'
  try {
    const linea = `/${SUB}/`
    const actual = (await $.fs.exists(exclude)) ? await $.fs.read(exclude) : ''
    if (actual.split(/\r?\n/).includes(linea)) return 'ya excluido'
    const sep = actual === '' || actual.endsWith('\n') ? '' : '\n'
    await $.fs.write(exclude, `${actual}${sep}# plugin recuperacion\n${linea}\n`)
    return 'agregado a .git/info/exclude'
  } catch {
    return 'NO se pudo agregar a .git/info/exclude: revisá que .claude/recovery no se suba'
  }
}

async function comandoDisponible($: EngineInterface, nombre: string): Promise<string> {
  const lista = await $.command.list()
  if (lista.some(c => c.name === nombre)) return nombre
  return `${P}:${nombre}`
}

// Opciones del menú, en el mismo orden en que se dibujan.
type Opcion = { texto: string; comando: string; args?: string }

function opciones(lista: Checkpoint[]): Opcion[] {
  return [
    { texto: 'Checkpoint', comando: 'checkpoint' },
    ...lista.slice(0, 3).map(c => ({ texto: `Retomar ${c.rol}`, comando: 'retomar', args: c.rol })),
    { texto: 'Limpiar', comando: 'limpiar' },
    { texto: 'Cerrar', comando: '' },
  ]
}

async function ejecutar($: EngineInterface, o: Opcion): Promise<void> {
  await update($, abierto, () => false)
  if (!o.comando) return
  try {
    await $.command.run({ command: await comandoDisponible($, o.comando), args: o.args })
  } catch {
    $.ui.toast(`No pude abrir /${o.comando}: escribilo en el chat.`)
  }
}

// ---------- Registro ----------

export const register: Register = on => {
  // Si la app dibuja el margen al costado, el ícono va ahí; si no (p. ej. otra versión
  // de la app), queda arriba como respaldo.
  let costadoVisto = false

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'limpiar',
      description: 'Limpia el contexto del chat; si no hay checkpoint reciente, pregunta antes',
      argumentHint: '[si]',
    })
    await $.tool.register({
      name: 'guardar_checkpoint',
      description:
        'Guarda un checkpoint del rol: quita secretos y datos personales del texto, lo agrega con fecha y hora a .claude/recovery/<rol>.md (excluido de Git) y deja el texto limpio listo para publicar. Devuelve qué se quitó y la ruta del texto limpio.',
      inputSchema: {
        type: 'object',
        properties: {
          rol: { type: 'string', description: 'Rol en minúsculas con guiones, p. ej. lider-finanzas' },
          markdown: { type: 'string', description: 'Checkpoint en Markdown, sin cabecera de fecha' },
        },
        required: ['rol', 'markdown'],
      },
      isDeferred: false,
    })

    await $.command.register({
      name: 'checkpoints',
      description: 'Abre el panel de checkpoints (Checkpoint, Retomar, Limpiar) en el panel lateral',
    })
    // En la app de escritorio el panel vive en el panel lateral (botón ▢ de la barra de arriba).
    if (e.surface === 'desktop') void $.ui.open({ id: PANEL, title: 'Checkpoints' })

    const lista = await listar($)
    await update($, checkpoints, () => lista)
    if (lista.length > 0) {
      const roles = lista.map(c => `${c.rol} (${fecha(c.modificado)})`).join(', ')
      $.ui.toast(`Hay checkpoints guardados: ${roles}. Para seguir donde quedó: /retomar <rol>`)
    }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const texto = e.text.trim()
    if (!/^\/(?:recuperacion:)?(?:limpiar|checkpoint|retomar)\b/.test(texto)) {
      const ahora = await $.clock.now()
      await update($, ultimoTrabajo, () => ahora)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', async ($, e, next) => {
    if (/^(?:recuperacion:)?(?:checkpoint|retomar)$/.test(e.command)) {
      const rol = e.args.trim().toLowerCase()
      if (ROL_VALIDO.test(rol)) await update($, rolActual, () => rol)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.run', { tool: `mcp__${P}__guardar_checkpoint` }, async ($, e) => {
    const input = e as unknown as { rol?: unknown; markdown?: unknown }
    const rol = String(input.rol ?? '').trim().toLowerCase()
    const markdown = String(input.markdown ?? '')
    if (!ROL_VALIDO.test(rol)) {
      return { isError: true, result: 'rol inválido', text: 'Rol inválido: usar minúsculas, números y guiones (p. ej. lider-finanzas).' }
    }
    const { limpio, quitado } = limpiar(markdown)
    const ahora = await $.clock.now()
    const { dir, exclude } = await raiz($)
    const ruta = `${dir}/${rol}.md`
    const previo = (await $.fs.exists(ruta)) ? await $.fs.read(ruta) : `# Checkpoints · ${rol}\n`
    const entrada = `\n---\n\n## Checkpoint · ${fecha(ahora)}\n\n${limpio.trim()}\n`
    await $.fs.write(ruta, previo + entrada)
    const cuerpo = `${dir}/.ultimo-${rol}.md`
    await $.fs.write(cuerpo, `**Checkpoint · ${fecha(ahora)}**\n\n${limpio.trim()}\n`)
    const exclusion = await excluirDeGit($, exclude)

    await update($, rolActual, () => rol)
    const lista = await listar($)
    await update($, checkpoints, () => lista)

    const sacado = resumen(quitado)
    return {
      result: { archivo_local: ruta, texto_para_github: cuerpo, quitado: sacado, exclusion },
      text:
        `Guardado en ${ruta}. Texto limpio para GitHub: ${cuerpo}. ` +
        (sacado.length ? `Quitado: ${sacado.join(', ')}. ` : 'No se encontraron secretos. ') +
        `Git: ${exclusion}.`,
    }
  }).catch(() => ({ isError: true, result: 'error', text: 'No se pudo guardar el checkpoint local.' }))

  on('command.run', { command: 'checkpoints' }, async $ => {
    await $.ui.open({ id: PANEL, title: 'Checkpoints' })
    return { text: 'Panel de checkpoints abierto.', isTextDisplayOnly: true }
  })

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const lista = await read($, checkpoints)
    const ultimo = lista[0]
    return (
      <Box flexDirection="column" gap="sm" padding="sm">
        <Text dimColor>
          {ultimo ? `Último: ${ultimo.rol}, ${fecha(ultimo.modificado)}` : 'Sin checkpoint en este chat'}
        </Text>
        {opciones(lista)
          .filter(o => o.comando)
          .map((o, i) => (
            <Button key={`p-${i}`} label={o.texto} onPress={() => ejecutar($, o)} />
          ))}
      </Box>
    )
  })

  on('command.run', { command: 'limpiar' }, async ($, e) => {
    const forzar = /^\s*(si|sí|s|yes|y)\s*$/i.test(e.args)
    if (!forzar) {
      const lista = await listar($)
      const rol = await read($, rolActual)
      // Solo cuenta el checkpoint del rol de ESTE chat; sin rol conocido, se pregunta.
      const cp = rol ? lista.find(c => c.rol === rol) : undefined
      const trabajo = await read($, ultimoTrabajo)
      const reciente = cp !== undefined && (trabajo < 0 || cp.modificado >= trabajo)
      if (!reciente) {
        return {
          text: 'No hay checkpoint reciente, ¿limpio igual? Escribí /limpiar si para limpiar, o /checkpoint primero.',
          isTextDisplayOnly: true,
        }
      }
    }
    // /clear no puede correr dentro de este hook: se agenda para cuando el comando termine.
    await $.clock.after(50, async () => {
      try {
        await $.command.run({ command: 'clear' })
      } catch {
        $.ui.toast('No pude limpiar solo: escribí /clear.')
      }
    })
    return { text: 'Limpiando el contexto…', isTextDisplayOnly: true }
  })

  // Escritorio (pestaña Code) y terminal: ícono en el margen derecho del cuadro de texto;
  // no ocupa fila. Al tocarlo flota un menú arriba.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'terminal') || e.props.maxColumns < 2) return next(e)
    if (!costadoVisto) {
      costadoVisto = true
      $.ui.invalidate('ui.render')
    }
    const { Box, Client } = $.ui.resolve(e)
    const lista = await read($, checkpoints)
    const textos = opciones(lista).map(o => o.texto)
    return (
      <Box width={2}>
        <Client key="icono" module="./icono.tsx" props={{ modo: 'icono', opciones: [] }} />
        {(await read($, abierto)) && (
          <Box position="absolute" anchor="above" right={0}>
            <Client key="menu" module="./icono.tsx" props={{ modo: 'menu', opciones: textos }} />
          </Box>
        )}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  on('ui.message', async ($, e, next) => {
    if (e.module !== './icono.tsx' && !e.module.endsWith('/icono.tsx')) return next(e)
    const data = (e.data ?? {}) as { accion?: string; indice?: number }
    if (data.accion === 'alternar') {
      await update($, abierto, v => !v)
    } else if (data.accion === 'elegir' && typeof data.indice === 'number') {
      const o = opciones(await read($, checkpoints))[data.indice]
      if (o) await ejecutar($, o)
    }
    return {}
  })

  // Celular y VS Code no tienen margen al costado: ahí queda el ícono plegable arriba.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // Escritorio: panel lateral (y en sesiones locales, el ícono al costado); nada arriba.
    if (e.surface === 'desktop') return next(e)
    if (costadoVisto && e.surface === 'terminal') return next(e)
    if (e.props.hasSurvey) return next(e)
    const lista = await read($, checkpoints)
    const ultimo = lista[0]
    const { Box, Button, Text } = $.ui.resolve(e)

    // Solo el ícono a la derecha, sin barra de fondo.
    const barra = { alignItems: 'center', gap: 'sm', justifyContent: 'flex-end' } as const

    if (!(await read($, abierto))) {
      return (
        <Box {...barra}>
          <Button key="abrir" label="🔖" plain dimColor onPress={() => update($, abierto, () => true)} />
        </Box>
      )
    }

    const correr = (command: string, args?: string) => async () => {
      await update($, abierto, () => false)
      try {
        await $.command.run({ command: await comandoDisponible($, command), args })
      } catch {
        $.ui.toast(`No pude abrir /${command}: escribilo en el chat.`)
      }
    }
    return (
      <Box {...barra}>
        <Text dimColor>
          {ultimo ? `Último: ${ultimo.rol}, ${fecha(ultimo.modificado)}` : 'Sin checkpoint'}
        </Text>
        <Button key="cp" label="Checkpoint" onPress={correr('checkpoint')} />
        {lista.slice(0, 3).map(c => (
          <Button key={`r-${c.rol}`} label={`Retomar ${c.rol}`} onPress={correr('retomar', c.rol)} />
        ))}
        <Button key="limpiar" label="Limpiar" onPress={correr('limpiar')} />
        <Button key="cerrar" label="▾" plain dimColor onPress={() => update($, abierto, () => false)} />
      </Box>
    )
  })
}
