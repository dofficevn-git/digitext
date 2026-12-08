// Copyright (c) 2026 DigiText. All rights reserved.
// Trình bày tệp Excel xuất ra (8/12/2026). SheetJS bản cộng đồng không ghi được định dạng nên mọi tệp xuất
// đều trắng trơn, cột hẹp, chữ bị cắt. Ở đây nạp lại tệp bằng ExcelJS rồi trình bày một kiểu chung cho mọi sheet:
// dòng tiêu đề cột nền tím chữ trắng và đứng yên khi cuộn, có lọc, kẻ ô, cột rộng theo nội dung, chữ dài tự xuống dòng.
// Chỉ đổi cách trình bày, KHÔNG đổi giá trị hay vị trí ô — tệp vẫn nhập lại được như cũ.

import type { Worksheet, Cell, Borders } from "exceljs";

const PHONG = "Times New Roman";
const CO = 12;
const TIM = "FF5A58A6";
const KE = "FFBFC3CC";
const NEN_XEN = "FFF6F6FB";
const RONG_MIN = 6;
const RONG_MAX = 60;

const vien: Partial<Borders> = {
  top: { style: "thin", color: { argb: KE } },
  left: { style: "thin", color: { argb: KE } },
  bottom: { style: "thin", color: { argb: KE } },
  right: { style: "thin", color: { argb: KE } },
};

function chu(c: Cell): string {
  const v = c.value;
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return "00/00/0000";
  if (typeof v === "object") {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((t) => t.text).join("");
    return String(o.text ?? o.result ?? "");
  }
  return String(v);
}

/** Độ rộng hiển thị ước lượng: chữ hoa và chữ có dấu rộng hơn chữ thường. */
function rongChu(s: string): number {
  let w = 0;
  for (const ch of s) w += ch >= "A" && ch <= "Z" ? 1.25 : ch.charCodeAt(0) > 127 ? 1.15 : 1;
  return w;
}

