const MINECRAFT_NAMESPACE: &str = "minecraft:";
const STRIPPED_PREFIX: &str = "stripped_";
const TERRACOTTA_SUFFIX: &str = "_terracotta";
const GLAZED_TERRACOTTA_SUFFIX: &str = "_glazed_terracotta";
const CORAL_BLOCK_SUFFIX: &str = "_coral_block";

const MAP_GRASS: [u8; 3] = [127, 178, 56];
const MAP_SAND: [u8; 3] = [247, 233, 163];
const MAP_WOOL: [u8; 3] = [199, 199, 199];
const MAP_FIRE: [u8; 3] = [255, 0, 0];
const MAP_ICE: [u8; 3] = [160, 160, 255];
const MAP_METAL: [u8; 3] = [167, 167, 167];
const MAP_PLANT: [u8; 3] = [0, 124, 0];
const MAP_SNOW: [u8; 3] = [255, 255, 255];
const MAP_CLAY: [u8; 3] = [164, 168, 184];
const MAP_DIRT: [u8; 3] = [151, 109, 77];
const MAP_STONE: [u8; 3] = [112, 112, 112];
const MAP_WOOD: [u8; 3] = [143, 119, 72];
const MAP_QUARTZ: [u8; 3] = [255, 252, 245];
const MAP_GOLD: [u8; 3] = [250, 238, 77];
const MAP_DIAMOND: [u8; 3] = [92, 219, 213];
const MAP_LAPIS: [u8; 3] = [74, 128, 255];
const MAP_EMERALD: [u8; 3] = [0, 217, 58];
const MAP_PODZOL: [u8; 3] = [129, 86, 49];
const MAP_NETHER: [u8; 3] = [112, 2, 0];
const MAP_CRIMSON_NYLIUM: [u8; 3] = [189, 48, 49];
const MAP_CRIMSON_STEM: [u8; 3] = [148, 63, 97];
const MAP_WARPED_NYLIUM: [u8; 3] = [22, 126, 134];
const MAP_WARPED_STEM: [u8; 3] = [58, 142, 140];
const MAP_WARPED_WART: [u8; 3] = [20, 180, 133];
const MAP_DEEPSLATE: [u8; 3] = [100, 100, 100];
const MAP_GLOW_LICHEN: [u8; 3] = [127, 167, 150];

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

const TERRACOTTA_WHITE: [u8; 3] = [209, 177, 161];
const TERRACOTTA_ORANGE: [u8; 3] = [159, 82, 36];
const TERRACOTTA_MAGENTA: [u8; 3] = [149, 87, 108];
const TERRACOTTA_LIGHT_BLUE: [u8; 3] = [112, 108, 138];
const TERRACOTTA_YELLOW: [u8; 3] = [186, 133, 36];
const TERRACOTTA_LIME: [u8; 3] = [103, 117, 53];
const TERRACOTTA_PINK: [u8; 3] = [160, 77, 78];
const TERRACOTTA_GRAY: [u8; 3] = [57, 41, 35];
const TERRACOTTA_LIGHT_GRAY: [u8; 3] = [135, 107, 98];
const TERRACOTTA_CYAN: [u8; 3] = [87, 92, 92];
const TERRACOTTA_PURPLE: [u8; 3] = [122, 73, 88];
const TERRACOTTA_BLUE: [u8; 3] = [76, 62, 92];
const TERRACOTTA_BROWN: [u8; 3] = [76, 50, 35];
const TERRACOTTA_GREEN: [u8; 3] = [76, 82, 42];
const TERRACOTTA_RED: [u8; 3] = [142, 60, 46];
const TERRACOTTA_BLACK: [u8; 3] = [37, 22, 16];

