//! Tính số trang quy đổi A4 (`documents.a4_pages`, migration 0041) ở nền.
//!
//! Một vòng lặp duy nhất, chạy chậm có chủ ý để không tranh ổ đĩa / kho với OCR: lấy từng lô tài liệu chưa tính
//! (mới nhất trước, nên tệp vừa đẩy lên có số quy đổi trong vài phút, tài liệu cũ được lấp dần), tải PDF từ kho,
//! đọc khổ từng trang (`digitext_pdf::quy_doi_a4`), ghi lại. Tệp không đọc được khổ (không còn trong kho, không
//! phải PDF, PDF hỏng) thì ghi bằng số trang thật để không quay lại mãi; chưa biết cả số trang thì ghi 0.
//!
//! Biến môi trường: `DIGITEXT_A4_TAT=1` tắt hẳn; `DIGITEXT_A4_NGHI_MS` (mặc định 150) nghỉ giữa hai tài liệu.

use sqlx::PgPool;
use std::time::Duration;
use tokio_util::sync::CancellationToken;

const LO: i64 = 50;

/// Nghỉ `d`, trả false nếu được lệnh dừng trong lúc nghỉ.
async fn nghi(d: Duration, tok: &CancellationToken) -> bool {
    tokio::select! {
        _ = tok.cancelled() => false,
        _ = tokio::time::sleep(d) => true,
    }
}

/// Đọc PDF của tài liệu: bản gốc đẩy lên, không còn (đã dọn sau khi có PDF/A) thì bản PDF/A, rồi bản đã ký.
async fn tai_pdf(
    store: &dyn digitext_storage::ObjectStore,
    project_id: uuid::Uuid,
    doc_id: uuid::Uuid,
    storage_path: &str,
) -> Result<Option<Vec<u8>>, String> {
    let mut khoa: Vec<String> = Vec::new();
    if !storage_path.is_empty() {
        khoa.push(storage_path.to_string());
    }
    khoa.push(digitext_storage::f_2qs(project_id, doc_id));
    khoa.push(digitext_storage::f_2fc(project_id, doc_id));
    for k in khoa {
        match store.get(&k).await {
            Ok(Some(b)) => return Ok(Some(b)),
            Ok(None) => continue,
            Err(e) => return Err(format!("{k}: {e}")),
        }
    }
    Ok(None)
}

pub async fn chay(pool: &PgPool, store: &dyn digitext_storage::ObjectStore, tok: &CancellationToken) -> sqlx::Result<()> {
    if std::env::var("DIGITEXT_A4_TAT").map(|v| v.trim() == "1").unwrap_or(false) {
        tracing::info!("quy đổi trang A4: đã tắt bằng DIGITEXT_A4_TAT");
        return Ok(());
    }
    let nghi_ms = std::env::var("DIGITEXT_A4_NGHI_MS").ok().and_then(|s| s.trim().parse::<u64>().ok()).unwrap_or(150);
    // Cột chưa có (chưa áp 0041): không coi là lỗi làm sập worker, thử lại sau.
    let mut tong: u64 = 0;
    loop {
        if tok.is_cancelled() {
            return Ok(());
        }
        let lo = match digitext_db::documents::a4_cho_tinh(pool, LO).await {
            Ok(v) => v,
            Err(e) => {
                tracing::warn!(error = %e, "quy đổi trang A4: chưa đọc được danh sách (chưa áp migration 0041?) — thử lại sau 10 phút");
                if !nghi(Duration::from_secs(600), tok).await {
                    return Ok(());
                }
                continue;
            }
        };
        if lo.is_empty() {
            if tong > 0 {
                tracing::info!(tong, "quy đổi trang A4: đã tính hết tài liệu đang chờ");
                tong = 0;
            }
            if !nghi(Duration::from_secs(60), tok).await {
                return Ok(());
            }
            continue;
        }
        for (id, project_id, storage_path, page_count) in lo {
            if tok.is_cancelled() {
                return Ok(());
            }
            let that = page_count.unwrap_or(0).max(0);
            let a4 = match tai_pdf(store, project_id, id, &storage_path).await {
                Ok(Some(bytes)) => tokio::task::spawn_blocking(move || digitext_pdf::quy_doi_a4::trang_a4(&bytes))
                    .await
                    .ok()
                    .flatten()
                    .unwrap_or(that),
                Ok(None) => that,
                Err(e) => {
                    // Kho lỗi tạm thời: để nguyên NULL, lượt sau thử lại; nghỉ dài để không dội kho đang trục trặc.
                    tracing::warn!(document = %id, error = %e, "quy đổi trang A4: kho lỗi — thử lại sau");
                    if !nghi(Duration::from_secs(120), tok).await {
                        return Ok(());
                    }
                    break;
                }
            };
            digitext_db::documents::dat_a4(pool, id, a4).await?;
            tong += 1;
            if tong % 1000 == 0 {
                tracing::info!(tong, "quy đổi trang A4: đang tính");
            }
            if nghi_ms > 0 && !nghi(Duration::from_millis(nghi_ms), tok).await {
                return Ok(());
            }
        }
    }
}
