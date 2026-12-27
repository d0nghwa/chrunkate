use crate::error::CoreError;
use crate::map::palette::{BlockKind, BlockVisual, RGB_BEDROCK, classify_block, tint_water};
use crate::map::{
    REGION_CHUNKS_SIDE, RGBA_BYTES, RenderMode, SHADE_DIVISOR, SHADE_LOWEST_SCALE, TILE_BYTES,
    TILE_PIXELS, TILE_WIDTH,
};
use crate::parse::{CHUNK_WIDTH, ParsedChunk, SectionBlocks};

pub const UNSET_HEIGHT: i16 = i16::MIN;

const CHUNK_COLUMNS: usize = CHUNK_WIDTH * CHUNK_WIDTH;
const TOP_LOCAL_Y: i16 = (CHUNK_WIDTH - 1) as i16;
const OPAQUE_ALPHA: u8 = 255;
const NETHER_CEILING_SECTION_Y: i8 = 7;
const NETHER_MIN_CAVERN_AIR: u8 = 3;

pub(crate) struct SurfaceBuffers {
    pub pixels: Vec<u8>,
    pub heights: Vec<i16>,
    pub skip_shading: Vec<bool>,
}

impl SurfaceBuffers {
    pub fn new() -> Self {
        Self {
            pixels: vec![0u8; TILE_BYTES],
            heights: vec![UNSET_HEIGHT; TILE_PIXELS],
            skip_shading: vec![false; TILE_PIXELS],
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CeilingPhase {
    Normal,
    SkippingSolid,
    InCavern,
}

struct ColumnState {
    resolved: [bool; CHUNK_COLUMNS],
    water_surface_y: [i16; CHUNK_COLUMNS],
    water_depth: [u8; CHUNK_COLUMNS],
    surface_y: [i16; CHUNK_COLUMNS],
    surface_rgb: [[u8; 3]; CHUNK_COLUMNS],
    ceiling_phase: [CeilingPhase; CHUNK_COLUMNS],
    air_run: [u8; CHUNK_COLUMNS],
    wall_rgb: [Option<[u8; 3]>; CHUNK_COLUMNS],
    is_cutaway: [bool; CHUNK_COLUMNS],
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
            ceiling_phase: [CeilingPhase::Normal; CHUNK_COLUMNS],
            air_run: [0; CHUNK_COLUMNS],
            wall_rgb: [None; CHUNK_COLUMNS],
            is_cutaway: [false; CHUNK_COLUMNS],
            remaining: CHUNK_COLUMNS,
        }
    }

    fn apply_block(&mut self, col: usize, world_y: i16, visual: BlockVisual, ceiling_skip: bool) {
        if ceiling_skip {
            if self.ceiling_phase[col] == CeilingPhase::Normal {
                self.ceiling_phase[col] = CeilingPhase::SkippingSolid;
            }
            if self.ceiling_phase[col] == CeilingPhase::SkippingSolid {
                self.apply_ceiling_skip(col, visual);
                return;
            }
        }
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
                self.resolve_solid(col, world_y, visual.rgb);
            }
        }
    }

    fn apply_ceiling_skip(&mut self, col: usize, visual: BlockVisual) {
        match visual.kind {
            BlockKind::Air => {
                self.air_run[col] = self.air_run[col].saturating_add(1);
                if self.air_run[col] >= NETHER_MIN_CAVERN_AIR {
                    self.ceiling_phase[col] = CeilingPhase::InCavern;
                }
            }
            BlockKind::Solid => {
                self.air_run[col] = 0;
                self.record_wall_rgb(col, visual.rgb);
            }
            BlockKind::Water => {
                self.air_run[col] = 0;
            }
        }
    }

    fn record_wall_rgb(&mut self, col: usize, rgb: [u8; 3]) {
        if self.wall_rgb[col].is_none() || self.wall_rgb[col] == Some(RGB_BEDROCK) {
            self.wall_rgb[col] = Some(rgb);
        }
    }

    fn resolve_solid(&mut self, col: usize, world_y: i16, rgb: [u8; 3]) {
        self.surface_y[col] = world_y;
        self.surface_rgb[col] = rgb;
        self.resolved[col] = true;
        self.remaining -= 1;
    }

    fn fill_uniform_solid(&mut self, top_world_y: i16, rgb: [u8; 3], ceiling_skip: bool) {
        for col in 0..CHUNK_COLUMNS {
            if self.resolved[col] {
                continue;
            }
            if ceiling_skip && self.ceiling_phase[col] != CeilingPhase::InCavern {
                self.ceiling_phase[col] = CeilingPhase::SkippingSolid;
                self.air_run[col] = 0;
                self.record_wall_rgb(col, rgb);
                continue;
            }
            if self.water_surface_y[col] != UNSET_HEIGHT {
                self.finalize_water(col);
            } else {
                self.resolve_solid(col, top_world_y, rgb);
            }
        }
    }

    fn scan_uniform_water(&mut self, top_world_y: i16, depth_add: u8, ceiling_skip: bool) {
        for col in 0..CHUNK_COLUMNS {
            if self.resolved[col] {
                continue;
            }
            if ceiling_skip && self.ceiling_phase[col] != CeilingPhase::InCavern {
                self.ceiling_phase[col] = CeilingPhase::SkippingSolid;
                self.air_run[col] = 0;
                continue;
            }
            if self.water_surface_y[col] == UNSET_HEIGHT {
                self.water_surface_y[col] = top_world_y;
                self.surface_y[col] = top_world_y;
            }
            self.water_depth[col] = self.water_depth[col].saturating_add(depth_add);
        }
    }

    fn advance_ceiling_air_gap(&mut self) {
        self.finalize_open_water();
        for col in 0..CHUNK_COLUMNS {
            if !self.resolved[col] && self.ceiling_phase[col] != CeilingPhase::InCavern {
                self.ceiling_phase[col] = CeilingPhase::InCavern;
                self.air_run[col] = NETHER_MIN_CAVERN_AIR;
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

    fn finalize_nether_walls(&mut self) {
        for col in 0..CHUNK_COLUMNS {
            if self.resolved[col] {
                continue;
            }
            if let Some(rgb) = self.wall_rgb[col] {
                self.is_cutaway[col] = true;
                self.resolve_solid(col, 0, darken_wall(rgb));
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
    mode: RenderMode,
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
        let Some(top_local_y) = section_top_local_y(section.y, mode) else {
            continue;
        };
        handle_section_gap(prev_section_y, section.y, mode, &mut state);
        let ceiling_skip = mode == RenderMode::NetherAuto && section.y <= NETHER_CEILING_SECTION_Y;
        if ceiling_skip && prev_section_y.is_some_and(|py| py > NETHER_CEILING_SECTION_Y) {
            state.finalize_open_water();
        }
        scan_section(section, top_local_y, ceiling_skip, &mut state)?;
        prev_section_y = Some(section.y);
    }

    state.finalize_open_water();
    if mode == RenderMode::NetherAuto {
        state.finalize_nether_walls();
    }
    blit_chunk(slot, &state, surface);
    Ok(())
}

fn section_top_local_y(section_y: i8, mode: RenderMode) -> Option<usize> {
    let base_y = i16::from(section_y) * CHUNK_WIDTH as i16;
    match mode {
        RenderMode::TopDown | RenderMode::NetherAuto => Some(TOP_LOCAL_Y as usize),
        RenderMode::MaxY(max_y) => {
            if base_y > max_y {
                return None;
            }
            Some((max_y - base_y).min(TOP_LOCAL_Y) as usize)
        }
    }
}

fn handle_section_gap(
    prev_section_y: Option<i8>,
    section_y: i8,
    mode: RenderMode,
    state: &mut ColumnState,
) {
    if let Some(prev_y) = prev_section_y
        && i16::from(prev_y) - i16::from(section_y) > 1
    {
        state.finalize_open_water();
        if mode == RenderMode::NetherAuto && section_y < NETHER_CEILING_SECTION_Y {
            state.advance_ceiling_air_gap();
        }
    } else if prev_section_y.is_none()
        && mode == RenderMode::NetherAuto
        && section_y < NETHER_CEILING_SECTION_Y
    {
        state.advance_ceiling_air_gap();
    }
}

fn scan_section(
    section: &SectionBlocks<'_>,
    top_local_y: usize,
    ceiling_skip: bool,
    state: &mut ColumnState,
) -> Result<(), CoreError> {
    let visuals: Vec<BlockVisual> = section
        .palette
        .iter()
        .map(|id| classify_block(id))
        .collect();
    let base_y = i16::from(section.y) * CHUNK_WIDTH as i16;
    if visuals.len() == 1 {
        return scan_uniform_section(base_y, top_local_y, visuals[0], ceiling_skip, state);
    }
    for local_y in (0..=top_local_y).rev() {
        if state.remaining == 0 {
            break;
        }
        let world_y = base_y + local_y as i16;
        scan_layer(section, local_y, world_y, &visuals, ceiling_skip, state)?;
    }
    Ok(())
}

fn scan_uniform_section(
    base_y: i16,
    top_local_y: usize,
    visual: BlockVisual,
    ceiling_skip: bool,
    state: &mut ColumnState,
) -> Result<(), CoreError> {
    let top_world_y = base_y + top_local_y as i16;
    let layer_count = (top_local_y + 1) as u8;
    match visual.kind {
        BlockKind::Air => {
            if ceiling_skip {
                state.advance_ceiling_air_gap();
            } else {
                state.finalize_open_water();
            }
        }
        BlockKind::Solid => state.fill_uniform_solid(top_world_y, visual.rgb, ceiling_skip),
        BlockKind::Water => state.scan_uniform_water(top_world_y, layer_count, ceiling_skip),
    }
    Ok(())
}

fn scan_layer(
    section: &SectionBlocks<'_>,
    local_y: usize,
    world_y: i16,
    visuals: &[BlockVisual],
    ceiling_skip: bool,
    state: &mut ColumnState,
) -> Result<(), CoreError> {
    for local_z in 0..CHUNK_WIDTH {
        for local_x in 0..CHUNK_WIDTH {
            let col = local_z * CHUNK_WIDTH + local_x;
            if state.resolved[col] {
                continue;
            }
            let palette_idx = section.palette_index_at(local_x, local_y, local_z)?;
            state.apply_block(col, world_y, visuals[palette_idx], ceiling_skip);
        }
    }
    Ok(())
}

fn darken_wall(rgb: [u8; 3]) -> [u8; 3] {
    [
        ((u32::from(rgb[0]) * SHADE_LOWEST_SCALE) / SHADE_DIVISOR) as u8,
        ((u32::from(rgb[1]) * SHADE_LOWEST_SCALE) / SHADE_DIVISOR) as u8,
        ((u32::from(rgb[2]) * SHADE_LOWEST_SCALE) / SHADE_DIVISOR) as u8,
    ]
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
            surface.heights[tile_idx] = if state.is_cutaway[col] {
                UNSET_HEIGHT
            } else {
                state.surface_y[col]
            };
            surface.skip_shading[tile_idx] =
                state.is_cutaway[col] || state.water_surface_y[col] != UNSET_HEIGHT;
            let px = tile_idx * RGBA_BYTES;
            let [r, g, b] = state.surface_rgb[col];
            surface.pixels[px] = r;
            surface.pixels[px + 1] = g;
            surface.pixels[px + 2] = b;
            surface.pixels[px + 3] = OPAQUE_ALPHA;
        }
    }
}
