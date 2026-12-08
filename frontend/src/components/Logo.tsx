import { ReceiptText } from 'lucide-react'

export function Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={`grid h-9 w-9 place-items-center rounded-xl ${
          inverted ? 'bg-white/15 text-white ring-1 ring-white/25' : 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
        }`}
      >
        <ReceiptText className="h-5 w-5" strokeWidth={2} />
      </span>
      <span className={`text-[15px] font-semibold tracking-tight ${inverted ? 'text-white' : 'text-slate-900'}`}>
        Analizador de facturas
      </span>
    </div>
  )
}