const RGB_CALCITE: [u8; 3] = [232, 232, 228];
const RGB_MYCELIUM: [u8; 3] = [111, 98, 114];
const RGB_GRAVEL: [u8; 3] = [132, 130, 130];
pub(crate) const RGB_BEDROCK: [u8; 3] = [84, 84, 84];
const RGB_LAVA: [u8; 3] = [255, 102, 0];
const RGB_SPRUCE_LEAVES: [u8; 3] = [74, 114, 74];
const RGB_BIRCH_LEAVES: [u8; 3] = [114, 152, 82];
const RGB_CHERRY_LEAVES: [u8; 3] = [242, 176, 198];
const RGB_PALE_LEAVES: [u8; 3] = [134, 142, 134];
const RGB_PALE_MOSS: [u8; 3] = [158, 167, 152];
const RGB_WOOD_SPRUCE: [u8; 3] = [115, 85, 49];
const RGB_WOOD_BIRCH: [u8; 3] = [215, 203, 141];
const RGB_WOOD_JUNGLE: [u8; 3] = [160, 115, 80];
const RGB_WOOD_ACACIA: [u8; 3] = [168, 90, 50];
const RGB_WOOD_DARK_OAK: [u8; 3] = [66, 43, 20];
const RGB_WOOD_MANGROVE: [u8; 3] = [118, 54, 49];
const RGB_WOOD_CHERRY: [u8; 3] = [226, 178, 172];
const RGB_WOOD_BAMBOO: [u8; 3] = [209, 185, 87];
const RGB_WOOD_PALE: [u8; 3] = [218, 212, 206];
const RGB_TERRACOTTA: [u8; 3] = [152, 94, 68];
const RGB_COPPER: [u8; 3] = [192, 107, 79];
const RGB_END_STONE: [u8; 3] = [219, 222, 158];
const RGB_SOUL_SAND: [u8; 3] = [81, 62, 50];
const RGB_PATH: [u8; 3] = [184, 155, 92];
const RGB_CROPS: [u8; 3] = [182, 164, 62];
const RGB_PRISMARINE: [u8; 3] = [99, 171, 158];
const RGB_SCULK: [u8; 3] = [12, 42, 48];
const RGB_UNKNOWN: [u8; 3] = [136, 136, 136];

const WATER_SHALLOW_RGB: [u8; 3] = [78, 122, 232];
const WATER_MEDIUM_RGB: [u8; 3] = [54, 88, 208];
const WATER_DEEP_RGB: [u8; 3] = [36, 58, 168];
const WATER_SHALLOW_MAX_DEPTH: u8 = 2;
const WATER_MEDIUM_MAX_DEPTH: u8 = 6;

const DYE_TABLE: [(&str, [u8; 3]); 16] = [
    ("white", DYE_WHITE),
    ("orange", DYE_ORANGE),
    ("magenta", DYE_MAGENTA),
    ("light_blue", DYE_LIGHT_BLUE),
    ("yellow", DYE_YELLOW),
    ("lime", DYE_LIME),
    ("pink", DYE_PINK),
    ("gray", DYE_GRAY),
    ("light_gray", DYE_LIGHT_GRAY),
    ("cyan", DYE_CYAN),
    ("purple", DYE_PURPLE),
    ("blue", DYE_BLUE),
    ("brown", DYE_BROWN),
    ("green", DYE_GREEN),
    ("red", DYE_RED),
    ("black", DYE_BLACK),
];

const TERRACOTTA_TABLE: [(&str, [u8; 3]); 16] = [
    ("white", TERRACOTTA_WHITE),
    ("orange", TERRACOTTA_ORANGE),
    ("magenta", TERRACOTTA_MAGENTA),
    ("light_blue", TERRACOTTA_LIGHT_BLUE),
    ("yellow", TERRACOTTA_YELLOW),
    ("lime", TERRACOTTA_LIME),
    ("pink", TERRACOTTA_PINK),
    ("gray", TERRACOTTA_GRAY),
    ("light_gray", TERRACOTTA_LIGHT_GRAY),
    ("cyan", TERRACOTTA_CYAN),
    ("purple", TERRACOTTA_PURPLE),
    ("blue", TERRACOTTA_BLUE),
    ("brown", TERRACOTTA_BROWN),
    ("green", TERRACOTTA_GREEN),
    ("red", TERRACOTTA_RED),
    ("black", TERRACOTTA_BLACK),
];

