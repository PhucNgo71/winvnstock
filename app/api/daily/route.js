import { fetchDaily, validSymbol } from "./cafef.mjs";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request) {
  const symbols = new URL(request.url).searchParams.getAll("symbol");
  if (symbols.length !== 1 || !validSymbol(symbols[0])) {
    return Response.json({ error: "Mã chứng khoán không hợp lệ." }, { status: 400 });
  }
  try {
    const recent = new URL(request.url).searchParams.get("recent") === "1";
    const data = await fetchDaily(symbols[0], recent);
    return Response.json(data, {
      headers: { "Cache-Control": "public, max-age=300, s-maxage=600" },
    });
  } catch {
    return Response.json({ error: "Chưa lấy được dữ liệu giao dịch từ CafeF." }, {
      status: 502, headers: { "Cache-Control": "no-store" },
    });
  }
}
