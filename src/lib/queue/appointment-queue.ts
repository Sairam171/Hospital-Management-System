/**
 * Singly linked-list node for O(1) FIFO queue operations.
 */
class QueueNode<T> {
  public value: T;
  public next: QueueNode<T> | null = null;

  constructor(value: T) {
    this.value = value;
  }
}

/**
 * Custom singly linked-list FIFO queue with O(1) enqueue, dequeue, and peek.
 */
export class SinglyLinkedListQueue<T> {
  private head: QueueNode<T> | null = null;
  private tail: QueueNode<T> | null = null;
  private length = 0;

  /**
   * O(1) insertion at the tail of the linked list.
   */
  enqueue(value: T): number {
    const node = new QueueNode(value);
    if (!this.tail) {
      this.head = node;
      this.tail = node;
    } else {
      this.tail.next = node;
      this.tail = node;
    }
    this.length += 1;
    return this.length;
  }

  /**
   * O(1) removal from the head of the linked list.
   */
  dequeue(): T | null {
    if (!this.head) {
      return null;
    }
    const value = this.head.value;
    this.head = this.head.next;
    if (!this.head) {
      this.tail = null;
    }
    this.length -= 1;
    return value;
  }

  /**
   * O(1) inspection of the head element without removal.
   */
  peek(): T | null {
    return this.head ? this.head.value : null;
  }

  /**
   * O(1) empty check.
   */
  isEmpty(): boolean {
    return this.length === 0;
  }

  /**
   * O(1) size lookup.
   */
  getSize(): number {
    return this.length;
  }
}

interface QueuedTask<T> {
  execute: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

/**
 * Layer 1 Concurrency Protection:
 * In-memory singly linked-list FIFO queue named AppointmentRequestQueue
 * providing O(1) enqueue(), dequeue(), and peek() to serialize booking operations
 * within a single application worker process.
 */
export class AppointmentRequestQueue {
  private readonly queue = new SinglyLinkedListQueue<QueuedTask<unknown>>();
  private processing = false;

  enqueue(task: QueuedTask<unknown>): number {
    return this.queue.enqueue(task);
  }

  dequeue(): QueuedTask<unknown> | null {
    return this.queue.dequeue();
  }

  peek(): QueuedTask<unknown> | null {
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

const globalForQueue = globalThis as unknown as {
  appointmentRequestQueue: AppointmentRequestQueue | undefined;
};

export const appointmentRequestQueue =
  globalForQueue.appointmentRequestQueue ?? new AppointmentRequestQueue();

if (process.env.NODE_ENV !== "production") {
  globalForQueue.appointmentRequestQueue = appointmentRequestQueue;
}
