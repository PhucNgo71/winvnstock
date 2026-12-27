"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, ChartNoAxesCombined, Upload, LockKeyhole } from "lucide-react";
import {
  ResponsiveContainer, Tooltip, BarChart, Bar, Cell, XAxis, YAxis,
  LineChart, Line, CartesianGrid, ReferenceLine
} from "recharts";
import { growth, parseReport } from "./report.mjs";

const key = "winvnstock-report-v1";
const fmt = (n, digits = 2) => n == null ? "—" : n.toLocaleString("vi-VN", {
  minimumFractionDigits: digits, maximumFractionDigits: digits
});
const signed = (n, unit = "") => n == null ? "—" : (n > 0 ? "+" : "") + fmt(n) + unit;
const tone = n => n == null || n === 0 ? "text-stone-500" : n > 0 ? "text-emerald-700" : "text-rose-700";
const date = s => s.split("-").reverse().join("/");
const label = s => s === "VNINDEX" ? "VN-Index" : s;
const short = s => s === "Gốc" ? s : s.slice(5) + "/" + s.slice(2, 4);
const button = "rounded-lg border border-stone-300 bg-white/70 px-3 py-2 text-sm hover:border-stone-500";
const panel = "rounded-2xl border border-stone-300/70 bg-white/70 p-4 sm:p-5 min-w-0";
const axes = { fontSize: 11, stroke: "#78716c", tickLine: false, axisLine: false };
const fields = { foreign: "Khối ngoại", proprietary: "Tự doanh", turnover: "Giá trị khớp lệnh" };
const palette = { pos: "#147561", neg: "#ca4b5e", gold: "#b17b30" };

function ImportControl({ onFile, active }) {
  return <label className="inline-flex relative cursor-pointer items-center gap-2 rounded-lg bg-[#183e33] px-4 py-2.5 font-medium text-sm text-white hover:bg-[#235747] focus-within:ring-2 ring-amber-500">
    <Upload size={16}/>{active ? "Đổi báo cáo" : "Mở WinVNstock.json"}
    <input type="file" accept=".json,application/json" className="sr-only"
      onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) onFile(file);
      }} />
  </label>;
}

export default function MonthlyReport() {
  const [report, setReport] = useState(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [serial, setSerial] = useState(0);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) setReport(parseReport(saved));
    } catch { setMessage("Không đọc được báo cáo đã lưu. Hãy chọn lại tệp trên thiết bị."); }
    setLoading(false);
  }, []);

  async function open(file) {
    setMessage("");
    try {
      if (file.size > 5 * 1024 * 1024) throw Error("Tệp quá lớn. Hãy chọn tệp JSON tối đa 5 MB.");
      const text = await file.text();
      const data = parseReport(text);
      try { localStorage.setItem(key, JSON.stringify(data)); }
      catch { setMessage("Trình duyệt không lưu được bản mới. Khi mở lại, hãy chọn tệp này lần nữa."); }
      setReport(data);
      setSerial(s => s + 1);
    } catch (err) {
      setMessage(err instanceof SyntaxError ? "Tệp không đúng định dạng JSON." : err.message);
    }
  }

  function forget() {
    if (!window.confirm("Gỡ báo cáo khỏi trình duyệt này? Tệp gốc và sổ theo dõi cũ vẫn được giữ.")) return;
    try { localStorage.removeItem(key); setReport(null); setMessage(""); }
    catch { setMessage("Trình duyệt chưa cho phép gỡ báo cáo."); }
  }

  if (loading) return <p className="text-stone-600">Đang đọc dữ liệu trên thiết bị…</p>;
  return <main className="space-y-4 tabular-nums">
    {message && <p role="alert" className="text-rose-800 bg-rose-50 rounded-lg p-3 text-sm">{message}</p>}
    {!report ? <section className="relative overflow-hidden rounded-2xl border border-stone-300/70 bg-[#fffdf8] px-6 sm:px-12 py-12 sm:py-20">
      <svg className="hidden lg:block absolute right-0 bottom-0 h-full w-2/5" viewBox="0 0 420 390" aria-hidden="true" preserveAspectRatio="xMaxYMax slice">
        {Array.from({length:16}, (_,i) => <path key={i} d={`M0 ${260+i*11} Q76 ${112+i*16} 180 ${200+i*10} T430 ${30+i*19}`} fill="none" stroke={i%4 ? "#d6daca" : "#a58b4c"} />)}
      </svg>
      <div className="relative max-w-xl">
        <div className="flex items-center gap-2 text-xs tracking-widest uppercase text-amber-800"><ChartNoAxesCombined size={18}/> Báo cáo cá nhân</div>
        <h2 className="text-4xl sm:text-5xl font-semibold text-[#183e33] tracking-tight mt-5 mb-4">Dòng tiền theo tháng</h2>
        <p className="text-stone-600 leading-relaxed max-w-md mb-7">Mở báo cáo để xem khối ngoại và tự doanh mua bán từng mã, rồi so sánh mức tăng giảm với VN-Index.</p>
        <ImportControl onFile={open}/>
        <p className="flex gap-2 text-xs leading-5 text-stone-500 mt-5 max-w-md"><LockKeyhole className="shrink-0 mt-0.5" size={14}/>Tệp chỉ được đọc và lưu trong trình duyệt này. Sổ theo dõi cũ vẫn nằm ở My Holdings. Mỗi thiết bị cần mở tệp một lần.</p>
      </div>
    </section> : <>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div><h2 className="text-2xl font-semibold tracking-tight text-[#183e33]">Dòng tiền theo tháng</h2>
          <p className="text-sm text-stone-600 mt-1">{report.holdings.length} mã · Dữ liệu đến {date(report.asOf)} · Kỳ cuối có thể chưa đủ phiên</p>
        </div>
        <div className="flex items-center gap-4"><ImportControl onFile={open} active/><button onClick={forget} className="text-xs text-stone-600 underline">Gỡ khỏi máy</button></div>
      </div>
      <Analysis key={serial} report={report}/>
    </>}
  </main>;
}

