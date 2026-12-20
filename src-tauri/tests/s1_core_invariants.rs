use a_record_lib::commands::entry::{
    create_entry_db, create_log_record_db, delete_entry_db, update_entry_db,
};
use a_record_lib::commands::item::{
    check_duplicate_items_db, create_item_db, delete_item_db, fetch_item_by_id,
    update_item_status_db,
};
use a_record_lib::db::models::{
    CreateEntryInput, CreateItemInput, CreateLogRecordInput, UpdateEntryInput,
};
use a_record_lib::db::run_migrations;
use rusqlite::Connection;

fn setup_memory_db() -> Connection {
    let conn = Connection::open_in_memory().expect("open memory sqlite");
    conn.pragma_update(None, "foreign_keys", "ON").unwrap();
    run_migrations(&conn).expect("run init migrations");
    conn
}

#[test]
fn test_same_category_dedup_no_cross_category_or_year_false_positive() {
    let mut conn = setup_memory_db();

    let book = create_item_db(
        &mut conn,
        CreateItemInput {
            category_id: "cat-book".into(),
            title: "沙丘".into(),
            original_title: Some("Dune".into()),
            status: Some("completed".into()),
            cover_asset_id: None,
            cover_url: None,
            synopsis: None,
            release_date: Some("1965".into()),
            release_year: Some(1965),
            creators: None,
            extra_metadata: None,
            provider_id: Some("builtin.neodb".into()),
            provider_name: Some("NeoDB".into()),
            external_id: Some("book-dune".into()),
            source_url: Some("https://neodb.social/book/book-dune".into()),
        },
    )
    .unwrap();

    let movie_1984 = create_item_db(
        &mut conn,
        CreateItemInput {
            category_id: "cat-movie".into(),
            title: "沙丘".into(),
            original_title: Some("Dune".into()),
            status: Some("completed".into()),
            cover_asset_id: None,
            cover_url: None,
            synopsis: None,
            release_date: Some("1984-12-14".into()),
            release_year: Some(1984),
            creators: None,
            extra_metadata: None,
            provider_id: None,
            provider_name: None,
            external_id: None,
            source_url: None,
        },
    )
    .unwrap();

    // 同分类同年份命中查重
    let dup = check_duplicate_items_db(&conn, "cat-movie", " 沙丘 ", Some(1984), None, None).unwrap();
    assert_eq!(dup.len(), 1);
    assert_eq!(dup[0].item_id, movie_1984.id);

    // 同分类不同年份（2021 翻拍）不误报
    let diff_year = check_duplicate_items_db(&conn, "cat-movie", "沙丘", Some(2021), None, None).unwrap();
    assert!(diff_year.is_empty());

    // 跨分类同名不误报（书籍查重不命中电影）
    let book_external = check_duplicate_items_db(
        &conn,
        "cat-book",
        "任意译名",
        None,
        Some("builtin.neodb"),
        Some("book-dune"),
    )
    .unwrap();
    assert_eq!(book_external.len(), 1);
    assert_eq!(book_external[0].item_id, book.id);
    assert_eq!(book_external[0].match_reason, "external_id");
}

