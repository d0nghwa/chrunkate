import { Zip, ZipPassThrough } from 'fflate';

const MAX_ZIP32_BYTES = 0xffff_ffff;
const EMPTY_CHUNK = new Uint8Array(0);

export type ZipWriterRequest =
  | { readonly kind: 'begin'; readonly id: number; readonly opfsFileName: string }
  | { readonly kind: 'addBlob'; readonly id: number; readonly entryPath: string; readonly blob: Blob }
  | {
      readonly kind: 'addBytes';
      readonly id: number;
      readonly entryPath: string;
      readonly bytes: ArrayBuffer;
    }
  | { readonly kind: 'finish'; readonly id: number }
  | { readonly kind: 'abort'; readonly id: number };

export type ZipWriterResponse =
  | { readonly kind: 'ok'; readonly id: number; readonly totalBytes?: number }
  | { readonly kind: 'error'; readonly id: number; readonly message: string };

interface ActiveSession {
  readonly opfsFileName: string;
  readonly rootDir: FileSystemDirectoryHandle;
  readonly syncHandle: FileSystemSyncAccessHandle;
  readonly zip: Zip;
  offset: number;
  writeError: Error | null;
}

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
let session: ActiveSession | null = null;
let chain: Promise<void> = Promise.resolve();

workerScope.onmessage = (event: MessageEvent<ZipWriterRequest>) => {
  const req = event.data;
  chain = chain.then(() => handleRequest(req));
};

async function handleRequest(request: ZipWriterRequest): Promise<void> {
  try {
    switch (request.kind) {
      case 'begin':
        await beginSession(request.opfsFileName);
        postOk(request.id);
        return;
      case 'addBlob':
        await addBlobEntry(request.entryPath, request.blob);
        postOk(request.id);
        return;
      case 'addBytes':
        addBytesEntry(request.entryPath, request.bytes);
        postOk(request.id);
        return;
      case 'finish': {
        const totalBytes = finishSession();
        postOk(request.id, totalBytes);
        return;
      }
      case 'abort':
        await abortSession();
        postOk(request.id);
        return;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const response: ZipWriterResponse = { kind: 'error', id: request.id, message };
    workerScope.postMessage(response);
  }
}

async function beginSession(opfsFileName: string): Promise<void> {
  if (session) {
    await abortSession();
  }
  const rootDir = await navigator.storage.getDirectory();
  const handle = await rootDir.getFileHandle(opfsFileName, { create: true });
  const syncHandle = await handle.createSyncAccessHandle();
  syncHandle.truncate(0);

  const active: ActiveSession = {
    opfsFileName,
    rootDir,
    syncHandle,
    zip: null as unknown as Zip,
    offset: 0,
    writeError: null,
  };
  const zip = new Zip((err, data) => {
    if (active.writeError) {
      return;
    }
    if (err) {
      active.writeError = err;
      return;
    }
    if (data.byteLength === 0) {
      return;
    }
    if (active.offset + data.byteLength > MAX_ZIP32_BYTES) {
      active.writeError = new Error('Export archive exceeds 4 GiB ZIP32 limit');
      return;
    }
    const written = active.syncHandle.write(
      data as Uint8Array<ArrayBuffer>,
      { at: active.offset },
    );
    if (written !== data.byteLength) {
      active.writeError = new Error(`Short OPFS write: expected ${data.byteLength}, wrote ${written}`);
      return;
    }
    active.offset += written;
  });
  (active as { zip: Zip }).zip = zip;
  session = active;
}

async function addBlobEntry(entryPath: string, blob: Blob): Promise<void> {
  const active = requireSession();
  const entry = new ZipPassThrough(entryPath);
  active.zip.add(entry);
  const reader = blob.stream().getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        entry.push(EMPTY_CHUNK, true);
        assertNoWriteError(active);
        return;
      }
      entry.push(value, false);
      assertNoWriteError(active);
    }
  } finally {
    reader.releaseLock();
  }
}

function addBytesEntry(entryPath: string, bytes: ArrayBuffer): void {
  const active = requireSession();
  const entry = new ZipPassThrough(entryPath);
  active.zip.add(entry);
  entry.push(new Uint8Array(bytes), true);
  assertNoWriteError(active);
}

function finishSession(): number {
  const active = requireSession();
  session = null;
  try {
    active.zip.end();
    assertNoWriteError(active);
    active.syncHandle.flush();
    return active.offset;
  } finally {
    active.syncHandle.close();
  }
}

async function abortSession(): Promise<void> {
  const active = session;
  if (!active) {
    return;
  }
  session = null;
  active.syncHandle.close();
  await active.rootDir.removeEntry(active.opfsFileName).catch(() => undefined);
}

function requireSession(): ActiveSession {
  if (!session) {
    throw new Error('Zip writer session is not active');
  }
  assertNoWriteError(session);
  return session;
}

function assertNoWriteError(active: ActiveSession): void {
  if (active.writeError) {
    throw active.writeError;
  }
}

function postOk(id: number, totalBytes?: number): void {
  const response: ZipWriterResponse =
    totalBytes === undefined ? { kind: 'ok', id } : { kind: 'ok', id, totalBytes };
  workerScope.postMessage(response);
}
