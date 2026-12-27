use std::mem;

use chrunkate_core::map::{RenderMode, render_region as render_region_core};
use chrunkate_core::parse::{
    ChunkMeta, CompactOutcome, LevelInfo, MASK_BYTES, REGION_CHUNKS,
    compact_region as compact_region_core, parse_level_dat as parse_level_dat_core,
    scan_region_meta as scan_region_meta_core,
};
use wasm_bindgen::prelude::*;

#[cfg(not(target_endian = "little"))]
compile_error!("chrunkate-wasm requires a little-endian target");

const U32_BYTES: usize = 4;
const SECTION_U32_BYTES: usize = REGION_CHUNKS * U32_BYTES;
const OFFSET_DATA_VERSION: usize = 0;
const OFFSET_INHABITED_TICKS: usize = SECTION_U32_BYTES;
const OFFSET_LAST_UPDATE: usize = SECTION_U32_BYTES * 2;
const OFFSET_BYTE_SIZE: usize = SECTION_U32_BYTES * 3;
const OFFSET_FLAGS: usize = SECTION_U32_BYTES * 4;
pub const META_BUFFER_BYTES: usize = OFFSET_FLAGS + REGION_CHUNKS;

#[wasm_bindgen]
pub struct JsLevelInfo {
    level_name: String,
    data_version: i32,
    version_name: String,
    spawn_x: i32,
    spawn_y: i32,
    spawn_z: i32,
    spawn_dimension: String,
    version_history: Vec<i32>,
    last_played: Option<f64>,
}

impl From<LevelInfo> for JsLevelInfo {
    fn from(info: LevelInfo) -> Self {
        Self {
            level_name: info.level_name,
            data_version: info.data_version,
            version_name: info.version_name,
            spawn_x: info.spawn.pos[0],
            spawn_y: info.spawn.pos[1],
            spawn_z: info.spawn.pos[2],
            spawn_dimension: info.spawn.dimension,
            version_history: info.version_history,
            last_played: info.last_played.map(|ms| ms as f64),
        }
    }
}

#[wasm_bindgen]
impl JsLevelInfo {
    #[wasm_bindgen(getter = levelName)]
    pub fn level_name(&self) -> String {
        self.level_name.clone()
    }

    #[wasm_bindgen(getter = dataVersion)]
    pub fn data_version(&self) -> i32 {
        self.data_version
    }

    #[wasm_bindgen(getter = versionName)]
    pub fn version_name(&self) -> String {
        self.version_name.clone()
    }

    #[wasm_bindgen(getter = spawnX)]
    pub fn spawn_x(&self) -> i32 {
        self.spawn_x
    }

    #[wasm_bindgen(getter = spawnY)]
    pub fn spawn_y(&self) -> i32 {
        self.spawn_y
    }

    #[wasm_bindgen(getter = spawnZ)]
    pub fn spawn_z(&self) -> i32 {
        self.spawn_z
    }

    #[wasm_bindgen(getter = spawnDimension)]
    pub fn spawn_dimension(&self) -> String {
        self.spawn_dimension.clone()
    }

    #[wasm_bindgen(getter = versionHistory)]
    pub fn version_history(&self) -> Vec<i32> {
        self.version_history.clone()
    }

    #[wasm_bindgen(getter = lastPlayed)]
    pub fn last_played(&self) -> Option<f64> {
        self.last_played
    }
}

#[wasm_bindgen]
pub struct JsRegionTile {
    pixels: Vec<u8>,
    meta_buffer: Vec<u8>,
}

#[wasm_bindgen]
impl JsRegionTile {
    #[wasm_bindgen(js_name = takePixels)]
    pub fn take_pixels(&mut self) -> Vec<u8> {
        mem::take(&mut self.pixels)
    }

    #[wasm_bindgen(js_name = takeMetaBuffer)]
    pub fn take_meta_buffer(&mut self) -> Vec<u8> {
        mem::take(&mut self.meta_buffer)
    }
}