#[test]
fn test_rounds_renumbering_latest_rated_and_zero_score() {
    let mut conn = setup_memory_db();

    let item = create_item_db(
        &mut conn,
        CreateItemInput {
            category_id: "cat-movie".into(),
            title: "千与千寻".into(),
            original_title: None,
            status: Some("in_progress".into()),
            cover_asset_id: None,
            cover_url: None,
            synopsis: None,
            release_date: None,
            release_year: Some(2001),
            creators: None,
            extra_metadata: None,
            provider_id: None,
            provider_name: None,
            external_id: None,
            source_url: None,
        },
    )
    .unwrap();

    // 先记 2026 的轮次
    let round_2026 = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: item.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("重看".into()),
            content_md: "二刷更有感触".into(),
            rating: Some(9.2),
            progress_label: None,
            occurred_on: "2026-10-01".into(),
            ended_on: Some("2026-10-01".into()),
            date_precision: Some("day".into()),
        },
    )
    .unwrap();
    assert_eq!(round_2026.round_number, Some(1));

    // 再补录 2021 的早期轮次 -> 自动重排为第 1 次，2026 变为第 2 次
    let round_2021 = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: item.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("初看".into()),
            content_md: "第一次看".into(),
            rating: Some(8.0),
            progress_label: None,
            occurred_on: "2021-05-01".into(),
            ended_on: Some("2021-05-01".into()),
            date_precision: Some("day".into()),
        },
    )
    .unwrap();
    assert_eq!(round_2021.round_number, Some(1));

    let refreshed = fetch_item_by_id(&conn, &item.id).unwrap();
    assert_eq!(refreshed.completed_count, 2);
    assert_eq!(refreshed.latest_rating, Some(9.2));
    assert_eq!(refreshed.max_rating, Some(9.2));
    assert_eq!(refreshed.avg_rating, Some(8.6));

    // 新增一个未评分的 2026-12 轮次 -> latest_rating 必须保持最近一次「已评分」的 9.2
    let round_unrated = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: item.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("陪朋友看".into()),
            content_md: "这次不打分".into(),
            rating: None,
            progress_label: None,
            occurred_on: "2026-12-01".into(),
            ended_on: Some("2026-12-01".into()),
            date_precision: Some("day".into()),
        },
    )
    .unwrap();
    assert_eq!(round_unrated.round_number, Some(3));

    // 新增一条过程随记 -> 不计入品鉴次数
    let _note = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: item.id.clone(),
            parent_entry_id: Some(round_unrated.id.clone()),
            entry_type: "progress_note".into(),
            title: None,
            content_md: "海上列车片段封神".into(),
            rating: None,
            progress_label: Some("01:28:00".into()),
            occurred_on: "2026-12-02".into(),
            ended_on: None,
            date_precision: Some("day".into()),
        },
    )
    .unwrap();

    let after_unrated = fetch_item_by_id(&conn, &item.id).unwrap();
    assert_eq!(after_unrated.completed_count, 3);
    assert_eq!(after_unrated.latest_rating, Some(9.2));

    // 把 2026-10 改为 0.0 分 -> 严格区分 0.0 与 None
    update_entry_db(
        &mut conn,
        UpdateEntryInput {
            id: round_2026.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("重看".into()),
            content_md: "测试零分边界".into(),
            rating: Some(0.0),
            progress_label: None,
            occurred_on: "2026-10-01".into(),
            ended_on: Some("2026-10-01".into()),
            date_precision: "day".into(),
        },
    )
    .unwrap();
    let after_zero = fetch_item_by_id(&conn, &item.id).unwrap();
    assert_eq!(after_zero.latest_rating, Some(0.0));

    // 状态标签切换不影响历史轮次统计
    let after_status = update_item_status_db(&conn, &item.id, "in_progress").unwrap();
    assert_eq!(after_status.status, "in_progress");
    assert_eq!(after_status.completed_count, 3);

    // 删除两条有评分的轮次后，仅剩未评分轮次 -> latest_rating 正确回落为 None
    delete_entry_db(&mut conn, &round_2026.id).unwrap();
    delete_entry_db(&mut conn, &round_2021.id).unwrap();
    let after_delete = fetch_item_by_id(&conn, &item.id).unwrap();
    assert_eq!(after_delete.completed_count, 1);
    assert_eq!(after_delete.latest_rating, None);
}

#[test]
fn test_log_mode_single_step_create_update_and_delete() {
    let mut conn = setup_memory_db();

    let created = create_log_record_db(
        &mut conn,
        CreateLogRecordInput {
            category_id: "cat-daily".into(),
            title: "清晨河畔骑行 20km".into(),
            content_md: "空气很冷但视野极好".into(),
            rating: None,
            occurred_on: "2026-12-13".into(),
            date_precision: Some("day".into()),
        },
    )
    .unwrap();

    assert_eq!(created.item.title, "清晨河畔骑行 20km");
    assert_eq!(created.entry.entry_type, "log_entry");

    update_entry_db(
        &mut conn,
        UpdateEntryInput {
            id: created.entry.id.clone(),
            parent_entry_id: None,
            entry_type: "log_entry".into(),
            title: Some("清晨河畔骑行 25km".into()),
            content_md: "多骑了一圈".into(),
            rating: None,
            progress_label: None,
            occurred_on: "2026-12-13".into(),
            ended_on: None,
            date_precision: "day".into(),
        },
    )
    .unwrap();

    let updated_item = fetch_item_by_id(&conn, &created.item.id).unwrap();
    assert_eq!(updated_item.title, "清晨河畔骑行 25km");

    delete_item_db(&mut conn, &created.item.id).unwrap();
    assert!(fetch_item_by_id(&conn, &created.item.id).is_err());
}

