// Copyright (c) 2026 DigiText. All rights reserved.
// Màn bóc tách trường một tài liệu: trang ảnh bên trái (khung ô kéo được), 16 trường bên phải, thanh Lưu / Duyệt
// cố định đáy. `workMode`: cộng tác viên làm mục trong gói việc, chỉ Lưu; `footer`: nút thêm (Trước / Tiếp / Xác nhận).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { V41p } from "@/live/useLive";
import { V460 } from "@/state";
import { V3z9 } from "@/domain/permissions";
import { V4en, V4f5, V4ep, type V4eh } from "@/api/docs";
import V4hr, { type V4hp } from "../dossier/ReviewControls";
import { V40p, demTrangPdf } from "@/api/archive";
import { V4fh, V4fg, type V4fe } from "@/api/ocr";
import { V4hz, V4hv, V4hw, V4hu, V4i0, type V4hy } from "./pageChunks";
import { V4gv, V4gt, type V4gk } from "../dossier/ocrBoxes";
import V4h3 from "../dossier/OcrBoxLayer";
import { V4gb, V4fq, V4fo, V4fw, V4g8, V4fz, V4g7, V4fn, V4fv, V4fy, type V4fs } from "./ocrLogic";
import { Badge, Banner, Button, ErrorBanner, IconButton, Input, Select, Skeleton, Tip, errorText, notifyError, toast } from "@/ui";
import { LopChuTrang, useLopChu } from "./LopChu";
import { LOAI_VAN_BAN, chuanLoaiVanBan } from "@/domain/loaiVanBan";

const khoa = (pageNo: number, key: string) => `${pageNo}|${key}`;
const CHUA_CO = "Chưa có, nhập tay nếu văn bản có";
const coGiaTri = (m: Record<string, unknown>) => Object.keys(m).length > 0;
/** Dòng cuối ô chọn "Loại văn bản": chuyển sang ô nhập tay cho loại ngoài danh mục. */
const LOAI_KHAC = "__khac__";

// ---- Trường ở màn xác nhận (30/11/2026): gộp, ẩn và trường chọn giá trị. Khoá lưu ở máy chủ giữ nguyên.
/** Trường chính ← trường phụ đã gộp vào: giá trị máy đọc ở trường phụ hiện làm gợi ý, bấm để thêm. */
const GOP: Record<string, { phu: string; nhan: string; nhanPhu: string; noi: (chinh: string, phu: string) => string }> = {
  nguoiKy: { phu: "butTich", nhan: "Người ký, bút tích", nhanPhu: "Bút tích máy đọc", noi: (c, p) => (c ? `${c}; ${p}` : p) },
  coQuanBanHanh: { phu: "coQuanChuQuan", nhan: "CQ chủ quản, ban hành", nhanPhu: "CQ chủ quản máy đọc", noi: (c, p) => (c ? `${p} - ${c}` : p) },
};
/** Không hiện ở màn xác nhận: hai trường đã gộp và "Trang số". */
const AN = new Set(["butTich", "coQuanChuQuan", "trangSo"]);
const LUA_CHON: Record<string, string[]> = {
  tinhTrangVatLy: ["Tốt", "Bình thường", "Hỏng"],
  doTinCay: ["Số hóa", "Gốc điện tử", "Hỗn hợp"],
  cheDoSuDung: ["Công khai", "Sử dụng có điều kiện", "Hạn chế sử dụng"],
};
/** Trường còn trống thì điền sẵn (2/12/2026): người làm chỉ chọn lại khi văn bản khác mặc định. */
const MAC_DINH: Record<string, string> = { cheDoSuDung: "Công khai", doTinCay: "Số hóa", tinhTrangVatLy: "Bình thường" };
/** Số thứ tự văn bản = đoạn số sau dấu chấm cuối của tên tệp: "G06.94.01.2013.10.01.0000006.pdf" → "0000006". */
function sttTuTenTep(filename: string): string {
  const ten = filename.replace(/\.[A-Za-z0-9]{1,5}$/, "");
  const i = ten.lastIndexOf(".");
  const duoi = i >= 0 ? ten.slice(i + 1).trim() : "";
  return /^\d+$/.test(duoi) ? duoi : "";
}
const MUC_PHONG = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const chua = (lon: string, nho: string) => lon.toLocaleLowerCase("vi").includes(nho.trim().toLocaleLowerCase("vi"));

