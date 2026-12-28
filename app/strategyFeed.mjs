import {sessionAt} from "./dailyEngine.mjs"

function issueText(code){
  if(Number.isInteger(code)&&code>=400&&code<=599)return "Vietcap trả mã "+code+" khi tải VN-Index"
  if(code==="empty")return "Vietcap chưa trả lịch sử VN-Index hợp lệ"
  if(code==="date")return "Lịch sử VN-Index chưa đủ hoặc chưa đúng phiên"
  if(code==="timeout")return "Quá hạn tải lịch sử VN-Index"
  if(code==="network")return "Không đọc được lịch sử VN-Index từ Vietcap"
  return "Chưa tải được lịch sử Vietcap"
}

// Only the fixed, public basket is requested. Never send the account or its holdings.
export async function fetchStrategyFeed(date,signal){
  try{
    let res=await fetch("/api/strategies",{signal,cache:"no-store"})
    let snapshot=await res.json().catch(()=>null)
    if(res.status===502&&snapshot?.indexIssue===400&&snapshot.unavailable){
      res=await fetch("/api/market",{signal,cache:"no-store"})
      snapshot=await res.json().catch(()=>null)
    }
    if(!res.ok||snapshot?.indexIssue){
      const error=snapshot?.indexIssue?issueText(snapshot.indexIssue):"Không tải được lịch sử (HTTP "+res.status+")"
      return {error,date}
    }
    const time=Date.parse(snapshot?.fetchedAt)
    if(snapshot?.date!==date||!Number.isFinite(time)||sessionAt(time).date!==date)
      return {error:"Lịch sử chưa đúng phiên cần kiểm tra",date}
    const index=snapshot.series?.VNINDEX
    if(!Array.isArray(index)||index.at(-1)?.date!==date)
      return {error:issueText("date"),date}
    return {snapshot,date}
  }catch{
    return {error:signal?.aborted?"Quá hạn tải lịch sử Vietcap":"Mất kết nối khi tải lịch sử Vietcap",date}
  }
}

// Wait out the provider's 60 s partial-response cache; never retry for each tick.
export function retryHistory(feed){
  return !feed.busy && !!(feed.error||feed.snapshot?.missing?.length)
}
