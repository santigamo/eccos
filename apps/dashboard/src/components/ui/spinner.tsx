import { useMessages } from "@/i18n/context"
import { chrome } from "@/messages/chrome"
import { cn } from "@/lib/utils"
import { Loader2Icon } from "lucide-react"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  const m = useMessages(chrome)
  return (
    <Loader2Icon data-slot="spinner" role="status" aria-label={m.loading} className={cn("size-4 animate-spin", className)} {...props} />
  )
}

export { Spinner }
