use crate::error::CoreError;
use crate::map::palette::{BlockKind, BlockVisual, classify_block, tint_water};
use crate::map::{REGION_CHUNKS_SIDE, RGBA_BYTES, TILE_BYTES, TILE_PIXELS, TILE_WIDTH};
use crate::parse::{CHUNK_WIDTH, ParsedChunk, SectionBlocks};

pub const UNSET_HEIGHT: i16 = i16::MIN;

const CHUNK_COLUMNS: usize = CHUNK_WIDTH * CHUNK_WIDTH;
const TOP_LOCAL_Y: i16 = (CHUNK_WIDTH - 1) as i16;
const OPAQUE_ALPHA: u8 = 255;

pub(crate) struct SurfaceBuffers {
    pub pixels: Vec<u8>,
    pub heights: Vec<i16>,
    pub is_water: Vec<bool>,
}

impl SurfaceBuffers {
    pub fn new() -> Self {
        Self {
            pixels: vec![0u8; TILE_BYTES],
            heights: vec![UNSET_HEIGHT; TILE_PIXELS],
            is_water: vec![false; TILE_PIXELS],
        }
    }
}

struct ColumnState {
    resolved: [bool; CHUNK_COLUMNS],
    water_surface_y: [i16; CHUNK_COLUMNS],
    water_depth: [u8; CHUNK_COLUMNS],
    surface_y: [i16; CHUNK_COLUMNS],
    surface_rgb: [[u8; 3]; CHUNK_COLUMNS],
    remaining: usize,
}

impl ColumnState {
    fn new() -> Self {
        Self {
            resolved: [false; CHUNK_COLUMNS],
            water_surface_y: [UNSET_HEIGHT; CHUNK_COLUMNS],
            water_depth: [0; CHUNK_COLUMNS],
            surface_y: [UNSET_HEIGHT; CHUNK_COLUMNS],
            surface_rgb: [[0, 0, 0]; CHUNK_COLUMNS],
            remaining: CHUNK_COLUMNS,
        }
    }

    fn apply_block(&mut self, col: usize, world_y: i16, visual: BlockVisual) {
        match visual.kind {
            BlockKind::Air => {
                if self.water_surface_y[col] != UNSET_HEIGHT {
                    self.finalize_water(col);
                }
            }
            BlockKind::Water => {
                if self.water_surface_y[col] == UNSET_HEIGHT {
                    self.water_surface_y[col] = world_y;
                    self.surface_y[col] = world_y;
                }
                self.water_depth[col] = self.water_depth[col].saturating_add(1);
            }
            BlockKind::Solid => {
                if self.water_surface_y[col] != UNSET_HEIGHT {
                    self.finalize_water(col);
                    return;
                }
                self.surface_y[col] = world_y;
                self.surface_rgb[col] = visual.rgb;
                self.resolved[col] = true;
                self.remaining -= 1;
            }
        }
    }

    fn fill_uniform_solid(&mut self, top_world_y: i16, rgb: [u8; 3]) {
        for col in 0..CHUNK_COLUMNS {
            if self.resolved[col] {
                continue;
            }
            if self.water_surface_y[col] != UNSET_HEIGHT {
                self.finalize_water(col);
            } else {
                self.surface_y[col] = top_world_y;
                self.surface_rgb[col] = rgb;
                self.resolved[col] = true;
                self.remaining -= 1;
            }
        }
    }

    fn finalize_open_water(&mut self) {
        for col in 0..CHUNK_COLUMNS {
            if !self.resolved[col] && self.water_surface_y[col] != UNSET_HEIGHT {
                self.finalize_water(col);
            }
        }
    }

    fn finalize_water(&mut self, col: usize) {
        self.surface_rgb[col] = tint_water(self.water_depth[col]);
        self.resolved[col] = true;
        self.remaining -= 1;
    }
}

