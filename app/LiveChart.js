"use client";

import {Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";

const fmt = (v, digits=0) => Number.isFinite(v) ? v.toLocaleString("vi-VN",{maximumFractionDigits:digits}) : "—";
const clock = (t,seconds=false) => new Date(t+7*3600000).toISOString().slice(11,seconds?19:16);
const money = v => v>=1e9 ? fmt(v/1e9,2)+" tỷ" : v>=1e6 ? fmt(v/1e6,2)+" tr" : fmt(v)+" đ";
const axis = {axisLine:false,tickLine:false,tick:{fill:"#78716c",fontSize:11},tickMargin:6};

function MinuteTip({active,payload}) {
  const row=payload?.[0]?.payload;
  if(!active || !row)return null;
  return <div role="tooltip" className="rounded-lg border border-stone-200 bg-[#fffdf8] p-2.5 text-xs leading-5 shadow-sm">
    <b className="text-[#183e33]">{clock(row.time)}</b>
    <p>Giá {fmt(row.price)} đ</p><p>Khối lượng {fmt(row.volume)}</p>
  </div>;
}

function MinuteChart({bars,reference}) {
  const prices=bars.map(bar=>bar.price);
  if(reference)prices.push(reference);
  const low=Math.min(...prices),high=Math.max(...prices);
  // Reserve a strip below the price range for volume, with its own hidden scale.
  const span=high-low||Math.max(2,high*.005);
  const base=high===low?low-span/2:low;
  const ticks=[0,.25,.5,.75,1].map(n=>Math.round(base+n*span));
  return <div className="h-52 min-w-0 mt-2">
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={bars} accessibilityLayer style={{touchAction:"pan-y"}} margin={{top:8,right:10,left:0,bottom:0}}
        aria-label="Giá và khối lượng khớp theo phút">
        <CartesianGrid vertical={false} stroke="#e7e5df" strokeDasharray="3 4"/>
        <XAxis {...axis} dataKey="time" scale="band" tickFormatter={t=>clock(t)} minTickGap={24}/>
        <YAxis {...axis} width={57} ticks={[...new Set(ticks)]} tickFormatter={v=>fmt(v)}
          domain={[base-.54*span,base+1.1*span]}/>
        <YAxis yAxisId="volume" hide domain={[0,max=>Math.max(1,max*4)]}/>
        <Tooltip isAnimationActive={false} cursor={{stroke:"#8c8a7e",strokeDasharray:"3 3"}} content={<MinuteTip/>}/>
        <Bar yAxisId="volume" dataKey="volume" fill="#80a1ae" maxBarSize={15} isAnimationActive={false}/>
        {!!reference&&<ReferenceLine y={reference} stroke="#b7791f" strokeDasharray="5 3"/>}
        <Line dataKey="price" type="linear" stroke="#146954" strokeWidth={2} dot={bars.length<5}
          activeDot={{r:4}} isAnimationActive={false}/>
      </ComposedChart>
    </ResponsiveContainer>
  </div>;
}

function RecentTrades({tape,late}) {
  if(!tape)return <p className="text-stone-600">Chưa có dữ liệu mua bán chủ động.</p>;
  const total=tape.buy+tape.sell+tape.unknown;
  const groups=[
    ["Mua chủ động",tape.buy,"#147561"],
    ["Bán chủ động",tape.sell,"#be4051"],
    ["Chưa phân loại",tape.unknown,"#a8a29e"]
  ];
  return <>
    <h4 className="font-semibold text-sm text-[#183e33]">{tape.count} lần khớp gần nhất</h4>
    <p className="text-stone-600 mt-1">{clock(tape.start,true)} – {clock(tape.end,true)}
      {late&&<span className="text-amber-900"> · Dữ liệu trễ</span>}</p>
    {total>0&&<div className="flex overflow-hidden rounded-md h-3 my-3" aria-hidden="true">
      {groups.map(([label,value,color])=><span key={label} style={{width:100*value/total+"%",backgroundColor:color}}/>)}
    </div>}
    <dl>{groups.map(([label,value,color])=><div key={label} className="flex gap-2 items-center py-1.5">
      <dt className="flex gap-1.5 items-center mr-auto"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{backgroundColor:color}}/>{label}</dt>
      <dd className="text-right font-medium">{money(value)}</dd>
      <dd className="text-right text-stone-600 w-12">{total>0?fmt(100*value/total,1)+"%":"—"}</dd>
    </div>)}</dl>
    <p className="mt-2 leading-5 text-stone-600">Tỷ lệ theo giá trị của tối đa 100 lần khớp gần nhất. Mẫu này chỉ phản ánh một phần giao dịch trong ngày và không xác định nhóm nhà đầu tư.</p>
  </>;
}

export default function LiveChart({symbol,data,busy,error,reference,now,active,expectedDate}) {
  if(!data || data.symbol!==symbol)return <p role="status" className="text-sm text-stone-600">
    {busy?"Đang tải biểu đồ "+symbol+"…":"Chưa có dữ liệu từng phút cho "+symbol+"."}
  </p>;
  const {date,bars,tape}=data;
  const sameDate=date===expectedDate;
  const ref=sameDate&&Number.isFinite(reference)&&reference>0?reference:null;
  const late=t=>active && sameDate && (now-t>120000 || t>now+5000);
  const last=bars.at(-1);
  return <section aria-label={"Chi tiết trong phiên "+symbol} className="grid lg:grid-cols-[minmax(0,1fr)_20rem] gap-4 text-xs">
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h4 className="font-semibold text-sm text-[#183e33]">{symbol} · Biểu đồ 1 phút</h4>
        <span className="text-stone-600">{date.split("-").reverse().join("/")}{last&&" · "+clock(last.time)} · Giờ Việt Nam</span>
        {!sameDate&&<span className="text-amber-900">Dữ liệu khác ngày giao dịch đang theo dõi</span>}
        {last&&late(last.time)&&<span className="text-amber-900">Biểu đồ trễ</span>}
        {error&&<span className="text-amber-900">Mất kết nối · Đang xem dữ liệu đã tải</span>}
      </div>
      {last?<><div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3 text-stone-600">
        <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-[#146954]"/>Giá {fmt(last.price)} đ</span>
        {!!ref&&<span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[#b7791f]"/>Tham chiếu {fmt(ref)} đ</span>}
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 bg-[#80a1ae]"/>Khối lượng mỗi phút</span>
      </div>
      <MinuteChart bars={bars} reference={ref}/>
      <p className="text-stone-500">Chỉ hiện các phút có dữ liệu. Chạm vào biểu đồ để xem từng phút.</p></>:
        <p className="py-8 text-stone-600">Chưa có giá từng phút.</p>}
    </div>
    <div className="border-t pt-4 border-stone-200 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
      <RecentTrades tape={tape} late={tape&&late(tape.end)}/>
    </div>
  </section>;
}
