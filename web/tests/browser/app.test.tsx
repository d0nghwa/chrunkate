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
    container.style.width = '800px';
    container.style.height = '600px';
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

  it('triggers webkitdirectory input, loads world, switches dimensions, updates hover strip, and handles errors', async () => {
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

    const openEmptyBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent === 'Open World Folder',
    )!;
    openEmptyBtn.click();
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

    expect(container.querySelector('[data-testid="world-meta"]')?.textContent).toContain('Build');
    expect(container.querySelector('[data-testid="world-meta"]')?.textContent).toContain('26.4.1');

    const tabs = Array.from(container.querySelectorAll('nav[aria-label="Dimensions"] button'));
    expect(tabs.map((t) => t.textContent)).toEqual(['Overworld2', 'The Nether1']);
    expect(tabs[0]?.getAttribute('aria-pressed')).toBe('true');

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
    const stripText = container.querySelector('[data-testid="hover-strip"]')?.textContent ?? '';
    expect(stripText).toContain('Full');
    expect(stripText).toContain('DV');

    const findBtn = (label: string): HTMLButtonElement =>
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === label)!;

    findBtn('Filter').click();
    await waitFor(() => container.querySelector('section[aria-label="Chunk filter"]') !== null);

    const filterSection = container.querySelector('section[aria-label="Chunk filter"]')!;
    const checkboxes = Array.from(filterSection.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    checkboxes[0]!.click();
    checkboxes[1]!.click();
    await waitFor(() => checkboxes[1]!.checked);

    const dvInput = filterSection.querySelector<HTMLInputElement>('input[aria-label="DataVersion value"]')!;
    dvInput.focus();
    dvInput.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
    expect(tabs[0]?.getAttribute('aria-pressed')).toBe('true');

    findBtn('Apply').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '7 selected',
    );

    findBtn('Invert').click();
    await waitFor(
      () =>
        container.querySelector('[data-testid="selection-count"]')?.textContent === '337 selected',
    );

    findBtn('Undo').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '7 selected',
    );

    findBtn('Redo').click();
    await waitFor(
      () =>
        container.querySelector('[data-testid="selection-count"]')?.textContent === '337 selected',
    );

    findBtn('Clear').click();
    await waitFor(
      () => container.querySelector('[data-testid="selection-count"]')?.textContent === '0 selected',
    );

    expect(container.querySelector('[aria-label="Nether slice"]')).toBeNull();

    (tabs[1] as HTMLButtonElement).click();
    await waitFor(() => tabs[1]?.getAttribute('aria-pressed') === 'true');

    const netherSliceGroup = container.querySelector('[aria-label="Nether slice"]');
    expect(netherSliceGroup).not.toBeNull();
    const sliceButtons = Array.from(netherSliceGroup!.querySelectorAll('button'));
    expect(sliceButtons.map((b) => b.textContent)).toEqual(['Auto', 'Roof', 'Y ≤ 64']);
    expect(sliceButtons[0]?.getAttribute('aria-pressed')).toBe('true');

    sliceButtons[2]!.click();
    await waitFor(() => sliceButtons[2]?.getAttribute('aria-pressed') === 'true');
    await activeController.waitUntilIdle();

    sliceButtons[1]!.click();
    await waitFor(() => sliceButtons[1]?.getAttribute('aria-pressed') === 'true');
    await activeController.waitUntilIdle();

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
