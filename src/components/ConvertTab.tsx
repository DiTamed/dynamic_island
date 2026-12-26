import { useEffect } from "react";
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ExternalLink, Folder, FolderOpen, Upload, X } from "lucide-react";
import { getStore } from "../lib/storage";
import { useIsland } from "../store/island";
import { useShelf } from "../store/shelf";

const IMG = ["png", "jpg", "jpeg", "webp", "bmp"];
const OFFICE = ["doc", "docx", "rtf", "odt", "xls", "xlsx", "csv", "ods"];

const KINDS = [
  { id: "png", label: "→ PNG", exts: IMG },
  { id: "jpg", label: "→ JPG", exts: IMG },
  { id: "webp", label: "→ WebP", exts: IMG },
  { id: "bmp", label: "→ BMP", exts: IMG },
  { id: "img-pdf", label: "Ảnh → PDF", exts: IMG },
  { id: "pdf-txt", label: "PDF → TXT", exts: ["pdf"] },
  { id: "office-pdf", label: "Word/Excel → PDF (thử)", exts: OFFICE },
  { id: "pdf-merge", label: "Gộp PDF", exts: ["pdf"] },
  { id: "pdf-extract", label: "Tách trang", exts: ["pdf"] },
  { id: "pdf-split", label: "Mỗi trang 1 file", exts: ["pdf"] },
  { id: "pdf-rotate", label: "Xoay PDF", exts: ["pdf"] },
];

// Thả tệp vào mà loại chuyển đổi hiện tại không nhận thì tự chọn loại hợp với tệp
const DEFAULT_KIND = [
  { kind: "png", exts: IMG },
  { kind: "pdf-txt", exts: ["pdf"] },
  { kind: "office-pdf", exts: OFFICE },
];

const PDF_TOOLS = ["pdf-merge", "pdf-extract", "pdf-split", "pdf-rotate"];

interface ConvResult { input: string; output: string | null; error: string | null }

interface ConvertStore {
  kind: string;
  files: string[];
  results: ConvResult[];
  busy: boolean;
  spec: string;
  angle: number;
  outDir: string | null; // null = lưu cạnh tệp gốc
  dragging: boolean;
  note: string | null;
  init: () => Promise<void>;
  setKind: (k: string) => void;
  setSpec: (s: string) => void;
  setAngle: (a: number) => void;
  pick: () => Promise<void>;
  pickOutDir: () => Promise<void>;
  clearOutDir: () => void;
  addFiles: (paths: string[]) => void;
  clear: () => void;
  run: () => Promise<void>;
}

const extOf = (p: string) => (p.split(".").pop() ?? "").toLowerCase();
const name = (p: string) => p.split(/[\\/]/).pop() ?? p;
const shortDir = (p: string) => {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts.length > 2 ? `…\\${parts.slice(-2).join("\\")}` : p;
};

let inited = false;