function trinhBaySheet(ws: Worksheet): void {
  const soDong = ws.rowCount;
  const soCot = ws.columnCount;
  if (soDong === 0 || soCot === 0) return;

  // Ô không trống của từng dòng.
  const dem: number[] = [0];
  for (let r = 1; r <= soDong; r++) {
    let n = 0;
    const row = ws.getRow(r);
    for (let c = 1; c <= soCot; c++) {
      const cell = row.getCell(c);
      if (cell.isMerged && cell.master.address !== cell.address) continue; // ô phụ của vùng gộp trả giá trị ô gốc
      if (chu(cell).trim()) n++;
    }
    dem.push(n);
  }
  const nhieuNhat = Math.max(...dem);
  if (nhieuNhat === 0) return;

  // Dòng tiêu đề cột = dòng đầu tiên "dày" (phía trên nó là tên báo cáo, dòng ghi chú).
  const nguong = Math.max(2, Math.ceil(nhieuNhat * 0.6));
  let tieuDe = 1;
  for (let r = 1; r <= soDong; r++) {
    if (dem[r] >= Math.min(nguong, nhieuNhat)) {
      tieuDe = r;
      break;
    }
  }
  // Tiêu đề nhiều tầng: ô gộp bắt đầu ở dòng tiêu đề kéo xuống dưới thì các dòng đó cũng là tiêu đề.
  let cuoiTieuDe = tieuDe;
  const gop = ((ws as unknown as { model: { merges?: string[] } }).model.merges ?? []).map((m) => {
    const [a, b] = m.split(":");
    const A = ws.getCell(a);
    const B = ws.getCell(b ?? a);
    return { r1: Number(A.row), r2: Number(B.row), c1: Number(A.col), c2: Number(B.col) };
  });
  for (const g of gop) if (g.r1 === tieuDe && g.r2 > cuoiTieuDe && g.r2 - g.r1 <= 3) cuoiTieuDe = g.r2;
  // Ô gộp ngang ở dòng tiêu đề (nhóm cột) thì dòng ngay dưới cũng là tiêu đề.
  if (cuoiTieuDe === tieuDe && gop.some((g) => g.r1 === tieuDe && g.r2 === tieuDe && g.c2 > g.c1) && tieuDe < soDong) cuoiTieuDe = tieuDe + 1;

  // Bảng kết thúc ở dòng cuối còn từ 2 ô trở lên (phía dưới là ghi chú, chữ ký).
  let cuoiBang = cuoiTieuDe;
  for (let r = soDong; r > cuoiTieuDe; r--) {
    if (dem[r] >= 2 || (nhieuNhat === 1 && dem[r] >= 1)) {
      cuoiBang = r;
      break;
    }
  }

  // Độ rộng cột: theo nội dung trong bảng, có trần; cột người viết đã đặt (hoặc ẩn) thì giữ.
  const rong: number[] = [0];
  const xuongDong: boolean[] = [false];
  for (let c = 1; c <= soCot; c++) {
    const col = ws.getColumn(c);
    let m = 0;
    for (let r = tieuDe; r <= cuoiBang; r++) {
      const cell = ws.getRow(r).getCell(c);
      if (cell.isMerged && cell.master.address !== cell.address) continue;
      if (gop.some((g) => g.r1 === r && g.c1 === c && g.c2 > g.c1)) continue;
      const s = chu(cell);
      for (const d of s.split("\n")) m = Math.max(m, rongChu(d) * (r <= cuoiTieuDe ? 1.1 : 1));
    }
    const tuDong = Math.max(RONG_MIN, Math.min(RONG_MAX, Math.ceil(m * 1.08) + 2));
    const daDat = typeof col.width === "number" && col.width > 0 && Math.abs(col.width - 9) > 0.5 && Math.abs(col.width - 8.43) > 0.5;
    const w = col.hidden ? (col.width ?? tuDong) : daDat ? Math.max(col.width as number, Math.min(tuDong, 14)) : tuDong;
    if (!col.hidden) col.width = w;
    rong.push(w);
    xuongDong.push(m * 1.08 + 2 > w);
  }

  for (let r = 1; r <= soDong; r++) {
    const row = ws.getRow(r);
    const trenBang = r < tieuDe;
    const laTieuDe = r >= tieuDe && r <= cuoiTieuDe;
    const trongBang = r > cuoiTieuDe && r <= cuoiBang;
    let cao = 1;
    for (let c = 1; c <= soCot; c++) {
      const cell = row.getCell(c);
      const s = chu(cell);
      if (trenBang) {
        // Tên báo cáo: dòng đầu to và đậm, các dòng sau đậm vừa.
        cell.style = { ...cell.style, font: { name: PHONG, size: r === 1 ? 14 : CO, bold: r === 1 || dem[r] === 1 }, alignment: { ...(cell.alignment ?? {}), vertical: "middle", wrapText: false, ...(cell.isMerged ? { horizontal: "center" as const } : {}) } };
        continue;
      }
      if (laTieuDe) {
        cell.style = {
          ...cell.style,
          font: { name: PHONG, size: CO, bold: true, color: { argb: "FFFFFFFF" } },
          fill: { type: "pattern", pattern: "solid", fgColor: { argb: TIM } },
          alignment: { horizontal: "center", vertical: "middle", wrapText: true },
          border: { top: { style: "thin", color: { argb: "FFFFFFFF" } }, left: { style: "thin", color: { argb: "FFFFFFFF" } }, bottom: { style: "thin", color: { argb: "FFFFFFFF" } }, right: { style: "thin", color: { argb: "FFFFFFFF" } } },
        };
        if (s) cao = Math.max(cao, Math.ceil((rongChu(s) * 1.1) / Math.max(4, rong[c] - 1)));
        continue;
      }
      if (trongBang) {
        const laSo = typeof cell.value === "number";
        const ngan = s.length <= 12 && !/\s/.test(s.trim()) && rong[c] <= 16;
        cell.style = {
          ...cell.style,
          font: { name: PHONG, size: CO },
          alignment: { horizontal: laSo ? (rong[c] <= 8 ? "center" : "right") : ngan && s.length <= 4 ? "center" : "left", vertical: "top", wrapText: xuongDong[c] },
          border: vien,
          ...((r - cuoiTieuDe) % 2 === 0 ? { fill: { type: "pattern", pattern: "solid", fgColor: { argb: NEN_XEN } } } : {}),
        };
        if (xuongDong[c] && s) {
          let d = 0;
          for (const doan of s.split("\n")) d += Math.max(1, Math.ceil(rongChu(doan) / Math.max(4, rong[c] - 2)));
          cao = Math.max(cao, d);
        }
        continue;
      }
      // Dưới bảng: ghi chú, chữ ký.
      cell.style = { ...cell.style, font: { ...(cell.font ?? {}), name: PHONG, size: CO } };
    }
    if (laTieuDe) row.height = Math.max(24, Math.min(4, cao) * 17 + 6);
    else if (trongBang) row.height = Math.max(18, Math.min(12, cao) * 16.5 + 2);
    else if (trenBang && r === 1) row.height = 24;
  }

  ws.views = [{ state: "frozen", xSplit: 0, ySplit: cuoiTieuDe, showGridLines: false }];
  if (cuoiBang > cuoiTieuDe && !ws.autoFilter) {
    ws.autoFilter = { from: { row: cuoiTieuDe, column: 1 }, to: { row: cuoiBang, column: soCot } };
  }
  ws.pageSetup = { ...ws.pageSetup, orientation: soCot > 7 ? "landscape" : "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${tieuDe}:${cuoiTieuDe}`, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } };
}

/** Nạp tệp .xlsx trắng trơn, trả về tệp đã trình bày. Lỗi giữa chừng thì trả lại tệp gốc — xuất được vẫn hơn xuất đẹp. */
export async function lamDepXlsx(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    for (const ws of wb.worksheets) trinhBaySheet(ws);
    return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  } catch (e) {
    console.warn("Không trình bày được tệp Excel, giữ bản thô:", e);
    return bytes;
  }
}

/** Tải tệp về khi chạy trong trình duyệt (xem trước, không có Tauri). */
export function taiVeXlsx(bytes: Uint8Array, tenTep: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = tenTep;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
