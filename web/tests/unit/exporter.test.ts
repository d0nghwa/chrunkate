import { describe, expect, it } from 'vitest';
import { SelectionStore } from '../../src/edit/selectionStore';
import { classifyExportFile, sanitizeFolderBaseName } from '../../src/world/exporter';
import { FileListWorldSource } from '../../src/world/fileListSource';

function makeFile(relativePath: string, bytes: Uint8Array): File {
  const name = relativePath.split('/').pop() ?? relativePath;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const file = new File([copy], name);
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath, configurable: true });
  return file;
}

describe('exporter path classification & helpers', () => {
  it('syncs region, entities, and poi .mca/.mcc files and omits session.lock', () => {
    const selection = new SelectionStore();
    selection.applyChunks('minecraft:overworld', [{ cx: -64, cz: -64 }, { cx: -1, cz: -1 }], 'add');

    expect(classifyExportFile('session.lock', selection)).toEqual({ kind: 'omit' });
    expect(classifyExportFile('level.dat', selection)).toEqual({ kind: 'copy' });
    expect(classifyExportFile('data/minecraft/world_gen_settings.dat', selection)).toEqual({
      kind: 'copy',
    });

    const regionAction = classifyExportFile(
      'dimensions/minecraft/overworld/region/r.-2.-2.mca',
      selection,
    );
    expect(regionAction.kind).toBe('compact');
    if (regionAction.kind === 'compact') {
      expect(regionAction.countsTowardChunkTotal).toBe(true);
    }

    const entitiesAction = classifyExportFile(
      'dimensions/minecraft/overworld/entities/r.-2.-2.mca',
      selection,
    );
    expect(entitiesAction.kind).toBe('compact');
    if (entitiesAction.kind === 'compact') {
      expect(entitiesAction.countsTowardChunkTotal).toBe(false);
    }

    const poiAction = classifyExportFile(
      'dimensions/minecraft/overworld/poi/r.-1.-1.mca',
      selection,
    );
    expect(poiAction.kind).toBe('compact');
    if (poiAction.kind === 'compact') {
      expect(poiAction.countsTowardChunkTotal).toBe(false);
    }

    expect(
      classifyExportFile('dimensions/minecraft/overworld/region/r.0.0.mca', selection),
    ).toEqual({ kind: 'copy' });
    expect(
      classifyExportFile('dimensions/minecraft/the_nether/region/r.-2.-2.mca', selection),
    ).toEqual({ kind: 'copy' });

    expect(
      classifyExportFile('dimensions/minecraft/overworld/region/c.-64.-64.mcc', selection),
    ).toEqual({ kind: 'omit' });
    expect(
      classifyExportFile('dimensions/minecraft/overworld/entities/c.-1.-1.mcc', selection),
    ).toEqual({ kind: 'omit' });
    expect(
      classifyExportFile('dimensions/minecraft/overworld/region/c.0.0.mcc', selection),
    ).toEqual({ kind: 'copy' });
  });

  it('sanitizes folder base names for archive paths', () => {
    expect(sanitizeFolderBaseName('Build')).toBe('Build');
    expect(sanitizeFolderBaseName(' My:World/Test? ')).toBe('My_World_Test_');
    expect(sanitizeFolderBaseName('   ...  ')).toBe('world');
  });

  it('retains all uploaded Blob files lazily in FileListWorldSource.listExportFiles', () => {
    const source = new FileListWorldSource([
      makeFile('Build/level.dat', new Uint8Array([1, 2])),
      makeFile('Build/session.lock', new Uint8Array([3])),
      makeFile('Build/dimensions/minecraft/overworld/region/r.0.0.mca', new Uint8Array([4])),
      makeFile('Build/dimensions/minecraft/overworld/entities/r.0.0.mca', new Uint8Array([5])),
      makeFile('Build/data/minecraft/weather.dat', new Uint8Array([6])),
    ]);

    expect(source.listExportFiles().map((entry) => entry.relativePath)).toEqual([
      'level.dat',
      'session.lock',
      'dimensions/minecraft/overworld/region/r.0.0.mca',
      'dimensions/minecraft/overworld/entities/r.0.0.mca',
      'data/minecraft/weather.dat',
    ]);
  });
});
