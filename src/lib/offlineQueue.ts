// Fila offline: registros feitos sem internet ficam no aparelho e são enviados quando a conexão volta.
// Vale para escritas simples (água, check-in, dor, treino, suplementos). Fotos precisam de internet.
import { supabase } from './supabase';

export type QueueOp =
  | { id: string; kind: 'insert'; table: string; payload: Record<string, unknown>; createdAt: string }
  | { id: string; kind: 'upsert'; table: string; payload: Record<string, unknown>; onConflict: string; createdAt: string }
  | { id: string; kind: 'delete'; table: string; match: Record<string, unknown>; createdAt: string };

/** Entrada de escrita (sem id e data, que o módulo gera). */
export type QueueInput = QueueOp extends infer T ? (T extends QueueOp ? Omit<T, 'id' | 'createdAt'> : never) : never;

const KEY = 'treinou.offlineQueue.v1';
const listeners = new Set<() => void>();

function read(): QueueOp[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as QueueOp[];
  } catch {
    return [];
  }
}

function write(ops: QueueOp[]) {
  localStorage.setItem(KEY, JSON.stringify(ops));
  listeners.forEach((l) => l());
}

export function pendingCount(): number {
  return read().length;
}

export function subscribeQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return e instanceof TypeError; // fetch falhou (sem rede)
}

async function execute(op: QueueOp): Promise<void> {
  if (op.kind === 'insert') {
    const { error } = await supabase.from(op.table).insert(op.payload);
    if (error) throw error;
  } else if (op.kind === 'upsert') {
    const { error } = await supabase.from(op.table).upsert(op.payload, { onConflict: op.onConflict });
    if (error) throw error;
  } else {
    let q = supabase.from(op.table).delete();
    for (const [k, v] of Object.entries(op.match)) q = q.eq(k, v as string);
    const { error } = await q;
    if (error) throw error;
  }
}

/**
 * Executa a escrita agora. Se não houver internet, guarda na fila e devolve "queued".
 * Erros de regra (ex.: valor inválido) são lançados normalmente, sem ir para a fila.
 */
export async function writeOrQueue(op: QueueInput): Promise<'sent' | 'queued'> {
  const full = { ...op, id: crypto.randomUUID(), createdAt: new Date().toISOString() } as QueueOp;
  try {
    await execute(full);
    return 'sent';
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    write([...read(), full]);
    return 'queued';
  }
}

let flushing = false;

/** Tenta enviar tudo o que está na fila, na ordem em que foi feito. */
export async function flushQueue(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    let ops = read();
    while (ops.length > 0) {
      const [next, ...rest] = ops;
      try {
        await execute(next);
        ops = rest;
        write(ops);
        sent++;
      } catch (e) {
        if (isNetworkError(e)) break; // sem internet: tenta depois
        // erro de regra: descarta para não travar a fila
        console.warn('Registro offline descartado por erro:', e);
        ops = rest;
        write(ops);
      }
    }
  } finally {
    flushing = false;
  }
  return sent;
}

/** Liga a sincronização automática: ao voltar a internet e ao abrir o app. */
export function startQueueSync() {
  window.addEventListener('online', () => void flushQueue());
  void flushQueue();
}
