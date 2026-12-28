import {request} from "node:https"
import {gunzipSync} from "node:zlib"

// Only public market reads from the fixed provider are eligible. A second
// connection uses the same endpoint, payload, TLS checks and original deadline.
const origin="https://trading.vietcap.com.vn/api/"
const maxBytes=1024*1024
export function freshPost(url,{signal,body},send=request){
  if(!url.startsWith(origin)||typeof body!=="string"||Buffer.byteLength(body)>2048)
    throw Error("Invalid market request")
  signal?.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const req=send(url,{method:"POST",agent:false,signal,headers:{
      "Accept":"application/json","Content-Type":"application/json","Accept-Encoding":"gzip",
      "Content-Length":Buffer.byteLength(body)
    }},res=>{
      res.on("error",reject)
      if(res.statusCode!==200){
        res.resume()
        resolve(new Response(null,{status:res.statusCode}))
        return
      }
      const chunks=[]
      let size=0
      res.on("data",chunk=>{
        size+=chunk.length
        if(size>maxBytes){res.destroy(Error("Market response too large"));return}
        chunks.push(chunk)
      })
      res.on("end",()=>{
        try{
          const raw=Buffer.concat(chunks)
          const data=res.headers?.["content-encoding"]==="gzip"||raw[0]===31&&raw[1]===139
            ?gunzipSync(raw,{maxOutputLength:maxBytes}):raw
          resolve(new Response(data,{
            headers:{"Content-Length":String(data.length),"Content-Type":"application/json"}
          }))
        }catch(error){reject(error)}
      })
    })
    req.on("error",reject)
    req.end(body)
  })
}

export async function recoverPost(url,init,once=freshPost){
  const response=await fetch(url,init)
  if(response.status!==400||init.signal.aborted)return response
  await response.body?.cancel()
  return once(url,init)
}

// After a successful recovery, avoid doubling the rest of the basket.
// Retain only a short transport preference, never market or account data.
let directUntil=0
export function vietcapRequest(url,init){
  if(Date.now()<directUntil)return freshPost(url,init)
  return recoverPost(url,init,async (target,opts)=>{
    const response=await freshPost(target,opts)
    if(response.ok)directUntil=Date.now()+60000
    return response
  })
}