const WOOD_PREFIXES: [(&str, [u8; 3]); 12] = [
    ("oak_", MAP_WOOD),
    ("spruce_", RGB_WOOD_SPRUCE),
    ("birch_", RGB_WOOD_BIRCH),
    ("jungle_", RGB_WOOD_JUNGLE),
    ("acacia_", RGB_WOOD_ACACIA),
    ("dark_oak_", RGB_WOOD_DARK_OAK),
    ("mangrove_", RGB_WOOD_MANGROVE),
    ("cherry_", RGB_WOOD_CHERRY),
    ("bamboo_", RGB_WOOD_BAMBOO),
    ("crimson_", MAP_CRIMSON_STEM),
    ("warped_", MAP_WARPED_STEM),
    ("pale_oak_", RGB_WOOD_PALE),
];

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
            rgb: [0, 0, 0],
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
    is_invisible_exact(id) || is_invisible_affix(id)
}

fn is_invisible_exact(id: &str) -> bool {
    matches!(
        id,
        "air"
            | "cave_air"
            | "void_air"
            | "barrier"
            | "light"
            | "structure_void"
            | "moving_piston"
            | "piston_head"
            | "glass"
            | "tinted_glass"
            | "short_grass"
            | "tall_grass"
            | "fern"
            | "large_fern"
            | "dead_bush"
            | "short_dry_grass"
            | "tall_dry_grass"
            | "bush"
            | "firefly_bush"
            | "sweet_berry_bush"
            | "leaf_litter"
            | "pink_petals"
            | "wildflowers"
            | "cactus_flower"
            | "pale_hanging_moss"
            | "glow_lichen"
            | "sculk_vein"
            | "resin_clump"
            | "vine"
            | "spore_blossom"
            | "small_dripleaf"
            | "big_dripleaf_stem"
            | "hanging_roots"
            | "crimson_roots"
            | "warped_roots"
            | "nether_sprouts"
            | "mangrove_propagule"
            | "sugar_cane"
            | "cobweb"
            | "frogspawn"
            | "dandelion"
            | "golden_dandelion"
            | "poppy"
            | "blue_orchid"
            | "allium"
            | "azure_bluet"
            | "oxeye_daisy"
            | "cornflower"
            | "lily_of_the_valley"
            | "wither_rose"
            | "torchflower"
            | "torchflower_crop"
            | "open_eyeblossom"
            | "closed_eyeblossom"
            | "sunflower"
            | "lilac"
            | "rose_bush"
            | "peony"
            | "pitcher_plant"
            | "pitcher_crop"
            | "brown_mushroom"
            | "red_mushroom"
            | "amethyst_cluster"
            | "small_amethyst_bud"
            | "medium_amethyst_bud"
            | "large_amethyst_bud"
            | "pointed_dripstone"
            | "rail"
            | "torch"
            | "lantern"
            | "soul_lantern"
            | "chain"
            | "lightning_rod"
            | "end_rod"
            | "candle"
            | "ladder"
            | "tripwire"
            | "tripwire_hook"
            | "lever"
            | "redstone_wire"
            | "repeater"
            | "comparator"
            | "flower_pot"
            | "fire"
            | "soul_fire"
            | "turtle_egg"
            | "sniffer_egg"
            | "sea_pickle"
            | "heavy_core"
            | "conduit"
    )
}

