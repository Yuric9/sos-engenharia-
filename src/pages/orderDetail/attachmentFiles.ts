// Limites e funções auxiliares dos anexos da O.S.
import { Attachment } from '../../types';

export const DESKTOP_MAX_BYTES = 10 * 1024 * 1024;
export const WEB_MAX_BYTES = 900000;
export const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export type ViewerState = { attachment: Attachment; url: string; imageIndex?: number } | null;
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || '');
      const comma = value.indexOf(',');
      if (comma < 0) return reject(new Error('Arquivo inválido'));
      resolve(value.slice(comma + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export const fileKind = (a: Attachment) =>
  a.type === 'application/pdf'
    ? 'PDF'
    : a.type.includes('word')
      ? 'WORD'
      : a.type.startsWith('image/')
        ? 'IMAGEM'
        : 'ARQUIVO';
export const fileSize = (a: Attachment) =>
  a.sizeBytes
    ? `${(a.sizeBytes / 1024).toFixed(a.sizeBytes > 1024 * 1024 ? 1 : 0)} KB`
    : 'Tamanho não informado';
