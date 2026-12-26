use crate::error::CoreError;
use crate::parse::mca::SlotHeader;
use crate::parse::nbt::{
    LONG_BYTES, NbtCursor, TAG_BYTE, TAG_COMPOUND, TAG_INT, TAG_LIST, TAG_LONG, TAG_LONG_ARRAY,
    TAG_STRING, expect_tag,
};

pub const CHUNK_WIDTH: usize = 16;
pub const SECTION_BLOCKS: usize = CHUNK_WIDTH * CHUNK_WIDTH * CHUNK_WIDTH;

pub const FLAG_EXISTS: u8 = 1 << 0;
pub const FLAG_EXTERNAL_MCC: u8 = 1 << 1;
pub const FLAG_FULL_STATUS: u8 = 1 << 2;

const STATUS_FULL: &str = "minecraft:full";
const MIN_PALETTE_BITS: usize = 4;
const BITS_PER_LONG: usize = 64;
const Y_STRIDE: usize = CHUNK_WIDTH * CHUNK_WIDTH;
const Z_STRIDE: usize = CHUNK_WIDTH;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ChunkMeta {
    pub flags: u8,
    pub data_version: u32,
    pub inhabited_ticks: u32,
    pub last_update: u32,
    pub byte_size: u32,
}

impl ChunkMeta {
    pub fn exists(&self) -> bool {
        (self.flags & FLAG_EXISTS) != 0
    }

    pub fn is_external(&self) -> bool {
        (self.flags & FLAG_EXTERNAL_MCC) != 0
    }

    pub fn is_full_status(&self) -> bool {
        (self.flags & FLAG_FULL_STATUS) != 0
    }

    pub fn external(header: &SlotHeader) -> Self {
        Self {
            flags: FLAG_EXISTS | FLAG_EXTERNAL_MCC,
            data_version: 0,
            inhabited_ticks: 0,
            last_update: header.timestamp,
            byte_size: header.byte_size(),
        }
    }
}

#[derive(Debug)]
pub struct SectionBlocks<'a> {
    pub y: i8,
    pub palette: Vec<&'a str>,
    pub data_be: Option<&'a [u8]>,
}

impl<'a> SectionBlocks<'a> {
    pub fn bits_per_entry(&self) -> usize {
        assert!(!self.palette.is_empty());
        let max_idx = self.palette.len() - 1;
        let needed = (usize::BITS - max_idx.leading_zeros()) as usize;
        needed.max(MIN_PALETTE_BITS)
    }

    pub fn palette_index_at(&self, x: usize, y: usize, z: usize) -> Result<usize, CoreError> {
        assert!(x < CHUNK_WIDTH && y < CHUNK_WIDTH && z < CHUNK_WIDTH);
        if self.palette.len() == 1 {
            return Ok(0);
        }
        let data = self.data_be.ok_or(CoreError::InvalidBlockStates(
            "missing data for multi-entry palette",
        ))?;
        let bits = self.bits_per_entry();
        let per_long = BITS_PER_LONG / bits;
        let block_idx = y * Y_STRIDE + z * Z_STRIDE + x;
        let raw_offset = (block_idx / per_long) * LONG_BYTES;
        let bit_offset = (block_idx % per_long) * bits;
        let raw: [u8; LONG_BYTES] = data[raw_offset..raw_offset + LONG_BYTES]
            .try_into()
            .unwrap();
        let word = u64::from_be_bytes(raw);
        let mask = (1u64 << bits) - 1;
        let palette_idx = ((word >> bit_offset) & mask) as usize;
        if palette_idx >= self.palette.len() {
            return Err(CoreError::InvalidBlockStates("palette index out of bounds"));
        }
        Ok(palette_idx)
    }

    pub fn block_at(&self, x: usize, y: usize, z: usize) -> Result<&'a str, CoreError> {
        let idx = self.palette_index_at(x, y, z)?;
        Ok(self.palette[idx])
    }

    fn validate(&self) -> Result<(), CoreError> {
        if self.palette.is_empty() {
            return Err(CoreError::InvalidBlockStates("empty palette"));
        }
        if self.palette.len() == 1 {
            if self.data_be.is_some() {
                return Err(CoreError::InvalidBlockStates(
                    "unexpected data for single-entry palette",
                ));
            }
            return Ok(());
        }
        let data = self.data_be.ok_or(CoreError::InvalidBlockStates(
            "missing data for multi-entry palette",
        ))?;
        let per_long = BITS_PER_LONG / self.bits_per_entry();
        let expected_bytes = SECTION_BLOCKS.div_ceil(per_long) * LONG_BYTES;
        if data.len() != expected_bytes {
            return Err(CoreError::InvalidBlockStates("data array length mismatch"));
        }
        Ok(())
    }
}

