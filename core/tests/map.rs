mod common;

use chrunkate_core::CoreError;
use chrunkate_core::map::{REGION_CHUNKS_SIDE, RGBA_BYTES, TILE_BYTES, TILE_WIDTH, render_region};
use chrunkate_core::parse::{
    CHUNK_WIDTH, COMPRESSION_NONE, CompactOutcome, MASK_BYTES, REGION_CHUNKS, compact_region,
    scan_region_meta,
};

const DV_26_4_1: i32 = 5141;
const SECTION_LONGS_4BIT: usize = 256;
const ENTRIES_PER_LONG_4BIT: usize = 16;
const BITS_4: usize = 4;
const OPAQUE_ALPHA: u8 = 255;

#[test]
fn renders_real_regions_with_consistent_metadata_and_alpha() {
    for (fixture, expected_chunks) in [("region_r.-2.-2.mca", 344usize), ("region_r.-1.1.mca", 135)]
    {
        let mca = common::load_fixture(fixture);
        let tile = render_region(&mca).expect("render succeeds");
        let meta = scan_region_meta(&mca).expect("meta scan succeeds");

        assert_eq!(tile.pixels.len(), TILE_BYTES);
        assert_eq!(tile.chunks, meta);
        assert_eq!(
            tile.chunks.iter().filter(|c| c.exists()).count(),
            expected_chunks
        );

        let mut opaque_full_chunks = 0usize;
        for (slot, chunk_meta) in tile.chunks.iter().enumerate() {
            if !chunk_meta.exists() {
                assert_chunk_transparent(&tile.pixels, slot);
            } else if chunk_meta.is_full_status() {
                assert_chunk_opaque(&tile.pixels, slot);
                opaque_full_chunks += 1;
            }
        }
        if fixture == "region_r.-2.-2.mca" {
            assert_eq!(opaque_full_chunks, 16);
            assert_eq!(render_region(&mca).unwrap(), tile);
        }
    }
}

#[test]
fn compacted_region_renders_identically_for_kept_chunks() {
    let original = common::load_fixture("region_r.-2.-2.mca");
    let orig_tile = render_region(&original).unwrap();

    let mut mask = [0u8; MASK_BYTES];
    for (slot, chunk) in orig_tile.chunks.iter().enumerate() {
        if chunk.exists() && (slot / REGION_CHUNKS_SIDE).is_multiple_of(2) {
            common::set_mask_bit(&mut mask, slot);
        }
    }

    let CompactOutcome::Write {
        bytes: compacted, ..
    } = compact_region(&original, &mask).unwrap()
    else {
        panic!("expected compacted Write outcome");
    };
    let comp_tile = render_region(&compacted).unwrap();

    for slot in 0..REGION_CHUNKS {
        let deleted = (mask[slot / 8] & (1 << (slot % 8))) != 0;
        if deleted || !orig_tile.chunks[slot].exists() {
            assert!(!comp_tile.chunks[slot].exists());
            assert_chunk_transparent(&comp_tile.pixels, slot);
            continue;
        }
        assert_eq!(comp_tile.chunks[slot], orig_tile.chunks[slot]);
        let origin_x = (slot % REGION_CHUNKS_SIDE) * CHUNK_WIDTH;
        let origin_z = (slot / REGION_CHUNKS_SIDE) * CHUNK_WIDTH;
        for local_z in 1..CHUNK_WIDTH {
            for local_x in 0..CHUNK_WIDTH {
                let px = pixel_at(&comp_tile.pixels, origin_x + local_x, origin_z + local_z);
                let orig_px = pixel_at(&orig_tile.pixels, origin_x + local_x, origin_z + local_z);
                assert_eq!(px, orig_px);
            }
        }
    }
}

