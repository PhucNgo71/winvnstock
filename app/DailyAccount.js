"use client";
import {useState} from "react";
import {Download, LockKeyhole, Plus, Save, ShieldCheck, Trash2, Upload, X} from "lucide-react";
import {checkAccount} from "./dailyEngine.mjs";
import {saveSetup,openSetup,exportSetup,clearSetup,localSetup} from "./useDaily";

const focus="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087f71] focus-visible:ring-offset-2";
const control="block h-11 min-w-0 w-full rounded-lg border border-[#cbd8da] bg-white px-2.5 text-base sm:text-sm text-right font-medium text-[#102f35] tabular-nums shadow-sm [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none focus:border-[#087f71] focus:outline-none focus:ring-2 focus:ring-[#087f71]/20";
const action="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors "+focus;
const btn=action+" border border-[#cbd8da] bg-white text-[#102f35] hover:border-[#087f71] hover:text-[#087f71]";
const primary=action+" bg-[#087f71] text-white hover:bg-[#05685e]";
const fields="grid grid-cols-12 items-end gap-2 sm:grid-cols-[1fr_1fr_1.25fr_1.1fr_44px] sm:gap-3";
const fieldLabel="mb-1 block text-xs font-medium text-[#496269] sm:hidden";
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
  return <div><label className={(active?btn:primary)+" focus-within:ring-2 focus-within:ring-[#087f71] focus-within:ring-offset-2"}>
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
  return <section aria-label="Số dư và giới hạn" className="min-w-0 rounded-2xl border border-[#dfe7e8] bg-white p-4 pt-3 text-[#102f35] sm:p-6 sm:pt-4">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-lg font-semibold tracking-tight">Số dư và giới hạn</h3>
      <button type="button" onClick={onClose} className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#496269] hover:bg-[#f1f6f6] "+focus} aria-label="Đóng cài đặt"><X size={20}/></button>
    </div>
    <p className="mb-5 flex items-start gap-2 text-sm leading-5 text-[#496269]"><LockKeyhole className="mt-0.5 shrink-0 text-[#087f71]" size={16}/>My Holdings và Theo phiên dùng chung số dư và giá vốn trên trình duyệt này.</p>
    <form onSubmit={submit}>
      <div className="grid gap-3 min-[470px]:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        {Object.entries({budget:"Ngân sách tính tỷ trọng (đ)",anchor:"Mốc tài sản gốc (đ)",cash:"Tiền mặt gồm chờ về (đ)",available:"Có thể mua ngay (đ)"}).map(([key,name])=>
          <label key={key} className="flex min-w-0 flex-col justify-end gap-1.5 text-sm font-medium"><span>{name}</span>
            <input className={control} type="number" inputMode="numeric" min="0" step="1" required value={draft[key]} onChange={e=>patch(key,e.target.value)}/>
          </label>)}
      </div>
      <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#edf8f6] p-3 text-sm leading-5">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#087f71]"/>
        <p>Ngưỡng giảm 5% ngân sách tương đương <strong className="whitespace-nowrap tabular-nums">{draft.budget!==""&&draft.budget>=0?format(Math.round(draft.budget*.05))+" đ":"—"}</strong>.
          <span className="block text-[#496269]">Giữ nguyên mốc tài sản gốc để theo dõi mức giảm lũy kế.</span></p>
      </div>
      <div className="mt-6">
        <h4 className="font-semibold">Danh sách mã <span className="ml-1 text-sm font-medium text-[#496269]">{draft.positions.length}/24</span></h4>
        <p className="mt-1 mb-3 text-sm leading-5 text-[#496269]">Sau giao dịch hoặc chia quyền, cập nhật số lượng, giá vốn bình quân và tiền mặt. Nhập 0 vào ô Đang có nếu chỉ theo dõi mua lại.</p>
        <p className="mb-3 text-sm leading-5 text-[#496269]">Giữ phòng thủ là số cổ phiếu tối đa muốn giữ khi xu hướng yếu, tính theo lô 100.</p>
        <div aria-hidden="true" className={fields+" max-sm:hidden rounded-lg bg-[#f2f6f7] py-2.5 text-xs font-semibold text-[#496269]"}><span className="pl-2.5">Mã</span><span className="pr-2.5 text-right">Đang có</span><span className="pr-2.5 text-right">Giá vốn (đ/cp)</span><span className="pr-2.5 text-right">Giữ phòng thủ</span></div>
        {draft.positions.map((p,i)=><div key={i} className={fields+" border-t border-[#dfe7e8] py-3 sm:border-0 sm:py-0 sm:mt-2"}>
          <label className="col-span-5 min-w-0 sm:col-auto"><span className={fieldLabel}>Mã</span>
            <input aria-label={"Mã dòng "+(i+1)} required className={control+" !text-left !font-semibold"} value={p.symbol} maxLength={10} onChange={e=>line(i,"symbol",e.target.value.toUpperCase())}/>
          </label>
          <label className="col-span-5 min-w-0 sm:col-auto"><span className={fieldLabel}>Đang có</span>
            <input aria-label={"Đang có "+p.symbol} className={control} required type="number" inputMode="numeric" min={0} value={p.quantity} onChange={e=>line(i,"quantity",e.target.value)}/>
          </label>
          <label className="col-span-6 min-w-0 sm:col-auto"><span className={fieldLabel}>Giá vốn (đ/cp)</span>
            <input aria-label={"Giá vốn "+p.symbol} className={control} type="number" inputMode="decimal" min="0" step="any" placeholder="—" value={p.buyPrice??""} onChange={e=>line(i,"buyPrice",e.target.value)}/>
          </label>
          <label className="col-span-6 min-w-0 sm:col-auto"><span className={fieldLabel}>Giữ phòng thủ</span>
            <input aria-label={"Giữ phòng thủ "+p.symbol} className={control} required type="number" inputMode="numeric" min={0} step={100} value={p.core} onChange={e=>line(i,"core",e.target.value)}/>
          </label>
          <button type="button" aria-label={"Bỏ dòng "+p.symbol} title="Bỏ dòng" className={"col-span-2 col-start-11 row-start-1 flex h-11 items-center justify-center rounded-lg text-[#60747a] hover:bg-rose-50 hover:text-rose-700 sm:col-auto sm:row-auto "+focus} onClick={()=>patch("positions",draft.positions.filter((_,j)=>j!==i))}><X size={18}/></button>
        </div>)}
        {draft.positions.length<24&&<button className={btn+" mt-2 w-full sm:mt-3 sm:w-auto"} type="button" onClick={()=>patch("positions",[...draft.positions,{symbol:"",quantity:0,core:0}])}><Plus size={17}/>Thêm mã</button>}
      </div>
      <div className="sticky bottom-0 z-10 mt-4 border-t border-[#dfe7e8] bg-white py-3">
        {error&&<p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        <div className="flex items-center gap-3">
          <button className={primary+" flex-1 sm:flex-none"} type="submit"><Save size={16}/>Lưu số dư</button>
          <button className={btn} type="button" onClick={onClose}>Hủy</button>
        </div>
      </div>
    </form>
    <div className="mt-1 border-t border-[#dfe7e8] pt-5">
      <h4 className="font-semibold">Sao lưu và khôi phục</h4>
      <p className="mt-1 max-w-3xl text-sm leading-5 text-[#496269]">Giữ kín tệp chứa số dư, giá vốn, dữ liệu giá đã lưu và báo cáo tháng nếu có. Khi tra giá, máy chủ chỉ nhận mã chứng khoán.</p>
      <div className="mt-3 flex flex-wrap items-start gap-2.5">
        {setup.configured&&<button className={btn} type="button" onClick={()=>exportSetup(setup)}><Download size={16}/>Tải bản sao đã lưu</button>}
        <OpenButton active onChange={onChange}/>
      </div>
      {setup.configured&&<div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#dfe7e8] pt-4">
        <p className="text-xs leading-5 text-[#496269]">Gỡ dữ liệu của My Holdings và Theo phiên trên trình duyệt này.</p>
        <button className={action+" border border-rose-200 text-rose-800 hover:bg-rose-50"} type="button" onClick={forget}><Trash2 size={16}/>Gỡ số dư chung</button>
      </div>}
    </div>
  </section>;
}
