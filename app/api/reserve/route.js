import {fetchKbs} from "../../kbsSource.mjs"

export const runtime="nodejs"
export const preferredRegion="sin1"
export const maxDuration=6
export const dynamic="force-dynamic"

const headers={"Cache-Control":"private, no-store, max-age=0"}
let job=null,last=null

// Fixed public basket only. Coalesce concurrent tabs, preserving all original
// times. The endpoint never accepts holdings, prices or a user-selected URL.
export async function GET(){
  try{
    if(!last||Date.now()-last.asOf>=4000){
      job??=fetchKbs().finally(()=>{job=null})
      last=await job
    }
    return Response.json(last,{headers})
  }catch{
    return Response.json({error:"Chưa nhận được bảng giá KBS đúng phiên."},{status:502,headers})
  }
}
