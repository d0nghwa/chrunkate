pub mod chunk;
pub mod level;
pub mod mca;
mod nbt;

pub use chunk::{
    CHUNK_WIDTH, ChunkMeta, MIN_DATA_VERSION_26, ParsedChunk, SECTION_BLOCKS, SectionBlocks,
    parse_chunk, parse_chunk_meta,
};
pub use level::{LevelInfo, SpawnPoint, parse_level_dat};
pub use mca::{
    COMPRESSION_GZIP, COMPRESSION_NONE, COMPRESSION_ZLIB, CompactOutcome, EXTERNAL_CHUNK_FLAG,
    HEADER_BYTES, MASK_BYTES, McaReader, REGION_CHUNKS, SECTOR_BYTES, SlotHeader, SlotPayload,
    compact_region,
};

use crate::error::CoreError;

pub fn scan_region_meta(mca_bytes: &[u8]) -> Result<[ChunkMeta; REGION_CHUNKS], CoreError> {
    let mut reader = McaReader::new(mca_bytes)?;
    let mut chunks = [ChunkMeta::default(); REGION_CHUNKS];
    for (slot, meta_slot) in chunks.iter_mut().enumerate() {
        let Some(header) = reader.slot_header(slot) else {
            continue;
        };
        *meta_slot = match reader.read_slot_nbt(&header)? {
            None => ChunkMeta::external(&header),
            Some(nbt) => parse_chunk_meta(nbt, &header)?,
        };
    }
    Ok(chunks)
}
