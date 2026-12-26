use std::io::Read;

use flate2::read::{GzDecoder, ZlibDecoder};

use crate::error::CoreError;

pub const SECTOR_BYTES: usize = 4096;
pub const HEADER_BYTES: usize = SECTOR_BYTES * 2;
pub const REGION_CHUNKS: usize = 1024;
pub const MASK_BYTES: usize = REGION_CHUNKS / 8;

const FIRST_DATA_SECTOR: u32 = 2;
const ENTRY_BYTES: usize = 4;
const LENGTH_FIELD_BYTES: usize = 4;
const CHUNK_HEADER_BYTES: usize = LENGTH_FIELD_BYTES + 1;
const SECTOR_OFFSET_SHIFT: u32 = 8;
const SECTOR_COUNT_MASK: u32 = 0xFF;
const BITS_PER_BYTE: usize = 8;
const DEFAULT_SCRATCH_CAPACITY: usize = 64 * 1024;

pub const COMPRESSION_GZIP: u8 = 1;
pub const COMPRESSION_ZLIB: u8 = 2;
pub const COMPRESSION_NONE: u8 = 3;
pub const EXTERNAL_CHUNK_FLAG: u8 = 0x80;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SlotHeader {
    pub slot: usize,
    pub sector_offset: u32,
    pub sector_count: u8,
    pub timestamp: u32,
}

impl SlotHeader {
    pub fn byte_size(&self) -> u32 {
        u32::from(self.sector_count) * SECTOR_BYTES as u32
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SlotPayload<'a> {
    External {
        base_compression: u8,
    },
    Inline {
        compression: u8,
        compressed: &'a [u8],
    },
}

#[derive(Debug, PartialEq, Eq)]
pub enum CompactOutcome {
    Unchanged,
    DeleteFile {
        deleted_chunks: u32,
        deleted_external_slots: Vec<u16>,
    },
    Write {
        bytes: Vec<u8>,
        deleted_chunks: u32,
        reclaimed_bytes: i64,
        deleted_external_slots: Vec<u16>,
    },
}

pub struct McaReader<'a> {
    bytes: &'a [u8],
    scratch: Vec<u8>,
}

impl<'a> McaReader<'a> {
    pub fn new(bytes: &'a [u8]) -> Result<Self, CoreError> {
        if !bytes.is_empty() && bytes.len() < HEADER_BYTES {
            return Err(CoreError::TruncatedHeader {
                actual: bytes.len(),
                expected: HEADER_BYTES,
            });
        }
        Ok(Self {
            bytes,
            scratch: Vec::with_capacity(DEFAULT_SCRATCH_CAPACITY),
        })
    }

    pub fn slot_header(&self, slot: usize) -> Option<SlotHeader> {
        assert!(slot < REGION_CHUNKS);
        if self.bytes.is_empty() {
            return None;
        }
        let loc_offset = slot * ENTRY_BYTES;
        let loc_raw = read_u32_be(self.bytes, loc_offset);
        if loc_raw == 0 {
            return None;
        }
        let ts_raw = read_u32_be(self.bytes, SECTOR_BYTES + loc_offset);
        Some(SlotHeader {
            slot,
            sector_offset: loc_raw >> SECTOR_OFFSET_SHIFT,
            sector_count: (loc_raw & SECTOR_COUNT_MASK) as u8,
            timestamp: ts_raw,
        })
    }

    pub fn raw_slot_payload(&self, header: &SlotHeader) -> Result<SlotPayload<'a>, CoreError> {
        let (start, length) = self.validated_chunk_bounds(header)?;
        let compression = self.bytes[start + LENGTH_FIELD_BYTES];
        if (compression & EXTERNAL_CHUNK_FLAG) != 0 {
            return Ok(SlotPayload::External {
                base_compression: compression & !EXTERNAL_CHUNK_FLAG,
            });
        }
        let payload_end = start + LENGTH_FIELD_BYTES + length as usize;
        Ok(SlotPayload::Inline {
            compression,
            compressed: &self.bytes[start + CHUNK_HEADER_BYTES..payload_end],
        })
    }

    pub fn read_slot_nbt(&mut self, header: &SlotHeader) -> Result<Option<&[u8]>, CoreError> {
        match self.raw_slot_payload(header)? {
            SlotPayload::External { .. } => Ok(None),
            SlotPayload::Inline {
                compression,
                compressed,
            } => {
                self.scratch.clear();
                decompress_payload(compression, compressed, &mut self.scratch)?;
                Ok(Some(&self.scratch))
            }
        }
    }

    fn validated_chunk_bounds(&self, header: &SlotHeader) -> Result<(usize, u32), CoreError> {
        if header.sector_offset < FIRST_DATA_SECTOR || header.sector_count == 0 {
            return Err(CoreError::InvalidSectorRange {
                slot: header.slot,
                offset: header.sector_offset,
                count: header.sector_count,
                file_len: self.bytes.len(),
            });
        }
        let start = header.sector_offset as usize * SECTOR_BYTES;
        let allocated = usize::from(header.sector_count) * SECTOR_BYTES;
        if start + CHUNK_HEADER_BYTES > self.bytes.len() {
            return Err(CoreError::InvalidSectorRange {
                slot: header.slot,
                offset: header.sector_offset,
                count: header.sector_count,
                file_len: self.bytes.len(),
            });
        }
        let length = read_u32_be(self.bytes, start);
        let total = LENGTH_FIELD_BYTES + length as usize;
        if length == 0 || total > allocated || start + total > self.bytes.len() {
            return Err(CoreError::InvalidPayloadLength {
                slot: header.slot,
                length,
                allocated,
            });
        }
        Ok((start, length))
    }

    fn raw_framed_chunk(&self, header: &SlotHeader) -> Result<&'a [u8], CoreError> {
        let (start, length) = self.validated_chunk_bounds(header)?;
        Ok(&self.bytes[start..start + LENGTH_FIELD_BYTES + length as usize])
    }
}

