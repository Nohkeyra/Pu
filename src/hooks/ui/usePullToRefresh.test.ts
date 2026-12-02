import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockTriggerSelectionTick = vi.hoisted(() => vi.fn(async () => {}));

vi.mock('@/lib/haptics', () => ({
  triggerSelectionTick: mockTriggerSelectionTick,
}));

import {
  canStartPullFromTarget,
  triggerRegisteredPullToRefresh,
} from './usePullToRefresh';

describe('usePullToRefresh guards & helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks pull-to-refresh inside inputs, dialogs, maps, and ignored containers', () => {
    const mockElement = (tagName: string, attrs: Record<string, string> = {}, parent: any = null, extra: any = {}) => ({
      tagName,
      scrollTop: extra.scrollTop ?? 0,
      parentElement: parent,
      getAttribute: (key: string) => attrs[key] ?? null,
      hasAttribute: (key: string) => key in attrs,
      classList: {
        contains: (cls: string) => Boolean(extra.classes?.includes(cls)),
      },
    });

    const body = mockElement('BODY');
    const div = mockElement('DIV', {}, body);
    const input = mockElement('INPUT', {}, div);
    const textarea = mockElement('TEXTAREA', {}, div);
    const select = mockElement('SELECT', {}, div);
    const editable = mockElement('DIV', { contenteditable: 'true' }, div);
    const dialog = mockElement('DIV', { role: 'dialog' }, div);
    const ignored = mockElement('DIV', { 'data-pull-refresh-ignore': '' }, div);
    const mapChild = mockElement('CANVAS', {}, mockElement('DIV', {}, div, { classes: ['leaflet-container'] }));
    const scrolledDiv = mockElement('DIV', {}, div, { scrollTop: 48 });
    const scrolledChild = mockElement('SPAN', {}, scrolledDiv);

    (globalThis as any).document = {
      body,
      documentElement: mockElement('HTML'),
      querySelector: vi.fn(() => null),
    };

    expect(canStartPullFromTarget(div as unknown as EventTarget)).toBe(true);
    expect(canStartPullFromTarget(input as unknown as EventTarget)).toBe(false);
    expect(canStartPullFromTarget(textarea as unknown as EventTarget)).toBe(false);
    expect(canStartPullFromTarget(select as unknown as EventTarget)).toBe(false);
    expect(canStartPullFromTarget(editable as unknown as EventTarget)).toBe(false);
    expect(canStartPullFromTarget(dialog as unknown as EventTarget)).toBe(false);
    expect(canStartPullFromTarget(ignored as unknown as EventTarget)).toBe(false);
    expect(canStartPullFromTarget(mapChild as unknown as EventTarget)).toBe(false);
    expect(canStartPullFromTarget(scrolledChild as unknown as EventTarget)).toBe(false);
  });

  it('blocks pull-to-refresh whenever a modal dialog overlay is open', () => {
    const body = { tagName: 'BODY', scrollTop: 0, parentElement: null };
    (globalThis as any).document = {
      body,
      documentElement: { tagName: 'HTML', scrollTop: 0, parentElement: null },
      querySelector: vi.fn(() => ({ id: 'open-modal' })),
    };

    expect(canStartPullFromTarget(body as unknown as EventTarget)).toBe(false);
  });

  it('triggerRegisteredPullToRefresh returns cleanly when no handler is registered', async () => {
    await expect(triggerRegisteredPullToRefresh()).resolves.toBeUndefined();
  });
});
