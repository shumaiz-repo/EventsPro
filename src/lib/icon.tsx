import { ImageResponse } from "next/og";

/** The EventsPro app icon, drawn at any size. `padded` leaves the maskable safe zone. */
export function iconResponse(size: number, padded = false) {
  const inner = padded ? size * 0.62 : size;
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#065f46",
          borderRadius: padded ? 0 : size * 0.22,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end", color: "white", fontSize: inner * 0.62, fontWeight: 700, lineHeight: 1 }}>
          E
          <div
            style={{
              width: inner * 0.13,
              height: inner * 0.13,
              borderRadius: inner,
              background: "#c8a24a",
              marginLeft: inner * 0.03,
              marginBottom: inner * 0.08,
            }}
          />
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
