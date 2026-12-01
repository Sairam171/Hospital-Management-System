import { SinglyLinkedListQueue } from "@/lib/queue/appointment-queue";

interface QueuedBillingTask<T> {
  execute: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

/**
 * Custom singly linked-list FIFO queue named BillingRequestQueue
 * providing O(1) enqueue(), dequeue(), and peek() to serialize
 * bill generation and payment recording operations.
 */
export class BillingRequestQueue {
  private readonly queue = new SinglyLinkedListQueue<QueuedBillingTask<unknown>>();
  private processing = false;

  enqueue(task: QueuedBillingTask<unknown>): number {
    return this.queue.enqueue(task);
  }

  dequeue(): QueuedBillingTask<unknown> | null {
    return this.queue.dequeue();
  }

  peek(): QueuedBillingTask<unknown> | null {
    return this.queue.peek();
  }

  isEmpty(): boolean {
    return this.queue.isEmpty();
  }

  getSize(): number {
    return this.queue.getSize();
  }

  enqueueAndRun<T>(execute: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.enqueue({
        execute: execute as () => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      while (!this.isEmpty()) {
        const nextTask = this.dequeue();
        if (!nextTask) break;
        try {
          const result = await nextTask.execute();
          nextTask.resolve(result);
        } catch (err) {
          nextTask.reject(err);
        }
      }
    } finally {
      this.processing = false;
      if (!this.isEmpty()) {
        void this.drain();
      }
    }
  }
}

const globalForBillingQueue = globalThis as unknown as {
  billingRequestQueue: BillingRequestQueue | undefined;
};

export const billingRequestQueue =
  globalForBillingQueue.billingRequestQueue ?? new BillingRequestQueue();

if (process.env.NODE_ENV !== "production") {
  globalForBillingQueue.billingRequestQueue = billingRequestQueue;
}
