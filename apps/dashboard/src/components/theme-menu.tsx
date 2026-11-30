import { SunMoonIcon } from "lucide-react"

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { useMessages } from "@/i18n/context"
import { setThemeMode, useTheme, type ThemeMode } from "@/lib/theme"
import { shell } from "@/messages/shell"

const MODES: ThemeMode[] = ["auto", "light", "dark"]

/**
 * The theme choice as a submenu row. It renders its own trigger and items, so
 * it mounts inside any dropdown: the host only places `<ThemeMenu />`.
 */
export function ThemeMenu() {
  const { mode } = useTheme()
  const { user } = useMessages(shell)
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <SunMoonIcon aria-hidden="true" />
        {user.theme}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup value={mode} onValueChange={(next: ThemeMode) => setThemeMode(next)}>
          {MODES.map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {user.themes[value]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
