import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  const mark = await readFile(join(process.cwd(), "public", "uss-icon-mark.png"));
  const width = size.width * 0.76;
  const height = (width * 160) / 478;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#FF3B21",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders the local PNG directly. */}
        <img src={`data:image/png;base64,${mark.toString("base64")}`} alt="" width={width} height={height} />
      </div>
    ),
    size,
  );
}
