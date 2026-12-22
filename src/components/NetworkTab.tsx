import { Cable, Wifi } from "lucide-react";
import { useNetStore, type Sample } from "../store/net";

const mbps = (bps: number) =>
  bps >= 1e6 ? `${(bps / 1e6).toFixed(bps >= 1e8 ? 0 : 1)} Mb/s` : `${Math.round(bps / 1e3)} Kb/s`;
const mBs = (bps: number) => `${(bps / 8 / 1e6).toFixed(2)} MB/s`;

function Bars({ n }: { n: number | null }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "flex-end", gap: 1, height: 14 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          style={{
            width: 3,
            height: 3 + i * 2,
            borderRadius: 1,
            background: n !== null && i <= n ? "var(--accent)" : "#444",
          }}
        />
      ))}
    </span>
  );
}

function Spark({ hist }: { hist: Sample[] }) {
  const W = 360;
  const H = 44;
  const max = Math.max(1e5, ...hist.map((s) => Math.max(s.d, s.u)));
  const pts = (k: "d" | "u") =>
    hist
      .map((s, i) => `${(i / Math.max(hist.length - 1, 1)) * W},${H - (s[k] / max) * (H - 4) - 2}`)
      .join(" ");
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: "block", background: "#0d0d0e", borderRadius: 8 }}>
      {hist.length > 1 && (
        <>
          <polyline points={pts("u")} fill="none" stroke="#888" strokeWidth={1.5} />
          <polyline points={pts("d")} fill="none" stroke="var(--accent)" strokeWidth={2} />
        </>
      )}
    </svg>
  );
}

export function NetworkTab() {
  const { net, ping, hist } = useNetStore();

  const name = !net.connected
    ? "Không có mạng"
    : net.kind === "wifi"
      ? `Wi-Fi${net.ssid ? ` · ${net.ssid}` : ""}`
      : "Ethernet";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11 }}>
        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}>
          {net.kind === "wifi" ? <Wifi size={13} style={{ verticalAlign: "-2px" }} /> : <Cable size={13} style={{ verticalAlign: "-2px" }} />} {name}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 8, opacity: 0.8 }}>
          {net.kind === "wifi" && <Bars n={net.bars} />}
          <span>{ping === null ? "-- ms" : `${ping} ms`}</span>
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {[
          { label: "↓ Tải xuống", v: net.downBps, c: "var(--accent)" },
          { label: "↑ Tải lên", v: net.upBps, c: "#fff" },
        ].map((x) => (
          <div key={x.label} style={{ background: "#1c1c1e", borderRadius: 10, padding: "6px 10px" }}>
            <div style={{ fontSize: 10, opacity: 0.55 }}>{x.label}</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: x.c, fontVariantNumeric: "tabular-nums" }}>
              {mbps(x.v)}
            </div>
            <div style={{ fontSize: 10, opacity: 0.5, fontVariantNumeric: "tabular-nums" }}>{mBs(x.v)}</div>
          </div>
        ))}
      </div>

      <Spark hist={hist} />
      <div style={{ fontSize: 9.5, opacity: 0.4, textAlign: "center" }}>
        Lưu lượng thực tế của máy, độ trễ đo tới 1.1.1.1 · 40 giây gần nhất
      </div>
    </div>
  );
}