fn is_invisible_affix(id: &str) -> bool {
    id.starts_with("potted_")
        || id.ends_with("_torch")
        || id.ends_with("_rail")
        || id.ends_with("_sapling")
        || id.ends_with("_tulip")
        || id.ends_with("_button")
        || id.ends_with("_pressure_plate")
        || id.ends_with("_sign")
        || id.ends_with("_banner")
        || id.ends_with("_candle")
        || id.ends_with("_glass_pane")
        || id.ends_with("_bars")
        || id.ends_with("_chain")
        || id.ends_with("copper_lantern")
        || id.ends_with("_lightning_rod")
        || id.ends_with("_vines")
        || id.ends_with("_vines_plant")
        || id.ends_with("_fungus")
        || id.ends_with("_coral")
        || id.ends_with("_coral_fan")
        || id.ends_with("_wall_coral_fan")
        || id.ends_with("_skull")
        || id.ends_with("_head")
}

fn is_water(id: &str) -> bool {
    matches!(
        id,
        "water" | "bubble_column" | "kelp" | "kelp_plant" | "seagrass" | "tall_seagrass"
    )
}

fn exact_block_rgb(id: &str) -> Option<[u8; 3]> {
    let rgb = match id {
        "grass_block" | "moss_block" | "moss_carpet" | "slime_block" => MAP_GRASS,
        "pale_moss_block" | "pale_moss_carpet" => RGB_PALE_MOSS,
        "dirt"
        | "coarse_dirt"
        | "rooted_dirt"
        | "farmland"
        | "packed_mud"
        | "brown_mushroom_block"
        | "redstone_lamp" => MAP_DIRT,
        "mud" | "muddy_mangrove_roots" => TERRACOTTA_CYAN,
        "podzol" => MAP_PODZOL,
        "mycelium" => RGB_MYCELIUM,
        "dirt_path" => RGB_PATH,
        "sand" | "suspicious_sand" | "bone_block" | "glowstone" | "sponge" | "wet_sponge"
        | "ochre_froglight" | "scaffolding" => MAP_SAND,
        "red_sand" | "pumpkin" | "carved_pumpkin" | "jack_o_lantern" | "honey_block"
        | "honeycomb_block" | "shroomlight" => DYE_ORANGE,
        "gravel" | "suspicious_gravel" => RGB_GRAVEL,
        "clay" => MAP_CLAY,
        "bedrock" => RGB_BEDROCK,
        "snow" | "snow_block" | "powder_snow" => MAP_SNOW,
        "calcite" => RGB_CALCITE,
        "ice" | "packed_ice" | "blue_ice" | "frosted_ice" => MAP_ICE,
        "lava" | "magma_block" => RGB_LAVA,
        "spruce_leaves" => RGB_SPRUCE_LEAVES,
        "birch_leaves" => RGB_BIRCH_LEAVES,
        "cherry_leaves" => RGB_CHERRY_LEAVES,
        "pale_oak_leaves" => RGB_PALE_LEAVES,
        "azalea"
        | "flowering_azalea"
        | "cactus"
        | "bamboo"
        | "lily_pad"
        | "big_dripleaf"
        | "melon"
        | "melon_stem"
        | "attached_melon_stem"
        | "pumpkin_stem"
        | "attached_pumpkin_stem"
        | "cocoa" => MAP_PLANT,
        "obsidian" | "crying_obsidian" | "coal_block" | "netherite_block" | "ancient_debris"
        | "respawn_anchor" | "enchanting_table" | "ender_chest" | "dragon_egg" | "end_portal"
        | "end_gateway" => DYE_BLACK,
        "netherrack" | "nether_wart_block" | "nether_wart" | "red_mushroom_block" => MAP_NETHER,
        "crimson_nylium" => MAP_CRIMSON_NYLIUM,
        "warped_nylium" => MAP_WARPED_NYLIUM,
        "warped_wart_block" => MAP_WARPED_WART,
        "soul_sand" | "soul_soil" | "soul_campfire" => RGB_SOUL_SAND,
        "terracotta" | "decorated_pot" => RGB_TERRACOTTA,
        "dripstone_block" | "command_block" => TERRACOTTA_BROWN,
        "chain_command_block" => TERRACOTTA_GREEN,
        "repeating_command_block" => TERRACOTTA_PURPLE,
        "gold_block" | "raw_gold_block" | "hay_block" | "bell" => MAP_GOLD,
        "iron_block"
        | "raw_iron_block"
        | "anvil"
        | "chipped_anvil"
        | "damaged_anvil"
        | "cauldron"
        | "water_cauldron"
        | "lava_cauldron"
        | "powder_snow_cauldron"
        | "hopper"
        | "grindstone"
        | "lodestone"
        | "brewing_stand"
        | "iron_door"
        | "iron_trapdoor" => MAP_METAL,
        "diamond_block" | "beacon" => MAP_DIAMOND,
        "emerald_block" => MAP_EMERALD,
        "lapis_block" => MAP_LAPIS,
        "redstone_block" | "tnt" => MAP_FIRE,
        "amethyst_block" | "budding_amethyst" | "nether_portal" | "chorus_plant"
        | "chorus_flower" | "shulker_box" => DYE_PURPLE,
        "sea_lantern" | "cake" | "target" | "pearlescent_froglight" => MAP_QUARTZ,
        "verdant_froglight" => MAP_GLOW_LICHEN,
        "mushroom_stem" => MAP_WOOL,
        "dried_kelp_block" | "end_portal_frame" => DYE_GREEN,
        "wheat" | "carrots" | "potatoes" | "beetroots" => RGB_CROPS,
        "crafting_table" | "chest" | "trapped_chest" | "barrel" | "bookshelf"
        | "chiseled_bookshelf" | "cartography_table" | "fletching_table" | "composter"
        | "lectern" | "loom" | "smithing_table" | "note_block" | "jukebox"
        | "daylight_detector" | "campfire" | "beehive" | "bee_nest" => MAP_WOOD,
        "furnace"
        | "blast_furnace"
        | "smoker"
        | "dispenser"
        | "dropper"
        | "observer"
        | "piston"
        | "sticky_piston"
        | "stonecutter"
        | "crafter"
        | "spawner"
        | "jigsaw"
        | "structure_block"
        | "test_block"
        | "test_instance_block" => MAP_STONE,
        "trial_spawner" | "vault" | "creaking_heart" | "dried_ghast" => MAP_DEEPSLATE,
        _ => return None,
    };
    Some(rgb)
}