#[test]
fn applies_invisible_skip_height_shading_and_water_depth() {
    let palette = [
        "minecraft:air",
        "minecraft:grass_block",
        "minecraft:short_grass",
        "minecraft:water",
        "minecraft:sand",
    ];
    let mut longs = [0u64; SECTION_LONGS_4BIT];
    // z = 0: grass at y = 2 topped by invisible short_grass at y = 3
    set_block_4bit(&mut longs, 0, 2, 0, 1);
    set_block_4bit(&mut longs, 0, 3, 0, 2);
    // z = 1: uphill grass at y = 3
    set_block_4bit(&mut longs, 0, 3, 1, 1);
    // z = 2: downhill grass at y = 1
    set_block_4bit(&mut longs, 0, 1, 2, 1);
    // z = 4: shallow water (depth 1) over sand
    set_block_4bit(&mut longs, 0, 1, 4, 4);
    set_block_4bit(&mut longs, 0, 2, 4, 3);
    // z = 6: deep water (depth 8) over sand
    set_block_4bit(&mut longs, 0, 0, 6, 4);
    for y in 1..=8 {
        set_block_4bit(&mut longs, 0, y, 6, 3);
    }

    let nbt = common::build_chunk_nbt_with_section(
        DV_26_4_1,
        0,
        0,
        "status",
        "minecraft:full",
        0,
        &palette,
        Some(&longs),
    );
    let mca = common::build_mca(&[(0, 1000, COMPRESSION_NONE, &nbt)]);
    let tile = render_region(&mca).expect("synthetic render succeeds");

    let neutral = pixel_at(&tile.pixels, 0, 0);
    let uphill = pixel_at(&tile.pixels, 0, 1);
    let downhill = pixel_at(&tile.pixels, 0, 2);
    assert_eq!(neutral, [109, 153, 48, OPAQUE_ALPHA]);
    assert_eq!(uphill, [127, 178, 56, OPAQUE_ALPHA]);
    assert_eq!(downhill, [89, 125, 39, OPAQUE_ALPHA]);

    let shallow_water = pixel_at(&tile.pixels, 0, 4);
    let deep_water = pixel_at(&tile.pixels, 0, 6);
    assert_eq!(shallow_water, [78, 122, 232, OPAQUE_ALPHA]);
    assert_eq!(deep_water, [36, 58, 168, OPAQUE_ALPHA]);
}

#[test]
fn shades_bright_snow_calcite_sand_and_ice_without_overflow() {
    let palette = [
        "minecraft:air",
        "minecraft:snow_block",
        "minecraft:calcite",
        "minecraft:sand",
        "minecraft:ice",
    ];
    let mut longs = [0u64; SECTION_LONGS_4BIT];
    for (x, block_idx) in [(0, 1u64), (1, 2), (2, 3), (3, 4)] {
        set_block_4bit(&mut longs, x, 2, 0, block_idx);
        set_block_4bit(&mut longs, x, 3, 1, block_idx);
        set_block_4bit(&mut longs, x, 1, 2, block_idx);
    }

    let nbt = common::build_chunk_nbt_with_section(
        DV_26_4_1,
        0,
        0,
        "status",
        "minecraft:full",
        0,
        &palette,
        Some(&longs),
    );
    let mca = common::build_mca(&[(0, 1000, COMPRESSION_NONE, &nbt)]);
    let tile = render_region(&mca).expect("bright block render succeeds");

    assert_eq!(pixel_at(&tile.pixels, 0, 0), [220, 220, 220, OPAQUE_ALPHA]);
    assert_eq!(pixel_at(&tile.pixels, 0, 1), [255, 255, 255, OPAQUE_ALPHA]);
    assert_eq!(pixel_at(&tile.pixels, 0, 2), [180, 180, 180, OPAQUE_ALPHA]);

    assert_eq!(pixel_at(&tile.pixels, 1, 0), [200, 200, 196, OPAQUE_ALPHA]);
    assert_eq!(pixel_at(&tile.pixels, 1, 1), [232, 232, 228, OPAQUE_ALPHA]);
    assert_eq!(pixel_at(&tile.pixels, 1, 2), [163, 163, 160, OPAQUE_ALPHA]);

    assert_eq!(pixel_at(&tile.pixels, 2, 1), [247, 233, 163, OPAQUE_ALPHA]);
    assert_eq!(pixel_at(&tile.pixels, 3, 1), [160, 160, 255, OPAQUE_ALPHA]);
}

#[test]
fn skips_modern_ground_clutter_without_gray_speckles_or_height_bumps() {
    let palette = [
        "minecraft:air",
        "minecraft:grass_block",
        "minecraft:leaf_litter",
        "minecraft:cobweb",
        "minecraft:bush",
        "minecraft:rail",
        "minecraft:wildflowers",
        "minecraft:short_dry_grass",
    ];
    let mut longs = [0u64; SECTION_LONGS_4BIT];
    for (z, clutter_idx) in (0usize..6).zip(2u64..8) {
        set_block_4bit(&mut longs, 0, 4, z, 1);
        set_block_4bit(&mut longs, 0, 5, z, clutter_idx);
    }

    let nbt = common::build_chunk_nbt_with_section(
        DV_26_4_1,
        0,
        0,
        "status",
        "minecraft:full",
        0,
        &palette,
        Some(&longs),
    );
    let mca = common::build_mca(&[(0, 1000, COMPRESSION_NONE, &nbt)]);
    let tile = render_region(&mca).expect("clutter render succeeds");

    for z in 0..6 {
        assert_eq!(
            pixel_at(&tile.pixels, 0, z),
            [109, 153, 48, OPAQUE_ALPHA],
            "clutter at z={z} should render flat underlying grass"
        );
    }
}