function Tip({ active, payload, label: value }) {
  if (!active || !payload?.length) return null;
  return <div className="rounded-lg border bg-white px-3 py-2 shadow text-xs leading-6">
    <strong>{value === "Gốc" ? "Đầu kỳ" : date(value)}</strong>
    {payload.map(p => <div key={p.dataKey}>{p.name} · {p.dataKey === "flow" ? fmt(p.value) + " tỷ" : signed(p.value,"%")}</div>)}
  </div>;
}

function Analysis({ report }) {
  const { holdings, series, sources } = report;
  const benchmark = series.find(s => s.symbol === "VNINDEX").months;
  const [symbol, setSymbol] = useState(holdings[0].symbol);
  const [field, setField] = useState("foreign");
  const [index, setIndex] = useState(benchmark.length - 1);
  const [windowSize, setWindowSize] = useState(12);
  const start = Math.max(0, index + 1 - windowSize);
  const span = months => months.slice(start, index + 1);
  const selected = series.find(s => s.symbol === symbol);
  const months = span(selected.months);
  const base = span(benchmark);
  const latest = months.at(-1);
  const benchReturn = growth(base);
  const periodReturn = growth(months);
  const isIndex = symbol === "VNINDEX";
  const plot = months.map((m, i) => ({ month:m.month, flow:m[field], perf:growth(months.slice(0,i+1)), bench:growth(base.slice(0,i+1)) }));
  const data = [{month:"Gốc",perf:0,bench:0}, ...plot];
  const counts = months.filter(m => m[field] != null);
  const total = holdings.reduce((acc, h) => acc + h.quantity*h.price, 0);
  const cost = holdings.reduce((acc, h) => acc + h.quantity*h.cost, 0);
  const net = field !== "turnover";
  const title = fields[field] + (net ? " · mua trừ bán" : "");
  const flowLabel = !net ? title : latest[field] == null ? "Chưa có số liệu" :
    latest[field] === 0 ? "Mua bán cân bằng" : fields[field] + (latest[field] < 0 ? " bán ròng" : " mua ròng");
  const controls = <div className="flex gap-2 flex-wrap items-center">
    <select aria-label="Mã phân tích" className={button+" font-bold text-[#183e33]"} value={symbol} onChange={e=>setSymbol(e.target.value)}>
      {series.map(s=><option key={s.symbol} value={s.symbol}>{label(s.symbol)}</option>)}
    </select>
    <select aria-label="Tháng kết thúc" className={button} value={index} onChange={e=>setIndex(+e.target.value)}>
      {benchmark.map((m,i)=><option key={m.month} value={i}>{date(m.month)}</option>).reverse()}
    </select>
    <div className="inline-flex gap-0.5 rounded-lg border border-stone-300 bg-white/50 p-1">
      {[[6,"6T"],[12,"1N"],[36,"3N"],[60,"5N"]].map(([n,t])=>
        <button key={n} aria-pressed={windowSize===n} className={"rounded-md px-2 py-1 text-sm "+(windowSize===n?"bg-[#183e33] text-white":"text-stone-600")} onClick={()=>setWindowSize(n)}>{t}</button>)}
    </div>
  </div>;

  return <>
    <div className="flex gap-3 items-center justify-between flex-wrap">{controls}
      <div className="text-sm text-stone-600">{date(months[0].month)} – {date(latest.month)} · {months.length} tháng có dữ liệu giá</div>
    </div>
    <div className="grid lg:grid-cols-2 gap-4">
      <section className={panel}>
        <h3 className="font-medium text-sm text-stone-600">Lợi suất lũy kế · {label(symbol)}</h3>
        <div className="flex items-baseline flex-wrap gap-x-4 gap-y-1 my-2">
          <strong className={"text-3xl font-semibold "+tone(periodReturn)}>{signed(periodReturn,"%")}</strong>
          {!isIndex && <span className="text-sm text-amber-800">VN-Index {signed(benchReturn,"%")}</span>}
        </div>
        <div className="h-56 mt-4"><ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{top:8,right:12,left:0,bottom:4}}>
            <CartesianGrid vertical={false} stroke="#ede9df"/>
            <XAxis {...axes} dataKey="month" tickFormatter={short} minTickGap={23}/>
            <YAxis {...axes} tickFormatter={v=>fmt(v,0)+"%"} width={56}/>
            <ReferenceLine y={0} stroke="#b6ae9e"/>
            <Tooltip content={<Tip/>}/>
            {!isIndex && <Line type="linear" dataKey="bench" name="VN-Index" dot={false} stroke={palette.gold} strokeDasharray="4 3" strokeWidth={2} isAnimationActive={false}/>}
            <Line type="linear" dataKey="perf" name={label(symbol)} dot={false} stroke={palette.pos} strokeWidth={2.5} isAnimationActive={false}/>
          </LineChart>
        </ResponsiveContainer></div>
        <p className="text-xs text-stone-600 leading-5">{isIndex ? "VN-Index tính theo điểm đóng cửa." : "Đường liền là giá điều chỉnh của cổ phiếu. Đường đứt là VN-Index."} Mốc 0% là cuối tháng liền trước kỳ chọn.</p>
      </section>
      <section className={panel}>
        <div className="flex justify-between items-center gap-2 flex-wrap">
          <h3 className="font-medium text-sm text-stone-600">{isIndex ? "HOSE" : symbol} · {date(latest.month)}</h3>
          <select className="bg-transparent text-sm text-[#183e33] font-medium" aria-label="Loại dòng tiền" value={field} onChange={e=>setField(e.target.value)}>
            {Object.keys(fields).map(f=><option value={f} key={f}>{fields[f]}</option>)}
          </select>
        </div>
        <div className="flex items-baseline flex-wrap gap-x-3 gap-y-1 my-2">
          <strong className={"text-3xl font-semibold "+(net?tone(latest[field]):"text-stone-800")}>{net ? signed(latest[field]) : fmt(latest[field])}</strong>
          <span className="text-stone-600 text-sm">{latest[field] == null ? "" : "tỷ đồng · "}{flowLabel}</span>
        </div>
        <div className="h-56 mt-4">{!counts.length ? <div className="grid h-full place-items-center text-sm text-stone-500">Chưa có số liệu cho kỳ này.</div> :
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={plot} margin={{top:8,right:12,left:0,bottom:4}}>
              <CartesianGrid vertical={false} stroke="#ede9df"/>
              <XAxis {...axes} dataKey="month" tickFormatter={short} minTickGap={23}/>
              <YAxis {...axes} width={60} tickFormatter={v=>fmt(v,Math.abs(v)<1&&v!==0?2:0)}/>
              <ReferenceLine y={0} stroke="#a9a293"/>
              <Tooltip content={<Tip/>} cursor={{fill:"#efebe4"}}/>
              <Bar dataKey="flow" name={title} maxBarSize={34} isAnimationActive={false}>
                {plot.map(d=><Cell key={d.month} fill={!net?palette.gold:d.flow<0?palette.neg:palette.pos}/>)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>}
        </div>
        <p className="text-xs text-stone-600 leading-5">{counts.length}/{months.length} tháng có số liệu. {net ? "Xanh là mua ròng, đỏ là bán ròng." : "Giá trị khớp lệnh phản ánh thanh khoản cả hai chiều."} Dấu — chỉ dữ liệu thiếu.</p>
      </section>
    </div>
    <section className={panel}>
      <h3 className="text-xl font-semibold text-[#183e33]">So sánh tháng {date(latest.month)}</h3>
      <p className="text-sm text-stone-600 mt-1 mb-3">Chọn một mã để đổi biểu đồ. Dòng tiền tính bằng tỷ đồng. Dòng VN-Index dùng giao dịch trên HOSE.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-right whitespace-nowrap text-sm">
          <thead className="text-stone-500 text-xs"><tr>{["Mã","Tháng","Ngoại ròng","Tự doanh ròng","Khớp lệnh","Lũy kế kỳ","So với chỉ số (điểm %)"].map((x,i)=><th key={x} className={"py-3 px-3 font-medium "+(!i?"text-left":"")}>{x}</th>)}</tr></thead>
          <tbody>{series.map(s=>{
            const m=s.months[index], perf=growth(span(s.months)), gap=perf-benchReturn;
            return <tr key={s.symbol} className={"border-t border-stone-200 "+(s.symbol===symbol?"bg-[#edf2e9]":"")}>
              <th className="text-left"><button aria-pressed={symbol===s.symbol} onClick={()=>setSymbol(s.symbol)} className="flex items-center gap-1.5 px-3 py-3 text-[#183e33] hover:underline">{label(s.symbol)}<ArrowUpRight size={12}/></button></th>
              {[m.returnPct,m.foreign,m.proprietary,m.turnover,perf,gap].map((v,i)=>
                <td className={"px-3 py-2 "+(i===3?"":tone(v))} key={i}>{i===3?fmt(v):i===5&&s.symbol==="VNINDEX"?"—":signed(v,i===0||i===4?"%":"")}</td>)}
            </tr>;
          })}</tbody>
        </table>
      </div>
      <details className="mt-4 border-t border-stone-200 pt-3">
        <summary className="text-sm cursor-pointer font-semibold">Chi tiết {months.length} tháng · {label(symbol)}</summary>
        <div className="overflow-auto max-h-80 mt-3"><table className="w-full text-right text-sm whitespace-nowrap">
          <thead className="sticky top-0 bg-[#faf6ee]"><tr>{["Tháng","Thay đổi","VN-Index","Ngoại ròng","Tự doanh ròng","Khớp lệnh"].map(t=><th key={t} className="font-medium py-2 px-3">{t}</th>)}</tr></thead>
          <tbody>{months.map((m,i)=><tr key={m.month} className="border-t border-stone-200">
            <td className="px-3 py-2">{date(m.month)}</td>
            {[m.returnPct,base[i].returnPct,m.foreign,m.proprietary].map((v,k)=><td className={tone(v)+" px-3"} key={k}>{signed(v,k<2?"%":"")}</td>)}
            <td className="px-3">{fmt(m.turnover)}</td>
          </tr>).reverse()}</tbody>
        </table></div>
      </details>
    </section>

    <details className={panel}>
      <summary className="cursor-pointer font-semibold">Danh mục theo ảnh tài khoản · {holdings.length} mã</summary>
      <p className="text-sm text-stone-600 mt-3">Giá trị cổ phiếu {fmt(total,0)} đ · Lãi lỗ tạm tính <span className={tone(total-cost)}>{fmt(total-cost,0)} đ</span>. Số liệu cố định theo ảnh, chưa gồm tiền mặt, giao dịch đã bán và cổ tức. Sổ My Holdings được lưu riêng.</p>
      <div className="overflow-x-auto mt-3"><table className="w-full text-right text-sm whitespace-nowrap">
        <thead><tr>{["Mã","Số lượng","Giá vốn (đ)","Thị giá (đ)","Tỷ trọng","Lãi lỗ (đ)"].map(t=><th key={t} className="px-3 py-2 font-medium">{t}</th>)}</tr></thead>
        <tbody>{holdings.map(h=><tr key={h.symbol} className="border-t border-stone-200">
          <th className="px-3 py-2">{h.symbol}</th>
          {[h.quantity,h.cost,h.price].map((v,i)=><td key={i} className="px-3">{fmt(v,0)}</td>)}
          <td className="px-3">{fmt(100*h.quantity*h.price/total)}%</td>
          <td className={"px-3 "+tone(h.price-h.cost)}>{fmt((h.price-h.cost)*h.quantity,0)}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
    <details className={panel}>
      <summary className="cursor-pointer font-semibold">Nguồn và giới hạn dữ liệu</summary>
      <ul className="list-disc pl-5 space-y-2 mt-3 text-sm leading-6 text-stone-600 break-words">{sources.map((s,i)=>
        <li key={i}>{/^https:\/\/[^\s]+$/.test(s) ? <a className="underline break-all" href={s} rel="noreferrer noopener" target="_blank">{s}</a> : s}</li>)}</ul>
    </details>
  </>;
}
