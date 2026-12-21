export type Checkpoint = { rol: string; modificado: number }

declare module 'claude-code' {
  interface PluginState {
    recuperacion: {
      checkpoints: Shaped<Checkpoint[]>
      rol: string | null
      ultimoTrabajo: number
      oculto: boolean
    }
  }
}