#[wasm_bindgen(js_name = parseLevelDat)]
pub fn parse_level_dat(bytes: &[u8]) -> Result<JsLevelInfo, JsError> {
    let info = parse_level_dat_core(bytes).map_err(|err| JsError::new(&err.to_string()))?;
    Ok(info.into())
}

const MODE_TOP_DOWN: &str = "top_down";
const MODE_NETHER_AUTO: &str = "nether_auto";
const MODE_MAX_Y_PREFIX: &str = "max_y:";

#[wasm_bindgen(js_name = renderRegion)]
pub fn render_region(bytes: &[u8], mode: &str) -> Result<JsRegionTile, JsError> {
    let render_mode = parse_render_mode(mode)?;
    let tile =
        render_region_core(bytes, render_mode).map_err(|err| JsError::new(&err.to_string()))?;
    let meta_buffer = pack_chunk_meta(&tile.chunks);
    Ok(JsRegionTile {
        pixels: tile.pixels,
        meta_buffer,
    })
}

fn parse_render_mode(mode: &str) -> Result<RenderMode, JsError> {
    if mode == MODE_TOP_DOWN {
        return Ok(RenderMode::TopDown);
    }
    if mode == MODE_NETHER_AUTO {
        return Ok(RenderMode::NetherAuto);
    }
    if let Some(raw_y) = mode.strip_prefix(MODE_MAX_Y_PREFIX) {
        let max_y = raw_y
            .parse::<i16>()
            .map_err(|_| JsError::new(&format!("Invalid max_y render mode: {mode}")))?;
        return Ok(RenderMode::MaxY(max_y));
    }
    Err(JsError::new(&format!("Unknown render mode: {mode}")))
}

#[wasm_bindgen]
pub struct JsCompactResult {
    outcome: &'static str,
    deleted_chunks: u32,
    reclaimed_bytes: f64,
    bytes: Vec<u8>,
}

#[wasm_bindgen]
impl JsCompactResult {
    #[wasm_bindgen(getter)]
    pub fn outcome(&self) -> String {
        self.outcome.to_owned()
    }

    #[wasm_bindgen(getter = deletedChunks)]
    pub fn deleted_chunks(&self) -> u32 {
        self.deleted_chunks
    }

    #[wasm_bindgen(getter = reclaimedBytes)]
    pub fn reclaimed_bytes(&self) -> f64 {
        self.reclaimed_bytes
    }

    #[wasm_bindgen(js_name = takeBytes)]
    pub fn take_bytes(&mut self) -> Vec<u8> {
        mem::take(&mut self.bytes)
    }
}

#[wasm_bindgen(js_name = scanRegionMeta)]
pub fn scan_region_meta(bytes: &[u8]) -> Result<Vec<u8>, JsError> {
    let chunks = scan_region_meta_core(bytes).map_err(|err| JsError::new(&err.to_string()))?;
    Ok(pack_chunk_meta(&chunks))
}

#[wasm_bindgen(js_name = compactRegion)]
pub fn compact_region(bytes: &[u8], delete_mask: &[u8]) -> Result<JsCompactResult, JsError> {
    let mask: &[u8; MASK_BYTES] = delete_mask.try_into().map_err(|_| {
        JsError::new(&format!(
            "Invalid delete mask length: expected {MASK_BYTES}, got {}",
            delete_mask.len()
        ))
    })?;
    let outcome = compact_region_core(bytes, mask).map_err(|err| JsError::new(&err.to_string()))?;
    Ok(into_js_compact_result(outcome))
}

