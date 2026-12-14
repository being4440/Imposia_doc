import type {
  AdvancedConfig,
  ComputedPlan,
  ImpositionConfigSnapshot,
  LogicalPageEntry,
  PdfValidationReport,
  SimpleConfig,
  SourcePageMetric,
} from '../types/imposition';
import type { PrintCostInputs } from '../types/cost';

const DB_NAME = 'imposia_doc_studio_v1';
const STORE_NAME = 'active_session';
const SESSION_KEY = 'current';

export interface PersistedStudioSession {
  activeView: 'wizard' | 'workspace' | 'preview' | 'results' | 'tutorials' | 'cost';
  sourceFileName: string;
  sourceFileSizeBytes: number;
  sourcePageCount: number;
  firstPageWidthMm: number;
  firstPageHeightMm: number;
  sourceBytes: Uint8Array;
  sourcePagesMeta?: SourcePageMetric[];
  isSample?: boolean;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  costInputs?: PrintCostInputs;
  logicalSequence?: LogicalPageEntry[];
  outputPdfBytes: Uint8Array | null;
  generatedPlan: ComputedPlan | null;
  generatedConfigSnapshot: ImpositionConfigSnapshot | null;
  validationReport: PdfValidationReport | null;
  keptPreviousVersion: boolean;
  savedAtIso: string;
}

function openSessionDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveStudioSession(
  session: PersistedStudioSession
): Promise<void> {
  const db = await openSessionDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(session, SESSION_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadStudioSession(): Promise<PersistedStudioSession | null> {
  const db = await openSessionDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SESSION_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as PersistedStudioSession | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearStudioSession(): Promise<void> {
  const db = await openSessionDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(SESSION_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
