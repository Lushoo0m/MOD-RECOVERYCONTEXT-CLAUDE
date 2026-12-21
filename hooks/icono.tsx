import type { ClientModule } from 'claude-code'

// Dibuja el ícono 🔖 (modo "icono") o el menú flotante (modo "menu") y avisa al
// módulo del mod qué se tocó. Una opción por fila; el menú tiene borde arriba.
type Props = { modo: 'icono' | 'menu'; opciones: string[] }

const Icono: ClientModule<Props> = (props, surface) => {
  const { Box, Text } = surface.elements

  surface.onPointer(e => {
    if (e.type !== 'up' || e.button !== 'left') return
    if (props.modo === 'icono') {
      surface.post({ accion: 'alternar' })
      return
    }
    const fila = e.y - 1
    if (fila >= 0 && fila < props.opciones.length) surface.post({ accion: 'elegir', indice: fila })
  })

  if (props.modo === 'icono') {
    return <Text>🔖</Text>
  }
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} backgroundColor="userMessageBackground">
      {props.opciones.map(o => (
        <Text>{o}</Text>
      ))}
    </Box>
  )
}

export default Icono
