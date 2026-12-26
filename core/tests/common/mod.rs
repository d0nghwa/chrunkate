use std::fs;
use std::path::Path;

use chrunkate_core::parse::{HEADER_BYTES, MASK_BYTES, REGION_CHUNKS, SECTOR_BYTES};

const BITS_PER_BYTE: usize = 8;
const FIRST_DATA_SECTOR: u32 = 2;
const SECTOR_OFFSET_SHIFT: u32 = 8;
const ENTRY_BYTES: usize = 4;

pub fn load_fixture(name: &str) -> Vec<u8> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(name);
    fs::read(&path).unwrap_or_else(|e| panic!("failed to read fixture {}: {e}", path.display()))
}

pub fn set_mask_bit(mask: &mut [u8; MASK_BYTES], slot: usize) {
    assert!(slot < REGION_CHUNKS);
    mask[slot / BITS_PER_BYTE] |= 1 << (slot % BITS_PER_BYTE);
}

pub fn build_mca(slots: &[(usize, u32, u8, &[u8])]) -> Vec<u8> {
    let mut out = vec![0u8; HEADER_BYTES];
    let mut next_sector = FIRST_DATA_SECTOR;
    for &(slot, timestamp, compression, payload) in slots {
        assert!(slot < REGION_CHUNKS);
        let length = (1 + payload.len()) as u32;
        let framed_len = ENTRY_BYTES + length as usize;
        let sector_count = framed_len.div_ceil(SECTOR_BYTES);
        let entry = (next_sector << SECTOR_OFFSET_SHIFT) | (sector_count as u32);
        let loc_offset = slot * ENTRY_BYTES;
        out[loc_offset..loc_offset + ENTRY_BYTES].copy_from_slice(&entry.to_be_bytes());
        out[SECTOR_BYTES + loc_offset..SECTOR_BYTES + loc_offset + ENTRY_BYTES]
            .copy_from_slice(&timestamp.to_be_bytes());
        out.extend_from_slice(&length.to_be_bytes());
        out.push(compression);
        out.extend_from_slice(payload);
        out.resize(out.len() + (sector_count * SECTOR_BYTES - framed_len), 0);
        next_sector += sector_count as u32;
    }
    out
}

pub fn build_minimal_chunk_nbt(data_version: i32, status_key: &str, status: &str) -> Vec<u8> {
    build_chunk_nbt_with_section(
        data_version,
        0,
        0,
        status_key,
        status,
        0,
        &["minecraft:stone"],
        None,
    )
}

#[allow(dead_code)]
pub type SectionSpec<'a> = (i8, &'a [&'a str], Option<&'a [u64]>);

#[allow(clippy::too_many_arguments)]
pub fn build_chunk_nbt_with_section(
    data_version: i32,
    x_pos: i32,
    z_pos: i32,
    status_key: &str,
    status: &str,
    section_y: i8,
    palette: &[&str],
    packed_longs: Option<&[u64]>,
) -> Vec<u8> {
    build_chunk_nbt_with_sections(
        data_version,
        x_pos,
        z_pos,
        status_key,
        status,
        &[(section_y, palette, packed_longs)],
    )
}

#[allow(dead_code)]
pub fn build_chunk_nbt_with_sections(
    data_version: i32,
    x_pos: i32,
    z_pos: i32,
    status_key: &str,
    status: &str,
    sections: &[SectionSpec<'_>],
) -> Vec<u8> {
    let mut out = Vec::new();
    out.push(10);
    push_nbt_str(&mut out, "");
    push_nbt_int(&mut out, "DataVersion", data_version);
    push_nbt_int(&mut out, "xPos", x_pos);
    push_nbt_int(&mut out, "yPos", -4);
    push_nbt_int(&mut out, "zPos", z_pos);
    push_nbt_long(&mut out, "InhabitedTime", 120);
    push_nbt_long(&mut out, "LastUpdate", 5000);
    push_nbt_string(&mut out, status_key, status);
    out.push(9);
    push_nbt_str(&mut out, "sections");
    out.push(10);
    out.extend_from_slice(&(sections.len() as i32).to_be_bytes());
    for &(section_y, palette, packed_longs) in sections {
        push_section(&mut out, section_y, palette, packed_longs);
    }
    out.push(0);
    out
}

fn push_section(out: &mut Vec<u8>, section_y: i8, palette: &[&str], packed_longs: Option<&[u64]>) {
    out.push(1);
    push_nbt_str(out, "Y");
    out.push(section_y as u8);
    out.push(10);
    push_nbt_str(out, "block_states");
    out.push(9);
    push_nbt_str(out, "palette");
    out.push(8);
    out.extend_from_slice(&(palette.len() as i32).to_be_bytes());
    for block in palette {
        push_nbt_str(out, block);
    }
    if let Some(longs) = packed_longs {
        out.push(12);
        push_nbt_str(out, "data");
        out.extend_from_slice(&(longs.len() as i32).to_be_bytes());
        for &word in longs {
            out.extend_from_slice(&word.to_be_bytes());
        }
    }
    out.push(0);
    out.push(0);
}

fn push_nbt_str(out: &mut Vec<u8>, s: &str) {
    out.extend_from_slice(&(s.len() as u16).to_be_bytes());
    out.extend_from_slice(s.as_bytes());
}

fn push_nbt_int(out: &mut Vec<u8>, key: &str, value: i32) {
    out.push(3);
    push_nbt_str(out, key);
    out.extend_from_slice(&value.to_be_bytes());
}

fn push_nbt_long(out: &mut Vec<u8>, key: &str, value: i64) {
    out.push(4);
    push_nbt_str(out, key);
    out.extend_from_slice(&value.to_be_bytes());
}

fn push_nbt_string(out: &mut Vec<u8>, key: &str, value: &str) {
    out.push(8);
    push_nbt_str(out, key);
    push_nbt_str(out, value);
}
