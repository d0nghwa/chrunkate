use crate::error::CoreError;
use crate::parse::mca::{COMPRESSION_GZIP, decompress_payload};
use crate::parse::nbt::{
    INT_BYTES, NbtCursor, TAG_COMPOUND, TAG_INT, TAG_INT_ARRAY, TAG_LIST, TAG_LONG, TAG_STRING,
    expect_tag,
};

const SPAWN_COORDS_LEN: usize = 3;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpawnPoint {
    pub pos: [i32; SPAWN_COORDS_LEN],
    pub dimension: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LevelInfo {
    pub level_name: String,
    pub data_version: i32,
    pub version_name: String,
    pub spawn: SpawnPoint,
    pub version_history: Vec<i32>,
    pub last_played: Option<i64>,
}

#[derive(Default)]
struct LevelFields {
    level_name: Option<String>,
    data_version: Option<i32>,
    version_name: Option<String>,
    spawn: Option<SpawnPoint>,
    version_history: Vec<i32>,
    last_played: Option<i64>,
}

pub fn parse_level_dat(gzip_bytes: &[u8]) -> Result<LevelInfo, CoreError> {
    let mut nbt = Vec::new();
    decompress_payload(COMPRESSION_GZIP, gzip_bytes, &mut nbt)?;
    let mut observed_version: Option<i32> = None;
    parse_level_nbt(&nbt, &mut observed_version).map_err(|err| CoreError::LevelParse {
        data_version: observed_version.or_else(|| peek_level_data_version(&nbt)),
        source: Box::new(err),
    })
}

fn parse_level_nbt(nbt: &[u8], observed_version: &mut Option<i32>) -> Result<LevelInfo, CoreError> {
    let mut cursor = NbtCursor::new(nbt);
    cursor.enter_root_compound()?;
    let mut parsed: Option<LevelInfo> = None;
    while let Some((tag, key)) = cursor.next_compound_entry()? {
        if key == "Data" {
            expect_tag(tag, TAG_COMPOUND)?;
            parsed = Some(read_data_compound(&mut cursor, observed_version)?);
        } else {
            cursor.skip_payload(tag)?;
        }
    }
    cursor.assert_eof()?;
    parsed.ok_or(CoreError::MissingField("Data"))
}

fn read_data_compound(
    cursor: &mut NbtCursor<'_>,
    observed_version: &mut Option<i32>,
) -> Result<LevelInfo, CoreError> {
    let mut fields = LevelFields::default();
    while let Some((tag, key)) = cursor.next_compound_entry()? {
        match key {
            "LevelName" => {
                expect_tag(tag, TAG_STRING)?;
                fields.level_name = Some(cursor.read_str()?.to_owned());
            }
            "DataVersion" => {
                expect_tag(tag, TAG_INT)?;
                let dv = cursor.read_i32()?;
                fields.data_version = Some(dv);
                *observed_version = Some(dv);
            }
            "Version" => {
                expect_tag(tag, TAG_COMPOUND)?;
                fields.version_name = Some(read_version_name(cursor)?);
            }
            "spawn" => {
                expect_tag(tag, TAG_COMPOUND)?;
                fields.spawn = Some(read_spawn_compound(cursor)?);
            }
            "version_history" => {
                expect_tag(tag, TAG_LIST)?;
                fields.version_history = read_int_list(cursor)?;
            }
            "LastPlayed" => {
                expect_tag(tag, TAG_LONG)?;
                fields.last_played = Some(cursor.read_i64()?);
            }
            _ => cursor.skip_payload(tag)?,
        }
    }
    finalize_level(fields)
}

fn finalize_level(fields: LevelFields) -> Result<LevelInfo, CoreError> {
    let data_version = fields
        .data_version
        .ok_or(CoreError::MissingField("Data.DataVersion"))?;
    Ok(LevelInfo {
        level_name: fields
            .level_name
            .ok_or(CoreError::MissingField("Data.LevelName"))?,
        data_version,
        version_name: fields
            .version_name
            .ok_or(CoreError::MissingField("Data.Version.Name"))?,
        spawn: fields.spawn.ok_or(CoreError::MissingField("Data.spawn"))?,
        version_history: fields.version_history,
        last_played: fields.last_played,
    })
}

fn peek_level_data_version(nbt: &[u8]) -> Option<i32> {
    let mut cursor = NbtCursor::new(nbt);
    cursor.enter_root_compound().ok()?;
    while let Some((tag, key)) = cursor.next_compound_entry().ok()? {
        if key != "Data" {
            cursor.skip_payload(tag).ok()?;
            continue;
        }
        if tag != TAG_COMPOUND {
            return None;
        }
        while let Some((inner_tag, inner_key)) = cursor.next_compound_entry().ok()? {
            if inner_key == "DataVersion" && inner_tag == TAG_INT {
                return cursor.read_i32().ok();
            }
            cursor.skip_payload(inner_tag).ok()?;
        }
    }
    None
}

fn read_version_name(cursor: &mut NbtCursor<'_>) -> Result<String, CoreError> {
    let mut name: Option<String> = None;
    while let Some((tag, key)) = cursor.next_compound_entry()? {
        if key == "Name" {
            expect_tag(tag, TAG_STRING)?;
            name = Some(cursor.read_str()?.to_owned());
        } else {
            cursor.skip_payload(tag)?;
        }
    }
    name.ok_or(CoreError::MissingField("Data.Version.Name"))
}

fn read_spawn_compound(cursor: &mut NbtCursor<'_>) -> Result<SpawnPoint, CoreError> {
    let mut pos: Option<[i32; SPAWN_COORDS_LEN]> = None;
    let mut dimension: Option<String> = None;
    while let Some((tag, key)) = cursor.next_compound_entry()? {
        match key {
            "pos" => {
                expect_tag(tag, TAG_INT_ARRAY)?;
                pos = Some(read_spawn_pos(cursor)?);
            }
            "dimension" => {
                expect_tag(tag, TAG_STRING)?;
                dimension = Some(cursor.read_str()?.to_owned());
            }
            _ => cursor.skip_payload(tag)?,
        }
    }
    Ok(SpawnPoint {
        pos: pos.ok_or(CoreError::MissingField("Data.spawn.pos"))?,
        dimension: dimension.ok_or(CoreError::MissingField("Data.spawn.dimension"))?,
    })
}

fn read_spawn_pos(cursor: &mut NbtCursor<'_>) -> Result<[i32; SPAWN_COORDS_LEN], CoreError> {
    let raw = cursor.read_int_array_bytes()?;
    let count = raw.len() / INT_BYTES;
    if count != SPAWN_COORDS_LEN {
        return Err(CoreError::InvalidSpawnPos {
            expected: SPAWN_COORDS_LEN,
            actual: count,
        });
    }
    let mut pos = [0i32; SPAWN_COORDS_LEN];
    for (i, slot) in pos.iter_mut().enumerate() {
        let start = i * INT_BYTES;
        let bytes: [u8; INT_BYTES] = raw[start..start + INT_BYTES].try_into().unwrap();
        *slot = i32::from_be_bytes(bytes);
    }
    Ok(pos)
}

fn read_int_list(cursor: &mut NbtCursor<'_>) -> Result<Vec<i32>, CoreError> {
    let (elem_type, len) = cursor.read_list_header()?;
    if len == 0 {
        return Ok(Vec::new());
    }
    expect_tag(elem_type, TAG_INT)?;
    let mut values = Vec::with_capacity(len);
    for _ in 0..len {
        values.push(cursor.read_i32()?);
    }
    Ok(values)
}
