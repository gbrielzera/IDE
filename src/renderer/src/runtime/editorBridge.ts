// Ponte dos comandos do Python (insert_text, insert_link, format) para o editor de cada componente.
export interface EditorHandle {
  insertText(text: string): void
  insertLink(url: string): void
  format(): void
}

const handles = new Map<string, EditorHandle>()

export function registerEditor(id: string, handle: EditorHandle): () => void {
  handles.set(id, handle)
  return () => {
    if (handles.get(id) === handle) handles.delete(id)
  }
}

export function runEdit(id: string, action: string, text: string): void {
  const h = handles.get(id)
  if (!h) return
  if (action === 'insert_text') h.insertText(text)
  else if (action === 'insert_link') h.insertLink(text)
  else if (action === 'format') h.format()
}