pub(crate) fn write_chunk_surface(
    chunk: &ParsedChunk<'_>,
    slot: usize,
    surface: &mut SurfaceBuffers,
) -> Result<(), CoreError> {
    let mut state = ColumnState::new();
    let mut order: Vec<usize> = (0..chunk.sections.len()).collect();
    order.sort_unstable_by(|&a, &b| chunk.sections[b].y.cmp(&chunk.sections[a].y));

    let mut prev_section_y: Option<i8> = None;
    for idx in order {
        if state.remaining == 0 {
            break;
        }
        let section = &chunk.sections[idx];
        if let Some(prev_y) = prev_section_y
            && i16::from(prev_y) - i16::from(section.y) > 1
        {
            state.finalize_open_water();
        }
        scan_section(section, &mut state)?;
        prev_section_y = Some(section.y);
    }
    state.finalize_open_water();
    blit_chunk(slot, &state, surface);
    Ok(())
}

fn scan_section(section: &SectionBlocks<'_>, state: &mut ColumnState) -> Result<(), CoreError> {
    let visuals: Vec<BlockVisual> = section
        .palette
        .iter()
        .map(|id| classify_block(id))
        .collect();
    let base_y = i16::from(section.y) * CHUNK_WIDTH as i16;
    if visuals.len() == 1 {
        return match visuals[0].kind {
            BlockKind::Air => {
                state.finalize_open_water();
                Ok(())
            }
            BlockKind::Solid => {
                state.fill_uniform_solid(base_y + TOP_LOCAL_Y, visuals[0].rgb);
                Ok(())
            }
            BlockKind::Water => {
                scan_uniform_water(base_y, state);
                Ok(())
            }
        };
    }
    for local_y in (0..CHUNK_WIDTH).rev() {
        if state.remaining == 0 {
            break;
        }
        let world_y = base_y + local_y as i16;
        scan_layer(section, local_y, world_y, &visuals, state)?;
    }
    Ok(())
}

fn scan_layer(
    section: &SectionBlocks<'_>,
    local_y: usize,
    world_y: i16,
    visuals: &[BlockVisual],
    state: &mut ColumnState,
) -> Result<(), CoreError> {
    for local_z in 0..CHUNK_WIDTH {
        for local_x in 0..CHUNK_WIDTH {
            let col = local_z * CHUNK_WIDTH + local_x;
            if state.resolved[col] {
                continue;
            }
            let palette_idx = section.palette_index_at(local_x, local_y, local_z)?;
            state.apply_block(col, world_y, visuals[palette_idx]);
        }
    }
    Ok(())
}

fn scan_uniform_water(base_y: i16, state: &mut ColumnState) {
    let top_y = base_y + TOP_LOCAL_Y;
    for col in 0..CHUNK_COLUMNS {
        if state.resolved[col] {
            continue;
        }
        if state.water_surface_y[col] == UNSET_HEIGHT {
            state.water_surface_y[col] = top_y;
            state.surface_y[col] = top_y;
        }
        state.water_depth[col] = state.water_depth[col].saturating_add(CHUNK_WIDTH as u8);
    }
}

fn blit_chunk(slot: usize, state: &ColumnState, surface: &mut SurfaceBuffers) {
    let origin_x = (slot % REGION_CHUNKS_SIDE) * CHUNK_WIDTH;
    let origin_z = (slot / REGION_CHUNKS_SIDE) * CHUNK_WIDTH;
    for local_z in 0..CHUNK_WIDTH {
        let row_offset = (origin_z + local_z) * TILE_WIDTH + origin_x;
        for local_x in 0..CHUNK_WIDTH {
            let col = local_z * CHUNK_WIDTH + local_x;
            if state.surface_y[col] == UNSET_HEIGHT {
                continue;
            }
            let tile_idx = row_offset + local_x;
            surface.heights[tile_idx] = state.surface_y[col];
            surface.is_water[tile_idx] = state.water_surface_y[col] != UNSET_HEIGHT;
            let px = tile_idx * RGBA_BYTES;
            let [r, g, b] = state.surface_rgb[col];
            surface.pixels[px] = r;
            surface.pixels[px + 1] = g;
            surface.pixels[px + 2] = b;
            surface.pixels[px + 3] = OPAQUE_ALPHA;
        }
    }
}