function TextareaTuGian({ value, onChange, placeholder, id }: { value: string; onChange: (v: string) => void; placeholder?: string; id?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [scroll, setScroll] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const g = V4gb(el.scrollHeight);
    el.style.height = `${g.height}px`;
    setScroll(g.scroll);
  }, [value]);
  return <textarea ref={ref} id={id} className="inp w-full resize-none box-border" rows={1} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} style={{ overflowY: scroll ? "auto" : "hidden" }} />;
}

export interface V4i6 {
  id: string;
  filename: string;
  sizeBytes?: number;
  reviewStatus: V4eh | string;
  reviewedAt?: string | null;
  reviewNote?: string | null;
}

export default function V4i7({
  doc,
  onBack,
  workMode = false,
  footer,
  dauMan,
  luuRef,
  luuXong = "Kiểm tra đủ rồi thì bấm Xác nhận hoàn thành.",
}: {
  doc: V4i6;
  onBack: () => void;
  workMode?: boolean;
  footer?: ReactNode;
  /** Nút đặt ở đầu màn, cạnh tên tệp (Từ chối / Duyệt ở chi tiết gói) để khỏi cuộn xuống cuối. */
  dauMan?: ReactNode;
  /** Màn ngoài (Việc của tôi, chi tiết gói) gọi để ghi các ô đang gõ dở trước khi xác nhận / duyệt. Trả false = lưu lỗi. */
  luuRef?: MutableRefObject<(() => Promise<boolean>) | null>;
  /** Câu nhắc sau khi bấm Lưu ở chế độ gói việc. */
  luuXong?: string;
}) {
  const { session } = V460();
  const coQuyenDuyet = !workMode && V3z9(session?.permissions, "document.review");

  const [review, setReview] = useState<V4hp>({ id: doc.id, filename: doc.filename, reviewStatus: doc.reviewStatus, reviewedAt: doc.reviewedAt ?? null, reviewNote: doc.reviewNote ?? null });
  const [pages, setPages] = useState<string[]>([]);
  const [pdfPath, setPdfPath] = useState<string | null>(null);
  const [conTrang, setConTrang] = useState(false);
  const [dangNapThem, setDangNapThem] = useState(false);
  const [tienDoTai, setTienDoTai] = useState<V4hy | null>(null);
  const [loiTrang, setLoiTrang] = useState<string | null>(null);
  const cuon = useRef<HTMLDivElement>(null);
  const dangNap = useRef(false);
  const [kichThuoc, setKichThuoc] = useState<Record<number, { w: number; h: number }>>({});
  const [fieldsRaw, setFieldsRaw] = useState<V4fe[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [bboxDrafts, setBboxDrafts] = useState<Record<string, number[]>>({});
  const [chonKhoa, setChonKhoa] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  /** Id tài liệu đã nạp trường xong (nạp lỗi thì để null, không điền sẵn kẻo đè giá trị thật). */
  const [napXong, setNapXong] = useState<string | null>(null);
  const daDienSan = useRef<string | null>(null);
  const [loaiNhapTay, setLoaiNhapTay] = useState<string | null>(null);
  const [phong, setPhong] = useState(1);
  const doiPhong = useCallback((buoc: number) => {
    setPhong((p) => MUC_PHONG[Math.max(0, Math.min(MUC_PHONG.length - 1, MUC_PHONG.indexOf(p) + buoc))] ?? 1);
  }, []);

  const napFields = useCallback(async () => {
    setFieldsRaw(await V4fg(doc.id));
  }, [doc.id]);
  V41p(napFields, { topics: ["ocrFields"], skipInitial: true });

  useEffect(() => {
    let off: (() => void) | null = null;
    let cancelled = false;
    void V4ep((p) => {
      if (p.id === doc.id) setTienDoTai({ received: p.received, total: p.total });
    }).then((u) => {
      if (cancelled) u();
      else off = u;
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, [doc.id]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr(null);
    setDrafts({});
    setLoaiNhapTay(null);
    setBboxDrafts({});
    setPages([]);
    setKichThuoc({});
    setPdfPath(null);
    setConTrang(false);
    setLoiTrang(null);
    setTienDoTai(null);
    dangNap.current = false;
    setNapXong(null);
    Promise.all([
      napFields()
        .then(() => alive && setNapXong(doc.id))
        .catch((e) => alive && setErr(e)),
      V4en(doc.id, doc.sizeBytes)
        .then(async (r) => {
          const { from, count } = V4hu(0);
          const p = await V40p(r.path, from, count);
          if (!alive) return;
          setPdfPath(r.path);
          setPages(p);
          setConTrang(V4hv(p.length, count));
        })
        .catch((e) => {
          if (!alive) return;
          setPages([]);
          setLoiTrang(errorText(e));
        }),
    ]).finally(() => {
      if (alive) setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [doc.id, doc.sizeBytes, napFields]);

  const napToiTrang = useCallback(
    async (den: number) => {
      if (!pdfPath || !conTrang || dangNap.current) return;
      dangNap.current = true;
      setDangNapThem(true);
      try {
        let co = pages.length;
        let con = true;
        const them: string[] = [];
        while (con && co < den) {
          const { from, count } = V4hu(co);
          const p = await V40p(pdfPath, from, count);
          them.push(...p);
          co += p.length;
          con = V4hv(p.length, count);
        }
        if (them.length > 0) setPages((cu) => [...cu, ...them]);
        setConTrang(con);
      } catch (e) {
        setLoiTrang(errorText(e));
        setConTrang(false);
      } finally {
        dangNap.current = false;
        setDangNapThem(false);
      }
    },
    [pdfPath, conTrang, pages.length],
  );
  const napThem = useCallback(() => napToiTrang(pages.length + 1), [napToiTrang, pages.length]);

  // Tổng số trang hiện ngay ở đầu màn: trang nạp dần theo lúc cuộn nên phải hỏi riêng số trang của tệp.
  const [tongTrangTep, setTongTrangTep] = useState<number | null>(null);
  useEffect(() => {
    setTongTrangTep(null);
    if (!pdfPath) return;
    let alive = true;
    demTrangPdf(pdfPath)
      .then((n) => alive && n > 0 && setTongTrangTep(n))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pdfPath]);
  const tongSoTrang = tongTrangTep ?? (!loading && !conTrang && pages.length > 0 ? pages.length : null);

  const fields = useMemo(() => V4fy(V4fv(fieldsRaw)).filter((f) => !AN.has(f.fieldKey)), [fieldsRaw]);
  const soCoGiaTri = useMemo(() => V4fz(fields), [fields]);
  // Điền sẵn một lần cho mỗi tài liệu: số thứ tự lấy từ tên tệp, ba trường chọn lấy giá trị thường gặp.
  // Chỉ điền ô đang trống và để ở dạng "chưa lưu" để người làm còn sửa; Lưu / Xác nhận hoàn thành mới ghi.
  useEffect(() => {
    if (napXong !== doc.id || daDienSan.current === doc.id) return;
    daDienSan.current = doc.id;
    const san: Record<string, string> = { ...MAC_DINH, thuTu: sttTuTenTep(doc.filename) };
    const them: Record<string, string> = {};
    for (const f of fields) {
      const v = san[f.fieldKey];
      if (v && !f.value.trim()) them[khoa(f.pageNo, f.fieldKey)] = v;
      // Loại văn bản máy đọc ("QUYẾT ĐỊNH", "TTr") đưa về đúng tên trong danh mục NĐ 30/2020 và QĐ 399-QĐ/TW.
      if (f.fieldKey === "loaiVanBan" && f.value.trim()) {
        const chuan = chuanLoaiVanBan(f.value);
        if (chuan && chuan !== f.value) them[khoa(f.pageNo, f.fieldKey)] = chuan;
      }
    }
    if (coGiaTri(them)) setDrafts((d) => ({ ...them, ...d }));
  }, [napXong, doc.id, doc.filename, fields]);
  // Phóng to ảnh (8/12/2026): lăn chuột thường là cuộn lên xuống trang; BẤM ĐÚP vào chỗ cần xem thì phóng 200% tại
  // đó, bấm đúp lần nữa về 100%; Ctrl + lăn chuột đổi từng mức. Bấm đúp vào chữ (khi Chọn chữ đang bật) vẫn là bôi đen từ.
  // Gắn tay vì onWheel của React không chặn được cuộn.
  const phongRef = useRef(1);
  phongRef.current = phong;
  /** Điểm dưới con trỏ lúc lăn (tỷ lệ trong vùng cuộn) để sau khi đổi cỡ vẫn nằm dưới con trỏ. */
  const neo = useRef<{ fx: number; fy: number; mx: number; my: number } | null>(null);
  useEffect(() => {
    const el = cuon.current;
    if (!el) return;
    const datNeo = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      neo.current = { fx: (el.scrollLeft + mx) / Math.max(1, el.scrollWidth), fy: (el.scrollTop + my) / Math.max(1, el.scrollHeight), mx, my };
    };
    const lan = (e: WheelEvent) => {
      if (!e.ctrlKey || e.deltaY === 0) return;
      e.preventDefault();
      const to = e.deltaY < 0;
      const p = phongRef.current;
      if (to ? p >= MUC_PHONG[MUC_PHONG.length - 1] : p <= MUC_PHONG[0]) return;
      datNeo(e);
      doiPhong(to ? 1 : -1);
    };
    const bamDup = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || !t.closest("[data-trang]")) return; // ngoài trang (dòng "Xem thêm trang"…)
      if (t.tagName === "SPAN" && (t.textContent ?? "").trim()) return; // bấm đúp vào chữ = bôi đen từ đó
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      datNeo(e);
      setPhong(phongRef.current > 1 ? 1 : 2);
    };
    el.addEventListener("wheel", lan, { passive: false });
    el.addEventListener("dblclick", bamDup);
    return () => {
      el.removeEventListener("wheel", lan);
      el.removeEventListener("dblclick", bamDup);
    };
  }, [doiPhong]);
  useLayoutEffect(() => {
    const el = cuon.current;
    const n = neo.current;
    neo.current = null;
    if (!el || !n) return;
    el.scrollLeft = n.fx * el.scrollWidth - n.mx;
    el.scrollTop = n.fy * el.scrollHeight - n.my;
  }, [phong]);
  const tongTruong = V4fn.length - AN.size;
  /** Giá trị máy đọc của các trường phụ đã gộp (lấy bản có giá trị đầu tiên). */
  const giaTriPhu = useMemo(() => {
    const m: Record<string, string> = {};
    for (const f of V4fv(fieldsRaw)) if (AN.has(f.fieldKey) && f.value.trim() && !(f.fieldKey in m)) m[f.fieldKey] = f.value.trim();
    return m;
  }, [fieldsRaw]);
  // Bôi đen chữ bật sẵn (8/12/2026): mở tài liệu là kéo chuột chọn chữ được ngay. Tắt đi khi cần kéo sửa khung trường.
  const [chonChu, setChonChu] = useState(true);
  const lopChu = useLopChu(pdfPath, chonChu);
  const daBaoKhongChu = useRef(false);
  /** Chỉ báo "không có lớp chữ" khi người dùng tự bấm bật; bật sẵn thì im lặng. */
  const tuBamChonChu = useRef(false);
  useEffect(() => {
    daBaoKhongChu.current = false;
    tuBamChonChu.current = false;
    setChonChu(true);
  }, [doc.id]);
  useEffect(() => {
    if (lopChu.loi && tuBamChonChu.current) notifyError(lopChu.loi, "nạp lớp chữ");
  }, [lopChu.loi]);
  const demChu = useCallback((pageNo: number, soManh: number) => {
    if (pageNo !== 1 || soManh > 0 || daBaoKhongChu.current || !tuBamChonChu.current) return;
    daBaoKhongChu.current = true;
    toast.info("Trang 1 không có lớp chữ để bôi đen.", { description: "Tệp chưa qua bước PDF 2 lớp hoặc trang không có chữ máy đọc được." });
  }, []);
  const thayDoi = useMemo(() => V4g8(fields, { drafts, bboxDrafts }), [fields, drafts, bboxDrafts]);
  const giaTri = (f: V4fs) => drafts[khoa(f.pageNo, f.fieldKey)] ?? f.value;
  const bbox = (f: V4fs) => bboxDrafts[khoa(f.pageNo, f.fieldKey)] ?? f.bbox;
  const chuaLuu = (f: V4fs) => V4g7(f, { drafts, bboxDrafts });
  const doiKhung = (b: V4gk) => setBboxDrafts((m) => ({ ...m, [b.key]: V4gv(b) }));

  const ghiThayDoi = async () => {
    for (const s of thayDoi) {
      await V4fh({ documentId: doc.id, pageNo: s.pageNo, fieldKey: s.fieldKey, value: s.value, engineVersionId: s.engineVersionId || undefined, bbox: s.bbox ?? undefined, verified: true });
    }
    await napFields();
    setDrafts({});
    setBboxDrafts({});
  };
  // Xác nhận hoàn thành / Duyệt ở màn ngoài phải ghi các ô đang gõ dở trước, không thì giá trị vừa nhập mất.
  const luuDangGo = async (): Promise<boolean> => {
    if (thayDoi.length === 0) return true;
    setSaving(true);
    setErr(null);
    try {
      await ghiThayDoi();
      return true;
    } catch (e) {
      setErr(e);
      notifyError(e, "lưu trường");
      return false;
    } finally {
      setSaving(false);
    }
  };
  useEffect(() => {
    if (!luuRef) return;
    luuRef.current = luuDangGo;
    return () => {
      luuRef.current = null;
    };
  });

  const luu = async () => {
    setSaving(true);
    setErr(null);
    try {
      await ghiThayDoi();
      const chiKhoangTrang = thayDoi.length === 0 && (coGiaTri(drafts) || coGiaTri(bboxDrafts));
      const daLuu = thayDoi.length > 0 ? `Đã lưu ${thayDoi.length} trường.` : chiKhoangTrang ? "Không có thay đổi thực sự, chỉ khác khoảng trắng." : "Không có gì để lưu.";
      if (workMode) toast.success(daLuu, { description: luuXong });
      else if (!coQuyenDuyet) toast.success(daLuu, { description: "Bạn không có quyền duyệt nên trạng thái duyệt giữ nguyên." });
      else if (review.reviewStatus === "approved") toast.success(daLuu, { description: "Tài liệu đã ở trạng thái đã duyệt." });
      else {
        const r = await V4f5(doc.id, "approved");
        setReview((v) => ({ ...v, ...r }));
        toast.success(`${daLuu} Đã duyệt tài liệu này.`);
      }
    } catch (e) {
      setErr(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card p-0 overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <IconButton label="Về danh sách" icon="truoc" onClick={onBack} />
        <b className="min-w-0 truncate">{doc.filename}</b>
        {!workMode && (
          <span className="whitespace-nowrap">
            <V4hr
              doc={review}
              canReview={coQuyenDuyet}
              showApprove={false}
              onReviewed={(r) => {
                setReview((v) => ({ ...v, ...r }));
                setErr(null);
                toast.success(r.reviewStatus === "approved" ? "Đã duyệt tài liệu này." : r.reviewStatus === "rejected" ? "Đã từ chối tài liệu này." : "Đã mở lại để soát tiếp.");
              }}
              onError={(m) => notifyError(m, "duyệt")}
            />
          </span>
        )}
        <div className="flex-1" />
        {dauMan}
        {tongSoTrang !== null && (
          <Badge tone="gray" className="whitespace-nowrap text-base">
            {tongSoTrang} trang
          </Badge>
        )}
        <span className="flex items-center gap-0.5 whitespace-nowrap">
          <IconButton label="Thu nhỏ ảnh (Ctrl + lăn chuột)" icon="bo" size="sm" disabled={phong <= MUC_PHONG[0]} onClick={() => doiPhong(-1)} />
          <Tip text="Về cỡ vừa khung">
            <button type="button" className="min-w-11 rounded px-1 text-sm tabular-nums text-fg-subtle hover:bg-surface-hover" onClick={() => setPhong(1)}>
              {Math.round(phong * 100)}%
            </button>
          </Tip>
          <IconButton label="Phóng to ảnh (bấm đúp vào trang, hoặc Ctrl + lăn chuột)" icon="them" size="sm" disabled={phong >= MUC_PHONG[MUC_PHONG.length - 1]} onClick={() => doiPhong(1)} />
        </span>
        <Tip text={chonChu ? "Kéo chuột trên trang để bôi đen chữ: Ctrl+C để chép, Ctrl+V vào ô trường. Bấm để tắt khi cần kéo sửa khung trường." : "Đang sửa khung trường. Bấm để bôi đen được chữ trên trang."}>
          <span>
            <Button size="sm" variant={chonChu ? "primary" : "secondary"} loading={chonChu && lopChu.dangNap} disabled={!pdfPath} onClick={() => { tuBamChonChu.current = true; setChonChu((v) => !v); }}>
              Chọn chữ
            </Button>
          </span>
        </Tip>
        <IconButton label="Tải lại trường" icon="lamMoi" size="sm" onClick={() => void napFields()} />
      </div>

      {err !== null && <ErrorBanner error={err} className="mx-4 mb-3" />}

      <div className="flex items-start gap-3 p-3">
        <div
          ref={cuon}
          onScroll={(e) => {
            if (conTrang && !dangNapThem && V4hw(e.currentTarget)) void napThem();
          }}
          className="grow shrink basis-[55%] max-h-[72vh] overflow-auto"
        >
          {loading ? (
            <div className="p-4 text-sm text-fg-subtle">{V4hz(tienDoTai)}</div>
          ) : pages.length === 0 ? (
            <Banner tone={loiTrang ? "danger" : "info"} className="m-2">
              {loiTrang ?? "Không hiển thị được nội dung vì tệp không phải PDF ảnh."}
            </Banner>
          ) : (
            pages.map((src, i) => {
              const soTrang = i + 1;
              const size = kichThuoc[soTrang];
              const boxes = size
                ? V4fw(fields, soTrang)
                    .map((f) => V4gt(khoa(soTrang, f.fieldKey), bbox(f), giaTri(f), f.confidence, f.fieldKey))
                    .filter((b): b is V4gk => b != null)
                : [];
              return (
                <div key={i} data-trang={soTrang} className="relative mb-2.5 border border-border" style={phong === 1 ? undefined : { width: `${phong * 100}%` }}>
                  <V4h3
                    src={src}
                    boxes={boxes}
                    pageW={size?.w ?? 0}
                    pageH={size?.h ?? 0}
                    selectedKey={chonKhoa}
                    onSelect={setChonKhoa}
                    onChange={doiKhung}
                    boxLabel={(b) => V4fo(b.field ?? "")}
                    boxColorFn={(b) => V4fq(b.field ?? b.key)}
                    onNatural={(w, h) => setKichThuoc((m) => (m[soTrang]?.w === w && m[soTrang]?.h === h ? m : { ...m, [soTrang]: { w, h } }))}
                  />
                  {chonChu && lopChu.doc && <LopChuTrang doc={lopChu.doc} pageNo={soTrang} onDem={demChu} />}
                </div>
              );
            })
          )}
          {!loading && pages.length > 0 && (
            <div className="flex items-center gap-2 px-1 pb-3 pt-1.5 text-sm text-fg-subtle">
              <span>{V4i0(pages.length, conTrang, dangNapThem)}</span>
              {conTrang && !dangNapThem && (
                <Button size="sm" icon="xuong" onClick={() => void napThem()}>
                  Xem thêm trang
                </Button>
              )}
            </div>
          )}
          {loiTrang && pages.length > 0 && <p className="px-1 pb-3 text-sm text-danger-700">{loiTrang}</p>}
        </div>

        <div className="grow shrink basis-[45%] max-h-[72vh] overflow-auto">
          {!loading && (
            <p className="mb-2 px-0.5 text-sm text-fg-subtle">
              Đã có giá trị <b>{soCoGiaTri}</b>/{tongTruong} trường. Trường trống là máy chưa bóc được, nhập tay rồi bấm {coQuyenDuyet ? "Duyệt" : "Lưu"} ở cuối màn.
            </p>
          )}
          {loading ? (
            <Skeleton.Rows rows={8} />
          ) : (
            fields.map((f) => {
              const k = khoa(f.pageNo, f.fieldKey);
              const inputId = `ocr-field-${k.replace(/[^a-zA-Z0-9]/g, "-")}`;
              const khungSua = k in bboxDrafts;
              const dangChon = chonKhoa === k;
              const gop = GOP[f.fieldKey];
              const phu = gop ? giaTriPhu[gop.phu] : undefined;
              const luaChon = LUA_CHON[f.fieldKey];
              const dat = (v: string) => setDrafts((d) => ({ ...d, [k]: v }));
              return (
                <div
                  key={k}
                  className="card mb-2 p-2.5"
                  style={{ borderLeft: `4px ${f.placeholder ? "dashed" : "solid"} ${V4fq(f.fieldKey)}`, outline: dangChon ? "2px solid var(--color-brand-500)" : "none" }}
                  onFocusCapture={() => {
                    setChonKhoa(k);
                    if (f.pageNo > pages.length) void napToiTrang(f.pageNo);
                  }}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span aria-hidden className="size-2.5 flex-none rounded-sm" style={{ background: V4fq(f.fieldKey) }} />
                    <label htmlFor={inputId} className="font-semibold">
                      {gop?.nhan ?? f.label}
                    </label>
                    <span className="text-xs text-fg-subtle">trang {f.pageNo}</span>
                    {f.placeholder ? <Badge tone="gray">chưa có</Badge> : f.corrected ? <Badge tone="ok">đã soát</Badge> : <Badge tone="gray">máy bóc</Badge>}
                    {khungSua && <Badge tone="gray">khung đã sửa</Badge>}
                    {chuaLuu(f) && <Badge tone="warn">chưa lưu</Badge>}
                    {f.confidence != null && !f.corrected && (
                      <Tip text="Độ tin cậy máy bóc">
                        <span className="text-xs text-fg-subtle">{Math.round(f.confidence * 100)}%</span>
                      </Tip>
                    )}
                    <div className="flex-1" />
                    {f.verified && <Badge tone="ok">đã xác nhận</Badge>}
                  </div>
                  {f.fieldKey === "trichYeu" ? (
                    <TextareaTuGian id={inputId} placeholder={f.placeholder ? CHUA_CO : undefined} value={giaTri(f)} onChange={dat} />
                  ) : f.fieldKey === "loaiVanBan" && loaiNhapTay !== k ? (
                    <Select
                      id={inputId}
                      className="w-full"
                      value={giaTri(f)}
                      onChange={(v) => (v === LOAI_KHAC ? setLoaiNhapTay(k) : dat(v))}
                      placeholder="— Chưa chọn —"
                      options={[
                        ...(giaTri(f) && !LOAI_VAN_BAN.includes(giaTri(f)) ? [{ value: giaTri(f), label: `${giaTri(f)} (ngoài danh mục)` }] : []),
                        ...LOAI_VAN_BAN.map((v) => ({ value: v, label: v })),
                        { value: LOAI_KHAC, label: "Khác, nhập tay…" },
                      ]}
                    />
                  ) : f.fieldKey === "loaiVanBan" ? (
                    <div className="flex items-center gap-2">
                      <Input id={inputId} autoFocus className="min-w-0 flex-1" placeholder="Nhập loại văn bản" value={giaTri(f)} onChange={(e) => dat(e.target.value)} />
                      <Button size="sm" onClick={() => setLoaiNhapTay(null)}>
                        Danh sách
                      </Button>
                    </div>
                  ) : luaChon ? (
                    <Select
                      id={inputId}
                      className="w-full"
                      value={giaTri(f)}
                      onChange={dat}
                      placeholder="— Chưa chọn —"
                      options={[...(giaTri(f) && !luaChon.includes(giaTri(f)) ? [{ value: giaTri(f), label: `${giaTri(f)} (giá trị cũ)` }] : []), ...luaChon.map((v) => ({ value: v, label: v }))]}
                    />
                  ) : (
                    <Input id={inputId} placeholder={f.placeholder ? CHUA_CO : undefined} value={giaTri(f)} onChange={(e) => dat(e.target.value)} />
                  )}
                  {gop && phu && !chua(giaTri(f), phu) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
                      <span className="min-w-0 break-words">
                        {gop.nhanPhu}: <span className="text-fg">{phu}</span>
                      </span>
                      <Button size="sm" onClick={() => dat(gop.noi(giaTri(f).trim(), phu))}>
                        Thêm vào
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2.5 border-t border-border bg-surface px-4 py-2.5">
        <span className="text-sm text-fg-subtle">{thayDoi.length > 0 ? `${thayDoi.length} thay đổi chưa lưu` : "Không có thay đổi chưa lưu"}</span>
        <div className="flex-1" />
        {footer}
        <Button onClick={onBack} disabled={saving}>
          Đóng
        </Button>
        <Button variant="primary" icon={coQuyenDuyet ? "duyet" : "luu"} loading={saving} disabled={loading} onClick={() => void luu()}>
          {coQuyenDuyet ? "Duyệt" : "Lưu"}
        </Button>
      </div>
    </div>
  );
}
