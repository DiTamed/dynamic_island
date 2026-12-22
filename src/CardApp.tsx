import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { AlarmClock, FileText, MessageCircle, Pin } from "lucide-react";
import { getStore } from "./lib/storage";

interface Card {
  kind: "pdf" | "zalo" | "reminder";
  title: string;
  body: string;
  path: string | null;
  sizeKb: number;
  reference: string | null;
}
interface Res { input: string; output: string | null; error: string | null }

const AUTO_CLOSE_MS = 15000;
const name = (p: string) => p.split(/[\\/]/).pop() ?? p;

const btn: React.CSSProperties = {
  background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 12,
  padding: "5px 11px", fontSize: 11, cursor: "pointer",
};

export default function CardApp() {
  const [card, setCard] = useState<Card | null>(null);
  const [rem, setRem] = useState<Card[]>([]); // hàng đợi nhắc việc
  const [count, setCount] = useState(1);
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [accent, setAccent] = useState("#4ade80");
  const ref = useRef<HTMLDivElement>(null);

  const pushReminder = (c: Card) =>
    setRem((q) => (q.some((x) => x.reference === c.reference) ? q : [...q, c]));

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | undefined;

    invoke<Card | null>("get_card")
      .then((c) => {
        if (!alive || !c) return;
        setCard(c);
        if (c.kind === "reminder") pushReminder(c);
      })
      .catch(console.error);

    listen<Card>("card-update", (e) => {
      const c = e.payload;
      if (c.kind === "reminder") {
        pushReminder(c);
        setCard(c);
        return;
      }
      // Đang có việc cần nhắc chưa xử lý thì không để PDF/Zalo đè lên
      setRem((q) => {
        if (q.length === 0) {
          setCard(c);
          setRes(null);
          setCount((n) => (c.kind === "zalo" ? n + 1 : 1)); // tin Zalo dồn lại: +N
        }
        return q;
      });
    }).then((u) => { if (alive) unlisten = u; else u(); });

    getStore()
      .then((s) => s.get<{ accent?: string }>("settings"))
      .then((s) => alive && s?.accent && setAccent(s.accent))
      .catch(() => {});

    return () => { alive = false; unlisten?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cửa sổ co giãn theo nội dung
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const win = getCurrentWindow();
    const ro = new ResizeObserver(() => {
      win.setSize(new LogicalSize(340, Math.ceil(el.getBoundingClientRect().height) + 16)).catch(() => {});
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [card, rem.length]);

  // Tự đóng sau 15 giây (PDF, Zalo), trừ khi đang ghim hoặc đang xử lý. Nhắc việc thì không tự đóng.
  useEffect(() => {
    if (!card || card.kind === "reminder" || rem.length > 0 || pinned || busy) return;
    const t = setTimeout(() => invoke("close_card"), AUTO_CLOSE_MS);
    return () => clearTimeout(t);
  }, [card, count, pinned, busy, res, rem.length]);

  if (!card) return null;

  const shell: React.CSSProperties = {
    background: "#000", color: "#fff", borderRadius: 20, padding: 12,
    display: "flex", flexDirection: "column", gap: 10, fontFamily: "Segoe UI, sans-serif",
  };

  // ------------------------------------------------------------ Nhắc việc
  if (rem.length > 0) {
    const r = rem[0];
    const act = async (action: "done" | "snooze" | "dismiss") => {
      if (r.reference && action !== "dismiss") {
        await emit("reminder-action", { ref: r.reference, action }).catch(console.error);
      }
      const next = rem.slice(1);
      setRem(next);
      if (next.length === 0) invoke("close_card");
    };

    return (
      <div style={{ padding: 8 }}>
        <div ref={ref} style={{ ...shell, boxShadow: `0 0 0 1.5px ${accent} inset` }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <AlarmClock size={26} strokeWidth={1.8} color={accent} style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10, opacity: 0.55 }}>
                Nhắc việc{r.body ? ` · ${r.body}` : ""}{rem.length > 1 ? ` · +${rem.length - 1} việc khác` : ""}
              </div>
              <div style={{
                fontSize: 14, fontWeight: 600, marginTop: 2,
                display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden",
              }}>
                {r.title}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button style={{ ...btn, background: accent, color: "#000" }} onClick={() => act("done")}>✓ Xong</button>
            <button style={btn} onClick={() => act("snooze")}>Nhắc lại 10′</button>
            <button style={{ ...btn, marginLeft: "auto" }} onClick={() => act("dismiss")}>Đóng</button>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------ PDF / Zalo
  const isPdf = card.kind === "pdf";
  const size = card.sizeKb >= 1024 ? `${(card.sizeKb / 1024).toFixed(1)} MB` : `${card.sizeKb} KB`;
  const open = (reveal: boolean) =>
    card.path && invoke("open_pdf", { path: card.path, reveal }).catch(console.error);

  const act = async (action: string) => {
    setBusy(true);
    setRes(null);
    try {
      const r = await invoke<Res[]>("card_action", { action });
      setRes(r[0] ?? null);
    } catch (e) {
      setRes({ input: "", output: null, error: String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ padding: 8 }}>
      <div ref={ref} style={shell}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          {isPdf ? <FileText size={26} strokeWidth={1.8} color={accent} style={{ flexShrink: 0 }} /> : <MessageCircle size={26} strokeWidth={1.8} color={accent} style={{ flexShrink: 0 }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10, opacity: 0.5 }}>
              {isPdf
                ? `PDF mới${card.body ? ` · ${card.body}` : ""} · ${size}`
                : `Zalo${count > 1 ? ` · +${count - 1} tin mới` : ""}`}
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {card.title}
            </div>
            {!isPdf && card.body && (
              <div style={{
                fontSize: 11, opacity: 0.75, marginTop: 2,
                display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden",
              }}>
                {card.body}
              </div>
            )}
          </div>
          <span style={{ cursor: "pointer", opacity: 0.5 }} onClick={() => invoke("close_card")}>✕</span>
        </div>

        {isPdf && (
          <>
            <div style={{ display: "flex", gap: 6 }}>
              <button style={{ ...btn, background: accent, color: "#000" }} onClick={() => open(false)}>Mở</button>
              <button style={btn} onClick={() => open(true)}>Thư mục</button>
              <button style={{ ...btn, marginLeft: "auto" }} onClick={() => setPinned(!pinned)}>
                <Pin size={11} style={{ marginRight: 4, verticalAlign: "-1px" }} />{pinned ? "Đã ghim" : "Ghim"}
              </button>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button style={btn} disabled={busy} onClick={() => act("txt")}>→ TXT</button>
              <button style={btn} disabled={busy} onClick={() => act("rotate")}>↻ 90°</button>
              <button style={btn} disabled={busy} onClick={() => act("split")}>Tách từng trang</button>
            </div>
            {(busy || res) && (
              <div
                onClick={() => res?.output && invoke("reveal", { path: res.output }).catch(console.error)}
                title={res?.error ?? res?.output ?? ""}
                style={{
                  fontSize: 10.5, background: "#1c1c1e", borderRadius: 8, padding: "4px 8px",
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                  cursor: res?.output ? "pointer" : "default",
                  color: res?.error ? "#ff8080" : "#fff",
                }}
              >
                {busy ? "Đang xử lý…" : res?.error ? `✗ ${res.error}` : `✓ ${name(res!.output!)}`}
              </div>
            )}
          </>
        )}

        {!isPdf && (
          <div style={{ display: "flex", gap: 6 }}>
            <button style={btn} onClick={() => invoke("close_card")}>Đóng</button>
            <button style={{ ...btn, marginLeft: "auto" }} onClick={() => setPinned(!pinned)}>
              <Pin size={11} style={{ marginRight: 4, verticalAlign: "-1px" }} />{pinned ? "Đã ghim" : "Ghim"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}