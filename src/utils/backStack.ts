type BackHandler = () => void;

interface StackEntry {
  id: number;
  onBack: BackHandler;
}

const stack: StackEntry[] = [];
let seq = 0;
let initialized = false;
let currentHistoryDepth = 0;
let suppressNextPop = false;
let syncTimer: number | null = null;

function readStateDepth(state: unknown): number {
  if (state && typeof state === 'object' && '__arecordDepth' in state) {
    const d = Number((state as { __arecordDepth?: unknown }).__arecordDepth);
    return Number.isFinite(d) && d > 0 ? d : 0;
  }
  return 0;
}

function scheduleHistorySync() {
  if (typeof window === 'undefined' || syncTimer !== null) return;
  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    const targetDepth = stack.length;
    if (targetDepth > currentHistoryDepth) {
      while (currentHistoryDepth < targetDepth) {
        currentHistoryDepth += 1;
        try {
          window.history.pushState({ __arecordDepth: currentHistoryDepth }, '');
        } catch {
          break;
        }
      }
    } else if (targetDepth < currentHistoryDepth) {
      const delta = targetDepth - currentHistoryDepth;
      currentHistoryDepth = targetDepth;
      try {
        suppressNextPop = true;
        window.history.go(delta);
      } catch {
        suppressNextPop = false;
      }
    }
  }, 0);
}

function ensureListener() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  currentHistoryDepth = readStateDepth(window.history.state);
  window.addEventListener('popstate', (ev) => {
    currentHistoryDepth = readStateDepth(ev.state);
    if (suppressNextPop) {
      suppressNextPop = false;
      return;
    }
    const top = stack.pop();
    if (top) {
      top.onBack();
    }
    scheduleHistorySync();
  });
}

/**
 * 移动端 / 安卓系统侧滑返回与硬件返回键栈管理：
 * 自动对齐浏览器 history 深度，避免「关闭弹窗并立即进入详情页」时的异步回退竞态。
 */
export function pushBackHandler(onBack: BackHandler): () => void {
  if (typeof window === 'undefined') return () => {};
  ensureListener();
  const entry: StackEntry = { id: ++seq, onBack };
  stack.push(entry);
  scheduleHistorySync();

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    const idx = stack.findIndex((item) => item.id === entry.id);
    if (idx !== -1) {
      stack.splice(idx, 1);
      scheduleHistorySync();
    }
  };
}
