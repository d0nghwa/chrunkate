use std::str;

use crate::error::CoreError;

pub const TAG_END: u8 = 0;
pub const TAG_BYTE: u8 = 1;
pub const TAG_SHORT: u8 = 2;
pub const TAG_INT: u8 = 3;
pub const TAG_LONG: u8 = 4;
pub const TAG_FLOAT: u8 = 5;
pub const TAG_DOUBLE: u8 = 6;
pub const TAG_BYTE_ARRAY: u8 = 7;
pub const TAG_STRING: u8 = 8;
pub const TAG_LIST: u8 = 9;
pub const TAG_COMPOUND: u8 = 10;
pub const TAG_INT_ARRAY: u8 = 11;
pub const TAG_LONG_ARRAY: u8 = 12;

pub const INT_BYTES: usize = 4;
pub const LONG_BYTES: usize = 8;

const BYTE_BYTES: usize = 1;
const SHORT_BYTES: usize = 2;
const FLOAT_BYTES: usize = 4;
const DOUBLE_BYTES: usize = 8;
const MAX_NESTING_DEPTH: usize = 512;

pub struct NbtCursor<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> NbtCursor<'a> {
    pub fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, pos: 0 }
    }

    pub fn assert_eof(&self) -> Result<(), CoreError> {
        let rem = self.bytes.len() - self.pos;
        if rem != 0 {
            return Err(CoreError::TrailingBytes(rem));
        }
        Ok(())
    }

    pub fn enter_root_compound(&mut self) -> Result<&'a str, CoreError> {
        let tag_id = self.read_u8()?;
        expect_tag(tag_id, TAG_COMPOUND)?;
        self.read_str()
    }

    pub fn next_compound_entry(&mut self) -> Result<Option<(u8, &'a str)>, CoreError> {
        let tag_id = self.read_u8()?;
        if tag_id == TAG_END {
            return Ok(None);
        }
        let name = self.read_str()?;
        Ok(Some((tag_id, name)))
    }

    pub fn read_bytes(&mut self, len: usize) -> Result<&'a [u8], CoreError> {
        let end = self.pos.checked_add(len).ok_or(CoreError::UnexpectedEof)?;
        if end > self.bytes.len() {
            return Err(CoreError::UnexpectedEof);
        }
        let slice = &self.bytes[self.pos..end];
        self.pos = end;
        Ok(slice)
    }

    pub fn read_u8(&mut self) -> Result<u8, CoreError> {
        Ok(self.read_bytes(BYTE_BYTES)?[0])
    }

    pub fn read_i8(&mut self) -> Result<i8, CoreError> {
        Ok(self.read_u8()? as i8)
    }

    pub fn read_u16(&mut self) -> Result<u16, CoreError> {
        let raw: [u8; SHORT_BYTES] = self.read_bytes(SHORT_BYTES)?.try_into().unwrap();
        Ok(u16::from_be_bytes(raw))
    }

    pub fn read_i32(&mut self) -> Result<i32, CoreError> {
        let raw: [u8; INT_BYTES] = self.read_bytes(INT_BYTES)?.try_into().unwrap();
        Ok(i32::from_be_bytes(raw))
    }

    pub fn read_i64(&mut self) -> Result<i64, CoreError> {
        let raw: [u8; LONG_BYTES] = self.read_bytes(LONG_BYTES)?.try_into().unwrap();
        Ok(i64::from_be_bytes(raw))
    }

    pub fn read_str(&mut self) -> Result<&'a str, CoreError> {
        let len = usize::from(self.read_u16()?);
        let raw = self.read_bytes(len)?;
        str::from_utf8(raw).map_err(|_| CoreError::InvalidString)
    }

    pub fn read_list_header(&mut self) -> Result<(u8, usize), CoreError> {
        let elem_type = self.read_u8()?;
        let raw_len = self.read_i32()?;
        if raw_len < 0 {
            return Err(CoreError::InvalidLength(raw_len));
        }
        if elem_type > TAG_LONG_ARRAY || (elem_type == TAG_END && raw_len > 0) {
            return Err(CoreError::InvalidTagId(elem_type));
        }
        Ok((elem_type, raw_len as usize))
    }

    pub fn read_int_array_bytes(&mut self) -> Result<&'a [u8], CoreError> {
        self.read_typed_array_bytes(INT_BYTES)
    }

    pub fn read_long_array_bytes(&mut self) -> Result<&'a [u8], CoreError> {
        self.read_typed_array_bytes(LONG_BYTES)
    }

    pub fn skip_payload(&mut self, tag_id: u8) -> Result<(), CoreError> {
        self.skip_payload_depth(tag_id, 0)
    }

    fn read_typed_array_bytes(&mut self, elem_bytes: usize) -> Result<&'a [u8], CoreError> {
        let count = self.read_non_negative_len()?;
        let total = count
            .checked_mul(elem_bytes)
            .ok_or(CoreError::UnexpectedEof)?;
        self.read_bytes(total)
    }

    fn read_non_negative_len(&mut self) -> Result<usize, CoreError> {
        let raw = self.read_i32()?;
        if raw < 0 {
            return Err(CoreError::InvalidLength(raw));
        }
        Ok(raw as usize)
    }

    fn skip_payload_depth(&mut self, tag_id: u8, depth: usize) -> Result<(), CoreError> {
        if depth >= MAX_NESTING_DEPTH {
            return Err(CoreError::MaxDepthExceeded(MAX_NESTING_DEPTH));
        }
        if let Some(size) = fixed_tag_size(tag_id) {
            self.read_bytes(size)?;
            return Ok(());
        }
        match tag_id {
            TAG_BYTE_ARRAY => {
                self.read_typed_array_bytes(BYTE_BYTES)?;
            }
            TAG_STRING => {
                let len = usize::from(self.read_u16()?);
                self.read_bytes(len)?;
            }
            TAG_LIST => self.skip_list(depth + 1)?,
            TAG_COMPOUND => self.skip_compound(depth + 1)?,
            TAG_INT_ARRAY => {
                self.read_typed_array_bytes(INT_BYTES)?;
            }
            TAG_LONG_ARRAY => {
                self.read_typed_array_bytes(LONG_BYTES)?;
            }
            _ => return Err(CoreError::InvalidTagId(tag_id)),
        }
        Ok(())
    }

    fn skip_list(&mut self, depth: usize) -> Result<(), CoreError> {
        let (elem_type, len) = self.read_list_header()?;
        if len == 0 {
            return Ok(());
        }
        if let Some(size) = fixed_tag_size(elem_type) {
            let total = len.checked_mul(size).ok_or(CoreError::UnexpectedEof)?;
            self.read_bytes(total)?;
            return Ok(());
        }
        for _ in 0..len {
            self.skip_payload_depth(elem_type, depth)?;
        }
        Ok(())
    }

    fn skip_compound(&mut self, depth: usize) -> Result<(), CoreError> {
        while let Some((child_tag, _)) = self.next_compound_entry()? {
            self.skip_payload_depth(child_tag, depth)?;
        }
        Ok(())
    }
}

pub fn expect_tag(actual: u8, expected: u8) -> Result<(), CoreError> {
    if actual != expected {
        return Err(CoreError::UnexpectedTag { expected, actual });
    }
    Ok(())
}

fn fixed_tag_size(tag_id: u8) -> Option<usize> {
    match tag_id {
        TAG_BYTE => Some(BYTE_BYTES),
        TAG_SHORT => Some(SHORT_BYTES),
        TAG_INT => Some(INT_BYTES),
        TAG_LONG => Some(LONG_BYTES),
        TAG_FLOAT => Some(FLOAT_BYTES),
        TAG_DOUBLE => Some(DOUBLE_BYTES),
        _ => None,
    }
}
