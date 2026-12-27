"use client";
import {useState} from "react";
import {LockKeyhole, Upload, X} from "lucide-react";
import {checkAccount} from "./dailyEngine.mjs";
import {saveSetup,openSetup,exportSetup,clearSetup,localSetup} from "./useDaily";

const control="rounded-lg border border-stone-300 bg-white px-2 py-2 min-w-0 w-full text-base sm:text-sm text-right";
const btn="inline-flex cursor-pointer items-center gap-2 text-sm text-[#183e33] font-medium underline underline-offset-4";
const format=x=>x.toLocaleString("vi-VN");
const toValue=x=>String(x).trim()===""?NaN:Number(x);
export function OpenButton({onChange,active=false}) {
  const [error,setError]=useState("");
  async function read(e){
    const file=e.target.files?.[0];
    e.target.value="";
    if(!file)return;
    try{
      setError("");
      const next=await openSetup(file);
      if(next)onChange(next);
    }catch(e){setError(e instanceof SyntaxError?"Tệp không phải JSON hợp lệ.":e.message)}
  }
  return <div><label className={active?btn:"inline-flex gap-2 items-center bg-[#183e33] rounded-lg px-4 py-3 text-sm text-white cursor-pointer focus-within:ring-2"}>
    <Upload size={16}/>{active?"Nhập bản sao":"Mở danh mục riêng"}
    <input className="sr-only" type="file" accept=".json,application/json" onChange={read}/>
  </label>{error&&<p role="alert" className="text-sm text-rose-800 mt-2">{error}</p>}</div>;
}

