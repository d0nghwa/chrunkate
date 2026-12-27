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

const SHADE_UPHILL_SCALE: u32 = 255;
const SHADE_FLAT_SCALE: u32 = 220;
const SHADE_DOWNHILL_SCALE: u32 = 180;
pub(crate) const SHADE_LOWEST_SCALE: u32 = 135;
pub(crate) const SHADE_DIVISOR: u32 = 255;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum RenderMode {
    #[default]
    TopDown,
    NetherAuto,
    MaxY(i16),
}

#[derive(Debug, PartialEq, Eq)]
pub struct RegionTile {
    pub pixels: Vec<u8>,
    pub chunks: [ChunkMeta; REGION_CHUNKS],
}

pub fn render_region(mca_bytes: &[u8], mode: RenderMode) -> Result<RegionTile, CoreError> {
    let mut reader = McaReader::new(mca_bytes)?;
    let mut surface = surface::SurfaceBuffers::new();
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
        write_chunk_surface(&chunk, slot, mode, &mut surface)?;
    }

    apply_height_shading(&mut surface.pixels, &surface.heights, &surface.skip_shading);
    Ok(RegionTile {
        pixels: surface.pixels,
        chunks,
    })
}

fn validate_slot(slot: usize, x_pos: i32, z_pos: i32) -> Result<(), CoreError> {
    let side = REGION_CHUNKS_SIDE as i32;
    let expected = (x_pos.rem_euclid(side) + z_pos.rem_euclid(side) * side) as usize;
    if expected != slot {
        return Err(CoreError::ChunkSlotMismatch { slot, x_pos, z_pos });
    }
    Ok(())
}

fn apply_height_shading(pixels: &mut [u8], heights: &[i16], skip_shading: &[bool]) {
    for z in 0..TILE_WIDTH {
        let row = z * TILE_WIDTH;
        for x in 0..TILE_WIDTH {
            let idx = row + x;
            let current = heights[idx];
            if current == UNSET_HEIGHT || skip_shading[idx] {
                continue;
            }
            let north = if z == 0 {
                UNSET_HEIGHT
            } else {
                heights[(z - 1) * TILE_WIDTH + x]
            };
            let scale = shade_scale(current, north);
            if scale != SHADE_UPHILL_SCALE {
                scale_pixel(pixels, idx * RGBA_BYTES, scale);
            }
        }
    }
}

fn shade_scale(current: i16, north: i16) -> u32 {
    if north == UNSET_HEIGHT {
        return SHADE_FLAT_SCALE;
    }
    match current.cmp(&north) {
        Ordering::Greater => SHADE_UPHILL_SCALE,
        Ordering::Equal => SHADE_FLAT_SCALE,
        Ordering::Less => SHADE_DOWNHILL_SCALE,
    }
}

fn scale_pixel(pixels: &mut [u8], offset: usize, scale: u32) {
    debug_assert!(scale <= SHADE_DIVISOR);
    for channel in &mut pixels[offset..offset + 3] {
        *channel = ((u32::from(*channel) * scale) / SHADE_DIVISOR) as u8;
    }
}
