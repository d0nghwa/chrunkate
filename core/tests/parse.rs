mod common;

use std::io::Write;

use chrunkate_core::CoreError;
use chrunkate_core::parse::{
    COMPRESSION_GZIP, COMPRESSION_NONE, COMPRESSION_ZLIB, CompactOutcome, EXTERNAL_CHUNK_FLAG,
    MASK_BYTES, McaReader, REGION_CHUNKS, SECTOR_BYTES, SlotPayload, compact_region, parse_chunk,
    parse_level_dat, scan_region_meta,
};
use flate2::Compression;
use flate2::write::{GzEncoder, ZlibEncoder};

const DV_26_3: u32 = 5023;
const DV_26_4_1: u32 = 5141;
const DV_1_21: i32 = 3953;
const DV_1_17: i32 = 2730;
const DV_1_12: i32 = 1343;
const REGION_SIDE: i32 = 32;
const EXPECTED_SECTIONS_OVERWORLD: usize = 24;
const BEDROCK_SECTION_Y: i8 = -4;
const FIRST_DATA_SECTOR: u32 = 2;

#[test]
fn parses_real_level_dat() {
    let raw = common::load_fixture("level.dat");
    let info = parse_level_dat(&raw).expect("valid MC 26.4.1 level.dat");
    assert_eq!(info.level_name, "Build");
    assert_eq!(info.data_version, DV_26_4_1 as i32);
    assert_eq!(info.version_name, "26.4.1");
    assert_eq!(info.spawn.pos, [0, 0, 0]);
    assert_eq!(info.spawn.dimension, "minecraft:overworld");
    assert_eq!(info.version_history, vec![DV_26_3 as i32, DV_26_4_1 as i32]);
    assert_eq!(info.last_played, Some(1_797_920_808_779));
}

#[test]
fn rejects_corrupt_level_dat() {
    let err = parse_level_dat(&[0x00, 0x01, 0x02]).unwrap_err();
    assert!(matches!(err, CoreError::Decompression(_)));
}

#[test]
fn parses_all_chunks_and_palettes_in_real_region() {
    let mca = common::load_fixture("region_r.-2.-2.mca");
    let scanned = scan_region_meta(&mca).expect("metadata scan succeeds");
    let mut reader = McaReader::new(&mca).expect("valid header");

    let mut total_chunks = 0usize;
    let mut dv_5023 = 0usize;
    let mut dv_5141 = 0usize;
    let mut full_chunks = 0usize;
    let mut packed_sections = 0usize;

    for (slot, scanned_meta) in scanned.iter().enumerate() {
        let Some(header) = reader.slot_header(slot) else {
            assert!(!scanned_meta.exists());
            continue;
        };
        let nbt = reader
            .read_slot_nbt(&header)
            .expect("decompress chunk")
            .expect("inline chunk");
        let chunk = parse_chunk(nbt, &header).expect("parse chunk");

        assert_eq!(chunk.meta, *scanned_meta);
        assert!(chunk.meta.exists());
        assert_eq!(chunk.x_pos.div_euclid(REGION_SIDE), -2);
        assert_eq!(chunk.z_pos.div_euclid(REGION_SIDE), -2);
        let expected_slot = (chunk.x_pos.rem_euclid(REGION_SIDE)
            + chunk.z_pos.rem_euclid(REGION_SIDE) * REGION_SIDE)
            as usize;
        assert_eq!(expected_slot, slot);
        assert_eq!(chunk.sections.len(), EXPECTED_SECTIONS_OVERWORLD);

        total_chunks += 1;
        match chunk.meta.data_version {
            DV_26_3 => dv_5023 += 1,
            DV_26_4_1 => dv_5141 += 1,
            other => panic!("unexpected DataVersion {other}"),
        }
        if chunk.meta.is_full_status() {
            full_chunks += 1;
        }
        for section in &chunk.sections {
            if section.data_be.is_some() {
                packed_sections += 1;
            }
            let b0 = section.block_at(0, 0, 0).expect("valid block at origin");
            let b1 = section.block_at(15, 15, 15).expect("valid block at corner");
            assert!(b0.starts_with("minecraft:"));
            assert!(b1.starts_with("minecraft:"));
            if chunk.meta.is_full_status() && section.y == BEDROCK_SECTION_Y {
                assert_eq!(b0, "minecraft:bedrock");
            }
        }
    }

    assert_eq!(total_chunks, 344);
    assert_eq!(dv_5023, 7);
    assert_eq!(dv_5141, 337);
    assert_eq!(full_chunks, 16);
    assert_eq!(packed_sections, 308);
}

