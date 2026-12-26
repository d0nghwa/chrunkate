import { describe, expect, it } from 'vitest';
import { FileListWorldSource, type RelativeFileLike } from '../../src/world/fileListSource';

class FakeRelativeFile implements RelativeFileLike {
  readonly webkitRelativePath: string;
  private readonly bytes: Uint8Array;
  reads = 0;

  constructor(webkitRelativePath: string, bytes: Uint8Array) {
    this.webkitRelativePath = webkitRelativePath;
    this.bytes = bytes;
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    this.reads += 1;
    const copy = new Uint8Array(this.bytes.byteLength);
    copy.set(this.bytes);
    return copy.buffer;
  }
}

describe('FileListWorldSource', () => {
  it('lazily indexes dimensions and regions in canonical order without reading .mca files', async () => {
    const levelFile = new FakeRelativeFile('MyWorld/level.dat', new Uint8Array([10, 20, 30]));
    const overworldNeg = new FakeRelativeFile(
      'MyWorld/dimensions/minecraft/overworld/region/r.-2.-3.mca',
      new Uint8Array([1, 2]),
    );
    const overworldPos = new FakeRelativeFile(
      'MyWorld\\dimensions\\minecraft\\overworld\\region\\r.4.1.mca',
      new Uint8Array([3, 4]),
    );
    const ignoredMcc = new FakeRelativeFile(
      'MyWorld/dimensions/minecraft/overworld/region/c.0.0.mcc',
      new Uint8Array([9]),
    );
    const netherFile = new FakeRelativeFile(
      'MyWorld/dimensions/minecraft/the_nether/region/r.0.0.mca',
      new Uint8Array([5, 6]),
    );
    const customFile = new FakeRelativeFile(
      'MyWorld/dimensions/custom/sky/region/r.-1.0.mca',
      new Uint8Array([7, 8]),
    );
    const nonRegionFile = new FakeRelativeFile(
      'MyWorld/dimensions/minecraft/the_end/entities/r.0.0.mca',
      new Uint8Array([11]),
    );

    const source = new FileListWorldSource([
      levelFile,
      customFile,
      netherFile,
      nonRegionFile,
      overworldNeg,
      overworldPos,
      ignoredMcc,
    ]);

    const dimensions = await source.listDimensions();
    expect(dimensions.map((d) => d.id)).toEqual([
      'minecraft:overworld',
      'minecraft:the_nether',
      'custom:sky',
    ]);

    expect(overworldNeg.reads).toBe(0);
    expect(overworldPos.reads).toBe(0);
    expect(netherFile.reads).toBe(0);

    const overworld = dimensions[0]!;
    expect(overworld.regions.size).toBe(2);
    expect(overworld.bounds).toEqual({ minRx: -2, maxRx: 4, minRz: -3, maxRz: 1 });

    const levelBytes = new Uint8Array(await source.readLevelDat());
    expect(Array.from(levelBytes)).toEqual([10, 20, 30]);

    const regionBytes = new Uint8Array(await source.readRegion('minecraft:overworld', -2, -3));
    expect(Array.from(regionBytes)).toEqual([1, 2]);
    expect(overworldNeg.reads).toBe(1);
  });

  it('fails fast with actionable errors for missing level.dat, pre-26.x worlds, or unknown regions', async () => {
    const noLevelSource = new FileListWorldSource([
      new FakeRelativeFile('saves/MyWorld/level.dat', new Uint8Array([1])),
    ]);
    await expect(noLevelSource.readLevelDat()).rejects.toThrow(/Missing level\.dat/);

    const legacySource = new FileListWorldSource([
      new FakeRelativeFile('Legacy121/level.dat', new Uint8Array([1])),
      new FakeRelativeFile('Legacy121/region/r.0.0.mca', new Uint8Array([2])),
    ]);
    await expect(legacySource.listDimensions()).rejects.toThrow(/Missing dimensions\//);
    await expect(legacySource.readRegion('minecraft:overworld', 0, 0)).rejects.toThrow(
      /Region not found/,
    );
  });
});