fn into_js_compact_result(outcome: CompactOutcome) -> JsCompactResult {
    match outcome {
        CompactOutcome::Unchanged => JsCompactResult {
            outcome: "unchanged",
            deleted_chunks: 0,
            reclaimed_bytes: 0.0,
            bytes: Vec::new(),
        },
        CompactOutcome::DeleteFile { deleted_chunks, .. } => JsCompactResult {
            outcome: "delete_file",
            deleted_chunks,
            reclaimed_bytes: 0.0,
            bytes: Vec::new(),
        },
        CompactOutcome::Write {
            bytes,
            deleted_chunks,
            reclaimed_bytes,
            ..
        } => JsCompactResult {
            outcome: "write",
            deleted_chunks,
            reclaimed_bytes: reclaimed_bytes as f64,
            bytes,
        },
    }
}

pub fn pack_chunk_meta(chunks: &[ChunkMeta; REGION_CHUNKS]) -> Vec<u8> {
    let mut buf = vec![0u8; META_BUFFER_BYTES];
    for (slot, meta) in chunks.iter().enumerate() {
        write_u32_le(&mut buf, OFFSET_DATA_VERSION, slot, meta.data_version);
        write_u32_le(&mut buf, OFFSET_INHABITED_TICKS, slot, meta.inhabited_ticks);
        write_u32_le(&mut buf, OFFSET_LAST_UPDATE, slot, meta.last_update);
        write_u32_le(&mut buf, OFFSET_BYTE_SIZE, slot, meta.byte_size);
        buf[OFFSET_FLAGS + slot] = meta.flags;
    }
    buf
}

fn write_u32_le(buf: &mut [u8], base_offset: usize, slot: usize, value: u32) {
    let start = base_offset + slot * U32_BYTES;
    buf[start..start + U32_BYTES].copy_from_slice(&value.to_le_bytes());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read_u32_le(buf: &[u8], base_offset: usize, slot: usize) -> u32 {
        let start = base_offset + slot * U32_BYTES;
        let bytes: [u8; U32_BYTES] = buf[start..start + U32_BYTES].try_into().unwrap();
        u32::from_le_bytes(bytes)
    }

    #[test]
    fn packs_real_region_chunk_meta_into_soa_buffer() {
        let mca = include_bytes!("../../core/tests/fixtures/region_r.-2.-2.mca");
        let tile =
            render_region_core(mca, RenderMode::TopDown).expect("fixture region should render");
        let packed = pack_chunk_meta(&tile.chunks);
        assert_eq!(packed.len(), META_BUFFER_BYTES);

        for (slot, expected) in tile.chunks.iter().enumerate() {
            assert_eq!(
                read_u32_le(&packed, OFFSET_DATA_VERSION, slot),
                expected.data_version
            );
            assert_eq!(
                read_u32_le(&packed, OFFSET_INHABITED_TICKS, slot),
                expected.inhabited_ticks
            );
            assert_eq!(
                read_u32_le(&packed, OFFSET_LAST_UPDATE, slot),
                expected.last_update
            );
            assert_eq!(
                read_u32_le(&packed, OFFSET_BYTE_SIZE, slot),
                expected.byte_size
            );
            assert_eq!(packed[OFFSET_FLAGS + slot], expected.flags);
        }

        let scanned = scan_region_meta_core(mca).expect("fixture region should scan");
        assert_eq!(pack_chunk_meta(&scanned), packed);
    }

    #[test]
    fn maps_compact_outcomes_cleanly() {
        let mca = include_bytes!("../../core/tests/fixtures/region_r.-2.-2.mca");
        let unchanged = into_js_compact_result(
            compact_region_core(mca, &[0u8; MASK_BYTES]).expect("unchanged compact"),
        );
        assert_eq!(unchanged.outcome, "unchanged");
        assert_eq!(unchanged.deleted_chunks, 0);

        let all_deleted = into_js_compact_result(
            compact_region_core(mca, &[0xFFu8; MASK_BYTES]).expect("delete-all compact"),
        );
        assert_eq!(all_deleted.outcome, "delete_file");
        assert_eq!(all_deleted.deleted_chunks, 344);
    }
}
