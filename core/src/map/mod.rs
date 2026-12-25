mod palette;
mod surface;

use std::cmp::Ordering;

use crate::error::CoreError;
use crate::map::surface::{UNSET_HEIGHT, write_chunk_surface};
use crate::parse::{CHUNK_WIDTH, ChunkMeta, McaReader, REGION_CHUNKS, parse_chunk};

pub const REGION_CHUNKS_SIDE: usize = 32;
pub const TILE_WIDTH: usize = REGION_CHUNKS_SIDE * CHUNK_WIDTH;
pub const TILE_PIXELS: usize = TILE_WIDTH * TILE_WIDTH;
pub const RGBA_BYTES: usize = 4;
pub const TILE_BYTES: usize = TILE_PIXELS * RGBA_BYTES;

const SHADE_UPHILL_SCALE: u16 = 294;
const SHADE_DOWNHILL_SCALE: u16 = 218;
const SHADE_SHIFT: u32 = 8;
const MAX_CHANNEL: u16 = u8::MAX as u16;

#[derive(Debug, PartialEq, Eq)]
pub struct RegionTile {
    pub pixels: Vec<u8>,
    pub chunks: [ChunkMeta; REGION_CHUNKS],
}

pub fn render_region(mca_bytes: &[u8]) -> Result<RegionTile, CoreError> {
    let mut reader = McaReader::new(mca_bytes)?;
    let mut pixels = vec![0u8; TILE_BYTES];
    let mut heights = vec![UNSET_HEIGHT; TILE_PIXELS];
    let mut chunks = [ChunkMeta::default(); REGION_CHUNKS];

    for (slot, meta_slot) in chunks.iter_mut().enumerate() {
        let Some(header) = reader.slot_header(slot) else {
            continue;
        };
        let Some(nbt) = reader.read_slot_nbt(&header)? else {
            *meta_slot = ChunkMeta::external(&header);
            continue;
        };
        let chunk = parse_chunk(nbt, &header)?;
        validate_slot(slot, chunk.x_pos, chunk.z_pos)?;
        *meta_slot = chunk.meta;
        write_chunk_surface(&chunk, slot, &mut pixels, &mut heights)?;
    }

    apply_height_shading(&mut pixels, &heights);
    Ok(RegionTile { pixels, chunks })
}

fn validate_slot(slot: usize, x_pos: i32, z_pos: i32) -> Result<(), CoreError> {
    let side = REGION_CHUNKS_SIDE as i32;
    let expected = (x_pos.rem_euclid(side) + z_pos.rem_euclid(side) * side) as usize;
    if expected != slot {
        return Err(CoreError::ChunkSlotMismatch { slot, x_pos, z_pos });
    }
    Ok(())
}

fn apply_height_shading(pixels: &mut [u8], heights: &[i16]) {
    for z in 1..TILE_WIDTH {
        let row = z * TILE_WIDTH;
        let north_row = (z - 1) * TILE_WIDTH;
        for x in 0..TILE_WIDTH {
            let idx = row + x;
            let current = heights[idx];
            let north = heights[north_row + x];
            if current == UNSET_HEIGHT || north == UNSET_HEIGHT {
                continue;
            }
            let scale = match current.cmp(&north) {
                Ordering::Greater => SHADE_UPHILL_SCALE,
                Ordering::Less => SHADE_DOWNHILL_SCALE,
                Ordering::Equal => continue,
            };
            scale_pixel(pixels, idx * RGBA_BYTES, scale);
        }
    }
}

fn scale_pixel(pixels: &mut [u8], offset: usize, scale: u16) {
    for channel in &mut pixels[offset..offset + 3] {
        let scaled = (u16::from(*channel) * scale) >> SHADE_SHIFT;
        *channel = scaled.min(MAX_CHANNEL) as u8;
    }
}