fn family_block_rgb(id: &str) -> [u8; 3] {
    if id.ends_with("_leaves") {
        return MAP_PLANT;
    }
    if id.ends_with("_candle_cake") {
        return MAP_QUARTZ;
    }
    if let Some(rgb) = terracotta_rgb(id) {
        return rgb;
    }
    if let Some(rgb) = mineral_family_rgb(id) {
        return rgb;
    }
    if let Some(rgb) = wood_prefix_rgb(id) {
        return rgb;
    }
    if let Some(rgb) = coral_block_rgb(id) {
        return rgb;
    }
    if let Some(rgb) = dye_prefix_rgb(id) {
        return rgb;
    }
    RGB_UNKNOWN
}

fn terracotta_rgb(id: &str) -> Option<[u8; 3]> {
    if id.ends_with(GLAZED_TERRACOTTA_SUFFIX) {
        return None;
    }
    let color = id.strip_suffix(TERRACOTTA_SUFFIX)?;
    lookup_color(&TERRACOTTA_TABLE, color)
}

fn mineral_family_rgb(id: &str) -> Option<[u8; 3]> {
    if id.contains("red_sandstone") {
        return Some(DYE_ORANGE);
    }
    if id.contains("sandstone") {
        return Some(MAP_SAND);
    }
    if id.contains("nether_brick") || (id.starts_with("nether_") && id.ends_with("_ore")) {
        return Some(MAP_NETHER);
    }
    if id.contains("end_stone") {
        return Some(RGB_END_STONE);
    }
    if id.contains("blackstone") {
        return Some(DYE_BLACK);
    }
    if id.contains("deepslate") {
        return Some(MAP_DEEPSLATE);
    }
    if id.contains("basalt") {
        return Some(DYE_GRAY);
    }
    if id.contains("tuff") {
        return Some(TERRACOTTA_GRAY);
    }
    if id.contains("granite") {
        return Some(MAP_DIRT);
    }
    if id.contains("diorite") || id.contains("quartz") {
        return Some(MAP_QUARTZ);
    }
    if id.contains("mud_brick") {
        return Some(TERRACOTTA_LIGHT_GRAY);
    }
    if id.contains("resin") {
        return Some(TERRACOTTA_ORANGE);
    }
    if id.contains("prismarine") {
        return Some(RGB_PRISMARINE);
    }
    if id.contains("sculk") {
        return Some(RGB_SCULK);
    }
    if id.contains("purpur") {
        return Some(DYE_MAGENTA);
    }
    if id.ends_with("_ore") || id.contains("andesite") || id.contains("stone") {
        return Some(MAP_STONE);
    }
    if id.contains("copper") {
        return Some(copper_rgb(id));
    }
    if id == "bricks" || id.starts_with("brick_") {
        return Some(DYE_RED);
    }
    None
}

