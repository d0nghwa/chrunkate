import { type Root, createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { worldToScreen } from '../../src/map/camera';
import type { MapController } from '../../src/map/controller';
import { CHUNK_WIDTH, REGION_BLOCKS, REGION_CHUNKS, REGION_CHUNKS_SIDE } from '../../src/world/types';
import {
  FIXTURE_LEVEL_URL,
  FIXTURE_REGION_NEG1_POS1_URL,
  FIXTURE_REGION_NEG2_NEG2_URL,
  fetchFixtureBytes,
} from './fixtures';

describe('App UI + webkitdirectory selector integration', () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  function mountApp(
    props: Parameters<typeof App>[0] = {},
  ): { container: HTMLDivElement; root: Root } {
    const container = document.createElement('div');
    container.style.width = '1280px';
    container.style.height = '800px';
    document.body.style.margin = '0';
    document.body.appendChild(container);
    const root = createRoot(container);
    root.render(<App {...props} />);
    cleanups.push(() => {
      root.unmount();
      container.remove();
    });
    return { container, root };
  }

  function makeRelativeFile(relativePath: string, bytes: ArrayBuffer): File {
    const name = relativePath.split('/').pop() ?? relativePath;
    const file = new File([bytes], name);
    Object.defineProperty(file, 'webkitRelativePath', {
      value: relativePath,
      configurable: true,
    });
    return file;
  }

  function dispatchSelectedFiles(input: HTMLInputElement, files: readonly File[]): void {
    const transfer = new DataTransfer();
    for (const file of files) {
      transfer.items.add(file);
    }
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function findButtonByLabel(root: ParentNode, label: string): HTMLButtonElement {
    const buttons = Array.from(root.querySelectorAll('button'));
    const match = buttons.find(
      (btn) => btn.getAttribute('aria-label') === label || btn.textContent?.trim() === label,
    );
    if (!match) {
      throw new Error(`Button not found: ${label}`);
    }
    return match;
  }

  it('triggers webkitdirectory input, loads world, tests HUD modes/filter/nether/zoom, and handles errors', async () => {
    const [levelBuf, rNeg2Buf, rNeg1Buf] = await Promise.all([
      fetchFixtureBytes(FIXTURE_LEVEL_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG2_NEG2_URL),
      fetchFixtureBytes(FIXTURE_REGION_NEG1_POS1_URL),
    ]);

    let controller: MapController | null = null;
    const { container } = mountApp({
      onControllerReady: (next) => {
        controller = next;
      },
    });

    await waitFor(() => container.querySelector('input[type="file"]') !== null);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.webkitdirectory).toBe(true);

    let inputClicked = 0;
    input.addEventListener('click', (event) => {
      event.preventDefault();
      inputClicked += 1;
    });

    const header = container.querySelector('header')!;
    expect(header.textContent).not.toContain('Open World');
    const githubLink = header.querySelector<HTMLAnchorElement>(
      'a[href="https://github.com/d0nghwa/chrunkate"]',
    );
    expect(githubLink).not.toBeNull();
    expect(githubLink?.getAttribute('target')).toBe('_blank');
    expect(githubLink?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(githubLink?.className).toContain('bg-transparent');

    const faqItems = Array.from(
      container.querySelectorAll<HTMLDetailsElement>(
        'section[aria-label="Frequently asked questions"] details',
      ),
    );
    expect(faqItems.map((item) => item.open)).toEqual([false, false, false, false]);
    expect(faqItems[2]?.textContent).toContain('1.21.10');
    expect(faqItems[2]?.textContent).toContain('26.4');
    expect(faqItems[2]?.textContent).toContain('Bedrock Edition is not supported');
    expect(faqItems[2]?.textContent?.toLowerCase()).toContain('experimental');

    findButtonByLabel(container, 'Open World Folder').click();
    expect(inputClicked).toBe(1);

    dispatchSelectedFiles(input, [
      makeRelativeFile('Build/level.dat', levelBuf),
      makeRelativeFile('Build/dimensions/minecraft/overworld/region/r.-2.-2.mca', rNeg2Buf),
      makeRelativeFile('Build/dimensions/minecraft/overworld/region/r.-9.0.mca', new ArrayBuffer(0)),
      makeRelativeFile('Build/dimensions/minecraft/the_nether/region/r.-1.1.mca', rNeg1Buf),
    ]);

    await waitFor(
      () => container.querySelector('[data-testid="world-meta"]') !== null && controller !== null,
    );

    const metaText = container.querySelector('[data-testid="world-meta"]')?.textContent ?? '';
    expect(metaText).toContain('Build');
    expect(metaText).toContain('26.4.1');
    const shortcutsBtn = findButtonByLabel(header, 'Keyboard shortcuts');
    expect(shortcutsBtn.className).toContain('bg-transparent');
    expect(header.querySelector('a[href="https://github.com/d0nghwa/chrunkate"]')).not.toBeNull();

    const tabs = Array.from(container.querySelectorAll('nav[aria-label="Dimensions"] > div > button'));
    expect(tabs.map((t) => t.textContent)).toEqual(['Overworld2', 'The Nether1']);
    expect(tabs[0]?.getAttribute('aria-pressed')).toBe('true');

    expect(findButtonByLabel(container, 'Square').getAttribute('aria-pressed')).toBe('true');
    const paintGroup = container.querySelector('[aria-label="Mask paint mode"]')!;
    expect(paintGroup).not.toBeNull();
    expect(findButtonByLabel(paintGroup, 'Prune').getAttribute('aria-pressed')).toBe('true');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    await waitFor(() => findButtonByLabel(paintGroup, 'Keep').getAttribute('aria-pressed') === 'true');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    await waitFor(() => findButtonByLabel(paintGroup, 'Prune').getAttribute('aria-pressed') === 'true');

    findButtonByLabel(container, 'Brush').click();
    await waitFor(() => container.querySelector('input[aria-label="Brush radius"]') !== null);

    findButtonByLabel(container, 'Zoom in').click();
    await waitFor(() =>
      Boolean(container.querySelector('[aria-label="Map zoom"]')?.textContent?.includes('63%')),
    );
    const resetBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[aria-label="Map zoom"] button'),
    )[1]!;
    resetBtn.click();
    await waitFor(() => resetBtn.textContent === '100%');

    const activeController: MapController = controller!;
    activeController.setCamera({ centerX: -768, centerZ: -768, pxPerBlock: 1 });
    await activeController.waitUntilIdle();

    const tile = activeController.getActiveTileCache()?.get('-2,-2');
    let fullSlot = -1;
    for (let slot = 0; slot < REGION_CHUNKS; slot += 1) {
      if (tile?.meta.isFullStatus(slot)) {
        fullSlot = slot;
        break;
      }
    }
    expect(fullSlot).toBeGreaterThanOrEqual(0);

    const localCx = fullSlot % REGION_CHUNKS_SIDE;
    const localCz = Math.floor(fullSlot / REGION_CHUNKS_SIDE);
    const wx = -2 * REGION_BLOCKS + localCx * CHUNK_WIDTH + CHUNK_WIDTH / 2;
    const wz = -2 * REGION_BLOCKS + localCz * CHUNK_WIDTH + CHUNK_WIDTH / 2;
    const canvas = container.querySelector('canvas')!;
    const footer = container.querySelector('footer[data-testid="hover-strip"]')!;
    const idleFooterHeight = footer.getBoundingClientRect().height;
    const rect = canvas.getBoundingClientRect();
    const screen = worldToScreen(activeController.getCamera(), wx, wz, rect.width, rect.height);

    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: rect.left + screen.x,
        clientY: rect.top + screen.y,
      }),
    );

    await waitFor(() =>
      (container.querySelector('[data-testid="hover-strip"]')?.textContent ?? '').includes(
        'r.-2.-2.mca',
      ),
    );
    expect(footer.getBoundingClientRect().height).toBe(idleFooterHeight);
    const stripText = container.querySelector('[data-testid="hover-strip"]')?.textContent ?? '';
    expect(stripText).toContain('Complete');
    expect(stripText).toContain('DV');
    expect(stripText).toContain('X: Toggle Prune/Keep');

    canvas.dispatchEvent(new PointerEvent('pointerleave'));
    await waitFor(() => !footer.textContent?.includes('Complete'));
    expect(footer.getBoundingClientRect().height).toBe(idleFooterHeight);

    findButtonByLabel(container, 'Filter').click();
    await waitFor(() => document.querySelector('section[aria-label="Chunk filter"]') !== null);
    expect(container.querySelector('[aria-label="Mask paint mode"]')).toBeNull();
    expect(findButtonByLabel(container, 'Brush').getAttribute('aria-pressed')).toBe('false');

    const filterSection = document.querySelector('section[aria-label="Chunk filter"]')!;
    expect(filterSection.querySelector('p')).toBeNull();
    const checkboxes = Array.from(
      filterSection.querySelectorAll<HTMLButtonElement>('button[role="checkbox"]'),
    );
    expect(checkboxes.length).toBe(5);
    checkboxes[0]!.click();
    checkboxes[1]!.click();
    await waitFor(() => checkboxes[1]!.getAttribute('aria-checked') === 'true');

    const dvInput = filterSection.querySelector<HTMLInputElement>('input[aria-label="DataVersion value"]')!;
    dvInput.focus();
    dvInput.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
    expect(tabs[0]?.getAttribute('aria-pressed')).toBe('true');

    findButtonByLabel(filterSection, 'Prune').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '7 to prune',
    );

    findButtonByLabel(filterSection, 'Keep').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '0 to prune',
    );

    findButtonByLabel(filterSection, 'Prune').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '7 to prune',
    );

    findButtonByLabel(filterSection, 'Reset').click();
    await waitFor(() => checkboxes.every((cb) => cb.getAttribute('aria-checked') === 'false'));

    findButtonByLabel(filterSection, 'Close filter').click();
    await waitFor(() => document.querySelector('section[aria-label="Chunk filter"]') === null);
    expect(findButtonByLabel(container, 'Brush').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[aria-label="Mask paint mode"]')).not.toBeNull();

    findButtonByLabel(container, 'Invert').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '337 to prune',
    );

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '7 to prune',
    );

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(container.querySelector('[data-testid="selection-count"]')?.textContent).toBe('7 to prune');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }));
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '337 to prune',
    );

    findButtonByLabel(container, 'Undo').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '7 to prune',
    );

    findButtonByLabel(container, 'Redo').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '337 to prune',
    );

    findButtonByLabel(container, 'Clear').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '0 to prune',
    );

    const netherSliceGroup = container.querySelector('[aria-label="Nether slice"]');
    expect(netherSliceGroup).not.toBeNull();
    const sliceButtons = Array.from(netherSliceGroup!.querySelectorAll('button'));
    expect(sliceButtons.map((b) => b.textContent)).toEqual(['Auto', 'Roof', 'Y ≤ 64']);
    expect(sliceButtons[0]?.getAttribute('aria-pressed')).toBe('false');

    sliceButtons[2]!.click();
    await waitFor(
      () =>
        tabs[1]?.getAttribute('aria-pressed') === 'true' &&
        sliceButtons[2]?.getAttribute('aria-pressed') === 'true',
    );
    await activeController.waitUntilIdle();

    sliceButtons[1]!.click();
    await waitFor(() => sliceButtons[1]?.getAttribute('aria-pressed') === 'true');
    await activeController.waitUntilIdle();

    findButtonByLabel(container, 'Keyboard shortcuts').click();
    await waitFor(
      () => document.querySelector('[aria-label="Keyboard and pointer shortcuts"]') !== null,
    );
    const shortcutsText =
      document.querySelector('[aria-label="Keyboard and pointer shortcuts"]')?.textContent ?? '';
    expect(shortcutsText).toContain('Ctrl+Y');
    expect(shortcutsText).not.toContain('Ctrl+Shift+Z');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await waitFor(
      () => document.querySelector('[aria-label="Keyboard and pointer shortcuts"]') === null,
    );

    dispatchSelectedFiles(input, []);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('[data-testid="world-meta"]')?.textContent).toContain('Build');

    dispatchSelectedFiles(input, [
      makeRelativeFile('LegacyWorld/level.dat', new Uint8Array([1, 2, 3]).buffer),
    ]);
    await waitFor(() => container.querySelector('[role="alert"]') !== null);
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/Missing dimensions\//);
    expect(container.querySelector('[data-testid="world-meta"]')?.textContent).toContain('Build');
  });
});

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (!predicate()) {
    if (performance.now() > deadline) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}