#[test]
fn water_skips_slope_shading_and_finalizes_across_uniform_air_section() {
    let top_palette = ["minecraft:air", "minecraft:grass_block", "minecraft:water"];
    let mut top_longs = [0u64; SECTION_LONGS_4BIT];
    set_block_4bit(&mut top_longs, 0, 5, 0, 1);
    set_block_4bit(&mut top_longs, 0, 4, 1, 2);
    set_block_4bit(&mut top_longs, 0, 5, 2, 1);
    set_block_4bit(&mut top_longs, 1, 0, 0, 2);

    let air_palette = ["minecraft:air"];
    let water_palette = ["minecraft:water"];

    let nbt = common::build_chunk_nbt_with_sections(
        DV_26_4_1,
        0,
        0,
        "status",
        "minecraft:full",
        &[
            (2, &top_palette, Some(&top_longs)),
            (1, &air_palette, None),
            (0, &water_palette, None),
        ],
    );
    let mca = common::build_mca(&[(0, 1000, COMPRESSION_NONE, &nbt)]);
    let tile = render_region(&mca).expect("multi-section water render succeeds");

    assert_eq!(pixel_at(&tile.pixels, 0, 1), [78, 122, 232, OPAQUE_ALPHA]);
    assert_eq!(pixel_at(&tile.pixels, 0, 2), [127, 178, 56, OPAQUE_ALPHA]);
    assert_eq!(pixel_at(&tile.pixels, 1, 0), [78, 122, 232, OPAQUE_ALPHA]);
}

#[test]
fn renders_empty_zero_byte_mca_as_transparent_tile() {
    let tile = render_region(&[]).expect("0-byte mca renders as empty tile");
    assert_eq!(tile.pixels.len(), TILE_BYTES);
    assert!(tile.pixels.iter().all(|&byte| byte == 0));
    assert!(tile.chunks.iter().all(|chunk| !chunk.exists()));
}

#[test]
fn rejects_chunk_with_mismatched_slot_coordinates() {
    let nbt = common::build_minimal_chunk_nbt(DV_26_4_1, "status", "minecraft:full");
    let mca = common::build_mca(&[(5, 1000, COMPRESSION_NONE, &nbt)]);
    let err = render_region(&mca).unwrap_err();
    assert!(matches!(
        err,
        CoreError::ChunkSlotMismatch {
            slot: 5,
            x_pos: 0,
            z_pos: 0,
        }
    ));
}

fn set_block_4bit(longs: &mut [u64; SECTION_LONGS_4BIT], x: usize, y: usize, z: usize, idx: u64) {
    let block_idx = y * CHUNK_WIDTH * CHUNK_WIDTH + z * CHUNK_WIDTH + x;
    let long_idx = block_idx / ENTRIES_PER_LONG_4BIT;
    let bit_offset = (block_idx % ENTRIES_PER_LONG_4BIT) * BITS_4;
    longs[long_idx] |= (idx & 0xF) << bit_offset;
}

fn pixel_at(pixels: &[u8], x: usize, z: usize) -> [u8; RGBA_BYTES] {
    let off = (z * TILE_WIDTH + x) * RGBA_BYTES;
    pixels[off..off + RGBA_BYTES].try_into().unwrap()
}

fn assert_chunk_transparent(pixels: &[u8], slot: usize) {
    let origin_x = (slot % REGION_CHUNKS_SIDE) * CHUNK_WIDTH;
    let origin_z = (slot / REGION_CHUNKS_SIDE) * CHUNK_WIDTH;
    for local_z in 0..CHUNK_WIDTH {
        for local_x in 0..CHUNK_WIDTH {
            assert_eq!(
                pixel_at(pixels, origin_x + local_x, origin_z + local_z),
                [0; 4]
            );
        }
    }
}

fn assert_chunk_opaque(pixels: &[u8], slot: usize) {
    let origin_x = (slot % REGION_CHUNKS_SIDE) * CHUNK_WIDTH;
    let origin_z = (slot / REGION_CHUNKS_SIDE) * CHUNK_WIDTH;
    for local_z in 0..CHUNK_WIDTH {
        for local_x in 0..CHUNK_WIDTH {
            let px = pixel_at(pixels, origin_x + local_x, origin_z + local_z);
            assert_eq!(px[3], OPAQUE_ALPHA);
        }
    }
}
