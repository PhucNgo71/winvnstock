import { fetchLive, validSymbols } from "../../quoteSource.mjs";
import { vietcapRequest } from "../vietcapRequest.mjs";

export const runtime = "nodejs";
export const preferredRegion = "sin1";
export const maxDuration = 15;

const limit = 1024;
const headers = { "Cache-Control": "private, no-store, max-age=0" };
const error = (status, message) => Response.json({ error: message }, { status, headers });
let minute = 0, requests = 0, active = 0;

async function readSymbols(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(limit);
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    if (size + value.length > limit) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, size);
    size += value.length;
  }
  const data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
  return data && Object.keys(data).length === 1 ? data.symbols : null;
}

export async function POST(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || "")) {
    return error(415, "Yêu cầu dữ liệu JSON.");
  }
  if (Number(request.headers.get("content-length")) > limit) return error(413, "Yêu cầu quá lớn.");
  const symbols = await readSymbols(request).catch(() => null);
  if (!validSymbols(symbols)) return error(400, "Chọn từ 1 đến 24 mã hợp lệ, không trùng nhau.");

  // A batched price call, market index, and at most one fallback for missing
  // holdings. Bound concurrent traffic if several tabs are open.
  const now = Math.floor(Date.now()/60000);
  if (minute !== now) { minute = now; requests = 0; }
  if (active >= 4 || requests >= 60) return error(429, "Vui lòng chờ trước khi tải lại bảng giá.");
  active++;
  requests++;
  try {
    const snapshot = await fetchLive(symbols, vietcapRequest);
    if (snapshot.quotes.length || snapshot.index) return Response.json(snapshot, { headers });
    if (snapshot.unavailable) return Response.json({unavailable:true}, {status:502,headers});
    return error(502, "Chưa nhận được bảng giá từ Vietcap.");
  } finally {
    active--;
  }
}