#[derive(Debug)]
pub struct ParsedChunk<'a> {
    pub x_pos: i32,
    pub y_pos: i32,
    pub z_pos: i32,
    pub meta: ChunkMeta,
    pub status: &'a str,
    pub world_last_update: i64,
    pub sections: Vec<SectionBlocks<'a>>,
}

#[derive(Default)]
struct RootFields<'a> {
    data_version: Option<i32>,
    x_pos: Option<i32>,
    y_pos: Option<i32>,
    z_pos: Option<i32>,
    inhabited_time: i64,
    world_last_update: i64,
    status: Option<&'a str>,
    sections: Vec<SectionBlocks<'a>>,
}

pub fn parse_chunk<'a>(
    nbt_bytes: &'a [u8],
    header: &SlotHeader,
) -> Result<ParsedChunk<'a>, CoreError> {
    parse_chunk_inner(nbt_bytes, header, true)
}

pub fn parse_chunk_meta(nbt_bytes: &[u8], header: &SlotHeader) -> Result<ChunkMeta, CoreError> {
    Ok(parse_chunk_inner(nbt_bytes, header, false)?.meta)
}

fn parse_chunk_inner<'a>(
    nbt_bytes: &'a [u8],
    header: &SlotHeader,
    read_sections: bool,
) -> Result<ParsedChunk<'a>, CoreError> {
    let mut fields = RootFields::default();
    let result = parse_root_and_finalize(nbt_bytes, header, read_sections, &mut fields);
    result.map_err(|err| CoreError::ChunkParse {
        slot: header.slot,
        data_version: fields.data_version.or_else(|| peek_data_version(nbt_bytes)),
        source: Box::new(err),
    })
}

fn parse_root_and_finalize<'a>(
    nbt_bytes: &'a [u8],
    header: &SlotHeader,
    read_sections: bool,
    fields: &mut RootFields<'a>,
) -> Result<ParsedChunk<'a>, CoreError> {
    let mut cursor = NbtCursor::new(nbt_bytes);
    cursor.enter_root_compound()?;
    while let Some((tag, key)) = cursor.next_compound_entry()? {
        read_root_field(&mut cursor, tag, key, read_sections, fields)?;
    }
    cursor.assert_eof()?;
    finalize_chunk(std::mem::take(fields), header)
}

fn peek_data_version(nbt_bytes: &[u8]) -> Option<i32> {
    let mut cursor = NbtCursor::new(nbt_bytes);
    cursor.enter_root_compound().ok()?;
    while let Some((tag, key)) = cursor.next_compound_entry().ok()? {
        if key == "DataVersion" && tag == TAG_INT {
            return cursor.read_i32().ok();
        }
        cursor.skip_payload(tag).ok()?;
    }
    None
}

fn read_root_field<'a>(
    cursor: &mut NbtCursor<'a>,
    tag: u8,
    key: &str,
    read_sections: bool,
    out: &mut RootFields<'a>,
) -> Result<(), CoreError> {
    match key {
        "DataVersion" => {
            expect_tag(tag, TAG_INT)?;
            out.data_version = Some(cursor.read_i32()?);
        }
        "xPos" => {
            expect_tag(tag, TAG_INT)?;
            out.x_pos = Some(cursor.read_i32()?);
        }
        "yPos" => {
            expect_tag(tag, TAG_INT)?;
            out.y_pos = Some(cursor.read_i32()?);
        }
        "zPos" => {
            expect_tag(tag, TAG_INT)?;
            out.z_pos = Some(cursor.read_i32()?);
        }
        "InhabitedTime" => {
            expect_tag(tag, TAG_LONG)?;
            out.inhabited_time = cursor.read_i64()?;
        }
        "LastUpdate" => {
            expect_tag(tag, TAG_LONG)?;
            out.world_last_update = cursor.read_i64()?;
        }
        "status" | "Status" => {
            expect_tag(tag, TAG_STRING)?;
            out.status = Some(cursor.read_str()?);
        }
        "sections" if read_sections => {
            expect_tag(tag, TAG_LIST)?;
            out.sections = read_sections_list(cursor)?;
        }
        _ => cursor.skip_payload(tag)?,
    }
    Ok(())
}

