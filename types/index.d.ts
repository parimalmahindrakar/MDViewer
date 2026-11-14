export type ServerState = {
  status: 'stopped' | 'starting' | 'running' | 'error'
  url: string
  message: string
}

declare module 'claude-code' {
  interface PluginState {
    'md-viewer': {
      server: Shaped<ServerState>
    }
  }
}
