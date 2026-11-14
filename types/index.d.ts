export type FileEntry = { path: string; size: number; mtimeMs: number }
export type Section = { key: string; text: string }
export type TocItem = { key: string; level: 1 | 2 | 3; title: string }
export type DocStatus = 'ok' | 'empty' | 'toolarge' | 'error' | 'missing'
export type Doc = {
  path: string
  size: number
  mtimeMs: number
  status: DocStatus
  message?: string
  totalChars: number
  truncated: boolean
  sections: Section[]
  toc: TocItem[]
}

declare module 'claude-code' {
  interface PluginState {
    'md-viewer': {
      opened: Shaped<boolean>
      files: Shaped<FileEntry[]>
      scan: Shaped<'idle' | 'scanning'>
      capped: Shaped<boolean>
      selected: Shaped<string>
      doc: Shaped<Doc | null>
      filter: Shaped<string>
      collapsed: Shaped<string[]>
      history: Shaped<string[]>
    }
  }
}