fn copper_rgb(id: &str) -> [u8; 3] {
    if id.contains("oxidized_") {
        return MAP_WARPED_NYLIUM;
    }
    if id.contains("weathered_") {
        return MAP_WARPED_STEM;
    }
    if id.contains("exposed_") {
        return TERRACOTTA_LIGHT_GRAY;
    }
    RGB_COPPER
}

fn wood_prefix_rgb(id: &str) -> Option<[u8; 3]> {
    let base = id.strip_prefix(STRIPPED_PREFIX).unwrap_or(id);
    for (prefix, rgb) in WOOD_PREFIXES {
        if base.starts_with(prefix) {
            return Some(rgb);
        }
    }
    None
}

fn coral_block_rgb(id: &str) -> Option<[u8; 3]> {
    let prefix = id.strip_suffix(CORAL_BLOCK_SUFFIX)?;
    if prefix.starts_with("dead_") {
        return Some(DYE_GRAY);
    }
    match prefix {
        "tube" => Some(DYE_BLUE),
        "brain" => Some(DYE_PINK),
        "bubble" => Some(DYE_PURPLE),
        "fire" => Some(DYE_RED),
        "horn" => Some(DYE_YELLOW),
        _ => None,
    }
}

fn dye_prefix_rgb(id: &str) -> Option<[u8; 3]> {
    for (name, rgb) in DYE_TABLE {
        if let Some(rest) = id.strip_prefix(name)
            && rest.starts_with('_')
        {
            return Some(rgb);
        }
    }
    None
}

