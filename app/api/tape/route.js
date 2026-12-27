import {validSymbol} from "../../dailyEngine.mjs";
import {fetchTape} from "../../tapeSource.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const preferredRegion = "sin1";

const reply = (body, status) => Response.json(body, {
  status, headers: {"Cache-Control": "private, no-store, max-age=0"},
});

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const symbol = params.get("symbol");
  if (params.size !== 1 || !validSymbol(symbol)) {
    return reply({error:"Cần một mã chứng khoán hợp lệ."}, 400);
  }
  try {
    return reply(await fetchTape(symbol, request.signal), 200);
  } catch {
    return reply({error:"Chưa lấy được dữ liệu khớp lệnh từ Vietcap."}, 502);
  }
}
