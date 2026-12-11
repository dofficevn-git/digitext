// Copyright (c) 2026 DigiText. All rights reserved.
// Danh mục "Loại văn bản" để chọn ở màn xác nhận trường (11/12/2026):
//  - văn bản hành chính: Điều 7 Nghị định 30/2020/NĐ-CP về công tác văn thư (29 loại);
//  - văn bản của Đảng: Điều 5, Điều 6 Quy định 399-QĐ/TW ngày 09/01/2026 (25 thể loại + 8 giấy tờ hành chính),
//    thể thức theo Hướng dẫn 05-HD/VPTW ngày 27/5/2026.
// Hai danh mục trùng nhau phần lớn nên gộp một danh sách, xếp theo vần. Loại ngoài danh mục (Nghị định, Thông tư,
// Giấy phép...) vẫn nhập tay được ở màn xác nhận.

/** Điều 7 Nghị định 30/2020/NĐ-CP. */
const HANH_CHINH = [
  "Nghị quyết",
  "Quyết định",
  "Chỉ thị",
  "Quy chế",
  "Quy định",
  "Thông cáo",
  "Thông báo",
  "Hướng dẫn",
  "Chương trình",
  "Kế hoạch",
  "Phương án",
  "Đề án",
  "Dự án",
  "Báo cáo",
  "Biên bản",
  "Tờ trình",
  "Hợp đồng",
  "Công văn",
  "Công điện",
  "Bản ghi nhớ",
  "Bản thỏa thuận",
  "Giấy ủy quyền",
  "Giấy mời",
  "Giấy giới thiệu",
  "Giấy nghỉ phép",
  "Phiếu gửi",
  "Phiếu chuyển",
  "Phiếu báo",
  "Thư công",
];

/** Điều 5, Điều 6 Quy định 399-QĐ/TW: những loại chưa có ở danh mục hành chính. */
const DANG_THEM = [
  "Cương lĩnh chính trị",
  "Điều lệ Đảng",
  "Chiến lược",
  "Kết luận",
  "Thông tri",
  "Tuyên bố",
  "Lời kêu gọi",
  "Quy hoạch",
  "Giấy chứng nhận",
  "Giấy đi đường",
];

const soSanh = new Intl.Collator("vi").compare;

/** Danh mục để chọn, xếp theo vần tiếng Việt. */
export const LOAI_VAN_BAN: string[] = [...HANH_CHINH, ...DANG_THEM].sort(soSanh);

/** Chữ viết tắt tên loại (Phụ lục III NĐ 30/2020; ký hiệu văn bản Đảng). "QĐ" bên Đảng dùng cho cả Quy định, lấy
 * nghĩa thường gặp hơn là Quyết định, người làm chọn lại nếu khác. Bỏ qua chữ tắt hai nghĩa sau khi bỏ dấu
 * (HD / HĐ, ĐA / DA). */
const VIET_TAT: Record<string, string> = {
  nq: "Nghị quyết",
  qd: "Quyết định",
  ct: "Chỉ thị",
  qc: "Quy chế",
  qyd: "Quy định",
  tc: "Thông cáo",
  tb: "Thông báo",
  ctr: "Chương trình",
  kh: "Kế hoạch",
  pa: "Phương án",
  bc: "Báo cáo",
  bb: "Biên bản",
  ttr: "Tờ trình",
  cv: "Công văn",
  cd: "Công điện",
  bgn: "Bản ghi nhớ",
  btt: "Bản thỏa thuận",
  guq: "Giấy ủy quyền",
  gm: "Giấy mời",
  ggt: "Giấy giới thiệu",
  gnp: "Giấy nghỉ phép",
  pg: "Phiếu gửi",
  pc: "Phiếu chuyển",
  pb: "Phiếu báo",
  kl: "Kết luận",
  qh: "Quy hoạch",
};

/** Bỏ dấu, chữ thường, gộp khoảng trắng: "QUYẾT  ĐỊNH" → "quyet dinh". */
function khongDau(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const THEO_TEN = new Map(LOAI_VAN_BAN.map((t) => [khongDau(t), t]));

/**
 * Đưa giá trị máy đọc về đúng tên trong danh mục: không phân biệt hoa thường / dấu / kiểu gõ dấu
 * ("QUYẾT ĐỊNH", "Bản thoả thuận"), bỏ phần chú trong ngoặc ("Nghị quyết (cá biệt)"), nhận chữ viết tắt ("TTr").
 * Không khớp thì trả null, giá trị gốc được giữ nguyên.
 */
export function chuanLoaiVanBan(giaTri: string): string | null {
  const k = khongDau(giaTri.replace(/\(.*?\)/g, " ").replace(/[.:;,]+$/g, ""));
  if (!k) return null;
  return THEO_TEN.get(k) ?? VIET_TAT[k] ?? null;
}