#[test]
fn test_round_date_range_and_ongoing_blocks_second_round() {
    let mut conn = setup_memory_db();
    let book = create_item_db(
        &mut conn,
        CreateItemInput {
            category_id: "cat-book".into(),
            title: "三体".into(),
            original_title: None,
            status: Some("in_progress".into()),
            cover_asset_id: None,
            cover_url: None,
            synopsis: None,
            release_date: None,
            release_year: Some(2008),
            creators: None,
            extra_metadata: None,
            provider_id: None,
            provider_name: None,
            external_id: None,
            source_url: None,
        },
    )
    .unwrap();

    // 1. 开启第 1 轮（仅填开始日期，结束日期留空 = 进行中）
    let r1 = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: book.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("初读".into()),
            content_md: "开始阅读第一部".into(),
            rating: None,
            progress_label: None,
            occurred_on: "2026-12-01".into(),
            ended_on: None,
            date_precision: Some("day".into()),
        },
    )
    .unwrap();
    assert_eq!(r1.round_number, Some(1));
    assert_eq!(r1.ended_on, None);
    assert_eq!(fetch_item_by_id(&conn, &book.id).unwrap().completed_count, 0);

    // 2. 第 1 轮尚未结束时，禁止开启第 2 轮完整品鉴
    let blocked = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: book.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("二刷".into()),
            content_md: "想提前开第二轮".into(),
            rating: None,
            progress_label: None,
            occurred_on: "2026-12-05".into(),
            ended_on: Some("2026-12-06".into()),
            date_precision: Some("day".into()),
        },
    );
    assert!(blocked.is_err());

    // 3. 进行中轮次期间允许正常写过程随记
    let note = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: book.id.clone(),
            parent_entry_id: Some(r1.id.clone()),
            entry_type: "progress_note".into(),
            title: None,
            content_md: "读到古筝行动非常震撼".into(),
            rating: None,
            progress_label: Some("第 21 章".into()),
            occurred_on: "2026-12-04".into(),
            ended_on: None,
            date_precision: Some("day".into()),
        },
    );
    assert!(note.is_ok());

    // 4. 补填第 1 轮结束日期（先测非法早于开始日期被拒，再测合法结束）
    assert!(update_entry_db(
        &mut conn,
        UpdateEntryInput {
            id: r1.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("初读".into()),
            content_md: "读完啦".into(),
            rating: Some(9.5),
            progress_label: None,
            occurred_on: "2026-12-01".into(),
            ended_on: Some("2026-11-30".into()),
            date_precision: "day".into(),
        },
    )
    .is_err());

    let r1_done = update_entry_db(
        &mut conn,
        UpdateEntryInput {
            id: r1.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("初读".into()),
            content_md: "读完啦".into(),
            rating: Some(9.5),
            progress_label: None,
            occurred_on: "2026-12-01".into(),
            ended_on: Some("2026-12-10".into()),
            date_precision: "day".into(),
        },
    )
    .unwrap();
    assert_eq!(r1_done.ended_on.as_deref(), Some("2026-12-10"));
    assert_eq!(fetch_item_by_id(&conn, &book.id).unwrap().completed_count, 1);

    // 5. 第 2 轮开始日期不得早于第 1 轮结束日期（区间重叠被拒）
    assert!(create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: book.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("二刷".into()),
            content_md: "重叠测试".into(),
            rating: None,
            progress_label: None,
            occurred_on: "2026-12-08".into(),
            ended_on: Some("2026-12-15".into()),
            date_precision: Some("day".into()),
        },
    )
    .is_err());

    // 6. 在第 1 轮结束后开启第 2 轮（可再次先不填结束日期）
    let r2 = create_entry_db(
        &mut conn,
        CreateEntryInput {
            item_id: book.id.clone(),
            parent_entry_id: None,
            entry_type: "full_round".into(),
            title: Some("二刷".into()),
            content_md: "开启二刷".into(),
            rating: None,
            progress_label: None,
            occurred_on: "2026-12-10".into(),
            ended_on: None,
            date_precision: Some("day".into()),
        },
    )
    .unwrap();
    assert_eq!(r2.round_number, Some(2));
    assert_eq!(fetch_item_by_id(&conn, &book.id).unwrap().completed_count, 1);
}
