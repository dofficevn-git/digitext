-- 0041: số trang quy đổi A4 của tài liệu (11/12/2026).
--
-- Khối lượng số hoá tính theo trang A4: A3 = 2, A2 = 4, A1 = 8, A0 = 16 (TCVN 7285:2003, xếp theo khổ gần nhất).
-- `page_count` vẫn là số trang thật (OCR, kiểm PDF, metadata văn bản dùng số này); `a4_pages` chỉ dùng cho các số
-- khối lượng (tổng quan, báo cáo, định mức, tiến độ hợp đồng). NULL = chưa tính: worker đọc khổ từng trang PDF
-- rồi ghi (crates/digitext-ocr/src/a4_worker.rs); trong lúc chờ, mọi câu tổng hợp dùng COALESCE(a4_pages, page_count).
--
-- Chạy lại được. Sau khi worker tính xong tài liệu cũ, dựng lại số liệu ngày:
--   SELECT dashboard_rollup((SELECT min(day) FROM dashboard_daily), current_date);

ALTER TABLE documents ADD COLUMN IF NOT EXISTS a4_pages integer;

-- Worker quét "chưa tính" theo thứ tự mới nhất trước: chỉ mục riêng phần để lượt quét không phải đọc cả bảng.
CREATE INDEX IF NOT EXISTS documents_a4_cho_tinh_idx ON documents (uploaded_at DESC) WHERE a4_pages IS NULL;

-- dashboard_rollup (0021): "trang quét" theo ngày lấy số quy đổi. Hàm dài nên chỉ thay đúng một biểu thức trong thân
-- hàm đang chạy thay vì chép lại cả hàm; không tìm thấy biểu thức thì báo lỗi để người áp biết mà sửa tay.
DO $$
DECLARE
    than text;
    cu  constant text := 'COALESCE(page_count, 0) AS pages';
    moi constant text := 'COALESCE(a4_pages, page_count, 0) AS pages';
BEGIN
    SELECT pg_get_functiondef('dashboard_rollup(date, date)'::regprocedure) INTO than;
    IF position(moi IN than) > 0 THEN
        RETURN;
    END IF;
    IF position(cu IN than) = 0 THEN
        RAISE EXCEPTION '0041: không tìm thấy biểu thức trang quét trong dashboard_rollup';
    END IF;
    EXECUTE replace(than, cu, moi);
END $$;
