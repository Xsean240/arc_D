use pinyin::ToPinyin;
use std::collections::HashSet;

/// 将标题转换为稳定的拼音 + 小写 ASCII 排序键，解决 SQLite 中文按 Unicode 排序乱序的问题
pub fn build_sort_key(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for ch in input.trim().chars() {
        if let Some(py) = ch.to_pinyin() {
            out.push_str(py.plain());
            out.push(' ');
        } else if ch.is_alphanumeric() {
            for lower in ch.to_lowercase() {
                out.push(lower);
            }
        }
    }
    out.trim().to_string()
}

/// 标准化标题：去空格与常见标点、全角转半角、小写化，用于同分类查重
pub fn normalize_title(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        let converted = match ch {
            '\u{3000}' => ' ',
            '\u{FF01}'..='\u{FF5E}' => {
                char::from_u32(ch as u32 - 0xFEE0).unwrap_or(ch)
            }
            _ => ch,
        };
        if converted.is_alphanumeric() {
            for lower in converted.to_lowercase() {
                out.push(lower);
            }
        }
    }
    out
}

/// 规范化 10 分制一位小数评分；严格区分 None(未评分) 与 Some(0.0)
pub fn validate_and_round_rating(rating: Option<f64>) -> Result<Option<f64>, String> {
    match rating {
        None => Ok(None),
        Some(v) if !v.is_finite() || !(0.0..=10.0).contains(&v) => {
            Err("评分必须在 0.0 到 10.0 之间".to_string())
        }
        Some(v) => Ok(Some((v * 10.0).round() / 10.0)),
    }
}

/// 从 Markdown 正文中提取内部双链目标 UUID，格式：[[arecord:<uuid>|<snapshot_title>]]
pub fn extract_inline_link_ids(markdown: &str) -> Vec<String> {
    let prefix = "[[arecord:";
    let mut ids = Vec::new();
    let mut seen = HashSet::new();
    let mut rest = markdown;

    while let Some(start) = rest.find(prefix) {
        let after_prefix = &rest[start + prefix.len()..];
        let Some(end) = after_prefix.find("]]") else {
            break;
        };
        let inner = &after_prefix[..end];
        let uuid_part = inner.split('|').next().unwrap_or("").trim();
        if !uuid_part.is_empty() && seen.insert(uuid_part.to_string()) {
            ids.push(uuid_part.to_string());
        }
        rest = &after_prefix[end + 2..];
    }

    ids
}

/// 将 Markdown 粗略转换为纯文本（用于 FTS5 索引与卡片摘要；保留双链可读标题、去除高亮标记）
pub fn markdown_to_plain(markdown: &str) -> String {
    // 1. 将 [[arecord:uuid|展示名]] 展开为 展示名
    let mut expanded = String::with_capacity(markdown.len());
    let mut rest = markdown;
    while let Some(start) = rest.find("[[arecord:") {
        expanded.push_str(&rest[..start]);
        let after = &rest[start + "[[arecord:".len()..];
        let Some(end) = after.find("]]") else {
            expanded.push_str(&rest[start..]);
            rest = "";
            break;
        };
        let inner = &after[..end];
        if let Some((_, title)) = inner.split_once('|') {
            expanded.push_str(title.trim());
        }
        rest = &after[end + 2..];
    }
    expanded.push_str(rest);

    // 2. 去除语义高亮标记 ==[color] 和 ==
    for token in ["yellow", "green", "blue", "pink", "purple"] {
        expanded = expanded.replace(&format!("==[{token}]"), "");
    }
    expanded = expanded.replace("==", "");

    // 3. 去除常见 Markdown 控制符
    let mut text = String::with_capacity(expanded.len());
    for c in expanded.chars() {
        match c {
            '#' | '*' | '_' | '`' | '>' | '~' => continue,
            _ => text.push(c),
        }
    }
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pinyin_sort_key() {
        assert!(build_sort_key("阿甘正传") < build_sort_key("霸王别姬"));
    }

    #[test]
    fn test_extract_inline_links() {
        let md = "今天重看了 [[arecord:item-1|盗梦空间]] 和 [[arecord:item-2|星际穿越]]，又提到 [[arecord:item-1|盗梦空间]]。";
        assert_eq!(
            extract_inline_link_ids(md),
            vec!["item-1".to_string(), "item-2".to_string()]
        );
    }

    #[test]
    fn test_rating_distinguishes_zero_and_none() {
        assert_eq!(validate_and_round_rating(None).unwrap(), None);
        assert_eq!(validate_and_round_rating(Some(0.0)).unwrap(), Some(0.0));
        assert_eq!(validate_and_round_rating(Some(8.66)).unwrap(), Some(8.7));
        assert!(validate_and_round_rating(Some(10.1)).is_err());
    }
}
