import { LanguagesIcon } from "lucide-react"

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { useLocale, useMessages } from "@/i18n/context"
import { type Locale, LOCALE_NAMES, LOCALES } from "@/i18n/locales"
import { shell } from "@/messages/shell"

/** The console's language as a submenu row, beside Theme. The connect flow's switcher sets the same choice. */
export function LanguageMenu() {
  const { locale, setLocale } = useLocale()
  const { user } = useMessages(shell)
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <LanguagesIcon aria-hidden="true" />
        {user.language}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup value={locale} onValueChange={(next: Locale) => setLocale(next)}>
          {LOCALES.map((code) => (
            <DropdownMenuRadioItem key={code} value={code} lang={code}>
              {LOCALE_NAMES[code]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
