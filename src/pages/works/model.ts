// Tipos, rótulos e funções auxiliares do módulo Obras.

export type WorkStatus =
  'NAO_INICIADA' | 'EM_ANDAMENTO' | 'PARALISADA' | 'ATRASADA' | 'CONCLUIDA' | 'CANCELADA';
export type WorkArea = 'EXECUTIVO' | 'SAUDE' | 'EDUCACAO' | 'OUTRA';
export type MeasurementStatus = 'RASCUNHO' | 'APROVADA' | 'CANCELADA';
export type DocumentKind = 'CONTRATO' | 'PROJETO' | 'MEDICAO' | 'FOTO' | 'ADITIVO' | 'OUTRO';
export interface Measurement {
  id: number;
  number: number;
  date: string;
  period: string;
  value: number;
  status: MeasurementStatus;
  notes?: string;
}
export interface WorkDocument {
  id: string;
  name: string;
  type: string;
  kind: DocumentKind;
  createdAt: string;
  sizeBytes: number;
  dataUrl?: string;
  storedPath?: string;
}
export interface WorkUpdate {
  id: number;
  date: string;
  text: string;
  progress?: number;
}
export interface WorkRecord {
  id: number;
  name: string;
  area: WorkArea;
  address: string;
  object: string;
  company: string;
  startDate: string;
  expectedEndDate: string;
  technicalResponsible: string;
  inspector: string;
  status: WorkStatus;
  physicalProgress: number;
  measurements: Measurement[];
  documents: WorkDocument[];
  updates: WorkUpdate[];
  createdAt: string;
  updatedAt: string;
}

export const STORAGE = 'sos-works-v2';
export const LEGACY_STORAGE = 'sos-works-v1';
export const STATUS_LABELS: Record<WorkStatus, string> = {
  NAO_INICIADA: 'Não iniciada',
  EM_ANDAMENTO: 'Em andamento',
  PARALISADA: 'Paralisada',
  ATRASADA: 'Atrasada',
  CONCLUIDA: 'Concluída',
  CANCELADA: 'Cancelada',
};
export const AREA_LABELS: Record<WorkArea, string> = {
  EXECUTIVO: 'Executivo',
  SAUDE: 'Saúde',
  EDUCACAO: 'Educação',
  OUTRA: 'Outra',
};
export const DOC_LABELS: Record<DocumentKind, string> = {
  CONTRATO: 'Contrato',
  PROJETO: 'Projeto',
  MEDICAO: 'Medição',
  FOTO: 'Foto',
  ADITIVO: 'Aditivo',
  OUTRO: 'Outro arquivo',
};
export const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const today = () => new Date().toISOString().slice(0, 10);
export const brDate = (v?: string) =>
  v ? new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR') : '—';
export const validArea = (v: any): WorkArea =>
  ['EXECUTIVO', 'SAUDE', 'EDUCACAO', 'OUTRA'].includes(v) ? v : 'EXECUTIVO';
export const validStatus = (v: any): WorkStatus =>
  ['NAO_INICIADA', 'EM_ANDAMENTO', 'PARALISADA', 'ATRASADA', 'CONCLUIDA', 'CANCELADA'].includes(v)
    ? v
    : 'NAO_INICIADA';
export const normalizeMeasurement = (m: any): Measurement => ({
  id: Number(m?.id) || Date.now(),
  number: Number(m?.number) || 1,
  date: String(m?.date || today()),
  period: String(m?.period || ''),
  value: Number(m?.value) || 0,
  status:
    m?.status === 'CANCELADA' ? 'CANCELADA' : m?.status === 'RASCUNHO' ? 'RASCUNHO' : 'APROVADA',
  notes: String(m?.notes || ''),
});
export const normalizeWork = (w: any): WorkRecord => ({
  id: Number(w?.id) || Date.now(),
  name: String(w?.name || ''),
  area: validArea(w?.area),
  address: String(w?.address || w?.location || ''),
  object: String(w?.object || ''),
  company: String(w?.company || ''),
  startDate: String(w?.startDate || today()),
  expectedEndDate: String(w?.expectedEndDate || ''),
  technicalResponsible: String(w?.technicalResponsible || ''),
  inspector: String(w?.inspector || ''),
  status: validStatus(w?.status),
  physicalProgress: Math.max(0, Math.min(100, Number(w?.physicalProgress) || 0)),
  measurements: Array.isArray(w?.measurements) ? w.measurements.map(normalizeMeasurement) : [],
  documents: Array.isArray(w?.documents) ? w.documents : [],
  updates: Array.isArray(w?.updates) ? w.updates : [],
  createdAt: String(w?.createdAt || new Date().toISOString()),
  updatedAt: String(w?.updatedAt || new Date().toISOString()),
});
export function loadLocal(): WorkRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE) || localStorage.getItem(LEGACY_STORAGE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(normalizeWork) : [];
  } catch {
    return [];
  }
}
export function saveLocal(items: WorkRecord[]) {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(items));
    localStorage.removeItem(LEGACY_STORAGE);
    return true;
  } catch {
    return false;
  }
}
export function blankWork(): WorkRecord {
  return {
    id: Date.now(),
    name: '',
    area: 'EXECUTIVO',
    address: '',
    object: '',
    company: '',
    startDate: today(),
    expectedEndDate: '',
    technicalResponsible: '',
    inspector: '',
    status: 'NAO_INICIADA',
    physicalProgress: 0,
    measurements: [],
    documents: [],
    updates: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
export function humanSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
export const statusClass = (status: WorkStatus) =>
  status === 'EM_ANDAMENTO'
    ? 's-em_andamento'
    : status === 'CONCLUIDA'
      ? 's-concluida'
      : status === 'PARALISADA'
        ? 's-paralisada'
        : status === 'ATRASADA'
          ? 's-cancelada'
          : status === 'CANCELADA'
            ? 's-cancelada'
            : 's-aberta';
