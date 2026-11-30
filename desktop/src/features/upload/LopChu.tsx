// Copyright (c) 2026 DigiText. All rights reserved.
// Lớp chữ của PDF 2 lớp phủ lên ảnh trang: chữ trong suốt, bôi đen được để sao chép sang ô trường khi xác nhận.

import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { xemPdfBytes } from "@/api/archive";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Nạp PDF đang xem vào pdf.js khi người dùng bật chế độ chọn chữ. */
export function useLopChu(pdfPath: string | null, bat: boolean) {
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [loi, setLoi] = useState<unknown>(null);
  const [dangNap, setDangNap] = useState(false);
  useEffect(() => {
    setDoc(null);
    setLoi(null);
    if (!pdfPath || !bat) return;
    let huy = false;
    let tai: pdfjs.PDFDocumentLoadingTask | null = null;
    setDangNap(true);
    (async () => {
      try {
        const data = b64ToBytes(await xemPdfBytes(pdfPath));
        tai = pdfjs.getDocument({ data, isEvalSupported: false });
        const d = await tai.promise;
        if (!huy) setDoc(d);
      } catch (e) {
        if (!huy) setLoi(e);
      } finally {
        if (!huy) setDangNap(false);
      }
    })();
    return () => {
      huy = true;
      void tai?.destroy();
    };
  }, [pdfPath, bat]);
  return { doc, loi, dangNap };
}

interface Manh {
  text: string;
  /** Mảnh cuối dòng: khi chép ra thì xuống dòng, còn lại cách nhau một dấu cách. */
  het: boolean;
  /** Vị trí theo tỷ lệ trang (0–1). */
  x: number;
  y: number;
  w: number;
  h: number;
}

let khungDo: CanvasRenderingContext2D | null = null;
function doRong(text: string, co: number): number {
  khungDo ??= document.createElement("canvas").getContext("2d");
  if (!khungDo) return 0;
  khungDo.font = `${co}px sans-serif`;
  return khungDo.measureText(text).width;
}

export function LopChuTrang({ doc, pageNo, onDem }: { doc: pdfjs.PDFDocumentProxy; pageNo: number; onDem?: (pageNo: number, soManh: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [manh, setManh] = useState<Manh[] | null>(null);
  const [rong, setRong] = useState(0);

  useEffect(() => {
    let huy = false;
    setManh(null);
    if (pageNo > doc.numPages) return;
    (async () => {
      try {
        const page = await doc.getPage(pageNo);
        const vp = page.getViewport({ scale: 1 });
        const tc = await page.getTextContent();
        const ds: Manh[] = [];
        for (const it of tc.items) {
          if (!("str" in it) || !it.str.trim()) continue;
          const t = pdfjs.Util.transform(vp.transform, it.transform);
          const cao = Math.hypot(t[2], t[3]);
          if (cao <= 0 || it.width <= 0) continue;
          ds.push({ text: it.str, het: it.hasEOL, x: t[4] / vp.width, y: (t[5] - cao) / vp.height, w: it.width / vp.width, h: cao / vp.height });
        }
        if (!huy) {
          setManh(ds);
          onDem?.(pageNo, ds.length);
        }
      } catch {
        if (!huy) {
          setManh([]);
          onDem?.(pageNo, 0);
        }
      }
    })();
    return () => {
      huy = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onDem chỉ để báo số mảnh, không phải đầu vào
  }, [doc, pageNo]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRong(el.clientWidth));
    ro.observe(el);
    setRong(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const cao = ref.current?.clientHeight ?? 0;
  return (
    <div ref={ref} className="absolute inset-0 z-10 cursor-text overflow-hidden" style={{ userSelect: "text", WebkitUserSelect: "text" }}>
      {rong > 0 &&
        cao > 0 &&
        manh?.map((m, i) => {
          const co = Math.max(4, m.h * cao);
          const thuc = doRong(m.text, co);
          const keo = thuc > 0 ? (m.w * rong) / thuc : 1;
          return (
            <span
              key={i}
              className="absolute whitespace-pre text-transparent selection:bg-info-600/40 selection:text-transparent"
              style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, fontSize: co, lineHeight: 1, fontFamily: "sans-serif", transform: `scaleX(${keo})`, transformOrigin: "0 0", userSelect: "text", WebkitUserSelect: "text" }}
            >
              {m.text}
              {m.het ? " \n" : " "}
            </span>
          );
        })}
    </div>
  );
}