export const useConvert = create<ConvertStore>((set, get) => ({
  kind: "png",
  files: [],
  results: [],
  busy: false,
  spec: "",
  angle: 90,
  outDir: null,
  dragging: false,
  note: null,

  init: async () => {
    if (inited) return;
    inited = true;
    try {
      const s = await getStore();
      const d = await s.get<string>("convertOutDir");
      if (d) set({ outDir: d });
    } catch (e) {
      console.error("[convert]", e);
    }
  },

  setKind: (kind) => set({ kind, files: [], results: [], note: null }),
  setSpec: (spec) => set({ spec }),
  setAngle: (angle) => set({ angle }),
  clear: () => set({ files: [], results: [], note: null }),

  pick: async () => {
    const k = KINDS.find((x) => x.id === get().kind)!;
    set({ busy: true });
    try {
      const sel = await open({ multiple: true, filters: [{ name: "File", extensions: k.exts }] });
      if (sel) get().addFiles(Array.isArray(sel) ? sel : [sel]);
    } catch (e) {
      console.error("[convert]", e);
    } finally {
      set({ busy: false });
    }
  },

  // Dùng chung cho cả chọn bằng hộp thoại lẫn kéo thả
  addFiles: (paths) => {
    let kind = get().kind;
    let cur = KINDS.find((k) => k.id === kind)!;
    let ok = paths.filter((p) => cur.exts.includes(extOf(p)));

    if (ok.length === 0) {
      const g = DEFAULT_KIND.find((d) => paths.some((p) => d.exts.includes(extOf(p))));
      if (g) {
        kind = g.kind;
        cur = KINDS.find((k) => k.id === kind)!;
        ok = paths.filter((p) => cur.exts.includes(extOf(p)));
      }
    }

    const skipped = paths.length - ok.length;
    const merged = kind === get().kind ? [...get().files, ...ok] : ok;
    set({
      kind,
      files: Array.from(new Set(merged)),
      results: [],
      note: ok.length === 0 ? "Không có tệp phù hợp" : skipped > 0 ? `Bỏ qua ${skipped} tệp không phù hợp` : null,
    });
  },

  pickOutDir: async () => {
    set({ busy: true });
    try {
      const sel = await open({ directory: true, multiple: false, defaultPath: get().outDir ?? undefined });
      if (typeof sel === "string") {
        set({ outDir: sel });
        getStore().then((s) => s.set("convertOutDir", sel)).catch(console.error);
      }
    } catch (e) {
      console.error("[convert]", e);
    } finally {
      set({ busy: false });
    }
  },

  clearOutDir: () => {
    set({ outDir: null });
    getStore().then((s) => s.delete("convertOutDir")).catch(console.error);
  },

  run: async () => {
    const { kind, files, spec, angle, outDir } = get();
    if (files.length === 0) return;
    set({ busy: true, results: [], note: null });
    try {
      const results = PDF_TOOLS.includes(kind)
        ? await invoke<ConvResult[]>("pdf_tool", { kind, files, spec, angle, outDir })
        : await invoke<ConvResult[]>("convert_files", { kind, files, outDir });
      set({ results, files: [] });
    } catch (e) {
      set({ results: [{ input: "", output: null, error: String(e) }] });
    } finally {
      set({ busy: false });
    }
  },
}));

// Gọi một lần ở App: kéo tệp lên đảo (kể cả khi đang thu nhỏ) thì đảo tự bung ra tab Chuyển đổi,
// thả tệp xuống thì thêm vào danh sách.
export function useFileDrop() {
  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | undefined;
    useConvert.getState().init();

    getCurrentWebview()
      .onDragDropEvent((e) => {
        const p = e.payload;
        if (p.type === "enter") {
          if (p.paths.length === 0) return;
          useConvert.setState({ dragging: true });
          const isl = useIsland.getState();
          if (isl.tab !== "shelf") isl.setTab("convert"); // đang ở tab Kệ tệp thì giữ nguyên để thả vào kệ
          if (isl.state !== "expanded") isl.setState("expanded");
        } else if (p.type === "leave") {
          useConvert.setState({ dragging: false });
        } else if (p.type === "drop") {
          useConvert.setState({ dragging: false });
          if (p.paths.length > 0) {
            if (useIsland.getState().tab === "shelf") useShelf.getState().add(p.paths);
            else useConvert.getState().addFiles(p.paths);
          }
        }
      })
      .then((u) => {
        if (alive) unlisten = u;
        else u();
      })
      .catch(console.error);

    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);
}

const chip = (on: boolean): React.CSSProperties => ({
  background: on ? "var(--accent)" : "#1c1c1e",
  color: on ? "#000" : "#fff",
  border: "none", borderRadius: 10, padding: "3px 7px", fontSize: 10, cursor: "pointer",
});

const iconBtn: React.CSSProperties = {
  background: "none", border: "none", color: "#fff", cursor: "pointer",
  padding: 2, display: "flex", alignItems: "center", opacity: 0.8,
};

const ellipsis: React.CSSProperties = {
  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
};