fn lookup_color(table: &[(&str, [u8; 3])], key: &str) -> Option<[u8; 3]> {
    table
        .iter()
        .find_map(|&(name, rgb)| (name == key).then_some(rgb))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parse::{McaReader, REGION_CHUNKS, parse_chunk};

    #[test]
    fn real_region_fixtures_contain_zero_unknown_blocks() {
        for bytes in [
            include_bytes!("../../tests/fixtures/region_r.-2.-2.mca").as_slice(),
            include_bytes!("../../tests/fixtures/region_r.-1.1.mca").as_slice(),
        ] {
            let mut reader = McaReader::new(bytes).expect("fixture opens");
            for slot in 0..REGION_CHUNKS {
                let Some(header) = reader.slot_header(slot) else {
                    continue;
                };
                let Some(nbt) = reader.read_slot_nbt(&header).expect("slot decodes") else {
                    continue;
                };
                let chunk = parse_chunk(nbt, &header).expect("chunk parses");
                for section in &chunk.sections {
                    for &block_id in &section.palette {
                        let visual = classify_block(block_id);
                        assert_ne!(
                            visual,
                            BlockVisual::solid(RGB_UNKNOWN),
                            "real fixture block fell through to RGB_UNKNOWN: {block_id}"
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn skips_modern_and_classic_non_occluding_features() {
        let skipped = [
            "minecraft:air",
            "minecraft:cave_air",
            "minecraft:leaf_litter",
            "minecraft:bush",
            "minecraft:firefly_bush",
            "minecraft:short_dry_grass",
            "minecraft:tall_dry_grass",
            "minecraft:dead_bush",
            "minecraft:sweet_berry_bush",
            "minecraft:wildflowers",
            "minecraft:pink_petals",
            "minecraft:cactus_flower",
            "minecraft:cobweb",
            "minecraft:rail",
            "minecraft:powered_rail",
            "minecraft:detector_rail",
            "minecraft:activator_rail",
            "minecraft:dandelion",
            "minecraft:golden_dandelion",
            "minecraft:poppy",
            "minecraft:red_tulip",
            "minecraft:sunflower",
            "minecraft:open_eyeblossom",
            "minecraft:closed_eyeblossom",
            "minecraft:pale_hanging_moss",
            "minecraft:glow_lichen",
            "minecraft:hanging_roots",
            "minecraft:sculk_vein",
            "minecraft:resin_clump",
            "minecraft:torch",
            "minecraft:copper_torch",
            "minecraft:copper_wall_torch",
            "minecraft:lantern",
            "minecraft:soul_lantern",
            "minecraft:waxed_oxidized_copper_lantern",
            "minecraft:iron_bars",
            "minecraft:exposed_copper_bars",
            "minecraft:iron_chain",
            "minecraft:chain",
            "minecraft:weathered_copper_chain",
            "minecraft:lightning_rod",
            "minecraft:waxed_lightning_rod",
            "minecraft:oak_sign",
            "minecraft:pale_oak_wall_hanging_sign",
            "minecraft:oak_sapling",
            "minecraft:pale_oak_sapling",
            "minecraft:potted_fern",
            "minecraft:glass",
            "minecraft:tinted_glass",
            "minecraft:white_stained_glass_pane",
            "minecraft:skeleton_skull",
            "minecraft:player_wall_head",
            "minecraft:brain_coral",
            "minecraft:brain_coral_fan",
            "minecraft:redstone_wire",
            "minecraft:lever",
            "minecraft:stone_button",
            "minecraft:oak_pressure_plate",
            "minecraft:white_candle",
            "minecraft:ladder",
        ];
        for id in skipped {
            assert_eq!(
                classify_block(id).kind,
                BlockKind::Air,
                "expected {id} to be skipped"
            );
        }
    }

    #[test]
    fn preserves_full_blocks_near_invisible_affixes() {
        assert_eq!(
            classify_block("minecraft:sea_lantern"),
            BlockVisual::solid(MAP_QUARTZ)
        );
        assert_eq!(
            classify_block("minecraft:jack_o_lantern"),
            BlockVisual::solid(DYE_ORANGE)
        );
        assert_eq!(
            classify_block("minecraft:mangrove_roots"),
            BlockVisual::solid(RGB_WOOD_MANGROVE)
        );
        assert_eq!(
            classify_block("minecraft:muddy_mangrove_roots"),
            BlockVisual::solid(TERRACOTTA_CYAN)
        );
        assert_eq!(
            classify_block("minecraft:brain_coral_block"),
            BlockVisual::solid(DYE_PINK)
        );
        assert_eq!(
            classify_block("minecraft:dead_tube_coral_block"),
            BlockVisual::solid(DYE_GRAY)
        );
        assert_eq!(
            classify_block("minecraft:white_candle_cake"),
            BlockVisual::solid(MAP_QUARTZ)
        );
        assert_eq!(
            classify_block("minecraft:snow"),
            BlockVisual::solid(MAP_SNOW)
        );
        assert_eq!(
            classify_block("minecraft:calcite"),
            BlockVisual::solid(RGB_CALCITE)
        );
    }

    #[test]
    fn maps_stone_brick_terracotta_wood_and_copper_families_accurately() {
        assert_eq!(
            classify_block("minecraft:stone_bricks"),
            BlockVisual::solid(MAP_STONE)
        );
        assert_eq!(
            classify_block("minecraft:end_stone_brick_stairs"),
            BlockVisual::solid(RGB_END_STONE)
        );
        assert_eq!(
            classify_block("minecraft:mud_bricks"),
            BlockVisual::solid(TERRACOTTA_LIGHT_GRAY)
        );
        assert_eq!(
            classify_block("minecraft:tuff_bricks"),
            BlockVisual::solid(TERRACOTTA_GRAY)
        );
        assert_eq!(
            classify_block("minecraft:polished_blackstone_bricks"),
            BlockVisual::solid(DYE_BLACK)
        );
        assert_eq!(
            classify_block("minecraft:resin_bricks"),
            BlockVisual::solid(TERRACOTTA_ORANGE)
        );
        assert_eq!(
            classify_block("minecraft:bricks"),
            BlockVisual::solid(DYE_RED)
        );
        assert_eq!(
            classify_block("minecraft:brick_stairs"),
            BlockVisual::solid(DYE_RED)
        );
        assert_eq!(
            classify_block("minecraft:yellow_terracotta"),
            BlockVisual::solid(TERRACOTTA_YELLOW)
        );
        assert_eq!(
            classify_block("minecraft:white_terracotta"),
            BlockVisual::solid(TERRACOTTA_WHITE)
        );
        assert_eq!(
            classify_block("minecraft:yellow_glazed_terracotta"),
            BlockVisual::solid(DYE_YELLOW)
        );
        assert_eq!(
            classify_block("minecraft:red_sandstone_stairs"),
            BlockVisual::solid(DYE_ORANGE)
        );
        assert_eq!(
            classify_block("minecraft:cut_red_sandstone"),
            BlockVisual::solid(DYE_ORANGE)
        );
        assert_eq!(
            classify_block("minecraft:stripped_oak_log"),
            BlockVisual::solid(MAP_WOOD)
        );
        assert_eq!(
            classify_block("minecraft:stripped_pale_oak_wood"),
            BlockVisual::solid(RGB_WOOD_PALE)
        );
        assert_eq!(
            classify_block("minecraft:pale_oak_leaves"),
            BlockVisual::solid(RGB_PALE_LEAVES)
        );
        assert_eq!(
            classify_block("minecraft:copper_ore"),
            BlockVisual::solid(MAP_STONE)
        );
        assert_eq!(
            classify_block("minecraft:deepslate_copper_ore"),
            BlockVisual::solid(MAP_DEEPSLATE)
        );
        assert_eq!(
            classify_block("minecraft:nether_quartz_ore"),
            BlockVisual::solid(MAP_NETHER)
        );
        assert_eq!(
            classify_block("minecraft:oxidized_cut_copper"),
            BlockVisual::solid(MAP_WARPED_NYLIUM)
        );
        assert_eq!(
            classify_block("minecraft:weathered_copper_grate"),
            BlockVisual::solid(MAP_WARPED_STEM)
        );
        assert_eq!(
            classify_block("minecraft:exposed_copper_bulb"),
            BlockVisual::solid(TERRACOTTA_LIGHT_GRAY)
        );
        assert_eq!(
            classify_block("minecraft:waxed_copper_block"),
            BlockVisual::solid(RGB_COPPER)
        );
        assert_eq!(
            classify_block("modded:mystery_block"),
            BlockVisual::solid(RGB_UNKNOWN)
        );
    }
}
