use thiserror::Error;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("file too short for Anvil header: got {actual} bytes, expected at least {expected}")]
    TruncatedHeader { actual: usize, expected: usize },

    #[error(
        "chunk slot {slot} references invalid sectors (offset={offset}, count={count}, file_len={file_len})"
    )]
    InvalidSectorRange {
        slot: usize,
        offset: u32,
        count: u8,
        file_len: usize,
    },

    #[error("chunk slot {slot} payload length {length} is invalid (allocated={allocated})")]
    InvalidPayloadLength {
        slot: usize,
        length: u32,
        allocated: usize,
    },

    #[error("unsupported compression type {0}")]
    UnsupportedCompression(u8),

    #[error("decompression failed: {0}")]
    Decompression(String),

    #[error("unexpected end of NBT stream")]
    UnexpectedEof,

    #[error("invalid NBT tag id {0}")]
    InvalidTagId(u8),

    #[error("unexpected NBT tag: expected {expected}, got {actual}")]
    UnexpectedTag { expected: u8, actual: u8 },

    #[error("invalid NBT length {0}")]
    InvalidLength(i32),

    #[error("invalid UTF-8 string in NBT")]
    InvalidString,

    #[error("NBT nesting depth exceeded limit of {0}")]
    MaxDepthExceeded(usize),

    #[error("trailing bytes in NBT stream: {0} bytes remaining")]
    TrailingBytes(usize),

    #[error("missing required NBT field '{0}'")]
    MissingField(&'static str),

    #[error("unsupported Minecraft DataVersion {actual} (minimum supported is {min_supported})")]
    UnsupportedVersion { actual: i32, min_supported: i32 },

    #[error("invalid block_states: {0}")]
    InvalidBlockStates(&'static str),

    #[error("invalid spawn position length: expected {expected}, got {actual}")]
    InvalidSpawnPos { expected: usize, actual: usize },

    #[error("chunk at slot {slot} has mismatched coords ({x_pos}, {z_pos})")]
    ChunkSlotMismatch { slot: usize, x_pos: i32, z_pos: i32 },
}
