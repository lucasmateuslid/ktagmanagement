import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "../../lib/utils"
import { Spinner } from "./spinner"

/**
 * Botão. Alvo mínimo 40px (sem h-9). Foco pelo anel global (index.css, --focus-ring).
 * Pressed: scale(.98). Sem sombra colorida nem caixa-alta.
 */
const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-2xs font-black uppercase tracking-widest transition-[background-color,border-color,color,transform,opacity] duration-quick ease-smooth-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 aria-busy:pointer-events-none",
  {
    variants: {
      variant: {
        default: "bg-accent text-fg-on-accent hover:bg-accent-hover",
        primary: "bg-accent text-fg-on-accent hover:bg-accent-hover",
        destructive: "bg-danger text-fg-inverse hover:brightness-110",
        danger: "bg-danger text-fg-inverse hover:brightness-110",
        outline:
          "border border-line-strong bg-transparent text-fg-1 hover:bg-surface-2",
        secondary:
          "border border-line bg-surface-2 text-fg-1 hover:border-line-strong",
        ghost: "bg-transparent text-fg-1 hover:bg-surface-2",
        // Sólido escuro em light / claro em dark (ex.: "Relatório KPI").
        inverse: "bg-fg-1 text-surface hover:opacity-90",
        link: "text-accent underline-offset-4 hover:underline normal-case tracking-normal text-sm font-bold",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-10 px-3",
        lg: "h-12 px-8 text-xs",
        // CTA principal de módulo em pílula (sem brilho colorido).
        pill: "h-11 rounded-pill px-6",
        icon: "h-10 w-10 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  /** Mostra spinner no lugar do conteúdo visual, sem mudar a largura, e marca aria-busy. */
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size, className }))

    if (asChild) {
      return (
        <Slot className={classes} ref={ref} {...props}>
          {children}
        </Slot>
      )
    }

    return (
      <button
        className={classes}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading ? (
          <>
            {/* O conteúdo continua no fluxo (invisível) para o botão não mudar de largura. */}
            <span className="invisible inline-flex items-center justify-center gap-2" aria-hidden>
              {children}
            </span>
            <Spinner size={16} label={null} className="absolute inset-0" />
            <span className="sr-only">Carregando</span>
          </>
        ) : (
          children
        )}
      </button>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
