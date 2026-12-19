//! Unit tests for the parts of the model that have no public entry point.
//! Everything reachable from outside the crate is tested in `../tests/`.

use super::*;
use types::style_to_weight;

#[test]
fn maps_font_styles_to_weights() {
    assert_eq!(style_to_weight("Regular"), 400);
    assert_eq!(style_to_weight("Semi Bold"), 600);
    assert_eq!(style_to_weight("SemiBold Italic"), 600);
    assert_eq!(style_to_weight("Extra Light"), 200);
    assert_eq!(style_to_weight("Bold"), 700);
    assert_eq!(style_to_weight("Black"), 900);
    assert_eq!(style_to_weight("Unknown"), 400);
}

#[test]
fn parses_variant_names() {
    let parsed = parse_variant_name("Size=Large, State=Hover");
    assert_eq!(parsed.get("Size").map(String::as_str), Some("Large"));
    assert_eq!(parsed.get("State").map(String::as_str), Some("Hover"));
    assert!(parse_variant_name("Button").is_empty());
}

#[test]
fn formats_corner_radii() {
    let uniform = CornerRadii { top_left: 4.0, top_right: 4.0, bottom_right: 4.0, bottom_left: 4.0 };
    assert_eq!(uniform.to_css(), "4px");
    let mixed = CornerRadii { top_left: 4.0, top_right: 0.0, bottom_right: 8.0, bottom_left: 0.0 };
    assert_eq!(mixed.to_css(), "4px 0px 8px 0px");
}

#[test]
fn number_bindings_are_read_from_the_map_figma_changes() {
    use schema::{object, Field, VariableDataType, VariableField};
    let entry = |data: VariableDataType, field: VariableField| {
        object([
            (Field::VariableData, object([(Field::DataType, Value::from(data))])),
            (Field::VariableField, Value::from(field)),
        ])
    };
    let map = |entries: Vec<Value>| object([(Field::Entries, Value::Array(entries))]);
    let fields = |nc: &Value| -> Vec<String> {
        variables::number_bindings(nc).iter().map(|e| e.field(Field::VariableField).and_then(Value::as_str).unwrap().to_string()).collect()
    };
    let older = map(vec![entry(VariableDataType::Alias, VariableField::Width)]);

    // Edited in Figma: only the newer map holds what is bound now.
    let edited = object([
        (Field::VariableConsumptionMap, older.clone()),
        (Field::ParameterConsumptionMap, map(vec![entry(VariableDataType::PropRef, VariableField::TextData), entry(VariableDataType::Alias, VariableField::Height)])),
    ]);
    assert_eq!(fields(&edited), ["HEIGHT"]);

    // Written before the newer map was: the older one is all there is.
    let before = object([
        (Field::VariableConsumptionMap, older),
        (Field::ParameterConsumptionMap, map(vec![entry(VariableDataType::PropRef, VariableField::TextData)])),
    ]);
    assert_eq!(fields(&before), ["WIDTH"]);
}
