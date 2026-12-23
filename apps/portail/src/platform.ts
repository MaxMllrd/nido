/**
 * Différences entre le logiciel installé (Tauri) et la version navigateur.
 * Le reste de l'appli appelle seulement ces fonctions.
 */
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/**
 * Le site tourne dans l'appli mère « Nido » (apps/appli-mere/) : on affiche
 * le portail comme sur le web. `isDesktop` reste vrai pour les fichiers.
 */
export const isAppliMere = typeof window !== 'undefined' && '__APPLI_MERE__' in window;

/** Enregistre un fichier texte : boîte « Enregistrer sous » dans le logiciel, téléchargement dans le navigateur. */
export async function saveTextFile(filename: string, content: string, mime: string): Promise<void> {
  if (isDesktop) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const ext = filename.split('.').pop() ?? '';
    const path = await save({ defaultPath: filename, filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
    if (path) await writeTextFile(path, content);
    return;
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Enregistre un fichier binaire (PDF…) : boîte « Enregistrer sous » sur le logiciel, téléchargement sur le web. */
export async function saveBinaryFile(filename: string, data: Uint8Array, mime: string): Promise<void> {
  if (isDesktop) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    const ext = filename.split('.').pop() ?? '';
    const path = await save({ defaultPath: filename, filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
    if (path) await writeFile(path, data);
    return;
  }
  const blob = new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
