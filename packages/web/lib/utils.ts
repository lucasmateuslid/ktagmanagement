import { type ClassValue, clsx } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * twMerge ciente dos tokens do design system. Sem isso, `text-caption` seria tratado como
 * cor de texto e removido quando combinado com `text-fg-2` (e o mesmo para z-index/sombra/raio nomeados).
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["2xs", "caption", "label", "label-xs", "label-sm"] }],
      z: [{ z: ["dropdown", "sticky", "header", "drawer", "overlay", "modal", "popover", "confirm", "toast", "critical"] }],
      shadow: [{ shadow: ["float"] }],
      rounded: [{ rounded: ["card", "card-lg", "pill"] }],
      duration: [{ duration: ["quick", "fast"] }],
      ease: [{ ease: ["smooth-out"] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
