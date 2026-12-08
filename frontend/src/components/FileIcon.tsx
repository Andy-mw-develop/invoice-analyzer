import { FileImage, FileText } from 'lucide-react'

export function FileIcon({ contentType, size = 'md' }: { contentType: string; size?: 'md' | 'lg' }) {
  const isPdf = contentType === 'application/pdf'
  const Icon = isPdf ? FileText : FileImage
  const box = size === 'lg' ? 'h-11 w-11 rounded-xl' : 'h-9 w-9 rounded-lg'
  return (
    <span className={`grid shrink-0 place-items-center ${box} ${isPdf ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-600'}`}>
      <Icon className={size === 'lg' ? 'h-5.5 w-5.5' : 'h-4.5 w-4.5'} strokeWidth={1.75} />
    </span>
  )
}
