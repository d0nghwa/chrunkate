import type { ZipWriterRequest, ZipWriterResponse } from './zipWriterWorker';

interface PendingCall {
  readonly resolve: (response: ZipWriterResponse) => void;
  readonly reject: (err: Error) => void;
}

export class ZipWriterClient {
  private readonly worker: Worker;
  private readonly pending = new Map<number, PendingCall>();
  private nextId = 1;
  private terminated = false;

  constructor() {
    this.worker = new Worker(new URL('./zipWriterWorker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<ZipWriterResponse>) => {
      const res = event.data;
      const call = this.pending.get(res.id);
      if (!call) {
        return;
      }
      this.pending.delete(res.id);
      if (res.kind === 'error') {
        call.reject(new Error(res.message));
      } else {
        call.resolve(res);
      }
    };
    this.worker.onerror = (event: ErrorEvent) => {
      this.rejectAll(new Error(event.message || 'Zip writer worker runtime error'));
    };
  }

  async begin(opfsFileName: string): Promise<void> {
    await this.send({ kind: 'begin', id: this.nextId++, opfsFileName }, []);
  }

  async addBlob(entryPath: string, blob: Blob): Promise<void> {
    await this.send({ kind: 'addBlob', id: this.nextId++, entryPath, blob }, []);
  }

  async addBytes(entryPath: string, bytes: ArrayBuffer): Promise<void> {
    await this.send({ kind: 'addBytes', id: this.nextId++, entryPath, bytes }, [bytes]);
  }

  async finish(): Promise<number> {
    const res = await this.send({ kind: 'finish', id: this.nextId++ }, []);
    return res.kind === 'ok' ? (res.totalBytes ?? 0) : 0;
  }

  async abort(): Promise<void> {
    if (this.terminated) {
      return;
    }
    await this.send({ kind: 'abort', id: this.nextId++ }, []).catch(() => undefined);
  }

  terminate(): void {
    if (this.terminated) {
      return;
    }
    this.terminated = true;
    this.worker.terminate();
    this.rejectAll(new Error('ZipWriterClient terminated'));
  }

  private send(request: ZipWriterRequest, transfer: Transferable[]): Promise<ZipWriterResponse> {
    if (this.terminated) {
      return Promise.reject(new Error('ZipWriterClient is terminated'));
    }
    return new Promise((resolve, reject) => {
      this.pending.set(request.id, { resolve, reject });
      this.worker.postMessage(request, transfer);
    });
  }

  private rejectAll(err: Error): void {
    for (const call of this.pending.values()) {
      call.reject(err);
    }
    this.pending.clear();
  }
}