fn finalize_chunk<'a>(
    fields: RootFields<'a>,
    header: &SlotHeader,
) -> Result<ParsedChunk<'a>, CoreError> {
    let data_version = fields
        .data_version
        .ok_or(CoreError::MissingField("DataVersion"))?;
    let data_version_u32 =
        u32::try_from(data_version).map_err(|_| CoreError::InvalidLength(data_version))?;
    let status = fields.status.ok_or(CoreError::MissingField("status"))?;
    let x_pos = fields.x_pos.ok_or(CoreError::MissingField("xPos"))?;
    let y_pos = fields.y_pos.ok_or(CoreError::MissingField("yPos"))?;
    let z_pos = fields.z_pos.ok_or(CoreError::MissingField("zPos"))?;
    let full_flag = if status == STATUS_FULL {
        FLAG_FULL_STATUS
    } else {
        0
    };
    let inhabited_ticks = u32::try_from(fields.inhabited_time.max(0)).unwrap_or(u32::MAX);
    let meta = ChunkMeta {
        flags: FLAG_EXISTS | full_flag,
        data_version: data_version_u32,
        inhabited_ticks,
        last_update: header.timestamp,
        byte_size: header.byte_size(),
    };
    Ok(ParsedChunk {
        x_pos,
        y_pos,
        z_pos,
        meta,
        status,
        world_last_update: fields.world_last_update,
        sections: fields.sections,
    })
}

fn read_sections_list<'a>(cursor: &mut NbtCursor<'a>) -> Result<Vec<SectionBlocks<'a>>, CoreError> {
    let (elem_type, len) = cursor.read_list_header()?;
    if len == 0 {
        return Ok(Vec::new());
    }
    expect_tag(elem_type, TAG_COMPOUND)?;
    let mut sections = Vec::with_capacity(len);
    for _ in 0..len {
        if let Some(section) = read_section(cursor)? {
            sections.push(section);
        }
    }
    Ok(sections)
}

fn read_section<'a>(cursor: &mut NbtCursor<'a>) -> Result<Option<SectionBlocks<'a>>, CoreError> {
    let mut y: Option<i8> = None;
    let mut block_states: Option<(Vec<&'a str>, Option<&'a [u8]>)> = None;
    while let Some((tag, key)) = cursor.next_compound_entry()? {
        match key {
            "Y" => {
                expect_tag(tag, TAG_BYTE)?;
                y = Some(cursor.read_i8()?);
            }
            "block_states" => {
                expect_tag(tag, TAG_COMPOUND)?;
                block_states = Some(read_block_states(cursor)?);
            }
            _ => cursor.skip_payload(tag)?,
        }
    }
    let y = y.ok_or(CoreError::MissingField("sections[].Y"))?;
    let Some((palette, data_be)) = block_states else {
        return Ok(None);
    };
    let section = SectionBlocks {
        y,
        palette,
        data_be,
    };
    section.validate()?;
    Ok(Some(section))
}

fn read_block_states<'a>(
    cursor: &mut NbtCursor<'a>,
) -> Result<(Vec<&'a str>, Option<&'a [u8]>), CoreError> {
    let mut palette: Option<Vec<&'a str>> = None;
    let mut data_be: Option<&'a [u8]> = None;
    while let Some((tag, key)) = cursor.next_compound_entry()? {
        match key {
            "palette" => {
                expect_tag(tag, TAG_LIST)?;
                palette = Some(read_palette(cursor)?);
            }
            "data" => {
                expect_tag(tag, TAG_LONG_ARRAY)?;
                data_be = Some(cursor.read_long_array_bytes()?);
            }
            _ => cursor.skip_payload(tag)?,
        }
    }
    let palette = palette.ok_or(CoreError::MissingField("block_states.palette"))?;
    Ok((palette, data_be))
}

fn read_palette<'a>(cursor: &mut NbtCursor<'a>) -> Result<Vec<&'a str>, CoreError> {
    let (elem_type, len) = cursor.read_list_header()?;
    if len == 0 {
        return Err(CoreError::InvalidBlockStates("empty palette"));
    }
    let mut entries = Vec::with_capacity(len);
    match elem_type {
        TAG_STRING => {
            for _ in 0..len {
                entries.push(cursor.read_str()?);
            }
        }
        TAG_COMPOUND => {
            for _ in 0..len {
                entries.push(read_compound_palette_entry(cursor)?);
            }
        }
        _ => {
            return Err(CoreError::InvalidBlockStates(
                "unsupported palette element type",
            ));
        }
    }
    Ok(entries)
}

fn read_compound_palette_entry<'a>(cursor: &mut NbtCursor<'a>) -> Result<&'a str, CoreError> {
    let mut block_id: Option<&'a str> = None;
    while let Some((tag, key)) = cursor.next_compound_entry()? {
        match key {
            "" | "id" | "Name" => {
                expect_tag(tag, TAG_STRING)?;
                block_id = Some(cursor.read_str()?);
            }
            _ => cursor.skip_payload(tag)?,
        }
    }
    block_id.ok_or(CoreError::InvalidBlockStates(
        "palette compound missing block id",
    ))
}