export default function DailyAccount({setup,onChange,onClose}){
  const [draft,setDraft]=useState(setup.account);
  const [error,setError]=useState("");
  const patch=(key,value)=>setDraft(a=>({...a,[key]:value}));
  const line=(i,key,value)=>patch("positions",draft.positions.map((p,j)=>{
    if(i!==j)return p;
    if(key==="symbol" && value!==p.symbol)return {...p,symbol:value,buyPrice:"",buyDate:""};
    return {...p,[key]:value};
  }));
  function submit(e){
    e.preventDefault();
    try{
      const data=checkAccount({...draft,budget:toValue(draft.budget),anchor:toValue(draft.anchor),
        cash:toValue(draft.cash),available:toValue(draft.available),
        positions:draft.positions.map(p=>({symbol:p.symbol.trim().toUpperCase(),quantity:toValue(p.quantity),core:toValue(p.core),
          buyPrice:p.buyPrice==null||p.buyPrice===""?null:toValue(p.buyPrice),buyDate:p.buyDate||""}))});
      if(data.positions.some(p=>p.quantity)&&data.positions.every(p=>!p.core)&&
         !window.confirm("Phần giữ phòng thủ đang bằng 0 cho mọi mã. Khi thị trường yếu, bảng sẽ gợi ý giảm toàn bộ lô chẵn. Lưu thiết lập này?"))return;
      onChange(saveSetup(data));
    }catch(e){setError(e.message)}
  }
  function forget(){
    if(window.confirm("Gỡ số dư, giá vốn và dữ liệu giá của cả Theo phiên và My Holdings trên trình duyệt này? Báo cáo tháng và sổ thủ công cũ vẫn còn.")){
      try{clearSetup();onChange(localSetup())}catch{setError("Trình duyệt không cho gỡ dữ liệu.")}
    }
  }
  return <section className="bg-[#fffdf8] border border-stone-300 rounded-2xl p-4 sm:p-6 space-y-4">
    <div className="flex items-center justify-between">
      <h3 className="text-lg font-semibold text-[#183e33]">Số dư và giới hạn</h3>
      <button type="button" onClick={onClose} className="p-2" aria-label="Đóng cài đặt"><X size={20}/></button>
    </div>
    <p className="flex gap-2 text-sm text-stone-600 leading-6"><LockKeyhole className="shrink-0 mt-1" size={16}/>Theo phiên và My Holdings dùng chung số dư và giá vốn trên trình duyệt này. Sau giao dịch hoặc chia quyền, cập nhật số lượng, giá vốn bình quân và tiền mặt theo tài khoản. Giữ nguyên mốc gốc để đo lỗ lũy kế.</p>
    <form onSubmit={submit} className="space-y-4">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {Object.entries({budget:"Ngân sách tính tỷ trọng (đ)",anchor:"Mốc tài sản gốc (đ)",cash:"Tiền mặt gồm chờ về (đ)",available:"Có thể mua ngay (đ)"}).map(([key,name])=>
          <label key={key} className="text-sm space-y-2"><span>{name}</span>
            <input className={control} type="number" inputMode="numeric" min="0" step="1" required value={draft[key]} onChange={e=>patch(key,e.target.value)}/>
          </label>)}
      </div>
      <p className="text-sm text-stone-600">Ngưỡng giảm 5% ngân sách tương đương {format(Math.round(draft.budget*.05))} đ. Phần giữ phòng thủ là số cổ phiếu tối đa muốn giữ khi xu hướng yếu. Ghi 0 nếu chỉ theo dõi để mua lại.</p>
      <div className="max-w-4xl">
        <div className="grid grid-cols-[1fr_1fr_1.4fr_1fr_28px] gap-1 sm:gap-2 text-xs text-stone-600"><span>Mã</span><span className="text-right">Đang có</span><span className="text-right">Giá vốn (đ/cp)</span><span className="text-right">Giữ phòng thủ</span></div>
        {draft.positions.map((p,i)=><div key={i} className="grid grid-cols-[1fr_1fr_1.4fr_1fr_28px] items-center gap-1 sm:gap-2 mt-2">
          <input aria-label={"Mã dòng "+(i+1)} required className={control+" font-semibold"} value={p.symbol} maxLength={10} onChange={e=>line(i,"symbol",e.target.value.toUpperCase())}/>
          <input aria-label={"Đang có "+p.symbol} className={control} required type="number" inputMode="numeric" min={0} value={p.quantity} onChange={e=>line(i,"quantity",e.target.value)}/>
          <input aria-label={"Giá vốn "+p.symbol} className={control} type="number" inputMode="decimal" min="0" step="any" placeholder="—" value={p.buyPrice??""} onChange={e=>line(i,"buyPrice",e.target.value)}/>
          <input aria-label={"Giữ phòng thủ "+p.symbol} className={control} required type="number" inputMode="numeric" min={0} step={100} value={p.core} onChange={e=>line(i,"core",e.target.value)}/>
          <button type="button" aria-label={"Bỏ dòng "+p.symbol} className="py-2 text-stone-500 hover:text-rose-700" onClick={()=>patch("positions",draft.positions.filter((_,j)=>j!==i))}><X size={16}/></button>
        </div>)}
        {draft.positions.length<24&&<button className={btn+" mt-4"} type="button" onClick={()=>patch("positions",[...draft.positions,{symbol:"",quantity:0,core:0}])}>+ Thêm mã</button>}
      </div>
      {error&&<p role="alert" className="text-rose-800 text-sm">{error}</p>}
      <div className="flex items-center gap-4 flex-wrap">
        <button className="bg-[#183e33] text-white font-medium rounded-lg px-5 py-3 text-sm" type="submit">Lưu số dư</button>
        <button className="text-stone-600 text-sm" type="button" onClick={onClose}>Hủy</button>
      </div>
    </form>
    <div className="border-t border-stone-200 pt-4 flex flex-wrap gap-5 items-center">
      <OpenButton active onChange={onChange}/>
      {setup.configured&&<><button className={btn} type="button" onClick={()=>exportSetup(setup)}>Tải bản sao đã lưu</button>
        <button className="text-sm text-rose-800" type="button" onClick={forget}>Gỡ số dư chung</button></>}
    </div>
    <p className="text-xs text-stone-500 leading-5">Bản sao gồm số dư, giá vốn, dữ liệu giá đã lưu và báo cáo tháng nếu có. Hãy giữ kín tệp. Máy chủ chỉ nhận mã chứng khoán khi tra giá.</p>
  </section>;
}