#[test]
fn parses_second_real_region_fixture() {
    let mca = common::load_fixture("region_r.-1.1.mca");
    let scanned = scan_region_meta(&mca).expect("metadata scan succeeds");
    let mut reader = McaReader::new(&mca).expect("valid header");
    let mut present = 0usize;
    for (slot, scanned_meta) in scanned.iter().enumerate() {
        let Some(header) = reader.slot_header(slot) else {
            assert!(!scanned_meta.exists());
            continue;
        };
        let nbt = reader.read_slot_nbt(&header).unwrap().unwrap();
        let chunk = parse_chunk(nbt, &header).unwrap();
        assert_eq!(chunk.meta, *scanned_meta);
        assert_eq!(chunk.x_pos.div_euclid(REGION_SIDE), -1);
        assert_eq!(chunk.z_pos.div_euclid(REGION_SIDE), 1);
        present += 1;
    }
    assert_eq!(present, 135);
}

#[test]
fn compacts_real_region_entities_and_poi_losslessly() {
    verify_compaction_invariants("region_r.-2.-2.mca", true);
    verify_compaction_invariants("entities_r.-2.-1.mca", false);
    verify_compaction_invariants("poi_r.1.-1.mca", false);
}

fn verify_compaction_invariants(fixture_name: &str, verify_chunk_meta: bool) {
    let original = common::load_fixture(fixture_name);
    let orig_reader = McaReader::new(&original).expect("valid original header");

    let empty_mask = [0u8; MASK_BYTES];
    assert_eq!(
        compact_region(&original, &empty_mask).unwrap(),
        CompactOutcome::Unchanged
    );

    let mut present_slots = Vec::new();
    for slot in 0..REGION_CHUNKS {
        if orig_reader.slot_header(slot).is_some() {
            present_slots.push(slot);
        }
    }
    assert!(present_slots.len() >= 2);

    let mut half_mask = [0u8; MASK_BYTES];
    for (idx, &slot) in present_slots.iter().enumerate() {
        if idx % 2 == 0 {
            common::set_mask_bit(&mut half_mask, slot);
        }
    }

    let expected_deleted = present_slots.len().div_ceil(2) as u32;
    let CompactOutcome::Write {
        bytes: compacted,
        deleted_chunks,
        reclaimed_bytes,
        deleted_external_slots,
    } = compact_region(&original, &half_mask).expect("partial compaction")
    else {
        panic!("expected Write outcome for {fixture_name}");
    };

    assert_eq!(deleted_chunks, expected_deleted);
    assert!(deleted_external_slots.is_empty());
    assert_eq!(compacted.len() % SECTOR_BYTES, 0);
    assert!(reclaimed_bytes > 0);
    assert_eq!(
        original.len() as i64 - compacted.len() as i64,
        reclaimed_bytes
    );

    let comp_reader = McaReader::new(&compacted).expect("valid compacted header");
    let mut expected_sector = FIRST_DATA_SECTOR;
    for slot in 0..REGION_CHUNKS {
        let orig_hdr = orig_reader.slot_header(slot);
        let comp_hdr = comp_reader.slot_header(slot);
        let deleted = (half_mask[slot / 8] & (1 << (slot % 8))) != 0;
        match (orig_hdr, deleted) {
            (None, _) | (Some(_), true) => assert!(comp_hdr.is_none()),
            (Some(oh), false) => {
                let ch = comp_hdr.expect("kept chunk must remain");
                assert_eq!(ch.timestamp, oh.timestamp);
                assert_eq!(ch.sector_offset, expected_sector);
                expected_sector += u32::from(ch.sector_count);
                assert_eq!(
                    comp_reader.raw_slot_payload(&ch).unwrap(),
                    orig_reader.raw_slot_payload(&oh).unwrap()
                );
            }
        }
    }
    assert_eq!(expected_sector as usize * SECTOR_BYTES, compacted.len());

    if verify_chunk_meta {
        let orig_meta = scan_region_meta(&original).unwrap();
        let comp_meta = scan_region_meta(&compacted).unwrap();
        for slot in 0..REGION_CHUNKS {
            let deleted = (half_mask[slot / 8] & (1 << (slot % 8))) != 0;
            if orig_meta[slot].exists() && !deleted {
                assert_eq!(comp_meta[slot], orig_meta[slot]);
            } else {
                assert!(!comp_meta[slot].exists());
            }
        }
    }

    let mut all_mask = [0u8; MASK_BYTES];
    for &slot in &present_slots {
        common::set_mask_bit(&mut all_mask, slot);
    }
    assert_eq!(
        compact_region(&original, &all_mask).unwrap(),
        CompactOutcome::DeleteFile {
            deleted_chunks: present_slots.len() as u32,
            deleted_external_slots: Vec::new(),
        }
    );
}

