import { cacheSeconds, createStrategySource } from "./strategySource.mjs";
import { vietcapRequest } from "../vietcapRequest.mjs";

export const runtime = "nodejs";
export const preferredRegion = "sin1";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

const snapshot = createStrategySource(vietcapRequest);

// The fixed public universe is identical for every viewer. No account input.
export async function GET() {
  try {
    const data = await snapshot();
    if (!data.series.VNINDEX?.length || data.indexIssue) {
      return Response.json({indexIssue: data.indexIssue || "empty", unavailable:data.unavailable}, {
        status: 502, headers: {"Cache-Control": "no-store"},
      });
    }
    if (Object.keys(data.series).length) {
      const seconds = cacheSeconds(data);
      return Response.json(data, {headers: {
        "Cache-Control": seconds ? "public, max-age=0, s-maxage=" + seconds : "no-store",
      }});
    }
  } catch {}
  return Response.json({error: "Chưa lấy được dữ liệu phiên từ Vietcap."}, {
    status: 502, headers: {"Cache-Control": "no-store"},
  });
}
