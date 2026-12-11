//! Quy đổi số trang về trang A4 để tính khối lượng số hoá (11/12/2026).
//!
//! Hệ số theo cấp khổ ISO-A (TCVN 7285:2003): A4 = 1, A3 = 2, A2 = 4, A1 = 8, A0 = 16. Trang quét hiếm khi đúng
//! từng mm nên xếp theo KHỔ GẦN NHẤT về diện tích (ngưỡng là trung bình nhân của hai khổ liền nhau, tức ×√2);
//! trang nhỏ hơn A4 (A5, phiếu nhỏ) vẫn tính 1 trang; lớn hơn A0 tính như A0.
//!
//! Con số này chỉ dùng cho KHỐI LƯỢNG (tổng quan, báo cáo, định mức, gói việc, nghiệm thu). Trường "Số trang"
//! của từng văn bản trong mục lục / metadata nộp lưu vẫn là số trang thật.

use lopdf::{Document, Object, ObjectId};

/// Diện tích A4 tính bằng điểm PDF vuông (210 × 297 mm = 595,276 × 841,89 pt).
const A4_PT2: f64 = 595.276 * 841.89;

/// Hệ số quy đổi của một trang rộng × cao (điểm PDF, 1 pt = 1/72 inch).
pub fn he_so_a4(rong_pt: f64, cao_pt: f64) -> i32 {
    let ti_le = (rong_pt * cao_pt).abs() / A4_PT2;
    let can2 = std::f64::consts::SQRT_2;
    if !ti_le.is_finite() || ti_le < can2 {
        1
    } else if ti_le < 2.0 * can2 {
        2
    } else if ti_le < 4.0 * can2 {
        4
    } else if ti_le < 8.0 * can2 {
        8
    } else {
        16
    }
}

fn so(o: &Object) -> Option<f64> {
    match o {
        Object::Integer(n) => Some(*n as f64),
        Object::Real(r) => Some(f64::from(*r)),
        _ => None,
    }
}

/// MediaBox của trang, kế thừa từ nút cha nếu trang không khai.
fn media_box(doc: &Document, trang: ObjectId) -> Option<[f64; 4]> {
    let mut dict = doc.get_dictionary(trang).ok()?;
    for _ in 0..16 {
        if let Ok(mb) = dict.get(b"MediaBox") {
            let mang = match mb {
                Object::Array(a) => a,
                Object::Reference(r) => doc.get_object(*r).ok()?.as_array().ok()?,
                _ => return None,
            };
            let mut out = [0f64; 4];
            for (i, x) in mang.iter().take(4).enumerate() {
                out[i] = match x {
                    Object::Reference(r) => so(doc.get_object(*r).ok()?)?,
                    khac => so(khac)?,
                };
            }
            return Some(out);
        }
        let cha = dict.get(b"Parent").and_then(Object::as_reference).ok()?;
        dict = doc.get_dictionary(cha).ok()?;
    }
    None
}

/// Số trang quy đổi A4 của cả tệp PDF. `None` khi không đọc được cây trang (tệp hỏng): nơi gọi tự quyết
/// (thường lấy số trang thật). Trang không có MediaBox đọc được tính 1.
pub fn trang_a4(pdf: &[u8]) -> Option<i32> {
    let doc = Document::load_mem(pdf).ok()?;
    let trang = doc.get_pages();
    if trang.is_empty() {
        return None;
    }
    let mut tong: i32 = 0;
    for id in trang.values() {
        let he_so = match media_box(&doc, *id) {
            Some(m) => {
                let don_vi = doc
                    .get_dictionary(*id)
                    .ok()
                    .and_then(|d| d.get(b"UserUnit").ok())
                    .and_then(so)
                    .filter(|u| *u > 0.0)
                    .unwrap_or(1.0);
                he_so_a4((m[2] - m[0]) * don_vi, (m[3] - m[1]) * don_vi)
            }
            None => 1,
        };
        tong = tong.saturating_add(he_so);
    }
    Some(tong)
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::dictionary;

    const MM: f64 = 72.0 / 25.4;

    #[test]
    fn he_so_theo_kho_chuan() {
        for (r, c, k) in [(210.0, 297.0, 1), (297.0, 420.0, 2), (420.0, 594.0, 4), (594.0, 841.0, 8), (841.0, 1189.0, 16)] {
            assert_eq!(he_so_a4(r * MM, c * MM), k, "{r}×{c}");
            assert_eq!(he_so_a4(c * MM, r * MM), k, "xoay ngang {r}×{c}");
        }
    }

    #[test]
    fn kho_lech_xep_ve_kho_gan_nhat() {
        assert_eq!(he_so_a4(148.0 * MM, 210.0 * MM), 1, "A5 vẫn là 1");
        assert_eq!(he_so_a4(216.0 * MM, 330.0 * MM), 1, "F4 / Folio gần A4");
        assert_eq!(he_so_a4(216.0 * MM, 356.0 * MM), 1, "Legal gần A4");
        assert_eq!(he_so_a4(280.0 * MM, 400.0 * MM), 2, "A3 quét hụt mép");
        assert_eq!(he_so_a4(310.0 * MM, 440.0 * MM), 2, "A3 quét dư mép");
        assert_eq!(he_so_a4(900.0 * MM, 1300.0 * MM), 16, "lớn hơn A0 tính như A0");
        assert_eq!(he_so_a4(0.0, 0.0), 1);
    }

    #[test]
    fn tep_nhieu_kho() {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let mut kids = Vec::new();
        // A4 kế thừa MediaBox của nút cha, A3 ngang khai riêng, A0 khai bằng UserUnit 2 trên khung A2... (= A0).
        kids.push(doc.add_object(dictionary! { "Type" => "Page", "Parent" => pages_id }));
        kids.push(doc.add_object(dictionary! { "Type" => "Page", "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 1191.into(), 842.into()] }));
        kids.push(doc.add_object(dictionary! { "Type" => "Page", "Parent" => pages_id, "UserUnit" => 2,
            "MediaBox" => vec![0.into(), 0.into(), 1191.into(), 1684.into()] }));
        let n = kids.len() as i64;
        doc.objects.insert(pages_id, Object::Dictionary(dictionary! {
            "Type" => "Pages", "Count" => n,
            "Kids" => kids.into_iter().map(Object::Reference).collect::<Vec<_>>(),
            "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
        }));
        let cat = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        doc.trailer.set("Root", cat);
        let mut bytes = Vec::new();
        doc.save_to(&mut bytes).unwrap();
        assert_eq!(trang_a4(&bytes), Some(1 + 2 + 16));
        assert_eq!(trang_a4(b"khong phai pdf"), None);
    }
}