#[test]
fn supports_all_compression_types_and_external_mcc_flag() {
    let nbt = common::build_minimal_chunk_nbt(DV_26_4_1 as i32, "status", "minecraft:full");
    let gz = compress_for_mca(COMPRESSION_GZIP, &nbt);
    let zlib = compress_for_mca(COMPRESSION_ZLIB, &nbt);
    let none = compress_for_mca(COMPRESSION_NONE, &nbt);

    let mca = common::build_mca(&[
        (0, 1001, COMPRESSION_GZIP, &gz),
        (1, 1002, COMPRESSION_ZLIB, &zlib),
        (2, 1003, COMPRESSION_NONE, &none),
        (3, 1005, COMPRESSION_ZLIB | EXTERNAL_CHUNK_FLAG, &[]),
    ]);

    let mut reader = McaReader::new(&mca).unwrap();
    for slot in 0..3 {
        let hdr = reader.slot_header(slot).unwrap();
        let decoded = reader.read_slot_nbt(&hdr).unwrap().unwrap();
        let chunk = parse_chunk(decoded, &hdr).unwrap();
        assert_eq!(chunk.meta.data_version, DV_26_4_1);
        assert_eq!(chunk.meta.inhabited_ticks, 120);
        assert!(chunk.meta.is_full_status());
        assert_eq!(
            chunk.sections[0].block_at(3, 4, 5).unwrap(),
            "minecraft:stone"
        );
    }

    let ext_hdr = reader.slot_header(3).unwrap();
    assert_eq!(
        reader.raw_slot_payload(&ext_hdr).unwrap(),
        SlotPayload::External {
            base_compression: COMPRESSION_ZLIB,
        }
    );
    assert!(reader.read_slot_nbt(&ext_hdr).unwrap().is_none());

    let scanned = scan_region_meta(&mca).unwrap();
    assert!(scanned[3].exists());
    assert!(scanned[3].is_external());

    let mut mask = [0u8; MASK_BYTES];
    common::set_mask_bit(&mut mask, 3);
    let CompactOutcome::Write {
        deleted_chunks,
        deleted_external_slots,
        ..
    } = compact_region(&mca, &mask).unwrap()
    else {
        panic!("expected Write outcome");
    };
    assert_eq!(deleted_chunks, 1);
    assert_eq!(deleted_external_slots, vec![3]);
}

#[test]
fn handles_empty_zero_byte_mca_file_as_empty_region() {
    let reader = McaReader::new(&[]).expect("0-byte mca is a valid empty region");
    for slot in 0..REGION_CHUNKS {
        assert!(reader.slot_header(slot).is_none());
    }
    let meta = scan_region_meta(&[]).expect("scan succeeds on 0-byte mca");
    assert!(meta.iter().all(|chunk| !chunk.exists()));
    assert_eq!(
        compact_region(&[], &[0xFF; MASK_BYTES]).unwrap(),
        CompactOutcome::Unchanged
    );
}

