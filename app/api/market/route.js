import {fetchLive} from "../../quoteSource.mjs"
import {groups} from "../../strategyGroups.mjs"
import {freshPost} from "../vietcapRequest.mjs"
import {GET as history} from "../strategies/route"

export const runtime="nodejs"
export const preferredRegion="hnd1"
export const maxDuration=30
export const dynamic="force-dynamic"

// Secondary public feed. No account parameters. Use the same validation,
// trading calendar and close-time gates as the primary region.
export async function GET(){return history()}

const headers={"Cache-Control":"private, no-store, max-age=0"}
let job=null,last=null
export async function POST(request){
  if(Number(request.headers.get("content-length"))>0||request.headers.get("content-type")!=="application/json")
    return Response.json({error:"Invalid market request"},{status:400,headers})
  // Share a single full-universe request across tabs. Never restamp it.
  if(!last||Date.now()-last.asOf>=4000){
    job??=fetchLive(Object.keys(groups),freshPost).finally(()=>{job=null})
    last=await job
  }
  return last.index&&last.quotes.length?Response.json(last,{headers}):
    Response.json({error:"Chưa nhận đủ bảng giá."},{status:502,headers})
}
