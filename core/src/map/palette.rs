const MINECRAFT_NAMESPACE: &str = "minecraft:";

const RGB_GRASS: [u8; 3] = [127, 178, 56];
const RGB_DIRT: [u8; 3] = [151, 109, 77];
const RGB_PODZOL: [u8; 3] = [129, 86, 49];
const RGB_MYCELIUM: [u8; 3] = [111, 98, 114];
const RGB_SAND: [u8; 3] = [247, 233, 163];
const RGB_RED_SAND: [u8; 3] = [216, 127, 51];
const RGB_STONE: [u8; 3] = [112, 112, 112];
const RGB_DEEPSLATE: [u8; 3] = [100, 100, 100];
const RGB_GRAVEL: [u8; 3] = [132, 130, 130];
const RGB_CLAY: [u8; 3] = [164, 168, 184];
const RGB_BEDROCK: [u8; 3] = [84, 84, 84];
const RGB_SNOW: [u8; 3] = [255, 255, 255];
const RGB_ICE: [u8; 3] = [160, 160, 255];
const RGB_WATER: [u8; 3] = [64, 64, 255];
const RGB_LAVA: [u8; 3] = [255, 102, 0];
const RGB_FOLIAGE: [u8; 3] = [0, 124, 0];
const RGB_SPRUCE_LEAVES: [u8; 3] = [74, 114, 74];
const RGB_BIRCH_LEAVES: [u8; 3] = [114, 152, 82];
const RGB_CHERRY_LEAVES: [u8; 3] = [242, 176, 198];
const RGB_WOOD_OAK: [u8; 3] = [143, 119, 72];
const RGB_WOOD_SPRUCE: [u8; 3] = [115, 85, 49];
const RGB_WOOD_BIRCH: [u8; 3] = [215, 203, 141];
const RGB_WOOD_JUNGLE: [u8; 3] = [160, 115, 80];
const RGB_WOOD_ACACIA: [u8; 3] = [168, 90, 50];
const RGB_WOOD_DARK_OAK: [u8; 3] = [66, 43, 20];
const RGB_WOOD_MANGROVE: [u8; 3] = [118, 54, 49];
const RGB_WOOD_CHERRY: [u8; 3] = [226, 178, 172];
const RGB_WOOD_BAMBOO: [u8; 3] = [209, 185, 87];
const RGB_WOOD_CRIMSON: [u8; 3] = [148, 63, 97];
const RGB_WOOD_WARPED: [u8; 3] = [58, 142, 140];
const RGB_WOOD_PALE: [u8; 3] = [218, 212, 206];
const RGB_BRICK: [u8; 3] = [153, 51, 51];
const RGB_TERRACOTTA: [u8; 3] = [152, 94, 68];
const RGB_GOLD: [u8; 3] = [250, 238, 77];
const RGB_IRON: [u8; 3] = [167, 167, 167];
const RGB_DIAMOND: [u8; 3] = [92, 219, 213];
const RGB_EMERALD: [u8; 3] = [0, 217, 58];
const RGB_COPPER: [u8; 3] = [192, 107, 79];
const RGB_OBSIDIAN: [u8; 3] = [25, 25, 25];
const RGB_END_STONE: [u8; 3] = [219, 222, 158];
const RGB_NETHERRACK: [u8; 3] = [112, 2, 0];
const RGB_SOUL_SAND: [u8; 3] = [81, 62, 50];
const RGB_QUARTZ: [u8; 3] = [255, 252, 245];
const RGB_PATH: [u8; 3] = [184, 155, 92];
const RGB_CROPS: [u8; 3] = [182, 164, 62];
const RGB_PRISMARINE: [u8; 3] = [99, 171, 158];
const RGB_SCULK: [u8; 3] = [12, 42, 48];
const RGB_UNKNOWN: [u8; 3] = [136, 136, 136];

const DYE_WHITE: [u8; 3] = [255, 255, 255];
const DYE_ORANGE: [u8; 3] = [216, 127, 51];
const DYE_MAGENTA: [u8; 3] = [178, 76, 216];
const DYE_LIGHT_BLUE: [u8; 3] = [102, 153, 216];
const DYE_YELLOW: [u8; 3] = [229, 229, 51];
const DYE_LIME: [u8; 3] = [127, 204, 25];
const DYE_PINK: [u8; 3] = [242, 127, 165];
const DYE_GRAY: [u8; 3] = [76, 76, 76];
const DYE_LIGHT_GRAY: [u8; 3] = [153, 153, 153];
const DYE_CYAN: [u8; 3] = [76, 127, 153];
const DYE_PURPLE: [u8; 3] = [127, 63, 178];
const DYE_BLUE: [u8; 3] = [51, 76, 178];
const DYE_BROWN: [u8; 3] = [102, 76, 51];
const DYE_GREEN: [u8; 3] = [102, 127, 51];
const DYE_RED: [u8; 3] = [153, 51, 51];
const DYE_BLACK: [u8; 3] = [25, 25, 25];