#[test]
fn attempts_any_version_and_reports_data_version_on_error() {
    assert!(matches!(
        McaReader::new(&[0u8; 100]),
        Err(CoreError::TruncatedHeader { actual: 100, .. })
    ));

    let compat_old_nbt = common::build_minimal_chunk_nbt(DV_1_21, "Status", "minecraft:full");
    let compat_old_mca = common::build_mca(&[(0, 1000, COMPRESSION_NONE, &compat_old_nbt)]);
    let scanned = scan_region_meta(&compat_old_mca).expect("compatible older version parses");
    assert_eq!(scanned[0].data_version, DV_1_21 as u32);
    assert!(scanned[0].is_full_status());

    let legacy_wrapped_nbt = build_legacy_level_wrapped_chunk(DV_1_17);
    let legacy_mca = common::build_mca(&[(2, 1000, COMPRESSION_NONE, &legacy_wrapped_nbt)]);
    let err = scan_region_meta(&legacy_mca).unwrap_err();
    match err {
        CoreError::ChunkParse {
            slot: 2,
            data_version: Some(DV_1_17),
            source,
        } => assert!(matches!(*source, CoreError::MissingField(_))),
        other => panic!("expected ChunkParse with DV 2730, got {other:?}"),
    }

    let bad_section_before_dv = build_bad_section_before_dv_chunk(DV_1_12);
    let bad_sec_mca = common::build_mca(&[(0, 1000, COMPRESSION_NONE, &bad_section_before_dv)]);
    let mut reader = McaReader::new(&bad_sec_mca).unwrap();
    let hdr = reader.slot_header(0).unwrap();
    let nbt = reader.read_slot_nbt(&hdr).unwrap().unwrap();
    let err = parse_chunk(nbt, &hdr).unwrap_err();
    match err {
        CoreError::ChunkParse {
            slot: 0,
            data_version: Some(DV_1_12),
            source,
        } => assert!(matches!(*source, CoreError::InvalidBlockStates(_))),
        other => panic!("expected ChunkParse with peeked DV 1343, got {other:?}"),
    }

    let pre26_level = compress_for_mca(COMPRESSION_GZIP, &build_pre26_level_nbt(DV_1_21));
    let err = parse_level_dat(&pre26_level).unwrap_err();
    match err {
        CoreError::LevelParse {
            data_version: Some(DV_1_21),
            source,
        } => assert!(matches!(*source, CoreError::MissingField("Data.spawn"))),
        other => panic!("expected LevelParse with DV 3953, got {other:?}"),
    }

    let bad_comp_mca = common::build_mca(&[(0, 1000, 4, &[1, 2, 3])]);
    assert!(matches!(
        scan_region_meta(&bad_comp_mca),
        Err(CoreError::UnsupportedCompression(4))
    ));

    let mut trailing_nbt =
        common::build_minimal_chunk_nbt(DV_26_4_1 as i32, "status", "minecraft:full");
    trailing_nbt.push(0x42);
    let trailing_mca = common::build_mca(&[(0, 1000, COMPRESSION_NONE, &trailing_nbt)]);
    match scan_region_meta(&trailing_mca).unwrap_err() {
        CoreError::ChunkParse {
            slot: 0,
            data_version: Some(dv),
            source,
        } => {
            assert_eq!(dv, DV_26_4_1 as i32);
            assert!(matches!(*source, CoreError::TrailingBytes(1)));
        }
        other => panic!("expected ChunkParse wrapping TrailingBytes, got {other:?}"),
    }
}

fn build_legacy_level_wrapped_chunk(data_version: i32) -> Vec<u8> {
    let mut out = vec![10, 0, 0];
    out.push(3);
    push_str(&mut out, "DataVersion");
    out.extend_from_slice(&data_version.to_be_bytes());
    out.push(10);
    push_str(&mut out, "Level");
    out.push(0);
    out.push(0);
    out
}

fn build_bad_section_before_dv_chunk(data_version: i32) -> Vec<u8> {
    let mut out = vec![10, 0, 0];
    out.push(9);
    push_str(&mut out, "sections");
    out.push(10);
    out.extend_from_slice(&1i32.to_be_bytes());
    out.push(1);
    push_str(&mut out, "Y");
    out.push(0);
    out.push(10);
    push_str(&mut out, "block_states");
    out.push(9);
    push_str(&mut out, "palette");
    out.push(3);
    out.extend_from_slice(&1i32.to_be_bytes());
    out.extend_from_slice(&0i32.to_be_bytes());
    out.push(0);
    out.push(0);
    out.push(3);
    push_str(&mut out, "DataVersion");
    out.extend_from_slice(&data_version.to_be_bytes());
    out.push(0);
    out
}

fn build_pre26_level_nbt(data_version: i32) -> Vec<u8> {
    let mut out = vec![10, 0, 0];
    out.push(10);
    push_str(&mut out, "Data");
    out.push(8);
    push_str(&mut out, "LevelName");
    push_str(&mut out, "OldWorld");
    out.push(3);
    push_str(&mut out, "DataVersion");
    out.extend_from_slice(&data_version.to_be_bytes());
    out.push(10);
    push_str(&mut out, "Version");
    out.push(8);
    push_str(&mut out, "Name");
    push_str(&mut out, "1.21");
    out.push(0);
    out.push(0);
    out.push(0);
    out
}

fn push_str(out: &mut Vec<u8>, s: &str) {
    out.extend_from_slice(&(s.len() as u16).to_be_bytes());
    out.extend_from_slice(s.as_bytes());
}

fn compress_for_mca(compression: u8, nbt: &[u8]) -> Vec<u8> {
    match compression {
        COMPRESSION_GZIP => {
            let mut enc = GzEncoder::new(Vec::new(), Compression::fast());
            enc.write_all(nbt).unwrap();
            enc.finish().unwrap()
        }
        COMPRESSION_ZLIB => {
            let mut enc = ZlibEncoder::new(Vec::new(), Compression::fast());
            enc.write_all(nbt).unwrap();
            enc.finish().unwrap()
        }
        COMPRESSION_NONE => nbt.to_vec(),
        _ => panic!("unsupported test compression {compression}"),
    }
}
