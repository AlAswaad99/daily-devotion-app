/**
 * A change to notes or folders, announced so that a list on another screen can look again.
 *
 * Undo is the reason: a note deleted in the editor is put back from a toast that outlives the
 * editor, and the list underneath has to notice. Listeners just reload; they are cheap.
 */
const listeners = new Set<() => void>()

export function onNotesChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function notesChanged(): void {
  for (const listener of listeners) listener()
}