const WATER_SHALLOW_RGB: [u8; 3] = [78, 122, 232];
const WATER_MEDIUM_RGB: [u8; 3] = [54, 88, 208];
const WATER_DEEP_RGB: [u8; 3] = [36, 58, 168];
const WATER_SHALLOW_MAX_DEPTH: u8 = 2;
const WATER_MEDIUM_MAX_DEPTH: u8 = 6;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BlockKind {
    Air,
    Water,
    Solid,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BlockVisual {
    pub rgb: [u8; 3],
    pub kind: BlockKind,
}

impl BlockVisual {
    pub const fn air() -> Self {
        Self {
            rgb: [0, 0, 0],
            kind: BlockKind::Air,
        }
    }

    pub const fn water() -> Self {
        Self {
            rgb: RGB_WATER,
            kind: BlockKind::Water,
        }
    }

    pub const fn solid(rgb: [u8; 3]) -> Self {
        Self {
            rgb,
            kind: BlockKind::Solid,
        }
    }
}

pub fn classify_block(block_id: &str) -> BlockVisual {
    let id = block_id
        .strip_prefix(MINECRAFT_NAMESPACE)
        .unwrap_or(block_id);
    if is_invisible(id) {
        return BlockVisual::air();
    }
    if is_water(id) {
        return BlockVisual::water();
    }
    if let Some(rgb) = exact_block_rgb(id) {
        return BlockVisual::solid(rgb);
    }
    BlockVisual::solid(family_block_rgb(id))
}

pub fn tint_water(depth: u8) -> [u8; 3] {
    if depth <= WATER_SHALLOW_MAX_DEPTH {
        return WATER_SHALLOW_RGB;
    }
    if depth <= WATER_MEDIUM_MAX_DEPTH {
        return WATER_MEDIUM_RGB;
    }
    WATER_DEEP_RGB
}

fn is_invisible(id: &str) -> bool {
    matches!(
        id,
        "air"
            | "cave_air"
            | "void_air"
            | "barrier"
            | "light"
            | "structure_void"
            | "glass"
            | "glass_pane"
            | "short_grass"
            | "tall_grass"
            | "fern"
            | "large_fern"
            | "dead_bush"
            | "vine"
            | "torch"
            | "wall_torch"
            | "soul_torch"
            | "soul_wall_torch"
            | "redstone_torch"
            | "redstone_wall_torch"
    )
}

fn is_water(id: &str) -> bool {
    matches!(
        id,
        "water" | "bubble_column" | "kelp" | "kelp_plant" | "seagrass" | "tall_seagrass"
    )
}

fn exact_block_rgb(id: &str) -> Option<[u8; 3]> {
    let rgb = match id {
        "grass_block" | "moss_block" | "moss_carpet" | "slime_block" => RGB_GRASS,
        "dirt" | "coarse_dirt" | "rooted_dirt" | "farmland" | "mud" => RGB_DIRT,
        "podzol" => RGB_PODZOL,
        "mycelium" => RGB_MYCELIUM,
        "dirt_path" => RGB_PATH,
        "sand" | "sandstone" | "smooth_sandstone" | "chiseled_sandstone" => RGB_SAND,
        "red_sand" | "red_sandstone" | "smooth_red_sandstone" => RGB_RED_SAND,
        "stone" | "cobblestone" | "andesite" | "granite" | "diorite" | "tuff" => RGB_STONE,
        "deepslate" | "cobbled_deepslate" | "basalt" | "polished_basalt" => RGB_DEEPSLATE,
        "gravel" => RGB_GRAVEL,
        "clay" => RGB_CLAY,
        "bedrock" => RGB_BEDROCK,
        "snow" | "snow_block" | "powder_snow" | "calcite" => RGB_SNOW,
        "ice" | "packed_ice" | "blue_ice" | "frosted_ice" => RGB_ICE,
        "lava" | "magma_block" => RGB_LAVA,
        "spruce_leaves" => RGB_SPRUCE_LEAVES,
        "birch_leaves" => RGB_BIRCH_LEAVES,
        "cherry_leaves" => RGB_CHERRY_LEAVES,
        "obsidian" | "crying_obsidian" | "coal_block" => RGB_OBSIDIAN,
        "end_stone" | "end_stone_bricks" => RGB_END_STONE,
        "netherrack" | "nether_bricks" => RGB_NETHERRACK,
        "soul_sand" | "soul_soil" => RGB_SOUL_SAND,
        "bricks" | "brick_stairs" | "brick_slab" => RGB_BRICK,
        "terracotta" => RGB_TERRACOTTA,
        "gold_block" | "raw_gold_block" | "hay_block" => RGB_GOLD,
        "iron_block" | "raw_iron_block" | "anvil" => RGB_IRON,
        "diamond_block" => RGB_DIAMOND,
        "emerald_block" => RGB_EMERALD,
        "wheat" | "carrots" | "potatoes" | "beetroots" => RGB_CROPS,
        "crafting_table" | "chest" | "trapped_chest" | "barrel" | "bookshelf"
        | "cartography_table" | "fletching_table" | "composter" | "lectern" => RGB_WOOD_OAK,
        _ => return None,
    };
    Some(rgb)
}

fn family_block_rgb(id: &str) -> [u8; 3] {
    if id.ends_with("_leaves") || id.ends_with("_sapling") {
        return RGB_FOLIAGE;
    }
    if let Some(rgb) = dye_prefix_rgb(id) {
        return rgb;
    }
    if let Some(rgb) = wood_prefix_rgb(id) {
        return rgb;
    }
    if id.contains("deepslate") {
        return RGB_DEEPSLATE;
    }
    if id.contains("sandstone") {
        return RGB_SAND;
    }
    if id.contains("quartz") {
        return RGB_QUARTZ;
    }
    if id.contains("copper") {
        return RGB_COPPER;
    }
    if id.contains("prismarine") {
        return RGB_PRISMARINE;
    }
    if id.contains("sculk") {
        return RGB_SCULK;
    }
    if id.contains("brick") {
        return RGB_BRICK;
    }
    if id.contains("stone") || id.contains("ore") || id.contains("cobble") {
        return RGB_STONE;
    }
    if id.contains("terracotta") {
        return RGB_TERRACOTTA;
    }
    RGB_UNKNOWN
}

fn dye_prefix_rgb(id: &str) -> Option<[u8; 3]> {
    let prefixes: [(&str, [u8; 3]); 16] = [
        ("white_", DYE_WHITE),
        ("orange_", DYE_ORANGE),
        ("magenta_", DYE_MAGENTA),
        ("light_blue_", DYE_LIGHT_BLUE),
        ("yellow_", DYE_YELLOW),
        ("lime_", DYE_LIME),
        ("pink_", DYE_PINK),
        ("gray_", DYE_GRAY),
        ("light_gray_", DYE_LIGHT_GRAY),
        ("cyan_", DYE_CYAN),
        ("purple_", DYE_PURPLE),
        ("blue_", DYE_BLUE),
        ("brown_", DYE_BROWN),
        ("green_", DYE_GREEN),
        ("red_", DYE_RED),
        ("black_", DYE_BLACK),
    ];
    for (prefix, rgb) in prefixes {
        if id.starts_with(prefix) {
            return Some(rgb);
        }
    }
    None
}

fn wood_prefix_rgb(id: &str) -> Option<[u8; 3]> {
    let prefixes: [(&str, [u8; 3]); 12] = [
        ("oak_", RGB_WOOD_OAK),
        ("spruce_", RGB_WOOD_SPRUCE),
        ("birch_", RGB_WOOD_BIRCH),
        ("jungle_", RGB_WOOD_JUNGLE),
        ("acacia_", RGB_WOOD_ACACIA),
        ("dark_oak_", RGB_WOOD_DARK_OAK),
        ("mangrove_", RGB_WOOD_MANGROVE),
        ("cherry_", RGB_WOOD_CHERRY),
        ("bamboo_", RGB_WOOD_BAMBOO),
        ("crimson_", RGB_WOOD_CRIMSON),
        ("warped_", RGB_WOOD_WARPED),
        ("pale_oak_", RGB_WOOD_PALE),
    ];
    for (prefix, rgb) in prefixes {
        if id.starts_with(prefix) {
            return Some(rgb);
        }
    }
    None
}