pub fn compact_region(
    mca_bytes: &[u8],
    delete_mask: &[u8; MASK_BYTES],
) -> Result<CompactOutcome, CoreError> {
    let reader = McaReader::new(mca_bytes)?;
    let (kept, deleted_chunks, deleted_external_slots) = partition_slots(&reader, delete_mask)?;
    if deleted_chunks == 0 {
        return Ok(CompactOutcome::Unchanged);
    }
    if kept.is_empty() {
        return Ok(CompactOutcome::DeleteFile {
            deleted_chunks,
            deleted_external_slots,
        });
    }
    let bytes = pack_kept_slots(&reader, &kept)?;
    let reclaimed_bytes = mca_bytes.len() as i64 - bytes.len() as i64;
    Ok(CompactOutcome::Write {
        bytes,
        deleted_chunks,
        reclaimed_bytes,
        deleted_external_slots,
    })
}

fn mask_contains(mask: &[u8; MASK_BYTES], slot: usize) -> bool {
    assert!(slot < REGION_CHUNKS);
    (mask[slot / BITS_PER_BYTE] & (1 << (slot % BITS_PER_BYTE))) != 0
}

pub(crate) fn decompress_payload(
    compression: u8,
    compressed: &[u8],
    out: &mut Vec<u8>,
) -> Result<(), CoreError> {
    match compression {
        COMPRESSION_GZIP => {
            GzDecoder::new(compressed)
                .read_to_end(out)
                .map_err(|e| CoreError::Decompression(e.to_string()))?;
        }
        COMPRESSION_ZLIB => {
            ZlibDecoder::new(compressed)
                .read_to_end(out)
                .map_err(|e| CoreError::Decompression(e.to_string()))?;
        }
        COMPRESSION_NONE => out.extend_from_slice(compressed),
        other => return Err(CoreError::UnsupportedCompression(other)),
    }
    Ok(())
}

fn partition_slots(
    reader: &McaReader<'_>,
    delete_mask: &[u8; MASK_BYTES],
) -> Result<(Vec<SlotHeader>, u32, Vec<u16>), CoreError> {
    let mut kept = Vec::new();
    let mut deleted_chunks = 0u32;
    let mut deleted_external_slots = Vec::new();
    for slot in 0..REGION_CHUNKS {
        let Some(header) = reader.slot_header(slot) else {
            continue;
        };
        if !mask_contains(delete_mask, slot) {
            kept.push(header);
            continue;
        }
        if matches!(
            reader.raw_slot_payload(&header)?,
            SlotPayload::External { .. }
        ) {
            deleted_external_slots.push(slot as u16);
        }
        deleted_chunks += 1;
    }
    Ok((kept, deleted_chunks, deleted_external_slots))
}

fn pack_kept_slots(reader: &McaReader<'_>, kept: &[SlotHeader]) -> Result<Vec<u8>, CoreError> {
    let mut out = vec![0u8; HEADER_BYTES];
    let mut next_sector = FIRST_DATA_SECTOR;
    for header in kept {
        let framed = reader.raw_framed_chunk(header)?;
        let sector_count = framed.len().div_ceil(SECTOR_BYTES);
        assert!(sector_count <= usize::from(u8::MAX));
        let entry = (next_sector << SECTOR_OFFSET_SHIFT) | (sector_count as u32);
        let loc_offset = header.slot * ENTRY_BYTES;
        out[loc_offset..loc_offset + ENTRY_BYTES].copy_from_slice(&entry.to_be_bytes());
        out[SECTOR_BYTES + loc_offset..SECTOR_BYTES + loc_offset + ENTRY_BYTES]
            .copy_from_slice(&header.timestamp.to_be_bytes());
        out.extend_from_slice(framed);
        let padded_len = sector_count * SECTOR_BYTES;
        out.resize(out.len() + (padded_len - framed.len()), 0);
        next_sector += sector_count as u32;
    }
    Ok(out)
}

fn read_u32_be(bytes: &[u8], offset: usize) -> u32 {
    let raw: [u8; ENTRY_BYTES] = bytes[offset..offset + ENTRY_BYTES].try_into().unwrap();
    u32::from_be_bytes(raw)
}
