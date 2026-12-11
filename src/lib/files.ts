/** Triggers a browser download of text content. */
export function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

export async function readTextFile(file: File): Promise<string> {
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error('This file is larger than 10 MB. Split it into smaller files.');
  // Blob.text() is missing in some older browsers (and in jsdom), so fall back to FileReader.
  if (typeof file.text === 'function') return file.text();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read this file.'));
    reader.readAsText(file);
  });
}