export function ConvertTab() {
  const {
    kind, files, results, busy, spec, angle, outDir, dragging, note,
    setKind, setSpec, setAngle, pick, pickOutDir, clearOutDir, clear, run,
  } = useConvert();

  const needSpec = kind === "pdf-extract" || kind === "pdf-rotate";
  const canRun =
    files.length > 0 &&
    !busy &&
    !(kind === "pdf-merge" && files.length < 2) &&
    !(kind === "pdf-extract" && !spec.trim());

  const openOut = (path: string) => invoke("open_output", { path }).catch(console.error);
  const reveal = (path: string) => invoke("reveal", { path }).catch(console.error);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
        {KINDS.map((k) => (
          <button key={k.id} style={chip(kind === k.id)} onClick={() => setKind(k.id)} disabled={busy}>
            {k.label}
          </button>
        ))}
      </div>

      {needSpec && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5 }}>
          <input
            value={spec}
            onChange={(e) => setSpec(e.target.value)}
            placeholder={kind === "pdf-extract" ? "Trang cần lấy, vd: 1-3,5" : "Trang cần xoay (trống = tất cả)"}
            style={{
              flex: 1, minWidth: 0, background: "#1c1c1e", color: "#fff", border: "none",
              borderRadius: 8, padding: "4px 8px", fontSize: 10.5, outline: "none", userSelect: "text",
            }}
          />
          {kind === "pdf-rotate" &&
            [90, 180, 270].map((a) => (
              <button key={a} style={chip(angle === a)} onClick={() => setAngle(a)}>{a}°</button>
            ))}
        </div>
      )}

      {/* Vùng chọn / kéo thả tệp */}
      <div
        style={{
          display: "flex", alignItems: "center", gap: 8, fontSize: 11, padding: "5px 8px",
          borderRadius: 10,
          border: `1.5px dashed ${dragging ? "var(--accent)" : "#3a3a3c"}`,
          background: dragging ? "rgba(255,255,255,0.06)" : "transparent",
        }}
      >
        <Upload size={14} style={{ opacity: 0.6, flexShrink: 0 }} />
        <button style={chip(false)} onClick={pick} disabled={busy}>Chọn tệp…</button>
        <span style={{ flex: 1, opacity: 0.6, ...ellipsis }}>
          {busy
            ? "Đang xử lý…"
            : dragging
              ? "Thả tệp vào đây"
              : files.length
                ? `${files.length} tệp đã chọn`
                : "hoặc kéo thả tệp vào đây"}
        </span>
        {files.length > 0 && !busy && (
          <button style={iconBtn} onClick={clear} title="Bỏ chọn"><X size={13} /></button>
        )}
        <button
          style={{ ...chip(canRun), opacity: canRun ? 1 : 0.4 }}
          onClick={run}
          disabled={!canRun}
        >
          {kind === "pdf-merge" ? "Gộp" : "Chuyển đổi"}
        </button>
      </div>

      {/* Nơi lưu kết quả */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5 }}>
        <Folder size={13} style={{ opacity: 0.6, flexShrink: 0 }} />
        <span style={{ opacity: 0.6, flexShrink: 0 }}>Lưu vào</span>
        <span style={{ flex: 1, ...ellipsis }} title={outDir ?? ""}>
          {outDir ? shortDir(outDir) : "cùng thư mục với tệp gốc"}
        </span>
        <button style={chip(false)} onClick={pickOutDir} disabled={busy}>Chọn…</button>
        {outDir && (
          <button style={iconBtn} onClick={clearOutDir} title="Lưu cạnh tệp gốc" disabled={busy}>
            <X size={13} />
          </button>
        )}
      </div>

      {note && <div style={{ fontSize: 10, color: "#fbbf24" }}>{note}</div>}

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
        {results.length === 0 &&
          files.map((f, i) => (
            <div key={f} style={{ fontSize: 10, opacity: 0.6, flexShrink: 0, ...ellipsis }} title={f}>
              {i + 1}. {name(f)}
            </div>
          ))}

        {results.map((r, i) => (
          <div
            key={i}
            style={{
              display: "flex", alignItems: "center", gap: 6, background: "#1c1c1e",
              borderRadius: 8, padding: "4px 8px", fontSize: 10.5, flexShrink: 0,
            }}
          >
            {r.error || !r.output ? (
              <span style={{ flex: 1, minWidth: 0, color: "#ff8080", ...ellipsis }} title={r.error ?? ""}>
                ✗ {r.input ? `${name(r.input)}: ` : ""}{r.error}
              </span>
            ) : (
              <>
                <span
                  style={{ flex: 1, minWidth: 0, cursor: "pointer", ...ellipsis }}
                  title={r.output}
                  onClick={() => openOut(r.output!)}
                >
                  ✓ {name(r.output)}
                </span>
                <button style={iconBtn} title="Mở" onClick={() => openOut(r.output!)}>
                  <ExternalLink size={13} />
                </button>
                <button style={iconBtn} title="Hiện trong thư mục" onClick={() => reveal(r.output!)}>
                  <FolderOpen size={13} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}